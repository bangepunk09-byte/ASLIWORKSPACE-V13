import crypto from "crypto";

const CIRCLE_BOT_ID = "user_circle_assistant";

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export interface MiniStudioDeps {
  db: any;
  getReqUser: (req: any) => any;
  sanitizeUser: (u: any) => any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any) => void;
  createNotification: (payload: any) => any;
  createAuditLog?: (actorId: string, action: string) => void;
  isHumanWorkspaceUser?: (u: any) => boolean;
}

export function canAccessMiniStudioServer(user: any, db: any): boolean {
  if (!user || !user.user_id || user.is_bot || user.role === "assistant" || user.status === "deleted") {
    return false;
  }
  if (db?.workspace?.studio_enabled === false) return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "super_admin") return true;
  return user.can_access_mini_studio === true;
}

function isValidIsoDate(raw: any): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split("-").map(Number);
  if (y < 1920 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function parseBirthMonthDay(raw: any): { year: number | null; month: number; day: number; normalized: string } | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (/^\d{2}-\d{2}$/.test(trimmed)) {
    const [m, d] = trimmed.split("-").map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(2024, m - 1, d));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return { year: null, month: m, day: d, normalized: trimmed };
  }
  if (!isValidIsoDate(trimmed)) return null;
  const [y, m, d] = trimmed.split("-").map(Number);
  return { year: y, month: m, day: d, normalized: trimmed };
}

function isSafeInternalFileUrl(raw: any): boolean {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s) return false;
  return /^\/api\/files\/[a-zA-Z0-9_-]{3,120}(\?room=[a-z0-9-]+)?$/i.test(s);
}

function getWibTodayParts() {
  const nowMs = Date.now() + 7 * 60 * 60 * 1000;
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, iso };
}

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function computeNextBirthdayInfo(birthDateRaw: string, wibToday: { year: number; month: number; day: number }) {
  const parsed = parseBirthMonthDay(birthDateRaw);
  if (!parsed) return null;
  const { year: bYear, month: bMonth, day: bDay } = parsed;
  const todayUtc = Date.UTC(wibToday.year, wibToday.month - 1, wibToday.day);

  const makeTargetUtc = (year: number) => {
    const safeDay = bMonth === 2 && bDay === 29 && !isLeapYear(year) ? 28 : bDay;
    return {
      utc: Date.UTC(year, bMonth - 1, safeDay),
      iso: `${year}-${String(bMonth).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`,
      year,
    };
  };

  let target = makeTargetUtc(wibToday.year);
  if (target.utc < todayUtc) {
    target = makeTargetUtc(wibToday.year + 1);
  }
  const daysUntil = Math.round((target.utc - todayUtc) / 86400000);
  const turningAge = bYear !== null ? Math.max(0, target.year - bYear) : null;

  return {
    birth_date: birthDateRaw,
    next_birthday: target.iso,
    target_year: target.year,
    days_until: daysUntil,
    turning_age: turningAge,
    birth_month: bMonth,
    birth_day: bDay,
  };
}

export function createDefaultMiniStudioTemplates() {
  const nowIso = new Date().toISOString();
  return [
    {
      id: "tpl_default_birthday",
      name: "Birthday Portrait 3:4",
      category: "birthday",
      layout_mode: "single",
      is_default: true,
      width: 900,
      height: 1200,
      backgroundColor: "#0F172A",
      scrim: {
        topEnabled: true,
        topOpacity: 0.42,
        topHeight: 0.24,
        topColor: "#090D16",
        bottomEnabled: true,
        bottomOpacity: 0.84,
        bottomHeight: 0.46,
        bottomColor: "#090D16",
      },
      collage_config: {
        style: "editorial_strips",
        padding: 44,
        gap: 20,
        borderRadius: 24,
        topOffset: 240,
        bottomOffset: 120,
        showSlotLabel: true,
        slotLabelColor: "#FFFFFF",
        slotSubColor: "#FF5364",
        slotLabelBg: "#0F172A",
        accentColor: "#FF5364",
        nameFontFamily: "Plus Jakarta Sans",
        subFontFamily: "Plus Jakarta Sans",
        nameFontScale: 1,
        subFontScale: 1,
        showTenureBadge: true,
        showSlideBadge: true,
        slotOffsets: [],
      },
      photo_adjust: { x: 0, y: 0, zoom: 1 },
      caption_template:
        "Selamat Ulang Tahun {{mention}}! 🎉🎂\nSemoga selalu diberikan kesehatan, kebahagiaan, dan kesuksesan di tahun yang baru. Terus bersinar bersama keluarga besar {{perusahaan}}! ✨\n#UlangTahun",
      layers: [
        {
          id: "lyr_bday_eyebrow",
          type: "text",
          name: "Header Ucapan",
          content: "HAPPY BIRTHDAY",
          x: 450,
          y: 86,
          width: 760,
          fontFamily: "Plus Jakarta Sans",
          fontSize: 28,
          autoFit: false,
          fontWeight: 800,
          fontStyle: "normal",
          letterSpacing: 7,
          lineHeight: 1.2,
          align: "center",
          textTransform: "uppercase",
          color: "#FF5364",
          strokeColor: "#000000",
          strokeWidth: 0,
          shadowBlur: 12,
          shadowColor: "rgba(0,0,0,0.45)",
          opacity: 1,
          rotation: 0,
          locked: false,
          hidden: false,
        },
        {
          id: "lyr_bday_name",
          type: "text",
          name: "Nama Karyawan",
          content: "{{nama}}",
          x: 450,
          y: 950,
          width: 780,
          fontFamily: "Plus Jakarta Sans",
          fontSize: 62,
          autoFit: true,
          fontWeight: 800,
          fontStyle: "normal",
          letterSpacing: 0,
          lineHeight: 1.12,
          align: "center",
          textTransform: "none",
          color: "#FFFFFF",
          strokeColor: "#000000",
          strokeWidth: 0,
          shadowBlur: 20,
          shadowColor: "rgba(0,0,0,0.6)",
          opacity: 1,
          rotation: 0,
          locked: false,
          hidden: false,
        },
        {
          id: "lyr_bday_role",
          type: "text",
          name: "Jabatan & Divisi",
          content: "{{jabatan}} · {{divisi}}",
          x: 450,
          y: 1038,
          width: 760,
          fontFamily: "Plus Jakarta Sans",
          fontSize: 26,
          autoFit: true,
          fontWeight: 500,
          fontStyle: "normal",
          letterSpacing: 0.5,
          lineHeight: 1.3,
          align: "center",
          textTransform: "none",
          color: "#E2E8F0",
          strokeColor: "#000000",
          strokeWidth: 0,
          shadowBlur: 10,
          shadowColor: "rgba(0,0,0,0.5)",
          opacity: 0.95,
          rotation: 0,
          locked: false,
          hidden: false,
        },
        {
          id: "lyr_bday_date",
          type: "text",
          name: "Tanggal",
          content: "{{tanggal}}",
          x: 450,
          y: 1102,
          width: 680,
          fontFamily: "Plus Jakarta Sans",
          fontSize: 20,
          autoFit: false,
          fontWeight: 700,
          fontStyle: "normal",
          letterSpacing: 4,
          lineHeight: 1.2,
          align: "center",
          textTransform: "uppercase",
          color: "#FF5364",
          strokeColor: "#000000",
          strokeWidth: 0,
          shadowBlur: 8,
          shadowColor: "rgba(0,0,0,0.4)",
          opacity: 0.95,
          rotation: 0,
          locked: false,
          hidden: false,
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
      created_by: CIRCLE_BOT_ID,
    },
    {
      id: "tpl_default_anniversary",
      name: "Work Anniversary Editorial (Maks. 4/Slide)",
      category: "anniversary",
      layout_mode: "collage",
      is_default: true,
      width: 900,
      height: 1200,
      backgroundColor: "#4A0E1B",
      scrim: {
        topEnabled: false,
        topOpacity: 0.3,
        topHeight: 0.2,
        topColor: "#090D16",
        bottomEnabled: false,
        bottomOpacity: 0.4,
        bottomHeight: 0.2,
        bottomColor: "#090D16",
      },
      collage_config: {
        style: "editorial_strips",
        padding: 46,
        gap: 22,
        borderRadius: 24,
        topOffset: 235,
        bottomOffset: 124,
        showSlotLabel: true,
        slotLabelColor: "#F8F3E6",
        slotSubColor: "#FF5364",
        slotLabelBg: "#4A0E1B",
        accentColor: "#FF5364",
        nameFontFamily: "Plus Jakarta Sans",
        subFontFamily: "Plus Jakarta Sans",
        nameFontScale: 1,
        subFontScale: 1,
        showTenureBadge: true,
        showSlideBadge: true,
        slotOffsets: [],
      },
      photo_adjust: { x: 0, y: 0, zoom: 1 },
      caption_template:
        "Selamat Work Anniversary untuk rekan-rekan hebat bulan {{bulan}} {{tahun}}! 🎉✨\n{{mentions}}\nTerima kasih atas dedikasi, energi positif, dan kontribusi luar biasa selama bersama {{perusahaan}}. Semoga terus bertumbuh dan sukses bersama!\n#WorkAnniversary",
      layers: [
        {
          id: "lyr_anniv_title",
          type: "text",
          name: "Judul Editorial Tengah",
          content: "WORK ANNIVERSARY",
          x: 450,
          y: 576,
          width: 460,
          fontFamily: "Bebas Neue",
          fontSize: 58,
          autoFit: true,
          fontWeight: 700,
          fontStyle: "normal",
          letterSpacing: 2.5,
          lineHeight: 1.0,
          align: "center",
          textTransform: "uppercase",
          color: "#F8F3E6",
          strokeColor: "#2A060E",
          strokeWidth: 0,
          shadowBlur: 24,
          shadowColor: "rgba(0,0,0,0.65)",
          opacity: 1,
          rotation: 0,
          locked: false,
          hidden: false,
        },
        {
          id: "lyr_anniv_month",
          type: "text",
          name: "Bulan & Tahun",
          content: "{{bulan}} {{tahun}}",
          x: 450,
          y: 628,
          width: 420,
          fontFamily: "Bebas Neue",
          fontSize: 34,
          autoFit: true,
          fontWeight: 700,
          fontStyle: "normal",
          letterSpacing: 3.5,
          lineHeight: 1.0,
          align: "center",
          textTransform: "uppercase",
          color: "#FF5364",
          strokeColor: "#2A060E",
          strokeWidth: 0,
          shadowBlur: 20,
          shadowColor: "rgba(0,0,0,0.65)",
          opacity: 1,
          rotation: 0,
          locked: false,
          hidden: false,
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
      created_by: CIRCLE_BOT_ID,
    },
  ];
}

export function ensureMiniStudioCollections(db: any) {
  if (!db) return;
  if (!Array.isArray(db.mini_studio_templates)) db.mini_studio_templates = [];
  if (!Array.isArray(db.mini_studio_fonts)) db.mini_studio_fonts = [];
  if (!Array.isArray(db.mini_studio_assets)) db.mini_studio_assets = [];
  if (!Array.isArray(db.mini_studio_logs)) db.mini_studio_logs = [];

  if (db.mini_studio_templates.length === 0) {
    db.mini_studio_templates = createDefaultMiniStudioTemplates();
    return;
  }

  // Upgrade untouched seeded default templates to coral red (#FF5364) and latest editorial config
  const freshDefaults = createDefaultMiniStudioTemplates();
  for (const defTpl of freshDefaults) {
    const idx = db.mini_studio_templates.findIndex(
      (t: any) => t && t.id === defTpl.id && t.created_by === CIRCLE_BOT_ID && !t.updated_by
    );
    if (idx !== -1) {
      const curr = db.mini_studio_templates[idx];
      const hasLegacyPink =
        curr.collage_config?.slotSubColor === "#FDA4AF" ||
        (Array.isArray(curr.layers) && curr.layers.some((l: any) => l?.color === "#FDA4AF"));
      const needsStyleUpgrade =
        defTpl.id === "tpl_default_anniversary" && curr.collage_config?.style !== "editorial_strips";
      const hasLegacyMultiline =
        defTpl.id === "tpl_default_anniversary" &&
        Array.isArray(curr.layers) &&
        curr.layers.some((l: any) => l?.content === "WORK\nANNIVERSARY" || l?.content === "{{bulan}}\n{{tahun}}");
      if (hasLegacyPink || needsStyleUpgrade || hasLegacyMultiline) {
        db.mini_studio_templates[idx] = {
          ...defTpl,
          dummy_photo_url: curr.dummy_photo_url || "",
          dummy_collage_photos: Array.isArray(curr.dummy_collage_photos) ? curr.dummy_collage_photos : [],
        };
      }
    }
  }

  // Also compact legacy 2-line default Anniversary headline/month in-place while preserving custom colors/fonts
  const annivTpl = db.mini_studio_templates.find((t: any) => t && t.id === "tpl_default_anniversary");
  if (annivTpl && Array.isArray(annivTpl.layers)) {
    annivTpl.layers = annivTpl.layers.map((l: any) => {
      if (l?.id === "lyr_anniv_title" && l.content === "WORK\nANNIVERSARY") {
        return {
          ...l,
          content: "WORK ANNIVERSARY",
          y: 576,
          width: Math.max(460, Number(l.width) || 460),
          fontSize: 58,
          autoFit: true,
          letterSpacing: 2.5,
          lineHeight: 1.0,
        };
      }
      if (l?.id === "lyr_anniv_month" && l.content === "{{bulan}}\n{{tahun}}") {
        return {
          ...l,
          content: "{{bulan}} {{tahun}}",
          y: 628,
          width: Math.max(420, Number(l.width) || 420),
          fontSize: 34,
          autoFit: true,
          letterSpacing: 3.5,
          lineHeight: 1.0,
        };
      }
      return l;
    });
  }
  if (annivTpl?.collage_config && (!annivTpl.collage_config.nameFontFamily || annivTpl.collage_config.nameFontFamily === "Playfair Display")) {
    annivTpl.collage_config.nameFontFamily = "Plus Jakarta Sans";
  }

  const bdayTpl = db.mini_studio_templates.find((t: any) => t && t.id === "tpl_default_birthday");
  if (bdayTpl && Array.isArray(bdayTpl.layers)) {
    bdayTpl.layers = bdayTpl.layers.map((l: any) =>
      l?.id === "lyr_bday_name" && l.fontFamily === "Playfair Display"
        ? { ...l, fontFamily: "Plus Jakarta Sans", fontWeight: 800 }
        : l
    );
  }
  if (bdayTpl?.collage_config && bdayTpl.collage_config.nameFontFamily === "Playfair Display") {
    bdayTpl.collage_config.nameFontFamily = "Plus Jakarta Sans";
  }
}

function sanitizeLayer(raw: any, index: number) {
  if (!raw || typeof raw !== "object") return null;
  const type = raw.type === "image" ? "image" : "text";
  const id = String(raw.id || `lyr_${Date.now()}_${index}`).slice(0, 80);
  const name = String(raw.name || (type === "image" ? "Objek PNG" : "Teks")).trim().slice(0, 80);
  const clamp = (v: any, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  };

  if (type === "image") {
    const url = String(raw.url || "").trim();
    if (!isSafeInternalFileUrl(url)) return null;
    return {
      id,
      type: "image",
      name,
      url,
      x: clamp(raw.x, -400, 1400, 450),
      y: clamp(raw.y, -400, 1600, 600),
      width: clamp(raw.width, 24, 1400, 260),
      height: clamp(raw.height, 24, 1600, 260),
      opacity: clamp(raw.opacity, 0, 1, 1),
      rotation: clamp(raw.rotation, -360, 360, 0),
      flipX: Boolean(raw.flipX),
      locked: Boolean(raw.locked),
      hidden: Boolean(raw.hidden),
    };
  }

  return {
    id,
    type: "text",
    name,
    content: String(raw.content ?? "").slice(0, 500),
    x: clamp(raw.x, -400, 1400, 450),
    y: clamp(raw.y, -400, 1600, 600),
    width: clamp(raw.width, 80, 900, 760),
    fontFamily: String(raw.fontFamily || "Plus Jakarta Sans").trim().slice(0, 100),
    fontSize: clamp(raw.fontSize, 10, 220, 44),
    autoFit: Boolean(raw.autoFit),
    fontWeight: clamp(raw.fontWeight, 100, 900, 700),
    fontStyle: raw.fontStyle === "italic" ? "italic" : "normal",
    letterSpacing: clamp(raw.letterSpacing, -10, 40, 0),
    lineHeight: clamp(raw.lineHeight, 0.8, 3, 1.2),
    align: ["left", "center", "right"].includes(raw.align) ? raw.align : "center",
    textTransform: ["none", "uppercase", "lowercase", "capitalize"].includes(raw.textTransform)
      ? raw.textTransform
      : "none",
    color: String(raw.color || "#FFFFFF").slice(0, 40),
    strokeColor: String(raw.strokeColor || "#000000").slice(0, 40),
    strokeWidth: clamp(raw.strokeWidth, 0, 20, 0),
    shadowBlur: clamp(raw.shadowBlur, 0, 60, 0),
    shadowColor: String(raw.shadowColor || "rgba(0,0,0,0.45)").slice(0, 50),
    opacity: clamp(raw.opacity, 0, 1, 1),
    rotation: clamp(raw.rotation, -360, 360, 0),
    locked: Boolean(raw.locked),
    hidden: Boolean(raw.hidden),
  };
}

function sanitizeTemplatePayload(body: any, existing?: any) {
  const clamp = (v: any, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  };
  const name = String(body.name ?? existing?.name ?? "Template Baru").trim().slice(0, 100) || "Template Baru";
  const rawCategory = String(body.category ?? existing?.category ?? "custom").trim().toLowerCase().slice(0, 40);
  const category = rawCategory.replace(/[^a-z0-9_-]/g, "") || "custom";
  const layout_mode =
    body.layout_mode === "collage" || (body.layout_mode === undefined && existing?.layout_mode === "collage")
      ? "collage"
      : "single";

  const rawScrim = body.scrim && typeof body.scrim === "object" ? body.scrim : existing?.scrim || {};
  const scrim = {
    topEnabled: Boolean(rawScrim.topEnabled),
    topOpacity: clamp(rawScrim.topOpacity, 0, 1, 0.38),
    topHeight: clamp(rawScrim.topHeight, 0.05, 0.8, 0.24),
    topColor: String(rawScrim.topColor || "#090D16").slice(0, 40),
    bottomEnabled: rawScrim.bottomEnabled !== undefined ? Boolean(rawScrim.bottomEnabled) : layout_mode === "single",
    bottomOpacity: clamp(rawScrim.bottomOpacity, 0, 1, 0.8),
    bottomHeight: clamp(rawScrim.bottomHeight, 0.05, 0.85, 0.45),
    bottomColor: String(rawScrim.bottomColor || "#090D16").slice(0, 40),
  };

  const rawCollage =
    body.collage_config && typeof body.collage_config === "object"
      ? body.collage_config
      : existing?.collage_config || {};
  const sanitizePhotoAdjust = (raw: any) => ({
    x: clamp(raw?.x, -1, 1, 0),
    y: clamp(raw?.y, -1, 1, 0),
    zoom: clamp(raw?.zoom, 1, 3, 1),
  });
  const rawSlotOffsets = Array.isArray(rawCollage.slotOffsets) ? rawCollage.slotOffsets : [];
  const slotOffsets = rawSlotOffsets.slice(0, 4).map((o: any) => sanitizePhotoAdjust(o));

  const collage_config = {
    style: rawCollage.style === "grid_cards" ? "grid_cards" : "editorial_strips",
    padding: clamp(rawCollage.padding, 12, 120, 46),
    gap: clamp(rawCollage.gap, 6, 60, 22),
    borderRadius: clamp(rawCollage.borderRadius, 0, 60, 24),
    topOffset: clamp(rawCollage.topOffset, 40, 420, 235),
    bottomOffset: clamp(rawCollage.bottomOffset, 40, 320, 124),
    showSlotLabel: rawCollage.showSlotLabel !== false,
    slotLabelColor: String(rawCollage.slotLabelColor || "#F8F3E6").slice(0, 40),
    slotSubColor: String(rawCollage.slotSubColor || "#FF5364").slice(0, 40),
    slotLabelBg: String(rawCollage.slotLabelBg || "#4A0E1B").slice(0, 40),
    accentColor: String(rawCollage.accentColor || rawCollage.slotSubColor || "#FF5364").slice(0, 40),
    nameFontFamily: String(rawCollage.nameFontFamily || "Plus Jakarta Sans").trim().slice(0, 100),
    subFontFamily: String(rawCollage.subFontFamily || "Plus Jakarta Sans").trim().slice(0, 100),
    nameFontScale: clamp(rawCollage.nameFontScale, 0.65, 1.5, 1),
    subFontScale: clamp(rawCollage.subFontScale, 0.65, 1.5, 1),
    showTenureBadge: rawCollage.showTenureBadge !== false,
    showSlideBadge: rawCollage.showSlideBadge !== false,
    slotOffsets,
  };

  const photo_adjust = sanitizePhotoAdjust(
    body.photo_adjust !== undefined ? body.photo_adjust : existing?.photo_adjust
  );

  const rawDummySingle =
    body.dummy_photo_url !== undefined ? body.dummy_photo_url : existing?.dummy_photo_url;
  const dummy_photo_url =
    typeof rawDummySingle === "string" && isSafeInternalFileUrl(rawDummySingle)
      ? rawDummySingle.trim()
      : "";

  const rawDummyCollage =
    body.dummy_collage_photos !== undefined
      ? body.dummy_collage_photos
      : existing?.dummy_collage_photos;
  const dummy_collage_photos = Array.isArray(rawDummyCollage)
    ? rawDummyCollage
        .slice(0, 4)
        .map((u: any) => (typeof u === "string" && isSafeInternalFileUrl(u) ? u.trim() : ""))
    : [];

  const rawLayers = Array.isArray(body.layers)
    ? body.layers
    : Array.isArray(existing?.layers)
    ? existing.layers
    : [];
  const layers = rawLayers
    .slice(0, 50)
    .map((l: any, idx: number) => sanitizeLayer(l, idx))
    .filter(Boolean);

  return {
    name,
    category,
    layout_mode,
    is_default: body.is_default !== undefined ? Boolean(body.is_default) : Boolean(existing?.is_default),
    width: 900,
    height: 1200,
    backgroundColor: String(body.backgroundColor ?? existing?.backgroundColor ?? "#0F172A").slice(0, 40),
    scrim,
    collage_config,
    photo_adjust,
    dummy_photo_url,
    dummy_collage_photos,
    caption_template: String(body.caption_template ?? existing?.caption_template ?? "").slice(0, 2000),
    layers,
  };
}

function getActiveHumanUsers(db: any, isHumanWorkspaceUser?: (u: any) => boolean) {
  return (Array.isArray(db?.users) ? db.users : []).filter((u: any) => {
    if (!u || !u.user_id) return false;
    if (u.status === "deleted" || u.status === "inactive" || u.status === "pending") return false;
    if (u.is_bot || u.role === "assistant" || u.user_id === CIRCLE_BOT_ID) return false;
    if (typeof isHumanWorkspaceUser === "function") return isHumanWorkspaceUser(u);
    return true;
  });
}

export function evaluateBirthdayReminders(deps: MiniStudioDeps) {
  const { db, createNotification, saveDbToFile, isHumanWorkspaceUser } = deps;
  if (!db || db.workspace?.studio_enabled === false) return { sent: 0 };
  ensureMiniStudioCollections(db);

  const wibToday = getWibTodayParts();
  const humans = getActiveHumanUsers(db, isHumanWorkspaceUser);
  const recipients = humans.filter((u: any) => {
    const r = String(u.role || "").toLowerCase();
    return r === "super_admin" || r === "hr" || u.can_access_mini_studio === true || u.can_access_hr === true;
  });
  if (recipients.length === 0) return { sent: 0 };

  let sentCount = 0;
  let dirty = false;

  for (const emp of humans) {
    if (!emp.birth_date || !parseBirthMonthDay(emp.birth_date)) continue;
    const hasPortrait = Boolean(emp.portrait_photo_url && String(emp.portrait_photo_url).trim());
    if (hasPortrait) continue;

    const info = computeNextBirthdayInfo(emp.birth_date, wibToday);
    if (!info || info.days_until < 0 || info.days_until > 3) continue;

    const logKey = `birthday:${emp.user_id}:${info.target_year}`;
    let log = db.mini_studio_logs.find((l: any) => l && l.key === logKey);
    if (log?.h3_notified_at) continue;

    const dayLabel =
      info.days_until === 0
        ? "hari ini"
        : info.days_until === 1
        ? "besok (H-1)"
        : `H-${info.days_until}`;

    const title =
      info.days_until === 0
        ? `Ulang Tahun ${emp.name} Hari Ini — Foto 3:4 Belum Ada`
        : `Pengingat ${dayLabel.toUpperCase()} Ulang Tahun ${emp.name}`;
    const body = `Foto potret 3:4 untuk ${emp.name} (${emp.department || "Umum"}) belum diunggah. Unggah di Data Kepegawaian atau Mini Studio agar kartu ucapan siap diterbitkan — jika belum diunggah saat hari-H, ucapan akan terbit berupa teks saja.`;
    const link = `/mini-studio?tab=review&uploadFor=${encodeURIComponent(emp.user_id)}`;

    for (const rcpt of recipients) {
      createNotification({
        user_id: rcpt.user_id,
        title,
        body,
        type: "hr_birthday_photo_reminder",
        category: "hr",
        actor_id: CIRCLE_BOT_ID,
        link,
      });
      sentCount += 1;
    }

    const nowIso = new Date().toISOString();
    if (!log) {
      log = {
        id: `mslog_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        key: logKey,
        mode: "birthday",
        user_id: emp.user_id,
        target_year: info.target_year,
        h3_notified_at: nowIso,
        created_at: nowIso,
      };
      db.mini_studio_logs.unshift(log);
    } else {
      log.h3_notified_at = nowIso;
    }
    dirty = true;
  }

  if (dirty) {
    saveDbToFile(false);
  }
  return { sent: sentCount };
}

export function registerMiniStudioRoutes(app: any, deps: MiniStudioDeps) {
  const { db, getReqUser, sanitizeUser, saveDbToFile, broadcast, createNotification, createAuditLog, isHumanWorkspaceUser } = deps;

  const requireStudioAccess = (req: any, res: any) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) {
      res.status(401).json({ detail: "Unauthorized" });
      return null;
    }
    if (!canAccessMiniStudioServer(reqUser, db)) {
      res.status(403).json({
        detail: "Akses ditolak. Fitur Mini Studio hanya tersedia bagi anggota yang diberi izin oleh Super Admin.",
      });
      return null;
    }
    ensureMiniStudioCollections(db);
    return reqUser;
  };

  app.get("/api/mini-studio/overview", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;

    try {
      evaluateBirthdayReminders(deps);
    } catch {}

    const wibToday = getWibTodayParts();
    const rawMonth = String(req.query.month || "").trim();
    let annivYear = wibToday.year;
    let annivMonth = wibToday.month;
    if (/^\d{4}-\d{2}$/.test(rawMonth)) {
      const [y, m] = rawMonth.split("-").map(Number);
      if (y >= 2020 && y <= 2100 && m >= 1 && m <= 12) {
        annivYear = y;
        annivMonth = m;
      }
    }
    const annivMonthKey = `${annivYear}-${String(annivMonth).padStart(2, "0")}`;

    const humans = getActiveHumanUsers(db, isHumanWorkspaceUser);
    const logsByKey = new Map<string, any>();
    for (const l of db.mini_studio_logs || []) {
      if (l?.key) logsByKey.set(l.key, l);
    }

    const employees = humans
      .map((u: any) => {
        const safe = sanitizeUser(u);
        return {
          user_id: safe.user_id,
          name: safe.name || "",
          nickname: safe.nickname || "",
          email: safe.email || "",
          job_title: safe.job_title || "",
          department: safe.department || safe.division || "Umum",
          picture: safe.picture || safe.avatar || "",
          birth_date: safe.birth_date || "",
          join_date: safe.join_date || "",
          portrait_photo_url: safe.portrait_photo_url || "",
          portrait_photo_id: safe.portrait_photo_id || "",
        };
      })
      .sort((a: any, b: any) => String(a.name || "").localeCompare(String(b.name || ""), "id"));

    // Birthday review queue
    const birthdayToday: any[] = [];
    const birthdayUpcoming: any[] = [];
    const birthdayPublished: any[] = [];
    let missingBirthDateCount = 0;

    for (const emp of employees) {
      if (!emp.birth_date || !parseBirthMonthDay(emp.birth_date)) {
        missingBirthDateCount += 1;
        continue;
      }
      const info = computeNextBirthdayInfo(emp.birth_date, wibToday);
      if (!info) continue;

      const currentYearLog = logsByKey.get(`birthday:${emp.user_id}:${wibToday.year}`);
      const targetYearLog = logsByKey.get(`birthday:${emp.user_id}:${info.target_year}`);
      const isPublishedForTarget = Boolean(targetYearLog?.published_at);
      const isPublishedEarlierThisYear = Boolean(
        !isPublishedForTarget && currentYearLog?.published_at && info.target_year !== wibToday.year
      );
      const effectivePubLog = isPublishedForTarget
        ? targetYearLog
        : isPublishedEarlierThisYear && info.days_until > 14
        ? currentYearLog
        : null;

      const entry = {
        ...emp,
        ...info,
        has_portrait: Boolean(emp.portrait_photo_url),
        h3_notified_at: targetYearLog?.h3_notified_at || null,
        published_at: effectivePubLog?.published_at || null,
        published_post_id: effectivePubLog?.post_id || null,
        published_mode: effectivePubLog?.publish_variant || null,
        published_by_name: effectivePubLog?.published_by_name || null,
      };

      if (isPublishedForTarget) {
        birthdayPublished.push(entry);
      } else if (info.days_until === 0) {
        birthdayToday.push(entry);
      } else if (info.days_until >= 1 && info.days_until <= 14) {
        birthdayUpcoming.push(entry);
      } else if (isPublishedEarlierThisYear) {
        birthdayPublished.push(entry);
      }
    }

    birthdayUpcoming.sort((a, b) => a.days_until - b.days_until || a.name.localeCompare(b.name, "id"));
    birthdayPublished.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")));

    // Work Anniversary by join_date month (tenure >= 1 year)
    const anniversaryEmployees = employees
      .filter((emp: any) => {
        if (!emp.join_date || !isValidIsoDate(emp.join_date)) return false;
        const [jYear, jMonth] = emp.join_date.split("-").map(Number);
        return jMonth === annivMonth && annivYear - jYear >= 1;
      })
      .map((emp: any) => {
        const [jYear, , jDay] = emp.join_date.split("-").map(Number);
        const yearsOfService = annivYear - jYear;
        return {
          ...emp,
          join_day: jDay,
          years_of_service: yearsOfService,
          has_portrait: Boolean(emp.portrait_photo_url),
        };
      })
      .sort((a: any, b: any) => a.join_day - b.join_day || a.name.localeCompare(b.name, "id"));

    const annivLog = logsByKey.get(`anniversary:${annivMonthKey}`) || null;

    // Month summary counts for quick month jumping
    const anniversaryMonthCounts: Record<string, number> = {};
    for (let m = 1; m <= 12; m += 1) {
      const mKey = `${annivYear}-${String(m).padStart(2, "0")}`;
      let c = 0;
      for (const emp of employees) {
        if (!emp.join_date || !isValidIsoDate(emp.join_date)) continue;
        const [jYear, jMonth] = emp.join_date.split("-").map(Number);
        if (jMonth === m && annivYear - jYear >= 1) c += 1;
      }
      anniversaryMonthCounts[mKey] = c;
    }

    const recentCustomLogs = (db.mini_studio_logs || [])
      .filter((l: any) => l && l.mode === "custom" && l.published_at)
      .slice(0, 20);

    res.json({
      wib_today: wibToday.iso,
      workspace_name: db.workspace?.brand_name || db.workspace?.name || "ASLI",
      assistant_name: db.workspace?.assistant_name || "ASLI Assistant",
      templates: db.mini_studio_templates || [],
      fonts: db.mini_studio_fonts || [],
      assets: db.mini_studio_assets || [],
      employees,
      missing_birth_date_count: missingBirthDateCount,
      birthday_queue: {
        today: birthdayToday,
        upcoming: birthdayUpcoming,
        published: birthdayPublished,
      },
      anniversary_queue: {
        month_key: annivMonthKey,
        year: annivYear,
        month: annivMonth,
        month_name: MONTHS_ID[annivMonth - 1] || "",
        employees: anniversaryEmployees,
        slide_count: Math.ceil(anniversaryEmployees.length / 4),
        month_counts: anniversaryMonthCounts,
        published_log: annivLog
          ? {
              published_at: annivLog.published_at || null,
              post_id: annivLog.post_id || null,
              slide_count: annivLog.slide_count || 0,
              published_by_name: annivLog.published_by_name || null,
              user_ids: Array.isArray(annivLog.user_ids) ? annivLog.user_ids : [],
            }
          : null,
      },
      recent_custom_logs: recentCustomLogs,
    });
  });

  // Templates CRUD
  app.post("/api/mini-studio/templates", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;
    const sanitized = sanitizeTemplatePayload(req.body || {});
    const nowIso = new Date().toISOString();
    const tpl = {
      id: `tpl_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      ...sanitized,
      created_at: nowIso,
      updated_at: nowIso,
      created_by: reqUser.user_id,
    };
    if (tpl.is_default) {
      for (const t of db.mini_studio_templates) {
        if (t && t.category === tpl.category) t.is_default = false;
      }
    }
    db.mini_studio_templates.unshift(tpl);
    saveDbToFile(true);
    broadcast({ type: "mini_studio:changed" });
    res.status(201).json(tpl);
  });

  app.patch("/api/mini-studio/templates/:id", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;
    const id = String(req.params.id || "").trim();
    const tpl = db.mini_studio_templates.find((t: any) => t && t.id === id);
    if (!tpl) return res.status(404).json({ detail: "Template tidak ditemukan." });

    const sanitized = sanitizeTemplatePayload(req.body || {}, tpl);
    if (sanitized.is_default) {
      for (const other of db.mini_studio_templates) {
        if (other && other.id !== id && other.category === sanitized.category) {
          other.is_default = false;
        }
      }
    }
    Object.assign(tpl, sanitized, {
      updated_at: new Date().toISOString(),
      updated_by: reqUser.user_id,
    });
    saveDbToFile(true);
    broadcast({ type: "mini_studio:changed" });
    res.json(tpl);
  });

  app.delete("/api/mini-studio/templates/:id", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;
    const id = String(req.params.id || "").trim();
    const idx = db.mini_studio_templates.findIndex((t: any) => t && t.id === id);
    if (idx === -1) return res.status(404).json({ detail: "Template tidak ditemukan." });
    const [removed] = db.mini_studio_templates.splice(idx, 1);
    if (removed?.is_default) {
      const replacement = db.mini_studio_templates.find((t: any) => t && t.category === removed.category);
      if (replacement) replacement.is_default = true;
    }
    saveDbToFile(true);
    broadcast({ type: "mini_studio:changed" });
    res.json({ ok: true, id });
  });

  // Custom Fonts CRUD
  app.post("/api/mini-studio/fonts", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;
    const name = String(req.body?.name || "").trim().replace(/['"\\<>]/g, "").slice(0, 80);
    const fileId = String(req.body?.file_id || "").trim().slice(0, 120);
    const url = String(req.body?.url || (fileId ? `/api/files/${fileId}` : "")).trim();
    const format = String(req.body?.format || "").trim().toLowerCase().slice(0, 20);
    if (!name) return res.status(400).json({ detail: "Nama font wajib diisi." });
    if (!isSafeInternalFileUrl(url)) {
      return res.status(400).json({ detail: "URL berkas font tidak valid." });
    }
    const allowedFormats = new Set(["woff2", "woff", "ttf", "otf", "truetype", "opentype"]);
    const safeFormat = allowedFormats.has(format) ? format : "truetype";

    const fontEntry = {
      id: `msfont_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      name,
      family: name,
      file_id: fileId || url.split("/").pop()?.split("?")[0] || "",
      url,
      format: safeFormat,
      uploaded_by: reqUser.user_id,
      created_at: new Date().toISOString(),
    };
    db.mini_studio_fonts.unshift(fontEntry);
    saveDbToFile(true);
    broadcast({ type: "mini_studio:changed" });
    res.status(201).json(fontEntry);
  });

  app.delete("/api/mini-studio/fonts/:id", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;
    const id = String(req.params.id || "").trim();
    const idx = db.mini_studio_fonts.findIndex((f: any) => f && f.id === id);
    if (idx === -1) return res.status(404).json({ detail: "Font tidak ditemukan." });
    db.mini_studio_fonts.splice(idx, 1);
    saveDbToFile(true);
    broadcast({ type: "mini_studio:changed" });
    res.json({ ok: true, id });
  });

  // Reusable PNG Overlay Assets CRUD
  app.post("/api/mini-studio/assets", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;
    const name = String(req.body?.name || "Objek PNG").trim().slice(0, 80) || "Objek PNG";
    const fileId = String(req.body?.file_id || "").trim().slice(0, 120);
    const url = String(req.body?.url || (fileId ? `/api/files/${fileId}` : "")).trim();
    if (!isSafeInternalFileUrl(url)) {
      return res.status(400).json({ detail: "URL objek PNG tidak valid." });
    }
    const width = Math.max(16, Math.min(4000, Number(req.body?.width) || 400));
    const height = Math.max(16, Math.min(4000, Number(req.body?.height) || 400));
    const assetEntry = {
      id: `msasset_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      name,
      file_id: fileId || url.split("/").pop()?.split("?")[0] || "",
      url,
      width,
      height,
      uploaded_by: reqUser.user_id,
      created_at: new Date().toISOString(),
    };
    db.mini_studio_assets.unshift(assetEntry);
    saveDbToFile(true);
    broadcast({ type: "mini_studio:changed" });
    res.status(201).json(assetEntry);
  });

  app.delete("/api/mini-studio/assets/:id", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;
    const id = String(req.params.id || "").trim();
    const idx = db.mini_studio_assets.findIndex((a: any) => a && a.id === id);
    if (idx === -1) return res.status(404).json({ detail: "Objek PNG tidak ditemukan." });
    db.mini_studio_assets.splice(idx, 1);
    saveDbToFile(true);
    broadcast({ type: "mini_studio:changed" });
    res.json({ ok: true, id });
  });

  // Quick update 3:4 portrait & optional birth_date from Mini Studio Review Queue (two-way sync with HR Data)
  app.patch("/api/mini-studio/employees/:userId/portrait", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;
    const targetId = String(req.params.userId || "").trim();
    const target = (db.users || []).find((u: any) => u && u.user_id === targetId && u.status !== "deleted");
    if (!target) return res.status(404).json({ detail: "Karyawan tidak ditemukan." });

    const body = req.body || {};
    if (body.portrait_photo_url !== undefined) {
      const rawUrl = String(body.portrait_photo_url || "").trim();
      if (rawUrl && !isSafeInternalFileUrl(rawUrl)) {
        return res.status(400).json({ detail: "URL foto potret 3:4 tidak valid." });
      }
      target.portrait_photo_url = rawUrl;
      target.portrait_photo_id = rawUrl
        ? String(body.portrait_photo_id || rawUrl.split("/").pop()?.split("?")[0] || "").trim()
        : "";
    }
    if (body.birth_date !== undefined) {
      const rawDob = String(body.birth_date || "").trim();
      if (rawDob && !parseBirthMonthDay(rawDob)) {
        return res.status(400).json({ detail: "Format tanggal lahir tidak valid (gunakan MM-DD)." });
      }
      target.birth_date = rawDob;
    }

    target.updated_at = new Date().toISOString();
    saveDbToFile(true);
    const safeUser = sanitizeUser(target);
    broadcast({ type: "users:changed", user: safeUser });
    broadcast({ type: "hr:changed", user_id: target.user_id });
    broadcast({ type: "mini_studio:changed" });
    res.json({
      user_id: safeUser.user_id,
      portrait_photo_url: safeUser.portrait_photo_url || "",
      portrait_photo_id: safeUser.portrait_photo_id || "",
      birth_date: safeUser.birth_date || "",
    });
  });

  // 1-Click Publish via ASLI Assistant (supports Birthday card / Birthday text-only / Anniversary multi-slide collage / Custom)
  app.post("/api/mini-studio/publish", (req: any, res: any) => {
    const reqUser = requireStudioAccess(req, res);
    if (!reqUser) return;

    const body = req.body || {};
    const mode = ["birthday", "anniversary", "custom"].includes(body.mode) ? body.mode : "custom";
    const text = String(body.caption || body.text || "").trim().slice(0, 4000);
    const rawTopic = String(
      body.topic ||
        (mode === "birthday" ? "UlangTahun" : mode === "anniversary" ? "WorkAnniversary" : "MiniStudio")
    )
      .replace(/^#+/, "")
      .replace(/[^\p{L}\p{N}_]/gu, "")
      .slice(0, 40);

    const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
    const attachments = rawAttachments
      .slice(0, 25)
      .map((att: any, idx: number) => {
        if (!att || typeof att !== "object") return null;
        const url = String(att.url || (att.id ? `/api/files/${att.id}` : "")).trim();
        if (!isSafeInternalFileUrl(url)) return null;
        const id = String(att.id || url.split("/").pop()?.split("?")[0] || `att_${idx}`).trim();
        return {
          id,
          name: String(att.name || `mini-studio-${idx + 1}.png`).slice(0, 120),
          url,
          content_type: String(att.content_type || "image/png").slice(0, 80),
          size: Math.max(0, Number(att.size) || 0),
        };
      })
      .filter(Boolean);

    if (!text && attachments.length === 0) {
      return res.status(400).json({ detail: "Caption atau gambar wajib diisi sebelum diterbitkan." });
    }

    const activeHumans = getActiveHumanUsers(db, isHumanWorkspaceUser);
    const validUserIds = new Set(activeHumans.map((u: any) => u.user_id));
    const rawMentionIds = Array.isArray(body.mention_ids) ? body.mention_ids : [];
    const mentionIds = Array.from(
      new Set(rawMentionIds.map(String).filter((id: string) => validUserIds.has(id)))
    );

    const botUser = (db.users || []).find((u: any) => u && u.user_id === CIRCLE_BOT_ID) || {
      user_id: CIRCLE_BOT_ID,
      name: db.workspace?.assistant_name || "ASLI Assistant",
      role: "assistant",
      is_bot: true,
    };
    const botSafe = sanitizeUser(botUser);
    const botName = botUser.name || db.workspace?.assistant_name || "ASLI Assistant";

    const nowIso = new Date().toISOString();
    const newPost = {
      id: `pst_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      author_id: CIRCLE_BOT_ID,
      topic: rawTopic || null,
      text,
      attachments,
      poll_id: null,
      poll: null,
      mention_ids: mentionIds,
      parent_id: null,
      likes: [],
      like_count: 0,
      liked: false,
      reactions: {},
      reply_count: 0,
      replies_preview: [],
      created_at: nowIso,
      published_via: "mini_studio",
      published_by: reqUser.user_id,
    };

    if (!Array.isArray(db.posts)) db.posts = [];
    db.posts.unshift(newPost);

    // Notify all mentioned employees directly from ASLI Assistant
    const snippet = text.replace(/\s+/g, " ").trim();
    const shortSnippet = snippet.length > 110 ? `${snippet.slice(0, 110)}...` : snippet;
    const notifTitle =
      mode === "birthday"
        ? `🎉 ${botName} mengucapkan Selamat Ulang Tahun untuk Anda!`
        : mode === "anniversary"
        ? `✨ ${botName} merayakan Work Anniversary Anda di Beranda!`
        : `${botName} menyebut Anda di Beranda`;

    for (const targetUid of mentionIds) {
      createNotification({
        user_id: targetUid,
        title: notifTitle,
        body: shortSnippet || `Lihat ucapan terbaru di Beranda.`,
        type: "post_mention",
        category: "beranda",
        actor_id: CIRCLE_BOT_ID,
        sender: botSafe,
        post_id: newPost.id,
        link: `/beranda/${newPost.id}`,
      });
    }

    // Record publish log
    const wibToday = getWibTodayParts();
    if (mode === "birthday" && body.target_user_id && validUserIds.has(String(body.target_user_id))) {
      const targetUid = String(body.target_user_id);
      const targetYear = Number(body.target_year) || wibToday.year;
      const logKey = `birthday:${targetUid}:${targetYear}`;
      let log = db.mini_studio_logs.find((l: any) => l && l.key === logKey);
      const publishVariant = attachments.length > 0 ? "card" : "text_only";
      if (!log) {
        log = {
          id: `mslog_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
          key: logKey,
          mode: "birthday",
          user_id: targetUid,
          target_year: targetYear,
          created_at: nowIso,
        };
        db.mini_studio_logs.unshift(log);
      }
      log.published_at = nowIso;
      log.post_id = newPost.id;
      log.publish_variant = publishVariant;
      log.published_by = reqUser.user_id;
      log.published_by_name = reqUser.name || "Admin";
      log.template_id = String(body.template_id || "").slice(0, 80);
    } else if (mode === "anniversary" && /^\d{4}-\d{2}$/.test(String(body.month_key || ""))) {
      const monthKey = String(body.month_key);
      const logKey = `anniversary:${monthKey}`;
      let log = db.mini_studio_logs.find((l: any) => l && l.key === logKey);
      if (!log) {
        log = {
          id: `mslog_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
          key: logKey,
          mode: "anniversary",
          month_key: monthKey,
          created_at: nowIso,
        };
        db.mini_studio_logs.unshift(log);
      }
      log.published_at = nowIso;
      log.post_id = newPost.id;
      log.slide_count = attachments.length;
      log.user_ids = mentionIds;
      log.published_by = reqUser.user_id;
      log.published_by_name = reqUser.name || "Admin";
      log.template_id = String(body.template_id || "").slice(0, 80);
    } else {
      db.mini_studio_logs.unshift({
        id: `mslog_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        key: `custom:${newPost.id}`,
        mode: "custom",
        post_id: newPost.id,
        slide_count: attachments.length,
        user_ids: mentionIds,
        template_id: String(body.template_id || "").slice(0, 80),
        template_name: String(body.template_name || "Mini Studio").slice(0, 100),
        published_at: nowIso,
        published_by: reqUser.user_id,
        published_by_name: reqUser.name || "Admin",
        created_at: nowIso,
      });
    }

    createAuditLog?.(
      reqUser.user_id,
      `menerbitkan postingan Mini Studio (${mode === "birthday" ? "Birthday" : mode === "anniversary" ? `Work Anniversary · ${attachments.length} slide` : "Template Kustom"}) ke Beranda melalui ${botName}`
    );

    saveDbToFile(true);
    broadcast({ type: "posts:changed", post_id: newPost.id });
    broadcast({ type: "mini_studio:changed" });

    res.status(201).json({
      ok: true,
      post: { ...newPost, author: botSafe },
      post_id: newPost.id,
      link: `/beranda/${newPost.id}`,
    });
  });
}
