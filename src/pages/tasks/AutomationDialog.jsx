import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Trash2, Plus, Sparkles, X, Clock, Calendar, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { TimePicker } from "../../components/ui/date-picker";
import { AppSelect } from "../../components/ui/select";
import { playSound } from "../../lib/sound";

const DAYS = [
  { val: "monday", key: "auto_day_mon", label: "Senin" },
  { val: "tuesday", key: "auto_day_tue", label: "Selasa" },
  { val: "wednesday", key: "auto_day_wed", label: "Rabu" },
  { val: "thursday", key: "auto_day_thu", label: "Kamis" },
  { val: "friday", key: "auto_day_fri", label: "Jumat" },
  { val: "saturday", key: "auto_day_sat", label: "Sabtu" },
  { val: "sunday", key: "auto_day_sun", label: "Minggu" }
];

export default function AutomationDialog({ open, onClose, onGenerated }) {
  const { labels, t } = useApp();
  const [automations, setAutomations] = useState([]);
  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(false);
  const [runningId, setRunningId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // Form states
  const [brandName, setBrandName] = useState("ASLI RI");
  const [templatePrefix, setTemplatePrefix] = useState("Regular");
  const [cardCount, setCardCount] = useState(3);
  const [dayOfWeek, setDayOfWeek] = useState("monday");
  const [time, setTime] = useState("09:00");
  const [boardId, setBoardId] = useState("");
  const [checkpointsText, setCheckpointsText] = useState("Riset & Konsep, Draft Awal, Review Requestor, Finalisasi");

  const load = async () => {
    try {
      const [resAuto, resBoards] = await Promise.all([
        api.get("/task-automations"),
        api.get("/boards")
      ]);
      setAutomations(resAuto.data || []);
      setBoards(resBoards.data || []);
      if (resBoards.data?.length && !boardId) {
        setBoardId(resBoards.data[0].id);
      }
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  useEffect(() => {
    if (open) {
      load();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      if (document.querySelector('[data-radix-popper-content-wrapper], [role="listbox"]')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      if (confirmDeleteId) {
        setConfirmDeleteId(null);
      } else {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, confirmDeleteId, onClose]);

  if (!open) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!brandName.trim()) return toast.error(t("auto_brand_required", "Nama brand diperlukan"));
    if (cardCount < 1) return toast.error(t("auto_min_cards_err", "Jumlah kartu minimal 1"));

    const cps = checkpointsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setLoading(true);
    try {
      await api.post("/task-automations", {
        brand: brandName.trim(),
        prefix: templatePrefix.trim() || "Regular",
        count: Number(cardCount),
        schedule_day: dayOfWeek,
        schedule_time: time,
        board_id: boardId || boards[0]?.id,
        checkpoints: cps
      });
      toast.success(t("auto_saved_toast", "Otomatisasi jadwal berhasil disimpan!"));
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
    setLoading(false);
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/task-automations/${id}`);
      setConfirmDeleteId(null);
      toast.success(t("auto_deleted_toast", "Otomatisasi dihapus"));
      load();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const handleRunNow = async (id) => {
    setRunningId(id);
    try {
      const res = await api.post(`/task-automations/${id}/run`);
      playSound("task_create");
      const count = res.data?.created?.length ?? res.data?.created_count ?? res.data?.tasks?.length ?? 0;
      toast.success(`${t("auto_run_success_prefix", "Berhasil membuat")} ${count} ${t("auto_run_success_suffix", "card otomatis!")}`);
      onGenerated?.();
    } catch (err) {
      toast.error(errMsg(err));
    }
    setRunningId(null);
  };

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="automation-dialog"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="fixed inset-0 z-[130] !m-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 bg-surface p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand/10 text-brand">
              <Sparkles size={20} />
            </span>
            <div>
              <h3 className="text-lg font-bold text-ink">{t("tasks_automation", "Otomatisasi Tugas Rutin")}</h3>
              <p className="text-xs text-sub">{t("auto_subtitle", "Buat tugas template otomatis terjadwal untuk tim Anda.")}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-sub hover:bg-surface2"
            aria-label={t("auto_close_aria", "Tutup")}
          >
            <X size={18} />
          </button>
        </div>

        {/* Existing Automations */}
        <div className="mt-5 space-y-3">
          <h4 className="text-xs font-bold text-sub uppercase tracking-wider">{t("auto_saved_hdr", "Aturan Otomatisasi Tersimpan")}</h4>
          {automations.length === 0 ? (
            <p className="rounded-2xl border border-dashed p-4 text-center text-xs text-sub">
              {t("auto_empty", "Belum ada otomatisasi. Atur template di bawah untuk menjadwalkan tugas otomatis.")}
            </p>
          ) : (
            <div className="space-y-2">
              {automations.map((a) => {
                const dayObj = DAYS.find((d) => d.val === (a.schedule_day || a.day));
                const dayLabel = dayObj ? t(dayObj.key, dayObj.label) : (a.schedule_day || a.day);
                return (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface2/40 p-4 transition-all hover:bg-surface2/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-bold text-brand">
                        {a.brand || a.brand_name || "ASLI RI"}
                      </span>
                      <span className="font-bold text-sm text-ink truncate">
                        {a.prefix} 1–{a.count}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-xs text-sub">
                      <span className="flex items-center gap-1">
                        <Calendar size={13} />
                        {t("auto_every_prefix", "Tiap")} {dayLabel}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock size={13} />
                        {a.schedule_time || a.time || "09:00"} {t("auto_wib_suffix", "WIB")}
                      </span>
                      <span>· {a.count} {t("auto_cards_unit", "Kartu")}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleRunNow(a.id)}
                      disabled={runningId === a.id}
                      className="btn-accent flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold shadow-sm"
                      title={t("auto_run_title", "Generate kartu sekarang")}
                    >
                      <Play size={12} fill="currentColor" />
                      {runningId === a.id ? t("auto_running_btn", "Membuat…") : t("auto_run_btn", "Jalankan Sekarang")}
                    </button>
                    {confirmDeleteId === a.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(a.id)}
                          className="btn-accent h-9 bg-[#FF5364] hover:bg-[#e64454] px-3 text-xs font-semibold text-white whitespace-nowrap"
                        >
                          {t("auto_delete_btn", "Hapus")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="btn-ghost h-9 px-2.5 text-xs font-semibold whitespace-nowrap"
                        >
                          {t("auto_cancel_btn", "Batal")}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(a.id)}
                        className="btn-ghost flex h-9 w-9 items-center justify-center p-0 text-sub hover:bg-[#FF5364]/10 hover:text-[#FF5364] hover:border-[#FF5364]/40"
                        aria-label={t("auto_delete_aria", "Hapus otomatisasi")}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Create new automation form */}
        <form onSubmit={handleCreate} className="mt-6 rounded-2xl border bg-surface2/30 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Plus size={16} className="text-brand" />
            <h4 className="text-sm font-bold text-ink">{t("auto_form_title", "Tambah Otomatisasi Baru")}</h4>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-sub mb-1">{t("auto_field_brand", "Brand / Klien")}</label>
              <input
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder={t("auto_field_brand_ph", "Contoh: ASLI RI")}
                className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-semibold outline-none focus:border-brand"
                list="brand-suggestions"
              />
              <datalist id="brand-suggestions">
                <option value="ASLI RI" />
                {labels.map((l) => (
                  <option key={l.id} value={l.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-sub mb-1">{t("auto_field_prefix", "Prefix / Template Judul")}</label>
              <input
                value={templatePrefix}
                onChange={(e) => setTemplatePrefix(e.target.value)}
                placeholder={t("auto_field_prefix_ph", "Contoh: Regular")}
                className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-semibold outline-none focus:border-brand"
              />
              <span className="text-[10px] text-slate-400">{t("auto_field_prefix_hint_pre", "Akan membuat:")} {templatePrefix} 1, {templatePrefix} 2, {t("auto_field_prefix_hint_suf", "dst.")}</span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-bold text-sub mb-1">{t("auto_field_count", "Jumlah Tugas")}</label>
              <input
                type="number"
                min="1"
                max="20"
                value={cardCount}
                onChange={(e) => setCardCount(Math.max(1, parseInt(e.target.value) || 1))}
                className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-semibold outline-none focus:border-brand"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-sub mb-1">{t("auto_field_day", "Jadwal Hari")}</label>
              <AppSelect
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value)}
                className="h-10 w-full"
              >
                {DAYS.map((d) => (
                  <option key={d.val} value={d.val}>{t(d.key, d.label)}</option>
                ))}
              </AppSelect>
            </div>

            <div>
              <label className="block text-xs font-bold text-sub mb-1">{t("auto_field_time", "Jam WIB")}</label>
              <TimePicker
                value={time}
                onChange={setTime}
                className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-sub mb-1">{t("auto_field_board", "Target Board")}</label>
            <AppSelect
              value={boardId}
              onChange={(e) => setBoardId(e.target.value)}
              className="h-10 w-full"
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </AppSelect>
          </div>

          <div>
            <label className="block text-xs font-bold text-sub mb-1">{t("auto_field_checkpoints", "Checkpoint Bawaan")}</label>
            <input
              value={checkpointsText}
              onChange={(e) => setCheckpointsText(e.target.value)}
              placeholder={t("auto_field_checkpoints_ph", "Riset, Draft Desain, Review, Selesai")}
              className="h-10 w-full rounded-xl border bg-surface px-3 text-xs outline-none focus:border-brand"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={loading}
              className="btn-accent flex h-10 items-center gap-1.5 px-5 text-sm font-bold shadow-md disabled:opacity-50"
            >
              <Plus size={15} /> {t("auto_submit_btn", "Simpan Aturan Otomatisasi")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
}
