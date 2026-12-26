import * as XLSX from "xlsx";
import { EXCEL_COLORS, exportStyledExcelWorkbook } from "../../lib/styledExcelExport";

export const FORMAT_NAMES = ["Carousel", "Reel", "Foto"];

export const BRAND_COLOR_SWATCHES = [
  "#6747c7",
  "#087f78",
  "#ad4e1c",
  "#a02b68",
  "#3e6a14",
  "#245c9d",
  "#e11d48",
  "#0284c7",
  "#d97706",
  "#4f46e5",
];

export const GOALS = {
  er: {
    key: "er",
    label: "Engagement rate",
    column: "ER",
    help: "Bandingkan respons keseluruhan per reach (interaksi ÷ reach). Cek jumlah interaksi dan reach sebelum mengulang format.",
  },
  reach: {
    key: "reach",
    label: "Jangkauan",
    column: "Median reach",
    help: "Cari format dengan median reach tertinggi untuk menguji konten discovery berikutnya.",
  },
  sharesRate: {
    key: "sharesRate",
    label: "Shares",
    column: "Shares / 1.000",
    count: "shares",
    help: "Cari format yang paling sering dibagikan per 1.000 reach untuk menguji angle konten shareable.",
  },
  savesRate: {
    key: "savesRate",
    label: "Saves",
    column: "Saves / 1.000",
    count: "saves",
    help: "Cari format yang paling sering disimpan per 1.000 reach untuk menguji checklist, panduan, atau referensi.",
  },
  followsRate: {
    key: "followsRate",
    label: "Follows",
    column: "Follows / 1.000",
    count: "follows",
    help: "Cari format yang paling efektif menghasilkan follow baru per 1.000 reach.",
  },
};

export const TREND_METRICS = [
  { value: "er", label: "Engagement rate" },
  { value: "engagement", label: "Total interaksi" },
  { value: "reach", label: "Total reach" },
  { value: "views", label: "Total views" },
  { value: "count", label: "Jumlah postingan" },
];

export const MIN_REACH_OPTIONS = [
  { value: "0", label: "Semua reach" },
  { value: "500", label: "Reach ≥ 500" },
  { value: "1000", label: "Reach ≥ 1.000" },
  { value: "5000", label: "Reach ≥ 5.000" },
  { value: "10000", label: "Reach ≥ 10.000" },
];

const numFmt = new Intl.NumberFormat("id-ID");
const pctFmt = new Intl.NumberFormat("id-ID", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const decFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const dateLongFmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const dateShortFmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const monthShortFmt = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  timeZone: "UTC",
});
const jakartaDateTimeFmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

export function fmtInt(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
  return numFmt.format(Math.round(Number(val)));
}

export function fmtCompact(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
  const n = Number(val);
  if (Math.abs(n) >= 1_000_000) return `${decFmt.format(n / 1_000_000)} jt`;
  if (Math.abs(n) >= 10_000) return `${decFmt.format(n / 1_000)} rb`;
  return numFmt.format(Math.round(n));
}

export function fmtRate(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
  return pctFmt.format(Number(val));
}

export function fmtDec(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
  return decFmt.format(Number(val));
}

export function fmtJakartaTimestamp(iso) {
  if (!iso) return "Belum dicek";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Belum dicek";
  return `${jakartaDateTimeFmt.format(d)} WIB`;
}

export function parseYmdUtc(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(String(ymd))) return new Date(Date.UTC(2026, 0, 1));
  const [y, m, d] = String(ymd).slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

export function toYmdUtc(dt) {
  return dt.toISOString().slice(0, 10);
}

export function offsetYmd(ymd, days) {
  const dt = parseYmdUtc(ymd);
  return toYmdUtc(new Date(dt.getTime() + days * 86400000));
}

export function fmtShortDate(ymd) {
  return dateShortFmt.format(parseYmdUtc(ymd));
}

export function fmtLongDate(ymd) {
  return dateLongFmt.format(parseYmdUtc(ymd));
}

export function fmtRangeLabel(start, end) {
  if (!start || !end) return "—";
  return start === end ? fmtLongDate(start) : `${fmtShortDate(start)} – ${fmtLongDate(end)}`;
}

export function perThousand(count, reach) {
  if (!reach || count === null || count === undefined) return null;
  return (1000 * Number(count)) / Number(reach);
}

export function enrichPost(p) {
  const likes = Number(p.likes || 0);
  const comments = Number(p.comments || 0);
  const shares = Number(p.shares || 0);
  const saves = Number(p.saves || 0);
  const views = Number(p.views || 0);
  const reach = p.reach === null || p.reach === undefined ? null : Number(p.reach);
  const follows = p.follows === null || p.follows === undefined ? null : Number(p.follows);
  const engagement = likes + comments + shares + saves;
  return {
    ...p,
    likes,
    comments,
    shares,
    saves,
    views,
    reach,
    follows,
    engagement,
    er: reach && reach > 0 ? engagement / reach : null,
    sharesRate: perThousand(shares, reach),
    savesRate: perThousand(saves, reach),
    followsRate: perThousand(follows, reach),
  };
}

export function summarizePosts(rows) {
  const total = {
    count: rows.length,
    reachCount: 0,
    reach: null,
    views: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    saves: 0,
    engagement: 0,
    follows: null,
    er: null,
  };
  let measuredEngagement = 0;
  for (const row of rows) {
    if (row.reach !== null && row.reach !== undefined) {
      total.reach = (total.reach ?? 0) + row.reach;
      total.reachCount += 1;
      measuredEngagement += row.engagement;
    }
    total.views += row.views || 0;
    total.likes += row.likes || 0;
    total.comments += row.comments || 0;
    total.shares += row.shares || 0;
    total.saves += row.saves || 0;
    total.engagement += row.engagement || 0;
    if (row.follows !== null && row.follows !== undefined) {
      total.follows = (total.follows ?? 0) + row.follows;
    }
  }
  total.er = total.reach && total.reach > 0 ? measuredEngagement / total.reach : null;
  return total;
}

export function medianReach(rows) {
  const sorted = rows
    .map((p) => p.reach)
    .filter((r) => r !== null && r !== undefined && Number.isFinite(r))
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

export function formatRate(rows, metric) {
  const pairs = rows.filter(
    (p) => p.reach !== null && p.reach !== undefined && p[metric] !== null && p[metric] !== undefined
  );
  const count = pairs.reduce((sum, p) => sum + Number(p[metric] || 0), 0);
  const reach = pairs.reduce((sum, p) => sum + Number(p.reach || 0), 0);
  return perThousand(count, reach);
}

export function buildDatePresets(minYmd, maxYmd, targetYear = null) {
  const yearNum = Number(targetYear) || Number(String(maxYmd || "").slice(0, 4)) || new Date().getFullYear();
  const yearStart = `${yearNum}-01-01`;
  const yearEnd = `${yearNum}-12-31`;
  const first = minYmd || yearStart;
  const last = maxYmd || yearEnd;
  const lastDay = parseYmdUtc(last);
  const mondayOffset = (lastDay.getUTCDay() + 6) % 7;
  const thisWeekStart = offsetYmd(last, -mondayOffset);
  const thisMonthStart = `${last.slice(0, 7)}-01`;
  const clamp = (d) => (d < first ? first : d > last ? last : d);
  const q4End = last >= `${yearNum}-10-01` && last <= yearEnd ? last : yearEnd;
  const h2End = last >= `${yearNum}-07-01` && last <= yearEnd ? last : yearEnd;

  return [
    { id: "all", label: `Tahun ${yearNum}`, start: first, end: last },
    { id: "today", label: "Hari terakhir", start: last, end: last },
    { id: "week", label: "Minggu ini", start: clamp(thisWeekStart), end: last },
    { id: "month", label: "Bulan ini", start: clamp(thisMonthStart), end: last },
    { id: "q1", label: "Q1", start: `${yearNum}-01-01`, end: `${yearNum}-03-31` },
    { id: "q2", label: "Q2", start: `${yearNum}-04-01`, end: `${yearNum}-06-30` },
    { id: "q3", label: "Q3", start: `${yearNum}-07-01`, end: `${yearNum}-09-30` },
    { id: "q4", label: "Q4", start: `${yearNum}-10-01`, end: q4End },
    { id: "h1", label: "H1", start: `${yearNum}-01-01`, end: `${yearNum}-06-30` },
    { id: "h2", label: "H2", start: `${yearNum}-07-01`, end: h2End },
  ];
}

export function buildTrendBuckets(rows, startYmd, endYmd) {
  if (!startYmd || !endYmd || startYmd > endYmd) {
    return { interval: "Harian", buckets: [] };
  }
  const lengthDays = Math.round((parseYmdUtc(endYmd) - parseYmdUtc(startYmd)) / 86400000) + 1;
  const interval = lengthDays > 95 ? "Bulanan" : lengthDays > 21 ? "Mingguan" : "Harian";
  const buckets = [];
  let cursor = startYmd;
  let guard = 0;

  while (cursor <= endYmd && guard < 400) {
    guard += 1;
    let next = offsetYmd(cursor, 1);
    if (interval === "Mingguan") {
      const dow = (parseYmdUtc(cursor).getUTCDay() + 6) % 7;
      next = offsetYmd(cursor, 7 - dow);
    } else if (interval === "Bulanan") {
      const dt = parseYmdUtc(cursor);
      next = toYmdUtc(new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1)));
    }
    const prevEnd = offsetYmd(next, -1);
    const bucketEnd = prevEnd < endYmd ? prevEnd : endYmd;
    const label =
      interval === "Bulanan" ? monthShortFmt.format(parseYmdUtc(cursor)) : fmtShortDate(cursor);
    buckets.push({
      start: cursor,
      end: bucketEnd,
      label,
      rows: rows.filter((p) => p.date >= cursor && p.date <= bucketEnd),
    });
    cursor = next;
  }
  return { interval, buckets };
}

export function getPostTitle(p) {
  const clean = String(p?.caption || "").trim();
  if (!clean) return "Postingan tanpa caption";
  return clean.split(/\r?\n/)[0].trim() || clean;
}

export function safeExternalUrl(url) {
  if (!url) return null;
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function sourceLabel(source) {
  switch (source) {
    case "meta_api":
      return "Meta Graph API";
    case "csv_import":
      return "Impor CSV/Excel";
    case "manual":
      return "Input Manual";
    case "seed_2026":
      return "Historis 2026";
    default:
      return "Tercatat";
  }
}

export function followersSourceLabel(source) {
  switch (source) {
    case "meta_api":
      return "Live Meta API";
    case "public":
      return "Cek Publik IG";
    default:
      return "Snapshot Awal";
  }
}

export function exportPostsToCsv(posts, filename = "social-performance-instagram.csv") {
  const headers = [
    "Tanggal",
    "Brand",
    "Akun",
    "Format",
    "Caption",
    "Views",
    "Reach",
    "Likes",
    "Comments",
    "Shares",
    "Saves",
    "Follows",
    "Total Interaksi",
    "Engagement Rate (%)",
    "URL",
    "Sumber",
  ];
  const escapeCell = (val) => {
    const s = val === null || val === undefined ? "" : String(val);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [
    headers.map(escapeCell).join(","),
    ...posts.map((p) =>
      [
        p.date,
        p.brand,
        p.account ? `@${p.account}` : "",
        p.format,
        p.caption || "",
        p.views ?? 0,
        p.reach ?? "",
        p.likes ?? 0,
        p.comments ?? 0,
        p.shares ?? 0,
        p.saves ?? 0,
        p.follows ?? "",
        p.engagement ?? 0,
        p.er !== null && p.er !== undefined ? (p.er * 100).toFixed(2) : "",
        p.url || "",
        sourceLabel(p.source),
      ]
        .map(escapeCell)
        .join(",")
    ),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export async function exportPostsToExcel(posts = [], filename = "social-performance-instagram.xlsx") {
  if (!Array.isArray(posts) || !posts.length) return;
  const totalViews = posts.reduce((acc, p) => acc + Number(p.views || 0), 0);
  const totalReach = posts.reduce((acc, p) => acc + Number(p.reach || 0), 0);
  const erList = posts.filter((p) => p.er !== null && p.er !== undefined && Number.isFinite(Number(p.er)));
  const avgEr = erList.length ? erList.reduce((acc, p) => acc + Number(p.er), 0) / erList.length : 0;

  const formatPills = {
    Reel: { bg: "FFFFE4E6", fg: "FF9F1239" },
    Carousel: { bg: "FFEEF2FF", fg: "FF3730A3" },
    Foto: { bg: "FFE0F2FE", fg: "FF075985" },
  };

  const rows = posts.map((p) => ({
    date: p.date || "",
    brand: p.brand || "",
    account: p.account ? `@${p.account}` : "",
    format: p.format || "",
    caption: p.caption || "",
    views: Number(p.views ?? 0),
    reach: p.reach === null || p.reach === undefined || p.reach === "" ? "" : Number(p.reach),
    likes: Number(p.likes ?? 0),
    comments: Number(p.comments ?? 0),
    shares: Number(p.shares ?? 0),
    saves: Number(p.saves ?? 0),
    follows: p.follows === null || p.follows === undefined || p.follows === "" ? "" : Number(p.follows),
    engagement: Number(p.engagement ?? 0),
    er: p.er !== null && p.er !== undefined ? Number(p.er) : "",
    url: p.url || "",
    source: sourceLabel(p.source),
  }));

  await exportStyledExcelWorkbook({
    fileName: filename.endsWith(".xlsx") ? filename : filename.replace(/\.csv$/i, "") + ".xlsx",
    sheets: [
      {
        name: "Social Performance",
        title: "Laporan Social Performance Instagram",
        metaParts: ["Sumber: Marketing Hub (ASLISPACE)"],
        showIndex: true,
        totalLabel: `Total (${posts.length} konten)`,
        kpis: [
          {
            label: "Total Konten",
            value: posts.length,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiSlateBg,
            accent: EXCEL_COLORS.navy,
            fg: EXCEL_COLORS.navy,
          },
          {
            label: "Total Views",
            value: totalViews,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiIndigoBg,
            accent: EXCEL_COLORS.indigo,
            fg: EXCEL_COLORS.indigo,
          },
          {
            label: "Total Reach",
            value: totalReach,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiEmeraldBg,
            accent: EXCEL_COLORS.emerald,
            fg: EXCEL_COLORS.emerald,
          },
          {
            label: "Rata-rata ER",
            value: avgEr > 1 ? avgEr / 100 : avgEr,
            fmt: "0.00%",
            bg: EXCEL_COLORS.kpiRoseBg,
            accent: EXCEL_COLORS.brandRose,
            fg: EXCEL_COLORS.brandRose,
          },
        ],
        columns: [
          { header: "Tanggal", key: "date", width: 14, type: "date" },
          { header: "Brand", key: "brand", width: 18, bold: true },
          { header: "Akun", key: "account", width: 18 },
          { header: "Format", key: "format", width: 12, align: "center", pillMap: formatPills },
          { header: "Caption", key: "caption", width: 38, wrap: true },
          { header: "Views", key: "views", width: 12, type: "number", sum: true },
          { header: "Reach", key: "reach", width: 12, type: "number", sum: true },
          { header: "Likes", key: "likes", width: 10, type: "number", sum: true },
          { header: "Comments", key: "comments", width: 11, type: "number", sum: true },
          { header: "Shares", key: "shares", width: 10, type: "number", sum: true },
          { header: "Saves", key: "saves", width: 10, type: "number", sum: true },
          { header: "Follows", key: "follows", width: 10, type: "number", sum: true },
          { header: "Total Interaksi", key: "engagement", width: 14, type: "number", sum: true },
          { header: "ER (%)", key: "er", width: 10, type: "percent", avg: true },
          { header: "URL", key: "url", width: 28 },
          { header: "Sumber", key: "source", width: 16, align: "center" },
        ],
        rows,
      },
    ],
  });
}

// Parse Meta Business Suite / Instagram CSV or Excel file client-side cleanly
function normalizeHeaderKey(h) {
  return String(h || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function pickCol(rowObj, aliases) {
  for (const key of aliases) {
    if (rowObj[key] !== undefined && rowObj[key] !== null && String(rowObj[key]).trim() !== "") {
      return rowObj[key];
    }
  }
  return "";
}

function parseNumberLoose(val, allowNull = false) {
  if (val === null || val === undefined || String(val).trim() === "" || String(val).trim() === "-") {
    return allowNull ? null : 0;
  }
  if (typeof val === "number") return Number.isFinite(val) ? Math.round(val) : allowNull ? null : 0;
  const cleaned = String(val)
    .replace(/[^\d.,-]/g, "")
    .replace(/,(?=\d{3}(\D|$))/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "");
  const n = Number(cleaned.replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return allowNull ? null : 0;
  return Math.round(n);
}

function parseDateLoose(val) {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (typeof val === "number" && val > 25000 && val < 80000) {
    // Excel serial date
    const utcDays = Math.floor(val - 25569);
    return new Date(utcDays * 86400 * 1000).toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // MM/DD/YYYY HH:mm or DD/MM/YYYY
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mdy) {
    const a = Number(mdy[1]);
    const b = Number(mdy[2]);
    const y = Number(mdy[3]);
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function parseFormatLoose(val) {
  const raw = String(val || "").toLowerCase();
  if (raw.includes("reel") || raw.includes("video")) return "Reel";
  if (raw.includes("carousel") || raw.includes("album") || raw.includes("slide")) return "Carousel";
  return "Foto";
}

export async function parseSpreadsheetPosts(file) {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: "array" });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  const rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: "" });

  const parsed = [];
  for (const raw of rawRows) {
    const normalized = {};
    for (const [k, v] of Object.entries(raw)) {
      normalized[normalizeHeaderKey(k)] = v;
    }

    const url = String(
      pickCol(normalized, ["permalink", "url", "post_url", "link", "tautan", "instagram_url"])
    ).trim();
    const caption = String(
      pickCol(normalized, ["description", "caption", "post_caption", "judul", "title", "text"])
    ).trim();
    const dateRaw = pickCol(normalized, [
      "publish_time",
      "published_at",
      "date",
      "tanggal",
      "waktu_publikasi",
      "timestamp",
    ]);
    const account = String(
      pickCol(normalized, [
        "account_username",
        "account",
        "username",
        "akun",
        "account_name",
        "handle",
      ])
    )
      .replace(/^@+/, "")
      .trim()
      .toLowerCase();
    const brand = String(pickCol(normalized, ["brand", "nama_brand", "page_name"])).trim();
    const format = parseFormatLoose(
      pickCol(normalized, ["post_type", "format", "media_type", "type", "tipe_konten", "jenis"])
    );

    const views = parseNumberLoose(
      pickCol(normalized, ["views", "plays", "impressions", "tayangan", "video_views"]),
      false
    );
    const reach = parseNumberLoose(
      pickCol(normalized, ["reach", "accounts_reached", "jangkauan"]),
      true
    );
    const likes = parseNumberLoose(pickCol(normalized, ["likes", "suka", "like_count"]), false);
    const comments = parseNumberLoose(
      pickCol(normalized, ["comments", "komentar", "comments_count"]),
      false
    );
    const shares = parseNumberLoose(pickCol(normalized, ["shares", "bagikan", "share_count"]), false);
    const saves = parseNumberLoose(
      pickCol(normalized, ["saves", "saved", "simpan", "save_count"]),
      false
    );
    const follows = parseNumberLoose(
      pickCol(normalized, ["follows", "pengikut_baru", "new_follows"]),
      true
    );

    if (!caption && !url && views === 0 && !reach && likes === 0) continue;

    parsed.push({
      brand,
      account,
      caption,
      date: parseDateLoose(dateRaw),
      format,
      url,
      views,
      reach,
      likes,
      comments,
      shares,
      saves,
      follows,
    });
  }
  return parsed;
}
