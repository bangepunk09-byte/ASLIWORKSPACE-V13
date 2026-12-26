import type {
  EmailBlock,
  EmailBlockType,
  EmailBuilderData,
  EmailTheme,
} from "../studioTypes";

export type EmailTemplateCategory =
  | "Biometrik & e-KYC"
  | "Event & Tiket"
  | "Promo"
  | "Transaksional";

export interface EmailTemplatePreset {
  id: string;
  name: string;
  category: EmailTemplateCategory;
  description: string;
  accent: string;
  data: EmailBuilderData;
}

export const EMAIL_TEMPLATE_CATEGORIES: EmailTemplateCategory[] = [
  "Biometrik & e-KYC",
  "Event & Tiket",
  "Promo",
  "Transaksional",
];

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg.trim())}`;
}

export const EMAIL_HERO_BIOMETRIC = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 520" width="1200" height="520">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0F172A"/>
      <stop offset="60%" stop-color="#1E293B"/>
      <stop offset="100%" stop-color="#0F3A60"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="520" fill="url(#g)"/>
  <circle cx="960" cy="140" r="240" fill="#2563EB" fill-opacity="0.18"/>
  <circle cx="240" cy="460" r="200" fill="#FF5364" fill-opacity="0.16"/>
  <g transform="translate(760,95)">
    <rect x="0" y="0" width="320" height="330" rx="28" fill="#0B1220" stroke="#334155" stroke-width="2"/>
    <path d="M52 108V76a20 20 0 0 1 20-20h32M268 108V76a20 20 0 0 0-20-20h-32M52 222v32a20 20 0 0 0 20 20h32M268 222v32a20 20 0 0 1-20 20h-32" stroke="#38BDF8" stroke-width="5" stroke-linecap="round" fill="none"/>
    <circle cx="160" cy="146" r="46" fill="#1E293B" stroke="#38BDF8" stroke-width="3"/>
    <path d="M104 242c6-34 29-54 56-54s50 20 56 54" fill="#1E293B" stroke="#38BDF8" stroke-width="3"/>
    <line x1="66" y1="168" x2="254" y2="168" stroke="#10B981" stroke-width="4" stroke-linecap="round"/>
    <rect x="88" y="278" width="144" height="32" rx="16" fill="#10B981"/>
    <text x="160" y="299" text-anchor="middle" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="14" font-weight="700">LIVENESS 99.4%</text>
  </g>
  <g transform="translate(88,150)">
    <text x="0" y="0" fill="#38BDF8" font-family="Arial,sans-serif" font-size="22" font-weight="700" letter-spacing="3">E-KYC PLATFORM</text>
    <text x="0" y="76" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="60" font-weight="800">Passive Liveness</text>
    <text x="0" y="142" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="60" font-weight="800">Generasi Terbaru</text>
    <text x="0" y="202" fill="#CBD5E1" font-family="Arial,sans-serif" font-size="24">Verifikasi wajah real-time di bawah 0.8 detik</text>
  </g>
</svg>`);

export const EMAIL_HERO_EVENT = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 520" width="1200" height="520">
  <defs>
    <linearGradient id="ev" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FF5364"/>
      <stop offset="100%" stop-color="#E11D48"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="520" fill="url(#ev)"/>
  <circle cx="1040" cy="80" r="220" fill="#FFFFFF" fill-opacity="0.12"/>
  <circle cx="160" cy="480" r="210" fill="#0F172A" fill-opacity="0.16"/>
  <g transform="translate(88,150)">
    <text x="0" y="0" fill="#FFE4E6" font-family="Arial,sans-serif" font-size="22" font-weight="700" letter-spacing="3">ANNUAL SUMMIT 2026</text>
    <text x="0" y="78" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="62" font-weight="800">Digital Trust &amp;</text>
    <text x="0" y="146" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="62" font-weight="800">Ticketing Forum</text>
    <text x="0" y="206" fill="#FFF1F2" font-family="Arial,sans-serif" font-size="24">18 Mei 2026 · Jakarta Convention Center</text>
  </g>
  <g transform="translate(820,130)">
    <rect x="0" y="0" width="290" height="260" rx="24" fill="#FFFFFF"/>
    <text x="32" y="56" fill="#E11D48" font-family="Arial,sans-serif" font-size="16" font-weight="700" letter-spacing="2">VIP PASS</text>
    <text x="32" y="114" fill="#0F172A" font-family="Arial,sans-serif" font-size="44" font-weight="800">GATE B2</text>
    <line x1="32" y1="146" x2="258" y2="146" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="8,6"/>
    <text x="32" y="190" fill="#64748B" font-family="Arial,sans-serif" font-size="16" font-weight="600">SEAT</text>
    <text x="32" y="224" fill="#0F172A" font-family="Arial,sans-serif" font-size="28" font-weight="800">A-14</text>
    <text x="164" y="190" fill="#64748B" font-family="Arial,sans-serif" font-size="16" font-weight="600">CHECK-IN</text>
    <text x="164" y="224" fill="#0F172A" font-family="Arial,sans-serif" font-size="28" font-weight="800">08:30</text>
  </g>
</svg>`);

export const EMAIL_HERO_PROMO = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 500" width="1200" height="500">
  <defs>
    <linearGradient id="pr" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#064E3B"/>
      <stop offset="100%" stop-color="#047857"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="500" fill="url(#pr)"/>
  <circle cx="980" cy="400" r="240" fill="#34D399" fill-opacity="0.2"/>
  <g transform="translate(88,155)">
    <text x="0" y="0" fill="#A7F3D0" font-family="Arial,sans-serif" font-size="22" font-weight="700" letter-spacing="3">PENAWARAN TERBATAS</text>
    <text x="0" y="84" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="72" font-weight="800">Hemat 30%</text>
    <text x="0" y="144" fill="#ECFDF5" font-family="Arial,sans-serif" font-size="28">Paket Integrasi API Biometrik &amp; e-Sign</text>
  </g>
</svg>`);

export const EMAIL_VIDEO_THUMB_DEMO = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="vt" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#1E3A8A"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#vt)"/>
  <circle cx="1060" cy="140" r="260" fill="#38BDF8" fill-opacity="0.16"/>
  <circle cx="220" cy="620" r="220" fill="#FF5364" fill-opacity="0.18"/>
  <text x="640" y="210" text-anchor="middle" fill="#93C5FD" font-family="Arial,sans-serif" font-size="26" font-weight="700" letter-spacing="4">VIDEO DEMO PRODUK</text>
  <text x="640" y="545" text-anchor="middle" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="40" font-weight="800">Tempel link YouTube di inspector kanan</text>
  <text x="640" y="596" text-anchor="middle" fill="#CBD5E1" font-family="Arial,sans-serif" font-size="24">Thumbnail HD otomatis terpasang sebagai mockup video</text>
</svg>`);

export const EMAIL_HERO_WEBFLOW_DARK = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 620" width="1200" height="620">
  <defs>
    <radialGradient id="wf1" cx="85%" cy="18%" r="65%">
      <stop offset="0%" stop-color="#146EF5" stop-opacity="0.95"/>
      <stop offset="48%" stop-color="#062B75" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#020611" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="wf2" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#030712"/>
      <stop offset="100%" stop-color="#07122B"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="620" fill="url(#wf2)"/>
  <ellipse cx="980" cy="400" rx="520" ry="380" fill="none" stroke="#146EF5" stroke-opacity="0.35" stroke-width="46"/>
  <ellipse cx="1010" cy="360" rx="390" ry="270" fill="none" stroke="#2563EB" stroke-opacity="0.52" stroke-width="34"/>
  <ellipse cx="1050" cy="290" rx="260" ry="180" fill="none" stroke="#3B82F6" stroke-opacity="0.72" stroke-width="26"/>
  <rect width="1200" height="620" fill="url(#wf1)"/>
  <g transform="translate(80,86)" font-family="Plus Jakarta Sans,Arial,sans-serif">
    <text x="0" y="0" fill="#FFFFFF" font-size="26" font-weight="700">15–16 Okt</text>
    <text x="0" y="34" fill="#94A3B8" font-size="22" font-weight="400">Jakarta &amp; online</text>
    <text x="340" y="0" fill="#FFFFFF" font-size="26" font-weight="700">21–22 Okt</text>
    <text x="340" y="34" fill="#94A3B8" font-size="22" font-weight="400">Singapore</text>
  </g>
  <g transform="translate(76,390)" font-family="Plus Jakarta Sans,Arial,sans-serif">
    <text x="0" y="0" fill="#FFFFFF" font-size="146" font-weight="700" letter-spacing="-4">ASLI RI</text>
    <text x="0" y="144" fill="#FFFFFF" font-size="146" font-weight="700" letter-spacing="-4">Conf 2026</text>
  </g>
</svg>`);

export const EMAIL_HERO_APPLE_DARK = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 760" width="1200" height="760">
  <defs>
    <radialGradient id="apGlow" cx="50%" cy="50%" r="48%">
      <stop offset="0%" stop-color="#1D4ED8" stop-opacity="0.32"/>
      <stop offset="55%" stop-color="#FF5364" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="apBandR" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FF4B5C"/>
      <stop offset="100%" stop-color="#B91C1C"/>
    </linearGradient>
    <linearGradient id="apBandB" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1E3A8A"/>
      <stop offset="100%" stop-color="#0F172A"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="760" fill="#000000"/>
  <rect width="1200" height="760" fill="url(#apGlow)"/>
  <g transform="translate(260,80)">
    <path d="M120 280C220 90 540 90 610 240" fill="none" stroke="url(#apBandR)" stroke-width="110" stroke-linecap="round"/>
    <path d="M80 420C140 600 470 600 560 440" fill="none" stroke="url(#apBandB)" stroke-width="110" stroke-linecap="round"/>
    <g transform="translate(360,115) rotate(-10)">
      <rect x="0" y="0" width="230" height="295" rx="58" fill="#1F2937" stroke="#D4AF37" stroke-width="10"/>
      <rect x="18" y="18" width="194" height="259" rx="44" fill="#05070A"/>
      <polyline points="38,136 74,136 92,98 114,174 134,116 150,136 192,136" fill="none" stroke="#FF5364" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="115" y="218" text-anchor="middle" fill="#FFFFFF" font-family="Helvetica,Arial,sans-serif" font-size="38" font-weight="700">99.8%</text>
      <text x="115" y="246" text-anchor="middle" fill="#94A3B8" font-family="Helvetica,Arial,sans-serif" font-size="16">Passive Liveness</text>
    </g>
    <g transform="translate(110,275) rotate(8)">
      <rect x="0" y="0" width="235" height="305" rx="58" fill="#0F172A" stroke="#3B82F6" stroke-width="10"/>
      <rect x="18" y="18" width="199" height="269" rx="44" fill="#050810"/>
      <circle cx="117" cy="138" r="56" fill="none" stroke="#38BDF8" stroke-width="6" stroke-dasharray="14 8"/>
      <circle cx="117" cy="138" r="34" fill="#0EA5E9" fill-opacity="0.22"/>
      <text x="117" y="148" text-anchor="middle" fill="#38BDF8" font-family="Helvetica,Arial,sans-serif" font-size="24" font-weight="700">OK</text>
      <text x="117" y="236" text-anchor="middle" fill="#FFFFFF" font-family="Helvetica,Arial,sans-serif" font-size="30" font-weight="700">0.6 sec</text>
    </g>
  </g>
</svg>`);

export const ASLI_RI_LOGO_URL = "https://img.markastorage.com/qvpsz9ssc7/66f826cc8f66841c8eb7625b10d2ac.png";
export const ASLI_RI_COMPANY_NAME = "PT. Asli Rancangan Indonesia";
export const ASLI_RI_ADDRESS =
  "Bulungan Business Center (BBC) Jalan Bulungan No. 15,\nJakarta Selatan, DKI Jakarta Indonesia-12130";
export const ASLI_RI_COPYRIGHT = "© 2026 PT Asli Rancangan Indonesia. All rights reserved.";

function makeAsliSocialLinks() {
  return [
    { id: makeEmailBlockId("soc"), label: "LinkedIn", url: "https://www.linkedin.com/company/asliri/posts/?feedView=all" },
    { id: makeEmailBlockId("soc"), label: "Instagram", url: "https://www.instagram.com/asliriid/" },
    { id: makeEmailBlockId("soc"), label: "YouTube", url: "https://www.youtube.com/@asliriid" },
    { id: makeEmailBlockId("soc"), label: "Facebook", url: "https://www.facebook.com/asliriid/?locale=id_ID" },
  ];
}

let seq = 1;
export function makeEmailBlockId(prefix: string): string {
  seq += 1;
  return `eb_${prefix}_${Date.now().toString(36)}_${seq.toString(36)}`;
}

export const DEFAULT_EMAIL_THEME: EmailTheme = {
  outerBg: "#F1F5F9",
  paperBg: "#FFFFFF",
  contentWidth: 600,
  cardRadius: 16,
  accentColor: "#FF5364",
  textColor: "#0F172A",
  mutedColor: "#64748B",
  borderColor: "#E2E8F0",
  fontStack: "jakarta",
};

export interface EmailBlockCatalogItem {
  type: EmailBlockType;
  label: string;
  description: string;
  group: "Struktur" | "Konten" | "Media & Aksi";
}

export const EMAIL_BLOCK_CATALOG: EmailBlockCatalogItem[] = [
  { type: "header", label: "Header / Logo", description: "Identitas merek & tautan", group: "Struktur" },
  { type: "hero", label: "Hero Banner", description: "Gambar besar, judul & CTA", group: "Struktur" },
  { type: "columns", label: "2 Kolom Kartu", description: "Fitur / ringkasan berdampingan", group: "Struktur" },
  { type: "footer", label: "Footer Legal", description: "Alamat & link unsubscribe", group: "Struktur" },
  { type: "heading", label: "Judul Bagian", description: "Headline ringkas", group: "Konten" },
  { type: "text", label: "Paragraf", description: "Isi pesan multi-baris", group: "Konten" },
  { type: "callout", label: "Kartu Info / OTP", description: "Sorotan info atau kode", group: "Konten" },
  { type: "divider", label: "Garis Pemisah", description: "Garis solid atau putus", group: "Konten" },
  { type: "spacer", label: "Jarak Kosong", description: "Spasi vertikal antar blok", group: "Konten" },
  { type: "button", label: "Button Hyperlink", description: "Tombol CTA dengan URL", group: "Media & Aksi" },
  { type: "youtube", label: "Video YouTube", description: "Mockup play + thumbnail HD", group: "Media & Aksi" },
  { type: "image", label: "Gambar", description: "Foto/ilustrasi klik-able", group: "Media & Aksi" },
  { type: "social", label: "Tautan Sosial", description: "Deretan link kanal resmi", group: "Media & Aksi" },
];

export function createEmailBlock(type: EmailBlockType, theme: EmailTheme = DEFAULT_EMAIL_THEME): EmailBlock {
  const id = makeEmailBlockId(type);
  switch (type) {
    case "header":
      return {
        id,
        type: "header",
        brandName: "ASLI RI",
        tagline: "",
        logoUrl: ASLI_RI_LOGO_URL,
        logoHeight: 48,
        linkUrl: "https://asliri.id",
        align: "center",
        bgColor: "#F7F9FD",
        showBorderBottom: false,
        paddingTop: 18,
        paddingBottom: 14,
        paddingX: 24,
      };
    case "hero":
      return {
        id,
        type: "hero",
        imageUrl: EMAIL_HERO_BIOMETRIC,
        imageAlt: "Banner utama email",
        eyebrow: "Pembaruan Produk",
        title: "Pengalaman verifikasi yang lebih cepat & aman",
        subtitle: "Kami menghadirkan peningkatan terbaru untuk mempercepat proses onboarding pelanggan dan mengurangi risiko fraud.",
        ctaLabel: "Pelajari Selengkapnya",
        ctaUrl: "https://asliri.id",
        ctaBgColor: theme.accentColor,
        ctaTextColor: "#FFFFFF",
        align: "left",
        paddingTop: 28,
        paddingBottom: 24,
        paddingX: 32,
      };
    case "heading":
      return {
        id,
        type: "heading",
        text: "Sorotan Utama Bulan Ini",
        size: 22,
        align: "left",
        paddingTop: 16,
        paddingBottom: 6,
        paddingX: 32,
      };
    case "text":
      return {
        id,
        type: "text",
        text: "Halo Tim,\n\nBerikut ringkasan fitur dan pembaruan penting yang sudah dapat langsung digunakan di dashboard Anda hari ini.",
        size: 15,
        lineHeight: 1.65,
        align: "left",
        paddingTop: 8,
        paddingBottom: 16,
        paddingX: 32,
      };
    case "image":
      return {
        id,
        type: "image",
        src: EMAIL_HERO_PROMO,
        alt: "Ilustrasi promo atau fitur",
        linkUrl: "https://asliri.id",
        caption: "Klik gambar untuk membuka halaman detail.",
        radius: 12,
        fullWidth: true,
        align: "center",
        paddingTop: 12,
        paddingBottom: 16,
        paddingX: 32,
      };
    case "youtube":
      return {
        id,
        type: "youtube",
        youtubeUrl: "",
        videoId: "",
        customThumbnailUrl: EMAIL_VIDEO_THUMB_DEMO,
        title: "Tonton Demo Lengkap Produk (2 Menit)",
        duration: "02:18",
        caption: "Lihat cara kerja verifikasi biometrik secara real-time langsung dari browser.",
        playStyle: "youtube-red",
        frameStyle: "browser",
        showPlayOverlay: true,
        showWatchLink: true,
        watchLinkLabel: "Tonton Video di YouTube →",
        paddingTop: 16,
        paddingBottom: 20,
        paddingX: 32,
      };
    case "button":
      return {
        id,
        type: "button",
        label: "Buka Dashboard Sekarang",
        url: "https://asliri.id",
        buttonColor: theme.accentColor,
        textColor: "#FFFFFF",
        radius: "rounded",
        align: "left",
        fullWidth: false,
        openInNewTab: true,
        paddingTop: 12,
        paddingBottom: 20,
        paddingX: 32,
      };
    case "columns":
      return {
        id,
        type: "columns",
        cardBg: "#F8FAFC",
        borderColor: theme.borderColor,
        paddingTop: 12,
        paddingBottom: 20,
        paddingX: 32,
        items: [
          {
            id: makeEmailBlockId("col"),
            eyebrow: "Fitur 01",
            title: "Akurasi 99.4%",
            body: "Deteksi passive liveness terbaru menjaga proses onboarding tetap mulus tanpa kedip.",
            linkLabel: "Lihat Detail",
            linkUrl: "https://asliri.id",
          },
          {
            id: makeEmailBlockId("col"),
            eyebrow: "Fitur 02",
            title: "Integrasi Cepat",
            body: "Satu endpoint REST API dengan dokumentasi siap pakai untuk tim backend Anda.",
            linkLabel: "Baca Docs",
            linkUrl: "https://asliri.id",
          },
        ],
      };
    case "callout":
      return {
        id,
        type: "callout",
        eyebrow: "Informasi Penting",
        title: "Kode Verifikasi Anda",
        highlightCode: "482 910",
        body: "Kode berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun termasuk staf kami.",
        calloutBg: "#F8FAFC",
        borderColor: "#CBD5E1",
        accentColor: theme.accentColor,
        align: "center",
        paddingTop: 12,
        paddingBottom: 20,
        paddingX: 32,
      };
    case "divider":
      return {
        id,
        type: "divider",
        color: theme.borderColor,
        thickness: 1,
        style: "solid",
        paddingTop: 12,
        paddingBottom: 12,
        paddingX: 32,
      };
    case "spacer":
      return {
        id,
        type: "spacer",
        height: 24,
        paddingTop: 0,
        paddingBottom: 0,
        paddingX: 0,
      };
    case "social":
      return {
        id,
        type: "social",
        heading: "",
        align: "center",
        linkColor: theme.mutedColor,
        paddingTop: 20,
        paddingBottom: 8,
        paddingX: 24,
        links: makeAsliSocialLinks(),
      };
    case "footer":
      return {
        id,
        type: "footer",
        companyName: ASLI_RI_COMPANY_NAME,
        address: ASLI_RI_ADDRESS,
        copyright: ASLI_RI_COPYRIGHT,
        note: "",
        unsubscribeLabel: "Berhenti berlangganan",
        unsubscribeUrl: "https://asliri.id/unsubscribe",
        preferencesLabel: "",
        preferencesUrl: "",
        align: "center",
        showBorderTop: false,
        paddingTop: 10,
        paddingBottom: 28,
        paddingX: 24,
      };
  }
}

export function createBlankEmailData(): EmailBuilderData {
  const theme: EmailTheme = { ...DEFAULT_EMAIL_THEME };
  return {
    subject: "Pembaruan Produk & Newsletter",
    preheader: "Lihat ringkasan fitur terbaru dan tonton video demo singkat kami.",
    theme,
    blocks: [
      createEmailBlock("header", theme),
      createEmailBlock("hero", theme),
      createEmailBlock("heading", theme),
      createEmailBlock("text", theme),
      createEmailBlock("youtube", theme),
      createEmailBlock("button", theme),
      createEmailBlock("social", theme),
      createEmailBlock("footer", theme),
    ],
  };
}

export const EMAIL_TEMPLATE_PRESETS: EmailTemplatePreset[] = [];

export function cloneEmailData(data: EmailBuilderData): EmailBuilderData {
  return JSON.parse(JSON.stringify(data));
}
