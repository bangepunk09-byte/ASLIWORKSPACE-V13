import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import axios from "axios";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  ExternalLink,
  FileText,
  MapPin,
  MessageCircle,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppSelect } from "../../components/ui/select";
import {
  BOOKING_TYPE_OPTIONS,
  DURATION_OPTIONS,
  EVENT_ACCESS_OPTIONS,
  EXPECTED_PAX_OPTIONS,
  FACILITY_OPTIONS,
  HEAR_ABOUT_OPTIONS,
  TIXFLY_OPTIONS,
  buildWhatsAppLink,
  checkTimeOverlap,
  computeEndTime,
  formatDateLongId,
  formatRupiah,
  resolveBookingMediaUrl,
  toIsoDateStr,
} from "./bookingAssets";

const publicHttp = axios.create({ baseURL: "/api", timeout: 20000 });

function RoomPhotoFallback({ name, accentColor }) {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center"
      style={{
        background: `linear-gradient(135deg, ${accentColor || "#B45309"}18 0%, #F5F2EB 100%)`,
      }}
    >
      <Coffee size={24} style={{ color: accentColor || "#B45309" }} />
      <span className="text-xs font-semibold text-stone-700">{name}</span>
    </div>
  );
}

export default function PublicBookingPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const rawSplat = String(params["*"] || params.slug || "").replace(/^\/+|\/+$/g, "");
  const slug = rawSplat || searchParams.get("outlet") || "default";
  const roomQuery = searchParams.get("room") || searchParams.get("w") || params.roomSlug || "";
  const rawFrom = String(searchParams.get("from") || "").trim();
  const returnPath = rawFrom.startsWith("/") && !rawFrom.startsWith("//") ? rawFrom : "";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [outlet, setOutlet] = useState(null);
  const [resolvedRoomSlug, setResolvedRoomSlug] = useState(roomQuery);
  const [brokenImages, setBrokenImages] = useState({});

  const defaultTomorrow = useMemo(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 1);
    return toIsoDateStr(dt);
  }, []);

  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    booking_type: "Individual",
    organization_name: "",
    client_address: "",
    hear_about: "Instagram",
    hear_about_other: "",
    event_description: "",
    expected_pax: "10–20 people",
    room_id: "",
    event_access: "Invite Only",
    event_date: defaultTomorrow,
    start_time: "10:00",
    duration_label: "1–2 hours",
    facilities: ["Tables and chairs"],
    facility_other: "",
    use_tixfly: "No, I'll manage registration myself",
    termsChecked: [],
    dp_receipt_url: "",
    dp_receipt_name: "",
    attachments: [],
  });

  const [busySlots, setBusySlots] = useState([]);
  const [checkingSlots, setCheckingSlots] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const fileInputRef = useRef(null);
  const pageContainerRef = useRef(null);
  const scrollProgressRef = useRef(null);
  const coverParallaxRef = useRef(null);

  useEffect(() => {
    const scrollHost = document.getElementById("root") || window;
    const isWindow = scrollHost === window;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    let rafId = 0;

    const syncScroll = () => {
      rafId = 0;
      const top = isWindow ? window.scrollY || 0 : scrollHost.scrollTop || 0;
      const maxScroll = isWindow
        ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
        : Math.max(0, scrollHost.scrollHeight - scrollHost.clientHeight);
      const bar = scrollProgressRef.current;
      if (bar) {
        if (maxScroll > 48 && top > 6) {
          const pct = Math.min(1, Math.max(0, top / maxScroll));
          bar.style.transform = `scaleX(${pct.toFixed(4)})`;
          bar.style.opacity = "1";
        } else {
          bar.style.transform = "scaleX(0)";
          bar.style.opacity = "0";
        }
      }
      const coverEl = coverParallaxRef.current;
      if (coverEl && !reduceMotion) {
        const shift = Math.min(44, Math.max(0, top * 0.16));
        coverEl.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0) scale(1.06)`;
      }
      setShowBackToTop((prev) => (prev === (top > 360) ? prev : top > 360));
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(syncScroll);
    };

    syncScroll();
    scrollHost.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scrollHost.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [outlet?.id, submittedResult]);

  useEffect(() => {
    const container = pageContainerRef.current;
    if (!container || !outlet || submittedResult) return undefined;
    if (typeof window.IntersectionObserver !== "function") return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return undefined;

    const scrollHost = document.getElementById("root");
    const rootRect = scrollHost ? scrollHost.getBoundingClientRect() : { bottom: window.innerHeight };
    const sections = container.querySelectorAll("main section");
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("asli-scroll-reveal-in");
            io.unobserve(entry.target);
          }
        }
      },
      { root: scrollHost || null, rootMargin: "0px 0px -24px 0px", threshold: 0.05 }
    );

    sections.forEach((sec) => {
      const rect = sec.getBoundingClientRect();
      if (rect.top > rootRect.bottom - 16) {
        sec.classList.add("asli-scroll-reveal");
        io.observe(sec);
      }
    });

    return () => io.disconnect();
  }, [outlet?.id, submittedResult]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    publicHttp
      .get(`/public/booking/${encodeURIComponent(slug)}`, {
        params: roomQuery ? { room: roomQuery } : undefined,
      })
      .then((res) => {
        if (!active) return;
        const data = res.data || {};
        const out = data.outlet && typeof data.outlet === "object" ? data.outlet : null;
        if (!out) {
          setLoadError("Data outlet tidak valid atau sedang tidak aktif.");
          return;
        }
        const safeRooms = Array.isArray(out.rooms) ? out.rooms.filter(Boolean) : [];
        const safeTerms = Array.isArray(out.terms)
          ? out.terms.map((t) => (typeof t === "string" ? t : String(t ?? ""))).filter(Boolean)
          : [];
        setOutlet({ ...out, rooms: safeRooms, terms: safeTerms });
        setResolvedRoomSlug(data.room_slug || roomQuery);
        const firstRoomId = safeRooms[0]?.id || "";
        setForm((prev) => ({
          ...prev,
          room_id: prev.room_id || firstRoomId,
          termsChecked: Array(safeTerms.length).fill(false),
        }));
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.response?.data?.detail || "Form booking tidak ditemukan atau sedang tidak aktif.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, roomQuery]);

  // Live availability polling whenever date changes
  useEffect(() => {
    if (!outlet?.slug || !form.event_date) return;
    let active = true;
    setCheckingSlots(true);
    publicHttp
      .get(`/public/booking/${encodeURIComponent(outlet.slug)}/availability`, {
        params: {
          date: form.event_date,
          ...(resolvedRoomSlug ? { room: resolvedRoomSlug } : {}),
        },
      })
      .then((res) => {
        if (!active) return;
        setBusySlots(Array.isArray(res.data?.busy_slots) ? res.data.busy_slots : []);
      })
      .catch(() => {
        if (active) setBusySlots([]);
      })
      .finally(() => {
        if (active) setCheckingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [outlet?.slug, form.event_date, resolvedRoomSlug]);

  const accent = outlet?.accent_color || "#B45309";
  const computedEndTime = useMemo(
    () => computeEndTime(form.start_time, form.duration_label),
    [form.start_time, form.duration_label]
  );

  const slotsByRoom = useMemo(() => {
    const map = {};
    for (const s of busySlots) {
      if (!map[s.room_id]) map[s.room_id] = [];
      map[s.room_id].push(s);
    }
    return map;
  }, [busySlots]);

  const selectedRoom = useMemo(
    () => (outlet?.rooms || []).find((r) => r.id === form.room_id) || outlet?.rooms?.[0] || null,
    [outlet, form.room_id]
  );

  const selectedRoomConflict = useMemo(() => {
    if (!selectedRoom || !form.start_time) return null;
    const roomSlots = slotsByRoom[selectedRoom.id] || [];
    return (
      roomSlots.find((s) => checkTimeOverlap(form.start_time, computedEndTime, s.start_time, s.end_time)) ||
      null
    );
  }, [selectedRoom, slotsByRoom, form.start_time, computedEndTime]);

  const toggleFacility = (item) => {
    setForm((prev) => {
      const exists = prev.facilities.includes(item);
      if (item === "No additional setup needed") {
        return { ...prev, facilities: exists ? [] : [item] };
      }
      const filtered = prev.facilities.filter((f) => f !== "No additional setup needed");
      return {
        ...prev,
        facilities: exists ? filtered.filter((f) => f !== item) : [...filtered, item],
      };
    });
  };

  const handleUploadReceipt = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const oversized = files.find((f) => f.size > 10 * 1024 * 1024);
    if (oversized) {
      toast.error(`Ukuran file "${oversized.name}" melebihi 10 MB.`);
      return;
    }
    setUploadingReceipt(true);
    try {
      const uploadedItems = [];
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await publicHttp.post(
          `/public/booking/${encodeURIComponent(outlet.slug)}/upload`,
          fd,
          { params: resolvedRoomSlug ? { room: resolvedRoomSlug } : undefined }
        );
        if (res.data?.url) {
          uploadedItems.push({
            id: `att_pub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: "dp_receipt",
            name: res.data?.name || file.name,
            url: res.data.url,
            uploaded_by: form.full_name.trim() || "Client",
          });
        }
      }
      if (uploadedItems.length > 0) {
        setForm((prev) => {
          const nextAtts = [...(prev.attachments || []), ...uploadedItems];
          return {
            ...prev,
            dp_receipt_url: prev.dp_receipt_url || uploadedItems[0].url,
            dp_receipt_name: prev.dp_receipt_name || uploadedItems[0].name,
            attachments: nextAtts,
          };
        });
        toast.success(
          uploadedItems.length > 1
            ? `${uploadedItems.length} lampiran bukti berhasil diunggah.`
            : "Bukti transfer / invoice berhasil diunggah ke lampiran."
        );
      }
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Gagal mengunggah lampiran bukti pembayaran.");
    } finally {
      setUploadingReceipt(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const allTermsAccepted =
    form.termsChecked.length === 0 || form.termsChecked.every(Boolean);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!outlet) return;
    if (!form.full_name.trim()) {
      toast.error("Nama lengkap wajib diisi.");
      return;
    }
    if (!form.phone.trim()) {
      toast.error("Nomor WhatsApp / telepon wajib diisi.");
      return;
    }
    if (!form.event_description.trim()) {
      toast.error("Ceritakan sedikit tentang acara Anda.");
      return;
    }
    if (!form.event_date || !form.start_time) {
      toast.error("Tanggal dan jam mulai acara wajib dipilih.");
      return;
    }
    if (selectedRoomConflict) {
      toast.error(
        `${selectedRoom?.name || "Ruangan"} sudah terisi pukul ${selectedRoomConflict.start_time}–${selectedRoomConflict.end_time}. Pilih jam atau ruangan lain.`
      );
      return;
    }
    if (!allTermsAccepted) {
      toast.error("Harap centang seluruh pernyataan konfirmasi booking terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    try {
      const hearAboutFinal =
        form.hear_about === "Other" && form.hear_about_other.trim()
          ? `Other: ${form.hear_about_other.trim()}`
          : form.hear_about;
      const facilitiesFinal = form.facilities.map((f) =>
        f === "Other" && form.facility_other.trim() ? `Other: ${form.facility_other.trim()}` : f
      );

      const res = await publicHttp.post(
        `/public/booking/${encodeURIComponent(outlet.slug)}/submit`,
        {
          room_slug: resolvedRoomSlug,
          full_name: form.full_name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          booking_type: form.booking_type,
          organization_name: form.organization_name.trim(),
          client_address: form.client_address.trim(),
          hear_about: hearAboutFinal,
          event_description: form.event_description.trim(),
          expected_pax: form.expected_pax,
          room_id: selectedRoom?.id || form.room_id,
          event_access: form.event_access,
          event_date: form.event_date,
          start_time: form.start_time,
          end_time: computedEndTime,
          duration_label: form.duration_label,
          facilities: facilitiesFinal,
          use_tixfly: form.use_tixfly,
          confirmations_accepted: true,
          dp_receipt_url: form.dp_receipt_url || form.attachments?.[0]?.url || "",
          dp_receipt_name: form.dp_receipt_name || form.attachments?.[0]?.name || "",
          attachments: form.attachments,
        },
        { params: resolvedRoomSlug ? { room: resolvedRoomSlug } : undefined }
      );
      setSubmittedResult(res.data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      const detail = err?.response?.data?.detail || "Gagal mengirim formulir booking.";
      toast.error(detail);
      if (err?.response?.status === 409) {
        // Refresh availability immediately so client sees updated busy slots
        publicHttp
          .get(`/public/booking/${encodeURIComponent(outlet.slug)}/availability`, {
            params: {
              date: form.event_date,
              ...(resolvedRoomSlug ? { room: resolvedRoomSlug } : {}),
            },
          })
          .then((r) => setBusySlots(Array.isArray(r.data?.busy_slots) ? r.data.busy_slots : []))
          .catch(() => {});
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-stone-300 border-t-amber-700" />
          <p className="text-sm font-medium text-stone-600">Memuat formulir booking...</p>
        </div>
      </div>
    );
  }

  if (loadError || !outlet) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600">
            <AlertTriangle size={22} />
          </div>
          <h1 className="text-lg font-bold text-stone-900">Form Booking Tidak Tersedia</h1>
          <p className="mt-2 text-sm text-stone-600">{loadError || "Tautan outlet tidak ditemukan."}</p>
        </div>
      </div>
    );
  }

  const coverSrc = resolveBookingMediaUrl(outlet.cover_image, resolvedRoomSlug);
  const logoSrc = resolveBookingMediaUrl(outlet.logo_url, resolvedRoomSlug);

  if (submittedResult) {
    const bk = submittedResult.booking || {};
    const bank = submittedResult.bank_info || {};
    const waHref = buildWhatsAppLink(
      submittedResult.whatsapp_pic,
      `Halo ${submittedResult.pic_name || "Tim"} ${outlet.name}, saya ${bk.full_name} baru saja mengajukan Event Space Booking dengan kode ${submittedResult.booking_code} untuk ${bk.room_name} tanggal ${formatDateLongId(bk.event_date)} (${bk.start_time}–${bk.end_time}). Mohon info langkah selanjutnya ya.`
    );

    return (
      <div className="min-h-screen bg-[#FAF8F5] px-4 py-10 text-stone-900">
        <div className="mx-auto max-w-xl rounded-2xl border border-stone-200 bg-white p-7 shadow-sm sm:p-9">
          <div className="flex items-center gap-3">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: "#16A34A" }}
            >
              <CheckCircle2 size={24} />
            </div>
            <div>
              <p className="text-xs font-semibold text-emerald-700">Pengajuan Booking Diterima</p>
              <h1 className="text-xl font-bold text-stone-900">Terima kasih, {bk.full_name}!</h1>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-stone-600">
            Data rencana acara Anda di <strong>{outlet.name}</strong> telah masuk ke tim kami. PIC kami akan segera menghubungi Anda melalui WhatsApp untuk konfirmasi detail & penguncian jadwal.
          </p>

          <div className="mt-6 rounded-xl border border-stone-200 bg-stone-50 p-4">
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3">
              <div>
                <p className="text-xs text-stone-500">Kode Referensi Booking</p>
                <p className="font-mono text-lg font-bold tracking-tight text-stone-900 tabular-nums">
                  {submittedResult.booking_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(submittedResult.booking_code || "");
                  toast.success("Kode booking disalin.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 whitespace-nowrap"
              >
                <Copy size={13} />
                Salin Kode
              </button>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              {submittedResult.invoice_number && (
                <div className="flex justify-between gap-4">
                  <dt className="text-stone-500">No. Invoice Otomatis</dt>
                  <dd className="font-mono font-bold text-stone-900">{submittedResult.invoice_number}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-stone-500">Ruangan</dt>
                <dd className="font-semibold text-stone-900">{bk.room_name}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-stone-500">Tanggal</dt>
                <dd className="font-semibold text-stone-900">{formatDateLongId(bk.event_date)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-stone-500">Waktu</dt>
                <dd className="font-semibold text-stone-900 tabular-nums">
                  {bk.start_time}–{bk.end_time} WIB ({bk.duration_label})
                </dd>
              </div>
              {bk.dp_amount > 0 && (
                <div className="flex justify-between gap-4">
                  <dt className="text-stone-500">Estimasi Booking Fee (DP)</dt>
                  <dd className="font-semibold text-stone-900 tabular-nums">{formatRupiah(bk.dp_amount)}</dd>
                </div>
              )}
            </dl>
          </div>

          {!bk.dp_receipt_uploaded && bank?.account_number && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
              <p className="font-semibold text-amber-950">Informasi Transfer Booking Fee (DP)</p>
              <p className="mt-1 text-stone-700">
                {bank.bank_name} · <span className="font-mono font-bold tabular-nums">{bank.account_number}</span>
              </p>
              <p className="text-stone-600">a.n. {bank.account_holder}</p>
              {bank.qris_note && <p className="mt-1.5 text-xs text-stone-600">{bank.qris_note}</p>}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
              >
                <MessageCircle size={16} />
                Konfirmasi via WhatsApp PIC
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setSubmittedResult(null);
                setForm((prev) => ({
                  ...prev,
                  full_name: "",
                  phone: "",
                  email: "",
                  organization_name: "",
                  client_address: "",
                  event_description: "",
                  dp_receipt_url: "",
                  dp_receipt_name: "",
                  attachments: [],
                  termsChecked: prev.termsChecked.map(() => false),
                }));
              }}
              className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 hover:bg-stone-100 whitespace-nowrap"
            >
              Ajukan Booking Lain
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={pageContainerRef} className="min-h-screen bg-[#FAF8F5] text-stone-900 pb-16">
      {/* Top Reading / Scroll Progress Hairline */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]">
        <div
          ref={scrollProgressRef}
          className="asli-scroll-progress h-full w-full"
          style={{ backgroundColor: accent }}
        />
      </div>

      {/* Return bar when opened from inside workspace */}
      {returnPath && (
        <div className="sticky top-0 z-40 border-b border-stone-200/80 bg-white/92 backdrop-blur-md">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <Link
              to={returnPath}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-bold text-stone-800 transition hover:bg-stone-100"
            >
              <ArrowLeft size={14} />
              <span>Kembali ke Workspace</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                const cleanUrl = `${window.location.origin}${window.location.pathname}${resolvedRoomSlug && resolvedRoomSlug !== "asli-workspace" ? `?room=${encodeURIComponent(resolvedRoomSlug)}` : ""}`;
                navigator.clipboard?.writeText(cleanUrl);
                toast.success("Link form publik disalin.");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 cursor-pointer"
            >
              <Copy size={12} />
              <span>Salin Link</span>
            </button>
          </div>
        </div>
      )}

      {/* Cover Banner */}
      <div className="relative h-52 w-full overflow-hidden bg-stone-900 sm:h-64">
        <div ref={coverParallaxRef} className="h-full w-full will-change-transform">
          {coverSrc && !brokenImages.cover ? (
            <img
              src={coverSrc}
              alt={outlet.name}
              referrerPolicy="no-referrer"
              onError={() => setBrokenImages((p) => ({ ...p, cover: true }))}
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              className="h-full w-full"
              style={{ background: `linear-gradient(135deg, ${accent} 0%, #292524 100%)` }}
            />
          )}
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/10" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-3xl px-4 pb-6 sm:px-6">
          <div className="flex items-end gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-white bg-white shadow-md sm:h-20 sm:w-20">
              {logoSrc && !brokenImages.logo ? (
                <img
                  src={logoSrc}
                  alt={outlet.name}
                  referrerPolicy="no-referrer"
                  onError={() => setBrokenImages((p) => ({ ...p, logo: true }))}
                  className="h-full w-full object-contain p-1.5"
                />
              ) : (
                <div
                  className="flex h-full w-full flex-col items-center justify-center text-white"
                  style={{ backgroundColor: accent }}
                >
                  <Coffee size={24} />
                  <span className="mt-0.5 text-[10px] font-bold tracking-wider">
                    {String(outlet.name || "SPACE").slice(0, 5).toUpperCase()}
                  </span>
                </div>
              )}
            </div>
            <div className="min-w-0 text-white">
              <p className="text-xs font-medium text-white/85">{outlet.name}</p>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl" style={{ textWrap: "balance" }}>
                Event Space Booking Form
              </h1>
            </div>
          </div>
        </div>
      </div>

      {/* Main Form Container */}
      <main className="mx-auto mt-6 max-w-3xl px-4 sm:px-6">
        {/* Intro Block */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7">
          <h2 className="text-base font-bold text-stone-900">
            {outlet.tagline || `Host Your Next Gathering at ${outlet.name}`}
          </h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-stone-600">
            {outlet.intro_copy}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-stone-100 pt-4 text-xs text-stone-600">
            {outlet.address && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={14} className="text-stone-400" />
                {outlet.address}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Clock size={14} className="text-stone-400" />
              Jam Operasional {outlet.operating_hours?.open || "08:00"}–{outlet.operating_hours?.close || "23:00"} WIB
            </span>
            {outlet.menu_url && (
              <a
                href={outlet.menu_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-2"
                style={{ color: accent }}
              >
                Check Our Menu here
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        </section>

        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          {/* Section 1: Contact & Identity */}
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7 space-y-5">
            <div>
              <h3 className="text-base font-bold text-stone-900">01. Informasi Pemesan</h3>
              <p className="mt-0.5 text-xs text-stone-500">Data kontak utama untuk koordinasi jadwal & konfirmasi booking.</p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
                  placeholder="Nama lengkap Anda"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  Phone Number (WhatsApp) <span className="text-red-600">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-stone-800">
                Are you booking as an individual or on behalf of an organization?{" "}
                <span className="text-red-600">*</span>
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {BOOKING_TYPE_OPTIONS.map((opt) => {
                  const active = form.booking_type === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, booking_type: opt }))}
                      className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                        active
                          ? "border-stone-900 bg-stone-900 text-white"
                          : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          active ? "border-white bg-white text-stone-900" : "border-stone-400"
                        }`}
                      >
                        {active && <Check size={10} strokeWidth={3} />}
                      </span>
                      <span className="truncate">{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  Email Address <span className="text-xs font-normal text-stone-500">(Untuk Invoice)</span>
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="nama@perusahaan.com"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  Company / Organization Name
                </label>
                <input
                  type="text"
                  value={form.organization_name}
                  onChange={(e) => setForm((p) => ({ ...p, organization_name: e.target.value }))}
                  placeholder="Kosongkan jika booking untuk pribadi"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                Address / Domicile <span className="text-xs font-normal text-stone-500">(Opsional, tampil di Invoice Bill To)</span>
              </label>
              <input
                type="text"
                value={form.client_address}
                onChange={(e) => setForm((p) => ({ ...p, client_address: e.target.value }))}
                placeholder="Contoh: Jl. Kemang Raya No. 12, Jakarta Selatan"
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-stone-800">
                How did you hear about {outlet.name}? <span className="text-red-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {HEAR_ABOUT_OPTIONS.map((opt) => {
                  const firstWord = String(outlet.name || "Beezy").trim().split(/\s+/)[0] || "Beezy";
                  const label = opt.replace("Beezy", firstWord);
                  const active = form.hear_about === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, hear_about: opt }))}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        active
                          ? "border-stone-900 bg-stone-900 text-white"
                          : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {form.hear_about === "Other" && (
                <input
                  type="text"
                  value={form.hear_about_other}
                  onChange={(e) => setForm((p) => ({ ...p, hear_about_other: e.target.value }))}
                  placeholder="Sebutkan dari mana Anda mengetahui kami"
                  className="mt-2.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900"
                />
              )}
            </div>
          </section>

          {/* Section 2: Event Schedule & Live Room Selection */}
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7 space-y-5">
            <div>
              <h3 className="text-base font-bold text-stone-900">02. Jadwal & Pilihan Ruangan</h3>
              <p className="mt-0.5 text-xs text-stone-500">
                Pilih tanggal & jam terlebih dahulu — ketersediaan ruangan dicek otomatis agar tidak bentrok.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="min-w-0">
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  Event Date <span className="text-red-600">*</span>
                </label>
                <div className="relative min-w-0">
                  <input
                    type="date"
                    required
                    min={toIsoDateStr(new Date())}
                    value={form.event_date}
                    onChange={(e) => setForm((p) => ({ ...p, event_date: e.target.value }))}
                    className="block h-11 w-full min-w-0 max-w-full appearance-none rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 tabular-nums"
                  />
                </div>
              </div>
              <div className="min-w-0">
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  Start Time <span className="text-red-600">*</span>
                </label>
                <input
                  type="time"
                  required
                  value={form.start_time}
                  onChange={(e) => setForm((p) => ({ ...p, start_time: e.target.value }))}
                  className="block h-11 w-full min-w-0 max-w-full appearance-none rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 tabular-nums"
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  Duration <span className="text-red-600">*</span>
                </label>
                <AppSelect
                  value={form.duration_label}
                  onValueChange={(val) => setForm((p) => ({ ...p, duration_label: val }))}
                  options={DURATION_OPTIONS.map((d) => ({
                    value: d.label,
                    label: d.label,
                    className:
                      "text-stone-800 hover:bg-stone-100 data-[highlighted]:bg-stone-100 data-[highlighted]:text-stone-900 data-[state=checked]:bg-stone-900/10 data-[state=checked]:text-stone-900",
                  }))}
                  className="h-11 w-full min-w-0 text-sm text-stone-900"
                  style={{ backgroundColor: "#ffffff", color: "#1c1917", borderColor: "#d6d3d1" }}
                  contentClassName="bg-white border-stone-200 text-stone-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-600">
              <span className="inline-flex items-center gap-1.5 font-medium text-stone-800 tabular-nums">
                <CalendarDays size={14} className="text-stone-500" />
                Estimasi Slot: {formatDateLongId(form.event_date)} · {form.start_time}–{computedEndTime} WIB
              </span>
              <span className="text-stone-500">
                {checkingSlots
                  ? "Mengecek jadwal ruangan..."
                  : busySlots.length > 0
                    ? `${busySlots.length} slot sudah terisi di tanggal ini`
                    : "Semua ruangan tersedia di tanggal ini"}
              </span>
            </div>

            {/* Room Image Cards with Live Conflict Status */}
            <div>
              <label className="mb-2.5 block text-sm font-semibold text-stone-800">
                Which space would you prefer? <span className="text-red-600">*</span>
              </label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {(outlet.rooms || []).map((room) => {
                  const isSelected = selectedRoom?.id === room.id;
                  const roomBusy = slotsByRoom[room.id] || [];
                  const conflictHere = roomBusy.find((s) =>
                    checkTimeOverlap(form.start_time, computedEndTime, s.start_time, s.end_time)
                  );
                  const roomImg = resolveBookingMediaUrl(room.image_url, resolvedRoomSlug);

                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, room_id: room.id }))}
                      className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all ${
                        conflictHere
                          ? isSelected
                            ? "border-red-600 bg-red-50/40 ring-2 ring-red-200"
                            : "border-red-200 bg-stone-50 opacity-85"
                          : isSelected
                            ? "border-stone-900 bg-white ring-2 ring-stone-900/15"
                            : "border-stone-200 bg-white hover:border-stone-400"
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
                        {roomImg && !brokenImages[room.id] ? (
                          <img
                            src={roomImg}
                            alt={room.name}
                            referrerPolicy="no-referrer"
                            onError={() => setBrokenImages((p) => ({ ...p, [room.id]: true }))}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <RoomPhotoFallback name={room.name} accentColor={room.color || accent} />
                        )}
                        <div className="absolute right-2.5 top-2.5">
                          {isSelected && !conflictHere && (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-stone-900 text-white shadow">
                              <Check size={13} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-1 flex-col p-3.5">
                        <p className="text-sm font-bold text-stone-900">{room.name}</p>
                        <p className="mt-0.5 text-xs font-medium text-stone-500">
                          {room.capacity_label || `up to ${room.max_pax} people`}
                        </p>
                        <p className="mt-2 flex-1 text-xs leading-relaxed text-stone-600">
                          {room.description}
                        </p>

                        <div className="mt-3 border-t border-stone-100 pt-2.5 text-[11px]">
                          {conflictHere ? (
                            <p className="font-semibold text-red-600 tabular-nums">
                              Penuh pada {conflictHere.start_time}–{conflictHere.end_time} ({conflictHere.status === "hold" ? "Hold" : "Booked"})
                            </p>
                          ) : roomBusy.length > 0 ? (
                            <p className="text-amber-700 tabular-nums">
                              Terisi: {roomBusy.map((s) => `${s.start_time}–${s.end_time}`).join(", ")}
                            </p>
                          ) : (
                            <p className="font-medium text-emerald-700">Tersedia di jam pilihan</p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedRoomConflict && (
                <div className="mt-4 flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
                  <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
                  <div>
                    <p className="font-bold">Jadwal Ruangan Sudah Terisi (Tidak Dapat Dibooking)</p>
                    <p className="mt-0.5 text-xs text-red-800">
                      <strong>{selectedRoom?.name}</strong> pada {formatDateLongId(form.event_date)} sudah terpakai pukul{" "}
                      <span className="font-mono font-bold tabular-nums">
                        {selectedRoomConflict.start_time}–{selectedRoomConflict.end_time} WIB
                      </span>
                      . Silakan ubah jam mulai, pilih tanggal lain, atau pilih ruangan lain yang tersedia.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 3: Event Details & Facilities */}
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7 space-y-5">
            <div>
              <h3 className="text-base font-bold text-stone-900">03. Detail Acara & Fasilitas</h3>
              <p className="mt-0.5 text-xs text-stone-500">Bantu tim kami menyiapkan tata ruang dan kebutuhan teknis terbaik.</p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                Tell us a little about your event <span className="text-red-600">*</span>
              </label>
              <textarea
                required
                rows={3}
                value={form.event_description}
                onChange={(e) => setForm((p) => ({ ...p, event_description: e.target.value }))}
                placeholder="Contoh: Gathering komunitas desain, birthday dinner, team quarterly meeting, atau workshop kreatif..."
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  How many people are you expecting? <span className="text-red-600">*</span>
                </label>
                <AppSelect
                  value={form.expected_pax}
                  onValueChange={(val) => setForm((p) => ({ ...p, expected_pax: val }))}
                  options={EXPECTED_PAX_OPTIONS.map((opt) => ({
                    value: opt,
                    label: opt,
                    className:
                      "text-stone-800 hover:bg-stone-100 data-[highlighted]:bg-stone-100 data-[highlighted]:text-stone-900 data-[state=checked]:bg-stone-900/10 data-[state=checked]:text-stone-900",
                  }))}
                  className="h-11 w-full min-w-0 text-sm text-stone-900"
                  style={{ backgroundColor: "#ffffff", color: "#1c1917", borderColor: "#d6d3d1" }}
                  contentClassName="bg-white border-stone-200 text-stone-900"
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1.5 block text-sm font-semibold text-stone-800">
                  Is your event open to the public or invite-only?
                </label>
                <AppSelect
                  value={form.event_access}
                  onValueChange={(val) => setForm((p) => ({ ...p, event_access: val }))}
                  options={EVENT_ACCESS_OPTIONS.map((opt) => ({
                    value: opt,
                    label: opt,
                    className:
                      "text-stone-800 hover:bg-stone-100 data-[highlighted]:bg-stone-100 data-[highlighted]:text-stone-900 data-[state=checked]:bg-stone-900/10 data-[state=checked]:text-stone-900",
                  }))}
                  className="h-11 w-full min-w-0 text-sm text-stone-900"
                  style={{ backgroundColor: "#ffffff", color: "#1c1917", borderColor: "#d6d3d1" }}
                  contentClassName="bg-white border-stone-200 text-stone-900"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-stone-800">
                What facilities or setup will you need? <span className="text-red-600">*</span>
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {FACILITY_OPTIONS.map((item) => {
                  const checked = form.facilities.includes(item);
                  return (
                    <label
                      key={item}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                        checked
                          ? "border-stone-900 bg-stone-50 font-semibold text-stone-900"
                          : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFacility(item)}
                        className="h-4 w-4 accent-stone-900"
                      />
                      <span>{item}</span>
                    </label>
                  );
                })}
              </div>
              {form.facilities.includes("Other") && (
                <input
                  type="text"
                  value={form.facility_other}
                  onChange={(e) => setForm((p) => ({ ...p, facility_other: e.target.value }))}
                  placeholder="Tuliskan kebutuhan setup tambahan lainnya"
                  className="mt-2.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900"
                />
              )}
            </div>

            {/* TixFly.id Ticketing */}
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-semibold text-stone-900">
                  Would you like to use our free ticketing system by TixFly.id?{" "}
                  <span className="text-red-600">*</span>
                </label>
                {outlet.tixfly_url && (
                  <a
                    href={outlet.tixfly_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold underline"
                    style={{ color: accent }}
                  >
                    Lihat contoh TixFly.id
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TIXFLY_OPTIONS.map((opt) => {
                  const active = form.use_tixfly === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, use_tixfly: opt }))}
                      className={`rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                        active
                          ? "border-stone-900 bg-stone-900 text-white"
                          : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 4: Confirmation & Optional DP Receipt */}
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7 space-y-5">
            <div>
              <h3 className="text-base font-bold text-stone-900">04. Konfirmasi & Bukti Booking Fee (Opsional)</h3>
            </div>

            <div className="space-y-2.5">
              <p className="text-sm font-semibold text-stone-800">
                Final Confirmation <span className="text-red-600">*</span>
              </p>
              {(outlet.terms || []).map((term, idx) => (
                <label
                  key={idx}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 text-sm text-stone-700 hover:bg-stone-50"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form.termsChecked[idx])}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setForm((p) => {
                        const next = [...p.termsChecked];
                        next[idx] = checked;
                        return { ...p, termsChecked: next };
                      });
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-stone-900"
                  />
                  <span className="leading-relaxed">{term}</span>
                </label>
              ))}
            </div>

            {/* Optional Receipt / Invoice Proof Upload -> Booking Attachments */}
            <div className="border-t border-stone-100 pt-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-stone-800">
                    Lampiran Bukti Pembayaran / Bukti Invoice <span className="text-xs font-normal text-stone-500">(Opsional)</span>
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Jika Anda sudah melakukan transfer Booking Fee (DP) atau memiliki bukti invoice, unggah di sini (JPG/PNG/PDF, maks. 10 MB). File otomatis masuk ke lampiran booking &amp; invoice.
                  </p>
                </div>
                {selectedRoom?.dp_default > 0 && (
                  <span className="text-xs font-semibold text-stone-700 tabular-nums">
                    DP Standar: {formatRupiah(selectedRoom.dp_default)}
                  </span>
                )}
              </div>

              {outlet.bank_info?.account_number && (
                <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-xs text-stone-700">
                  <span className="font-semibold text-stone-900">Rekening Transfer:</span>{" "}
                  {outlet.bank_info.bank_name} ·{" "}
                  <span className="font-mono font-bold tabular-nums">{outlet.bank_info.account_number}</span> a.n.{" "}
                  {outlet.bank_info.account_holder}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleUploadReceipt}
                className="hidden"
              />

              {form.attachments && form.attachments.length > 0 && (
                <div className="mt-3 space-y-2">
                  {form.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-emerald-900">
                        <FileText size={16} className="shrink-0 text-emerald-700" />
                        <span className="truncate">{att.name || "Lampiran terunggah"}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => {
                            const nextAtts = (p.attachments || []).filter((x) => x.id !== att.id);
                            return {
                              ...p,
                              attachments: nextAtts,
                              dp_receipt_url: nextAtts[0]?.url || "",
                              dp_receipt_name: nextAtts[0]?.name || "",
                            };
                          })
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-stone-600 hover:bg-stone-100"
                        title="Hapus file"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={uploadingReceipt}
                onClick={() => fileInputRef.current?.click()}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 px-4 py-4 text-sm font-semibold text-stone-700 hover:border-stone-400 hover:bg-stone-100 disabled:opacity-60"
              >
                <Upload size={16} />
                {uploadingReceipt
                  ? "Mengunggah lampiran..."
                  : form.attachments?.length > 0
                    ? "Tambah Lampiran Bukti Transfer / Invoice"
                    : "Pilih File Bukti Transfer / Invoice (Maks. 10 MB)"}
              </button>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting || Boolean(selectedRoomConflict) || !allTermsAccepted}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                style={{ backgroundColor: selectedRoomConflict ? "#DC2626" : accent }}
              >
                {submitting
                  ? "Mengirim Pengajuan Booking..."
                  : selectedRoomConflict
                    ? "Slot Ruangan Bentrok — Pilih Jam atau Ruangan Lain"
                    : "Submit Booking Request"}
              </button>
              {!allTermsAccepted && !selectedRoomConflict && (
                <p className="mt-2 text-center text-xs text-stone-500">
                  Centang seluruh konfirmasi S&K di atas untuk mengaktifkan tombol kirim.
                </p>
              )}
            </div>
          </section>
        </form>
      </main>
      <button
        type="button"
        onClick={() => {
          const host = document.getElementById("root");
          if (host) host.scrollTo({ top: 0, behavior: "smooth" });
          else window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        aria-label="Kembali ke atas"
        className={`asli-back-to-top fixed right-4 bottom-5 z-40 inline-flex h-10 w-10 items-center justify-center rounded-full border border-stone-200 bg-white/95 text-stone-800 shadow-lg backdrop-blur-md hover:bg-stone-50 cursor-pointer ${
          showBackToTop
            ? "pointer-events-auto translate-y-0 opacity-100 scale-100"
            : "pointer-events-none translate-y-3 opacity-0 scale-95"
        }`}
      >
        <ArrowUp size={17} strokeWidth={2.4} />
      </button>
    </div>
  );
}
