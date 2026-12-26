import {
  DEFAULT_PHOTO_BASIC,
  DEFAULT_PHOTO_COLOR,
  DEFAULT_PHOTO_FILTERS,
  type DocumentProjectData,
  type GraphicNode,
  type GraphicProjectData,
  type PhotoProjectData,
  type PresentationProjectData,
  type StudioModuleId,
  type StudioTemplate,
  type VideoProjectData,
} from "./studioTypes";
import { createBlankEmailData } from "./email/emailTemplates";

// Crisp procedural SVG Data URL sample photo (zero external broken hotlinks)
export function createSampleStudioPhotoDataUrl(variant: "editorial" | "product" | "architecture"): string {
  if (variant === "product") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0F172A"/><stop offset="60%" stop-color="#1E293B"/><stop offset="100%" stop-color="#334155"/></linearGradient>
        <radialGradient id="spot" cx="50%" cy="42%" r="48%"><stop offset="0%" stop-color="#FF5364" stop-opacity="0.45"/><stop offset="100%" stop-color="#0F172A" stop-opacity="0"/></radialGradient>
        <linearGradient id="ped" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#E2E8F0"/><stop offset="100%" stop-color="#94A3B8"/></linearGradient>
        <linearGradient id="bottle" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FF6B7B"/><stop offset="50%" stop-color="#FF5364"/><stop offset="100%" stop-color="#9F1239"/></linearGradient>
      </defs>
      <rect width="1200" height="800" fill="url(#bg)"/>
      <rect width="1200" height="800" fill="url(#spot)"/>
      <ellipse cx="600" cy="620" rx="280" ry="44" fill="#020617" opacity="0.45"/>
      <rect x="430" y="540" width="340" height="90" rx="18" fill="url(#ped)"/>
      <rect x="520" y="210" width="160" height="330" rx="32" fill="url(#bottle)"/>
      <rect x="556" y="150" width="88" height="64" rx="12" fill="#0F172A"/>
      <rect x="546" y="290" width="108" height="140" rx="10" fill="#FFFFFF" opacity="0.94"/>
      <text x="600" y="352" font-family="DM Sans, sans-serif" font-size="22" font-weight="700" fill="#0F172A" text-anchor="middle">ASLI</text>
      <text x="600" y="382" font-family="DM Sans, sans-serif" font-size="13" font-weight="600" fill="#64748B" text-anchor="middle" letter-spacing="3">EDITION</text>
      <circle cx="910" cy="210" r="90" fill="#FFFFFF" opacity="0.06"/>
      <circle cx="290" cy="500" r="130" fill="#FF5364" opacity="0.09"/>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  if (variant === "architecture") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1E3A8A"/><stop offset="55%" stop-color="#3B82F6"/><stop offset="100%" stop-color="#FDE68A"/></linearGradient>
        <linearGradient id="b1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0F172A"/><stop offset="100%" stop-color="#334155"/></linearGradient>
      </defs>
      <rect width="1200" height="800" fill="url(#sky)"/>
      <circle cx="920" cy="190" r="76" fill="#FEF3C7" opacity="0.92"/>
      <polygon points="140,800 140,220 460,140 460,800" fill="url(#b1)"/>
      <polygon points="460,800 460,140 620,200 620,800" fill="#475569"/>
      <polygon points="690,800 690,300 1040,250 1040,800" fill="#1E293B"/>
      <g fill="#F8FAFC" opacity="0.22">
        <rect x="190" y="260" width="220" height="18"/><rect x="190" y="310" width="220" height="18"/>
        <rect x="190" y="360" width="220" height="18"/><rect x="190" y="410" width="220" height="18"/>
        <rect x="190" y="460" width="220" height="18"/><rect x="190" y="510" width="220" height="18"/>
        <rect x="730" y="340" width="260" height="14"/><rect x="730" y="385" width="260" height="14"/>
        <rect x="730" y="430" width="260" height="14"/><rect x="730" y="475" width="260" height="14"/>
      </g>
      <rect x="0" y="720" width="1200" height="80" fill="#0F172A"/>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
    <defs>
      <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0F172A"/><stop offset="48%" stop-color="#1E293B"/><stop offset="100%" stop-color="#4C1D95"/></linearGradient>
      <radialGradient id="sun" cx="68%" cy="32%" r="42%"><stop offset="0%" stop-color="#FF5364" stop-opacity="0.9"/><stop offset="50%" stop-color="#FB923C" stop-opacity="0.45"/><stop offset="100%" stop-color="#0F172A" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="1200" height="800" fill="url(#g1)"/>
    <rect width="1200" height="800" fill="url(#sun)"/>
    <path d="M0 560 Q 260 410 560 520 T 1200 470 L 1200 800 L 0 800 Z" fill="#0F172A" opacity="0.82"/>
    <path d="M0 640 Q 340 530 680 620 T 1200 580 L 1200 800 L 0 800 Z" fill="#1E293B" opacity="0.92"/>
    <circle cx="815" cy="255" r="78" fill="#FFF1F2" opacity="0.92"/>
    <rect x="120" y="130" width="220" height="4" fill="#FF5364"/>
    <text x="120" y="192" font-family="DM Sans, sans-serif" font-size="44" font-weight="700" fill="#FFFFFF">STUDIO RAW</text>
    <text x="120" y="232" font-family="DM Sans, sans-serif" font-size="18" fill="#CBD5E1">Sample Canvas · Unggah foto Anda untuk retouching presisi</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createBlankGraphicData(presetWidth = 1080, presetHeight = 1350, presetName = "Instagram Post"): GraphicProjectData {
  return {
    artboards: [
      {
        id: "ab_1",
        name: presetName,
        x: 120,
        y: 100,
        width: presetWidth,
        height: presetHeight,
        background: { type: "solid", color: "#FFFFFF" },
      },
    ],
    nodes: [],
    guides: [],
    recentColors: ["#0F172A", "#FF5364", "#334155", "#F5F7FB", "#FFFFFF", "#2563EB"],
  };
}

export function createBlankPhotoData(variant: "editorial" | "product" | "architecture" = "editorial"): PhotoProjectData {
  return {
    imageSrc: createSampleStudioPhotoDataUrl(variant),
    imageWidth: 1200,
    imageHeight: 800,
    rotation: 0,
    flipH: false,
    flipV: false,
    straighten: 0,
    crop: null,
    basicEnabled: true,
    basic: { ...DEFAULT_PHOTO_BASIC },
    color: JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
    filters: { ...DEFAULT_PHOTO_FILTERS },
    layers: [
      {
        id: "lyr_base",
        name: "Background Image",
        type: "base",
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: "source-over",
      },
    ],
  };
}

export function photoProjectToGraphicProject(
  photo: PhotoProjectData,
  artboardName = "Photo Studio"
): GraphicProjectData {
  const w = Math.max(400, photo.imageWidth || 1200);
  const h = Math.max(300, photo.imageHeight || 800);
  const imgNode: GraphicNode = {
    id: "nd_photo_main",
    artboardId: "ab_1",
    type: "image",
    name: "Foto Utama",
    x: 0,
    y: 0,
    width: w,
    height: h,
    rotation: photo.rotation || 0,
    opacity: 1,
    flipX: Boolean(photo.flipH),
    flipY: Boolean(photo.flipV),
    fill: { type: "solid", color: "#0F172A" },
    src: photo.imageSrc,
    originalSrc: photo.imageSrc,
    imageFit: "cover",
    straighten: photo.straighten || 0,
    basicEnabled: photo.basicEnabled ?? true,
    basic: photo.basic ? { ...photo.basic } : { ...DEFAULT_PHOTO_BASIC },
    color: photo.color ? JSON.parse(JSON.stringify(photo.color)) : JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
    filters: photo.filters ? { ...photo.filters } : { ...DEFAULT_PHOTO_FILTERS },
    blendMode: "source-over",
  };
  return {
    artboards: [
      {
        id: "ab_1",
        name: artboardName,
        x: 100,
        y: 80,
        width: w,
        height: h,
        background: { type: "solid", color: "#FFFFFF" },
      },
    ],
    nodes: [imgNode],
    guides: [],
    recentColors: ["#0F172A", "#FF5364", "#334155", "#FFFFFF", "#2563EB"],
  };
}

export function createPhotoGraphicData(
  imageUrl?: string,
  width = 1200,
  height = 800,
  variant: "editorial" | "product" | "architecture" = "editorial"
): GraphicProjectData {
  const base = createBlankPhotoData(variant);
  if (imageUrl) {
    base.imageSrc = imageUrl;
    base.imageWidth = width;
    base.imageHeight = height;
  }
  return photoProjectToGraphicProject(base, "Edit Foto");
}

export function createBlankVideoData(width = 1920, height = 1080): VideoProjectData {
  return {
    width,
    height,
    fps: 30,
    duration: 12,
    background: "#0F172A",
    tracks: [
      { id: "trk_text", name: "Teks & Subtitle", type: "text" },
      { id: "trk_overlay", name: "Overlay & Visual", type: "overlay" },
      { id: "trk_video", name: "Video Utama", type: "video" },
      { id: "trk_audio", name: "Audio & Musik", type: "audio" },
    ],
    clips: [
      {
        id: "clp_bg1",
        trackId: "trk_video",
        type: "color",
        name: "Intro Deep Navy",
        start: 0,
        duration: 5.5,
        trimStart: 0,
        color: "#0F172A",
        x: 50,
        y: 50,
        scale: 1,
        rotation: 0,
        opacity: 1,
        speed: 1,
        transitionIn: "fade",
        transitionDuration: 0.6,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        volume: 1,
        fadeIn: 0,
        fadeOut: 0,
      },
      {
        id: "clp_bg2",
        trackId: "trk_video",
        type: "color",
        name: "Scene Coral Accent",
        start: 5.5,
        duration: 6.5,
        trimStart: 0,
        color: "#1E293B",
        x: 50,
        y: 50,
        scale: 1,
        rotation: 0,
        opacity: 1,
        speed: 1,
        transitionIn: "slide-left",
        transitionDuration: 0.7,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        volume: 1,
        fadeIn: 0,
        fadeOut: 0,
      },
      {
        id: "clp_title1",
        trackId: "trk_text",
        type: "text",
        name: "Headline Pembuka",
        start: 0.4,
        duration: 4.8,
        trimStart: 0,
        text: "ASLISPACE CREATIVE STUDIO",
        fontFamily: "DM Sans",
        fontSize: 72,
        textColor: "#FFFFFF",
        textBg: "transparent",
        x: 50,
        y: 46,
        scale: 1,
        rotation: 0,
        opacity: 1,
        keyframeEnd: { enabled: true, x: 50, y: 42, scale: 1.06, rotation: 0, opacity: 1 },
        speed: 1,
        transitionIn: "slide-up",
        transitionDuration: 0.7,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        volume: 1,
        fadeIn: 0,
        fadeOut: 0,
      },
      {
        id: "clp_title2",
        trackId: "trk_text",
        type: "text",
        name: "Call To Action",
        start: 5.8,
        duration: 5.5,
        trimStart: 0,
        text: "Bangun Visual Profesional Lebih Cepat",
        fontFamily: "DM Sans",
        fontSize: 56,
        textColor: "#FFFFFF",
        textBg: "#FF5364",
        x: 50,
        y: 50,
        scale: 1,
        rotation: 0,
        opacity: 1,
        speed: 1,
        transitionIn: "zoom",
        transitionDuration: 0.6,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        volume: 1,
        fadeIn: 0,
        fadeOut: 0,
      },
    ],
  };
}

export function createBlankPresentationData(): PresentationProjectData {
  return {
    themeId: "asli_navy",
    slides: [
      {
        id: "sld_1",
        title: "Cover Slide",
        layout: "title",
        background: "#0F172A",
        transition: "fade",
        notes: "Perkenalkan agenda utama presentasi dan konteks tim.",
        elements: [
          {
            id: "el_bar1",
            type: "shape",
            shapeKind: "rounded",
            x: 88,
            y: 140,
            width: 84,
            height: 8,
            fill: "#FF5364",
            animation: "fade",
          },
          {
            id: "el_h1",
            type: "text",
            x: 88,
            y: 175,
            width: 960,
            height: 160,
            text: "Strategi Pertumbuhan\nProduk & Brand 2026",
            fontFamily: "DM Sans",
            fontSize: 64,
            fontWeight: 700,
            color: "#FFFFFF",
            align: "left",
            animation: "slide-up",
          },
          {
            id: "el_sub1",
            type: "text",
            x: 88,
            y: 365,
            width: 760,
            height: 70,
            text: "Disusun oleh Tim Kreatif & Strategi · ASLISPACE Workspace",
            fontFamily: "DM Sans",
            fontSize: 22,
            fontWeight: 400,
            color: "#94A3B8",
            align: "left",
            animation: "fade",
          },
        ],
      },
      {
        id: "sld_2",
        title: "Kinerja & Metrik Utama",
        layout: "kpi",
        background: "#FFFFFF",
        transition: "slide",
        notes: "Soroti pertumbuhan kuartal terakhir dan konversi kampanye.",
        elements: [
          {
            id: "el_s2_title",
            type: "text",
            x: 72,
            y: 58,
            width: 800,
            height: 60,
            text: "Ringkasan Performa Kuartal",
            fontFamily: "DM Sans",
            fontSize: 38,
            fontWeight: 700,
            color: "#0F172A",
            align: "left",
          },
          {
            id: "el_s2_chart",
            type: "chart",
            chartType: "bar",
            x: 72,
            y: 150,
            width: 680,
            height: 440,
            chartData: [
              { label: "Q1", value: 42, color: "#0F172A" },
              { label: "Q2", value: 58, color: "#1E293B" },
              { label: "Q3", value: 74, color: "#334155" },
              { label: "Q4", value: 96, color: "#FF5364" },
            ],
          },
          {
            id: "el_s2_table",
            type: "table",
            x: 790,
            y: 150,
            width: 420,
            height: 290,
            tableRows: [
              ["Metrik", "Target", "Realisasi"],
              ["Akuisisi", "1.200", "1.480"],
              ["Retensi", "85%", "91%"],
              ["NPS Skor", "62", "74"],
            ],
          },
        ],
      },
      {
        id: "sld_3",
        title: "Rencana Aksi Berikutnya",
        layout: "content",
        background: "#F5F7FB",
        transition: "fade",
        notes: "Tutup sesi dengan tiga prioritas eksekusi.",
        elements: [
          {
            id: "el_s3_h",
            type: "text",
            x: 72,
            y: 64,
            width: 800,
            height: 60,
            text: "Prioritas Eksekusi 90 Hari",
            fontFamily: "DM Sans",
            fontSize: 40,
            fontWeight: 700,
            color: "#0F172A",
            align: "left",
          },
          {
            id: "el_s3_body",
            type: "text",
            x: 72,
            y: 160,
            width: 1080,
            height: 420,
            text: "01. Standarisasi sistem visual kampanye di seluruh kanal digital.\n\n02. Peluncuran materi penjualan dan company profile versi terbaru.\n\n03. Evaluasi mingguan metrik kreatif berbasis data performa.",
            fontFamily: "DM Sans",
            fontSize: 26,
            fontWeight: 500,
            color: "#334155",
            align: "left",
          },
        ],
      },
    ],
  };
}

export function createBlankDocumentData(): DocumentProjectData {
  return {
    pageSize: "A4",
    orientation: "portrait",
    margins: { top: 64, right: 64, bottom: 64, left: 64 },
    headerText: "ASLISPACE · Dokumen Resmi",
    footerText: "Rahasia Internal — Disusun di ASLI Studio",
    showPageNumbers: true,
    defaultFont: "DM Sans",
    defaultFontSize: 14,
    pages: [
      {
        id: "pg_1",
        html: `<h1>Creative &amp; Campaign Brief</h1>
<p><strong>Tanggal:</strong> ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })} &nbsp;·&nbsp; <strong>Status:</strong> Draft Aktif</p>
<h2>1. Ringkasan Eksekutif</h2>
<p>Dokumen ini merangkum tujuan utama, target audiens, ruang lingkup materi visual, serta jadwal produksi untuk kampanye kuartal berjalan agar seluruh tim kreatif, pemasaran, dan manajemen memiliki acuan yang seragam.</p>
<h2>2. Ruang Lingkup Deliverable</h2>
<ul>
  <li>Paket konten media sosial multi-rasio (Instagram Post 1:1, Story 9:16, LinkedIn).</li>
  <li>Materi presentasi pitch deck untuk presentasi klien dan pemangku kepentingan.</li>
  <li>Aset foto produk ter-retouch dengan standar warna korporat ASLISPACE.</li>
</ul>
<h2>3. Jadwal &amp; Penanggung Jawab</h2>
<table style="width:100%;border-collapse:collapse;margin:12px 0;">
  <thead>
    <tr style="background:#0F172A;color:#FFFFFF;">
      <th style="padding:8px 12px;text-align:left;border:1px solid #CBD5E1;">Tahapan</th>
      <th style="padding:8px 12px;text-align:left;border:1px solid #CBD5E1;">PIC</th>
      <th style="padding:8px 12px;text-align:left;border:1px solid #CBD5E1;">Target Selesai</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Konsep &amp; Moodboard</td>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Tim Desain</td>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Minggu 1</td>
    </tr>
    <tr>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Produksi Visual &amp; Video</td>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Creative Studio</td>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Minggu 2</td>
    </tr>
    <tr>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Final Review &amp; Publikasi</td>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Marketing Lead</td>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Minggu 3</td>
    </tr>
  </tbody>
</table>`,
      },
    ],
  };
}

export function createDefaultDataForModule(moduleId: StudioModuleId): any {
  switch (moduleId) {
    case "graphic":
      return createBlankGraphicData();
    case "photo":
      return createBlankPhotoData("editorial");
    case "video":
      return createBlankVideoData(1920, 1080);
    case "presentation":
      return createBlankPresentationData();
    case "document":
      return createBlankDocumentData();
    case "email":
      return createBlankEmailData();
  }
}

export const BUILTIN_STUDIO_TEMPLATES: StudioTemplate[] = [
  // ============ GRAPHIC DESIGN TEMPLATES ============
  {
    id: "tpl_gfx_multi_campaign",
    name: "Multi-Artboard Campaign Pack",
    module: "graphic",
    category: "Social Media",
    description: "3 artboard sekaligus: Instagram Post (1080×1350), Story (9:16), dan LinkedIn Banner dalam satu kanvas.",
    accent: "#FF5364",
    dimensionsLabel: "3 Artboards",
    data: {
      artboards: [
        { id: "ab_ig", name: "IG Post 1080×1350", x: 60, y: 100, width: 1080, height: 1350, background: { type: "solid", color: "#0F172A" } },
        { id: "ab_story", name: "IG Story 1080×1920", x: 1260, y: 100, width: 1080, height: 1920, background: { type: "linear", color: "#0F172A", gradientFrom: "#0F172A", gradientTo: "#1E293B", gradientAngle: 145 } },
        { id: "ab_li", name: "LinkedIn 1200×630", x: 60, y: 1580, width: 1200, height: 630, background: { type: "solid", color: "#FFFFFF" } },
      ],
      nodes: [
        { id: "n1", artboardId: "ab_ig", type: "rect", name: "Coral Glow", x: 740, y: -90, width: 420, height: 420, rotation: 24, opacity: 0.18, fill: { type: "solid", color: "#FF5364" }, cornerRadius: 64 },
        { id: "n2", artboardId: "ab_ig", type: "rect", name: "Accent Bar", x: 96, y: 110, width: 96, height: 10, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FF5364" }, cornerRadius: 5 },
        { id: "n3", artboardId: "ab_ig", type: "text", name: "Main Title", x: 96, y: 164, width: 880, height: 340, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "PELUNCURAN\nFITUR BARU\n2026", fontFamily: "DM Sans", fontSize: 96, fontWeight: 700, lineHeight: 1.02, letterSpacing: -2, textAlign: "left" },
        { id: "n4", artboardId: "ab_ig", type: "text", name: "Body Copy", x: 96, y: 580, width: 780, height: 140, rotation: 0, opacity: 0.8, fill: { type: "solid", color: "#CBD5E1" }, text: "Workflow kreatif terpadu untuk seluruh tim desain, pemasaran, dan korporat.", fontFamily: "DM Sans", fontSize: 32, fontWeight: 400, lineHeight: 1.4, textAlign: "left" },
        { id: "n5", artboardId: "ab_ig", type: "rect", name: "CTA Pill", x: 96, y: 1120, width: 320, height: 84, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FF5364" }, cornerRadius: 16 },
        { id: "n6", artboardId: "ab_ig", type: "text", name: "CTA Text", x: 96, y: 1142, width: 320, height: 44, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "COBA SEKARANG", fontFamily: "DM Sans", fontSize: 26, fontWeight: 700, textAlign: "center", letterSpacing: 1.5 },
        { id: "n7", artboardId: "ab_story", type: "text", name: "Story Eyebrow", x: 96, y: 240, width: 888, height: 48, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FF5364" }, text: "ASLISPACE STUDIO", fontFamily: "DM Sans", fontSize: 28, fontWeight: 700, letterSpacing: 4, textAlign: "center" },
        { id: "n8", artboardId: "ab_story", type: "text", name: "Story Headline", x: 96, y: 340, width: 888, height: 360, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "Desain Tanpa Batas dalam Satu Ekosistem", fontFamily: "DM Sans", fontSize: 82, fontWeight: 700, lineHeight: 1.08, textAlign: "center" },
        { id: "n9", artboardId: "ab_story", type: "circle", name: "Visual Frame", x: 240, y: 820, width: 600, height: 600, rotation: 0, opacity: 0.14, fill: { type: "solid", color: "#FF5364" } },
        { id: "n10", artboardId: "ab_li", type: "rect", name: "Side Stripe", x: 0, y: 0, width: 22, height: 630, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FF5364" } },
        { id: "n11", artboardId: "ab_li", type: "text", name: "LI Headline", x: 90, y: 140, width: 960, height: 180, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, text: "Transformasi Alur Kerja Kreatif Tim Modern", fontFamily: "DM Sans", fontSize: 58, fontWeight: 700, lineHeight: 1.12, textAlign: "left" },
        { id: "n12", artboardId: "ab_li", type: "text", name: "LI Footer", x: 90, y: 490, width: 600, height: 44, rotation: 0, opacity: 0.7, fill: { type: "solid", color: "#475569" }, text: "aslispace.id  ·  aslistudio", fontFamily: "DM Sans", fontSize: 24, fontWeight: 600, textAlign: "left" },
      ],
      guides: [],
      recentColors: ["#0F172A", "#FF5364", "#FFFFFF", "#1E293B", "#CBD5E1"],
    } as GraphicProjectData,
  },
  {
    id: "tpl_gfx_yt_thumb",
    name: "YouTube High-Impact Thumbnail",
    module: "graphic",
    category: "YouTube",
    description: "Thumbnail 1280×720 kontras tinggi dengan tipografi bold dan aksen merah ASLISPACE.",
    accent: "#0F172A",
    dimensionsLabel: "1280 × 720",
    data: {
      artboards: [
        { id: "ab_yt", name: "YouTube Thumbnail", x: 100, y: 100, width: 1280, height: 720, background: { type: "linear", color: "#0F172A", gradientFrom: "#0F172A", gradientTo: "#1E293B", gradientAngle: 120 } },
      ],
      nodes: [
        { id: "yt1", artboardId: "ab_yt", type: "rect", name: "Tag Box", x: 72, y: 84, width: 280, height: 54, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FF5364" }, cornerRadius: 8 },
        { id: "yt2", artboardId: "ab_yt", type: "text", name: "Tag Label", x: 72, y: 97, width: 280, height: 34, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "MASTERCLASS", fontFamily: "DM Sans", fontSize: 24, fontWeight: 700, letterSpacing: 2.5, textAlign: "center" },
        { id: "yt3", artboardId: "ab_yt", type: "text", name: "Title", x: 72, y: 170, width: 760, height: 360, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "DESAIN\nLEVEL PRO\nDALAM 10 MENIT", fontFamily: "Barlow Condensed", fontSize: 112, fontWeight: 800, lineHeight: 0.96, textAlign: "left" },
        { id: "yt4", artboardId: "ab_yt", type: "star", name: "Star Accent", x: 960, y: 120, width: 220, height: 220, rotation: 12, opacity: 0.9, fill: { type: "solid", color: "#FF5364" } },
      ],
      guides: [],
      recentColors: ["#0F172A", "#FF5364", "#FFFFFF", "#FACC15"],
    } as GraphicProjectData,
  },
  {
    id: "tpl_gfx_poster_a4",
    name: "Event & Conference Poster A4",
    module: "graphic",
    category: "Print & Poster",
    description: "Poster cetak A4 editorial siap ekspor PDF Print dengan komposisi tipografi modern.",
    accent: "#1E293B",
    dimensionsLabel: "A4 Print",
    data: {
      artboards: [
        { id: "ab_a4", name: "A4 Poster", x: 100, y: 80, width: 1240, height: 1754, background: { type: "solid", color: "#F5F7FB" } },
      ],
      nodes: [
        { id: "p1", artboardId: "ab_a4", type: "rect", name: "Top Navy Block", x: 0, y: 0, width: 1240, height: 640, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" } },
        { id: "p2", artboardId: "ab_a4", type: "text", name: "Event Date", x: 96, y: 110, width: 600, height: 42, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FF5364" }, text: "24 OKTOBER 2026  ·  JAKARTA", fontFamily: "DM Sans", fontSize: 28, fontWeight: 700, letterSpacing: 3, textAlign: "left" },
        { id: "p3", artboardId: "ab_a4", type: "text", name: "Event Title", x: 96, y: 185, width: 1040, height: 340, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "CREATIVE\nLEADERSHIP\nSUMMIT", fontFamily: "DM Sans", fontSize: 118, fontWeight: 700, lineHeight: 0.98, letterSpacing: -3, textAlign: "left" },
        { id: "p4", artboardId: "ab_a4", type: "text", name: "Details", x: 96, y: 740, width: 1040, height: 280, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, text: "Menghadirkan pembicara industri desain, produk, dan teknologi kreatif untuk membangun standar baru kolaborasi visual.", fontFamily: "DM Sans", fontSize: 40, fontWeight: 500, lineHeight: 1.45, textAlign: "left" },
        { id: "p5", artboardId: "ab_a4", type: "rect", name: "Bottom Accent", x: 96, y: 1520, width: 1048, height: 6, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" } },
        { id: "p6", artboardId: "ab_a4", type: "text", name: "Footer Info", x: 96, y: 1560, width: 1048, height: 50, rotation: 0, opacity: 0.8, fill: { type: "solid", color: "#334155" }, text: "REGISTRASI: EVENTS.ASLISPACE.ID   ·   KURSI TERBATAS", fontFamily: "DM Sans", fontSize: 26, fontWeight: 700, letterSpacing: 1.5, textAlign: "left" },
      ],
      guides: [],
      recentColors: ["#0F172A", "#FF5364", "#F5F7FB", "#334155"],
    } as GraphicProjectData,
  },
  {
    id: "tpl_gfx_biometric_showcase",
    name: "Biometric e-KYC Product Showcase",
    module: "graphic",
    category: "Biometrik & e-KYC",
    description: "Template presentasi & promosi produk verifikasi biometrik e-KYC dengan kartu hasil verifikasi siap edit.",
    accent: "#10B981",
    dimensionsLabel: "1080 × 1350",
    data: {
      artboards: [
        { id: "ab_bio", name: "Biometric Showcase", x: 100, y: 80, width: 1080, height: 1350, background: { type: "linear", color: "#0F172A", gradientFrom: "#0B1120", gradientTo: "#1E293B", gradientAngle: 150 } },
      ],
      nodes: [
        { id: "b1", artboardId: "ab_bio", type: "rect", name: "Top Pill", x: 84, y: 86, width: 320, height: 48, rotation: 0, opacity: 1, fill: { type: "solid", color: "#064E3B" }, cornerRadius: 24 },
        { id: "b2", artboardId: "ab_bio", type: "text", name: "Top Pill Text", x: 84, y: 98, width: 320, height: 26, rotation: 0, opacity: 1, fill: { type: "solid", color: "#34D399" }, text: "✓  LIVENESS & e-KYC 99.4%", fontFamily: "JetBrains Mono", fontSize: 18, fontWeight: 700, textAlign: "center" },
        { id: "b3", artboardId: "ab_bio", type: "text", name: "Hero Title", x: 84, y: 168, width: 912, height: 230, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "Verifikasi Wajah\nInstan & Anti-Spoof", fontFamily: "Plus Jakarta Sans", fontSize: 82, fontWeight: 800, lineHeight: 1.06, letterSpacing: -2, textAlign: "left" },
        { id: "b4", artboardId: "ab_bio", type: "text", name: "Hero Sub", x: 84, y: 382, width: 820, height: 84, rotation: 0, opacity: 0.85, fill: { type: "solid", color: "#CBD5E1" }, text: "Validasi identitas pelanggan di bawah 1 detik dengan akurasi pencocokan biometrik tingkat perbankan.", fontFamily: "DM Sans", fontSize: 28, fontWeight: 400, lineHeight: 1.4, textAlign: "left" },
        { id: "b5", artboardId: "ab_bio", type: "rect", name: "Mockup Card", x: 84, y: 520, width: 912, height: 540, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, cornerRadius: 32, shadowEnabled: true, shadowColor: "rgba(0,0,0,0.35)", shadowBlur: 40, shadowOffsetY: 18 },
        { id: "b6", artboardId: "ab_bio", type: "text", name: "Card Head", x: 132, y: 564, width: 520, height: 42, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, text: "Biometric Verification Plus", fontFamily: "Plus Jakarta Sans", fontSize: 32, fontWeight: 800, textAlign: "left" },
        { id: "b7", artboardId: "ab_bio", type: "rect", name: "Match Pill", x: 744, y: 562, width: 204, height: 44, rotation: 0, opacity: 1, fill: { type: "solid", color: "#ECFDF5" }, cornerRadius: 22 },
        { id: "b8", artboardId: "ab_bio", type: "text", name: "Match Label", x: 744, y: 573, width: 204, height: 24, rotation: 0, opacity: 1, fill: { type: "solid", color: "#059669" }, text: "✓  MATCH 98.4%", fontFamily: "JetBrains Mono", fontSize: 17, fontWeight: 700, textAlign: "center" },
        { id: "b9", artboardId: "ab_bio", type: "rect", name: "Selfie Box", x: 132, y: 644, width: 224, height: 286, rotation: 0, opacity: 1, fill: { type: "solid", color: "#E0F2FE" }, cornerRadius: 24 },
        { id: "b10", artboardId: "ab_bio", type: "text", name: "Selfie Hint", x: 132, y: 774, width: 224, height: 34, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0284C7" }, text: "SELFIE PHOTO", fontFamily: "JetBrains Mono", fontSize: 18, fontWeight: 700, textAlign: "center" },
        { id: "b11", artboardId: "ab_bio", type: "text", name: "Row1", x: 396, y: 660, width: 540, height: 38, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, text: "Nama          Amalia Putri                     ✓", fontFamily: "DM Sans", fontSize: 24, fontWeight: 600, textAlign: "left" },
        { id: "b12", artboardId: "ab_bio", type: "text", name: "Row2", x: 396, y: 734, width: 540, height: 38, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, text: "TTL              Jakarta, 07 Juli 1992       ✓", fontFamily: "DM Sans", fontSize: 24, fontWeight: 600, textAlign: "left" },
        { id: "b13", artboardId: "ab_bio", type: "text", name: "Row3", x: 396, y: 808, width: 540, height: 38, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, text: "NIK              332919191119192020      ✓", fontFamily: "DM Sans", fontSize: 24, fontWeight: 600, textAlign: "left" },
        { id: "b14", artboardId: "ab_bio", type: "text", name: "Row4", x: 396, y: 882, width: 540, height: 38, rotation: 0, opacity: 1, fill: { type: "solid", color: "#10B981" }, text: "Liveness     Passive Anti-Spoof        99,4%", fontFamily: "DM Sans", fontSize: 24, fontWeight: 700, textAlign: "left" },
        { id: "b15", artboardId: "ab_bio", type: "rect", name: "Bottom CTA", x: 84, y: 1140, width: 410, height: 92, rotation: 0, opacity: 1, fill: { type: "solid", color: "#10B981" }, cornerRadius: 46 },
        { id: "b16", artboardId: "ab_bio", type: "text", name: "CTA Text", x: 84, y: 1168, width: 410, height: 38, rotation: 0, opacity: 1, fill: { type: "solid", color: "#052E16" }, text: "Coba Demo API Biometrik →", fontFamily: "Plus Jakarta Sans", fontSize: 24, fontWeight: 800, textAlign: "center" },
      ],
      guides: [],
      recentColors: ["#0F172A", "#10B981", "#FFFFFF", "#34D399", "#0284C7"],
    } as GraphicProjectData,
  },
  {
    id: "tpl_gfx_ticketing_promo",
    name: "E-Ticketing & Boarding Pass Promo",
    module: "graphic",
    category: "Ticketing & Booking",
    description: "Layout promosi aplikasi ticketing, konser & boarding pass dengan kartu tiket coral siap edit.",
    accent: "#F45B3C",
    dimensionsLabel: "1080 × 1350",
    data: {
      artboards: [
        { id: "ab_tkt", name: "Ticketing Promo", x: 100, y: 80, width: 1080, height: 1350, background: { type: "solid", color: "#F8FAFC" } },
      ],
      nodes: [
        { id: "t1", artboardId: "ab_tkt", type: "text", name: "Eyebrow", x: 84, y: 84, width: 600, height: 36, rotation: 0, opacity: 1, fill: { type: "solid", color: "#F45B3C" }, text: "SMART TICKETING PLATFORM", fontFamily: "JetBrains Mono", fontSize: 22, fontWeight: 700, letterSpacing: 3, textAlign: "left" },
        { id: "t2", artboardId: "ab_tkt", type: "text", name: "Headline", x: 84, y: 140, width: 912, height: 220, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, text: "Pesan Tiket & Check-In\nCukup 3 Detik.", fontFamily: "Plus Jakarta Sans", fontSize: 80, fontWeight: 800, lineHeight: 1.06, letterSpacing: -2, textAlign: "left" },
        { id: "t3", artboardId: "ab_tkt", type: "rect", name: "Pass Top", x: 120, y: 420, width: 840, height: 380, rotation: 0, opacity: 1, fill: { type: "linear", color: "#F45B3C", gradientFrom: "#F96846", gradientTo: "#E64628", gradientAngle: 145 }, cornerRadius: 36 },
        { id: "t4", artboardId: "ab_tkt", type: "rect", name: "Pass Bottom", x: 120, y: 780, width: 840, height: 340, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, strokeColor: "#E2E8F0", strokeWidth: 2, cornerRadius: 36, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.12)", shadowBlur: 36, shadowOffsetY: 16 },
        { id: "t5", artboardId: "ab_tkt", type: "text", name: "Flight Top", x: 174, y: 472, width: 420, height: 34, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "FLIGHT GA 884  ·  BOARDING PASS", fontFamily: "Plus Jakarta Sans", fontSize: 22, fontWeight: 700, textAlign: "left" },
        { id: "t6", artboardId: "ab_tkt", type: "rect", name: "Checked Pill", x: 708, y: 462, width: 204, height: 48, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, cornerRadius: 24 },
        { id: "t7", artboardId: "ab_tkt", type: "text", name: "Checked Txt", x: 708, y: 474, width: 204, height: 26, rotation: 0, opacity: 1, fill: { type: "solid", color: "#10B981" }, text: "✓ Checked in", fontFamily: "Plus Jakarta Sans", fontSize: 20, fontWeight: 800, textAlign: "center" },
        { id: "t8", artboardId: "ab_tkt", type: "text", name: "Route Big", x: 174, y: 564, width: 732, height: 112, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "CGK   ✈   KIX", fontFamily: "Plus Jakarta Sans", fontSize: 96, fontWeight: 800, textAlign: "center" },
        { id: "t9", artboardId: "ab_tkt", type: "text", name: "Pass Details", x: 174, y: 840, width: 732, height: 180, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, text: "PASSENGER: Raka Pratama\nSEAT 23A   ·   GATE 14   ·   BOARDING 23:55", fontFamily: "Plus Jakarta Sans", fontSize: 32, fontWeight: 700, lineHeight: 1.65, textAlign: "left" },
        { id: "t10", artboardId: "ab_tkt", type: "rect", name: "CTA Pill", x: 120, y: 1180, width: 840, height: 88, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" }, cornerRadius: 44 },
        { id: "t11", artboardId: "ab_tkt", type: "text", name: "CTA Label", x: 120, y: 1208, width: 840, height: 34, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "Mulai Integrasi Ticketing & Face Check-In →", fontFamily: "Plus Jakarta Sans", fontSize: 26, fontWeight: 700, textAlign: "center" },
      ],
      guides: [],
      recentColors: ["#F45B3C", "#0F172A", "#FFFFFF", "#10B981", "#F8FAFC"],
    } as GraphicProjectData,
  },
  {
    id: "tpl_gfx_event_seat_deck",
    name: "Event & Cinema Ticketing UI Slide",
    module: "graphic",
    category: "Ticketing & Booking",
    description: "Slide 16:9 untuk memamerkan produk seat selection & checkout tiket event.",
    accent: "#2563EB",
    dimensionsLabel: "1920 × 1080",
    data: {
      artboards: [
        { id: "ab_seat_deck", name: "Ticketing Deck 16:9", x: 80, y: 80, width: 1920, height: 1080, background: { type: "solid", color: "#F1F5F9" } },
      ],
      nodes: [
        { id: "sd1", artboardId: "ab_seat_deck", type: "rect", name: "Left Dark Rail", x: 0, y: 0, width: 680, height: 1080, rotation: 0, opacity: 1, fill: { type: "solid", color: "#0F172A" } },
        { id: "sd2", artboardId: "ab_seat_deck", type: "text", name: "Kicker", x: 76, y: 160, width: 520, height: 34, rotation: 0, opacity: 1, fill: { type: "solid", color: "#38BDF8" }, text: "NEXT-GEN TICKETING SYSTEM", fontFamily: "JetBrains Mono", fontSize: 22, fontWeight: 700, letterSpacing: 2.5, textAlign: "left" },
        { id: "sd3", artboardId: "ab_seat_deck", type: "text", name: "Main Title", x: 76, y: 228, width: 540, height: 300, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, text: "Pilih Kursi\nReal-Time &\nAnti-Calo", fontFamily: "Plus Jakarta Sans", fontSize: 82, fontWeight: 800, lineHeight: 1.06, textAlign: "left" },
        { id: "sd4", artboardId: "ab_seat_deck", type: "text", name: "Desc", x: 76, y: 556, width: 520, height: 160, rotation: 0, opacity: 0.8, fill: { type: "solid", color: "#CBD5E1" }, text: "Dilengkapi validasi biometrik wajah saat pembelian & masuk gerbang stadion atau bioskop.", fontFamily: "DM Sans", fontSize: 28, fontWeight: 400, lineHeight: 1.5, textAlign: "left" },
        { id: "sd5", artboardId: "ab_seat_deck", type: "rect", name: "Stage Card", x: 760, y: 110, width: 1070, height: 860, rotation: 0, opacity: 1, fill: { type: "solid", color: "#FFFFFF" }, strokeColor: "#E2E8F0", strokeWidth: 2, cornerRadius: 36, shadowEnabled: true, shadowColor: "rgba(15,23,42,0.1)", shadowBlur: 36, shadowOffsetY: 16 },
        { id: "sd6", artboardId: "ab_seat_deck", type: "text", name: "Hint", x: 820, y: 492, width: 950, height: 90, rotation: 0, opacity: 1, fill: { type: "solid", color: "#64748B" }, text: "Tip: Tambahkan komponen Seat Selector & Boarding Pass\ndari tab Elemen → UI/UX Kit ke area ini", fontFamily: "DM Sans", fontSize: 30, fontWeight: 600, lineHeight: 1.5, textAlign: "center" },
      ],
      guides: [],
      recentColors: ["#0F172A", "#38BDF8", "#F1F5F9", "#FFFFFF", "#EF4444"],
    } as GraphicProjectData,
  },


  // ============ PHOTO EDITOR TEMPLATES ============
  {
    id: "tpl_photo_product_retouch",
    name: "Studio Product Retouch",
    module: "photo",
    category: "Product Photo",
    description: "Preset retouching produk studio dengan kontras tajam, clarity tinggi, dan vignette halus.",
    accent: "#FF5364",
    dimensionsLabel: "1200 × 800",
    data: {
      ...createBlankPhotoData("product"),
      basic: { ...DEFAULT_PHOTO_BASIC, contrast: 14, clarity: 18, vibrance: 12, sharpness: 24, vignette: 18 },
    } as PhotoProjectData,
  },
  {
    id: "tpl_photo_editorial_grade",
    name: "Editorial Warm Film Grade",
    module: "photo",
    category: "Color Grading",
    description: "Grading warna editorial hangat dengan tone shadow dalam, film grain, dan kurva S-curve.",
    accent: "#D97706",
    dimensionsLabel: "1200 × 800",
    data: {
      ...createBlankPhotoData("editorial"),
      basic: { ...DEFAULT_PHOTO_BASIC, temperature: 16, contrast: 12, highlights: -10, shadows: 14, grain: 14, vignette: 22 },
      color: {
        ...JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
        curves: {
          ...JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR.curves)),
          rgb: [
            { x: 0, y: 8 },
            { x: 64, y: 54 },
            { x: 192, y: 206 },
            { x: 255, y: 248 },
          ],
        },
      },
    } as PhotoProjectData,
  },
  {
    id: "tpl_photo_mono_arch",
    name: "Monochrome Architecture B&W",
    module: "photo",
    category: "Black & White",
    description: "Hitam-putih dramatis dengan channel mixer kontras tinggi untuk fotografi arsitektur.",
    accent: "#334155",
    dimensionsLabel: "1200 × 800",
    data: {
      ...createBlankPhotoData("architecture"),
      basic: { ...DEFAULT_PHOTO_BASIC, contrast: 28, clarity: 24, dehaze: 18, sharpness: 20 },
      color: {
        ...JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
        bwEnabled: true,
        bwMix: [42, 46, 12],
      },
    } as PhotoProjectData,
  },

  // ============ VIDEO EDITOR TEMPLATES ============
  {
    id: "tpl_vid_reels_promo",
    name: "Reels / TikTok Vertical Promo",
    module: "video",
    category: "Social Reels",
    description: "Timeline 9:16 vertikal siap ekspor WebM dengan animasi keyframe & transisi dinamis.",
    accent: "#FF5364",
    dimensionsLabel: "1080 × 1920 · 10s",
    data: {
      ...createBlankVideoData(1080, 1920),
      duration: 10,
      clips: [
        { id: "vc1", trackId: "trk_video", type: "color", name: "Hook Background", start: 0, duration: 4.5, trimStart: 0, color: "#0F172A", x: 50, y: 50, scale: 1, rotation: 0, opacity: 1, speed: 1, transitionIn: "fade", transitionDuration: 0.4, brightness: 0, contrast: 0, saturation: 0, temperature: 0, volume: 1, fadeIn: 0, fadeOut: 0 },
        { id: "vc2", trackId: "trk_video", type: "color", name: "Reveal Coral", start: 4.5, duration: 5.5, trimStart: 0, color: "#FF5364", x: 50, y: 50, scale: 1, rotation: 0, opacity: 1, speed: 1, transitionIn: "slide-up", transitionDuration: 0.5, brightness: 0, contrast: 0, saturation: 0, temperature: 0, volume: 1, fadeIn: 0, fadeOut: 0 },
        { id: "vc3", trackId: "trk_text", type: "text", name: "Hook Text", start: 0.3, duration: 4.0, trimStart: 0, text: "3 ALASAN TIM\nMEMILIH ASLISPACE", fontFamily: "DM Sans", fontSize: 72, textColor: "#FFFFFF", textBg: "transparent", x: 50, y: 46, scale: 1, rotation: 0, opacity: 1, keyframeEnd: { enabled: true, x: 50, y: 42, scale: 1.08, rotation: 0, opacity: 1 }, speed: 1, transitionIn: "zoom", transitionDuration: 0.5, brightness: 0, contrast: 0, saturation: 0, temperature: 0, volume: 1, fadeIn: 0, fadeOut: 0 },
        { id: "vc4", trackId: "trk_text", type: "text", name: "Outro CTA", start: 4.8, duration: 4.8, trimStart: 0, text: "MULAI GRATIS\nHARI INI", fontFamily: "DM Sans", fontSize: 78, textColor: "#0F172A", textBg: "#FFFFFF", x: 50, y: 50, scale: 1, rotation: 0, opacity: 1, speed: 1, transitionIn: "slide-up", transitionDuration: 0.5, brightness: 0, contrast: 0, saturation: 0, temperature: 0, volume: 1, fadeIn: 0, fadeOut: 0 },
      ],
    } as VideoProjectData,
  },
  {
    id: "tpl_vid_company_intro",
    name: "Company Profile 16:9 Intro",
    module: "video",
    category: "Corporate",
    description: "Video presentasi korporat 16:9 dengan tipografi bersih dan transisi profesional.",
    accent: "#0F172A",
    dimensionsLabel: "1920 × 1080 · 12s",
    data: createBlankVideoData(1920, 1080),
  },

  // ============ PRESENTATION TEMPLATES ============
  {
    id: "tpl_pres_pitch_deck",
    name: "Executive Pitch Deck",
    module: "presentation",
    category: "Pitch Deck",
    description: "Dek presentasi investor & klien lengkap dengan grafik data, tabel KPI, dan speaker notes.",
    accent: "#0F172A",
    dimensionsLabel: "16:9 · 3 Slides",
    data: createBlankPresentationData(),
  },
  {
    id: "tpl_pres_dark_launch",
    name: "Product Launch Dark Keynote",
    module: "presentation",
    category: "Product Launch",
    description: "Presentasi peluncuran produk bertema Midnight Dark dengan aksen merah coral.",
    accent: "#FF5364",
    dimensionsLabel: "16:9 · 2 Slides",
    data: {
      themeId: "midnight_studio",
      slides: [
        {
          id: "dl_1",
          title: "Launch Hero",
          layout: "title",
          background: "#0F172A",
          transition: "zoom",
          notes: "Buka keynote dengan pernyataan visi produk baru.",
          elements: [
            { id: "dl_e1", type: "text", x: 96, y: 180, width: 1080, height: 180, text: "MEMPERKENALKAN\nGENERASI BARU", fontFamily: "DM Sans", fontSize: 76, fontWeight: 700, color: "#FFFFFF", align: "left", animation: "slide-up" },
            { id: "dl_e2", type: "shape", shapeKind: "rounded", x: 96, y: 390, width: 140, height: 8, fill: "#FF5364" },
            { id: "dl_e3", type: "text", x: 96, y: 424, width: 820, height: 90, text: "Dirancang untuk kecepatan, presisi, dan skala perusahaan modern.", fontFamily: "DM Sans", fontSize: 26, fontWeight: 400, color: "#94A3B8", align: "left" },
          ],
        },
        {
          id: "dl_2",
          title: "Adopsi & Pertumbuhan",
          layout: "kpi",
          background: "#0F172A",
          transition: "fade",
          notes: "Tunjukkan hasil uji coba beta dari 4 kuartal.",
          elements: [
            { id: "dl_e4", type: "text", x: 76, y: 60, width: 800, height: 60, text: "Tren Adopsi Pengguna Beta", fontFamily: "DM Sans", fontSize: 40, fontWeight: 700, color: "#FFFFFF", align: "left" },
            {
              id: "dl_e5",
              type: "chart",
              chartType: "line",
              x: 76,
              y: 150,
              width: 1120,
              height: 460,
              chartData: [
                { label: "Jan", value: 24, color: "#FF5364" },
                { label: "Feb", value: 41, color: "#FF5364" },
                { label: "Mar", value: 63, color: "#FF5364" },
                { label: "Apr", value: 88, color: "#FF5364" },
                { label: "Mei", value: 115, color: "#FF5364" },
              ],
            },
          ],
        },
      ],
    } as PresentationProjectData,
  },

  // ============ DOCUMENT EDITOR TEMPLATES ============
  {
    id: "tpl_doc_creative_brief",
    name: "Creative & Campaign Brief",
    module: "document",
    category: "Creative Brief",
    description: "Dokumen brief kampanye terstruktur lengkap dengan tabel jadwal dan heading outline.",
    accent: "#0F172A",
    dimensionsLabel: "A4 Portrait",
    data: createBlankDocumentData(),
  },
  {
    id: "tpl_doc_business_proposal",
    name: "Business Proposal Korporat",
    module: "document",
    category: "Business Proposal",
    description: "Proposal penawaran profesional lengkap dengan rincian investasi dan ruang lingkup kerja.",
    accent: "#FF5364",
    dimensionsLabel: "A4 Portrait",
    data: {
      pageSize: "A4",
      orientation: "portrait",
      margins: { top: 64, right: 64, bottom: 64, left: 64 },
      headerText: "PROPOSAL PENAWARAN KERJASAMA · ASLISPACE",
      footerText: "Dokumen Komersial · Berlaku 30 Hari",
      showPageNumbers: true,
      defaultFont: "DM Sans",
      defaultFontSize: 14,
      pages: [
        {
          id: "prop_1",
          html: `<h1>Proposal Kerjasama Strategis</h1>
<p><strong>Kepada Yth:</strong> Manajemen Klien &nbsp;·&nbsp; <strong>Nomor:</strong> PROP/2026/041</p>
<h2>1. Latar Belakang &amp; Tujuan</h2>
<p>Kami mengajukan solusi transformasi kreatif terpadu untuk mempercepat produksi materi pemasaran, konsistensi identitas brand, dan efisiensi kolaborasi lintas divisi.</p>
<h2>2. Paket Layanan &amp; Estimasi Investasi</h2>
<table style="width:100%;border-collapse:collapse;margin:12px 0;">
  <thead>
    <tr style="background:#0F172A;color:#FFFFFF;">
      <th style="padding:8px 12px;text-align:left;border:1px solid #CBD5E1;">Layanan</th>
      <th style="padding:8px 12px;text-align:left;border:1px solid #CBD5E1;">Output</th>
      <th style="padding:8px 12px;text-align:right;border:1px solid #CBD5E1;">Estimasi</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Brand Identity System</td>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Brand Kit &amp; Guideline</td>
      <td style="padding:8px 12px;text-align:right;border:1px solid #CBD5E1;">Rp 25.000.000</td>
    </tr>
    <tr>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">Campaign Production</td>
      <td style="padding:8px 12px;border:1px solid #CBD5E1;">20 Aset Multi-Format</td>
      <td style="padding:8px 12px;text-align:right;border:1px solid #CBD5E1;">Rp 18.000.000</td>
    </tr>
  </tbody>
</table>
<h2>3. Persetujuan</h2>
<p>Dengan menandatangani dokumen ini, kedua belah pihak menyetujui ruang lingkup pekerjaan dan jadwal implementasi yang tercantum di atas.</p>`,
        },
      ],
    } as DocumentProjectData,
  },
  {
    id: "tpl_doc_invoice",
    name: "Professional Tax Invoice",
    module: "document",
    category: "Invoice",
    description: "Faktur tagihan rapi siap ekspor PDF/DOCX dengan rincian item dan instruksi pembayaran.",
    accent: "#16A34A",
    dimensionsLabel: "A4 Portrait",
    data: {
      pageSize: "A4",
      orientation: "portrait",
      margins: { top: 56, right: 56, bottom: 56, left: 56 },
      headerText: "INVOICE TAGIHAN · ASLISPACE STUDIO",
      footerText: "Terima kasih atas kepercayaan Anda.",
      showPageNumbers: true,
      defaultFont: "DM Sans",
      defaultFontSize: 13,
      pages: [
        {
          id: "inv_1",
          html: `<h1>INVOICE #INV-2026-089</h1>
<p><strong>Ditagihkan Kepada:</strong> PT Mitra Kreatif Nusantara<br/><strong>Tanggal Terbit:</strong> ${new Date().toLocaleDateString("id-ID")} &nbsp;·&nbsp; <strong>Jatuh Tempo:</strong> 14 Hari Kerja</p>
<table style="width:100%;border-collapse:collapse;margin:16px 0;">
  <thead>
    <tr style="background:#0F172A;color:#FFFFFF;">
      <th style="padding:10px;text-align:left;border:1px solid #CBD5E1;">Deskripsi Pekerjaan</th>
      <th style="padding:10px;text-align:center;border:1px solid #CBD5E1;">Qty</th>
      <th style="padding:10px;text-align:right;border:1px solid #CBD5E1;">Subtotal</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="padding:10px;border:1px solid #CBD5E1;">Desain Kampanye Digital &amp; Multi-Artboard</td>
      <td style="padding:10px;text-align:center;border:1px solid #CBD5E1;">1 Paket</td>
      <td style="padding:10px;text-align:right;border:1px solid #CBD5E1;">Rp 12.500.000</td>
    </tr>
    <tr>
      <td style="padding:10px;border:1px solid #CBD5E1;">Retouching Foto Produk Studio (15 Foto)</td>
      <td style="padding:10px;text-align:center;border:1px solid #CBD5E1;">15</td>
      <td style="padding:10px;text-align:right;border:1px solid #CBD5E1;">Rp 4.500.000</td>
    </tr>
    <tr style="background:#F8FAFC;font-weight:700;">
      <td colspan="2" style="padding:10px;text-align:right;border:1px solid #CBD5E1;">TOTAL TAGIHAN</td>
      <td style="padding:10px;text-align:right;border:1px solid #CBD5E1;">Rp 17.000.000</td>
    </tr>
  </tbody>
</table>
<h3>Instruksi Pembayaran</h3>
<p>Mohon transfer ke rekening perusahaan yang tertera pada kontrak kerja dan cantumkan nomor invoice pada berita transfer.</p>`,
        },
      ],
    } as DocumentProjectData,
  },
];
