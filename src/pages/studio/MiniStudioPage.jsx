import { Suspense, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Palette,
  Cake,
  Award,
  Sparkles,
  RefreshCw,
  Send,
  Camera,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  CalendarDays,
  Image as ImageIcon,
  Pencil,
  FileText,
  Users,
  Download,
  Move,
  RotateCcw,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { useSmoothExpandWidth } from "../../lib/useSmoothExpandWidth";
import { PageHeader, ExpandWidthButton, Avatar } from "../../components/common";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";
import HoldToConfirmButton from "../../components/ui/HoldToConfirmButton";
import PortraitCropperModal from "../../components/PortraitCropperModal";
import { lazyWithRetry } from "../../lib/lazyWithRetry";
import { preloadRoute } from "../../lib/routePreload";
import {
  readCachedMiniStudioOverview,
  writeCachedMiniStudioOverview,
} from "../../lib/miniStudioCache";
import {
  CANVAS_W,
  CANVAS_H,
  MONTHS_ID,
  distributeSlides,
  ensureStudioGoogleFontsLoaded,
  formatIndonesianDate,
  loadCustomFontsIntoDocument,
  renderTemplateToCanvas,
  renderTemplateToBlob,
  resolveDynamicText,
} from "./studioCanvasEngine";

const loadCanvaStudioEditor = () => import("./CanvaStudioEditor");
const CanvaStudioEditor = lazyWithRetry(loadCanvaStudioEditor, "mini_studio_editor");
const loadAsliStudioConsole = () => import("../asli-studio/AsliStudioConsole");
const AsliStudioConsole = lazyWithRetry(loadAsliStudioConsole, "asli_studio_embedded");

function StudioModeSwitcher({ mode, onSelect, onPreloadAsliStudio }) {
  const isAsli = mode === "aslistudio";
  return (
    <div
      role="tablist"
      aria-label="Pilih mode studio"
      data-testid="studio-mode-switcher"
      className="relative inline-grid h-10 grid-cols-2 items-center gap-1 rounded-full border border-border bg-surface2/90 p-1 shadow-xs select-none shrink-0"
    >
      <span
        aria-hidden="true"
        className={`studio-switcher-thumb pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-6px)] rounded-full ${
          isAsli
            ? "bg-brand shadow-[0_2px_12px_rgba(255,83,100,0.38)]"
            : "bg-surface shadow-sm ring-1 ring-black/5 dark:ring-white/10"
        }`}
        style={{
          transform: isAsli ? "translate3d(calc(100% + 4px), 0, 0)" : "translate3d(0, 0, 0)",
        }}
      />
      <button
        type="button"
        role="tab"
        aria-selected={!isAsli}
        data-testid="switch-mode-mini-studio"
        onClick={(e) => onSelect("mini", e)}
        className={`relative z-10 inline-flex h-[30px] items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
          !isAsli ? "text-ink" : "text-sub hover:text-ink"
        }`}
      >
        <Palette size={13} className={!isAsli ? "text-brand shrink-0" : "shrink-0"} />
        <span>Mini Studio</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={isAsli}
        data-testid="open-asli-studio-btn"
        onMouseEnter={onPreloadAsliStudio}
        onFocus={onPreloadAsliStudio}
        onClick={(e) => onSelect("aslistudio", e)}
        className={`relative z-10 inline-flex h-[30px] items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
          isAsli ? "text-white" : "text-sub hover:text-ink"
        }`}
      >
        <span>aslistudio</span>
        <Sparkles size={13} className={isAsli ? "shrink-0 text-white" : "shrink-0 text-brand"} />
      </button>
    </div>
  );
}

function LiveTemplateCanvasPreview({
  template,
  context,
  className = "",
  fontsTick = 0,
  interactiveDrag = false,
  selectedSlotIdx = null,
  onSelectSlot = null,
  getSlotAdjust = null,
  onChangeSlotAdjust = null,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const [rendering, setRendering] = useState(false);
  const [slotBoxes, setSlotBoxes] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas || !template) return;
    const spinnerTimer = setTimeout(() => {
      if (!cancelled) setRendering(true);
    }, 180);
    renderTemplateToCanvas(canvas, template, context).then((res) => {
      clearTimeout(spinnerTimer);
      if (!cancelled) {
        if (Array.isArray(res?.slotBoxes)) setSlotBoxes(res.slotBoxes);
        setRendering(false);
      }
    });
    return () => {
      cancelled = true;
      clearTimeout(spinnerTimer);
    };
  }, [template, context, fontsTick]);

  const handleSlotPointerDown = (e, sb) => {
    if (!interactiveDrag || !onChangeSlotAdjust) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectSlot?.(sb.idx);

    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const orig = getSlotAdjust?.(sb.idx) || { x: 0, y: 0, zoom: 1 };
    const startX = e.clientX;
    const startY = e.clientY;
    const photoW = Math.max(120, Number(sb.photoW || sb.w || 400));
    const photoH = Math.max(120, Number(sb.photoH || sb.h || 300));
    const isSingle = template?.layout_mode !== "collage";

    const onMove = (ev) => {
      const dxCanvas = ((ev.clientX - startX) / rect.width) * CANVAS_W;
      const dyCanvas = ((ev.clientY - startY) / rect.height) * CANVAS_H;
      const deltaPanX = dxCanvas / Math.max(110, photoW * 0.45);
      const deltaPanY = dyCanvas / Math.max(110, photoH * 0.45);
      const nextX = Math.max(-1, Math.min(1, Number((orig.x + deltaPanX).toFixed(3))));
      const nextY = Math.max(-1, Math.min(1, Number((orig.y + deltaPanY).toFixed(3))));
      const nextZoom = isSingle && orig.zoom <= 1.01 ? 1.15 : orig.zoom;
      onChangeSlotAdjust(sb.idx, { x: nextX, y: nextY, zoom: nextZoom });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      ref={wrapRef}
      className={`relative overflow-hidden rounded-2xl border border-border bg-slate-950 select-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="block h-full w-full object-contain"
      />
      {interactiveDrag &&
        slotBoxes.map((sb) => {
          const isSel = selectedSlotIdx === sb.idx;
          return (
            <div
              key={`prev_slot_${sb.idx}`}
              onPointerDown={(e) => handleSlotPointerDown(e, sb)}
              title={sb.empName ? `Seret untuk geser posisi foto ${sb.empName}` : "Seret untuk geser posisi foto"}
              className={`absolute z-10 cursor-grab active:cursor-grabbing transition-[box-shadow] ${
                isSel
                  ? "ring-2 ring-brand ring-inset bg-brand/[0.04]"
                  : "hover:ring-1 hover:ring-white/55 hover:ring-inset"
              }`}
              style={{
                left: `${((sb.photoX ?? sb.x) / CANVAS_W) * 100}%`,
                top: `${((sb.photoY ?? sb.y) / CANVAS_H) * 100}%`,
                width: `${((sb.photoW ?? sb.w) / CANVAS_W) * 100}%`,
                height: `${((sb.photoH ?? sb.h) / CANVAS_H) * 100}%`,
              }}
            >
              {isSel && (
                <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                  <Move size={10} />
                  <span>Geser Foto</span>
                </span>
              )}
            </div>
          );
        })}
      {rendering && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/25">
          <Loader2 size={18} className="animate-spin text-white" />
        </div>
      )}
    </div>
  );
}

export default function MiniStudioPage() {
  const { me, ws, canAccessMiniStudio, currentRoomSlug, subscribe, reloadUsers } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { wideLayout, toggleWideLayout, containerRef } = useSmoothExpandWidth("mini_studio");

  const roomPrefix = currentRoomSlug ? `/w/${currentRoomSlug}` : "";

  const urlMode = searchParams.get("mode");
  const savedStudioMode = useMemo(() => {
    try {
      return localStorage.getItem("ministudio_mode_v1");
    } catch {
      return null;
    }
  }, []);
  const initialMode =
    urlMode === "aslistudio" || (!urlMode && savedStudioMode === "aslistudio") ? "aslistudio" : "mini";
  const [studioMode, setStudioMode] = useState(initialMode);
  const [hasOpenedAsliStudio, setHasOpenedAsliStudio] = useState(() => initialMode === "aslistudio");
  const studioShellRef = useRef(null);

  // Keep studioMode synced if URL query changes externally (e.g. browser back/forward)
  useEffect(() => {
    if (urlMode === "aslistudio" || urlMode === "mini") {
      setStudioMode((prev) => (prev === urlMode ? prev : urlMode));
    }
  }, [urlMode]);

  useEffect(() => {
    try {
      localStorage.setItem("ministudio_mode_v1", studioMode);
    } catch {}
    if (studioMode === "aslistudio") {
      setHasOpenedAsliStudio(true);
    } else {
      document.title = "aslispace";
    }
  }, [studioMode]);

  // Quietly preload AsliStudio chunk shortly after landing on Mini Studio so first switch is seamless
  useEffect(() => {
    const t = window.setTimeout(() => {
      preloadRoute("/aslistudio");
      void loadAsliStudioConsole();
    }, 550);
    return () => window.clearTimeout(t);
  }, []);

  const handlePreloadAsliStudio = useCallback(() => {
    preloadRoute("/aslistudio");
    void loadAsliStudioConsole();
  }, []);

  const handleSwitchStudioMode = useCallback(
    (nextMode) => {
      if (nextMode === studioMode) return;
      try {
        localStorage.setItem("ministudio_mode_v1", nextMode);
      } catch {}
      if (nextMode === "aslistudio") {
        setHasOpenedAsliStudio(true);
      }
      setStudioMode(nextMode);

      startTransition(() => {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set("mode", nextMode === "aslistudio" ? "aslistudio" : "mini");
        setSearchParams(nextParams, { replace: true });
      });
    },
    [studioMode, searchParams, setSearchParams]
  );

  const [activeTab, setActiveTab] = useState(() => {
    const qTab = searchParams.get("tab");
    if (qTab === "editor" || qTab === "review") return qTab;
    try {
      return localStorage.getItem("ministudio_tab_v1") === "editor" ? "editor" : "review";
    } catch {
      return "review";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("ministudio_tab_v1", activeTab);
    } catch {}
  }, [activeTab]);
  const [reviewMode, setReviewMode] = useState("birthday"); // "birthday" | "anniversary"
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  const initialCachedRef = useRef(undefined);
  if (initialCachedRef.current === undefined) {
    initialCachedRef.current = readCachedMiniStudioOverview(me?.user_id, selectedMonth);
  }
  const [overview, setOverview] = useState(() => initialCachedRef.current);
  const [loading, setLoading] = useState(() => !initialCachedRef.current);
  const [refreshing, setRefreshing] = useState(false);
  const [fontsTick, setFontsTick] = useState(0);

  // Selected templates for review
  const [selectedBdayTplId, setSelectedBdayTplId] = useState("");
  const [selectedAnnivTplId, setSelectedAnnivTplId] = useState("");
  const [editorTargetTplId, setEditorTargetTplId] = useState(null);

  // Birthday Review & Publish modal
  const [reviewBdayEmp, setReviewBdayEmp] = useState(null);
  const [bdayCaption, setBdayCaption] = useState("");
  const [bdayPhotoAdjust, setBdayPhotoAdjust] = useState({ x: 0, y: 0, zoom: 1 });
  const [publishingBday, setPublishingBday] = useState(false);

  // Work Anniversary multi-slide state (max 4/slide, flexible balanced or sequential split)
  const [annivSlideIdx, setAnnivSlideIdx] = useState(0);
  const [annivSplitMode, setAnnivSplitMode] = useState("balanced"); // "balanced" | "sequential"
  const [excludedAnnivIds, setExcludedAnnivIds] = useState([]);
  const [annivOrderIds, setAnnivOrderIds] = useState([]);
  const [annivSlotOffsets, setAnnivSlotOffsets] = useState({}); // { [user_id]: { x, y, zoom } }
  const [activeAnnivSlotIdx, setActiveAnnivSlotIdx] = useState(null);
  const [annivCaption, setAnnivCaption] = useState("");
  const [annivCaptionTouched, setAnnivCaptionTouched] = useState(false);
  const [publishingAnniv, setPublishingAnniv] = useState(false);
  const [downloadingAnniv, setDownloadingAnniv] = useState(false);
  const [annivPublishProgress, setAnnivPublishProgress] = useState("");

  // Quick 3:4 Portrait Upload Cropper (for HR/Studio users right from Review Queue)
  const [cropTargetEmp, setCropTargetEmp] = useState(null);
  const [cropperOpen, setCropperOpen] = useState(false);

  // Custom Template Publish modal
  const [customPublishDraft, setCustomPublishDraft] = useState(null); // { template, context }
  const [customCaption, setCustomCaption] = useState("");
  const [customTopic, setCustomTopic] = useState("MiniStudio");
  const [customMentionIds, setCustomMentionIds] = useState([]);
  const [publishingCustom, setPublishingCustom] = useState(false);

  useEffect(() => {
    ensureStudioGoogleFontsLoaded();
  }, []);

  const fetchOverview = useCallback(
    async ({ silent = false, monthOverride = null } = {}) => {
      if (!canAccessMiniStudio) {
        setLoading(false);
        return;
      }
      const m = monthOverride || selectedMonth;
      const cachedForMonth = !silent ? readCachedMiniStudioOverview(me?.user_id, m) : null;
      if (cachedForMonth) {
        setOverview((prev) => prev || cachedForMonth);
        setLoading(false);
      } else if (!silent) {
        setLoading((prev) => (overview ? prev : true));
      }
      setRefreshing(true);
      try {
        const { data } = await api.get("/mini-studio/overview", {
          params: { month: m },
          ...(silent ? { noCache: true } : {}),
        });
        setOverview(data);
        writeCachedMiniStudioOverview(data, me?.user_id, m);
        setLoading(false);
        if (Array.isArray(data?.fonts) && data.fonts.length > 0) {
          void loadCustomFontsIntoDocument(data.fonts).then(() => {
            setFontsTick((x) => x + 1);
          });
        }
      } catch (err) {
        if (!silent && !overview) toast.error(errMsg(err, "Gagal memuat data Mini Studio."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [canAccessMiniStudio, selectedMonth, me?.user_id, overview]
  );

  useEffect(() => {
    if (canAccessMiniStudio) {
      void fetchOverview({ silent: Boolean(overview) });
    }
  }, [canAccessMiniStudio, selectedMonth]);

  // Realtime sync on mini_studio:changed or hr:changed
  useEffect(() => {
    if (!subscribe || !canAccessMiniStudio) return undefined;
    return subscribe((msg) => {
      if (msg?.type === "mini_studio:changed" || msg?.type === "hr:changed") {
        void fetchOverview({ silent: true });
      }
    });
  }, [subscribe, canAccessMiniStudio, fetchOverview]);

  // Deep-link from H-3 reminder notification (?tab=review&uploadFor=user_xxx)
  const handledDeepLinkRef = useRef("");
  useEffect(() => {
    const uploadFor = searchParams.get("uploadFor");
    if (!uploadFor || !overview?.employees || handledDeepLinkRef.current === uploadFor) return;
    const emp = overview.employees.find((e) => e.user_id === uploadFor);
    if (emp) {
      handledDeepLinkRef.current = uploadFor;
      setActiveTab("review");
      setReviewMode("birthday");
      setCropTargetEmp(emp);
      setCropperOpen(true);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("uploadFor");
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, overview, setSearchParams]);

  const templates = overview?.templates || [];
  const fonts = overview?.fonts || [];
  const assets = overview?.assets || [];
  const employees = overview?.employees || [];
  const workspaceName = overview?.workspace_name || ws?.brand_name || ws?.name || "ASLI";
  const assistantName = overview?.assistant_name || ws?.assistant_name || "ASLI Assistant";

  const birthdayTemplates = useMemo(() => {
    const list = templates.filter((t) => t.category === "birthday" || t.layout_mode === "single");
    return list.length > 0 ? list : templates;
  }, [templates]);

  const anniversaryTemplates = useMemo(() => {
    const list = templates.filter((t) => t.category === "anniversary" || t.layout_mode === "collage");
    return list.length > 0 ? list : templates;
  }, [templates]);

  const activeBdayTemplate = useMemo(() => {
    if (selectedBdayTplId) {
      const f = templates.find((t) => t.id === selectedBdayTplId);
      if (f) return f;
    }
    return (
      templates.find((t) => t.category === "birthday" && t.is_default) ||
      templates.find((t) => t.category === "birthday") ||
      birthdayTemplates[0] ||
      null
    );
  }, [templates, selectedBdayTplId, birthdayTemplates]);

  const activeAnnivTemplate = useMemo(() => {
    if (selectedAnnivTplId) {
      const f = templates.find((t) => t.id === selectedAnnivTplId);
      if (f) return f;
    }
    return (
      templates.find((t) => t.category === "anniversary" && t.is_default) ||
      templates.find((t) => t.category === "anniversary") ||
      anniversaryTemplates[0] ||
      null
    );
  }, [templates, selectedAnnivTplId, anniversaryTemplates]);

  // Anniversary slides distributed cleanly (strictly max 4 per slide, flexible for 1, 4, 5, 9, etc.)
  const annivQueue = overview?.anniversary_queue || null;
  const rawAnnivEmployees = annivQueue?.employees || [];

  const annivEmployees = useMemo(() => {
    if (!Array.isArray(annivOrderIds) || annivOrderIds.length === 0) return rawAnnivEmployees;
    const byId = new Map(rawAnnivEmployees.map((e) => [e.user_id, e]));
    const ordered = [];
    annivOrderIds.forEach((id) => {
      if (byId.has(id)) {
        ordered.push(byId.get(id));
        byId.delete(id);
      }
    });
    for (const rem of byId.values()) ordered.push(rem);
    return ordered;
  }, [rawAnnivEmployees, annivOrderIds]);

  const includedAnnivEmployees = useMemo(
    () => annivEmployees.filter((e) => !excludedAnnivIds.includes(e.user_id)),
    [annivEmployees, excludedAnnivIds]
  );

  const annivSlides = useMemo(
    () => distributeSlides(includedAnnivEmployees, 4, annivSplitMode),
    [includedAnnivEmployees, annivSplitMode]
  );

  const safeAnnivSlideIdx = Math.min(annivSlideIdx, Math.max(0, annivSlides.length - 1));

  const slideIndexByUserId = useMemo(() => {
    const map = {};
    annivSlides.forEach((slide, sIdx) => {
      slide.forEach((emp, slotIdx) => {
        if (emp?.user_id) {
          map[emp.user_id] = { slideIdx: sIdx, slotIdx };
        }
      });
    });
    return map;
  }, [annivSlides]);

  useEffect(() => {
    setAnnivSlideIdx(0);
    setExcludedAnnivIds([]);
    setAnnivOrderIds([]);
    setActiveAnnivSlotIdx(null);
    setAnnivCaptionTouched(false);
  }, [selectedMonth]);

  useEffect(() => {
    if (annivSlideIdx > Math.max(0, annivSlides.length - 1)) {
      setAnnivSlideIdx(Math.max(0, annivSlides.length - 1));
    }
  }, [annivSlideIdx, annivSlides.length]);

  // Populate default anniversary caption whenever month/template/included employees update (if user hasn't manually edited)
  useEffect(() => {
    if (annivCaptionTouched || !activeAnnivTemplate || !annivQueue) return;
    const resolved = resolveDynamicText(activeAnnivTemplate.caption_template || "", {
      employees: includedAnnivEmployees,
      monthName: annivQueue.month_name,
      year: annivQueue.year,
      workspaceName,
      totalSlides: annivSlides.length,
    });
    setAnnivCaption(resolved);
  }, [activeAnnivTemplate, annivQueue, includedAnnivEmployees, annivSlides.length, workspaceName, annivCaptionTouched]);

  // Keep reviewBdayEmp fresh when portrait gets updated
  useEffect(() => {
    if (!reviewBdayEmp || !overview) return;
    const allBdays = [
      ...(overview.birthday_queue?.today || []),
      ...(overview.birthday_queue?.upcoming || []),
      ...(overview.birthday_queue?.published || []),
    ];
    const updated = allBdays.find((e) => e.user_id === reviewBdayEmp.user_id);
    if (updated && updated.portrait_photo_url !== reviewBdayEmp.portrait_photo_url) {
      setReviewBdayEmp(updated);
    }
  }, [overview, reviewBdayEmp]);

  const openBirthdayReview = (emp) => {
    setReviewBdayEmp(emp);
    setBdayPhotoAdjust({ x: 0, y: 0, zoom: 1 });
    const tplCaption = activeBdayTemplate?.caption_template || "Selamat Ulang Tahun {{mention}}! 🎉🎂\n#UlangTahun";
    setBdayCaption(
      resolveDynamicText(tplCaption, {
        employee: emp,
        dateIso: overview?.wib_today,
        workspaceName,
      })
    );
  };

  const moveAnnivParticipant = (userId, delta) => {
    const baseIds = annivEmployees.map((e) => e.user_id);
    const idx = baseIds.indexOf(userId);
    const target = idx + delta;
    if (idx === -1 || target < 0 || target >= baseIds.length) return;
    const next = [...baseIds];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setAnnivOrderIds(next);
  };

  const handleSaveCroppedPortrait = async ({ url, id }) => {
    if (!cropTargetEmp?.user_id) return;
    await api.patch(`/mini-studio/employees/${cropTargetEmp.user_id}/portrait`, {
      portrait_photo_url: url,
      portrait_photo_id: id,
    });
    toast.success(`Foto 3:4 ${cropTargetEmp.name} tersimpan & disinkronkan ke Data Kepegawaian.`);
    reloadUsers?.();
    await fetchOverview({ silent: true });
  };

  const handlePublishBirthday = async () => {
    if (!reviewBdayEmp || publishingBday) return;
    setPublishingBday(true);
    try {
      const attachments = [];
      const hasPortrait = Boolean(reviewBdayEmp.portrait_photo_url);

      if (hasPortrait && activeBdayTemplate) {
        await loadCustomFontsIntoDocument(fonts);
        const blob = await renderTemplateToBlob(
          activeBdayTemplate,
          {
            employee: reviewBdayEmp,
            dateIso: overview?.wib_today,
            workspaceName,
            photoAdjust: bdayPhotoAdjust,
            showPlaceholder: false,
          },
          "image/png",
          0.95
        );
        const slug = String(reviewBdayEmp.name || "birthday")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        const file = new File([blob], `birthday-${slug}-${Date.now()}.png`, { type: "image/png" });
        const up = await uploadFile(file, { skipCompress: true });
        attachments.push({
          id: up.id,
          name: up.name || file.name,
          url: up.url || `/api/files/${up.id}`,
          content_type: "image/png",
          size: up.size || blob.size,
        });
      }

      const { data } = await api.post("/mini-studio/publish", {
        mode: "birthday",
        target_user_id: reviewBdayEmp.user_id,
        target_year: reviewBdayEmp.target_year,
        template_id: activeBdayTemplate?.id || "",
        caption: bdayCaption.trim(),
        topic: "UlangTahun",
        mention_ids: [reviewBdayEmp.user_id],
        attachments,
      });

      setReviewBdayEmp(null);
      await fetchOverview({ silent: true });
      toast.success(
        hasPortrait
          ? `Kartu ulang tahun ${reviewBdayEmp.name} diterbitkan di Beranda oleh ${assistantName}!`
          : `Ucapan ulang tahun teks untuk ${reviewBdayEmp.name} diterbitkan di Beranda oleh ${assistantName}!`,
        {
          action: data?.post_id
            ? {
                label: "Lihat di Beranda",
                onClick: () => navigate(`${roomPrefix}/beranda/${data.post_id}`),
              }
            : undefined,
        }
      );
    } catch (err) {
      toast.error(errMsg(err, "Gagal menerbitkan ucapan ulang tahun."));
    } finally {
      setPublishingBday(false);
    }
  };

  const handlePublishAnniversary = async () => {
    if (!activeAnnivTemplate || annivSlides.length === 0 || includedAnnivEmployees.length === 0 || publishingAnniv) return;
    setPublishingAnniv(true);
    try {
      await loadCustomFontsIntoDocument(fonts);
      const attachments = [];
      for (let i = 0; i < annivSlides.length; i += 1) {
        setAnnivPublishProgress(`Merender & mengunggah slide ${i + 1} dari ${annivSlides.length}...`);
        const slideEmps = annivSlides[i];
        const blob = await renderTemplateToBlob(
          activeAnnivTemplate,
          {
            slideEmployees: slideEmps,
            employees: includedAnnivEmployees,
            slideIndex: i,
            totalSlides: annivSlides.length,
            slotOffsetsByUserId: annivSlotOffsets,
            monthName: annivQueue?.month_name,
            year: annivQueue?.year,
            workspaceName,
            showPlaceholder: false,
          },
          "image/png",
          0.94
        );
        const file = new File(
          [blob],
          `work-anniversary-${annivQueue?.month_key || selectedMonth}-slide-${i + 1}.png`,
          { type: "image/png" }
        );
        const up = await uploadFile(file, { skipCompress: true });
        attachments.push({
          id: up.id,
          name: up.name || file.name,
          url: up.url || `/api/files/${up.id}`,
          content_type: "image/png",
          size: up.size || blob.size,
        });
      }

      setAnnivPublishProgress(`Menerbitkan postingan lewat ${assistantName}...`);
      const { data } = await api.post("/mini-studio/publish", {
        mode: "anniversary",
        month_key: annivQueue?.month_key || selectedMonth,
        template_id: activeAnnivTemplate.id,
        caption: annivCaption.trim(),
        topic: "WorkAnniversary",
        mention_ids: includedAnnivEmployees.map((e) => e.user_id),
        attachments,
      });

      await fetchOverview({ silent: true });
      toast.success(
        `Work Anniversary ${annivQueue?.month_name} (${attachments.length} slide, ${includedAnnivEmployees.length} karyawan) diterbitkan oleh ${assistantName}!`,
        {
          action: data?.post_id
            ? {
                label: "Lihat di Beranda",
                onClick: () => navigate(`${roomPrefix}/beranda/${data.post_id}`),
              }
            : undefined,
        }
      );
    } catch (err) {
      toast.error(errMsg(err, "Gagal menerbitkan Work Anniversary."));
    } finally {
      setPublishingAnniv(false);
      setAnnivPublishProgress("");
    }
  };

  const handleDownloadAllAnnivSlides = async () => {
    if (!activeAnnivTemplate || annivSlides.length === 0 || downloadingAnniv) return;
    setDownloadingAnniv(true);
    try {
      await loadCustomFontsIntoDocument(fonts);
      for (let i = 0; i < annivSlides.length; i += 1) {
        const blob = await renderTemplateToBlob(
          activeAnnivTemplate,
          {
            slideEmployees: annivSlides[i],
            employees: includedAnnivEmployees,
            slideIndex: i,
            totalSlides: annivSlides.length,
            slotOffsetsByUserId: annivSlotOffsets,
            monthName: annivQueue?.month_name,
            year: annivQueue?.year,
            workspaceName,
            showPlaceholder: false,
          },
          "image/png",
          0.95
        );
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `work-anniversary-${annivQueue?.month_key || selectedMonth}-slide-${i + 1}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
        // Brief pause so browser allows multi-file downloads cleanly
        if (i < annivSlides.length - 1) {
          await new Promise((r) => setTimeout(r, 220));
        }
      }
      toast.success(`${annivSlides.length} slide PNG berhasil diunduh.`);
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunduh slide PNG."));
    } finally {
      setDownloadingAnniv(false);
    }
  };

  const handlePublishCustomTemplate = async () => {
    if (!customPublishDraft?.template || publishingCustom) return;
    setPublishingCustom(true);
    try {
      await loadCustomFontsIntoDocument(fonts);
      const blob = await renderTemplateToBlob(
        customPublishDraft.template,
        { ...(customPublishDraft.context || {}), showPlaceholder: false },
        "image/png",
        0.95
      );
      const slug = String(customPublishDraft.template.name || "mini-studio")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const file = new File([blob], `${slug || "mini-studio"}-${Date.now()}.png`, { type: "image/png" });
      const up = await uploadFile(file, { skipCompress: true });

      const { data } = await api.post("/mini-studio/publish", {
        mode: "custom",
        template_id: customPublishDraft.template.id || "",
        template_name: customPublishDraft.template.name || "Mini Studio",
        caption: customCaption.trim(),
        topic: customTopic.trim() || "MiniStudio",
        mention_ids: customMentionIds,
        attachments: [
          {
            id: up.id,
            name: up.name || file.name,
            url: up.url || `/api/files/${up.id}`,
            content_type: "image/png",
            size: up.size || blob.size,
          },
        ],
      });

      setCustomPublishDraft(null);
      await fetchOverview({ silent: true });
      toast.success(`Desain berhasil diterbitkan di Beranda oleh ${assistantName}!`, {
        action: data?.post_id
          ? {
              label: "Lihat di Beranda",
              onClick: () => navigate(`${roomPrefix}/beranda/${data.post_id}`),
            }
          : undefined,
      });
    } catch (err) {
      toast.error(errMsg(err, "Gagal menerbitkan desain ke Beranda."));
    } finally {
      setPublishingCustom(false);
    }
  };

  const shiftMonth = (delta) => {
    const [y, m] = selectedMonth.split("-").map(Number);
    const dt = new Date(y, (m || 1) - 1 + delta, 1);
    setSelectedMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`);
  };

  // Permission Gate (identical pattern to Sales Pipeline & Marketing Hub)
  if (!canAccessMiniStudio) {
    const dashPath = currentRoomSlug ? `/w/${currentRoomSlug}` : "/";
    const moduleDisabled = ws?.studio_enabled === false;
    const isAdminUser = me?.role === "super_admin" || me?.role === "workspace_admin";
    return (
      <div className="flex min-h-[65vh] items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Palette size={20} />
          </div>
          <h2 className="text-base font-bold text-ink">
            {moduleDisabled ? "Modul Mini Studio Sedang Dinonaktifkan" : "Akses Khusus Mini Studio"}
          </h2>
          <p className="mt-1.5 text-sm text-sub">
            {moduleDisabled
              ? "Modul Mini Studio belum diaktifkan di workspace ini. Super Admin dapat mengaktifkannya kapan saja melalui Pengaturan Workspace."
              : "Fitur Mini Studio hanya dapat diakses oleh anggota tim yang telah diberikan izin di Pengaturan → Akses Fitur Khusus."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => navigate(dashPath, { replace: true })}
              className="btn-accent h-9 rounded-full px-5 text-xs font-bold cursor-pointer"
            >
              Kembali ke Dashboard
            </button>
            {(moduleDisabled ? me?.role === "super_admin" : isAdminUser) && (
              <button
                type="button"
                onClick={() => navigate(`${roomPrefix}/settings?tab=features`)}
                className="btn-ghost h-9 rounded-full border border-border px-4 text-xs font-bold text-ink cursor-pointer"
              >
                Kelola Akses di Pengaturan
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const bdayToday = overview?.birthday_queue?.today || [];
  const bdayUpcoming = overview?.birthday_queue?.upcoming || [];
  const bdayPublished = overview?.birthday_queue?.published || [];
  const missingPhotoH3Count = [...bdayToday, ...bdayUpcoming].filter(
    (e) => e.days_until <= 3 && !e.has_portrait
  ).length;
  const activeAnnivSlideEmps = annivSlides[safeAnnivSlideIdx] || [];
  const annivPreviewContext = useMemo(
    () => ({
      slideEmployees: activeAnnivSlideEmps,
      employees: includedAnnivEmployees,
      slideIndex: safeAnnivSlideIdx,
      totalSlides: annivSlides.length,
      slotOffsetsByUserId: annivSlotOffsets,
      monthName: annivQueue?.month_name,
      year: annivQueue?.year,
      workspaceName,
      showPlaceholder: false,
    }),
    [
      activeAnnivSlideEmps,
      includedAnnivEmployees,
      safeAnnivSlideIdx,
      annivSlides.length,
      annivSlotOffsets,
      annivQueue?.month_name,
      annivQueue?.year,
      workspaceName,
    ]
  );

  const selectedAnnivSlotEmp =
    activeAnnivSlotIdx !== null ? activeAnnivSlideEmps[activeAnnivSlotIdx] || null : null;

  const bdayModalPreviewContext = useMemo(
    () =>
      reviewBdayEmp
        ? {
            employee: reviewBdayEmp,
            dateIso: overview?.wib_today,
            workspaceName,
            photoAdjust: bdayPhotoAdjust,
            showPlaceholder: false,
          }
        : null,
    [reviewBdayEmp, overview?.wib_today, workspaceName, bdayPhotoAdjust]
  );

  const annivPortraitReadyCount = includedAnnivEmployees.filter((e) => e.has_portrait).length;

  const [selectedYearNum] = selectedMonth.split("-").map(Number);

  const isAsliMode = studioMode === "aslistudio";

  const miniLayerClass = `studio-pane overflow-y-auto overscroll-y-contain bg-background pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 ${
    !isAsliMode ? "studio-pane-active" : "studio-pane-inactive"
  }`;

  const asliLayerClass = `studio-pane overflow-hidden bg-background ${
    isAsliMode ? "studio-pane-active" : "studio-pane-inactive"
  }`;

  return (
    <div
      ref={studioShellRef}
      className="animate-studio-fade-in relative h-full w-full overflow-hidden bg-background"
      data-studio-mode={studioMode}
    >
      {/* LAYER 1: MINI STUDIO (LIGHT/DARK ASLISPACE WORKSPACE) */}
      <div
        className={miniLayerClass}
        aria-hidden={isAsliMode}
      >
        <div
          ref={containerRef}
          data-wide={wideLayout ? "true" : "false"}
          className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 space-y-6"
          data-testid="mini-studio-page"
        >
          <PageHeader
            icon={Palette}
            title="Mini Studio"
            subtitle={`Studio template grafis serbaguna · ${templates.length} template tersimpan · Default Birthday & Work Anniversary via ${assistantName}`}
            wideActions
            actions={
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <StudioModeSwitcher
                  mode={studioMode}
                  onSelect={handleSwitchStudioMode}
                  onPreloadAsliStudio={handlePreloadAsliStudio}
                />
                <ExpandWidthButton expanded={wideLayout} onToggle={toggleWideLayout} />
              </div>
            }
          />

      {/* Top Primary Tabs (no horizontal divider line) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface2/55 p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("review")}
            data-testid="mini-studio-tab-review"
            className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "review" ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
            }`}
          >
            <Sparkles size={14} className={activeTab === "review" ? "text-brand" : ""} />
            <span>Antrean Review</span>
            {(bdayToday.length > 0 || missingPhotoH3Count > 0) && (
              <span className="tabular-nums text-[11px] font-extrabold text-brand">
                · {bdayToday.length > 0 ? `${bdayToday.length} hari ini` : `${missingPhotoH3Count} perlu foto`}
              </span>
            )}
          </button>
          <button
            type="button"
            onMouseEnter={() => void loadCanvaStudioEditor()}
            onClick={() => setActiveTab("editor")}
            data-testid="mini-studio-tab-editor"
            className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "editor" ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
            }`}
          >
            <Palette size={14} className={activeTab === "editor" ? "text-brand" : ""} />
            <span>Studio Template</span>
            <span className="tabular-nums text-[11px] text-sub">· {templates.length}</span>
          </button>
        </div>

        {activeTab === "review" && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface p-1.5">
            <button
              type="button"
              onClick={() => setReviewMode("birthday")}
              data-testid="review-subtab-birthday"
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                reviewMode === "birthday" ? "bg-brand text-white" : "text-sub hover:text-ink"
              }`}
            >
              <Cake size={13} />
              <span>Birthday</span>
              <span className="tabular-nums opacity-85">({bdayToday.length + bdayUpcoming.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setReviewMode("anniversary")}
              data-testid="review-subtab-anniversary"
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                reviewMode === "anniversary" ? "bg-brand text-white" : "text-sub hover:text-ink"
              }`}
            >
              <Award size={13} />
              <span>Work Anniversary</span>
              <span className="tabular-nums opacity-85">({annivEmployees.length})</span>
            </button>
          </div>
        )}
      </div>

      {loading && !overview ? (
        <div className="space-y-4 animate-skeleton-fade">
          <div className="h-16 rounded-2xl border border-border bg-surface animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div className="h-32 rounded-2xl border border-border bg-surface animate-pulse" />
            <div className="h-32 rounded-2xl border border-border bg-surface animate-pulse" />
          </div>
        </div>
      ) : activeTab === "editor" ? (
        <div key="studio-template-view" className="animate-route-enter">
          <Suspense
            fallback={
              <div className="flex min-h-[42vh] items-center justify-center rounded-2xl border border-border bg-surface animate-fadeIn">
                <div className="flex items-center gap-2.5 text-xs font-semibold text-sub">
                  <Loader2 size={16} className="animate-spin text-brand" />
                  <span>Membuka Studio Template...</span>
                </div>
              </div>
            }
          >
            <CanvaStudioEditor
              templates={templates}
              fonts={fonts}
              assets={assets}
              employees={employees}
              workspaceName={workspaceName}
              initialTemplateId={editorTargetTplId}
              onOverviewChanged={() => fetchOverview({ silent: true })}
              onPublishCustom={(tpl, ctx) => {
                setCustomPublishDraft({ template: tpl, context: ctx });
                setCustomCaption(resolveDynamicText(tpl.caption_template || "", ctx));
                setCustomTopic(
                  tpl.category === "birthday"
                    ? "UlangTahun"
                    : tpl.category === "anniversary"
                    ? "WorkAnniversary"
                    : "MiniStudio"
                );
                setCustomMentionIds([]);
              }}
            />
          </Suspense>
        </div>
      ) : reviewMode === "birthday" ? (
        /* ================= BIRTHDAY REVIEW QUEUE ================= */
        <div className="space-y-6 animate-crossfade">
          {/* Template Bar + H-3 Alert Summary */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-ink">Template Birthday Aktif:</span>
              <AppSelect
                value={activeBdayTemplate?.id || ""}
                onValueChange={(val) => setSelectedBdayTplId(val)}
                options={birthdayTemplates.map((t) => ({
                  value: t.id,
                  label: `${t.name}${t.is_default ? " ★" : ""}`,
                }))}
                className="h-9 w-56 text-xs font-semibold"
                placeholder="Pilih template..."
              />
              {activeBdayTemplate && (
                <button
                  type="button"
                  onClick={() => {
                    setEditorTargetTplId(activeBdayTemplate.id);
                    setActiveTab("editor");
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                >
                  <Pencil size={13} />
                  <span>Edit di Studio</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-sub">
              <span>
                Hari ini (WIB): <strong className="text-ink tabular-nums">{formatIndonesianDate(overview?.wib_today)}</strong>
              </span>
              {overview?.missing_birth_date_count > 0 && (
                <span>
                  · <strong className="text-ink tabular-nums">{overview.missing_birth_date_count}</strong> karyawan belum punya Tanggal Lahir di HR Hub
                </span>
              )}
            </div>
          </div>

          {/* Section 1: Birthday Today */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <Cake size={16} className="text-brand" />
                <span>Ulang Tahun Hari Ini</span>
                <span className="text-xs font-semibold text-sub tabular-nums">({bdayToday.length})</span>
              </h3>
            </div>

            {bdayToday.length === 0 ? (
              <div className="rounded-2xl border border-border bg-surface px-5 py-8 text-center">
                <p className="text-sm font-bold text-ink">Tidak ada karyawan yang berulang tahun hari ini</p>
                <p className="mt-1 text-xs text-sub">
                  Karyawan yang berulang tahun dalam 14 hari ke depan otomatis muncul pada daftar mendatang di bawah.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {bdayToday.map((emp) => (
                  <div
                    key={emp.user_id}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-brand/35 bg-surface p-4 shadow-xs"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative h-20 w-[60px] shrink-0 overflow-hidden rounded-xl border border-border bg-surface2 flex items-center justify-center">
                        {emp.portrait_photo_url ? (
                          <img
                            src={fileUrl(emp.portrait_photo_url)}
                            alt={emp.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center text-amber-600 dark:text-amber-400">
                            <Camera size={16} />
                            <span className="text-[9px] font-bold mt-0.5">Kosong</span>
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-bold text-ink truncate">{emp.name}</p>
                        <p className="text-xs text-sub truncate">
                          {emp.job_title || "Karyawan"} · {emp.department}
                        </p>
                        <p className="text-[11px] font-semibold">
                          {emp.has_portrait ? (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              ✓ Foto 3:4 siap · Kartu otomatis ter-rename
                            </span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">
                              ⚠ Tanpa foto 3:4 · Akan terbit teks ucapan saja
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setCropTargetEmp(emp);
                          setCropperOpen(true);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                      >
                        <Camera size={13} />
                        <span>{emp.has_portrait ? "Ganti Foto" : "Unggah Foto 3:4"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openBirthdayReview(emp)}
                        className="btn-accent inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold cursor-pointer"
                      >
                        <Send size={13} />
                        <span>Review & Terbitkan</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 2: Upcoming H-1 .. H-14 */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <CalendarDays size={16} className="text-sub" />
              <span>Mendatang (H-1 s/d H-14)</span>
              <span className="text-xs font-semibold text-sub tabular-nums">({bdayUpcoming.length})</span>
            </h3>

            {bdayUpcoming.length === 0 ? (
              <div className="rounded-2xl border border-border bg-surface px-5 py-6 text-center text-xs text-sub">
                Belum ada karyawan yang berulang tahun dalam 14 hari mendatang.
              </div>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {bdayUpcoming.map((emp) => {
                  const isH3Urgent = emp.days_until <= 3 && !emp.has_portrait;
                  return (
                    <div
                      key={emp.user_id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 hover:bg-surface2/30 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-12 w-9 shrink-0 overflow-hidden rounded-lg border border-border bg-surface2 flex items-center justify-center">
                          {emp.portrait_photo_url ? (
                            <img
                              src={fileUrl(emp.portrait_photo_url)}
                              alt={emp.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Camera size={14} className={isH3Urgent ? "text-amber-500" : "text-sub/60"} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-ink truncate">{emp.name}</span>
                            <span className="text-xs font-bold text-brand tabular-nums">· H-{emp.days_until}</span>
                            <span className="text-xs text-sub tabular-nums">· {formatIndonesianDate(emp.next_birthday)}</span>
                          </div>
                          <p className="text-xs text-sub mt-0.5 truncate">
                            {emp.job_title || "Karyawan"} · {emp.department}
                            {isH3Urgent ? (
                              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                {" "}· Pengingat H-3: Foto 3:4 belum diunggah
                              </span>
                            ) : emp.has_portrait ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold"> · Foto 3:4 siap</span>
                            ) : (
                              <span> · Foto 3:4 belum ada</span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setCropTargetEmp(emp);
                            setCropperOpen(true);
                          }}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold cursor-pointer ${
                            isH3Urgent
                              ? "border-amber-400/70 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
                              : "border-border bg-surface text-ink hover:bg-surface2"
                          }`}
                        >
                          <Camera size={12} />
                          <span>{emp.has_portrait ? "Ganti Foto 3:4" : "Unggah Foto 3:4"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openBirthdayReview(emp)}
                          className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                        >
                          <span>Pratinjau</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 3: Published */}
          {bdayPublished.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600" />
                <span>Sudah Terbit</span>
                <span className="text-xs font-semibold text-sub tabular-nums">({bdayPublished.length})</span>
              </h3>
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {bdayPublished.map((emp) => (
                  <div
                    key={`pub_${emp.user_id}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar user={emp} size={32} showStatus={false} />
                      <div className="min-w-0">
                        <p className="font-bold text-ink truncate">{emp.name}</p>
                        <p className="text-sub">
                          {emp.published_mode === "text_only" ? "Terbit teks ucapan saja" : "Terbit dengan kartu 3:4"}
                          {emp.published_by_name ? ` · disetujui ${emp.published_by_name}` : ""}
                        </p>
                      </div>
                    </div>
                    {emp.published_post_id && (
                      <button
                        type="button"
                        onClick={() => navigate(`${roomPrefix}/beranda/${emp.published_post_id}`)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                      >
                        <ExternalLink size={12} />
                        <span>Lihat di Beranda</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* ================= WORK ANNIVERSARY MONTHLY COLLAGE QUEUE ================= */
        <div className="space-y-6 animate-crossfade">
          {/* Month Picker & Template Selector */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface hover:bg-surface2 text-ink cursor-pointer"
                title="Bulan sebelumnya"
              >
                <ChevronLeft size={15} />
              </button>
              <AppSelect
                value={selectedMonth}
                onValueChange={(val) => setSelectedMonth(val)}
                options={MONTHS_ID.map((mName, idx) => {
                  const key = `${selectedYearNum}-${String(idx + 1).padStart(2, "0")}`;
                  const cnt = annivQueue?.month_counts?.[key];
                  return {
                    value: key,
                    label: `${mName} ${selectedYearNum}${typeof cnt === "number" ? ` (${cnt} org)` : ""}`,
                  };
                })}
                className="h-9 w-52 text-xs font-bold"
                data-testid="anniversary-month-select"
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface hover:bg-surface2 text-ink cursor-pointer"
                title="Bulan berikutnya"
              >
                <ChevronRight size={15} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-ink">Template Kolase:</span>
              <AppSelect
                value={activeAnnivTemplate?.id || ""}
                onValueChange={(val) => setSelectedAnnivTplId(val)}
                options={anniversaryTemplates.map((t) => ({
                  value: t.id,
                  label: `${t.name}${t.is_default ? " ★" : ""}`,
                }))}
                className="h-9 w-64 text-xs font-semibold"
                placeholder="Pilih template kolase..."
              />
              {activeAnnivTemplate && (
                <button
                  type="button"
                  onClick={() => {
                    setEditorTargetTplId(activeAnnivTemplate.id);
                    setActiveTab("editor");
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                >
                  <Pencil size={13} />
                  <span>Edit di Studio</span>
                </button>
              )}
            </div>
          </div>

          {annivEmployees.length === 0 ? (
            <div className="rounded-2xl border border-border bg-surface px-6 py-12 text-center space-y-2">
              <Award size={28} className="mx-auto text-sub/60" />
              <p className="text-sm font-bold text-ink">
                Belum ada karyawan Work Anniversary di bulan {annivQueue?.month_name || selectedMonth}
              </p>
              <p className="mx-auto max-w-md text-xs text-sub">
                Work Anniversary dihitung otomatis dari <strong>Tanggal Bergabung</strong> karyawan di Data Kepegawaian dengan masa kerja minimal 1 tahun pada bulan tersebut.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left: Multi-Slide Collage Preview + Direct Photo Drag/Zoom */}
              <div className="xl:col-span-5 rounded-2xl border border-border bg-surface p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-ink">
                      Pratinjau Kolase · Slide {annivSlides.length > 0 ? safeAnnivSlideIdx + 1 : 0} dari {annivSlides.length}
                    </p>
                    <p className="text-xs text-sub tabular-nums mt-0.5">
                      Maks. 4 org/slide · {activeAnnivSlideEmps.length} orang di slide ini · Seret foto untuk geser
                    </p>
                  </div>
                  {annivSlides.length > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeAnnivSlideIdx <= 0}
                        onClick={() => {
                          setAnnivSlideIdx((i) => Math.max(0, i - 1));
                          setActiveAnnivSlotIdx(null);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface hover:bg-surface2 disabled:opacity-35 cursor-pointer"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={safeAnnivSlideIdx >= annivSlides.length - 1}
                        onClick={() => {
                          setAnnivSlideIdx((i) => Math.min(annivSlides.length - 1, i + 1));
                          setActiveAnnivSlotIdx(null);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface hover:bg-surface2 disabled:opacity-35 cursor-pointer"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  )}
                </div>

                {/* Flexible Slide Distribution Mode when > 4 employees */}
                {includedAnnivEmployees.length > 4 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface2/45 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-sub">Pola Pembagian Slide:</span>
                    <div className="inline-flex h-9 items-center gap-1 rounded-full bg-surface p-1 border border-border">
                      <button
                        type="button"
                        onClick={() => {
                          setAnnivSplitMode("balanced");
                          setActiveAnnivSlotIdx(null);
                        }}
                        className={`inline-flex h-7 items-center rounded-full px-3 text-[11px] font-bold cursor-pointer transition-colors ${
                          annivSplitMode === "balanced" ? "bg-brand text-white" : "text-sub hover:text-ink"
                        }`}
                      >
                        Bagi Rata ({distributeSlides(includedAnnivEmployees, 4, "balanced").map((s) => s.length).join("+")})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAnnivSplitMode("sequential");
                          setActiveAnnivSlotIdx(null);
                        }}
                        className={`inline-flex h-7 items-center rounded-full px-3 text-[11px] font-bold cursor-pointer transition-colors ${
                          annivSplitMode === "sequential" ? "bg-brand text-white" : "text-sub hover:text-ink"
                        }`}
                      >
                        Maks. 4/Slide ({distributeSlides(includedAnnivEmployees, 4, "sequential").map((s) => s.length).join("+")})
                      </button>
                    </div>
                  </div>
                )}

                {includedAnnivEmployees.length === 0 ? (
                  <div className="flex aspect-[3/4] w-full max-w-[380px] mx-auto flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-surface2/35 p-6 text-center">
                    <Users size={24} className="text-sub/60" />
                    <p className="text-xs font-bold text-ink">Belum ada peserta yang dicentang</p>
                    <p className="text-[11px] text-sub">Centang minimal 1 karyawan di daftar sebelah kanan untuk merender slide kolase.</p>
                  </div>
                ) : (
                  <LiveTemplateCanvasPreview
                    template={activeAnnivTemplate}
                    context={annivPreviewContext}
                    fontsTick={fontsTick}
                    interactiveDrag
                    selectedSlotIdx={activeAnnivSlotIdx}
                    onSelectSlot={(idx) => setActiveAnnivSlotIdx(idx)}
                    getSlotAdjust={(idx) => {
                      const emp = activeAnnivSlideEmps[idx];
                      return (emp?.user_id && annivSlotOffsets[emp.user_id]) || { x: 0, y: 0, zoom: 1 };
                    }}
                    onChangeSlotAdjust={(idx, adj) => {
                      const emp = activeAnnivSlideEmps[idx];
                      if (!emp?.user_id) return;
                      setAnnivSlotOffsets((prev) => ({ ...prev, [emp.user_id]: adj }));
                    }}
                    className="mx-auto aspect-[3/4] w-full max-w-[380px]"
                  />
                )}

                {/* Per-Slot Zoom & Reset Bar when a photo slot is selected */}
                {selectedAnnivSlotEmp && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/30 bg-brand/[0.04] px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Move size={13} className="text-brand shrink-0" />
                      <span className="font-bold text-ink truncate">{selectedAnnivSlotEmp.name}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] font-semibold text-sub">Zoom</span>
                      <input
                        type="range"
                        min={1}
                        max={2.6}
                        step={0.05}
                        value={Number(annivSlotOffsets[selectedAnnivSlotEmp.user_id]?.zoom ?? 1)}
                        onChange={(e) => {
                          const uid = selectedAnnivSlotEmp.user_id;
                          const curr = annivSlotOffsets[uid] || { x: 0, y: 0, zoom: 1 };
                          setAnnivSlotOffsets((prev) => ({
                            ...prev,
                            [uid]: { ...curr, zoom: Number(e.target.value) },
                          }));
                        }}
                        className="w-24 accent-brand cursor-pointer"
                      />
                      <span className="w-9 text-right text-[11px] font-bold text-ink tabular-nums">
                        {Math.round(Number(annivSlotOffsets[selectedAnnivSlotEmp.user_id]?.zoom ?? 1) * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const uid = selectedAnnivSlotEmp.user_id;
                          setAnnivSlotOffsets((prev) => ({ ...prev, [uid]: { x: 0, y: 0, zoom: 1 } }));
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                        title="Reset posisi & zoom foto"
                      >
                        <RotateCcw size={11} />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>
                )}

                {annivSlides.length > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {annivSlides.map((sl, idx) => (
                      <button
                        key={`sl_${idx}`}
                        type="button"
                        onClick={() => {
                          setAnnivSlideIdx(idx);
                          setActiveAnnivSlotIdx(null);
                        }}
                        className={`inline-flex h-9 items-center rounded-full border px-3.5 text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                          safeAnnivSlideIdx === idx
                            ? "border-brand bg-brand text-white"
                            : "border-border bg-surface2/50 text-sub hover:text-ink"
                        }`}
                      >
                        Slide {idx + 1} ({sl.length} org)
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Right: Participants + Caption + 1-Click Multi-Slide Publish */}
              <div className="xl:col-span-7 space-y-5">
                {annivQueue?.published_log?.published_at && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300/70 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-950/30 px-4 py-3.5 text-xs">
                    <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold">
                      <CheckCircle2 size={15} />
                      <span>
                        Work Anniversary {annivQueue.month_name} sudah diterbitkan ({annivQueue.published_log.slide_count} slide)
                      </span>
                    </div>
                    {annivQueue.published_log.post_id && (
                      <button
                        type="button"
                        onClick={() => navigate(`${roomPrefix}/beranda/${annivQueue.published_log.post_id}`)}
                        className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                      >
                        <span>Lihat di Beranda</span>
                        <ExternalLink size={12} />
                      </button>
                    )}
                  </div>
                )}

                {/* Employee Checklist for Selected Month (with include/exclude, reorder, & click-to-jump) */}
                <div className="rounded-2xl border border-border bg-surface overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <Users size={15} className="text-brand" />
                      <h4 className="text-xs font-bold text-ink">
                        Peserta Work Anniversary · {annivQueue?.month_name} {annivQueue?.year}
                      </h4>
                    </div>
                    <span className="text-xs font-semibold text-sub tabular-nums">
                      {includedAnnivEmployees.length}/{annivEmployees.length} aktif · {annivSlides.length} slide · {annivPortraitReadyCount}/{includedAnnivEmployees.length} foto 3:4
                    </span>
                  </div>
                  <div className="max-h-[300px] divide-y divide-border overflow-y-auto">
                    {annivEmployees.map((emp, idx) => {
                      const isExcluded = excludedAnnivIds.includes(emp.user_id);
                      const loc = slideIndexByUserId[emp.user_id];
                      const isCurrentSlide = !isExcluded && loc?.slideIdx === safeAnnivSlideIdx;
                      return (
                        <div
                          key={emp.user_id}
                          onClick={() => {
                            if (!isExcluded && loc) {
                              setAnnivSlideIdx(loc.slideIdx);
                              setActiveAnnivSlotIdx(loc.slotIdx);
                            }
                          }}
                          className={`flex items-center justify-between gap-3 px-5 py-3 text-xs transition-colors ${
                            isExcluded
                              ? "opacity-50 bg-surface2/20"
                              : isCurrentSlide
                              ? "bg-brand/[0.03] hover:bg-brand/[0.06] cursor-pointer"
                              : "hover:bg-surface2/35 cursor-pointer"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={!isExcluded}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setExcludedAnnivIds((prev) =>
                                  checked
                                    ? prev.filter((id) => id !== emp.user_id)
                                    : prev.includes(emp.user_id)
                                    ? prev
                                    : [...prev, emp.user_id]
                                );
                              }}
                              className="accent-brand h-4 w-4 shrink-0 cursor-pointer"
                              title={isExcluded ? "Sertakan di kolase" : "Kecualikan dari kolase"}
                            />
                            <div className="h-11 w-8.5 shrink-0 overflow-hidden rounded-lg border border-border bg-surface2 flex items-center justify-center">
                              {emp.portrait_photo_url ? (
                                <img
                                  src={fileUrl(emp.portrait_photo_url)}
                                  alt={emp.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <Camera size={12} className="text-amber-500" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-ink truncate">
                                {emp.name}
                              </p>
                              <p className="text-[11px] text-sub truncate tabular-nums mt-0.5">
                                {emp.job_title || "Karyawan"} · {emp.department} · Masuk {formatIndonesianDate(emp.join_date)}
                                {!isExcluded && loc ? ` · Slide ${loc.slideIdx + 1}` : " · Dikecualikan"}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {annivEmployees.length > 1 && (
                              <div className="flex items-center gap-1 mr-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveAnnivParticipant(emp.user_id, -1)}
                                  title="Geser urutan ke atas"
                                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-sub hover:text-ink disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === annivEmployees.length - 1}
                                  onClick={() => moveAnnivParticipant(emp.user_id, 1)}
                                  title="Geser urutan ke bawah"
                                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-sub hover:text-ink disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowDown size={13} />
                                </button>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCropTargetEmp(emp);
                                setCropperOpen(true);
                              }}
                              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold cursor-pointer ${
                                emp.has_portrait
                                  ? "border-border bg-surface text-sub hover:text-ink"
                                  : "border-amber-400/70 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                              }`}
                            >
                              <Camera size={12} />
                              <span>{emp.has_portrait ? "Ganti Foto" : "Unggah 3:4"}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Caption & 1-Click Publish / Export */}
                <div className="rounded-2xl border border-border bg-surface p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-ink">
                      Caption Beranda (Terbit oleh {assistantName})
                    </label>
                    <span className="text-xs text-sub tabular-nums">
                      Mengetag {includedAnnivEmployees.length} karyawan otomatis
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    value={annivCaption}
                    onChange={(e) => {
                      setAnnivCaption(e.target.value);
                      setAnnivCaptionTouched(true);
                    }}
                    className="w-full rounded-xl border border-border bg-surface2/60 p-3.5 text-xs leading-relaxed text-ink outline-none focus:border-brand resize-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-sub">
                      {annivSlides.length > 1
                        ? `Semua ${annivSlides.length} slide (maks. 4 org/slide) akan diterbitkan dalam 1 postingan multi-gambar di Beranda.`
                        : "1 slide kolase akan diterbitkan ke Beranda beserta tag seluruh peserta."}
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={downloadingAnniv || publishingAnniv || annivSlides.length === 0 || !activeAnnivTemplate}
                        onClick={handleDownloadAllAnnivSlides}
                        className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-bold text-ink hover:bg-surface2 cursor-pointer disabled:opacity-50"
                      >
                        {downloadingAnniv ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                        <span>{downloadingAnniv ? "Mengunduh..." : `Unduh ${annivSlides.length} PNG`}</span>
                      </button>
                      <HoldToConfirmButton
                        tone="brand"
                        holdDurationMs={850}
                        busy={publishingAnniv}
                        disabled={publishingAnniv || annivSlides.length === 0 || !activeAnnivTemplate}
                        onConfirm={handlePublishAnniversary}
                        holdLabel="Tahan untuk terbit..."
                        title="Terbitkan slide ke Beranda"
                        className="btn-accent inline-flex h-9 items-center gap-2 px-4 text-xs font-bold cursor-pointer disabled:opacity-60"
                        data-testid="publish-anniversary-btn"
                      >
                        {publishingAnniv ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                        <span>
                          {publishingAnniv
                            ? annivPublishProgress || "Menerbitkan..."
                            : `Terbitkan ${annivSlides.length} Slide via ${assistantName}`}
                        </span>
                      </HoldToConfirmButton>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* BIRTHDAY REVIEW & 1-CLICK PUBLISH MODAL */}
      <Dialog open={Boolean(reviewBdayEmp)} onOpenChange={(v) => !publishingBday && !v && setReviewBdayEmp(null)}>
        <DialogContent className="max-w-2xl bg-surface p-0 overflow-hidden" data-testid="birthday-publish-modal">
          <DialogHeader className="border-b border-border px-5 py-4 text-left">
            <DialogTitle className="text-base font-bold text-ink">
              Review Ucapan Ulang Tahun · {reviewBdayEmp?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-sub mt-0.5">
              Akan diterbitkan otomatis di Beranda oleh <strong>{assistantName}</strong> lengkap dengan tag{" "}
              <strong>@{reviewBdayEmp?.name}</strong>.
            </DialogDescription>
          </DialogHeader>

          {reviewBdayEmp && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 p-5 max-h-[76vh] overflow-y-auto">
              {/* Left Preview + Direct Photo Drag/Zoom */}
              <div className="md:col-span-5 flex flex-col items-center gap-3">
                {reviewBdayEmp.has_portrait && activeBdayTemplate ? (
                  <>
                    <LiveTemplateCanvasPreview
                      template={activeBdayTemplate}
                      context={bdayModalPreviewContext}
                      fontsTick={fontsTick}
                      interactiveDrag
                      selectedSlotIdx={0}
                      getSlotAdjust={() => bdayPhotoAdjust}
                      onChangeSlotAdjust={(_, adj) => setBdayPhotoAdjust(adj)}
                      className="aspect-[3/4] w-full max-w-[260px]"
                    />
                    <div className="flex w-full max-w-[260px] items-center justify-between gap-2 rounded-xl border border-border bg-surface2/45 px-3 py-2 text-[11px]">
                      <span className="font-semibold text-sub">Zoom</span>
                      <input
                        type="range"
                        min={1}
                        max={2.4}
                        step={0.05}
                        value={bdayPhotoAdjust.zoom}
                        onChange={(e) => setBdayPhotoAdjust((p) => ({ ...p, zoom: Number(e.target.value) }))}
                        className="flex-1 accent-brand cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => setBdayPhotoAdjust({ x: 0, y: 0, zoom: 1 })}
                        className="text-sub hover:text-ink cursor-pointer"
                        title="Reset posisi foto"
                      >
                        <RotateCcw size={12} />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex aspect-[3/4] w-full max-w-[260px] flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-amber-400/60 bg-amber-50/50 dark:bg-amber-950/20 p-5 text-center">
                    <FileText size={26} className="text-amber-600 dark:text-amber-400" />
                    <p className="text-xs font-bold text-ink">Mode Teks Saja (Tanpa Kartu)</p>
                    <p className="text-[11px] leading-relaxed text-sub">
                      Foto potret 3:4 belum diunggah. Jika langsung diterbitkan sekarang, {assistantName} akan memposting teks ucapan & tag tanpa lampiran kartu gambar.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCropTargetEmp(reviewBdayEmp);
                        setCropperOpen(true);
                      }}
                      className="mt-1 inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-bold text-ink hover:bg-surface2 cursor-pointer"
                    >
                      <Camera size={12} />
                      <span>Unggah Foto 3:4 Sekarang</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Right Caption & Action */}
              <div className="md:col-span-7 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-ink">
                      Caption Beranda ({assistantName})
                    </label>
                    <textarea
                      rows={6}
                      value={bdayCaption}
                      onChange={(e) => setBdayCaption(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface2/60 p-3 text-xs leading-relaxed text-ink outline-none focus:border-brand resize-none"
                    />
                  </div>
                  <div className="rounded-xl border border-border bg-surface2/35 px-3 py-2.5 text-[11px] text-sub space-y-1">
                    <p>
                      <strong className="text-ink">Penerbit:</strong> {assistantName}
                    </p>
                    <p>
                      <strong className="text-ink">Mention Otomatis:</strong> @{reviewBdayEmp.name} (mengirim notifikasi ke karyawan)
                    </p>
                    <p>
                      <strong className="text-ink">Format:</strong>{" "}
                      {reviewBdayEmp.has_portrait ? "Kartu Potret 3:4 (900×1200) + Caption" : "Teks Ucapan Saja (Tanpa Gambar)"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                  <button
                    type="button"
                    disabled={publishingBday}
                    onClick={() => setReviewBdayEmp(null)}
                    className="h-9 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                  >
                    Batal
                  </button>
                  <HoldToConfirmButton
                    tone="brand"
                    holdDurationMs={850}
                    busy={publishingBday}
                    disabled={publishingBday}
                    onConfirm={handlePublishBirthday}
                    holdLabel="Tahan untuk terbit..."
                    title="Terbitkan ucapan ulang tahun ke Beranda"
                    className="btn-accent inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold cursor-pointer disabled:opacity-60"
                    data-testid="confirm-publish-birthday-btn"
                  >
                    {publishingBday ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    <span>
                      {publishingBday
                        ? "Menerbitkan..."
                        : reviewBdayEmp.has_portrait
                        ? `Terbitkan Kartu via ${assistantName}`
                        : `Terbitkan Teks via ${assistantName}`}
                    </span>
                  </HoldToConfirmButton>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* CUSTOM TEMPLATE PUBLISH MODAL */}
      <Dialog
        open={Boolean(customPublishDraft)}
        onOpenChange={(v) => !publishingCustom && !v && setCustomPublishDraft(null)}
      >
        <DialogContent className="max-w-lg bg-surface p-0 overflow-hidden">
          <DialogHeader className="border-b border-border px-5 py-4 text-left">
            <DialogTitle className="text-base font-bold text-ink">
              Posting Desain ke Beranda via {assistantName}
            </DialogTitle>
            <DialogDescription className="text-xs text-sub mt-0.5">
              Terbitkan hasil desain <strong>{customPublishDraft?.template?.name}</strong> langsung ke Beranda workspace.
            </DialogDescription>
          </DialogHeader>
          <div className="p-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Caption Beranda</label>
              <textarea
                rows={4}
                value={customCaption}
                onChange={(e) => setCustomCaption(e.target.value)}
                placeholder="Tulis caption postingan..."
                className="w-full rounded-xl border border-border bg-surface2/60 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Topik / Hashtag</label>
                <input
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder="mis. Pengumuman"
                  className="h-9 w-full rounded-xl border border-border bg-surface2/60 px-3 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-ink">Tag Karyawan (Opsional)</label>
                <AppSelect
                  value=""
                  placeholder="+ Pilih karyawan..."
                  onValueChange={(uid) => {
                    if (!uid) return;
                    const emp = employees.find((x) => x.user_id === uid);
                    if (emp && !customMentionIds.includes(uid)) {
                      setCustomMentionIds((prev) => [...prev, uid]);
                      setCustomCaption((prev) => `${prev}${prev ? " " : ""}@${emp.name}`);
                    }
                  }}
                  options={employees.map((e) => ({ value: e.user_id, label: e.name }))}
                  className="h-9 w-full text-xs"
                />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2.5 border-t border-border bg-surface2/40 px-6 py-4">
            <button
              type="button"
              disabled={publishingCustom}
              onClick={() => setCustomPublishDraft(null)}
              className="h-9 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
            >
              Batal
            </button>
            <HoldToConfirmButton
              tone="brand"
              holdDurationMs={850}
              busy={publishingCustom}
              disabled={publishingCustom}
              onConfirm={handlePublishCustomTemplate}
              holdLabel="Tahan untuk terbit..."
              title="Terbitkan desain ke Beranda"
              className="btn-accent inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {publishingCustom ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>{publishingCustom ? "Menerbitkan..." : `Terbitkan via ${assistantName}`}</span>
            </HoldToConfirmButton>
          </div>
        </DialogContent>
      </Dialog>

      {/* QUICK 3:4 PORTRAIT CROPPER MODAL */}
      <PortraitCropperModal
        open={cropperOpen}
        onOpenChange={(v) => {
          setCropperOpen(v);
          if (!v) setCropTargetEmp(null);
        }}
        employeeName={cropTargetEmp?.name || ""}
        onCropped={handleSaveCroppedPortrait}
      />
        </div>
      </div>

      {/* LAYER 2: EMBEDDED ASLISTUDIO (ASLISPACE LIGHT/DARK WORKSPACE — STATE PRESERVED) */}
      {hasOpenedAsliStudio && (
        <div
          className={asliLayerClass}
          aria-hidden={!isAsliMode}
          data-testid="embedded-asli-studio-pane"
        >
          <Suspense
            fallback={
              <div className="animate-studio-fade-in flex h-full w-full flex-col items-center justify-center gap-3 bg-background text-ink">
                <Loader2 size={22} className="animate-spin text-brand" />
                <span className="text-xs font-medium text-sub">Memuat ruang kerja aslistudio...</span>
              </div>
            }
          >
            <div className="animate-studio-fade-in h-full w-full">
              <AsliStudioConsole
                embedded
                isActive={isAsliMode}
                onSwitchToMiniStudio={(e) => handleSwitchStudioMode("mini", e)}
                modeSwitcher={
                  <StudioModeSwitcher
                    mode={studioMode}
                    onSelect={handleSwitchStudioMode}
                    onPreloadAsliStudio={handlePreloadAsliStudio}
                  />
                }
              />
            </div>
          </Suspense>
        </div>
      )}
    </div>
  );
}
