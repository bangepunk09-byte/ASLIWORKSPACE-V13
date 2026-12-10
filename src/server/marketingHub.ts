import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { isSalesDealTrashed } from "./salesPipeline";

const CIRCLE_BOT_ID = "user_circle_assistant";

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

export function ensureMarketingHubData(db: any) {
  if (!db.marketing_hub || typeof db.marketing_hub !== "object") {
    const today = todayYmd();
    const monthPrefix = today.slice(0, 7);

    db.marketing_hub = {
      seeded_v1: true,
      brands: ["ASLI RI Korporat", "ASLI e-KYC", "ASLI Space"],
      ads_campaigns: [
        {
          id: "mads_google_search_ekyc",
          name: "Google Search — e-KYC & Biometrik B2B",
          channel: "google_ads",
          subchannel: "Search",
          brand: "ASLI e-KYC",
          campaign_group: "Q4 Enterprise e-KYC Push",
          status: "active",
          budget: 45000000,
          spent: 38200000,
          impressions: 248000,
          clicks: 11420,
          conversions: 184,
          revenue_attributed: 265000000,
          cpl_target: 230000,
          frequency: 1.8,
          hook_rate: 0,
          hold_rate: 0,
          start_date: addDaysYmd(today, -28),
          end_date: addDaysYmd(today, 14),
          notes: "Keyword high-intent (api e-kyc, verifikasi ktp ojk) menghasilkan CPL terbaik.",
          updated_at: nowIso(),
        },
        {
          id: "mads_google_pmax_space",
          name: "Google PMax — Workspace Kolaborasi",
          channel: "google_ads",
          subchannel: "Performance Max",
          brand: "ASLI Space",
          campaign_group: "Launch ASLI Space 2.0",
          status: "active",
          budget: 32000000,
          spent: 26400000,
          impressions: 615000,
          clicks: 9840,
          conversions: 132,
          revenue_attributed: 148000000,
          cpl_target: 210000,
          frequency: 2.3,
          hook_rate: 31.4,
          hold_rate: 14.2,
          start_date: addDaysYmd(today, -25),
          end_date: addDaysYmd(today, 20),
          notes: "Asset group video demo pendek perform 1.4x lebih efisien dibanding banner statis.",
          updated_at: nowIso(),
        },
        {
          id: "mads_meta_reels_ekyc",
          name: "Meta Ads — IG Reels Demo Verifikasi 3 Detik",
          channel: "meta_ads",
          subchannel: "Instagram Reels",
          brand: "ASLI e-KYC",
          campaign_group: "Q4 Enterprise e-KYC Push",
          status: "active",
          budget: 30000000,
          spent: 27900000,
          impressions: 842000,
          clicks: 14600,
          conversions: 158,
          revenue_attributed: 185000000,
          cpl_target: 185000,
          frequency: 3.6,
          hook_rate: 42.8,
          hold_rate: 19.5,
          start_date: addDaysYmd(today, -22),
          end_date: addDaysYmd(today, 8),
          notes: "Frequency mulai tinggi (3.6x) — siapkan refresh kreatif batch B minggu ini.",
          updated_at: nowIso(),
        },
        {
          id: "mads_meta_retargeting_corp",
          name: "Meta Retargeting — Pengunjung Website & Demo",
          channel: "meta_ads",
          subchannel: "IG & FB Feed",
          brand: "ASLI RI Korporat",
          campaign_group: "Q4 Enterprise e-KYC Push",
          status: "active",
          budget: 18000000,
          spent: 13100000,
          impressions: 192000,
          clicks: 4920,
          conversions: 74,
          revenue_attributed: 112000000,
          cpl_target: 190000,
          frequency: 2.9,
          hook_rate: 36.2,
          hold_rate: 17.8,
          start_date: addDaysYmd(today, -30),
          end_date: addDaysYmd(today, 30),
          notes: "Carousel studi kasus perbankan punya CTR tertinggi (2.8%).",
          updated_at: nowIso(),
        },
        {
          id: "mads_tiktok_spark_space",
          name: "TikTok Spark Ads — POV Kerja Tanpa Chat Berantakan",
          channel: "tiktok_ads",
          subchannel: "Spark Ads",
          brand: "ASLI Space",
          campaign_group: "Launch ASLI Space 2.0",
          status: "learning",
          budget: 20000000,
          spent: 11800000,
          impressions: 965000,
          clicks: 12150,
          conversions: 89,
          revenue_attributed: 68000000,
          cpl_target: 140000,
          frequency: 1.9,
          hook_rate: 48.5,
          hold_rate: 22.1,
          start_date: addDaysYmd(today, -12),
          end_date: addDaysYmd(today, 18),
          notes: "Hook rate 48.5% sangat kuat; masih dalam fase optimasi konversi lead form.",
          updated_at: nowIso(),
        },
        {
          id: "mads_linkedin_b2b_cfo",
          name: "LinkedIn Lead Gen — VP IT & Head of Compliance",
          channel: "linkedin_ads",
          subchannel: "Lead Gen Form",
          brand: "ASLI RI Korporat",
          campaign_group: "Webinar Keamanan Biometrik",
          status: "active",
          budget: 25000000,
          spent: 19600000,
          impressions: 118000,
          clicks: 2310,
          conversions: 46,
          revenue_attributed: 210000000,
          cpl_target: 350000,
          frequency: 2.1,
          hook_rate: 0,
          hold_rate: 0,
          start_date: addDaysYmd(today, -20),
          end_date: addDaysYmd(today, 15),
          notes: "CPL lebih tinggi namun kualitas SQL & ticket size Enterprise paling besar.",
          updated_at: nowIso(),
        },
        {
          id: "mads_youtube_brand",
          name: "YouTube In-Stream — Brand Film Keamanan Digital",
          channel: "google_ads",
          subchannel: "YouTube",
          brand: "ASLI RI Korporat",
          campaign_group: "Brand Awareness Reels Sprint",
          status: "paused",
          budget: 15000000,
          spent: 9400000,
          impressions: 430000,
          clicks: 3120,
          conversions: 24,
          revenue_attributed: 32000000,
          cpl_target: 280000,
          frequency: 1.5,
          hook_rate: 29.4,
          hold_rate: 16.0,
          start_date: addDaysYmd(today, -40),
          end_date: addDaysYmd(today, -5),
          notes: "Di-pause sementara untuk realokasi budget ke Search & Meta Reels.",
          updated_at: nowIso(),
        },
      ],
      ab_tests: [
        {
          id: "mab_1",
          title: "IG Reels Hook — Demo Langsung vs Problem Pain-Point",
          channel: "meta_ads",
          brand: "ASLI e-KYC",
          status: "completed",
          winner: "A",
          variant_a: { label: "A: Demo Verifikasi 3 Detik", ctr: 2.45, cpl: 152000, hook_rate: 46.2, spend: 12400000 },
          variant_b: { label: "B: Statistik Fraud Fintech", ctr: 1.68, cpl: 218000, hook_rate: 31.8, spend: 12100000 },
          conclusion: "Variant A menurunkan CPL 30% dan dipakai sebagai winner utama Q4.",
          updated_at: nowIso(),
        },
        {
          id: "mab_2",
          title: "Google Search Landing Page — Form Cepat vs Kalkulator ROI",
          channel: "google_ads",
          brand: "ASLI e-KYC",
          status: "running",
          winner: "",
          variant_a: { label: "A: LP Form 4 Field + WA CTA", ctr: 4.82, cpl: 194000, hook_rate: 0, spend: 16500000 },
          variant_b: { label: "B: LP Interaktif Simulasi Biaya", ctr: 4.55, cpl: 179000, hook_rate: 0, spend: 16200000 },
          conclusion: "Variant B unggul sementara 7.7% di CPL — tunggu 50 konversi lagi.",
          updated_at: nowIso(),
        },
        {
          id: "mab_3",
          title: "TikTok Spark — Creator POV vs Screen Recording Produk",
          channel: "tiktok_ads",
          brand: "ASLI Space",
          status: "running",
          winner: "A",
          variant_a: { label: "A: POV Admin Kantor Stres", ctr: 1.92, cpl: 128000, hook_rate: 51.4, spend: 6800000 },
          variant_b: { label: "B: Walkthrough Fitur Cepat", ctr: 1.34, cpl: 171000, hook_rate: 34.0, spend: 5000000 },
          conclusion: "Storytelling POV jauh lebih organik dan tahan swipe di 3 detik pertama.",
          updated_at: nowIso(),
        },
      ],
      social_accounts: [
        {
          id: "msoc_ig_main",
          platform: "instagram",
          handle: "@asliri.id",
          name: "ASLI RI Official",
          brand: "ASLI RI Korporat",
          followers: 42850,
          follower_growth_pct: 6.4,
          reach: 318400,
          impressions: 486200,
          profile_visits: 18420,
          website_clicks: 3890,
          engagement_rate: 4.65,
          saves: 6420,
          shares: 3180,
          posts_this_month: 18,
          updated_at: nowIso(),
        },
        {
          id: "msoc_tt_main",
          platform: "tiktok",
          handle: "@aslispace.id",
          name: "ASLI Space Workstyle",
          brand: "ASLI Space",
          followers: 28900,
          follower_growth_pct: 14.2,
          reach: 542000,
          impressions: 698000,
          profile_visits: 24100,
          website_clicks: 2940,
          engagement_rate: 6.12,
          saves: 9150,
          shares: 5840,
          posts_this_month: 22,
          updated_at: nowIso(),
        },
        {
          id: "msoc_li_main",
          platform: "linkedin",
          handle: "company/asli-ri",
          name: "ASLI RI (B2B)",
          brand: "ASLI e-KYC",
          followers: 19450,
          follower_growth_pct: 4.8,
          reach: 124600,
          impressions: 189400,
          profile_visits: 7850,
          website_clicks: 2410,
          engagement_rate: 3.92,
          saves: 1920,
          shares: 1240,
          posts_this_month: 12,
          updated_at: nowIso(),
        },
        {
          id: "msoc_yt_main",
          platform: "youtube",
          handle: "@asliri_official",
          name: "ASLI RI Channel",
          brand: "ASLI RI Korporat",
          followers: 8620,
          follower_growth_pct: 3.1,
          reach: 84500,
          impressions: 142000,
          profile_visits: 4120,
          website_clicks: 1180,
          engagement_rate: 4.18,
          saves: 1450,
          shares: 890,
          posts_this_month: 6,
          updated_at: nowIso(),
        },
      ],
      social_posts: [
        {
          id: "mpost_1",
          platform: "instagram",
          handle: "@asliri.id",
          brand: "ASLI e-KYC",
          title: "Reels: Cara Bank Cegah Deepfake dalam 3 Detik",
          format: "reels",
          pillar: "Edukasi",
          reach: 94200,
          impressions: 128400,
          likes: 4120,
          comments: 218,
          saves: 1890,
          shares: 1140,
          clicks: 940,
          er_pct: 7.82,
          published_at: addDaysYmd(today, -4),
          url: "https://instagram.com",
          insight: "Hook visual perbandingan foto asli vs deepfake memicu save & share sangat tinggi.",
        },
        {
          id: "mpost_2",
          platform: "instagram",
          handle: "@asliri.id",
          brand: "ASLI RI Korporat",
          title: "Carousel: 5 Checklist Compliance OJK untuk Fintech 2026",
          format: "carousel",
          pillar: "Edukasi",
          reach: 52800,
          impressions: 74100,
          likes: 2340,
          comments: 112,
          saves: 1620,
          shares: 680,
          clicks: 620,
          er_pct: 8.99,
          published_at: addDaysYmd(today, -7),
          url: "https://instagram.com",
          insight: "Slide terakhir CTA download checklist menghasilkan 34 leads organik.",
        },
        {
          id: "mpost_3",
          platform: "tiktok",
          handle: "@aslispace.id",
          brand: "ASLI Space",
          title: "POV: Follow-up Sales Klien Gak Pernah Kelewat Lagi",
          format: "reels",
          pillar: "Soft-selling",
          reach: 168500,
          impressions: 212000,
          likes: 9480,
          comments: 342,
          saves: 2940,
          shares: 1920,
          clicks: 1120,
          er_pct: 8.71,
          published_at: addDaysYmd(today, -3),
          url: "https://tiktok.com",
          insight: "Durasi 24 detik dengan retention >65% di detik ke-10.",
        },
        {
          id: "mpost_4",
          platform: "linkedin",
          handle: "company/asli-ri",
          brand: "ASLI e-KYC",
          title: "Studi Kasus: Onboarding Nasabah Turun dari 15 Menit ke 45 Detik",
          format: "carousel",
          pillar: "Testimoni",
          reach: 38400,
          impressions: 54900,
          likes: 1180,
          comments: 86,
          saves: 740,
          shares: 410,
          clicks: 890,
          er_pct: 6.29,
          published_at: addDaysYmd(today, -6),
          url: "https://linkedin.com",
          insight: "Audiens C-level & VP IT banyak klik link request demo di komentar pertama.",
        },
        {
          id: "mpost_5",
          platform: "instagram",
          handle: "@asliri.id",
          brand: "ASLI RI Korporat",
          title: "BTS: Behind The Scene Tim Product Sprint Jakarta",
          format: "story",
          pillar: "BTS",
          reach: 19200,
          impressions: 24100,
          likes: 640,
          comments: 34,
          saves: 110,
          shares: 72,
          clicks: 145,
          er_pct: 4.46,
          published_at: addDaysYmd(today, -9),
          url: "https://instagram.com",
          insight: "Bagus untuk employer branding & kedekatan audiens.",
        },
        {
          id: "mpost_6",
          platform: "instagram",
          handle: "@asliri.id",
          brand: "ASLI Space",
          title: "Single Post: Promo Paket Tahunan Workspace Diskon 25%",
          format: "single",
          pillar: "Promo",
          reach: 14600,
          impressions: 19200,
          likes: 280,
          comments: 14,
          saves: 95,
          shares: 42,
          clicks: 210,
          er_pct: 2.95,
          published_at: addDaysYmd(today, -11),
          url: "https://instagram.com",
          insight: "Format hard-sell single image ER lebih rendah — ubah ke format Reels/Carousel demo.",
        },
      ],
      competitors: [
        {
          id: "mcomp_1",
          name: "VeriHubs",
          platform: "instagram",
          handle: "@verihubs.id",
          followers: 31200,
          growth_pct: 4.1,
          posts_per_week: 4.5,
          est_er_pct: 3.4,
          top_format: "Carousel Edukasi",
          notes: "Rutin post infografis regulasi fintech, frekuensi Reels masih rendah.",
        },
        {
          id: "mcomp_2",
          name: "PrivyID",
          platform: "instagram",
          handle: "@privy_id",
          followers: 68400,
          growth_pct: 5.2,
          posts_per_week: 6.0,
          est_er_pct: 4.1,
          top_format: "Reels Kolaborasi",
          notes: "Aktif kolaborasi KOL finansial & kampanye awareness nasional.",
        },
        {
          id: "mcomp_3",
          name: "VIDA Digital",
          platform: "linkedin",
          handle: "company/vida-id",
          followers: 24900,
          growth_pct: 6.8,
          posts_per_week: 5.0,
          est_er_pct: 3.7,
          top_format: "Thought Leadership",
          notes: "Kuat di artikel opini C-level dan laporan tahunan keamanan siber.",
        },
        {
          id: "mcomp_4",
          name: "Mekari",
          platform: "tiktok",
          handle: "@mekari_id",
          followers: 54100,
          growth_pct: 9.4,
          posts_per_week: 7.0,
          est_er_pct: 5.2,
          top_format: "Sketsa Kantor POV",
          notes: "Sangat konsisten dengan humor kantor yang relate untuk tim HR & Sales.",
        },
      ],
      content_items: [
        {
          id: "mcont_1",
          title: "Reels: 3 Tanda Onboarding Klien Kamu Masih Bocor",
          brand: "ASLI e-KYC",
          channel: "instagram",
          format: "reels",
          pillar: "Edukasi",
          scheduled_date: addDaysYmd(today, 1),
          scheduled_time: "18:30",
          pic_id: "",
          pic_name: "Tim Konten Marketing",
          hook: "30% calon nasabah kabur di tengah form registrasi — ini penyebabnya!",
          caption: "Proses KYC yang ribet bikin biaya akuisisi membengkak. Dengan OCR + Liveness Detection ASLI RI, verifikasi selesai kurang dari 5 detik.",
          cta: "Komen 'DEMO' untuk kirim link sandbox gratis",
          hashtags: "#eKYC #FintechIndonesia #Biometrik #ASLIRI",
          reference_url: "https://drive.google.com",
          approval_status: "approved",
          version: "v1.2",
          review_notes: "Audio & subtitle sudah oke, siap tayang besok sore.",
          approved_by: "Marketing Lead",
          linked_task_id: null,
          linked_task_key: null,
          visual_accent: "#FF5364",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
        {
          id: "mcont_2",
          title: "Carousel: Perbandingan Manual vs Automated Sales Pipeline",
          brand: "ASLI Space",
          channel: "instagram",
          format: "carousel",
          pillar: "Soft-selling",
          scheduled_date: addDaysYmd(today, 2),
          scheduled_time: "12:00",
          pic_id: "",
          pic_name: "Tim Desain Visual",
          hook: "Kenapa tim sales sering lupa follow-up padahal leads sudah mahal?",
          caption: "Slide 1-6 bedah alur follow-up otomatis di ASLI Space dari lead masuk sampai invoice cair.",
          cta: "Simpan post ini & tag Head of Sales kamu!",
          hashtags: "#SalesPipeline #B2BSales #ASLISpace",
          reference_url: "",
          approval_status: "review_manager",
          version: "v1.0",
          review_notes: "Menunggu review copywriting slide 4 & CTA akhir.",
          approved_by: "",
          linked_task_id: null,
          linked_task_key: null,
          visual_accent: "#2563EB",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
        {
          id: "mcont_3",
          title: "TikTok POV: Meeting Senin Pagi Tanpa Rekap Manual",
          brand: "ASLI Space",
          channel: "tiktok",
          format: "reels",
          pillar: "BTS",
          scheduled_date: addDaysYmd(today, 3),
          scheduled_time: "19:00",
          pic_id: "",
          pic_name: "Video Editor",
          hook: "Bos nanya progres klien hari Jumat, eh rekapnya udah masuk otomatis jam 10 pagi!",
          caption: "Kerja lebih rapi pakai Daily Task & Marketing Hub dalam satu workspace.",
          cta: "Klik link di bio untuk coba gratis 14 hari",
          hashtags: "#WorkLifeIndonesia #Productivity #ASLISpace",
          reference_url: "",
          approval_status: "draft",
          version: "v1.0",
          review_notes: "",
          approved_by: "",
          linked_task_id: null,
          linked_task_key: null,
          visual_accent: "#0D9488",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
        {
          id: "mcont_4",
          title: "LinkedIn Artikel: Standar Keamanan Liveness ISO 30107-3",
          brand: "ASLI RI Korporat",
          channel: "linkedin",
          format: "carousel",
          pillar: "Edukasi",
          scheduled_date: addDaysYmd(today, 4),
          scheduled_time: "09:30",
          pic_id: "",
          pic_name: "Content Strategist",
          hook: "Mengapa anti-spoofing pasif jadi standar baru perbankan digital 2026?",
          caption: "Ringkasan teknis mengenai presentation attack detection (PAD) level 2 bagi tim Risk & Compliance.",
          cta: "Download whitepaper lengkap via link komentar",
          hashtags: "#CyberSecurity #DigitalBanking #Compliance",
          reference_url: "",
          approval_status: "revision",
          version: "v1.1",
          review_notes: "Tambahkan grafik benchmark akurasi terbaru dari tim Product di slide 3.",
          approved_by: "",
          linked_task_id: null,
          linked_task_key: null,
          visual_accent: "#7C3AED",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
        {
          id: "mcont_5",
          title: "IG Reels Testimoni: Direktur Operasional PT Sinar Logistik",
          brand: "ASLI RI Korporat",
          channel: "instagram",
          format: "reels",
          pillar: "Testimoni",
          scheduled_date: today,
          scheduled_time: "17:00",
          pic_id: "",
          pic_name: "Tim Konten Marketing",
          hook: "Dulu verifikasi driver butuh 2 hari, sekarang cukup 10 detik di HP.",
          caption: "Simak cerita PT Sinar Logistik menghemat 65% biaya operasional onboarding.",
          cta: "Hubungi tim kami untuk studi kasus industri logistik",
          hashtags: "#CustomerStory #LogistikDigital #ASLIRI",
          reference_url: "",
          approval_status: "published",
          version: "v2.0",
          review_notes: "Sudah tayang tepat waktu sesuai SLA.",
          approved_by: "Marketing Lead",
          linked_task_id: null,
          linked_task_key: null,
          visual_accent: "#059669",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
        {
          id: "mcont_6",
          title: "IG Carousel: Promo Q4 Bundling e-KYC + Digital Signature",
          brand: "ASLI e-KYC",
          channel: "instagram",
          format: "carousel",
          pillar: "Promo",
          scheduled_date: addDaysYmd(today, 6),
          scheduled_time: "11:00",
          pic_id: "",
          pic_name: "Tim Desain Visual",
          hook: "Hemat hingga 30% integrasi API kuartal ini — slot terbatas untuk 15 perusahaan.",
          caption: "Satu kontrak, dua kapabilitas utama: Biometric KYC dan Tanda Tangan Tersertifikasi.",
          cta: "DM 'Q4BUNDLE' atau klik link di bio",
          hashtags: "#PromoB2B #DigitalSignature #ASLIRI",
          reference_url: "",
          approval_status: "approved",
          version: "v1.0",
          review_notes: "Approved oleh Sales & Marketing Lead.",
          approved_by: "Marketing Lead",
          linked_task_id: null,
          linked_task_key: null,
          visual_accent: "#D97706",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
        {
          id: "mcont_7",
          title: "Email Newsletter: Undangan Webinar Keamanan Biometrik",
          brand: "ASLI RI Korporat",
          channel: "email",
          format: "article",
          pillar: "Edukasi",
          scheduled_date: addDaysYmd(today, 5),
          scheduled_time: "10:00",
          pic_id: "",
          pic_name: "CRM Specialist",
          hook: "Eksklusif untuk Pimpinan IT & Compliance: Cegah Fraud Identitas 2026",
          caption: "Blast ke 4.500 database B2B aktif dengan tombol RSVP 1-klik.",
          cta: "Daftar Kursi Gratis Sekarang",
          hashtags: "#Webinar #BiometricSecurity",
          reference_url: "",
          approval_status: "review_manager",
          version: "v1.0",
          review_notes: "Cek subject line A/B test sebelum jadwal blast.",
          approved_by: "",
          linked_task_id: null,
          linked_task_key: null,
          visual_accent: "#0284C7",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
      ],
      master_campaigns: [
        {
          id: "mcamp_q4_ekyc",
          name: "Q4 Enterprise e-KYC Push",
          brand: "ASLI e-KYC",
          objective: "Lead Generation (SQL Perbankan & Fintech)",
          status: "active",
          start_date: addDaysYmd(today, -30),
          end_date: addDaysYmd(today, 30),
          budget: 120000000,
          spent: 88600000,
          target_leads: 450,
          actual_leads: 416,
          pic_name: "Growth Lead",
          channels: ["Google Ads", "Meta Ads", "LinkedIn"],
          notes: "Fokus akuisisi bank daerah & multifinance menjelang tutup tahun.",
        },
        {
          id: "mcamp_space_2",
          name: "Launch ASLI Space 2.0",
          brand: "ASLI Space",
          objective: "Product Adoption & Free Trial",
          status: "active",
          start_date: addDaysYmd(today, -20),
          end_date: addDaysYmd(today, 40),
          budget: 85000000,
          spent: 49200000,
          target_leads: 320,
          actual_leads: 221,
          pic_name: "Product Marketing",
          channels: ["TikTok Ads", "Google PMax", "KOL"],
          notes: "Campaign kombinasi Spark Ads + KOL produktivitas kantor.",
        },
        {
          id: "mcamp_webinar_bio",
          name: "Webinar Keamanan Biometrik 2026",
          brand: "ASLI RI Korporat",
          objective: "Authority & MQL Webinar",
          status: "active",
          start_date: addDaysYmd(today, -14),
          end_date: addDaysYmd(today, 10),
          budget: 45000000,
          spent: 31400000,
          target_leads: 250,
          actual_leads: 218,
          pic_name: "Event & PR",
          channels: ["LinkedIn Ads", "Email Blast", "WA Broadcast"],
          notes: "Kolaborasi narasumber praktisi keamanan siber & asosiasi fintech.",
        },
      ],
      kols: [
        {
          id: "mkol_1",
          name: "Raka Pratama (Tech & Productivity)",
          handle: "@rakatech.id",
          platform: "tiktok",
          tier: "micro",
          niche: "SaaS & Produktivitas",
          followers: 86500,
          rate_card: 6500000,
          promo_code: "ASLI-RAKA",
          views: 245000,
          clicks: 3820,
          conversions: 42,
          revenue: 38500000,
          status: "live",
          campaign_name: "Launch ASLI Space 2.0",
          notes: "Audiens sangat relevan (manager & founder UKM). CPV super murah.",
        },
        {
          id: "mkol_2",
          name: "Nadia Kusuma (B2B Career & Ops)",
          handle: "@nadiakusuma.work",
          platform: "instagram",
          tier: "micro",
          niche: "Karir & Operasional",
          followers: 62000,
          rate_card: 5200000,
          promo_code: "ASLI-NADIA",
          views: 138000,
          clicks: 2190,
          conversions: 28,
          revenue: 24000000,
          status: "paid",
          campaign_name: "Launch ASLI Space 2.0",
          notes: "1x Reels + 3x Story mirror link sudah live tepat waktu.",
        },
        {
          id: "mkol_3",
          name: "Dr. Hendra CyberSec",
          handle: "in/hendra-cybersec",
          platform: "linkedin",
          tier: "macro",
          niche: "Fintech & Keamanan Siber",
          followers: 124000,
          rate_card: 14000000,
          promo_code: "BIO-HENDRA",
          views: 92000,
          clicks: 1940,
          conversions: 19,
          revenue: 115000000,
          status: "live",
          campaign_name: "Webinar Keamanan Biometrik 2026",
          notes: "Speaker tamu webinar + 2 artikel LinkedIn berbayar.",
        },
        {
          id: "mkol_4",
          name: "Bima Digital Ops",
          handle: "@bimadigitalops",
          platform: "youtube",
          tier: "nano",
          niche: "Review Aplikasi Kerja",
          followers: 18400,
          rate_card: 2800000,
          promo_code: "ASLI-BIMA",
          views: 41200,
          clicks: 890,
          conversions: 11,
          revenue: 9800000,
          status: "draft_review",
          campaign_name: "Launch ASLI Space 2.0",
          notes: "Video review 8 menit sedang direview tim Product Marketing.",
        },
      ],
      events: [
        {
          id: "mevt_1",
          name: "Webinar Nasional: Anti-Deepfake & e-KYC 2026",
          type: "webinar",
          brand: "ASLI e-KYC",
          date: addDaysYmd(today, 8),
          registrants: 412,
          attendees: 286,
          cost: 14500000,
          leads_generated: 94,
          status: "upcoming",
          notes: "Registrasi sudah melampaui target 350 peserta.",
        },
        {
          id: "mevt_2",
          name: "Indonesia Fintech Summit — Booth A12",
          type: "offline_booth",
          brand: "ASLI RI Korporat",
          date: addDaysYmd(today, -15),
          registrants: 620,
          attendees: 540,
          cost: 42000000,
          leads_generated: 118,
          status: "completed",
          notes: "118 kartu nama/scan QR masuk; 14 sudah lanjut ke tahap Proposal di Sales Pipeline.",
        },
        {
          id: "mevt_3",
          name: "Live Product Demo: Automasi Sales & Marketing Hub",
          type: "webinar",
          brand: "ASLI Space",
          date: addDaysYmd(today, 14),
          registrants: 165,
          attendees: 0,
          cost: 3500000,
          leads_generated: 48,
          status: "upcoming",
          notes: "Fokus demo interaktif untuk kepala divisi operasional.",
        },
      ],
      broadcasts: [
        {
          id: "mbrc_1",
          title: "Newsletter Bulanan — Update Fitur Biometrik & Promo Q4",
          channel: "email",
          brand: "ASLI e-KYC",
          segment: "Database Enterprise & Fintech (4.200 kontak)",
          sent_count: 4210,
          open_count: 1642,
          click_count: 412,
          reply_count: 38,
          leads_count: 29,
          sent_at: addDaysYmd(today, -5),
          status: "sent",
        },
        {
          id: "mbrc_2",
          title: "WA Reminder H-3 Webinar Anti-Deepfake",
          channel: "whatsapp",
          brand: "ASLI RI Korporat",
          segment: "Pendaftar Webinar Terkonfirmasi",
          sent_count: 412,
          open_count: 389,
          click_count: 214,
          reply_count: 64,
          leads_count: 42,
          sent_at: addDaysYmd(today, -1),
          status: "sent",
        },
        {
          id: "mbrc_3",
          title: "Email Drip — Re-engagement Trial User 14 Hari",
          channel: "email",
          brand: "ASLI Space",
          segment: "Workspace Trial Aktif",
          sent_count: 680,
          open_count: 312,
          click_count: 98,
          reply_count: 19,
          leads_count: 16,
          sent_at: addDaysYmd(today, -3),
          status: "sent",
        },
      ],
      leads: [
        {
          id: "mlead_1",
          company_name: "PT Bank Digital Sejahtera",
          pic_name: "Ibu Ratna Dewi (Head of Digital Onboarding)",
          phone: "081298765432",
          email: "ratna.dewi@banksejahtera.co.id",
          brand: "ASLI e-KYC",
          source_channel: "google_ads",
          utm_campaign: "q4_search_ekyc_ojk",
          estimated_value: 185000000,
          quality: "qualified",
          notes: "Minta sandbox API Liveness & OCR KTP untuk 250rb verifikasi/bulan.",
          linked_deal_id: null,
          created_at: addDaysYmd(today, -1),
        },
        {
          id: "mlead_2",
          company_name: "PT Karya Finansial Nusantara",
          pic_name: "Bpk. Dimas Aryo (VP Engineering)",
          phone: "081311223344",
          email: "dimas@karyafinansial.id",
          brand: "ASLI e-KYC",
          source_channel: "linkedin_ads",
          utm_campaign: "linkedin_b2b_cfo_q4",
          estimated_value: 240000000,
          quality: "qualified",
          notes: "Datang dari Lead Gen Form LinkedIn, minta jadwalkan demo teknis minggu ini.",
          linked_deal_id: null,
          created_at: addDaysYmd(today, -2),
        },
        {
          id: "mlead_3",
          company_name: "CV Maju Logistik Express",
          pic_name: "Bpk. Wahyu Santoso (Operations Manager)",
          phone: "085677889900",
          email: "wahyu@majulogistik.co.id",
          brand: "ASLI Space",
          source_channel: "meta_ads",
          utm_campaign: "ig_reels_demo_3detik",
          estimated_value: 48000000,
          quality: "qualified",
          notes: "Tim 60 orang, butuh workspace terintegrasi dengan Sales Pipeline.",
          linked_deal_id: null,
          created_at: today,
        },
        {
          id: "mlead_4",
          company_name: "PT Solusi Retail Bersama",
          pic_name: "Ibu Sinta Larasati (HR & GA Lead)",
          phone: "081566778899",
          email: "sinta@solusiretail.id",
          brand: "ASLI Space",
          source_channel: "tiktok_ads",
          utm_campaign: "tiktok_spark_pov_kerja",
          estimated_value: 36000000,
          quality: "pending",
          notes: "Baru mengisi form trial, belum dikonfirmasi kebutuhan seat.",
          linked_deal_id: null,
          created_at: today,
        },
        {
          id: "mlead_5",
          company_name: "PT Asuransi Prima Proteksi",
          pic_name: "Bpk. Teguh Wibowo (Chief Risk Officer)",
          phone: "081122446688",
          email: "teguh@primaproteksi.co.id",
          brand: "ASLI RI Korporat",
          source_channel: "webinar",
          utm_campaign: "webinar_biometrik_2026",
          estimated_value: 310000000,
          quality: "qualified",
          notes: "Bertanya aktif saat sesi Q&A webinar, siap diskusi NDA.",
          linked_deal_id: null,
          created_at: addDaysYmd(today, -3),
        },
        {
          id: "mlead_6",
          company_name: "Toko Jaya Online (Personal)",
          pic_name: "Andi",
          phone: "089912340000",
          email: "andi.test@gmail.com",
          brand: "ASLI e-KYC",
          source_channel: "meta_ads",
          utm_campaign: "ig_reels_demo_3detik",
          estimated_value: 0,
          quality: "unqualified",
          notes: "Kebutuhan perorangan, bukan segmen B2B API.",
          linked_deal_id: null,
          created_at: addDaysYmd(today, -4),
        },
      ],
      utm_links: [
        {
          id: "mutm_1",
          label: "LP e-KYC — Google Search Q4",
          base_url: "https://asliri.id/ekyc-enterprise",
          utm_source: "google",
          utm_medium: "cpc",
          utm_campaign: "q4_search_ekyc_ojk",
          utm_content: "rsa_biometrik_v1",
          full_url: "https://asliri.id/ekyc-enterprise?utm_source=google&utm_medium=cpc&utm_campaign=q4_search_ekyc_ojk&utm_content=rsa_biometrik_v1",
          clicks: 3420,
          created_at: addDaysYmd(today, -20),
        },
        {
          id: "mutm_2",
          label: "Bio Instagram — Demo Sandbox",
          base_url: "https://asliri.id/demo",
          utm_source: "instagram",
          utm_medium: "social",
          utm_campaign: "ig_bio_evergreen",
          utm_content: "link_bio_top",
          full_url: "https://asliri.id/demo?utm_source=instagram&utm_medium=social&utm_campaign=ig_bio_evergreen&utm_content=link_bio_top",
          clicks: 1890,
          created_at: addDaysYmd(today, -35),
        },
        {
          id: "mutm_3",
          label: "TikTok KOL Raka — Trial ASLI Space",
          base_url: "https://aslispace.id/trial",
          utm_source: "tiktok",
          utm_medium: "kol",
          utm_campaign: "launch_space_2",
          utm_content: "kol_raka_pov",
          full_url: "https://aslispace.id/trial?utm_source=tiktok&utm_medium=kol&utm_campaign=launch_space_2&utm_content=kol_raka_pov",
          clicks: 2410,
          created_at: addDaysYmd(today, -10),
        },
        {
          id: "mutm_4",
          label: "LinkedIn Webinar Biometrik",
          base_url: "https://asliri.id/webinar-biometrik",
          utm_source: "linkedin",
          utm_medium: "paid_social",
          utm_campaign: "webinar_biometrik_2026",
          utm_content: "carousel_ciso",
          full_url: "https://asliri.id/webinar-biometrik?utm_source=linkedin&utm_medium=paid_social&utm_campaign=webinar_biometrik_2026&utm_content=carousel_ciso",
          clicks: 1120,
          created_at: addDaysYmd(today, -12),
        },
      ],
      seo_keywords: [
        {
          id: "mseo_1",
          keyword: "api e-kyc indonesia",
          brand: "ASLI e-KYC",
          position: 2,
          prev_position: 4,
          monthly_volume: 6400,
          organic_clicks: 1420,
          ctr_pct: 6.8,
          target_url: "/ekyc-enterprise",
        },
        {
          id: "mseo_2",
          keyword: "verifikasi biometrik ktp ojk",
          brand: "ASLI e-KYC",
          position: 1,
          prev_position: 2,
          monthly_volume: 4900,
          organic_clicks: 1680,
          ctr_pct: 9.4,
          target_url: "/biometric-verification",
        },
        {
          id: "mseo_3",
          keyword: "liveness detection fintech",
          brand: "ASLI e-KYC",
          position: 3,
          prev_position: 6,
          monthly_volume: 3200,
          organic_clicks: 610,
          ctr_pct: 5.2,
          target_url: "/liveness-detection",
        },
        {
          id: "mseo_4",
          keyword: "aplikasi sales pipeline indonesia",
          brand: "ASLI Space",
          position: 5,
          prev_position: 9,
          monthly_volume: 5100,
          organic_clicks: 490,
          ctr_pct: 3.9,
          target_url: "/asli-space/sales-pipeline",
        },
        {
          id: "mseo_5",
          keyword: "workspace kolaborasi tim kantor",
          brand: "ASLI Space",
          position: 4,
          prev_position: 5,
          monthly_volume: 4300,
          organic_clicks: 540,
          ctr_pct: 4.6,
          target_url: "/asli-space",
        },
        {
          id: "mseo_6",
          keyword: "tanda tangan digital tersertifikasi",
          brand: "ASLI RI Korporat",
          position: 6,
          prev_position: 4,
          monthly_volume: 8800,
          organic_clicks: 720,
          ctr_pct: 3.1,
          target_url: "/digital-signature",
        },
      ],
      ga4_pages: [
        { path: "/ekyc-enterprise", sessions: 14820, active_users: 11420, engagement_rate: 68.4, avg_time_sec: 164, conversions: 218, bounce_rate: 31.6 },
        { path: "/asli-space", sessions: 11240, active_users: 9180, engagement_rate: 64.2, avg_time_sec: 142, conversions: 164, bounce_rate: 35.8 },
        { path: "/demo", sessions: 6420, active_users: 5390, engagement_rate: 76.8, avg_time_sec: 198, conversions: 284, bounce_rate: 23.2 },
        { path: "/blog/compliance-ojk-2026", sessions: 8940, active_users: 7820, engagement_rate: 71.5, avg_time_sec: 226, conversions: 72, bounce_rate: 28.5 },
        { path: "/webinar-biometrik", sessions: 4180, active_users: 3640, engagement_rate: 74.1, avg_time_sec: 138, conversions: 148, bounce_rate: 25.9 },
      ],
      budget_items: [
        {
          id: "mbud_1",
          title: "Top-Up Billing Google Ads (Search & PMax)",
          channel: "google_ads",
          brand: "ASLI e-KYC",
          period: monthPrefix,
          allocated: 92000000,
          spent: 74000000,
          invoice_status: "approved",
          finance_task_id: null,
          finance_task_key: null,
          notes: "Pembayaran kartu korporat berjalan lancar.",
        },
        {
          id: "mbud_2",
          title: "Meta Ads Business Manager (IG & FB)",
          channel: "meta_ads",
          brand: "ASLI e-KYC",
          period: monthPrefix,
          allocated: 48000000,
          spent: 41000000,
          invoice_status: "requested",
          finance_task_id: null,
          finance_task_key: null,
          notes: "Perlu top-up tambahan untuk refresh kreatif Reels.",
        },
        {
          id: "mbud_3",
          title: "TikTok Ads & KOL Production Budget",
          channel: "tiktok_ads",
          brand: "ASLI Space",
          period: monthPrefix,
          allocated: 48000000,
          spent: 26300000,
          invoice_status: "none",
          finance_task_id: null,
          finance_task_key: null,
          notes: "Termasuk termin pelunasan 2 KOL Micro.",
        },
        {
          id: "mbud_4",
          title: "LinkedIn B2B Lead Gen & Event Booth",
          channel: "linkedin_ads",
          brand: "ASLI RI Korporat",
          period: monthPrefix,
          allocated: 67000000,
          spent: 61600000,
          invoice_status: "paid",
          finance_task_id: null,
          finance_task_key: null,
          notes: "Invoice Fintech Summit sudah lunas.",
        },
      ],
      subscriptions: [
        { id: "msub_1", name: "Canva Teams (8 Seat)", vendor: "Canva", category: "Desain", monthly_cost: 1650000, renewal_date: addDaysYmd(today, 9), pic_name: "Tim Desain", status: "active" },
        { id: "msub_2", name: "Semrush Pro SEO Suite", vendor: "Semrush", category: "SEO & Riset", monthly_cost: 2250000, renewal_date: addDaysYmd(today, 16), pic_name: "SEO Specialist", status: "active" },
        { id: "msub_3", name: "CapCut Pro Business", vendor: "ByteDance", category: "Video Editing", monthly_cost: 620000, renewal_date: addDaysYmd(today, 4), pic_name: "Video Editor", status: "active" },
        { id: "msub_4", name: "Mailchimp Standard", vendor: "Intuit", category: "Email CRM", monthly_cost: 1480000, renewal_date: addDaysYmd(today, 21), pic_name: "CRM Specialist", status: "active" },
        { id: "msub_5", name: "Metricool Agency Plan", vendor: "Metricool", category: "Social Analytics", monthly_cost: 980000, renewal_date: addDaysYmd(today, 12), pic_name: "Social Media Lead", status: "review" },
      ],
      brand_assets: [
        { id: "masset_1", title: "Brand Guidelines & Sistem Tipografi ASLI 2026", brand: "ASLI RI Korporat", category: "Guideline", format: "PDF · 18 MB", url: "https://drive.google.com", tags: ["logo", "warna", "font"], updated_at: addDaysYmd(today, -12) },
        { id: "masset_2", title: "Master Logo Pack (SVG, PNG Transparan, Dark/Light)", brand: "ASLI RI Korporat", category: "Logo", format: "ZIP · 24 MB", url: "https://drive.google.com", tags: ["svg", "brand"], updated_at: addDaysYmd(today, -18) },
        { id: "masset_3", title: "Template Carousel Instagram & LinkedIn (Figma/Canva)", brand: "ASLI e-KYC", category: "Template Sosmed", format: "Figma Link", url: "https://figma.com", tags: ["carousel", "ig", "linkedin"], updated_at: addDaysYmd(today, -5) },
        { id: "masset_4", title: "Pitch Deck Enterprise e-KYC & Biometrik Q4", brand: "ASLI e-KYC", category: "Sales Kit", format: "PPTX / PDF", url: "https://drive.google.com", tags: ["deck", "b2b"], updated_at: addDaysYmd(today, -7) },
        { id: "masset_5", title: "Ad Creative Winner Archive (Reels & Spark Video)", brand: "ASLI Space", category: "Ad Creative", format: "Folder Drive", url: "https://drive.google.com", tags: ["reels", "ads", "video"], updated_at: addDaysYmd(today, -2) },
      ],
      pulse_settings: {
        enabled: true,
        frequency: "weekly",
        day_of_week: "monday",
        send_time: "09:00",
        recipient_ids: [],
        last_sent_at: null,
      },
    };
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
      enabled: true,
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
      const ld = Math.max(1, Math.round(totalLeads * scale * w * (0.94 + ((6 - i) % 3) * 0.05)));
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
        leads: Math.max(1, Math.round(totalLeads * w * (0.95 + ((7 - i) % 3) * 0.04))),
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
        leads: Math.max(1, Math.round(totalLeads * scale * w)),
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
      leads: Math.max(1, Math.round(totalLeads * scale * w)),
      revenue: Math.round(totalRevenue * scale * w * (0.93 + ((11 - i) % 4) * 0.05)),
      clicks: Math.round(totalLeads * scale * w * 55),
    });
  }
  return points;
}

function buildBestTimeHeatmap() {
  const days = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
  const slots = ["08:00", "11:00", "14:00", "17:00", "19:30", "21:00"];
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

  // Merge live workspace Instagram tracker accounts if any exist
  const wsIgAccounts = Array.isArray(db.workspace?.instagram_accounts)
    ? db.workspace.instagram_accounts
    : [];
  const mergedSocialAccounts = [...mh.social_accounts];
  for (const wsIg of wsIgAccounts) {
    const rawHandle = str(wsIg?.username || wsIg?.handle || "").replace(/^@/, "");
    if (!rawHandle) continue;
    const exists = mergedSocialAccounts.some(
      (a: any) =>
        a.platform === "instagram" &&
        str(a.handle).replace(/^@/, "").toLowerCase() === rawHandle.toLowerCase()
    );
    if (!exists) {
      mergedSocialAccounts.push({
        id: `msoc_ws_ig_${rawHandle}`,
        platform: "instagram",
        handle: `@${rawHandle}`,
        name: str(wsIg?.name || wsIg?.full_name || `@${rawHandle}`),
        brand: mh.brands[0] || "ASLI RI Korporat",
        followers: num(wsIg?.followers_count || wsIg?.followers, 12400),
        follower_growth_pct: 4.2,
        reach: num(wsIg?.reach, 64000),
        impressions: num(wsIg?.impressions, 92000),
        profile_visits: 3100,
        website_clicks: 640,
        engagement_rate: 4.25,
        saves: 980,
        shares: 520,
        posts_this_month: Array.isArray(wsIg?.posts) ? wsIg.posts.length : 8,
        synced_from_tracker: true,
        updated_at: nowIso(),
      });
    }
  }
  const socialAccounts = mergedSocialAccounts.filter(matchesBrand);

  // Live Sales Pipeline Deals Integration
  const activeSalesDeals = (Array.isArray(db.sales_deals) ? db.sales_deals : []).filter(
    (d: any) => d && !isSalesDealTrashed(d)
  );
  const wonDeals = activeSalesDeals.filter((d: any) => d.stage === "closed_won");
  const livePipelineValue = activeSalesDeals
    .filter((d: any) => d.stage !== "closed_lost")
    .reduce((sum: number, d: any) => sum + num(d.deal_value), 0);
  const liveClosedWonValue = wonDeals.reduce((sum: number, d: any) => sum + num(d.deal_value), 0);

  // Aggregate Paid Ads KPIs
  const totalSpend = ads.reduce((s: number, a: any) => s + num(a.spent), 0);
  const totalAdBudget = ads.reduce((s: number, a: any) => s + num(a.budget), 0);
  const totalImpressions = ads.reduce((s: number, a: any) => s + num(a.impressions), 0);
  const totalClicks = ads.reduce((s: number, a: any) => s + num(a.clicks), 0);
  const totalAdConversions = ads.reduce((s: number, a: any) => s + num(a.conversions), 0);
  const totalAdRevenue = ads.reduce((s: number, a: any) => s + num(a.revenue_attributed), 0);

  const combinedRevenue = totalAdRevenue + Math.round(liveClosedWonValue * 0.45);
  const blendedRoas = totalSpend > 0 ? Number((combinedRevenue / totalSpend).toFixed(2)) : 0;
  const avgCtr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;
  const avgCpl = totalAdConversions > 0 ? Math.round(totalSpend / totalAdConversions) : 0;

  // Social KPIs
  const totalFollowers = socialAccounts.reduce((s: number, a: any) => s + num(a.followers), 0);
  const totalSocialReach = socialAccounts.reduce((s: number, a: any) => s + num(a.reach), 0);
  const avgEr =
    socialAccounts.length > 0
      ? Number(
          (
            socialAccounts.reduce((s: number, a: any) => s + num(a.engagement_rate), 0) /
            socialAccounts.length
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
  const totalSql = Math.max(activeSalesDeals.length, qualifiedLeads + pushedToSalesCount);
  const totalWonCount = wonDeals.length;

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
      live_deals_count: activeSalesDeals.length,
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
    best_time_heatmap: buildBestTimeHeatmap(),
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
    brand_assets: [...assets, ...driveAssets],
    pulse_settings: mh.pulse_settings,
    workspace_users: workspaceUsers,
  };
}

export function registerMarketingHubRoutes(app: Express, deps: MarketingHubDeps) {
  const { db, getReqUser, saveDbToFile, broadcast, createNotification, ensureDirectDmConversation } = deps;

  const requireAuth = (req: Request, res: Response) => {
    const user = getReqUser(req);
    if (!user) {
      res.status(401).json({ detail: "Unauthorized" });
      return null;
    }
    if (user.role !== "super_admin") {
      res.status(403).json({ detail: "Fitur Marketing Hub saat ini hanya tersedia untuk Super Admin." });
      return null;
    }
    return user;
  };

  // GET Overview + All Collections
  app.get("/api/marketing/overview", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const range = str(req.query.range, "4w");
    const brand = str(req.query.brand, "all");
    res.json(buildMarketingOverview(db, range, brand));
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
  app.post("/api/marketing/social/accounts", (req: Request, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const mh = ensureMarketingHubData(db);
    const b = req.body || {};
    const handle = str(b.handle);
    if (!handle) return res.status(400).json({ detail: "Handle akun wajib diisi" });
    const item = {
      id: uid("msoc"),
      platform: str(b.platform, "instagram"),
      handle: handle.startsWith("@") || b.platform === "linkedin" ? handle : `@${handle}`,
      name: str(b.name, handle),
      brand: str(b.brand, mh.brands[0] || "ASLI RI Korporat"),
      followers: num(b.followers, 0),
      follower_growth_pct: num(b.follower_growth_pct, 0),
      reach: num(b.reach, 0),
      impressions: num(b.impressions, 0),
      profile_visits: num(b.profile_visits, 0),
      website_clicks: num(b.website_clicks, 0),
      engagement_rate: num(b.engagement_rate, 0),
      saves: num(b.saves, 0),
      shares: num(b.shares, 0),
      posts_this_month: num(b.posts_this_month, 0),
      updated_at: nowIso(),
    };
    mh.social_accounts.push(item);
    saveDbToFile(false);
    broadcast({ type: "marketing:changed" });
    res.status(201).json(item);
  });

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

    const newDeal = {
      id: dealId,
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
