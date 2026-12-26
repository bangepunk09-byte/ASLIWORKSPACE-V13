import {
  SALES_OVERVIEW_CACHE_KEY,
  clearCachedSalesOverview,
  readCachedSalesOverview,
  writeCachedSalesOverview,
  getInitialSalesOverview,
} from "./salesCache";
import { EXCEL_COLORS, exportStyledExcelWorkbook } from "./styledExcelExport";
export {
  SALES_OVERVIEW_CACHE_KEY,
  clearCachedSalesOverview,
  readCachedSalesOverview,
  writeCachedSalesOverview,
  getInitialSalesOverview,
};

export const SALES_STAGES = [
  {
    key: "lead",
    label: "Lead Masuk",
    shortLabel: "Lead",
    order: 1,
    progressPct: 10,
    columnColor: "#F0F4FA",
    defaultMaxDays: 5,
    exitCriteria: "Klien sudah merespons dan jadwal meeting awal sudah disepakati",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    dotClass: "bg-slate-500",
  },
  {
    key: "initial_meeting",
    label: "Meeting Awal",
    shortLabel: "Meeting",
    order: 2,
    progressPct: 20,
    columnColor: "#E0F2FE",
    defaultMaxDays: 7,
    exitCriteria: "Meeting terlaksana dan kebutuhan bisnis utama klien sudah tercatat",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60",
    dotClass: "bg-sky-500",
  },
  {
    key: "qualification",
    label: "Kualifikasi",
    shortLabel: "Kualifikasi",
    order: 3,
    progressPct: 30,
    columnColor: "#ECFEFF",
    defaultMaxDays: 7,
    exitCriteria: "Skala kebutuhan, estimasi anggaran, dan pengambil keputusan sudah jelas",
    badgeClass: "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-800/60",
    dotClass: "bg-cyan-500",
  },
  {
    key: "nda",
    label: "NDA (Legal)",
    shortLabel: "NDA",
    order: 4,
    progressPct: 40,
    columnColor: "#EEF2FF",
    defaultMaxDays: 10,
    exitCriteria: "Draf NDA sudah ditandatangani (boleh berjalan paralel dengan proposal awal)",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60",
    dotClass: "bg-indigo-500",
  },
  {
    key: "poc",
    label: "POC / Uji Coba",
    shortLabel: "POC",
    order: 5,
    progressPct: 55,
    columnColor: "#F5F3FF",
    defaultMaxDays: 14,
    exitCriteria: "Hasil uji coba teknis disetujui oleh tim klien",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60",
    dotClass: "bg-violet-500",
  },
  {
    key: "proposal_negotiation",
    label: "Proposal & Nego",
    shortLabel: "Proposal",
    order: 6,
    progressPct: 70,
    columnColor: "#FEF3C7",
    defaultMaxDays: 10,
    exitCriteria: "Harga akhir dan ruang lingkup kerja sama disepakati kedua pihak",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
    dotClass: "bg-amber-500",
  },
  {
    key: "pks",
    label: "PKS Review",
    shortLabel: "PKS Review",
    order: 7,
    progressPct: 80,
    columnColor: "#F3E8FF",
    defaultMaxDays: 14,
    exitCriteria: "Perjanjian Kerja Sama (PKS) sudah final dan ditandatangani",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60",
    dotClass: "bg-purple-500",
  },
  {
    key: "po_invoice",
    label: "PO & Invoice",
    shortLabel: "PO / Invoice",
    order: 8,
    progressPct: 90,
    columnColor: "#FFEDD5",
    defaultMaxDays: 14,
    exitCriteria: "PO diterima dan tagihan invoice sudah diterbitkan ke klien",
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60",
    dotClass: "bg-orange-500",
  },
  {
    key: "closed_won",
    label: "Existing Client",
    shortLabel: "Existing Client",
    order: 9,
    progressPct: 100,
    columnColor: "#DCFCE7",
    defaultMaxDays: 365,
    exitCriteria: "Deal selesai dan masuk siklus pendampingan klien aktif",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
    dotClass: "bg-emerald-500",
  },
  {
    key: "closed_lost",
    label: "Loss Client",
    shortLabel: "Loss Client",
    order: 10,
    progressPct: 0,
    columnColor: "#FFE4E6",
    defaultMaxDays: 90,
    exitCriteria: "Wajib mencatat alasan batal dan otomatis masuk jadwal sapa ulang 90 hari",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
    dotClass: "bg-rose-500",
  },
];

export const STAGE_MAP = Object.fromEntries(SALES_STAGES.map((s) => [s.key, s]));

export const LATE_STAGE_KEYS = ["proposal_negotiation", "pks", "po_invoice"];

export function isLateStageDeal(deal) {
  return LATE_STAGE_KEYS.includes(deal?.stage);
}

export const BOTTLENECK_OPTIONS = [
  { key: "none", label: "Lancar (Tanpa Hambatan)", tone: "emerald" },
  { key: "no_response", label: "Klien Belum Membalas", tone: "amber" },
  { key: "client_slow_response", label: "Respons Klien Lambat (Nurture)", tone: "amber" },
  { key: "waiting_legal", label: "Menunggu Review Legal (NDA / PKS)", tone: "indigo" },
  { key: "waiting_poc", label: "Menunggu Uji Coba Teknis (POC)", tone: "violet" },
  { key: "price_negotiation", label: "Negosiasi Harga & Kuota", tone: "amber" },
  { key: "budget_approval", label: "Menunggu Persetujuan Anggaran Klien", tone: "amber" },
  { key: "waiting_po_finance", label: "Menunggu PO / Pembayaran Tagihan", tone: "rose" },
  { key: "invoice_overdue", label: "Tagihan Invoice Lewat Jatuh Tempo", tone: "rose" },
  { key: "client_internal_approval", label: "Menunggu Persetujuan Direksi Klien", tone: "sky" },
];

export const BOTTLENECK_MAP = {
  ...Object.fromEntries(BOTTLENECK_OPTIONS.map((b) => [b.key, b])),
  no_reply: { key: "no_response", label: "Klien Belum Membalas", tone: "amber" },
};

export function mergeBottleneckOptions(customList = []) {
  const seenKeys = new Set(BOTTLENECK_OPTIONS.map((b) => b.key));
  const seenLabels = new Set(BOTTLENECK_OPTIONS.map((b) => b.label.toLowerCase()));
  const extras = [];
  for (const item of Array.isArray(customList) ? customList : []) {
    if (!item || typeof item !== "object") continue;
    const key = String(item.key || "").trim();
    const label = String(item.label || "").trim();
    if (!key || !label) continue;
    if (seenKeys.has(key) || seenLabels.has(label.toLowerCase())) continue;
    seenKeys.add(key);
    seenLabels.add(label.toLowerCase());
    extras.push({ key, label, tone: "amber", isCustom: true });
  }
  return [...BOTTLENECK_OPTIONS, ...extras];
}

export const LEGAL_STATUS_OPTIONS = [
  { key: "not_started", label: "Belum Mulai", badgeClass: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300" },
  { key: "drafting", label: "Penyusunan Draf", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
  { key: "review", label: "Proses Review", badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300" },
  { key: "negotiation", label: "Negosiasi Klausul", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300" },
  { key: "sent_to_client", label: "Terkirim ke Klien", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
  { key: "waiting_client", label: "Menunggu Klien", badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300" },
  { key: "signing", label: "Proses Signing (TTD)", badgeClass: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300" },
  { key: "signed", label: "Sudah Tanda Tangan", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300" },
];

export const LEGAL_STATUS_MAP = Object.fromEntries(LEGAL_STATUS_OPTIONS.map((s) => [s.key, s]));

export const LEGAL_POSITION_OPTIONS = [
  { key: "us", label: "Di Internal", badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300" },
  { key: "client", label: "Di Klien", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300" },
];

export const LEGAL_POSITION_MAP = Object.fromEntries(LEGAL_POSITION_OPTIONS.map((p) => [p.key, p]));

export const INVOICE_STATUS_OPTIONS = [
  { key: "not_sent", label: "Belum Mulai", badgeClass: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300" },
  { key: "sent", label: "Terkirim ke Klien", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
  { key: "paid", label: "Sudah Dibayar", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300" },
  { key: "overdue", label: "Lewat Jatuh Tempo", badgeClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300" },
];

export const INVOICE_STATUS_MAP = {
  ...Object.fromEntries(INVOICE_STATUS_OPTIONS.map((s) => [s.key, s])),
  // Legacy display fallbacks for historical deals
  received_by_client: { key: "sent", label: "Terkirim ke Klien", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
  received: { key: "sent", label: "Terkirim ke Klien", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
  processing: { key: "sent", label: "Terkirim ke Klien", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
  partial: { key: "sent", label: "Terkirim ke Klien", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
};

export const FOLLOWUP_QUICK_PRESETS = [
  { label: "Hari Ini", addDays: 0 },
  { label: "Besok", addDays: 1 },
  { label: "+2 Hari", addDays: 2 },
  { label: "+3 Hari", addDays: 3 },
  { label: "+5 Hari", addDays: 5 },
  { label: "Minggu Depan", addDays: 7 },
  { label: "+14 Hari", addDays: 14 },
  { label: "+30 Hari", addDays: 30 },
];

export const REMIND_BEFORE_OPTIONS = [
  { value: 0, label: "Ingatkan tepat di Hari-H" },
  { value: 1, label: "Ingatkan 1 hari sebelumnya (H-1)" },
  { value: 2, label: "Ingatkan 2 hari sebelumnya (H-2)" },
  { value: 3, label: "Ingatkan 3 hari sebelumnya (H-3)" },
  { value: 7, label: "Ingatkan 7 hari sebelumnya (H-7)" },
];

export const REPEAT_REMINDER_OPTIONS = [
  { value: 0, label: "Sekali saja sesuai jadwal" },
  { value: 1, label: "Ulangi setiap hari sampai selesai" },
  { value: 2, label: "Ulangi setiap 2 hari" },
  { value: 3, label: "Ulangi setiap 3 hari" },
  { value: 5, label: "Ulangi setiap 5 hari" },
  { value: 7, label: "Ulangi setiap minggu (7 hari)" },
];

export function getLocalizedSalesStages(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return SALES_STAGES.map((s) => ({
    ...s,
    label: tr(`sales_stage_${s.key}_label`, s.label),
    shortLabel: tr(`sales_stage_${s.key}_short`, s.shortLabel),
    exitCriteria: tr(`sales_stage_${s.key}_exit`, s.exitCriteria),
  }));
}

export function getLocalizedStageLabel(stageKey, t = null, fallbackLabel = "") {
  const st = STAGE_MAP[stageKey];
  const fb = fallbackLabel || st?.label || stageKey || "";
  if (typeof t === "function" && st) return t(`sales_stage_${st.key}_label`, fb);
  return fb;
}

export function getLocalizedBottleneckOptions(customList = [], t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return mergeBottleneckOptions(customList).map((b) => ({
    ...b,
    label: b.isCustom ? b.label : tr(`sales_bottleneck_${b.key}`, b.label),
  }));
}

export function getLocalizedBottleneckLabel(key, customList = [], t = null) {
  const norm = key === "no_reply" ? "no_response" : key;
  const found = getLocalizedBottleneckOptions(customList, t).find((b) => b.key === norm);
  if (found) return found.label;
  return norm || "-";
}

export function getLocalizedLegalStatusOptions(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return LEGAL_STATUS_OPTIONS.map((o) => ({
    ...o,
    label: tr(`sales_legal_status_${o.key}`, o.label),
  }));
}

export function getLocalizedLegalPositionOptions(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return LEGAL_POSITION_OPTIONS.map((o) => ({
    ...o,
    label: tr(`sales_legal_pos_${o.key}`, o.label),
  }));
}

export function getLocalizedInvoiceStatusOptions(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return INVOICE_STATUS_OPTIONS.map((o) => ({
    ...o,
    label: tr(`sales_inv_status_${o.key}`, o.label),
  }));
}

export function getLocalizedFollowupPresets(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const keyMap = {
    0: "sales_followup_preset_today",
    1: "sales_followup_preset_tomorrow",
    2: "sales_followup_preset_2d",
    3: "sales_followup_preset_3d",
    5: "sales_followup_preset_5d",
    7: "sales_followup_preset_7d",
    14: "sales_followup_preset_14d",
    30: "sales_followup_preset_30d",
  };
  return FOLLOWUP_QUICK_PRESETS.map((p) => ({
    ...p,
    label: tr(keyMap[p.addDays] || `sales_followup_preset_${p.addDays}`, p.label),
  }));
}

export function getLocalizedRemindBeforeOptions(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return REMIND_BEFORE_OPTIONS.map((o) => ({
    ...o,
    label: tr(`sales_remind_before_${o.value}`, o.label),
  }));
}

export function getLocalizedRepeatReminderOptions(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return REPEAT_REMINDER_OPTIONS.map((o) => ({
    ...o,
    label: tr(`sales_repeat_rem_${o.value}`, o.label),
  }));
}

export function addDaysIsoDate(days = 0, baseIso) {
  const base = baseIso ? new Date(baseIso) : new Date();
  const validBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const d = new Date(validBase.getTime() + Number(days || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

export function formatIdrCurrency(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function parseIdrDigits(val) {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "";
    return String(Math.max(0, Math.round(val)));
  }
  const digits = String(val).replace(/\D+/g, "");
  if (!digits) return "";
  return digits.replace(/^0+(?=\d)/, "");
}

export function formatIdrDigits(val) {
  const digits = parseIdrDigits(val);
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatCompactIdr(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num) || num === 0) return "Rp 0";
  if (num >= 1_000_000_000) {
    const b = (num / 1_000_000_000).toFixed(num % 1_000_000_000 === 0 ? 0 : 2);
    return `Rp ${b.replace(".", ",")} M`;
  }
  if (num >= 1_000_000) {
    const m = (num / 1_000_000).toFixed(num % 1_000_000 === 0 ? 0 : 0);
    return `Rp ${m} Jt`;
  }
  return formatIdrCurrency(num);
}

export function formatShortDateId(iso) {
  if (!iso) return "—";
  const raw = typeof iso === "string" || typeof iso === "number" ? String(iso).trim() : "";
  if (!raw) return "—";
  const d = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
  if (Number.isNaN(d.getTime())) return raw;
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatMonthYearId(isoOrMonth) {
  if (!isoOrMonth) return "";
  const raw = String(isoOrMonth).trim();
  const ym = raw.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return "";
  const [yStr, mStr] = ym.split("-");
  const mIdx = Number(mStr) - 1;
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  if (mIdx < 0 || mIdx > 11) return ym;
  return `${months[mIdx]} ${yStr}`;
}

export const CLOSING_PERIOD_OPTIONS = [
  { value: "ALL", label: "Semua Target Closing" },
  { value: "THIS_MONTH", label: "Target Closing Bulan Ini" },
  { value: "NEXT_MONTH", label: "Target Closing Bulan Depan" },
  { value: "THIS_QUARTER", label: "Target Closing Kuartal Ini" },
];

export function getLocalizedClosingPeriodOptions(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return CLOSING_PERIOD_OPTIONS.map((o) => ({
    ...o,
    label: tr(`sales_closing_period_${o.value.toLowerCase()}`, o.label),
  }));
}

export function matchesClosingPeriodFilter(deal, periodFilter = "ALL") {
  if (!periodFilter || periodFilter === "ALL") return true;
  const rawDate = deal?.expected_close_date || deal?.expected_close_month || "";
  const ym = String(rawDate).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return false;

  const now = new Date();
  const curY = now.getFullYear();
  const curM = now.getMonth() + 1; // 1..12
  const thisYm = `${curY}-${String(curM).padStart(2, "0")}`;

  const nextY = curM === 12 ? curY + 1 : curY;
  const nextM = curM === 12 ? 1 : curM + 1;
  const nextYm = `${nextY}-${String(nextM).padStart(2, "0")}`;

  if (periodFilter === "THIS_MONTH") return ym === thisYm;
  if (periodFilter === "NEXT_MONTH") return ym === nextYm;
  if (periodFilter === "THIS_QUARTER") {
    const [dY, dM] = ym.split("-").map(Number);
    const curQ = Math.floor((curM - 1) / 3);
    const dealQ = Math.floor((dM - 1) / 3);
    return dY === curY && dealQ === curQ;
  }
  return true;
}

export const QUICK_FOLLOWUP_OUTCOMES = [
  {
    label: "Sudah dihubungi via WA, menunggu balasan",
    outcome: "Sudah dihubungi via WhatsApp, menunggu konfirmasi dari PIC klien.",
    suggestedNext: "Follow up kembali konfirmasi balasan WhatsApp dari PIC klien",
    addDays: 2,
  },
  {
    label: "Diskusi / Meeting lancar, lanjut tahap berikutnya",
    outcome: "Diskusi dengan PIC klien berjalan lancar, sepakat lanjut ke proses berikutnya.",
    suggestedNext: "Kirim rangkuman hasil diskusi & tindak lanjuti dokumen tahap berikutnya",
    addDays: 2,
  },
  {
    label: "Dokumen sedang direview internal klien",
    outcome: "Dokumen (NDA/PKS/Proposal) sudah diterima dan sedang direview tim internal klien.",
    suggestedNext: "Cek perkembangan hasil review dokumen dengan PIC klien",
    addDays: 3,
  },
  {
    label: "Klien minta dihubungi minggu depan",
    outcome: "PIC klien sedang padat jadwal dan meminta dihubungi kembali minggu depan.",
    suggestedNext: "Hubungi kembali PIC klien sesuai jadwal minggu depan",
    addDays: 7,
  },
];

export function getLocalizedQuickFollowupOutcomes(t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return QUICK_FOLLOWUP_OUTCOMES.map((q, idx) => ({
    ...q,
    label: tr(`sales_quick_outcome_${idx + 1}_label`, q.label),
    outcome: tr(`sales_quick_outcome_${idx + 1}_text`, q.outcome),
    suggestedNext: tr(`sales_quick_outcome_${idx + 1}_next`, q.suggestedNext),
  }));
}

export function formatRelativeDayLabel(daysFromToday, t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  if (daysFromToday === null || daysFromToday === undefined || daysFromToday === "") {
    return tr("sales_rel_unscheduled", "Belum dijadwalkan");
  }
  let delta = Number(daysFromToday);
  if (!Number.isFinite(delta) && typeof daysFromToday === "string") {
    const parsed = new Date(
      daysFromToday.length === 10 ? `${daysFromToday}T00:00:00` : daysFromToday
    );
    if (!Number.isNaN(parsed.getTime())) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      parsed.setHours(0, 0, 0, 0);
      delta = Math.round((parsed.getTime() - today.getTime()) / 86400000);
    }
  }
  if (!Number.isFinite(delta)) return tr("sales_rel_unscheduled", "Belum dijadwalkan");
  if (delta === 0) return tr("sales_rel_today", "Hari ini");
  if (delta === 1) return tr("sales_rel_tomorrow", "Besok");
  if (delta > 1) return `${delta} ${tr("sales_rel_days_later", "hari lagi")}`;
  return `${tr("sales_rel_overdue_prefix", "Terlewat")} ${Math.abs(delta)} ${tr("common_day_unit", "hari")}`;
}

export function buildSalesFollowUpIndex({ liveTasks = [], directory = [] } = {}) {
  const taskByIdMap = new Map();
  const taskByDealKindMap = new Map();
  const userByIdMap = new Map();

  if (Array.isArray(liveTasks)) {
    for (let i = 0; i < liveTasks.length; i += 1) {
      const t = liveTasks[i];
      if (!t) continue;
      if (t.id) taskByIdMap.set(t.id, t);
      if (t.sales_deal_id && t.sales_task_kind) {
        const kk = `${t.sales_deal_id}:${t.sales_task_kind}`;
        if (!taskByDealKindMap.has(kk)) taskByDealKindMap.set(kk, t);
      }
    }
  }

  if (Array.isArray(directory)) {
    for (let i = 0; i < directory.length; i += 1) {
      const u = directory[i];
      if (u && u.user_id !== undefined && u.user_id !== null) {
        userByIdMap.set(String(u.user_id), u);
      }
    }
  }

  return { taskByIdMap, taskByDealKindMap, userByIdMap };
}

export function resolveDealFollowUpTarget(
  deal,
  {
    liveTasks = [],
    directory = [],
    followUpIndex = null,
    taskByIdMap = null,
    taskByDealKindMap = null,
    userByIdMap = null,
  } = {}
) {
  if (!deal) {
    return {
      mode: "client",
      docType: null,
      docLabel: null,
      position: null,
      positionLabel: null,
      draftVersion: "",
      taskId: null,
      taskKey: null,
      assignedPic: null,
      hasTask: false,
    };
  }

  const stage = deal.stage || "lead";
  if (stage === "closed_won" || stage === "closed_lost" || stage === "po_invoice" || deal.is_invoice_overdue) {
    return {
      mode: "client",
      docType: null,
      docLabel: null,
      position: null,
      positionLabel: null,
      draftVersion: "",
      taskId: null,
      taskKey: null,
      assignedPic: null,
      hasTask: false,
    };
  }

  const idxTaskById = followUpIndex?.taskByIdMap || taskByIdMap;
  const idxTaskByDealKind = followUpIndex?.taskByDealKindMap || taskByDealKindMap;
  const idxUserById = followUpIndex?.userByIdMap || userByIdMap;
  const taskArr = Array.isArray(liveTasks) ? liveTasks : [];
  const dirArr = Array.isArray(directory) ? directory : [];
  const lt = deal.linked_tasks && typeof deal.linked_tasks === "object" ? deal.linked_tasks : {};

  const resolveUserObj = (uid, fallbackPics = []) => {
    const cleanId = String(uid || "").trim();
    if (!cleanId) return null;
    const fromDir = idxUserById
      ? idxUserById.get(cleanId)
      : dirArr.find((u) => u && String(u.user_id) === cleanId);
    if (fromDir) {
      return {
        user_id: fromDir.user_id,
        name: fromDir.name || fromDir.email || cleanId,
        avatar: fromDir.avatar || fromDir.picture || "",
      };
    }
    const fromPics = (Array.isArray(fallbackPics) ? fallbackPics : []).find(
      (p) => p && String(p.user_id) === cleanId
    );
    if (fromPics) return fromPics;
    if (deal.legal_pic_id && String(deal.legal_pic_id) === cleanId) {
      return {
        user_id: cleanId,
        name: deal.legal_pic_name || "Tim Legal",
        avatar: "",
      };
    }
    return { user_id: cleanId, name: "Tim Legal", avatar: "" };
  };

  const inspectDoc = (docType) => {
    const isNda = docType === "nda";
    const status = (isNda ? deal.nda_status : deal.pks_status) || "not_started";
    const pos = (isNda ? deal.nda_position : deal.pks_position) === "client" ? "client" : "us";
    const draftVersion = (isNda ? deal.nda_draft_version : deal.pks_draft_version) || "";
    const kind = isNda ? "legal_nda" : "legal_pks";
    const baseTaskId = isNda
      ? deal.nda_task_id || lt.legal_nda_task_id || null
      : deal.pks_task_id || lt.legal_pks_task_id || null;
    const baseTaskKey = isNda
      ? deal.nda_task_key || lt.legal_nda_task_key || null
      : deal.pks_task_key || lt.legal_pks_task_key || null;

    let liveTask = baseTaskId
      ? idxTaskById
        ? idxTaskById.get(baseTaskId) || null
        : taskArr.find((t) => t && t.id === baseTaskId) || null
      : null;
    if (!liveTask && deal.id) {
      liveTask = idxTaskByDealKind
        ? idxTaskByDealKind.get(`${deal.id}:${kind}`) || null
        : taskArr.find((t) => t && t.sales_deal_id === deal.id && t.sales_task_kind === kind) || null;
    }

    const taskId = liveTask?.id || baseTaskId || null;
    const taskKey = liveTask?.key || liveTask?.number_str || baseTaskKey || null;
    const reviewApproved = Boolean(isNda ? deal.nda_review_approved : deal.pks_review_approved);
    const isDone = status === "signed" || liveTask?.status === "done" || reviewApproved;
    const docAssigned = Boolean(
      taskId || (isNda ? deal.nda_assigned : deal.pks_assigned)
    );
    const active = !isDone && (status !== "not_started" || stage === docType || docAssigned);

    let acceptedPics = Array.isArray(isNda ? deal.nda_accepted_pics : deal.pks_accepted_pics)
      ? isNda
        ? deal.nda_accepted_pics
        : deal.pks_accepted_pics
      : [];

    if (liveTask) {
      const liveIds = Array.from(
        new Set(
          [
            ...(Array.isArray(liveTask.assignee_ids) ? liveTask.assignee_ids : []),
            ...(liveTask.assignee_id ? [liveTask.assignee_id] : []),
          ]
            .map((id) => String(id || "").trim())
            .filter(Boolean)
        )
      );
      if (liveIds.length > 0) {
        acceptedPics = liveIds.map((uid) => resolveUserObj(uid, acceptedPics)).filter(Boolean);
      }
    }

    const legalAccepted = Array.isArray(deal.legal_accepted_pics) ? deal.legal_accepted_pics : [];
    const fallbackId = !docAssigned && deal.legal_pic_id ? deal.legal_pic_id : null;
    const assignedPic =
      acceptedPics[0] ||
      legalAccepted[0] ||
      (fallbackId ? resolveUserObj(fallbackId, legalAccepted) : null);

    return {
      docType,
      docLabel: isNda ? "NDA" : "PKS",
      status,
      position: pos,
      positionLabel: pos === "client" ? "Di Klien" : "Di Internal",
      draftVersion,
      taskId,
      taskKey,
      hasTask: docAssigned,
      assignedPic,
      active,
    };
  };

  const ndaInfo = inspectDoc("nda");
  const pksInfo = inspectDoc("pks");

  let activeDoc = null;
  if (stage === "pks") {
    activeDoc = pksInfo.active ? pksInfo : ndaInfo.active ? ndaInfo : null;
  } else if (stage === "nda") {
    activeDoc = ndaInfo.active ? ndaInfo : pksInfo.active ? pksInfo : null;
  } else if (ndaInfo.active && ndaInfo.position === "us") {
    activeDoc = ndaInfo;
  } else if (pksInfo.active && pksInfo.position === "us") {
    activeDoc = pksInfo;
  } else if (ndaInfo.active) {
    activeDoc = ndaInfo;
  } else if (pksInfo.active) {
    activeDoc = pksInfo;
  }

  if (!activeDoc) {
    return {
      mode: "client",
      docType: null,
      docLabel: null,
      position: null,
      positionLabel: null,
      draftVersion: "",
      taskId: null,
      taskKey: null,
      assignedPic: null,
      hasTask: false,
    };
  }

  return {
    mode: activeDoc.position === "client" ? "client" : "internal_legal",
    docType: activeDoc.docType,
    docLabel: activeDoc.docLabel,
    position: activeDoc.position,
    positionLabel: activeDoc.positionLabel,
    draftVersion: activeDoc.draftVersion,
    taskId: activeDoc.taskId,
    taskKey: activeDoc.taskKey,
    assignedPic: activeDoc.assignedPic,
    hasTask: activeDoc.hasTask,
  };
}

export function buildSalesLegalFollowUpMessage(
  deal,
  { docLabel = "Dokumen Legal", draftVersion = "", taskKey = "", picName = "", t = null } = {}
) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const firstPic = String(picName || "").trim().split(/\s+/)[0] || tr("sales_team_legal_label", "Tim Legal");
  const company = deal?.company_name || tr("sales_tpl_client_fallback", "klien");
  const verStr = draftVersion ? ` (${draftVersion})` : "";
  const taskStr = taskKey ? ` [${taskKey}]` : "";
  return `${tr("sales_tpl_legal_dm_prefix", "Halo")} ${firstPic}, ${tr("sales_tpl_legal_dm_body_1", "izin follow-up progres dokumen")} ${docLabel}${verStr} ${tr("sales_tpl_legal_dm_body_2", "untuk")} ${company}${taskStr} ${tr("sales_tpl_legal_dm_body_3", "yang posisinya saat ini masih Di Internal. Boleh dibantu update progresnya ya? Terima kasih.")}`;
}

export function buildSalesFollowUpCopy(deal, senderName = "Tim ASLI RI", t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const pic = deal?.client_pic_name || tr("sales_tpl_pic_fallback", "Bapak/Ibu");
  const company = deal?.company_name || tr("sales_tpl_company_fallback", "Perusahaan Bapak/Ibu");
  const product = deal?.product_interest || tr("sales_tpl_product_fallback", "solusi layanan kami");
  const stage = deal?.stage || "lead";
  const nextAction = deal?.next_action
    ? `\n\n${tr("sales_tpl_next_agenda_prefix", "Terkait agenda berikutnya")} (${deal.next_action}), `
    : "\n\n";

  const hasNdaAtClient =
    deal?.nda_position === "client" &&
    deal?.nda_status &&
    deal.nda_status !== "not_started" &&
    deal.nda_status !== "signed";
  const hasPksAtClient =
    deal?.pks_position === "client" &&
    deal?.pks_status &&
    deal.pks_status !== "not_started" &&
    deal.pks_status !== "signed";

  if (stage === "nda" || stage === "pks" || hasNdaAtClient || hasPksAtClient) {
    const isPks =
      stage === "pks" || (!hasNdaAtClient && hasPksAtClient && stage !== "nda");
    const docName = isPks
      ? tr("sales_tpl_doc_pks_name", "Perjanjian Kerja Sama (PKS)")
      : tr("sales_tpl_doc_nda_name", "dokumen kerahasiaan (NDA)");
    const draftVer = isPks ? deal?.pks_draft_version : deal?.nda_draft_version;
    return {
      subject: `${tr("sales_tpl_legal_subj_prefix", "Update Review")} ${docName.toUpperCase()} (${draftVer || tr("sales_tpl_latest_draft", "Draf Terbaru")}) — ${company}`,
      message: `${tr("sales_tpl_greeting_halo", "Halo")} ${pic}, ${tr("sales_tpl_greeting_nice_day", "semoga hari Anda menyenangkan.")}\n\n${tr("sales_tpl_i_am", "Saya")} ${senderName} ${tr("sales_tpl_legal_body_1", "ingin menanyakan perkembangan review")} ${docName} ${draftVer ? `${tr("sales_tpl_version_word", "versi")} ${draftVer} ` : ""}${tr("sales_tpl_legal_body_2", "untuk kerja sama")} ${product} ${tr("sales_tpl_with_word", "dengan")} ${company}. ${tr("sales_tpl_legal_body_3", "Apakah ada poin dari tim Legal")} ${company} ${tr("sales_tpl_legal_body_4", "yang perlu disesuaikan bersama tim Legal Internal? Terima kasih.")}`,
    };
  }

  if (stage === "lead" || stage === "initial_meeting" || stage === "qualification") {
    return {
      subject: `${tr("sales_tpl_early_subj_prefix", "Tindak Lanjut Diskusi Kerja Sama")} ${product} — ${company}`,
      message: `${tr("sales_tpl_greeting_halo", "Halo")} ${pic} ${tr("sales_tpl_from_word", "dari")} ${company}, ${tr("sales_tpl_greeting_healthy", "semoga sehat dan lancar selalu.")}\n\n${tr("sales_tpl_i_am", "Saya")} ${senderName} ${tr("sales_tpl_early_body_1", "ingin menindaklanjuti diskusi sebelumnya bersama tim Internal mengenai kebutuhan")} ${product} ${tr("sales_tpl_early_body_2", "untuk mendukung operasional di")} ${company}.${nextAction}${tr("sales_tpl_early_body_3", "kira-kira apakah Bapak/Ibu ada waktu luang minggu ini untuk berdiskusi singkat? Terima kasih banyak.")}`,
    };
  }

  if (stage === "poc" || stage === "proposal_negotiation") {
    return {
      subject: `${tr("sales_tpl_proposal_subj_prefix", "Tindak Lanjut Proposal & Penawaran")} ${product} — ${company}`,
      message: `${tr("sales_tpl_greeting_halo", "Halo")} ${pic}, ${tr("sales_tpl_greeting_healthy_short", "semoga sehat selalu.")}\n\n${tr("sales_tpl_i_am", "Saya")} ${senderName} ${tr("sales_tpl_proposal_body_1", "ingin menindaklanjuti penawaran dan pembahasan")} ${product} ${tr("sales_tpl_proposal_body_2", "yang sudah kami kirimkan untuk")} ${company}. ${tr("sales_tpl_proposal_body_3", "Apakah ada hal terkait skema kerja sama atau kebutuhan teknis yang ingin didiskusikan lebih lanjut? Kami siap membantu. Terima kasih.")}`,
    };
  }

  if (stage === "po_invoice") {
    const invNum = deal?.invoice_number || tr("sales_tpl_inv_fallback", "tagihan terakhir");
    const invAmt = formatIdrCurrency(deal?.invoice_amount || deal?.deal_value || 0);
    return {
      subject: `${tr("sales_tpl_inv_subj_prefix", "Konfirmasi Tagihan Invoice")} ${invNum} — ${company}`,
      message: `${tr("sales_tpl_greeting_halo", "Halo")} ${pic} ${tr("sales_tpl_inv_finance_team", "dan tim Finance")} ${company}, ${tr("sales_tpl_greeting_healthy_short", "semoga sehat selalu.")}\n\n${tr("sales_tpl_inv_body_1", "Kami ingin mengonfirmasi status pemrosesan Invoice")} ${invNum} ${tr("sales_tpl_inv_body_amount", "senilai")} ${invAmt} ${tr("sales_tpl_inv_body_service", "untuk layanan")} ${product}${deal?.invoice_due_date ? ` (${tr("sales_tpl_inv_due_prefix", "jatuh tempo")} ${formatShortDateId(deal.invoice_due_date)})` : ""}. ${tr("sales_tpl_inv_body_2", "Apabila membutuhkan dokumen pendukung tambahan atau bukti potong pajak, silakan kabari kami ya. Terima kasih atas kerja samanya.")}`,
    };
  }

  if (stage === "closed_won") {
    return {
      subject: `${tr("sales_tpl_won_subj_prefix", "Pendampingan Layanan & Evaluasi Berkala")} ${product} — ${company}`,
      message: `${tr("sales_tpl_greeting_halo", "Halo")} ${pic}, ${tr("sales_tpl_won_greeting", "semoga operasional di")} ${company} ${tr("sales_tpl_won_greeting_end", "berjalan lancar.")}\n\n${tr("sales_tpl_i_am", "Saya")} ${senderName} ${tr("sales_tpl_won_body_1", "ingin menyapa sekaligus memastikan layanan")} ${product} ${tr("sales_tpl_won_body_2", "berjalan optimal untuk tim")} ${company}. ${tr("sales_tpl_won_body_3", "Dalam waktu dekat, apakah tim Internal kami dapat menjadwalkan sesi evaluasi singkat atau berdiskusi mengenai rencana pengembangan kapasitas ke depan? Terima kasih banyak.")}`,
    };
  }

  return {
    subject: `${tr("sales_tpl_recheck_subj_prefix", "Menyapa Kembali dari")} ${senderName || "Tim ASLI RI"} — ${company}`,
    message: `${tr("sales_tpl_greeting_halo", "Halo")} ${pic} ${tr("sales_tpl_from_word", "dari")} ${company}, ${tr("sales_tpl_greeting_success", "semoga sehat dan sukses selalu.")}\n\n${tr("sales_tpl_i_am", "Saya")} ${senderName} ${tr("sales_tpl_recheck_body_1", "ingin menyapa kembali terkait rencana kebutuhan")} ${product} ${tr("sales_tpl_recheck_body_2", "yang sempat dibahas bersama tim Internal beberapa waktu lalu. Jika saat ini")} ${company} ${tr("sales_tpl_recheck_body_3", "sudah membuka kembali rencana tersebut, kami dengan senang hati siap berdiskusi. Terima kasih.")}`,
  };
}

export function buildSalesWhatsAppUrl(deal, senderName, t = null) {
  const rawPhone = String(deal?.client_pic_phone || "").replace(/[^\d+]/g, "");
  let cleanPhone = rawPhone.replace(/^\+/, "");
  if (cleanPhone.startsWith("0")) {
    cleanPhone = `62${cleanPhone.slice(1)}`;
  }
  const { message } = buildSalesFollowUpCopy(deal, senderName, t);
  const encoded = encodeURIComponent(message);
  if (!cleanPhone) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${cleanPhone}?text=${encoded}`;
}

export function buildGmailThreadUrl(linkedThread, opts = {}) {
  const threadId = String(linkedThread?.thread_id || linkedThread?.threadId || "").trim();
  if (!threadId) return "";
  const accountEmail = String(linkedThread?.account_email || linkedThread?.accountEmail || "").trim();
  const meEmail = String(
    typeof opts === "string" ? opts : opts?.currentUserEmail || ""
  ).trim();
  const meUserId = String(typeof opts === "object" ? opts?.currentUserId || "" : "").trim();
  const linkedBy = String(linkedThread?.linked_by || "").trim();
  const sameLinker = Boolean(meUserId && linkedBy && meUserId === linkedBy);
  const sameAccount =
    !accountEmail ||
    !meEmail ||
    accountEmail.toLowerCase() === meEmail.toLowerCase();

  // If a different teammate (e.g. Legal) clicks a thread linked from Sales's Gmail account,
  // Gmail's internal hex threadId is mailbox-scoped; rfc822msgid reliably locates the exact
  // same thread in the current user's Gmail mailbox.
  if (!sameLinker && !sameAccount) {
    const rawMsgId = String(linkedThread?.last_message_id || linkedThread?.lastMessageId || "")
      .trim()
      .replace(/^<|>$/g, "");
    const authParam = meEmail ? `?authuser=${encodeURIComponent(meEmail)}` : "";
    if (rawMsgId) {
      return `https://mail.google.com/mail/${authParam}#search/rfc822msgid%3A${encodeURIComponent(rawMsgId)}`;
    }
    const subj = String(linkedThread?.subject || "").replace(/^re:\s*/i, "").trim();
    if (subj) {
      return `https://mail.google.com/mail/${authParam}#search/${encodeURIComponent(subj)}`;
    }
  }

  const targetAuthEmail = accountEmail || meEmail;
  const authParam = targetAuthEmail ? `?authuser=${encodeURIComponent(targetAuthEmail)}` : "";
  return `https://mail.google.com/mail/${authParam}#all/${encodeURIComponent(threadId)}`;
}

export function resolveSalesTeamCcEmails({
  deal = null,
  salesOwnerUser = null,
  salesTeam = [],
  currentUserEmail = "",
  clientEmail = "",
} = {}) {
  const meLower = String(currentUserEmail || "").trim().toLowerCase();
  const clientLower = String(clientEmail || deal?.client_pic_email || "")
    .trim()
    .toLowerCase();
  const seen = new Set();
  const result = [];

  const pushEmail = (raw) => {
    const clean = String(raw || "").trim();
    if (!clean || !clean.includes("@")) return;
    const lower = clean.toLowerCase();
    if (lower === meLower || lower === clientLower || seen.has(lower)) return;
    seen.add(lower);
    result.push(clean);
  };

  pushEmail(salesOwnerUser?.email);
  pushEmail(deal?.sales_owner_email);

  const ownerId = String(deal?.sales_owner_id || "").trim();
  if (ownerId && Array.isArray(salesTeam)) {
    const matchedOwner = salesTeam.find((u) => String(u?.user_id || "") === ownerId);
    if (matchedOwner) pushEmail(matchedOwner.email);
  }

  if (Array.isArray(salesTeam)) {
    for (const u of salesTeam) {
      pushEmail(u?.email);
    }
  }

  return result.join(", ");
}

export function buildGmailComposeUrl({ to = "", cc = "", subject = "", body = "", authUser = "" } = {}) {
  const params = new URLSearchParams();
  params.set("view", "cm");
  params.set("fs", "1");
  if (to) params.set("to", String(to).trim());
  if (cc) params.set("cc", String(cc).trim());
  if (subject) params.set("su", String(subject));
  if (body) params.set("body", String(body));
  if (authUser) params.set("authuser", String(authUser).trim());
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function buildSalesMailtoUrl(deal, senderName, t = null, opts = {}) {
  const linkedThread = opts?.linkedThread?.thread_id
    ? opts.linkedThread
    : deal?.email_thread;
  if (linkedThread?.thread_id && !opts?.composeOnly) {
    return buildGmailThreadUrl(linkedThread, opts);
  }
  const email = String(deal?.client_pic_email || "").trim();
  const { subject, message } = buildSalesFollowUpCopy(deal, senderName, t);
  return buildGmailComposeUrl({
    to: email,
    cc: opts?.cc || opts?.ccEmail || "",
    subject,
    body: message,
    authUser: opts?.currentUserEmail || "",
  });
}

export function buildSalesDocumentCopy(
  deal,
  { docLabel = "Dokumen", draftVersion = "", docUrl = "", senderName = "Tim ASLI RI", t = null } = {}
) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const pic = deal?.client_pic_name || tr("sales_tpl_pic_fallback", "Bapak/Ibu");
  const company = deal?.company_name || tr("sales_tpl_company_fallback", "Perusahaan Bapak/Ibu");
  const product = deal?.product_interest || tr("sales_tpl_product_fallback", "solusi layanan kami");
  const isInvoice = String(docLabel).toLowerCase() === "invoice";
  const invNum = deal?.invoice_number ? ` ${deal.invoice_number}` : "";
  const verStr = !isInvoice && draftVersion ? ` (${draftVersion})` : "";
  const docTitle = isInvoice ? `Invoice${invNum}` : `${tr("sales_tpl_doc_word", "dokumen")} ${docLabel}${verStr}`;
  const subject = isInvoice
    ? `${tr("sales_tpl_doc_subj_prefix", "Pengiriman")} Invoice${invNum} — ${company}`
    : `${tr("sales_tpl_doc_subj_prefix", "Pengiriman")} ${docLabel}${verStr} — ${company}`;
  const linkLine = docUrl
    ? `\n\n${tr("sales_tpl_doc_link_intro", "Berikut tautan")} ${isInvoice ? `Invoice${invNum}` : docLabel} ${tr("sales_tpl_doc_link_accessible", "yang dapat diakses:")}\n${docUrl}`
    : "";
  const closingLine = isInvoice
    ? `\n\n${tr("sales_tpl_doc_close_inv", "Mohon konfirmasinya apabila dokumen sudah diterima oleh tim terkait. Terima kasih atas kerja samanya.")}`
    : `\n\n${tr("sales_tpl_doc_close_legal", "Mohon kesediaannya untuk meninjau dokumen tersebut. Apabila ada masukan atau revisi dari tim Bapak/Ibu, silakan informasikan kepada kami. Terima kasih.")}`;

  return {
    subject,
    message: `${tr("sales_tpl_greeting_halo", "Halo")} ${pic} ${tr("sales_tpl_from_word", "dari")} ${company}, ${tr("sales_tpl_greeting_healthy", "semoga sehat dan lancar selalu.")}\n\n${tr("sales_tpl_i_am", "Saya")} ${senderName} ${tr("sales_tpl_doc_send_body", "ingin mengirimkan")} ${docTitle} ${tr("sales_tpl_doc_send_coop", "terkait kerja sama")} ${product}.${linkLine}${closingLine}`,
  };
}

export function buildSalesDocumentWhatsAppUrl(deal, opts = {}) {
  const rawPhone = String(deal?.client_pic_phone || "").replace(/[^\d+]/g, "");
  let cleanPhone = rawPhone.replace(/^\+/, "");
  if (cleanPhone.startsWith("0")) {
    cleanPhone = `62${cleanPhone.slice(1)}`;
  }
  const { message } = buildSalesDocumentCopy(deal, opts);
  const encoded = encodeURIComponent(message);
  if (!cleanPhone) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${cleanPhone}?text=${encoded}`;
}

export function buildSalesDocumentGmailUrl(deal, opts = {}) {
  const linkedThread = opts?.linkedThread?.thread_id
    ? opts.linkedThread
    : deal?.email_thread;
  if (linkedThread?.thread_id && !opts?.composeOnly) {
    return buildGmailThreadUrl(linkedThread, opts);
  }
  const email = String(deal?.client_pic_email || "").trim();
  const { subject, message } = buildSalesDocumentCopy(deal, opts);
  return buildGmailComposeUrl({
    to: email,
    cc: opts?.cc || opts?.ccEmail || "",
    subject,
    body: message,
    authUser: opts?.currentUserEmail || "",
  });
}

export function buildSalesDocumentMailtoUrl(deal, opts = {}) {
  return buildSalesDocumentGmailUrl(deal, opts);
}

export function buildSalesExportRows(deals = [], t = null) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const legalStatusOpts = getLocalizedLegalStatusOptions(t);
  const legalPosOpts = getLocalizedLegalPositionOptions(t);
  const invStatusOpts = getLocalizedInvoiceStatusOptions(t);
  const findLabel = (arr, key, map) => arr.find((x) => x.key === key)?.label || map[key]?.label || key || "";
  return deals.map((d, idx) => ({
    [tr("sales_exp_no", "No")]: idx + 1,
    [tr("sales_exp_company", "Perusahaan")]: d.company_name || "",
    [tr("sales_exp_client_pic", "PIC Klien")]: d.client_pic_name || "",
    [tr("sales_exp_client_wa", "WhatsApp PIC")]: d.client_pic_phone || "",
    [tr("sales_exp_client_email", "Email PIC")]: d.client_pic_email || "",
    [tr("sales_exp_sales_pic", "PIC Sales")]: d.sales_owner_name || "",
    [tr("sales_exp_product", "Produk Diminati")]: d.product_interest || "",
    [tr("sales_exp_deal_value", "Nilai Deal (IDR)")]: Number(d.deal_value || 0),
    [tr("sales_exp_stage", "Proses Pipeline")]: getLocalizedStageLabel(d.stage, t, d.stage_label || d.stage || ""),
    [tr("sales_exp_days_in_stage", "Hari di Proses Ini")]: Number(d.days_in_stage || 0),
    [tr("sales_exp_next_action", "Rencana Follow-Up (Next Action)")]: d.next_action || "",
    [tr("sales_exp_next_action_date", "Tanggal Follow-Up")]: d.next_action_date || "",
    [tr("sales_exp_bottleneck", "Hambatan (Bottleneck)")]: d.bottleneck_type && d.bottleneck_type !== "none"
      ? getLocalizedBottleneckLabel(d.bottleneck_type, [], t)
      : BOTTLENECK_MAP[d.bottleneck_type]?.label || d.bottleneck_type || "",
    [tr("sales_exp_bottleneck_note", "Catatan Hambatan")]: d.bottleneck_note || "",
    [tr("sales_exp_nda_status", "Status NDA")]: findLabel(legalStatusOpts, d.nda_status, LEGAL_STATUS_MAP),
    [tr("sales_exp_nda_ver_pos", "Versi & Posisi NDA")]: `${d.nda_draft_version || "-"} (${findLabel(legalPosOpts, d.nda_position, LEGAL_POSITION_MAP) || "-"})`,
    [tr("sales_exp_pks_status", "Status PKS")]: findLabel(legalStatusOpts, d.pks_status, LEGAL_STATUS_MAP),
    [tr("sales_exp_pks_ver_pos", "Versi & Posisi PKS")]: `${d.pks_draft_version || "-"} (${findLabel(legalPosOpts, d.pks_position, LEGAL_POSITION_MAP) || "-"})`,
    [tr("sales_exp_inv_number", "Nomor Invoice")]: d.invoice_number || "",
    [tr("sales_exp_inv_status", "Status Invoice")]: findLabel(invStatusOpts, d.invoice_status, INVOICE_STATUS_MAP),
    [tr("sales_exp_inv_due", "Jatuh Tempo Invoice")]: d.invoice_due_date || "",
    [tr("sales_exp_board_tasks", "Status Tugas (Semua Board)")]: Array.isArray(d.linked_task_list) && d.linked_task_list.length > 0
      ? d.linked_task_list
          .map((lt) => `${lt.board_name || lt.kind || "Board"}: ${lt.key} (${lt.status_label || lt.status || "-"})`)
          .join(" · ")
      : d.board_task_statuses_summary || "",
    [tr("sales_exp_last_note", "Catatan Terakhir")]: d.last_note || "",
  }));
}

export function exportSalesDealsToCsv(deals = [], filename = "sales-pipeline-deals.csv", t = null) {
  const rows = buildSalesExportRows(deals, t);
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(","),
    ...rows.map((r) =>
      headers
        .map((h) => {
          const val = String(r[h] ?? "").replace(/"/g, '""');
          return `"${val}"`;
        })
        .join(",")
    ),
  ];
  const blob = new Blob(["\uFEFF" + csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportSalesDealsToExcel(deals = [], filename = "sales-pipeline-deals.xlsx", t = null) {
  if (!Array.isArray(deals) || !deals.length) return;
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  const legalStatusOpts = getLocalizedLegalStatusOptions(t);
  const legalPosOpts = getLocalizedLegalPositionOptions(t);
  const invStatusOpts = getLocalizedInvoiceStatusOptions(t);
  const findLabel = (arr, key, map) => arr.find((x) => x.key === key)?.label || map[key]?.label || key || "";

  const totalDealValue = deals.reduce((acc, d) => acc + Number(d.deal_value || 0), 0);
  const wonDeals = deals.filter((d) => ["closed_won", "existing_client", "won"].includes(String(d.stage || "").toLowerCase()));
  const wonValue = wonDeals.reduce((acc, d) => acc + Number(d.deal_value || 0), 0);
  const activeCount = deals.filter((d) => !["lost", "closed_lost", "closed_won", "existing_client"].includes(String(d.stage || "").toLowerCase())).length;

  const invPills = {
    Lunas: { bg: "FFD1FAE5", fg: "FF065F46" },
    Paid: { bg: "FFD1FAE5", fg: "FF065F46" },
    "Jatuh Tempo": { bg: "FFFFE4E6", fg: "FF9F1239" },
    Overdue: { bg: "FFFFE4E6", fg: "FF9F1239" },
    Terkirim: { bg: "FFFEF3C7", fg: "FF92400E" },
    Sebagian: { bg: "FFFEF3C7", fg: "FF92400E" },
    Draft: { bg: "FFF1F5F9", fg: "FF334155" },
  };

  const rows = deals.map((d) => ({
    company_name: d.company_name || "",
    client_pic_name: d.client_pic_name || "",
    client_pic_phone: d.client_pic_phone || "",
    client_pic_email: d.client_pic_email || "",
    sales_owner_name: d.sales_owner_name || "",
    product_interest: d.product_interest || "",
    deal_value: Number(d.deal_value || 0),
    stage_label: getLocalizedStageLabel(d.stage, t, d.stage_label || d.stage || ""),
    days_in_stage: Number(d.days_in_stage || 0),
    next_action: d.next_action || "",
    next_action_date: d.next_action_date || "",
    bottleneck:
      d.bottleneck_type && d.bottleneck_type !== "none"
        ? getLocalizedBottleneckLabel(d.bottleneck_type, [], t)
        : BOTTLENECK_MAP[d.bottleneck_type]?.label || d.bottleneck_type || "",
    bottleneck_note: d.bottleneck_note || "",
    nda_status: findLabel(legalStatusOpts, d.nda_status, LEGAL_STATUS_MAP),
    nda_ver_pos: `${d.nda_draft_version || "-"} (${findLabel(legalPosOpts, d.nda_position, LEGAL_POSITION_MAP) || "-"})`,
    pks_status: findLabel(legalStatusOpts, d.pks_status, LEGAL_STATUS_MAP),
    pks_ver_pos: `${d.pks_draft_version || "-"} (${findLabel(legalPosOpts, d.pks_position, LEGAL_POSITION_MAP) || "-"})`,
    invoice_number: d.invoice_number || "",
    invoice_status: findLabel(invStatusOpts, d.invoice_status, INVOICE_STATUS_MAP),
    invoice_due_date: d.invoice_due_date || "",
    board_tasks:
      Array.isArray(d.linked_task_list) && d.linked_task_list.length > 0
        ? d.linked_task_list
            .map((lt) => `${lt.board_name || lt.kind || "Board"}: ${lt.key} (${lt.status_label || lt.status || "-"})`)
            .join(" · ")
        : d.board_task_statuses_summary || "",
    last_note: d.last_note || "",
  }));

  await exportStyledExcelWorkbook({
    fileName: filename.endsWith(".xlsx") ? filename : filename.replace(/\.csv$/i, "") + ".xlsx",
    sheets: [
      {
        name: "Sales Pipeline",
        title: "Laporan Deals — Sales Pipeline",
        metaParts: ["Sumber: Sales Pipeline (ASLISPACE)"],
        showIndex: true,
        totalLabel: `Total (${deals.length} deal)`,
        kpis: [
          {
            label: "Total Deal",
            value: deals.length,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiSlateBg,
            accent: EXCEL_COLORS.navy,
            fg: EXCEL_COLORS.navy,
          },
          {
            label: "Deal Aktif",
            value: activeCount,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiIndigoBg,
            accent: EXCEL_COLORS.indigo,
            fg: EXCEL_COLORS.indigo,
          },
          {
            label: "Total Nilai Pipeline",
            value: totalDealValue,
            fmt: '"Rp "#,##0',
            bg: EXCEL_COLORS.kpiRoseBg,
            accent: EXCEL_COLORS.brandRose,
            fg: EXCEL_COLORS.brandRose,
          },
          {
            label: "Nilai Closed Won",
            value: wonValue,
            fmt: '"Rp "#,##0',
            bg: EXCEL_COLORS.kpiEmeraldBg,
            accent: EXCEL_COLORS.emerald,
            fg: EXCEL_COLORS.emerald,
          },
        ],
        columns: [
          { header: tr("sales_exp_company", "Perusahaan"), key: "company_name", width: 26, bold: true, wrap: true },
          { header: tr("sales_exp_client_pic", "PIC Klien"), key: "client_pic_name", width: 18 },
          { header: tr("sales_exp_client_wa", "WhatsApp PIC"), key: "client_pic_phone", width: 16 },
          { header: tr("sales_exp_client_email", "Email PIC"), key: "client_pic_email", width: 24 },
          { header: tr("sales_exp_sales_pic", "PIC Sales"), key: "sales_owner_name", width: 18 },
          { header: tr("sales_exp_product", "Produk Diminati"), key: "product_interest", width: 20, wrap: true },
          { header: tr("sales_exp_deal_value", "Nilai Deal"), key: "deal_value", width: 20, type: "currency", sum: true },
          { header: tr("sales_exp_stage", "Proses Pipeline"), key: "stage_label", width: 18 },
          { header: tr("sales_exp_days_in_stage", "Hari di Stage"), key: "days_in_stage", width: 12, type: "number", align: "center", avg: true },
          { header: tr("sales_exp_next_action", "Rencana Follow-Up"), key: "next_action", width: 26, wrap: true },
          { header: tr("sales_exp_next_action_date", "Tgl Follow-Up"), key: "next_action_date", width: 14, type: "date" },
          { header: tr("sales_exp_bottleneck", "Hambatan"), key: "bottleneck", width: 18 },
          { header: tr("sales_exp_bottleneck_note", "Catatan Hambatan"), key: "bottleneck_note", width: 24, wrap: true },
          { header: tr("sales_exp_nda_status", "Status NDA"), key: "nda_status", width: 16 },
          { header: tr("sales_exp_nda_ver_pos", "Versi & Posisi NDA"), key: "nda_ver_pos", width: 20 },
          { header: tr("sales_exp_pks_status", "Status PKS"), key: "pks_status", width: 16 },
          { header: tr("sales_exp_pks_ver_pos", "Versi & Posisi PKS"), key: "pks_ver_pos", width: 20 },
          { header: tr("sales_exp_inv_number", "No. Invoice"), key: "invoice_number", width: 16 },
          { header: tr("sales_exp_inv_status", "Status Invoice"), key: "invoice_status", width: 15, align: "center", pillMap: invPills },
          { header: tr("sales_exp_inv_due", "Jatuh Tempo"), key: "invoice_due_date", width: 14, type: "date" },
          { header: tr("sales_exp_board_tasks", "Status Tugas Board"), key: "board_tasks", width: 28, wrap: true },
          { header: tr("sales_exp_last_note", "Catatan Terakhir"), key: "last_note", width: 30, wrap: true },
        ],
        rows,
      },
    ],
  });
}

function normalizeImportHeaderKey(raw) {
  return String(raw || "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeImportDate(rawVal) {
  if (rawVal === null || rawVal === undefined || rawVal === "") return "";
  if (rawVal instanceof Date && !Number.isNaN(rawVal.getTime())) {
    const y = rawVal.getFullYear();
    const m = String(rawVal.getMonth() + 1).padStart(2, "0");
    const d = String(rawVal.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof rawVal === "number" && Number.isFinite(rawVal) && rawVal > 20000 && rawVal < 80000) {
    const dt = new Date(Math.round((rawVal - 25569) * 86400 * 1000));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }
  const s = String(rawVal).trim();
  if (!s || s === "-" || s === "—") return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const mon = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  const monthNames = {
    jan: "01",
    feb: "02",
    mar: "03",
    apr: "04",
    mei: "05",
    may: "05",
    jun: "06",
    jul: "07",
    agu: "08",
    aug: "08",
    sep: "09",
    okt: "10",
    oct: "10",
    nov: "11",
    des: "12",
    dec: "12",
  };
  const named = s.match(/^(\d{1,2})\s+([a-zA-Z]{3,})\s+(\d{4})$/);
  if (named) {
    const m = monthNames[named[2].slice(0, 3).toLowerCase()];
    if (m) {
      return `${named[3]}-${m}-${String(Number(named[1])).padStart(2, "0")}`;
    }
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return "";
}

function parseImportCurrencyValue(rawVal) {
  if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
    return Math.max(0, Math.round(rawVal));
  }
  const str = String(rawVal ?? "").trim();
  if (!str) return 0;
  // Remove currency symbol & spaces, strip trailing ",00" or ".00" decimals if present
  const cleaned = str
    .replace(/idr|rp/gi, "")
    .replace(/\s+/g, "")
    .replace(/[.,]00$/, "");
  const digits = cleaned.replace(/\D+/g, "");
  return digits ? Math.max(0, Number(digits) || 0) : 0;
}

function resolveImportStageKey(rawStage, t = null) {
  const s = String(rawStage || "").trim();
  if (!s) return "lead";
  const lower = s.toLowerCase();
  const exact = SALES_STAGES.find((st) => st.key === lower);
  if (exact) return exact.key;

  const stripped = lower.replace(/^\d+\.\s*/, "").trim();
  const orderMatch = lower.match(/^(\d{1,2})\.?$/);
  if (orderMatch) {
    const byOrder = SALES_STAGES.find((st) => st.order === Number(orderMatch[1]));
    if (byOrder) return byOrder.key;
  }

  for (const st of SALES_STAGES) {
    const candidates = [
      st.key,
      st.label,
      st.shortLabel,
      getLocalizedStageLabel(st.key, t, st.label),
    ]
      .filter(Boolean)
      .map((c) => String(c).toLowerCase().trim());
    if (candidates.includes(lower) || candidates.includes(stripped)) {
      return st.key;
    }
  }

  const aliasMap = {
    "incoming lead": "lead",
    "lead masuk": "lead",
    lead: "lead",
    "initial meeting": "initial_meeting",
    "meeting awal": "initial_meeting",
    meeting: "initial_meeting",
    qualification: "qualification",
    kualifikasi: "qualification",
    "nda (legal)": "nda",
    nda: "nda",
    "poc / uji coba": "poc",
    "poc / trial": "poc",
    poc: "poc",
    "proposal & nego": "proposal_negotiation",
    "proposal & negotiation": "proposal_negotiation",
    proposal: "proposal_negotiation",
    "pks review": "pks",
    "contract review": "pks",
    pks: "pks",
    "po & invoice": "po_invoice",
    "po / invoice": "po_invoice",
    "existing client": "closed_won",
    "closed won": "closed_won",
    won: "closed_won",
    "loss client": "closed_lost",
    "lost client": "closed_lost",
    "closed lost": "closed_lost",
    lost: "closed_lost",
  };
  if (aliasMap[stripped]) return aliasMap[stripped];
  if (stripped.includes("existing") || stripped.includes("won")) return "closed_won";
  if (stripped.includes("loss") || stripped.includes("lost")) return "closed_lost";
  if (stripped.includes("invoice") || stripped.includes("po ")) return "po_invoice";
  if (stripped.includes("pks")) return "pks";
  if (stripped.includes("proposal")) return "proposal_negotiation";
  if (stripped.includes("poc")) return "poc";
  if (stripped.includes("nda")) return "nda";
  if (stripped.includes("kualifikasi") || stripped.includes("qualif")) return "qualification";
  if (stripped.includes("meeting")) return "initial_meeting";
  return "lead";
}

function resolveImportBottleneck(rawVal, customBottlenecks = [], t = null) {
  const s = String(rawVal || "").trim();
  if (!s || s === "-" || s === "—") {
    return { bottleneck_type: "none", custom_bottleneck_label: "" };
  }
  const lower = s.toLowerCase();
  if (lower === "none" || lower.includes("lancar") || lower.includes("smooth") || lower.includes("tanpa hambatan")) {
    return { bottleneck_type: "none", custom_bottleneck_label: "" };
  }
  if (lower === "no_reply" || lower === "no_response") {
    return { bottleneck_type: "no_response", custom_bottleneck_label: "" };
  }
  const options = getLocalizedBottleneckOptions(customBottlenecks, t);
  for (const opt of options) {
    if (
      opt.key.toLowerCase() === lower ||
      String(opt.label || "").toLowerCase().trim() === lower
    ) {
      return { bottleneck_type: opt.key, custom_bottleneck_label: "" };
    }
  }
  const baseMatch = BOTTLENECK_OPTIONS.find(
    (b) => b.key.toLowerCase() === lower || b.label.toLowerCase() === lower
  );
  if (baseMatch) {
    return { bottleneck_type: baseMatch.key, custom_bottleneck_label: "" };
  }
  return { bottleneck_type: "none", custom_bottleneck_label: s };
}

function resolveImportLegalStatus(rawVal, t = null) {
  const s = String(rawVal || "").trim();
  if (!s || s === "-" || s === "—") return "not_started";
  const lower = s.toLowerCase();
  const localized = getLocalizedLegalStatusOptions(t);
  for (const opt of [...LEGAL_STATUS_OPTIONS, ...localized]) {
    if (opt.key.toLowerCase() === lower || opt.label.toLowerCase() === lower) {
      return opt.key;
    }
  }
  if (lower.includes("tanda tangan") || lower.includes("signed") || lower === "ttd") return "signed";
  if (lower.includes("nego") || lower.includes("revisi")) return "negotiation";
  if (lower.includes("terkirim") || lower.includes("sent")) return "sent_to_client";
  if (lower.includes("menunggu") || lower.includes("waiting")) return "waiting_client";
  if (lower.includes("review")) return "review";
  if (lower.includes("draf") || lower.includes("draft")) return "drafting";
  return "not_started";
}

function resolveImportInvoiceStatus(rawVal, t = null) {
  const s = String(rawVal || "").trim();
  if (!s || s === "-" || s === "—") return "not_sent";
  const lower = s.toLowerCase();
  const localized = getLocalizedInvoiceStatusOptions(t);
  for (const opt of [...INVOICE_STATUS_OPTIONS, ...localized]) {
    if (opt.key.toLowerCase() === lower || opt.label.toLowerCase() === lower) {
      return opt.key;
    }
  }
  if (lower.includes("dibayar") || lower.includes("paid") || lower.includes("lunas")) return "paid";
  if (lower.includes("jatuh tempo") || lower.includes("overdue") || lower.includes("telat")) return "overdue";
  if (lower.includes("terkirim") || lower.includes("sent")) return "sent";
  return "not_sent";
}

function parseImportVersionAndPosition(rawCombined, rawVersion, rawPosition) {
  let version = String(rawVersion || "").trim();
  let position = String(rawPosition || "").trim().toLowerCase();
  const combined = String(rawCombined || "").trim();
  if (combined && combined !== "-") {
    const match = combined.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (match) {
      if (!version) {
        const v = match[1].trim();
        version = v === "-" ? "" : v;
      }
      if (!position) {
        position = match[2].trim().toLowerCase();
      }
    } else if (!version && !combined.startsWith("(")) {
      version = combined;
    }
  }
  const normalizedPos =
    position.includes("klien") || position.includes("client") ? "client" : "us";
  return {
    version: version || "v1.0",
    position: normalizedPos,
  };
}

export async function parseSalesImportFile(file, { customBottlenecks = [], t = null } = {}) {
  if (!file) throw new Error("File tidak ditemukan.");
  const XLSX = await import("xlsx");
  const fileName = String(file.name || "import.xlsx");
  const isCsv = /\.csv$/i.test(fileName);

  let wb;
  if (isCsv) {
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
    const semiCount = (firstLine.match(/;/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    wb = XLSX.read(text, {
      type: "string",
      FS: semiCount > commaCount ? ";" : ",",
    });
  } else {
    const buf = await file.arrayBuffer();
    wb = XLSX.read(buf, { type: "array", cellDates: true });
  }

  const firstSheetName = wb.SheetNames?.[0];
  if (!firstSheetName) {
    throw new Error("Sheet data pada file tidak ditemukan.");
  }
  const sheet = wb.Sheets[firstSheetName];
  const rawObjects = XLSX.utils.sheet_to_json(sheet, { defval: "" });

  const pickCell = (normMap, keys) => {
    for (const k of keys) {
      if (normMap[k] !== undefined && String(normMap[k]).trim() !== "") {
        return normMap[k];
      }
    }
    return "";
  };

  const rows = [];
  let skippedRows = 0;

  for (const rawRow of rawObjects) {
    if (!rawRow || typeof rawRow !== "object") continue;
    const normMap = {};
    for (const [k, v] of Object.entries(rawRow)) {
      normMap[normalizeImportHeaderKey(k)] = v;
    }

    const companyName = String(
      pickCell(normMap, [
        "perusahaan",
        "company",
        "company_name",
        "nama_perusahaan",
        "client",
        "klien",
      ])
    ).trim();

    if (!companyName) {
      skippedRows += 1;
      continue;
    }

    const stageRaw = pickCell(normMap, [
      "proses_pipeline",
      "pipeline_stage",
      "stage",
      "proses",
      "tahap",
    ]);
    const stage = resolveImportStageKey(stageRaw, t);

    const daysRaw = Number(
      pickCell(normMap, ["hari_di_proses_ini", "days_in_stage", "durasi_hari"])
    );
    const stageEnteredAt =
      Number.isFinite(daysRaw) && daysRaw > 0
        ? addDaysIsoDate(-Math.min(3650, Math.round(daysRaw)))
        : "";

    const bnRaw = pickCell(normMap, [
      "hambatan_bottleneck",
      "bottleneck",
      "bottleneck_type",
      "hambatan",
    ]);
    const resolvedBn = resolveImportBottleneck(bnRaw, customBottlenecks, t);

    const ndaVerPos = parseImportVersionAndPosition(
      pickCell(normMap, ["versi_posisi_nda", "nda_version_position"]),
      pickCell(normMap, ["versi_nda", "nda_draft_version"]),
      pickCell(normMap, ["posisi_nda", "nda_position"])
    );
    const pksVerPos = parseImportVersionAndPosition(
      pickCell(normMap, ["versi_posisi_pks", "pks_version_position"]),
      pickCell(normMap, ["versi_pks", "pks_draft_version"]),
      pickCell(normMap, ["posisi_pks", "pks_position"])
    );

    const ndaStatus = resolveImportLegalStatus(
      pickCell(normMap, ["status_nda", "nda_status"]),
      t
    );
    const pksStatus = resolveImportLegalStatus(
      pickCell(normMap, ["status_pks", "pks_status"]),
      t
    );
    const invoiceStatus = resolveImportInvoiceStatus(
      pickCell(normMap, ["status_invoice", "invoice_status"]),
      t
    );

    const dealValue = parseImportCurrencyValue(
      pickCell(normMap, ["nilai_deal_idr", "nilai_deal", "deal_value", "value"])
    );
    const nextAction = String(
      pickCell(normMap, [
        "rencana_follow_up_next_action",
        "rencana_follow_up",
        "next_action",
        "follow_up",
      ])
    ).trim();
    const nextActionDate = normalizeImportDate(
      pickCell(normMap, [
        "tanggal_follow_up",
        "next_action_date",
        "follow_up_date",
        "tanggal_next_action",
      ])
    );
    const invoiceDueDate = normalizeImportDate(
      pickCell(normMap, ["jatuh_tempo_invoice", "invoice_due_date", "due_date"])
    );

    const clientPicPhoneRaw = pickCell(normMap, [
      "whatsapp_pic",
      "client_pic_phone",
      "whatsapp",
      "phone",
      "no_hp",
    ]);

    rows.push({
      company_name: companyName,
      client_pic_name: String(
        pickCell(normMap, ["pic_klien", "client_pic_name", "client_pic", "pic_client"])
      ).trim(),
      client_pic_phone:
        typeof clientPicPhoneRaw === "number"
          ? String(Math.round(clientPicPhoneRaw))
          : String(clientPicPhoneRaw || "").trim(),
      client_pic_email: String(
        pickCell(normMap, ["email_pic", "client_pic_email", "email"])
      ).trim(),
      sales_owner_name: String(
        pickCell(normMap, ["pic_sales", "sales_owner_name", "sales_owner", "owner"])
      ).trim(),
      product_interest: String(
        pickCell(normMap, ["produk_diminati", "product_interest", "produk", "product"])
      ).trim(),
      deal_value: dealValue,
      stage,
      stage_entered_at: stageEnteredAt || undefined,
      next_action: nextAction,
      next_action_date: nextActionDate || undefined,
      bottleneck_type: resolvedBn.bottleneck_type,
      custom_bottleneck_label: resolvedBn.custom_bottleneck_label || undefined,
      bottleneck_note: String(
        pickCell(normMap, ["catatan_hambatan", "bottleneck_note"])
      ).trim(),
      nda_status: ndaStatus,
      nda_draft_version: ndaVerPos.version,
      nda_position: ndaVerPos.position,
      pks_status: pksStatus,
      pks_draft_version: pksVerPos.version,
      pks_position: pksVerPos.position,
      invoice_number: String(
        pickCell(normMap, ["nomor_invoice", "invoice_number", "no_invoice"])
      ).trim(),
      invoice_status: invoiceStatus,
      invoice_due_date: invoiceDueDate || undefined,
      last_note: String(
        pickCell(normMap, ["catatan_terakhir", "last_note", "notes", "catatan"])
      ).trim(),
      lost_reason: String(
        pickCell(normMap, ["alasan_batal", "lost_reason"])
      ).trim(),
    });
  }

  return {
    fileName,
    totalRows: rawObjects.length,
    validRows: rows.length,
    skippedRows,
    rows,
  };
}

export function buildInitialSalesOverviewFallback(users = []) {
  const today = addDaysIsoDate(0);
  const nowIso = new Date().toISOString();
  const humanUsers = (Array.isArray(users) ? users : []).filter(
    (u) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
  );
  const owner1User =
    humanUsers.find((u) => u.user_id === "user_admin1") ||
    humanUsers[0] || {
      user_id: "user_admin1",
      name: "Admin ASLI",
      avatar: "",
    };
  const owner2User =
    humanUsers.find((u) => u.user_id === "user_saeful" || /saeful/i.test(u.name || "")) ||
    humanUsers[1] ||
    owner1User;

  const rawDeals = [
    {
      id: "sdeal_seed_1",
      company_name: "PT Bank Nusantara Digital Tbk",
      client_pic_name: "Bpk. Hendra Wijaya (VP IT Security)",
      client_pic_phone: "6281288990011",
      client_pic_email: "hendra.wijaya@banknusantara.co.id",
      sales_owner_id: owner1User.user_id,
      sales_owner_name: owner1User.name || "Admin ASLI",
      sales_owner_avatar: owner1User.avatar || owner1User.picture || "",
      product_interest: "Enterprise e-KYC & Biometric Verification API",
      deal_value: 480000000,
      stage: "nda",
      stage_label: "NDA (Legal)",
      is_nurture: false,
      in_nurture: false,
      stage_entered_at: addDaysIsoDate(-11, today),
      last_contact_at: addDaysIsoDate(-3, today),
      days_in_stage: 11,
      stage_max_days: 10,
      is_stage_aging_breached: true,
      is_aging_breached: true,
      next_action: "Follow up paraf draf NDA v2.0 ke Legal klien & jadwalkan kickoff sandbox POC",
      next_action_date: today,
      has_next_action: true,
      next_action_diff_days: 0,
      next_action_days_from_today: 0,
      is_next_action_overdue: false,
      is_next_action_today: true,
      is_missing_next_action: false,
      bottleneck_type: "waiting_legal",
      bottleneck_note: "NDA sudah 11 hari di Legal klien, menunggu persetujuan klausul retensi data ISO 27001",
      last_note: "Draf NDA v2.0 sudah disesuaikan oleh Legal Internal, sekarang posisi bola di Legal Bank Nusantara.",
      is_waiting_legal: true,
      nda_days_waiting: 11,
      pks_days_waiting: 0,
      is_invoice_overdue: false,
      invoice_days_overdue: 0,
      invoice_days_from_today: null,
      is_stuck: true,
      is_stalled: true,
      health_tone: "danger",
      health_label: "Tertahan 11 Hari di Proses Ini",
      nda_status: "review",
      nda_draft_version: "v2.0",
      nda_position: "client",
      nda_updated_at: addDaysIsoDate(-2, today),
      nda_note: "Revisi pasal 4 kerahasiaan data nasabah sedang direview VP Legal klien (H+11).",
      pks_status: "not_started",
      pks_draft_version: "v1.0",
      pks_position: "us",
      pks_updated_at: "",
      pks_note: "",
      invoice_number: "",
      invoice_amount: 480000000,
      invoice_status: "not_sent",
      invoice_sent_date: "",
      invoice_due_date: "",
      invoice_paid_date: "",
      invoice_note: "",
      primary_task_key: "TSK-001",
      linked_tasks: { next_action_task_key: "TSK-001" },
      linked_task_list: [],
      created_at: `${addDaysIsoDate(-18, today)}T08:00:00.000Z`,
      updated_at: nowIso,
    },
    {
      id: "sdeal_seed_2",
      company_name: "PT Sinar Logistik Mandiri",
      client_pic_name: "Ibu Rina Kartika (Head of Procurement)",
      client_pic_phone: "6281377665544",
      client_pic_email: "rina.kartika@sinarlogistik.id",
      sales_owner_id: owner1User.user_id,
      sales_owner_name: owner1User.name || "Admin ASLI",
      sales_owner_avatar: owner1User.avatar || owner1User.picture || "",
      product_interest: "Paket Biometric Driver Onboarding & Liveness Detection",
      deal_value: 145000000,
      stage: "po_invoice",
      stage_label: "PO & Invoice",
      is_nurture: false,
      in_nurture: false,
      stage_entered_at: addDaysIsoDate(-16, today),
      last_contact_at: addDaysIsoDate(-4, today),
      days_in_stage: 16,
      stage_max_days: 14,
      is_stage_aging_breached: true,
      is_aging_breached: true,
      next_action: "Tagih jadwal pembayaran INV/ASLI/2026/041 & konfirmasi bukti potong PPh 23",
      next_action_date: addDaysIsoDate(-2, today),
      has_next_action: true,
      next_action_diff_days: -2,
      next_action_days_from_today: -2,
      is_next_action_overdue: true,
      is_next_action_today: false,
      is_missing_next_action: false,
      bottleneck_type: "invoice_overdue",
      bottleneck_note: "Tagihan melewati jatuh tempo 6 hari, menunggu persetujuan batch transfer Finance klien",
      last_note: "PKS sudah ditandatangani lengkap, invoice asli sudah diterima bagian AP klien.",
      is_waiting_legal: false,
      nda_days_waiting: 0,
      pks_days_waiting: 0,
      is_invoice_overdue: true,
      invoice_days_overdue: 6,
      invoice_days_from_today: -6,
      is_stuck: true,
      is_stalled: true,
      health_tone: "danger",
      health_label: "Tagihan Lewat 6 Hari",
      nda_status: "signed",
      nda_draft_version: "Final",
      nda_position: "us",
      nda_updated_at: addDaysIsoDate(-27, today),
      nda_note: "NDA selesai ditandatangani kedua belah pihak.",
      pks_status: "signed",
      pks_draft_version: "Final",
      pks_position: "us",
      pks_updated_at: addDaysIsoDate(-16, today),
      pks_note: "Kontrak PKS tahunan sudah ditandatangani.",
      invoice_number: "INV/ASLI/2026/041",
      invoice_amount: 145000000,
      invoice_status: "overdue",
      invoice_sent_date: addDaysIsoDate(-20, today),
      invoice_due_date: addDaysIsoDate(-6, today),
      invoice_paid_date: "",
      invoice_note: "Tagihan sudah lewat 6 hari dari jatuh tempo, perlu follow-up Finance & Sales bersama.",
      primary_task_key: "TSK-002",
      linked_tasks: { next_action_task_key: "TSK-002" },
      linked_task_list: [],
      created_at: `${addDaysIsoDate(-35, today)}T08:00:00.000Z`,
      updated_at: nowIso,
    },
    {
      id: "sdeal_seed_3",
      company_name: "PT Medika Sehat Sentosa",
      client_pic_name: "dr. Budi Santoso, MARS (Direktur Operasional)",
      client_pic_phone: "6281199887766",
      client_pic_email: "budi.santoso@medikasehat.co.id",
      sales_owner_id: owner2User.user_id,
      sales_owner_name: owner2User.name || "Saeful Rohman",
      sales_owner_avatar: owner2User.avatar || owner2User.picture || "",
      product_interest: "Verifikasi Identitas Pasien & Tanda Tangan Digital Rekam Medis",
      deal_value: 420000000,
      stage: "pks",
      stage_label: "PKS Review",
      is_nurture: false,
      in_nurture: false,
      stage_entered_at: addDaysIsoDate(-6, today),
      last_contact_at: addDaysIsoDate(-2, today),
      days_in_stage: 6,
      stage_max_days: 14,
      is_stage_aging_breached: false,
      is_aging_breached: false,
      next_action: "Finalisasi review klausul SLA 99.9% di draf PKS v2.1 bersama tim Legal Internal",
      next_action_date: today,
      has_next_action: true,
      next_action_diff_days: 0,
      next_action_days_from_today: 0,
      is_next_action_overdue: false,
      is_next_action_today: true,
      is_missing_next_action: false,
      bottleneck_type: "waiting_legal",
      bottleneck_note: "Draf PKS v2.1 sedang direview tim Legal Internal terkait klausul penalti downtime",
      last_note: "Harga dan kuota tahunan sudah sepakat, tinggal paraf draf PKS final minggu ini.",
      is_waiting_legal: true,
      nda_days_waiting: 0,
      pks_days_waiting: 6,
      is_invoice_overdue: false,
      invoice_days_overdue: 0,
      invoice_days_from_today: null,
      is_stuck: true,
      is_stalled: true,
      health_tone: "warn",
      health_label: "Jadwal Follow-Up Hari Ini",
      nda_status: "signed",
      nda_draft_version: "Final",
      nda_position: "us",
      nda_updated_at: addDaysIsoDate(-22, today),
      nda_note: "NDA selesai.",
      pks_status: "review",
      pks_draft_version: "v2.1",
      pks_position: "us",
      pks_updated_at: addDaysIsoDate(-1, today),
      pks_note: "Posisi dokumen di Legal Internal untuk pengecekan lampiran tarif tiering.",
      invoice_number: "",
      invoice_amount: 420000000,
      invoice_status: "not_sent",
      invoice_sent_date: "",
      invoice_due_date: "",
      invoice_paid_date: "",
      invoice_note: "",
      primary_task_key: "TSK-003",
      linked_tasks: { next_action_task_key: "TSK-003" },
      linked_task_list: [],
      created_at: `${addDaysIsoDate(-30, today)}T08:00:00.000Z`,
      updated_at: nowIso,
    },
    {
      id: "sdeal_seed_4",
      company_name: "PT FinTech Karya Bersama",
      client_pic_name: "Bpk. Kevin Tanuwijaya (CTO)",
      client_pic_phone: "6281566778899",
      client_pic_email: "kevin@fintechkarya.id",
      sales_owner_id: owner1User.user_id,
      sales_owner_name: owner1User.name || "Admin ASLI",
      sales_owner_avatar: owner1User.avatar || owner1User.picture || "",
      product_interest: "OCR KTP, Face Match & Income Verification API",
      deal_value: 265000000,
      stage: "proposal_negotiation",
      stage_label: "Proposal & Nego",
      is_nurture: false,
      in_nurture: false,
      stage_entered_at: addDaysIsoDate(-4, today),
      last_contact_at: addDaysIsoDate(-1, today),
      days_in_stage: 4,
      stage_max_days: 10,
      is_stage_aging_breached: false,
      is_aging_breached: false,
      next_action: "Follow up H+4 proposal harga tiering & kirim simulasi diskon komitmen tahunan",
      next_action_date: addDaysIsoDate(1, today),
      has_next_action: true,
      next_action_diff_days: 1,
      next_action_days_from_today: 1,
      is_next_action_overdue: false,
      is_next_action_today: false,
      is_missing_next_action: false,
      bottleneck_type: "budget_approval",
      bottleneck_note: "Klien meminta opsi pembayaran per kuartal untuk paket komitmen 1 tahun",
      last_note: "Hasil POC sangat memuaskan (akurasi 99.4%), saat ini negosiasi skema pembayaran dengan CFO klien.",
      is_waiting_legal: true,
      nda_days_waiting: 0,
      pks_days_waiting: 2,
      is_invoice_overdue: false,
      invoice_days_overdue: 0,
      invoice_days_from_today: null,
      is_stuck: true,
      is_stalled: true,
      health_tone: "warn",
      health_label: "Proses Dokumen Legal",
      nda_status: "signed",
      nda_draft_version: "Final",
      nda_position: "us",
      nda_updated_at: addDaysIsoDate(-14, today),
      nda_note: "NDA sudah ditandatangani sebelum POC.",
      pks_status: "drafting",
      pks_draft_version: "v1.0",
      pks_position: "us",
      pks_updated_at: addDaysIsoDate(-1, today),
      pks_note: "Draf awal PKS disiapkan paralel sambil menunggu finalisasi angka proposal.",
      invoice_number: "",
      invoice_amount: 265000000,
      invoice_status: "not_sent",
      invoice_sent_date: "",
      invoice_due_date: "",
      invoice_paid_date: "",
      invoice_note: "",
      primary_task_key: "TSK-004",
      linked_tasks: { next_action_task_key: "TSK-004" },
      linked_task_list: [],
      created_at: `${addDaysIsoDate(-22, today)}T08:00:00.000Z`,
      updated_at: nowIso,
    },
    {
      id: "sdeal_seed_5",
      company_name: "PT Agro Pangan Lestari",
      client_pic_name: "Ibu Maya Sari (VP Digital Transformation)",
      client_pic_phone: "6281234567890",
      client_pic_email: "maya.sari@agropangan.co.id",
      sales_owner_id: owner2User.user_id,
      sales_owner_name: owner2User.name || "Saeful Rohman",
      sales_owner_avatar: owner2User.avatar || owner2User.picture || "",
      product_interest: "Farmer KYC & Digital Contract Signing Suite",
      deal_value: 190000000,
      stage: "poc",
      stage_label: "POC / Uji Coba",
      is_nurture: false,
      in_nurture: false,
      stage_entered_at: addDaysIsoDate(-5, today),
      last_contact_at: addDaysIsoDate(-1, today),
      days_in_stage: 5,
      stage_max_days: 14,
      is_stage_aging_breached: false,
      is_aging_breached: false,
      next_action: "Evaluasi hasil uji coba 500 sampel data petani bersama tim engineer klien",
      next_action_date: addDaysIsoDate(2, today),
      has_next_action: true,
      next_action_diff_days: 2,
      next_action_days_from_today: 2,
      is_next_action_overdue: false,
      is_next_action_today: false,
      is_missing_next_action: false,
      bottleneck_type: "none",
      bottleneck_note: "",
      last_note: "API key sandbox sudah diintegrasikan ke aplikasi mobile lapangan klien.",
      is_waiting_legal: false,
      nda_days_waiting: 0,
      pks_days_waiting: 0,
      is_invoice_overdue: false,
      invoice_days_overdue: 0,
      invoice_days_from_today: null,
      is_stuck: false,
      is_stalled: false,
      health_tone: "good",
      health_label: "Berjalan Lancar",
      nda_status: "signed",
      nda_draft_version: "Final",
      nda_position: "us",
      nda_updated_at: addDaysIsoDate(-7, today),
      nda_note: "NDA sudah aktif.",
      pks_status: "not_started",
      pks_draft_version: "v1.0",
      pks_position: "us",
      pks_updated_at: "",
      pks_note: "",
      invoice_number: "",
      invoice_amount: 190000000,
      invoice_status: "not_sent",
      invoice_sent_date: "",
      invoice_due_date: "",
      invoice_paid_date: "",
      invoice_note: "",
      primary_task_key: "TSK-005",
      linked_tasks: { next_action_task_key: "TSK-005" },
      linked_task_list: [],
      created_at: `${addDaysIsoDate(-15, today)}T08:00:00.000Z`,
      updated_at: nowIso,
    },
    {
      id: "sdeal_seed_6",
      company_name: "PT Retailindo Pratama Jaya",
      client_pic_name: "Bpk. Denny Kurniawan (General Manager HRIS)",
      client_pic_phone: "6281788991122",
      client_pic_email: "denny.k@retailindo.co.id",
      sales_owner_id: owner2User.user_id,
      sales_owner_name: owner2User.name || "Saeful Rohman",
      sales_owner_avatar: owner2User.avatar || owner2User.picture || "",
      product_interest: "Automated Employee Background & Identity Check",
      deal_value: 95000000,
      stage: "lead",
      stage_label: "Lead Masuk",
      is_nurture: true,
      in_nurture: true,
      stage_entered_at: addDaysIsoDate(-12, today),
      last_contact_at: addDaysIsoDate(-11, today),
      days_in_stage: 12,
      stage_max_days: 5,
      is_stage_aging_breached: false,
      is_aging_breached: false,
      next_action: "Kirim studi kasus efisiensi rekrutmen ritel & sapa ulang di siklus Nurture",
      next_action_date: addDaysIsoDate(5, today),
      has_next_action: true,
      next_action_diff_days: 5,
      next_action_days_from_today: 5,
      is_next_action_overdue: false,
      is_next_action_today: false,
      is_missing_next_action: false,
      bottleneck_type: "client_slow_response",
      bottleneck_note: "Sudah dihubungi di H+2, H+5, dan H+10 belum merespons, masuk siklus Nurture",
      last_note: "Lead dari form website, sempat minta brosur harga namun belum menentukan jadwal discovery call.",
      recheck_date: addDaysIsoDate(14, today),
      recheck_days_from_today: 14,
      is_waiting_legal: false,
      nda_days_waiting: 0,
      pks_days_waiting: 0,
      is_invoice_overdue: false,
      invoice_days_overdue: 0,
      invoice_days_from_today: null,
      is_stuck: false,
      is_stalled: false,
      health_tone: "good",
      health_label: "Berjalan Lancar",
      nda_status: "not_started",
      nda_draft_version: "v1.0",
      nda_position: "us",
      nda_updated_at: "",
      nda_note: "",
      pks_status: "not_started",
      pks_draft_version: "v1.0",
      pks_position: "us",
      pks_updated_at: "",
      pks_note: "",
      invoice_number: "",
      invoice_amount: 95000000,
      invoice_status: "not_sent",
      invoice_sent_date: "",
      invoice_due_date: "",
      invoice_paid_date: "",
      invoice_note: "",
      primary_task_key: "TSK-006",
      linked_tasks: { next_action_task_key: "TSK-006" },
      linked_task_list: [],
      created_at: `${addDaysIsoDate(-12, today)}T08:00:00.000Z`,
      updated_at: nowIso,
    },
    {
      id: "sdeal_seed_7",
      company_name: "PT Bank Mega Sejahtera Tbk",
      client_pic_name: "Bpk. Arif Budiman (SVP Digital Banking)",
      client_pic_phone: "6281122334455",
      client_pic_email: "arif.budiman@bankmegasejahtera.co.id",
      sales_owner_id: owner1User.user_id,
      sales_owner_name: owner1User.name || "Admin ASLI",
      sales_owner_avatar: owner1User.avatar || owner1User.picture || "",
      product_interest: "Dedicated Fraud Prevention, Liveness & OCR Suite",
      deal_value: 540000000,
      stage: "closed_won",
      stage_label: "Existing Client",
      is_nurture: false,
      in_nurture: false,
      stage_entered_at: addDaysIsoDate(-320, today),
      last_contact_at: addDaysIsoDate(-14, today),
      days_in_stage: 320,
      stage_max_days: 365,
      is_stage_aging_breached: false,
      is_aging_breached: false,
      next_action: "Sapa rutin Check-in 30 hari, presentasi modul Upsell E-Meterai & persiapan Renewal H-45",
      next_action_date: addDaysIsoDate(1, today),
      has_next_action: true,
      next_action_diff_days: 1,
      next_action_days_from_today: 1,
      is_next_action_overdue: false,
      is_next_action_today: false,
      is_missing_next_action: false,
      bottleneck_type: "none",
      bottleneck_note: "",
      last_note: "Trafik verifikasi tumbuh 40% di kuartal ini, klien tertarik menambah kuota & fitur tanda tangan digital.",
      is_waiting_legal: false,
      nda_days_waiting: 0,
      pks_days_waiting: 0,
      is_invoice_overdue: false,
      invoice_days_overdue: 0,
      invoice_days_from_today: -304,
      is_stuck: false,
      is_stalled: false,
      health_tone: "good",
      health_label: "Berjalan Lancar",
      nda_status: "signed",
      nda_draft_version: "Final",
      nda_position: "us",
      nda_updated_at: addDaysIsoDate(-345, today),
      nda_note: "Lengkap",
      pks_status: "signed",
      pks_draft_version: "Final",
      pks_position: "us",
      pks_updated_at: addDaysIsoDate(-320, today),
      pks_note: "Kontrak tahunan berjalan, akan diperpanjang dalam 45 hari.",
      invoice_number: "INV/ASLI/2026/019",
      invoice_amount: 540000000,
      invoice_status: "paid",
      invoice_sent_date: addDaysIsoDate(-318, today),
      invoice_due_date: addDaysIsoDate(-304, today),
      invoice_paid_date: addDaysIsoDate(-306, today),
      invoice_note: "Lunas tepat waktu.",
      contract_start_date: addDaysIsoDate(-320, today),
      contract_end_date: addDaysIsoDate(45, today),
      checkin_30d_date: addDaysIsoDate(1, today),
      upsell_60d_date: addDaysIsoDate(4, today),
      upsell_potential_note: "Peluang Upsell Rp 180.000.000 untuk modul Digital Signature di 45 cabang daerah.",
      checkin_days_from_today: 1,
      upsell_days_from_today: 4,
      contract_days_left: 45,
      primary_task_key: "TSK-007",
      linked_tasks: { next_action_task_key: "TSK-007" },
      linked_task_list: [],
      created_at: `${addDaysIsoDate(-350, today)}T08:00:00.000Z`,
      updated_at: nowIso,
    },
    {
      id: "sdeal_seed_8",
      company_name: "PT Trans Maritim Indonesia",
      client_pic_name: "Bpk. Surya Darmawan (Head of IT Infrastructure)",
      client_pic_phone: "6281677889900",
      client_pic_email: "surya.darmawan@transmaritim.co.id",
      sales_owner_id: owner2User.user_id,
      sales_owner_name: owner2User.name || "Saeful Rohman",
      sales_owner_avatar: owner2User.avatar || owner2User.picture || "",
      product_interest: "Port Access Biometric & Crew Verification System",
      deal_value: 210000000,
      stage: "closed_lost",
      stage_label: "Loss Client",
      is_nurture: false,
      in_nurture: false,
      stage_entered_at: addDaysIsoDate(-88, today),
      last_contact_at: addDaysIsoDate(-88, today),
      days_in_stage: 88,
      stage_max_days: 90,
      is_stage_aging_breached: false,
      is_aging_breached: false,
      next_action: "Hubungi kembali setelah 90 hari untuk cek pembukaan anggaran TI kuartal baru",
      next_action_date: addDaysIsoDate(2, today),
      has_next_action: true,
      next_action_diff_days: 2,
      next_action_days_from_today: 2,
      is_next_action_overdue: false,
      is_next_action_today: false,
      is_missing_next_action: false,
      bottleneck_type: "budget_approval",
      bottleneck_note: "Anggaran kapabilitas biometrik pelabuhan digeser ke kuartal berikutnya",
      last_note: "Klien meminta dihubungi kembali setelah 90 hari saat anggaran kuartal baru disahkan.",
      lost_reason: "Anggaran TI pelabuhan tahun berjalan diprioritaskan untuk migrasi ERP terlebih dahulu, minta dihubungi kembali 90 hari lagi.",
      recheck_date: addDaysIsoDate(2, today),
      recheck_days_from_today: 2,
      is_waiting_legal: false,
      nda_days_waiting: 0,
      pks_days_waiting: 0,
      is_invoice_overdue: false,
      invoice_days_overdue: 0,
      invoice_days_from_today: null,
      is_stuck: false,
      is_stalled: false,
      health_tone: "good",
      health_label: "Berjalan Lancar",
      nda_status: "signed",
      nda_draft_version: "Final",
      nda_position: "us",
      nda_updated_at: addDaysIsoDate(-100, today),
      nda_note: "NDA sudah ditandatangani.",
      pks_status: "not_started",
      pks_draft_version: "v1.0",
      pks_position: "us",
      pks_updated_at: "",
      pks_note: "",
      invoice_number: "",
      invoice_amount: 210000000,
      invoice_status: "not_sent",
      invoice_sent_date: "",
      invoice_due_date: "",
      invoice_paid_date: "",
      invoice_note: "",
      primary_task_key: "TSK-008",
      linked_tasks: { next_action_task_key: "TSK-008" },
      linked_task_list: [],
      created_at: `${addDaysIsoDate(-110, today)}T08:00:00.000Z`,
      updated_at: nowIso,
    },
  ].map((d, idx) => {
    const offsets = [45, 7, 14, 25, 35, 60, -300, 90];
    const expDate = d.expected_close_date || addDaysIsoDate(offsets[idx] ?? 30, today);
    return {
      ...d,
      expected_close_date: expDate,
      expected_close_month: String(expDate).slice(0, 7),
      primary_task_done: Boolean(d.primary_task_done),
    };
  });

  return {
    deals: rawDeals,
    directory: humanUsers,
    team_members: humanUsers,
    metrics: {
      total_pipeline_value: 1595000000,
      active_deals_count: 6,
      won_value: 540000000,
      won_count: 1,
      lost_count: 1,
      win_rate_pct: 50,
      stalled_count: 4,
      stalled_value: 1310000000,
      followup_today_count: 3,
      waiting_legal_count: 3,
      overdue_invoice_count: 1,
      overdue_invoice_value: 145000000,
    },
  };
}

