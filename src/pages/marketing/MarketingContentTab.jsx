import { useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  FileText,
  Grid3X3,
  List,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import { DatePicker, TimePicker } from "../../components/ui/date-picker";
import {
  CONTENT_STATUS_META,
  FORMAT_OPTIONS,
  PILLAR_OPTIONS,
  SOCIAL_PLATFORM_META,
  formatDateId,
} from "./marketingUtils";

export default function MarketingContentTab({ data, onRefresh }) {
  const [viewMode, setViewMode] = useState("list"); // list | calendar | ig_grid
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [selectedItem, setSelectedItem] = useState(null);
  const [reviewNote, setReviewNote] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const emptyForm = {
    title: "",
    brand: data?.brands?.[0] || "ASLI RI Korporat",
    channel: "instagram",
    format: "reels",
    pillar: "Edukasi",
    scheduled_date: new Date().toISOString().slice(0, 10),
    scheduled_time: "18:00",
    pic_name: "Tim Konten Marketing",
    hook: "",
    caption: "",
    cta: "",
    hashtags: "",
    reference_url: "",
  };
  const [form, setForm] = useState(emptyForm);

  const items = useMemo(() => {
    return (data?.content_items || [])
      .filter((c) => (statusFilter === "all" ? true : c.approval_status === statusFilter))
      .filter((c) => (channelFilter === "all" ? true : c.channel === channelFilter))
      .sort((a, b) => String(a.scheduled_date || "").localeCompare(String(b.scheduled_date || "")));
  }, [data?.content_items, statusFilter, channelFilter]);

  const counts = useMemo(() => {
    const all = data?.content_items || [];
    return {
      total: all.length,
      review: all.filter((c) => c.approval_status === "review_manager").length,
      revision: all.filter((c) => c.approval_status === "revision").length,
      approved: all.filter((c) => c.approval_status === "approved").length,
      published: all.filter((c) => c.approval_status === "published").length,
    };
  }, [data?.content_items]);

  // Group by date for calendar schedule view
  const groupedByDate = useMemo(() => {
    const map = new Map();
    for (const c of items) {
      const k = c.scheduled_date || "Belum Dijadwalkan";
      const arr = map.get(k) || [];
      arr.push(c);
      map.set(k, arr);
    }
    return Array.from(map.entries());
  }, [items]);

  const igItems = useMemo(
    () => (data?.content_items || []).filter((c) => c.channel === "instagram"),
    [data?.content_items]
  );

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("Judul konten wajib diisi");
      return;
    }
    try {
      await api.post("/marketing/content", form);
      toast.success("Jadwal & brief konten ditambahkan");
      setShowCreate(false);
      setForm(emptyForm);
      onRefresh?.();
    } catch {
      toast.error("Gagal menyimpan konten");
    }
  };

  const handleApproveAction = async (item, action, customNote = "") => {
    try {
      const res = await api.post(`/marketing/content/${item.id}/approve`, {
        action,
        note: customNote,
      });
      const labelMap = {
        submit_review: "Diajukan untuk Review Manager",
        approve: "Konten disetujui & siap tayang",
        revision: "Status diubah ke Perlu Revisi",
        publish: "Konten ditandai sudah tayang",
      };
      toast.success(labelMap[action] || "Status konten diperbarui");
      if (selectedItem?.id === item.id) {
        setSelectedItem(res.data);
        setReviewNote("");
      }
      onRefresh?.();
    } catch {
      toast.error("Gagal memperbarui persetujuan konten");
    }
  };

  const handleCreateTask = async (item) => {
    try {
      const res = await api.post(`/marketing/content/${item.id}/create-task`, {});
      if (res?.data?.already_linked) {
        toast.info(`Sudah terhubung ke tugas ${res.data.task_key}`);
      } else {
        toast.success(`Card tugas ${res.data.task_key} dibuat di ${res.data.board_name}`);
      }
      if (selectedItem?.id === item.id && res?.data?.item) {
        setSelectedItem(res.data.item);
      }
      onRefresh?.();
    } catch {
      toast.error("Gagal membuat card tugas di Board");
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/marketing/content/${id}`);
      if (selectedItem?.id === id) setSelectedItem(null);
      toast.success("Konten dihapus dari kalender");
      onRefresh?.();
    } catch {
      toast.error("Gagal menghapus konten");
    }
  };

  return (
    <div className="space-y-6">
      {/* SLA Compliance & Pipeline Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="card rounded-2xl border border-border bg-surface p-4">
          <div className="text-xs font-medium text-sub">Total Jadwal Konten</div>
          <div className="mt-1.5 text-2xl font-extrabold text-ink tabular-nums">{counts.total}</div>
          <div className="mt-1 text-[11px] text-sub">Lintas IG, TikTok, LinkedIn & Email</div>
        </div>
        <div className="card rounded-2xl border border-border bg-surface p-4">
          <div className="text-xs font-medium text-sub">Menunggu Review Manager</div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">{counts.review}</div>
          <div className="mt-1 text-[11px] text-sub">2-Step Approval aktif</div>
        </div>
        <div className="card rounded-2xl border border-border bg-surface p-4">
          <div className="text-xs font-medium text-sub">Perlu Revisi</div>
          <div className="mt-1.5 text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">{counts.revision}</div>
          <div className="mt-1 text-[11px] text-sub">Otomatis naik versi brief</div>
        </div>
        <div className="card rounded-2xl border border-border bg-surface p-4">
          <div className="text-xs font-medium text-sub">Disetujui & Tayang</div>
          <div className="mt-1.5 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {counts.approved + counts.published}
          </div>
          <div className="mt-1 text-[11px] text-sub">
            {counts.approved} siap tayang · {counts.published} sudah live
          </div>
        </div>
      </div>

      {/* Main Content Calendar Card */}
      <div className="card rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border bg-surface2 p-0.5">
              {[
                { id: "list", label: "Daftar", icon: List },
                { id: "calendar", label: "Jadwal", icon: CalendarDays },
                { id: "ig_grid", label: "Preview Grid IG", icon: Grid3X3 },
              ].map((v) => {
                const Icon = v.icon;
                const active = viewMode === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setViewMode(v.id)}
                    className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                    }`}
                  >
                    <Icon size={13} />
                    {v.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <AppSelect
              value={channelFilter}
              onValueChange={setChannelFilter}
              className="w-40 h-9 text-xs"
              options={[
                { value: "all", label: "Semua Channel" },
                { value: "instagram", label: "Instagram" },
                { value: "tiktok", label: "TikTok" },
                { value: "linkedin", label: "LinkedIn" },
                { value: "youtube", label: "YouTube" },
                { value: "email", label: "Email / CRM" },
              ]}
            />
            <AppSelect
              value={statusFilter}
              onValueChange={setStatusFilter}
              className="w-44 h-9 text-xs"
              options={[
                { value: "all", label: "Semua Status Approval" },
                { value: "draft", label: "Draft" },
                { value: "review_manager", label: "Review Manager" },
                { value: "revision", label: "Perlu Revisi" },
                { value: "approved", label: "Disetujui" },
                { value: "published", label: "Tayang" },
              ]}
            />
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="btn-accent h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              Buat Brief Konten
            </button>
          </div>
        </div>

        {/* VIEW 1: LIST */}
        {viewMode === "list" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-sub">
                  <th className="py-2.5 pr-4">Judul & Brief Konten</th>
                  <th className="py-2.5 px-3">Channel / Format</th>
                  <th className="py-2.5 px-3">Jadwal Tayang</th>
                  <th className="py-2.5 px-3">Status Approval</th>
                  <th className="py-2.5 px-3">Integrasi Board</th>
                  <th className="py-2.5 pl-3 text-right">Aksi Cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sub">
                      Belum ada konten pada filter ini.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => {
                    const st = CONTENT_STATUS_META[item.approval_status] || CONTENT_STATUS_META.draft;
                    const plat = SOCIAL_PLATFORM_META[item.channel] || { label: item.channel, color: "#FF5364" };
                    return (
                      <tr key={item.id} className="hover:bg-surface2/50 transition-colors">
                        <td className="py-3 pr-4 max-w-[300px]">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedItem(item);
                              setReviewNote(item.review_notes || "");
                            }}
                            className="text-left font-bold text-sm text-ink hover:text-brand transition-colors cursor-pointer leading-snug"
                          >
                            {item.title}
                          </button>
                          <div className="text-sub mt-0.5 truncate">
                            {item.brand} · {item.pillar} · {item.version} · PIC: {item.pic_name || "-"}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: plat.color }} />
                            {plat.label}
                          </span>
                          <div className="text-[11px] text-sub capitalize">{item.format}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                          <div className="font-semibold text-ink">{formatDateId(item.scheduled_date)}</div>
                          <div className="text-[11px] text-sub">{item.scheduled_time} WIB</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 font-bold ${st.textCls}`}>
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: st.dot }} />
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {item.linked_task_key ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckSquare size={12} />
                              {item.linked_task_key}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleCreateTask(item)}
                              className="btn-ghost h-7 px-2.5 rounded-full border border-border text-[11px] font-semibold text-ink hover:border-brand hover:text-brand whitespace-nowrap"
                            >
                              + Buat Card Tugas
                            </button>
                          )}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {item.approval_status === "draft" && (
                              <button
                                type="button"
                                onClick={() => handleApproveAction(item, "submit_review")}
                                className="btn-ghost h-7 px-2.5 rounded-full border border-border text-[11px] font-semibold whitespace-nowrap"
                              >
                                Ajukan Review
                              </button>
                            )}
                            {(item.approval_status === "review_manager" || item.approval_status === "revision") && (
                              <button
                                type="button"
                                onClick={() => handleApproveAction(item, "approve")}
                                className="btn-ghost h-7 px-2.5 rounded-full border border-emerald-500/40 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap"
                              >
                                Setujui
                              </button>
                            )}
                            {item.approval_status === "approved" && (
                              <button
                                type="button"
                                onClick={() => handleApproveAction(item, "publish")}
                                className="btn-ghost h-7 px-2.5 rounded-full border border-blue-500/40 text-[11px] font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap"
                              >
                                Tandai Tayang
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedItem(item);
                                setReviewNote(item.review_notes || "");
                              }}
                              className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-ink"
                              title="Buka Brief & Approval"
                            >
                              <FileText size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id)}
                              className="btn-ghost h-7 w-7 rounded-full inline-flex items-center justify-center text-sub hover:text-rose-600"
                              title="Hapus"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* VIEW 2: EDITORIAL SCHEDULE GROUPED BY DATE */}
        {viewMode === "calendar" && (
          <div className="space-y-4">
            {groupedByDate.map(([dateKey, dayItems]) => (
              <div key={dateKey} className="border-t border-border/70 pt-3 first:border-t-0 first:pt-0">
                <div className="text-xs font-extrabold uppercase tracking-wider text-sub mb-2 tabular-nums">
                  {formatDateId(dateKey)} ({dayItems.length} konten)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {dayItems.map((item) => {
                    const st = CONTENT_STATUS_META[item.approval_status] || CONTENT_STATUS_META.draft;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedItem(item);
                          setReviewNote(item.review_notes || "");
                        }}
                        className="rounded-xl border border-border bg-surface2/40 hover:border-brand/50 p-3.5 text-left transition-all cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-sub capitalize">
                            {item.channel} · {item.format} · {item.scheduled_time}
                          </span>
                          <span className={`font-bold ${st.textCls}`}>{st.label}</span>
                        </div>
                        <div className="mt-1.5 text-sm font-bold text-ink line-clamp-2">{item.title}</div>
                        <div className="mt-2 text-xs text-sub line-clamp-1">{item.hook || item.caption}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* VIEW 3: 3-COLUMN INSTAGRAM FEED PREVIEW */}
        {viewMode === "ig_grid" && (
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-border">
              <div>
                <div className="text-sm font-extrabold text-ink">@asliri.id — Simulasi Grid Feed Instagram</div>
                <div className="text-xs text-sub">Urutan visual 3 kolom sebelum konten tayang agar estetika feed tetap rapi</div>
              </div>
              <span className="text-xs font-semibold text-sub tabular-nums">{igItems.length} konten IG</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {igItems.map((item) => {
                const st = CONTENT_STATUS_META[item.approval_status] || CONTENT_STATUS_META.draft;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedItem(item);
                      setReviewNote(item.review_notes || "");
                    }}
                    className="group relative aspect-square rounded-xl p-3.5 text-left flex flex-col justify-between overflow-hidden transition-transform hover:scale-[1.01] cursor-pointer border border-border/60"
                    style={{
                      background: `linear-gradient(145deg, ${item.visual_accent || "#FF5364"}24, var(--c-surface2))`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wide">
                      <span className="text-ink/80">{item.format}</span>
                      <span className={st.textCls}>{st.label}</span>
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-extrabold text-ink line-clamp-3 leading-snug">
                        {item.title}
                      </div>
                      <div className="mt-1.5 text-[10px] font-semibold text-sub tabular-nums">
                        {formatDateId(item.scheduled_date)} · {item.pillar}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Brief Detail & 2-Step Approval Drawer/Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-sub capitalize">
                  {selectedItem.brand} · {selectedItem.channel} · {selectedItem.format} · {selectedItem.version}
                </div>
                <h3 className="text-lg font-extrabold text-ink mt-0.5 leading-snug">{selectedItem.title}</h3>
              </div>
              <button type="button" onClick={() => setSelectedItem(null)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">
                Tutup
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs border-y border-border/70 py-3">
              <div>
                <div className="text-sub">Jadwal Tayang</div>
                <div className="font-bold text-ink tabular-nums mt-0.5">
                  {formatDateId(selectedItem.scheduled_date)} · {selectedItem.scheduled_time} WIB
                </div>
              </div>
              <div>
                <div className="text-sub">Status Approval</div>
                <div className={`font-bold mt-0.5 ${(CONTENT_STATUS_META[selectedItem.approval_status] || CONTENT_STATUS_META.draft).textCls}`}>
                  {(CONTENT_STATUS_META[selectedItem.approval_status] || CONTENT_STATUS_META.draft).label}
                </div>
              </div>
              <div>
                <div className="text-sub">Card Tugas</div>
                <div className="font-bold text-ink mt-0.5">
                  {selectedItem.linked_task_key || "Belum dibuat"}
                </div>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="font-bold text-sub uppercase tracking-wider text-[10px]">Hook (3 Detik Pertama)</div>
                <p className="mt-1 text-sm font-semibold text-ink">{selectedItem.hook || "-"}</p>
              </div>
              <div>
                <div className="font-bold text-sub uppercase tracking-wider text-[10px]">Caption & Script</div>
                <p className="mt-1 text-sm text-ink whitespace-pre-wrap leading-relaxed">{selectedItem.caption || "-"}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="font-bold text-sub uppercase tracking-wider text-[10px]">Call to Action (CTA)</div>
                  <p className="mt-1 text-ink font-semibold">{selectedItem.cta || "-"}</p>
                </div>
                <div>
                  <div className="font-bold text-sub uppercase tracking-wider text-[10px]">Hashtags</div>
                  <p className="mt-1 text-brand font-medium">{selectedItem.hashtags || "-"}</p>
                </div>
              </div>
            </div>

            <div className="border-t border-border/70 pt-3 space-y-2.5">
              <label className="block text-xs font-bold text-ink">Catatan Review / Revisi Manager</label>
              <textarea
                rows={2}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Tulis feedback revisi atau catatan persetujuan..."
                className="w-full rounded-xl border border-border bg-surface2 p-3 text-sm text-ink outline-none focus:border-brand"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {!selectedItem.linked_task_key ? (
                  <button
                    type="button"
                    onClick={() => handleCreateTask(selectedItem)}
                    className="btn-ghost h-9 px-3.5 rounded-full border border-border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <CheckSquare size={13} />
                    Buat Card Tugas
                  </button>
                ) : (
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    Tersinkron ke {selectedItem.linked_task_key}
                  </span>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleApproveAction(selectedItem, "revision", reviewNote)}
                    className="btn-ghost h-9 px-3.5 rounded-full border border-rose-500/40 text-xs font-bold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw size={13} />
                    Minta Revisi
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproveAction(selectedItem, "approve", reviewNote)}
                    className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 size={13} />
                    Setujui Konten
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Brief Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-ink">Buat Brief & Jadwal Konten Baru</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="btn-ghost h-8 px-2.5 rounded-full text-xs text-sub">Tutup</button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Judul Konten *</label>
                <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Contoh: Reels Demo Biometrik 3 Detik" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Brand</label>
                  <AppSelect value={form.brand} onValueChange={(v) => setForm((f) => ({ ...f, brand: v }))} className="w-full" options={(data?.brands || []).map((b) => ({ value: b, label: b }))} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Channel</label>
                  <AppSelect value={form.channel} onValueChange={(v) => setForm((f) => ({ ...f, channel: v }))} className="w-full" options={[{ value: "instagram", label: "Instagram" }, { value: "tiktok", label: "TikTok" }, { value: "linkedin", label: "LinkedIn" }, { value: "youtube", label: "YouTube" }, { value: "email", label: "Email / CRM" }]} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Format</label>
                  <AppSelect value={form.format} onValueChange={(v) => setForm((f) => ({ ...f, format: v }))} className="w-full" options={FORMAT_OPTIONS} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Pilar Konten</label>
                  <AppSelect value={form.pillar} onValueChange={(v) => setForm((f) => ({ ...f, pillar: v }))} className="w-full" options={PILLAR_OPTIONS} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Tanggal Tayang</label>
                  <DatePicker value={form.scheduled_date} onChange={(v) => setForm((f) => ({ ...f, scheduled_date: v }))} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Jam (WIB)</label>
                  <TimePicker value={form.scheduled_time} onChange={(v) => setForm((f) => ({ ...f, scheduled_time: v }))} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Hook Pembuka</label>
                <input value={form.hook} onChange={(e) => setForm((f) => ({ ...f, hook: e.target.value }))} placeholder="Kalimat penarik perhatian di 3 detik pertama..." className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Caption / Script</label>
                <textarea rows={3} value={form.caption} onChange={(e) => setForm((f) => ({ ...f, caption: e.target.value }))} placeholder="Tulis caption atau poin script..." className="w-full rounded-xl border border-border bg-surface2 p-3 text-sm text-ink outline-none focus:border-brand" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">CTA</label>
                  <input value={form.cta} onChange={(e) => setForm((f) => ({ ...f, cta: e.target.value }))} placeholder="Klik link bio / Komen DEMO" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">Hashtags</label>
                  <input value={form.hashtags} onChange={(e) => setForm((f) => ({ ...f, hashtags: e.target.value }))} placeholder="#eKYC #ASLISpace" className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink outline-none focus:border-brand" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="btn-ghost h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0">Batal</button>
                <button type="submit" className="btn-accent h-9 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                  <Send size={13} />
                  Simpan Brief
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
