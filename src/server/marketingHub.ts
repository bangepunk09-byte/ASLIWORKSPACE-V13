import crypto from "crypto";
import type { Express, Request, Response } from "express";
import multer from "multer";
import { isSalesDealTrashed } from "./salesPipeline";
import {
  applyLookupResultToAccount,
  classifyBrandFromProfile,
  detectPlatformFromUrl,
  extractInsightsFromCsv,
  extractInsightsFromScreenshot,
  lookupPublicSocialProfile,
  normalizeSocialPlatform,
  sanitizeHandleAndBuildUrl,
  upsertDailySnapshotAndGrowth,
} from "./socialPublicSync";

const CIRCLE_BOT_ID = "user_circle_assistant";
const DAILY_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const DAILY_SYNC_CHECK_COOLDOWN_MS = 5 * 60 * 1000;
const dailySyncRunningDbs = new WeakSet<object>();
const dailySyncLastCheckAt = new WeakMap<object, number>();

const insightUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function isValidImageBuffer(buf: Buffer, mime: string): boolean {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  if (mime === "image/png") {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/webp") {
    return (
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export interface MarketingHubDeps {
  db: any;
  getReqUser: (req: Request) => any;
  sanitizeUser: (u: any) => any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any, targetUserIds?: string[]) => void;
  createNotification?: (
    userId: string,
    type: string,
    title: string,
    body: string,
    link?: string,
    extra?: any
  ) => any;
  ensureDirectDmConversation?: (senderId: string, targetUid: string) => any;
  isHumanWorkspaceUser?: (uid: string) => boolean;
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayYmd(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function addDaysYmd(baseYmd: string, delta: number): string {
  const [y, m, d] = baseYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function num(val: any, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function nullableNum(val: any): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function str(val: any, fallback = "", maxLen = 4000): string {
  if (val === null || val === undefined) return fallback;
  return String(val).trim().slice(0, maxLen);
}

function sanitizeHttpUrl(val: any, fallback = ""): string {
  const raw = str(val, "", 2048);
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function resolveValidHumanUserId(db: any, candidateId: any, fallbackId: string, isHumanWorkspaceUser?: (uid: string) => boolean): string {
  const clean = str(candidateId, "", 128);
  if (!clean) return fallbackId;
  const deletedSet = new Set((db.deleted_user_ids || []).map((id: any) => String(id || "")));
  if (deletedSet.has(clean)) return fallbackId;
  const found = (db.users || []).find((u: any) => u && String(u.user_id) === clean && !u.is_bot);
  if (!found) return fallbackId;
  if (typeof isHumanWorkspaceUser === "function" && !isHumanWorkspaceUser(clean)) return fallbackId;
  return clean;
}

function filterValidHumanRecipients(db: any, ids: any[], isHumanWorkspaceUser?: (uid: string) => boolean, maxRecipients = 25): string[] {
  const deletedSet = new Set((db.deleted_user_ids || []).map((id: any) => String(id || "")));
  const validUserSet = new Set(
    (db.users || [])
      .filter((u: any) => u && u.user_id && !u.is_bot && !deletedSet.has(String(u.user_id)))
      .map((u: any) => String(u.user_id))
  );
  const out: string[] = [];
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = str(raw, "", 128);
    if (!id || !validUserSet.has(id) || out.includes(id)) continue;
    if (typeof isHumanWorkspaceUser === "function" && !isHumanWorkspaceUser(id)) continue;
    out.push(id);
    if (out.length >= maxRecipients) break;
  }
  return out;
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
}

function formatRupiahShort(amount: number): string {
  const v = Math.round(num(amount, 0));
  if (v >= 1_000_000_000) return `Rp ${(v / 1_000_000_000).toFixed(2).replace(".", ",")} M`;
  if (v >= 1_000_000) return `Rp ${(v / 1_000_000).toFixed(1).replace(".", ",")} Jt`;
  return `Rp ${v.toLocaleString("id-ID")}`;
}

function createEmptyMarketingHubData(existingBrands?: string[]) {
  const brands =
    Array.isArray(existingBrands) && existingBrands.length > 0
      ? existingBrands
      : ["ASLI RI Korporat", "ASLI e-KYC", "ASLI Space"];
  return {
    seeded_v1: false,
    cleared_demo_v2: true,
    brands,
    ads_campaigns: [],
    ab_tests: [],
    social_accounts: [],
    social_posts: [],
    competitors: [],
    content_items: [],
    master_campaigns: [],
    kols: [],
    events: [],
    broadcasts: [],
    leads: [],
    utm_links: [],
    seo_keywords: [],
    ga4_pages: [],
    budget_items: [],
    subscriptions: [],
    brand_assets: [],
    pulse_settings: {
      enabled: false,
      frequency: "weekly",
      day_of_week: "monday",
      send_time: "09:00",
      recipient_ids: [],
      last_sent_at: null,
    },
  };
}

export function ensureMarketingHubData(db: any) {
  if (!db.marketing_hub || typeof db.marketing_hub !== "object") {
    db.marketing_hub = createEmptyMarketingHubData();
  } else if (!db.marketing_hub.cleared_demo_v2) {
    // One-time cleanup: empty all legacy seeded/demo data in Marketing Hub
    const prevPulse = db.marketing_hub.pulse_settings;
    db.marketing_hub = createEmptyMarketingHubData(db.marketing_hub.brands);
    if (prevPulse && typeof prevPulse === "object") {
      db.marketing_hub.pulse_settings = {
        ...db.marketing_hub.pulse_settings,
        ...prevPulse,
      };
    }
  }
  const mh = db.marketing_hub;
  if (!Array.isArray(mh.brands)) mh.brands = ["ASLI RI Korporat", "ASLI e-KYC", "ASLI Space"];
  if (!Array.isArray(mh.ads_campaigns)) mh.ads_campaigns = [];
  if (!Array.isArray(mh.ab_tests)) mh.ab_tests = [];
  if (!Array.isArray(mh.social_accounts)) mh.social_accounts = [];
  if (!Array.isArray(mh.social_posts)) mh.social_posts = [];
  if (!Array.isArray(mh.competitors)) mh.competitors = [];
  if (!Array.isArray(mh.content_items)) mh.content_items = [];
  if (!Array.isArray(mh.master_campaigns)) mh.master_campaigns = [];
  if (!Array.isArray(mh.kols)) mh.kols = [];
  if (!Array.isArray(mh.events)) mh.events = [];
  if (!Array.isArray(mh.broadcasts)) mh.broadcasts = [];
  if (!Array.isArray(mh.leads)) mh.leads = [];
  if (!Array.isArray(mh.utm_links)) mh.utm_links = [];
  if (!Array.isArray(mh.seo_keywords)) mh.seo_keywords = [];
  if (!Array.isArray(mh.ga4_pages)) mh.ga4_pages = [];
  if (!Array.isArray(mh.budget_items)) mh.budget_items = [];
  if (!Array.isArray(mh.subscriptions)) mh.subscriptions = [];
  if (!Array.isArray(mh.brand_assets)) mh.brand_assets = [];
  if (!mh.pulse_settings || typeof mh.pulse_settings !== "object") {
    mh.pulse_settings = {
      enabled: false,
      frequency: "weekly",
      day_of_week: "monday",
      send_time: "09:00",
      recipient_ids: [],
      last_sent_at: null,
    };
  }
  return mh;
}

function buildTrendSeries(range: string, totalSpend: number, totalLeads: number, totalRevenue: number) {
  if (totalSpend <= 0 && totalLeads <= 0 && totalRevenue <= 0) {
    return [];
  }
  const safeRange = ["7d", "4w", "3m", "1y"].includes(range) ? range : "4w";
  const today = new Date();
  const points: Array<{ label: string; spend: number; leads: number; revenue: number; clicks: number }> = [];

  if (safeRange === "7d") {
    const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
    const weights = [0.76, 1.05, 1.18, 1.12, 1.24, 1.08, 0.88];
    const sumW = weights.reduce((a, b) => a + b, 0);
    const scale = 0.25;
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(today.getTime() - i * 86400000);
      const w = weights[6 - i] / sumW;
      const sp = Math.round(totalSpend * scale * w);
      const ld = totalLeads > 0 ? Math.max(0, Math.round(totalLeads * scale * w * (0.94 + ((6 - i) % 3) * 0.05))) : 0;
      const rv = Math.round(totalRevenue * scale * w * (0.92 + ((6 - i) % 4) * 0.06));
      points.push({
        label: `${dayNames[dt.getDay()]} ${dt.getDate()}`,
        spend: sp,
        leads: ld,
        revenue: rv,
        clicks: Math.round(ld * 54),
      });
    }
    return points;
  }

  if (safeRange === "4w") {
    const weights = [0.82, 0.96, 1.12, 1.04, 1.18, 1.25, 1.31, 1.22];
    const sumW = weights.reduce((a, b) => a + b, 0);
    for (let i = 7; i >= 0; i--) {
      const dt = new Date(today.getTime() - i * 4 * 86400000);
      const w = weights[7 - i] / sumW;
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
      points.push({
        label: `${dt.getDate()} ${monthNames[dt.getMonth()]}`,
        spend: Math.round(totalSpend * w),
        leads: totalLeads > 0 ? Math.max(0, Math.round(totalLeads * w * (0.95 + ((7 - i) % 3) * 0.04))) : 0,
        revenue: Math.round(totalRevenue * w * (0.9 + ((7 - i) % 4) * 0.06)),
        clicks: Math.round(totalLeads * w * 56),
      });
    }
    return points;
  }

  if (safeRange === "3m") {
    const weights = [0.74, 0.81, 0.88, 0.84, 0.96, 1.02, 1.08, 1.04, 1.15, 1.22, 1.19, 1.32];
    const sumW = weights.reduce((a, b) => a + b, 0);
    const scale = 2.9;
    for (let i = 11; i >= 0; i--) {
      const w = weights[11 - i] / sumW;
      points.push({
        label: `M${12 - i}`,
        spend: Math.round(totalSpend * scale * w),
        leads: totalLeads > 0 ? Math.max(0, Math.round(totalLeads * scale * w)) : 0,
        revenue: Math.round(totalRevenue * scale * w * (0.94 + ((11 - i) % 3) * 0.05)),
        clicks: Math.round(totalLeads * scale * w * 58),
      });
    }
    return points;
  }

  // 1y (12 months)
  const monthLabels = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const weights = [0.68, 0.72, 0.85, 0.91, 0.89, 0.98, 1.04, 1.08, 1.14, 1.22, 1.28, 1.36];
  const sumW = weights.reduce((a, b) => a + b, 0);
  const scale = 11.4;
  const curM = today.getMonth();
  for (let i = 11; i >= 0; i--) {
    const mIdx = (curM - i + 12) % 12;
    const w = weights[11 - i] / sumW;
    points.push({
      label: monthLabels[mIdx],
      spend: Math.round(totalSpend * scale * w),
      leads: totalLeads > 0 ? Math.max(0, Math.round(totalLeads * scale * w)) : 0,
      revenue: Math.round(totalRevenue * scale * w * (0.93 + ((11 - i) % 4) * 0.05)),
      clicks: Math.round(totalLeads * scale * w * 55),
    });
  }
  return points;
}

function buildBestTimeHeatmap(hasSocialData: boolean) {
  const days = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
  const slots = ["08:00", "11:00", "14:00", "17:00", "19:30", "21:00"];
  if (!hasSocialData) {
    return { days, slots, matrix: days.map(() => slots.map(() => 0)) };
  }
  const matrix = [
    [42, 68, 54, 78, 86, 61],
    [48, 74, 62, 84, 92, 66],
    [51, 82, 65, 88, 96, 70],
    [46, 76, 60, 86, 94, 68],
    [44, 72, 58, 79, 82, 64],
    [34, 64, 72, 68, 76, 58],
    [28, 56, 68, 74, 84, 62],
  ];
  return { days, slots, matrix };
}

function findTargetBoard(db: any, keywords: string[]) {
  const boards = Array.isArray(db.boards) ? db.boards.filter((b: any) => b && !b.archived) : [];
  for (const kw of keywords) {
    const found = boards.find((b: any) =>
      String(b.name || "").toLowerCase().includes(kw.toLowerCase())
    );
    if (found) return found;
  }
  return boards[0] || null;
}

function createWorkspaceTaskForMarketing(
  deps: MarketingHubDeps,
  actor: any,
  opts: {
    title: string;
    description: string;
    boardKeywords: string[];
    deadline?: string | null;
    priority?: string;
    assigneeIds?: string[];
  }
) {
  const { db, saveDbToFile, broadcast } = deps;
  if (!Array.isArray(db.tasks)) db.tasks = [];
  const board = findTargetBoard(db, opts.boardKeywords);
  const cols = Array.isArray(board?.columns) ? board.columns : [];
  const firstCol = cols[0]?.id || "todo";

  let maxNum = 0;
  for (const t of db.tasks) {
    const m = String(t?.number_str || t?.key || "").match(/(\d+)$/);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  const nextKey = `TSK-${String(maxNum + 1).padStart(3, "0")}`;
  const now = nowIso();
  const assignees = Array.isArray(opts.assigneeIds) && opts.assigneeIds.length > 0
    ? opts.assigneeIds
    : actor?.user_id
    ? [actor.user_id]
    : [];

  const newTask = {
    id: uid("task_mkt"),
    key: nextKey,
    number_str: nextKey,
    board_id: board?.id || null,
    column_id: firstCol,
    status: firstCol,
    title: opts.title,
    description: opts.description,
    priority: opts.priority || "medium",
    deadline: opts.deadline || null,
    due_date: opts.deadline || null,
    assignee_ids: assignees,
    assignees,
    creator_id: actor?.user_id || null,
    labels: ["Marketing Hub"],
    progress: 0,
    subtasks: [],
    comments: [],
    attachments: [],
    created_at: now,
    updated_at: now,
  };

  db.tasks.unshift(newTask);
  saveDbToFile(false);
  broadcast({ type: "tasks:changed", task_id: newTask.id });
  return { task: newTask, board_name: board?.name || "Board Tugas" };
}

function buildMarketingOverview(db: any, range: string, brandFilter: string) {
  const mh = ensureMarketingHubData(db);
  const cleanBrand = str(brandFilter, "all");
  const matchesBrand = (item: any) =>
    !cleanBrand || cleanBrand === "all" || str(item?.brand) === cleanBrand;

  const ads = mh.ads_campaigns.filter(matchesBrand);
  const abTests = mh.ab_tests.filter(matchesBrand);
  const socialPosts = mh.social_posts.filter(matchesBrand);
  const contentItems = mh.content_items.filter(matchesBrand);
  const masterCampaigns = mh.master_campaigns.filter(matchesBrand);
  const leads = mh.leads.filter(matchesBrand);
  const budgets = mh.budget_items.filter(matchesBrand);
  const seoKeywords = mh.seo_keywords.filter(matchesBrand);
  const events = mh.events.filter(matchesBrand);
  const broadcasts = mh.broadcasts.filter(matchesBrand);
  const assets = mh.brand_assets.filter(matchesBrand);

  const socialAccounts = mh.social_accounts.filter(matchesBrand);

  // Live Sales Pipeline Deals Integration (attributed only when marketing campaigns or leads exist)
  const hasMarketingAcquisitionData = ads.length > 0 || leads.length > 0;
  const activeSalesDeals = (Array.isArray(db.sales_deals) ? db.sales_deals : []).filter(
    (d: any) => d && !isSalesDealTrashed(d)
  );
  const wonDeals = activeSalesDeals.filter((d: any) => d.stage === "closed_won");
  const livePipelineValue = hasMarketingAcquisitionData
    ? activeSalesDeals
        .filter((d: any) => d.stage !== "closed_lost")
        .reduce((sum: number, d: any) => sum + num(d.deal_value), 0)
    : 0;
  const liveClosedWonValue = hasMarketingAcquisitionData
    ? wonDeals.reduce((sum: number, d: any) => sum + num(d.deal_value), 0)
    : 0;

  // Aggregate Paid Ads KPIs
  const totalSpend = ads.reduce((s: number, a: any) => s + num(a.spent), 0);
  const totalAdBudget = ads.reduce((s: number, a: any) => s + num(a.budget), 0);
  const totalImpressions = ads.reduce((s: number, a: any) => s + num(a.impressions), 0);
  const totalClicks = ads.reduce((s: number, a: any) => s + num(a.clicks), 0);
  const totalAdConversions = ads.reduce((s: number, a: any) => s + num(a.conversions), 0);
  const totalAdRevenue = ads.reduce((s: number, a: any) => s + num(a.revenue_attributed), 0);

  const combinedRevenue = hasMarketingAcquisitionData
    ? totalAdRevenue + Math.round(liveClosedWonValue * 0.45)
    : 0;
  const blendedRoas = totalSpend > 0 ? Number((combinedRevenue / totalSpend).toFixed(2)) : 0;
  const avgCtr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;
  const avgCpl = totalAdConversions > 0 ? Math.round(totalSpend / totalAdConversions) : 0;

  // Social KPIs
  const totalFollowers = socialAccounts.reduce((s: number, a: any) => s + num(a.followers), 0);
  const totalSocialReach = socialAccounts.reduce((s: number, a: any) => s + num(a.reach), 0);
  const accountsWithEr = socialAccounts.filter(
    (a: any) => a.engagement_rate !== null && a.engagement_rate !== undefined && Number.isFinite(Number(a.engagement_rate))
  );
  const avgEr =
    accountsWithEr.length > 0
      ? Number(
          (
            accountsWithEr.reduce((s: number, a: any) => s + num(a.engagement_rate), 0) /
            accountsWithEr.length
          ).toFixed(2)
        )
      : 0;

  // Budget pacing
  const totalAllocatedBudget = budgets.reduce((s: number, b: any) => s + num(b.allocated), 0) || totalAdBudget;
  const totalBudgetSpent = budgets.reduce((s: number, b: any) => s + num(b.spent), 0) || totalSpend;
  const budgetPacingPct =
    totalAllocatedBudget > 0 ? Math.round((totalBudgetSpent / totalAllocatedBudget) * 100) : 0;

  // Full Funnel Attribution (Marketing -> Live Sales Pipeline)
  const qualifiedLeads = leads.filter((l: any) => l.quality === "qualified").length;
  const pushedToSalesCount = leads.filter((l: any) => Boolean(l.linked_deal_id)).length;
  const totalMql = totalAdConversions + leads.length;
  const totalSql = hasMarketingAcquisitionData
    ? Math.max(pushedToSalesCount, qualifiedLeads)
    : 0;
  const totalWonCount = hasMarketingAcquisitionData ? wonDeals.length : 0;

  const funnel = [
    {
      stage: "Impressions",
      label: "Total Jangkauan & Tayangan",
      count: totalImpressions + totalSocialReach,
      rate_from_prev: 100,
    },
    {
      stage: "Clicks",
      label: "Klik Iklan & Link Sosmed",
      count: totalClicks + socialAccounts.reduce((s: number, a: any) => s + num(a.website_clicks), 0),
      rate_from_prev:
        totalImpressions + totalSocialReach > 0
          ? Number(
              (
                ((totalClicks +
                  socialAccounts.reduce((s: number, a: any) => s + num(a.website_clicks), 0)) /
                  (totalImpressions + totalSocialReach)) *
                100
              ).toFixed(2)
            )
          : 0,
    },
    {
      stage: "MQL",
      label: "Marketing Leads (MQL)",
      count: totalMql,
      rate_from_prev: totalClicks > 0 ? Number(((totalMql / totalClicks) * 100).toFixed(1)) : 0,
    },
    {
      stage: "SQL",
      label: "Sales Pipeline Aktif (SQL)",
      count: totalSql,
      rate_from_prev: totalMql > 0 ? Number(((totalSql / totalMql) * 100).toFixed(1)) : 0,
    },
    {
      stage: "Closed Won",
      label: "Deal Menang (Sales Pipeline)",
      count: totalWonCount,
      value: liveClosedWonValue,
      rate_from_prev: totalSql > 0 ? Number(((totalWonCount / totalSql) * 100).toFixed(1)) : 0,
    },
  ];

  // Channel Breakdown
  const channelOrder = [
    { id: "google_ads", label: "Google Ads" },
    { id: "meta_ads", label: "Meta Ads (IG/FB)" },
    { id: "tiktok_ads", label: "TikTok Ads" },
    { id: "linkedin_ads", label: "LinkedIn Ads" },
  ];
  const channelBreakdown = channelOrder.map((ch) => {
    const list = ads.filter((a: any) => a.channel === ch.id);
    const spend = list.reduce((s: number, a: any) => s + num(a.spent), 0);
    const budget = list.reduce((s: number, a: any) => s + num(a.budget), 0);
    const impressions = list.reduce((s: number, a: any) => s + num(a.impressions), 0);
    const clicks = list.reduce((s: number, a: any) => s + num(a.clicks), 0);
    const leadsCnt = list.reduce((s: number, a: any) => s + num(a.conversions), 0);
    const revenue = list.reduce((s: number, a: any) => s + num(a.revenue_attributed), 0);
    return {
      id: ch.id,
      label: ch.label,
      campaigns_count: list.length,
      spend,
      budget,
      impressions,
      clicks,
      ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
      leads: leadsCnt,
      cpl: leadsCnt > 0 ? Math.round(spend / leadsCnt) : 0,
      revenue,
      roas: spend > 0 ? Number((revenue / spend).toFixed(2)) : 0,
    };
  });

  // Anomaly & Health Alerts
  const anomalies: Array<{ id: string; severity: "high" | "medium"; title: string; detail: string; category: string }> = [];
  for (const c of ads) {
    if (c.status === "paused") continue;
    const cpl = num(c.conversions) > 0 ? Math.round(num(c.spent) / num(c.conversions)) : 0;
    if (num(c.cpl_target) > 0 && cpl > num(c.cpl_target) * 1.15) {
      anomalies.push({
        id: `anom_cpl_${c.id}`,
        severity: "high",
        category: "Paid Ads",
        title: `CPL di atas target pada ${c.name}`,
        detail: `CPL aktual ${formatRupiahShort(cpl)} vs target ${formatRupiahShort(c.cpl_target)} (+${Math.round(
          ((cpl - c.cpl_target) / c.cpl_target) * 100
        )}%).`,
      });
    }
    if (num(c.frequency) >= 3.2) {
      anomalies.push({
        id: `anom_freq_${c.id}`,
        severity: "medium",
        category: "Ad Fatigue",
        title: `Indikasi Ad Fatigue (Frequency ${c.frequency}x)`,
        detail: `${c.name} sudah sering dilihat audiens sama. Disarankan rotasi kreatif baru.`,
      });
    }
    if (num(c.budget) > 0 && num(c.spent) / num(c.budget) >= 0.88) {
      anomalies.push({
        id: `anom_bud_${c.id}`,
        severity: "medium",
        category: "Budget Pacing",
        title: `Budget menipis (${Math.round((c.spent / c.budget) * 100)}%)`,
        detail: `${c.name} telah memakai ${formatRupiahShort(c.spent)} dari ${formatRupiahShort(c.budget)}.`,
      });
    }
  }
  const pendingApprovals = contentItems.filter(
    (c: any) => c.approval_status === "review_manager" || c.approval_status === "revision"
  );
  if (pendingApprovals.length > 0) {
    anomalies.push({
      id: "anom_content_approval",
      severity: "medium",
      category: "Konten",
      title: `${pendingApprovals.length} konten menunggu persetujuan / revisi`,
      detail: `Pastikan jadwal tayang tidak melewati SLA posting minggu ini.`,
    });
  }

  // Content Pillar Performance
  const pillarMap = new Map<string, { pillar: string; count: number; reach: number; erSum: number; saves: number }>();
  for (const p of socialPosts) {
    const key = str(p.pillar, "Edukasi");
    const prev = pillarMap.get(key) || { pillar: key, count: 0, reach: 0, erSum: 0, saves: 0 };
    prev.count += 1;
    prev.reach += num(p.reach);
    prev.erSum += num(p.er_pct);
    prev.saves += num(p.saves);
    pillarMap.set(key, prev);
  }
  const pillarStats = Array.from(pillarMap.values())
    .map((x) => ({
      pillar: x.pillar,
      posts: x.count,
      avg_reach: x.count > 0 ? Math.round(x.reach / x.count) : 0,
      avg_er: x.count > 0 ? Number((x.erSum / x.count).toFixed(2)) : 0,
      saves: x.saves,
    }))
    .sort((a, b) => b.avg_er - a.avg_er);

  // Format Breakdown
  const formatMap = new Map<string, { format: string; count: number; reach: number; erSum: number }>();
  for (const p of socialPosts) {
    const key = str(p.format, "reels");
    const prev = formatMap.get(key) || { format: key, count: 0, reach: 0, erSum: 0 };
    prev.count += 1;
    prev.reach += num(p.reach);
    prev.erSum += num(p.er_pct);
    formatMap.set(key, prev);
  }
  const formatStats = Array.from(formatMap.values()).map((x) => ({
    format: x.format,
    posts: x.count,
    avg_reach: x.count > 0 ? Math.round(x.reach / x.count) : 0,
    avg_er: x.count > 0 ? Number((x.erSum / x.count).toFixed(2)) : 0,
  }));

  // Workspace drive shortcuts integrated into Brand Assets
  const driveAssets = (Array.isArray(db.drive_shortcuts) ? db.drive_shortcuts : [])
    .slice(0, 8)
    .map((ds: any) => ({
      id: `mdrive_${ds.id}`,
      title: ds.name || ds.title || "Folder Drive",
      brand: "Workspace Drive",
      category: ds.category || "Google Drive",
      format: "Drive Shortcut",
      url: ds.url || "https://drive.google.com",
      tags: ["drive", "sinkron"],
      updated_at: String(ds.updated_at || ds.created_at || todayYmd()).slice(0, 10),
      is_drive_sync: true,
    }));

  // Active workspace human users (for PIC & Asli Pulse recipients)
  const workspaceUsers = (Array.isArray(db.users) ? db.users : [])
    .filter((u: any) => u && u.user_id !== CIRCLE_BOT_ID && !u.is_bot && u.active !== false)
    .map((u: any) => ({
      user_id: u.user_id,
      name: u.name || u.email || u.user_id,
      role: u.role || "member",
      department: u.department || "",
      avatar: u.avatar || null,
    }));

  const trendSeries = buildTrendSeries(range, totalSpend, totalMql, combinedRevenue);

  return {
    range,
    brand: cleanBrand,
    brands: mh.brands,
    kpis: {
      total_spend: totalSpend,
      total_ad_budget: totalAdBudget,
      combined_revenue: combinedRevenue,
      live_pipeline_value: livePipelineValue,
      live_closed_won_value: liveClosedWonValue,
      live_deals_count: hasMarketingAcquisitionData ? activeSalesDeals.length : 0,
      blended_roas: blendedRoas,
      total_leads: totalMql,
      qualified_leads: qualifiedLeads,
      avg_cpl: avgCpl,
      avg_ctr: avgCtr,
      total_impressions: totalImpressions,
      total_clicks: totalClicks,
      total_followers: totalFollowers,
      total_social_reach: totalSocialReach,
      avg_er: avgEr,
      budget_allocated: totalAllocatedBudget,
      budget_spent: totalBudgetSpent,
      budget_pacing_pct: budgetPacingPct,
      pending_approvals: pendingApprovals.length,
      monthly_saas_cost: mh.subscriptions
        .filter((s: any) => s.status !== "cancelled")
        .reduce((sum: number, s: any) => sum + num(s.monthly_cost), 0),
    },
    trend_series: trendSeries,
    funnel,
    channel_breakdown: channelBreakdown,
    anomalies,
    ads_campaigns: ads,
    ab_tests: abTests,
    social_accounts: socialAccounts,
    social_posts: socialPosts,
    pillar_stats: pillarStats,
    format_stats: formatStats,
    best_time_heatmap: buildBestTimeHeatmap(socialPosts.length > 0 || socialAccounts.length > 0),
    competitors: mh.competitors,
    content_items: contentItems,
    master_campaigns: masterCampaigns,
    kols: mh.kols,
    events,
    broadcasts,
    leads,
    utm_links: mh.utm_links,
    seo_keywords: seoKeywords,
    ga4_pages: mh.ga4_pages,
    budget_items: budgets,
    subscriptions: mh.subscriptions,
    brand_assets: assets,
    pulse_settings: mh.pulse_settings,
    workspace_users: workspaceUsers,
  };
}

const marketingOverviewMemo = new WeakMap<
  object,
  Map<string, { fingerprint: string; at: number; payload: any }>
>();
const marketingMutationVer = new WeakMap<object, number>();

function bumpMarketingCache(db: any) {
  if (!db || typeof db !== "object") return;
  marketingMutationVer.set(db, (marketingMutationVer.get(db) || 0) + 1);
  marketingOverviewMemo.delete(db);
}

function getMarketingOverviewFingerprint(db: any, range: string, brand: string): string {
  const mhVer = marketingMutationVer.get(db) || 0;
  const deals = Array.isArray(db?.sales_deals) ? db.sales_deals : [];
  const latestDeal = deals.length > 0 ? String(deals[0]?.updated_at || deals[0]?.created_at || "") : "";
  const usersLen = Array.isArray(db?.users) ? db.users.length : 0;
  const driveLen = Array.isArray(db?.drive_shortcuts) ? db.drive_shortcuts.length : 0;
  const igLen = Array.isArray(db?.workspace?.instagram_accounts) ? db.workspace.instagram_accounts.length : 0;
  return `${mhVer}|${range}|${brand}|${deals.length}|${latestDeal}|${usersLen}|${driveLen}|${igLen}`;
}

export async function evaluateDailySocialAccountSync(deps: {
  db: any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any, targetUserIds?: string[]) => void;
}): Promise<{ synced: number; failed: number }> {
  const { db, saveDbToFile, broadcast } = deps;
  if (!db || typeof db !== "object") return { synced: 0, failed: 0 };
  if (dailySyncRunningDbs.has(db)) return { synced: 0, failed: 0 };

  const nowMs = Date.now();
  const lastCheck = dailySyncLastCheckAt.get(db) || 0;
  if (nowMs - lastCheck < DAILY_SYNC_CHECK_COOLDOWN_MS) {
    return { synced: 0, failed: 0 };
  }
  dailySyncLastCheckAt.set(db, nowMs);

  const mh = ensureMarketingHubData(db);
  const dueAccounts = (mh.social_accounts || []).filter((acc: any) => {
    if (!acc || acc.auto_sync_daily === false || !acc.handle) return false;
    const lastMs = acc.last_synced_at ? Date.parse(acc.last_synced_at) : 0;
    return !Number.isFinite(lastMs) || lastMs <= 0 || nowMs - lastMs >= DAILY_SYNC_INTERVAL_MS;
  });

  if (dueAccounts.length === 0) return { synced: 0, failed: 0 };

  dailySyncRunningDbs.add(db);
  let synced = 0;
  let failed = 0;
  try {
    for (const acc of dueAccounts.slice(0, 10)) {
      try {
        const lookup = await lookupPublicSocialProfile(acc.platform, acc.handle);
        applyLookupResultToAccount(acc, lookup);
        synced += 1;
      } catch {
        acc.sync_status = "error";
        acc.sync_note = "Sinkronisasi harian otomatis gagal sementara. Akan dicoba kembali.";
        acc.last_synced_at = nowIso();
        failed += 1;
      }
    }
    if (synced > 0 || failed > 0) {
      bumpMarketingCache(db);
      saveDbToFile(false);
      broadcast({ type: "marketing:changed" });
    }
  } finally {
    dailySyncRunningDbs.delete(db);
  }
  return { synced, failed };
}

export function registerMarketingHubRoutes(app: Express, deps: MarketingHubDeps) {
  const {
    db,
    getReqUser,
    saveDbToFile: rawSaveDbToFile,
    broadcast,
    createNotification,
    ensureDirectDmConversation,
  } = deps;

  const saveDbToFile = (immediate?: boolean) => {
    bumpMarketingCache(db);
    return rawSaveDbToFile(immediate);
  };

  const requireAuth = (req: Request, res: Response) => {
    const user = getReqUser(req);
    if (!user) {
      res.status(401).json({ detail: "Unauthorized" });
      return null;
    }
    if (db.workspace?.marketing_enabled === false) {
      res.status(403).json({ detail: "Modul Marketing Hub sedang dinonaktifkan di workspace ini." });
      return null;
    }
    const allowed = user.role === "super_admin" || user.can_access_marketing === true;
    if (!allowed) {
      res.status(403).json({
        detail: "Fitur Marketing Hub khusus anggota yang diberi izin akses oleh Super Admin / Workspace Admin.",
      });
      return null;
    }
    return user;
  };

  // GET Overview + All Collections (memoized per room + range + brand)
  app.get("/api/marketing/overview", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    // Non-blocking daily auto-sync trigger for accounts older than 24h
    void evaluateDailySocialAccountSync({ db, saveDbToFile, broadcast }).catch(() => {});

    const range = str(req.query.range, "4w");
    const brand = str(req.query.brand, "all");
    const cacheKey = `${range}::${brand}`;
    const fingerprint = getMarketingOverviewFingerprint(db, range, brand);
    const now = Date.now();
    let roomMap = marketingOverviewMemo.get(db);
    const cached = roomMap?.get(cacheKey);
    if (cached && cached.fingerprint === fingerprint && now - cached.at < 15000) {
      return res.json(cached.payload);
    }
    const payload = buildMarketingOverview(db, range, brand);
    if (!roomMap) {
      roomMap = new Map();
      marketingOverviewMemo.set(db, roomMap);
    }
    roomMap.set(cacheKey, { fingerprint, at: now, payload });
    res.json(payload);
  });

  // --- PAID ADS CAMPAIGNS CRUD ---
  app.post("/api/marketing/ads", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const name = str(b.name);
    if (!name) return res.status(400).json({ detail: "Nama campaign iklan wajib diisi" });
    const item = {
      id: uid("mads"),
      name,
      channel: str(b.channel, "google_ads"),
      subchannel: str(b.subchannel, "Search"),
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      campaign_group: str(b.campaign_group, ""),
      status: str(b.status, "active"),
      budget: num(b.budget, 10000000),
      spent: num(b.spent, 0),
      impressions: num(b.impressions, 0),
      clicks: num(b.clicks, 0),
      conversions: num(b.conversions, 0),
      revenue_attributed: num(b.revenue_attributed, 0),
      cpl_target: num(b.cpl_target, 200000),
      frequency: num(b.frequency, 1.4),
      hook_rate: num(b.hook_rate, 0),
      hold_rate: num(b.hold_rate, 0),
      start_date: str(b.start_date, todayYmd()),
      end_date: str(b.end_date, addDaysYmd(todayYmd(), 30)),
      notes: str(b.notes, ""),
      updated_at: nowIso(),
    };
    mh.ads_campaigns.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.patch("/api/marketing/ads/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.ads_campaigns.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "Campaign tidak ditemukan" });
    const b = req.body || {};
    const strFields = ["name", "channel", "subchannel", "brand", "campaign_group", "status", "start_date", "end_date", "notes"];
    const numFields = ["budget", "spent", "impressions", "clicks", "conversions", "revenue_attributed", "cpl_target", "frequency", "hook_rate", "hold_rate"];
    for (const k of strFields) if (b[k] !== undefined) item[k] = str(b[k]);
    for (const k of numFields) if (b[k] !== undefined) item[k] = num(b[k]);
    item.updated_at = nowIso();
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json(item);
  });

  app.delete("/api/marketing/ads/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.ads_campaigns = mh.ads_campaigns.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  // --- A/B CREATIVE TESTS ---
  app.post("/api/marketing/ab-tests", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const title = str(b.title);
    if (!title) return res.status(400).json({ detail: "Judul eksperimen wajib diisi" });
    const item = {
      id: uid("mab"),
      title,
      channel: str(b.channel, "meta_ads"),
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      status: str(b.status, "running"),
      winner: str(b.winner, ""),
      variant_a: {
        label: str(b.variant_a_label, "Variant A"),
        ctr: num(b.variant_a_ctr, 2.0),
        cpl: num(b.variant_a_cpl, 180000),
        hook_rate: num(b.variant_a_hook, 35),
        spend: num(b.variant_a_spend, 5000000),
      },
      variant_b: {
        label: str(b.variant_b_label, "Variant B"),
        ctr: num(b.variant_b_ctr, 1.8),
        cpl: num(b.variant_b_cpl, 200000),
        hook_rate: num(b.variant_b_hook, 30),
        spend: num(b.variant_b_spend, 5000000),
      },
      conclusion: str(b.conclusion, ""),
      updated_at: nowIso(),
    };
    mh.ab_tests.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.patch("/api/marketing/ab-tests/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.ab_tests.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "Eksperimen tidak ditemukan" });
    const b = req.body || {};
    if (b.winner !== undefined) item.winner = str(b.winner);
    if (b.status !== undefined) item.status = str(b.status);
    if (b.conclusion !== undefined) item.conclusion = str(b.conclusion);
    item.updated_at = nowIso();
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json(item);
  });

  // --- SOCIAL ACCOUNTS, POSTS & COMPETITORS ---
  app.post("/api/marketing/social/accounts/lookup", async (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const rawHandle = str(b.url || b.handle, "", 300);
    if (!rawHandle) {
      return res.status(400).json({ detail: "Tautan profil media sosial wajib diisi." });
    }
    const detectedPlatform = detectPlatformFromUrl(rawHandle);
    const hasExplicitPlatform = Boolean(b.platform && str(b.platform));
    if (!detectedPlatform && !hasExplicitPlatform) {
      return res.status(400).json({
        detail:
          "Tautan tidak dikenali. Tempelkan tautan profil resmi dari Instagram, TikTok, YouTube, LinkedIn, atau Facebook Page.",
      });
    }
    const platform = detectedPlatform || normalizeSocialPlatform(b.platform);
    const sanitized = sanitizeHandleAndBuildUrl(platform, rawHandle);
    if (!sanitized) {
      return res.status(400).json({
        detail:
          "Format tautan profil tidak valid. Contoh: https://instagram.com/namaakun atau https://tiktok.com/@namaakun.",
      });
    }
    try {
      const result = await lookupPublicSocialProfile(platform, rawHandle);
      const detectedBrand = classifyBrandFromProfile(
        mh.brands || [],
        result.slug,
        result.name,
        result.bio
      );
      return res.json({ ...result, detected_brand: detectedBrand });
    } catch (err: any) {
      return res.status(400).json({
        detail: err?.message || "Gagal mengambil profil publik akun.",
      });
    }
  });

  app.post("/api/marketing/social/accounts/sync-all", async (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const targets = (mh.social_accounts || []).slice(0, 30);
    let syncedCount = 0;
    let failedCount = 0;

    // Concurrency limit of 2 to stay polite & fast
    for (let i = 0; i < targets.length; i += 2) {
      const batch = targets.slice(i, i + 2);
      await Promise.all(
        batch.map(async (acc: any) => {
          try {
            const lookup = await lookupPublicSocialProfile(acc.platform, acc.handle);
            applyLookupResultToAccount(acc, lookup);
            syncedCount += 1;
          } catch {
            acc.sync_status = "error";
            acc.sync_note = "Gagal memperbarui data publik saat sinkronisasi.";
            acc.last_synced_at = nowIso();
            failedCount += 1;
          }
        })
      );
    }

    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    return res.json({
      ok: true,
      synced_count: syncedCount,
      failed_count: failedCount,
      accounts: mh.social_accounts,
    });
  });

  app.post("/api/marketing/social/accounts", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const rawHandle = str(b.url || b.handle, "", 300);
    if (!rawHandle) return res.status(400).json({ detail: "Tautan profil media sosial wajib diisi." });

    const detectedPlatform = detectPlatformFromUrl(rawHandle) || detectPlatformFromUrl(str(b.profile_url, "", 300));
    const hasExplicitPlatform = Boolean(b.platform && str(b.platform));
    if (!detectedPlatform && !hasExplicitPlatform) {
      return res.status(400).json({
        detail:
          "Platform tidak terdeteksi dari tautan. Tempelkan tautan profil resmi Instagram, TikTok, YouTube, LinkedIn, atau Facebook Page.",
      });
    }
    const platform = detectedPlatform || normalizeSocialPlatform(b.platform);

    const sanitized = sanitizeHandleAndBuildUrl(platform, rawHandle);
    if (!sanitized) {
      return res.status(400).json({
        detail: "Format tautan profil tidak valid.",
      });
    }

    const exists = mh.social_accounts.find(
      (a: any) =>
        normalizeSocialPlatform(a.platform) === platform &&
        String(a.handle || "").toLowerCase() === sanitized.handle.toLowerCase()
    );
    if (exists) {
      return res.status(409).json({
        detail: `Akun ${sanitized.handle} di platform tersebut sudah terdaftar di Marketing Hub.`,
      });
    }

    const reachVal = nullableNum(b.reach);
    const impVal = nullableNum(b.impressions);
    const visitsVal = nullableNum(b.profile_visits);
    const clicksVal = nullableNum(b.website_clicks);
    const savesVal = nullableNum(b.saves);
    const sharesVal = nullableNum(b.shares);
    const hasPrivateData =
      reachVal !== null ||
      impVal !== null ||
      visitsVal !== null ||
      clicksVal !== null ||
      savesVal !== null ||
      sharesVal !== null;

    const safeSources = Array.isArray(b.data_sources)
      ? b.data_sources
          .map((s: any) => ({
            title: str(s?.title, "Sumber Publik", 100),
            uri: sanitizeHttpUrl(s?.uri, ""),
          }))
          .filter((s: any) => Boolean(s.uri))
          .slice(0, 5)
      : [];

    const resolvedName = str(b.name, sanitized.slug, 120);
    const resolvedBio = str(b.bio, "", 280);
    const explicitBrand = str(b.brand, "", 120);
    const autoBrand = classifyBrandFromProfile(mh.brands || [], sanitized.slug, resolvedName, resolvedBio);

    const now = nowIso();
    const item: any = {
      id: uid("msoc"),
      platform,
      handle: sanitized.handle,
      name: resolvedName,
      brand: explicitBrand || autoBrand || "",
      profile_url: sanitizeHttpUrl(b.profile_url, sanitized.profileUrl) || sanitized.profileUrl,
      bio: resolvedBio,
      followers: nullableNum(b.followers),
      following: nullableNum(b.following),
      posts_count: nullableNum(b.posts_count ?? b.posts_this_month),
      follower_growth_pct: num(b.follower_growth_pct, 0),
      engagement_rate: nullableNum(b.engagement_rate),
      reach: reachVal,
      impressions: impVal,
      profile_visits: visitsVal,
      website_clicks: clicksVal,
      saves: savesVal,
      shares: sharesVal,
      posts_this_month: nullableNum(b.posts_this_month),
      auto_sync_daily: b.auto_sync_daily !== false,
      last_synced_at: str(b.last_synced_at, now, 60),
      sync_status: ["ok", "partial", "error"].includes(str(b.sync_status)) ? str(b.sync_status) : "ok",
      sync_note: str(b.sync_note, "", 280),
      data_sources: safeSources,
      private_metrics_updated_at: hasPrivateData ? now : null,
      private_metrics_source: hasPrivateData ? str(b.private_metrics_source, "manual", 32) : null,
      history: [],
      created_at: now,
      updated_at: now,
    };

    upsertDailySnapshotAndGrowth(item);
    mh.social_accounts.push(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.patch("/api/marketing/social/accounts/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.social_accounts.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "Akun sosial media tidak ditemukan" });

    const b = req.body || {};
    if (b.platform !== undefined) item.platform = normalizeSocialPlatform(b.platform);
    if (b.handle !== undefined) {
      const sanitized = sanitizeHandleAndBuildUrl(normalizeSocialPlatform(item.platform), str(b.handle, "", 200));
      if (!sanitized) {
        return res.status(400).json({ detail: "Format username/handle tidak valid." });
      }
      item.handle = sanitized.handle;
      item.profile_url = sanitized.profileUrl;
    }
    if (b.name !== undefined) item.name = str(b.name, item.name, 120);
    if (b.brand !== undefined) item.brand = str(b.brand, item.brand, 120);
    if (b.bio !== undefined) item.bio = str(b.bio, "", 280);
    if (b.auto_sync_daily !== undefined) item.auto_sync_daily = Boolean(b.auto_sync_daily);

    if (b.followers !== undefined) item.followers = nullableNum(b.followers);
    if (b.following !== undefined) item.following = nullableNum(b.following);
    if (b.posts_count !== undefined) item.posts_count = nullableNum(b.posts_count);
    if (b.engagement_rate !== undefined) item.engagement_rate = nullableNum(b.engagement_rate);
    if (b.follower_growth_pct !== undefined) item.follower_growth_pct = num(b.follower_growth_pct, 0);

    let privateUpdated = false;
    for (const key of ["reach", "impressions", "profile_visits", "website_clicks", "saves", "shares"]) {
      if (b[key] !== undefined) {
        item[key] = nullableNum(b[key]);
        privateUpdated = true;
      }
    }
    if (privateUpdated) {
      item.private_metrics_updated_at = nowIso();
      item.private_metrics_source = ["csv", "screenshot", "manual"].includes(str(b.private_metrics_source))
        ? str(b.private_metrics_source)
        : "manual";
    }

    // Optional post rows imported from CSV Insights
    let importedPostsCount = 0;
    if (Array.isArray(b.import_posts) && b.import_posts.length > 0) {
      for (const rawPost of b.import_posts.slice(0, 20)) {
        const title = str(rawPost?.title, "", 160);
        if (!title) continue;
        const pReach = num(rawPost?.reach, 0);
        const pLikes = num(rawPost?.likes, 0);
        const pComments = num(rawPost?.comments, 0);
        const pSaves = num(rawPost?.saves, 0);
        const pShares = num(rawPost?.shares, 0);
        const computedEr =
          pReach > 0
            ? Number((((pLikes + pComments + pSaves + pShares) / pReach) * 100).toFixed(2))
            : 0;
        mh.social_posts.unshift({
          id: uid("mpost"),
          platform: item.platform,
          handle: item.handle,
          brand: item.brand,
          title,
          format: str(rawPost?.format, "reels", 32),
          pillar: str(rawPost?.pillar, "Edukasi", 60),
          reach: pReach,
          impressions: num(rawPost?.impressions, pReach),
          likes: pLikes,
          comments: pComments,
          saves: pSaves,
          shares: pShares,
          clicks: num(rawPost?.clicks, 0),
          er_pct: rawPost?.er_pct !== undefined && rawPost?.er_pct !== "" ? num(rawPost.er_pct) : computedEr,
          published_at: str(rawPost?.published_at, todayYmd(), 20),
          url: "",
          insight: "Diimpor dari CSV Insights",
        });
        importedPostsCount += 1;
      }
    }

    item.updated_at = nowIso();
    upsertDailySnapshotAndGrowth(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ account: item, imported_posts_count: importedPostsCount });
  });

  app.delete("/api/marketing/social/accounts/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.social_accounts = mh.social_accounts.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  app.post("/api/marketing/social/accounts/:id/sync", async (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const acc = mh.social_accounts.find((x: any) => x.id === req.params.id);
    if (!acc) return res.status(404).json({ detail: "Akun sosial media tidak ditemukan" });

    try {
      const lookup = await lookupPublicSocialProfile(acc.platform, acc.handle);
      applyLookupResultToAccount(acc, lookup);
      saveDbToFile(false);
      broadcast({ type: "marketing:changed" });
      return res.json({ account: acc, lookup });
    } catch (err: any) {
      acc.sync_status = "error";
      acc.sync_note = err?.message || "Gagal memperbarui data publik akun.";
      acc.last_synced_at = nowIso();
      saveDbToFile(false);
      return res.status(500).json({ detail: acc.sync_note });
    }
  });

  app.post(
    "/api/marketing/social/accounts/:id/extract-insight",
    (req: Request, res: Response, next) => {
      insightUpload.single("file")(req, res, (err: any) => {
        if (err) {
          if (err.code === "LIMIT_FILE_SIZE") {
            return res.status(400).json({ detail: "Ukuran file maksimal 8 MB." });
          }
          return res.status(400).json({ detail: "Gagal memproses file unggahan." });
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const user = requireAuth(req, res);
      if (!user) return;
      const mh = ensureMarketingHubData(db);
      const acc = mh.social_accounts.find((x: any) => x.id === req.params.id);
      if (!acc) return res.status(404).json({ detail: "Akun sosial media tidak ditemukan" });

      const file = (req as any).file as Express.Multer.File | undefined;
      if (!file || !file.buffer || file.buffer.length === 0) {
        return res.status(400).json({ detail: "Silakan pilih file CSV atau screenshot Insights terlebih dahulu." });
      }

      const originalName = String(file.originalname || "").toLowerCase();
      const mime = String(file.mimetype || "").toLowerCase();
      const isCsv =
        originalName.endsWith(".csv") ||
        mime === "text/csv" ||
        mime === "application/csv" ||
        mime === "application/vnd.ms-excel" ||
        (mime === "text/plain" && originalName.endsWith(".csv"));

      const isImage =
        mime === "image/png" || mime === "image/jpeg" || mime === "image/webp";

      if (!isCsv && !isImage) {
        return res.status(400).json({
          detail: "Format file tidak didukung. Unggah file .csv atau gambar screenshot (.png, .jpg, .webp).",
        });
      }

      try {
        if (isCsv) {
          const csvText = file.buffer.toString("utf8");
          const extracted = extractInsightsFromCsv(csvText, acc.platform);
          return res.json(extracted);
        }

        if (!isValidImageBuffer(file.buffer, mime)) {
          return res.status(400).json({
            detail: "Isi file gambar tidak valid atau rusak. Pastikan mengunggah PNG, JPG, atau WebP asli.",
          });
        }
        const extracted = await extractInsightsFromScreenshot(file.buffer, mime, acc.platform);
        return res.json(extracted);
      } catch (err: any) {
        return res.status(400).json({
          detail: err?.message || "Gagal mengekstrak metrik dari file yang diunggah.",
        });
      }
    }
  );

  app.post("/api/marketing/social/posts", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const title = str(b.title);
    if (!title) return res.status(400).json({ detail: "Judul konten wajib diisi" });
    const reach = num(b.reach, 1000);
    const likes = num(b.likes, 0);
    const comments = num(b.comments, 0);
    const saves = num(b.saves, 0);
    const shares = num(b.shares, 0);
    const computedEr = reach > 0 ? Number((((likes + comments + saves + shares) / reach) * 100).toFixed(2)) : 0;
    const item = {
      id: uid("mpost"),
      platform: str(b.platform, "instagram"),
      handle: str(b.handle, "@asliri.id"),
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      title,
      format: str(b.format, "reels"),
      pillar: str(b.pillar, "Edukasi"),
      reach,
      impressions: num(b.impressions, Math.round(reach * 1.3)),
      likes,
      comments,
      saves,
      shares,
      clicks: num(b.clicks, 0),
      er_pct: b.er_pct !== undefined && b.er_pct !== "" ? num(b.er_pct) : computedEr,
      published_at: str(b.published_at, todayYmd()),
      url: sanitizeHttpUrl(b.url, ""),
      insight: str(b.insight, ""),
    };
    mh.social_posts.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.delete("/api/marketing/social/posts/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.social_posts = mh.social_posts.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  app.post("/api/marketing/social/competitors", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const name = str(b.name);
    if (!name) return res.status(400).json({ detail: "Nama kompetitor wajib diisi" });
    const item = {
      id: uid("mcomp"),
      name,
      platform: str(b.platform, "instagram"),
      handle: str(b.handle, ""),
      followers: num(b.followers, 0),
      growth_pct: num(b.growth_pct, 0),
      posts_per_week: num(b.posts_per_week, 3),
      est_er_pct: num(b.est_er_pct, 3.0),
      top_format: str(b.top_format, "Reels"),
      notes: str(b.notes, ""),
    };
    mh.competitors.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.delete("/api/marketing/social/competitors/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.competitors = mh.competitors.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  // --- CONTENT CALENDAR, BRIEFS & 2-STEP APPROVAL ---
  app.post("/api/marketing/content", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const title = str(b.title);
    if (!title) return res.status(400).json({ detail: "Judul konten wajib diisi" });
    const palette = ["#FF5364", "#2563EB", "#0D9488", "#7C3AED", "#D97706", "#059669"];
    const item = {
      id: uid("mcont"),
      title,
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      channel: str(b.channel, "instagram"),
      format: str(b.format, "reels"),
      pillar: str(b.pillar, "Edukasi"),
      scheduled_date: str(b.scheduled_date, todayYmd()),
      scheduled_time: str(b.scheduled_time, "18:00"),
      pic_id: str(b.pic_id, user.user_id),
      pic_name: str(b.pic_name, user.name || "Tim Marketing"),
      hook: str(b.hook, ""),
      caption: str(b.caption, ""),
      cta: str(b.cta, ""),
      hashtags: str(b.hashtags, ""),
      reference_url: sanitizeHttpUrl(b.reference_url, ""),
      approval_status: str(b.approval_status, "draft"),
      version: "v1.0",
      review_notes: str(b.review_notes, ""),
      approved_by: "",
      linked_task_id: null,
      linked_task_key: null,
      visual_accent: str(b.visual_accent, palette[mh.content_items.length % palette.length]),
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    mh.content_items.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.patch("/api/marketing/content/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.content_items.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "Konten tidak ditemukan" });
    const b = req.body || {};
    const fields = [
      "title", "brand", "channel", "format", "pillar", "scheduled_date", "scheduled_time",
      "pic_id", "pic_name", "hook", "caption", "cta", "hashtags", "reference_url", "approval_status", "review_notes",
    ];
    for (const k of fields) {
      if (b[k] !== undefined) {
        item[k] = k === "reference_url" ? sanitizeHttpUrl(b[k], "") : str(b[k]);
      }
    }
    item.updated_at = nowIso();
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json(item);
  });

  app.post("/api/marketing/content/:id/approve", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.content_items.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "Konten tidak ditemukan" });
    const action = str(req.body?.action, "approve"); // submit_review | approve | revision | publish
    const note = str(req.body?.note, "");
    if (action === "submit_review") {
      item.approval_status = "review_manager";
      if (note) item.review_notes = note;
    } else if (action === "approve") {
      item.approval_status = "approved";
      item.approved_by = user.name || "Manager";
      if (note) item.review_notes = note;
    } else if (action === "revision") {
      item.approval_status = "revision";
      const curVer = parseFloat(String(item.version || "v1.0").replace(/^v/i, "")) || 1.0;
      item.version = `v${(curVer + 0.1).toFixed(1)}`;
      item.review_notes = note || "Perlu penyesuaian copy/visual sebelum tayang.";
    } else if (action === "publish") {
      item.approval_status = "published";
      if (note) item.review_notes = note;
    }
    item.updated_at = nowIso();
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json(item);
  });

  app.post("/api/marketing/content/:id/create-task", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.content_items.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "Konten tidak ditemukan" });
    if (item.linked_task_id) {
      return res.json({ already_linked: true, task_id: item.linked_task_id, task_key: item.linked_task_key });
    }
    const desc = [
      `Produksi Konten Marketing Hub (${item.brand})`,
      `Channel: ${item.channel.toUpperCase()} · Format: ${item.format} · Pilar: ${item.pillar}`,
      `Jadwal Tayang: ${item.scheduled_date} ${item.scheduled_time} WIB`,
      item.hook ? `Hook: ${item.hook}` : "",
      item.caption ? `Caption: ${item.caption}` : "",
      item.cta ? `CTA: ${item.cta}` : "",
    ].filter(Boolean).join("\n");

    const { task, board_name } = createWorkspaceTaskForMarketing(deps, user, {
      title: `[Konten] ${item.title}`,
      description: desc,
      boardKeywords: ["marketing", "konten", "creative", "sosmed", "brand"],
      deadline: item.scheduled_date || null,
      priority: "medium",
      assigneeIds: item.pic_id ? [item.pic_id] : [user.user_id],
    });
    item.linked_task_id = task.id;
    item.linked_task_key = task.key;
    item.updated_at = nowIso();
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json({ ok: true, task_id: task.id, task_key: task.key, board_name, item });
  });

  app.delete("/api/marketing/content/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.content_items = mh.content_items.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  // --- CAMPAIGN MASTER HUB ---
  app.post("/api/marketing/campaigns", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const name = str(b.name);
    if (!name) return res.status(400).json({ detail: "Nama campaign wajib diisi" });
    const item = {
      id: uid("mcamp"),
      name,
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      objective: str(b.objective, "Lead Generation"),
      status: str(b.status, "active"),
      start_date: str(b.start_date, todayYmd()),
      end_date: str(b.end_date, addDaysYmd(todayYmd(), 30)),
      budget: num(b.budget, 25000000),
      spent: num(b.spent, 0),
      target_leads: num(b.target_leads, 100),
      actual_leads: num(b.actual_leads, 0),
      pic_name: str(b.pic_name, user.name || "Marketing"),
      channels: Array.isArray(b.channels) ? b.channels : String(b.channels || "Google Ads, Meta Ads").split(",").map((s) => s.trim()).filter(Boolean),
      notes: str(b.notes, ""),
    };
    mh.master_campaigns.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.delete("/api/marketing/campaigns/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.master_campaigns = mh.master_campaigns.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  // --- KOL / INFLUENCER CRM ---
  app.post("/api/marketing/kols", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const name = str(b.name);
    if (!name) return res.status(400).json({ detail: "Nama KOL wajib diisi" });
    const item = {
      id: uid("mkol"),
      name,
      handle: str(b.handle, ""),
      platform: str(b.platform, "tiktok"),
      tier: str(b.tier, "micro"),
      niche: str(b.niche, "Tech & Bisnis"),
      followers: num(b.followers, 0),
      rate_card: num(b.rate_card, 0),
      promo_code: str(b.promo_code, ""),
      views: num(b.views, 0),
      clicks: num(b.clicks, 0),
      conversions: num(b.conversions, 0),
      revenue: num(b.revenue, 0),
      status: str(b.status, "briefing"),
      campaign_name: str(b.campaign_name, ""),
      notes: str(b.notes, ""),
    };
    mh.kols.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.patch("/api/marketing/kols/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.kols.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "KOL tidak ditemukan" });
    const b = req.body || {};
    for (const k of ["name", "handle", "platform", "tier", "niche", "promo_code", "status", "campaign_name", "notes"]) {
      if (b[k] !== undefined) item[k] = str(b[k]);
    }
    for (const k of ["followers", "rate_card", "views", "clicks", "conversions", "revenue"]) {
      if (b[k] !== undefined) item[k] = num(b[k]);
    }
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json(item);
  });

  app.delete("/api/marketing/kols/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.kols = mh.kols.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  // --- EVENTS & WEBINAR + BROADCASTS ---
  app.post("/api/marketing/events", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const name = str(b.name);
    if (!name) return res.status(400).json({ detail: "Nama event wajib diisi" });
    const item = {
      id: uid("mevt"),
      name,
      type: str(b.type, "webinar"),
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      date: str(b.date, todayYmd()),
      registrants: num(b.registrants, 0),
      attendees: num(b.attendees, 0),
      cost: num(b.cost, 0),
      leads_generated: num(b.leads_generated, 0),
      status: str(b.status, "upcoming"),
      notes: str(b.notes, ""),
    };
    mh.events.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.post("/api/marketing/broadcasts", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const title = str(b.title);
    if (!title) return res.status(400).json({ detail: "Judul broadcast wajib diisi" });
    const item = {
      id: uid("mbrc"),
      title,
      channel: str(b.channel, "email"),
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      segment: str(b.segment, "Semua Kontak B2B"),
      sent_count: num(b.sent_count, 0),
      open_count: num(b.open_count, 0),
      click_count: num(b.click_count, 0),
      reply_count: num(b.reply_count, 0),
      leads_count: num(b.leads_count, 0),
      sent_at: str(b.sent_at, todayYmd()),
      status: str(b.status, "sent"),
    };
    mh.broadcasts.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  // --- LEADS + QUALITY + 1-CLICK PUSH TO REAL SALES PIPELINE ---
  app.post("/api/marketing/leads", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const company_name = str(b.company_name);
    if (!company_name) return res.status(400).json({ detail: "Nama perusahaan lead wajib diisi" });
    const item = {
      id: uid("mlead"),
      company_name,
      pic_name: str(b.pic_name, ""),
      phone: str(b.phone, ""),
      email: str(b.email, ""),
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      source_channel: str(b.source_channel, "google_ads"),
      utm_campaign: str(b.utm_campaign, ""),
      estimated_value: num(b.estimated_value, 0),
      quality: str(b.quality, "pending"),
      notes: str(b.notes, ""),
      linked_deal_id: null,
      created_at: todayYmd(),
    };
    mh.leads.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.patch("/api/marketing/leads/:id/quality", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const lead = mh.leads.find((x: any) => x.id === req.params.id);
    if (!lead) return res.status(404).json({ detail: "Lead tidak ditemukan" });
    lead.quality = str(req.body?.quality, lead.quality);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json(lead);
  });

  app.post("/api/marketing/leads/:id/push-to-sales", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const lead = mh.leads.find((x: any) => x.id === req.params.id);
    if (!lead) return res.status(404).json({ detail: "Lead tidak ditemukan" });
    if (lead.linked_deal_id) {
      return res.json({ already_pushed: true, deal_id: lead.linked_deal_id, lead });
    }

    if (!Array.isArray(db.sales_deals)) db.sales_deals = [];
    const today = todayYmd();
    const now = nowIso();
    const dealId = uid("sdeal_mkt");
    const ownerId = resolveValidHumanUserId(db, req.body?.sales_owner_id, String(user.user_id), deps.isHumanWorkspaceUser);

    const targetPipelineId = String(req.body?.pipeline_id || "default").trim() || "default";
    const newDeal = {
      id: dealId,
      pipeline_id: targetPipelineId,
      company_name: lead.company_name,
      industry: "Enterprise / Digital",
      product_interest: lead.brand || "ASLI RI Solution",
      deal_value: num(lead.estimated_value, 50000000),
      probability: 20,
      stage: "lead_masuk",
      source: `Marketing Hub (${lead.source_channel}${lead.utm_campaign ? ` · ${lead.utm_campaign}` : ""})`,
      client_pic_name: lead.pic_name || "PIC Klien",
      client_pic_phone: lead.phone || "",
      client_pic_email: lead.email || "",
      sales_owner_id: ownerId,
      next_action: "Kualifikasi & Discovery Call dari Lead Marketing",
      next_action_date: addDaysYmd(today, 2),
      expected_close_date: addDaysYmd(today, 30),
      priority: "high",
      bottleneck_type: "none",
      bottleneck_note: "",
      notes: `[Atribusi Marketing Hub]\nChannel: ${lead.source_channel}\nUTM Campaign: ${lead.utm_campaign || "-"}\nCatatan: ${lead.notes || "-"}`,
      legal_docs: {
        nda: { status: "not_started", draft_version: "v1.0", last_position: "us", pic_user_id: "", started_at: null, updated_at: today, custom_followup_date: null, notes: "" },
        pks: { status: "not_started", draft_version: "v1.0", last_position: "us", pic_user_id: "", started_at: null, updated_at: today, custom_followup_date: null, notes: "" },
      },
      invoice_tracker: { invoice_number: "", amount: num(lead.estimated_value, 50000000), status: "not_sent", sent_date: null, due_date: null, paid_date: null, pic_finance_id: "", custom_followup_date: null, notes: "" },
      client_lifecycle: { contract_start: null, contract_end: null, next_checkin_date: null, next_upsell_date: null, renewal_date: null, upsell_potential_value: 0, notes: "" },
      linked_tasks: {},
      stage_history: [
        {
          from_stage: null,
          to_stage: "lead_masuk",
          changed_by: user.user_id,
          changed_at: now,
          note: `Lead didorong dari Marketing Hub (${lead.source_channel}).`,
        },
      ],
      activity_logs: [
        {
          id: `act_${Date.now()}`,
          type: "created",
          text: `Deal ${lead.company_name} masuk otomatis dari Marketing Hub (${lead.source_channel}).`,
          actor_id: user.user_id,
          created_at: now,
        },
      ],
      created_at: now,
      updated_at: now,
    };

    db.sales_deals.unshift(newDeal);
    lead.linked_deal_id = dealId;
    lead.quality = "qualified";
    saveDbToFile(false);
    broadcast({ type: "sales:changed", deal_id: dealId });
    broadcast({ type: "marketing:changed" });
    res.status(201).json({ ok: true, deal_id: dealId, lead });
  });

  // --- UTM BUILDER & CLICK TRACKER ---
  app.post("/api/marketing/utm", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const rawBaseUrl = str(b.base_url);
    if (!rawBaseUrl) return res.status(400).json({ detail: "Base URL wajib diisi" });
    const base_url = sanitizeHttpUrl(rawBaseUrl, "");
    if (!base_url) return res.status(400).json({ detail: "Base URL harus menggunakan protokol http:// atau https://" });
    const utm_source = str(b.utm_source, "instagram");
    const utm_medium = str(b.utm_medium, "social");
    const utm_campaign = str(b.utm_campaign, "campaign_q4");
    const utm_content = str(b.utm_content, "");

    const sep = base_url.includes("?") ? "&" : "?";
    const qs = new URLSearchParams({
      utm_source,
      utm_medium,
      utm_campaign,
      ...(utm_content ? { utm_content } : {}),
    }).toString();

    const item = {
      id: uid("mutm"),
      label: str(b.label, `${utm_source} — ${utm_campaign}`),
      base_url,
      utm_source,
      utm_medium,
      utm_campaign,
      utm_content,
      full_url: `${base_url}${sep}${qs}`,
      clicks: 0,
      created_at: todayYmd(),
    };
    mh.utm_links.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.post("/api/marketing/utm/:id/click", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.utm_links.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "Link UTM tidak ditemukan" });
    item.clicks = num(item.clicks) + 1;
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json(item);
  });

  app.delete("/api/marketing/utm/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.utm_links = mh.utm_links.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  // --- SEO KEYWORDS ---
  app.post("/api/marketing/seo/keywords", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const keyword = str(b.keyword);
    if (!keyword) return res.status(400).json({ detail: "Keyword wajib diisi" });
    const item = {
      id: uid("mseo"),
      keyword,
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      position: num(b.position, 10),
      prev_position: num(b.prev_position, num(b.position, 10)),
      monthly_volume: num(b.monthly_volume, 1000),
      organic_clicks: num(b.organic_clicks, 0),
      ctr_pct: num(b.ctr_pct, 2.5),
      target_url: str(b.target_url, "/"),
    };
    mh.seo_keywords.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.delete("/api/marketing/seo/keywords/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.seo_keywords = mh.seo_keywords.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  // --- BUDGET, FINANCE REQUEST, SUBSCRIPTIONS & BRAND ASSETS ---
  app.post("/api/marketing/budgets", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const title = str(b.title);
    if (!title) return res.status(400).json({ detail: "Nama pos budget wajib diisi" });
    const item = {
      id: uid("mbud"),
      title,
      channel: str(b.channel, "google_ads"),
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      period: str(b.period, todayYmd().slice(0, 7)),
      allocated: num(b.allocated, 0),
      spent: num(b.spent, 0),
      invoice_status: str(b.invoice_status, "none"),
      finance_task_id: null,
      finance_task_key: null,
      notes: str(b.notes, ""),
    };
    mh.budget_items.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.post("/api/marketing/budgets/:id/request-finance", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const item = mh.budget_items.find((x: any) => x.id === req.params.id);
    if (!item) return res.status(404).json({ detail: "Pos budget tidak ditemukan" });
    const desc = [
      `Pengajuan Top-Up / Invoice Marketing Hub`,
      `Pos: ${item.title} (${item.brand})`,
      `Alokasi: ${formatRupiahShort(item.allocated)} · Terpakai: ${formatRupiahShort(item.spent)}`,
      `Periode: ${item.period}`,
      item.notes ? `Catatan: ${item.notes}` : "",
    ].filter(Boolean).join("\n");

    const { task, board_name } = createWorkspaceTaskForMarketing(deps, user, {
      title: `[Finance Marketing] ${item.title}`,
      description: desc,
      boardKeywords: ["finance", "keuangan", "accounting", "billing", "marketing"],
      deadline: addDaysYmd(todayYmd(), 3),
      priority: "high",
    });
    item.invoice_status = "requested";
    item.finance_task_id = task.id;
    item.finance_task_key = task.key;
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json({ ok: true, task_id: task.id, task_key: task.key, board_name, item });
  });

  app.post("/api/marketing/subscriptions", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const name = str(b.name);
    if (!name) return res.status(400).json({ detail: "Nama tools wajib diisi" });
    const item = {
      id: uid("msub"),
      name,
      vendor: str(b.vendor, ""),
      category: str(b.category, "Tools Marketing"),
      monthly_cost: num(b.monthly_cost, 0),
      renewal_date: str(b.renewal_date, addDaysYmd(todayYmd(), 30)),
      pic_name: str(b.pic_name, user.name || "Marketing"),
      status: str(b.status, "active"),
    };
    mh.subscriptions.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.delete("/api/marketing/subscriptions/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.subscriptions = mh.subscriptions.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  app.post("/api/marketing/assets", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const title = str(b.title);
    if (!title) return res.status(400).json({ detail: "Nama aset wajib diisi" });
    const item = {
      id: uid("masset"),
      title,
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      category: str(b.category, "Guideline"),
      format: str(b.format, "Link Drive"),
      url: sanitizeHttpUrl(b.url, "https://drive.google.com"),
      tags: String(b.tags || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12),
      updated_at: todayYmd(),
    };
    mh.brand_assets.unshift(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

  app.delete("/api/marketing/assets/:id", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    mh.brand_assets = mh.brand_assets.filter((x: any) => x.id !== req.params.id);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true });
  });

  // --- ASLI ASSISTANT MARKETING PULSE SETTINGS & MANUAL SEND ---
  app.patch("/api/marketing/pulse-settings", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    if (b.enabled !== undefined) mh.pulse_settings.enabled = Boolean(b.enabled);
    if (b.frequency !== undefined) mh.pulse_settings.frequency = str(b.frequency, "weekly");
    if (b.day_of_week !== undefined) mh.pulse_settings.day_of_week = str(b.day_of_week, "monday");
    if (b.send_time !== undefined) mh.pulse_settings.send_time = str(b.send_time, "09:00");
    if (Array.isArray(b.recipient_ids)) {
      mh.pulse_settings.recipient_ids = filterValidHumanRecipients(db, b.recipient_ids, deps.isHumanWorkspaceUser, 25);
    }
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json(mh.pulse_settings);
  });

  app.post("/api/marketing/pulse/send", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const range = str(req.body?.range, "4w");
    const brand = str(req.body?.brand, "all");
    const note = str(req.body?.note, "", 1000);
    const candidateRecipients: string[] = Array.isArray(req.body?.recipient_ids) && req.body.recipient_ids.length > 0
      ? req.body.recipient_ids.map((v: any) => String(v))
      : mh.pulse_settings.recipient_ids.length > 0
      ? mh.pulse_settings.recipient_ids.map((v: any) => String(v))
      : [String(user.user_id)];
    const validRecipients = filterValidHumanRecipients(db, candidateRecipients, deps.isHumanWorkspaceUser, 25);
    const rawRecipients = validRecipients.length > 0 ? validRecipients : [String(user.user_id)];

    const overview = buildMarketingOverview(db, range, brand);
    const k = overview.kpis;
    const topCh = [...overview.channel_breakdown].sort((a, b) => b.roas - a.roas)[0];
    const rangeLabel: Record<string, string> = {
      "7d": "7 Hari Terakhir",
      "4w": "1 Bulan Terakhir",
      "3m": "3 Bulan Terakhir",
      "1y": "1 Tahun Terakhir",
    };

    const summaryText = [
      `📊 *Marketing Pulse — ${brand === "all" ? "Semua Brand" : brand}* (${rangeLabel[range] || range})`,
      `Dikirim oleh ${user.name || "Tim Marketing"} via Marketing Hub`,
      ``,
      `• Total Ad Spend: ${formatRupiahShort(k.total_spend)} (Pacing Budget: ${k.budget_pacing_pct}%)`,
      `• Revenue & Pipeline Teratribusi: ${formatRupiahShort(k.combined_revenue)} (Blended ROAS ${k.blended_roas}x)`,
      `• Total Leads (MQL): ${k.total_leads.toLocaleString("id-ID")} · Avg CPL: ${formatRupiahShort(k.avg_cpl)}`,
      `• Social Reach: ${k.total_social_reach.toLocaleString("id-ID")} · Avg ER: ${k.avg_er}%`,
      topCh ? `• Channel Terbaik: ${topCh.label} (ROAS ${topCh.roas}x · ${topCh.leads} leads)` : "",
      `• Konten Menunggu Approval: ${k.pending_approvals} item · Alert Anomali: ${overview.anomalies.length}`,
      note ? `\nCatatan Tim:\n${note}` : "",
    ].filter((line) => line !== "").join("\n");

    if (!Array.isArray(db.messages)) db.messages = [];
    const sentTo: string[] = [];

    for (const targetUid of Array.from(new Set<string>(rawRecipients))) {
      const conv = typeof ensureDirectDmConversation === "function"
        ? ensureDirectDmConversation(CIRCLE_BOT_ID, targetUid)
        : null;
      if (conv) {
        const msg = {
          id: uid("msg_mktpulse"),
          conversation_id: conv.id,
          sender_id: CIRCLE_BOT_ID,
          user_id: CIRCLE_BOT_ID,
          type: "text",
          text: summaryText,
          attachments: [],
          mention_ids: [],
          created_at: nowIso(),
        };
        db.messages.push(msg);
        conv.last_message_at = msg.created_at;
        conv.updated_at = msg.created_at;
        broadcast({ type: "message:new", conversation_id: conv.id, message: msg }, [targetUid]);
      }
      if (typeof createNotification === "function") {
        createNotification(
          targetUid,
          "system",
          "Marketing Pulse Terkirim",
          `ROAS ${k.blended_roas}x · ${k.total_leads} leads · Spend ${formatRupiahShort(k.total_spend)}`,
          "/marketing"
        );
      }
      sentTo.push(targetUid);
    }

    mh.pulse_settings.last_sent_at = nowIso();
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.json({ ok: true, sent_count: sentTo.length, sent_to: sentTo, last_sent_at: mh.pulse_settings.last_sent_at });
  });
}
