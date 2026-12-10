export function formatIdr(value) {
  const n = Math.round(Number(value) || 0);
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export function formatIdrCompact(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(2).replace(".", ",")} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(".", ",")} Jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000).toLocaleString("id-ID")} rb`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
}

export function formatCompactNumber(value) {
  const n = Number(value) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} Jt`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(".", ",")} rb`;
  return Math.round(n).toLocaleString("id-ID");
}

export function formatDateId(ymd) {
  if (!ymd) return "-";
  const s = String(ymd).slice(0, 10);
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return s;
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return `${d} ${months[m - 1] || ""} ${y}`;
}

export const RANGE_OPTIONS = [
  { value: "7d", label: "7 Hari Terakhir" },
  { value: "4w", label: "1 Bulan Terakhir" },
  { value: "3m", label: "3 Bulan Terakhir" },
  { value: "1y", label: "1 Tahun Terakhir" },
];

export const AD_CHANNEL_META = {
  google_ads: { label: "Google Ads", short: "Google", dot: "#2563EB" },
  meta_ads: { label: "Meta Ads (IG/FB)", short: "Meta", dot: "#FF5364" },
  tiktok_ads: { label: "TikTok Ads", short: "TikTok", dot: "#0F172A" },
  linkedin_ads: { label: "LinkedIn Ads", short: "LinkedIn", dot: "#0284C7" },
};

export const AD_CHANNEL_OPTIONS = [
  { value: "all", label: "Semua Channel Iklan" },
  { value: "google_ads", label: "Google Ads" },
  { value: "meta_ads", label: "Meta Ads (IG/FB)" },
  { value: "tiktok_ads", label: "TikTok Ads" },
  { value: "linkedin_ads", label: "LinkedIn Ads" },
];

export const AD_STATUS_META = {
  active: { label: "Aktif", cls: "text-emerald-600 dark:text-emerald-400" },
  learning: { label: "Learning", cls: "text-amber-600 dark:text-amber-400" },
  paused: { label: "Dijeda", cls: "text-sub" },
  budget_low: { label: "Budget Menipis", cls: "text-rose-600 dark:text-rose-400" },
};

export const AD_STATUS_OPTIONS = [
  { value: "active", label: "Aktif" },
  { value: "learning", label: "Learning" },
  { value: "paused", label: "Dijeda" },
  { value: "budget_low", label: "Budget Menipis" },
];

export const SOCIAL_PLATFORM_META = {
  instagram: { label: "Instagram", color: "#E1306C" },
  tiktok: { label: "TikTok", color: "#0F172A" },
  linkedin: { label: "LinkedIn", color: "#0A66C2" },
  youtube: { label: "YouTube", color: "#DC2626" },
  email: { label: "Email / CRM", color: "#0284C7" },
  blog: { label: "Blog / SEO", color: "#059669" },
};

export const CONTENT_STATUS_META = {
  draft: { label: "Draft", dot: "#94A3B8", textCls: "text-sub" },
  review_manager: { label: "Review Manager", dot: "#D97706", textCls: "text-amber-600 dark:text-amber-400" },
  revision: { label: "Perlu Revisi", dot: "#E11D48", textCls: "text-rose-600 dark:text-rose-400" },
  approved: { label: "Disetujui", dot: "#059669", textCls: "text-emerald-600 dark:text-emerald-400" },
  published: { label: "Tayang", dot: "#2563EB", textCls: "text-blue-600 dark:text-blue-400" },
};

export const LEAD_QUALITY_META = {
  qualified: { label: "Qualified (SQL)", cls: "text-emerald-600 dark:text-emerald-400" },
  pending: { label: "Perlu Cek", cls: "text-amber-600 dark:text-amber-400" },
  unqualified: { label: "Unqualified", cls: "text-sub" },
  spam: { label: "Spam", cls: "text-rose-600 dark:text-rose-400" },
};

export const LEAD_QUALITY_OPTIONS = [
  { value: "qualified", label: "Qualified (SQL)" },
  { value: "pending", label: "Perlu Cek" },
  { value: "unqualified", label: "Unqualified" },
  { value: "spam", label: "Spam" },
];

export const SOURCE_CHANNEL_LABEL = {
  google_ads: "Google Ads",
  meta_ads: "Meta Ads",
  tiktok_ads: "TikTok Ads",
  linkedin_ads: "LinkedIn Ads",
  instagram: "Organic Instagram",
  webinar: "Webinar / Event",
  kol: "KOL / Influencer",
  seo: "Organic SEO",
};

export const KOL_STATUS_OPTIONS = [
  { value: "briefing", label: "Briefing" },
  { value: "draft_review", label: "Review Draft" },
  { value: "live", label: "Sudah Tayang" },
  { value: "paid", label: "Lunas (Paid)" },
];

export const PILLAR_OPTIONS = [
  { value: "Edukasi", label: "Edukasi" },
  { value: "Soft-selling", label: "Soft-selling" },
  { value: "Testimoni", label: "Testimoni" },
  { value: "Promo", label: "Promo" },
  { value: "BTS", label: "Behind The Scene" },
];

export const FORMAT_OPTIONS = [
  { value: "reels", label: "Reels / Short Video" },
  { value: "carousel", label: "Carousel" },
  { value: "single", label: "Single Post" },
  { value: "story", label: "Story" },
  { value: "article", label: "Artikel / Email" },
];

export function getSafeExternalHref(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

