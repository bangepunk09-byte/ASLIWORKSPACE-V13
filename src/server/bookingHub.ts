import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { resolveUserFromDb } from "./deletedUsers";

export interface BookingHubDeps {
  db: Record<string, any>;
  getReqUser: (req: Request) => any;
  sanitizeUser: (u: any) => any;
  saveDbToFile: (immediate?: boolean) => void;
  broadcast: (payload: any) => void;
  createNotification: (payload: any) => any;
  getActiveRoomSlug: () => string;
  resolvePublicBookingRoom: (
    outletSlug: string,
    hintRoomSlug?: string
  ) => { roomSlug: string; roomDb: Record<string, any>; runInRoom: <T>(fn: () => T) => T } | null;
  savePublicUploadedFile: (
    roomDb: Record<string, any>,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer }
  ) => Promise<{ id: string; name: string; url: string; mimetype: string; size: number }>;
}

export const BOOKING_STAGES = [
  { key: "lead_in", label: "Lead Masuk", shortLabel: "Lead", color: "#3B82F6", locksSlot: false },
  { key: "follow_up", label: "Follow Up & Penawaran", shortLabel: "Follow Up", color: "#6366F1", locksSlot: false },
  { key: "hold_slot", label: "Hold Slot / Tunggu DP", shortLabel: "Hold Slot", color: "#D97706", locksSlot: true },
  { key: "dp_verified", label: "DP Terverifikasi / Booked", shortLabel: "Booked (DP)", color: "#16A34A", locksSlot: true },
  { key: "paid", label: "Lunas", shortLabel: "Lunas", color: "#059669", locksSlot: true },
  { key: "completed", label: "Selesai", shortLabel: "Selesai", color: "#0F766E", locksSlot: true },
  { key: "cancelled", label: "Batal", shortLabel: "Batal", color: "#DC2626", locksSlot: false },
] as const;

export const LOCKING_STAGES = new Set<string>(["hold_slot", "dp_verified", "paid", "completed"]);

const VALID_STAGE_SET = new Set<string>(BOOKING_STAGES.map((s) => s.key));

const DURATION_TO_MINUTES: Record<string, number> = {
  "1-2 hours": 120,
  "1–2 hours": 120,
  "3-4 hours": 240,
  "3–4 hours": 240,
  "5-6 hours": 360,
  "5–6 hours": 360,
  "More than 6 hours": 480,
};

function cleanStr(val: any, maxLen = 400): string {
  return String(val ?? "")
    .replace(/\u0000/g, "")
    .trim()
    .slice(0, maxLen);
}

function cleanSafeUrl(val: any): string {
  const raw = cleanStr(val, 1000);
  if (!raw) return "";
  if (raw.startsWith("preset:") || raw.startsWith("/api/files/") || raw.startsWith("/")) {
    return raw.startsWith("//") ? "" : raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {}
  return "";
}

function cleanHexColor(val: any, fallback = "#B45309"): string {
  const raw = cleanStr(val, 20);
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback;
}

function slugifyOutlet(name: string): string {
  const base = cleanStr(name, 80)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `outlet-${Date.now().toString(36)}`;
}

function cleanPublicPath(val: any, fallback = "formbooking"): string {
  const raw = cleanStr(val, 120)
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-z0-9/_-]+/g, "-")
    .replace(/\/+/g, "/")
    .replace(/^-+|-+$/g, "");
  return raw || fallback;
}

function cleanPublicDomain(val: any): string {
  const raw = cleanStr(val, 200).replace(/\/+$/, "");
  if (!raw) return "";
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {}
  return "";
}

function findPublicOutlet(roomDb: Record<string, any>, rawSlug: string): any | null {
  let decoded = String(rawSlug || "");
  try { decoded = decodeURIComponent(decoded); } catch {}
  const slug = cleanStr(decoded, 160).toLowerCase().replace(/^\/+|\/+$/g, "");
  const stripped = slug.replace(/^(?:formbooking|book)\/+/, "");
  const outlets = (roomDb.booking_outlets || []).filter((o: any) => o && !o.deleted);
  if (!slug || slug === "default" || slug === "formbooking" || slug === "book") {
    return (
      outlets.find((o: any) => cleanPublicPath(o.public_path, "") === "formbooking") ||
      outlets.find((o: any) => String(o.slug || "").toLowerCase() === "beezy-coffee-space") ||
      outlets.find((o: any) => o.public_form_enabled !== false) ||
      outlets[0] ||
      null
    );
  }
  return (
    outlets.find((o: any) => {
      const s = String(o.slug || "").toLowerCase();
      const id = String(o.id || "").toLowerCase();
      const p = cleanPublicPath(o.public_path, "");
      const pStripped = p.replace(/^(?:formbooking|book)\/+/, "");
      return (
        s === slug ||
        s === stripped ||
        id === slug ||
        p === slug ||
        p === `formbooking/${stripped}` ||
        p === `book/${stripped}` ||
        (pStripped && pStripped === stripped)
      );
    }) || null
  );
}

export function parseTimeToMinutes(timeStr: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

export function minutesToTimeStr(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function resolveEndTime(startTime: string, endTime?: string, durationLabel?: string): string {
  const startMin = parseTimeToMinutes(startTime);
  if (startMin === null) return endTime || "12:00";
  const parsedEnd = parseTimeToMinutes(String(endTime || ""));
  if (parsedEnd !== null && parsedEnd > startMin) {
    return minutesToTimeStr(parsedEnd);
  }
  const durMin = DURATION_TO_MINUTES[String(durationLabel || "").trim()] || 120;
  return minutesToTimeStr(Math.min(23 * 60 + 30, startMin + durMin));
}

function isValidIsoDate(d: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(d || "").trim());
}

function makeDefaultBeezyOutlet(nowIso: string) {
  return {
    id: "outlet_beezy_coffee_space",
    slug: "beezy-coffee-space",
    public_path: "formbooking",
    public_domain: "",
    name: "Beezy Coffee Space",
    tagline: "Host Your Next Gathering at Beezy",
    intro_copy:
      "From team meetings, birthday celebrations and to creative workshops and casual get-togethers, Beezy is a space for bringing people together. Our drinks range from Rp25K–55K per cup. Tell us a little about your plans, and let's make something happen ☕",
    drink_price_note: "Rp25K–55K per cup",
    menu_url: "https://beezycoffee.com/menu",
    tixfly_url: "https://beezycoffee.com/event/event",
    cover_image: "preset:beezy_cover",
    logo_url: "",
    accent_color: "#B45309",
    address: "Jakarta Selatan, Indonesia",
    phone: "",
    whatsapp_pic: "",
    default_pic_id: "",
    public_form_enabled: true,
    operating_hours: { open: "08:00", close: "23:00" },
    bank_info: {
      bank_name: "BCA",
      account_number: "1234567890",
      account_holder: "PT ASLI Group Indonesia",
      qris_note: "Cantumkan Kode Booking pada berita transfer agar cepat diverifikasi.",
    },
    terms: [
      "My booking is confirmed only after Beezy verifies the required booking fee payment.",
      "Event participants are required to purchase beverages from Beezy during the event, according to the agreed booking terms.",
      "I have provided accurate information about my event and space requirements.",
    ],
    invoice_defaults: {
      company_name: "Beezy Coffee Space",
      company_subtitle: "Event Space & Specialty Coffee · ASLI Group",
      address: "Jakarta Selatan, Indonesia",
      phone: "",
      email: "events@beezycoffee.com",
      website: "aslispace.id",
      accent_color: "#DC2626",
      _red_theme_migrated: true,
      tax_percent: 0,
      service_percent: 0,
      payment_notes:
        "Booking fee (DP) mengunci jadwal ruangan. Pelunasan dilakukan maksimal H-1 sebelum acara dimulai.",
      terms:
        "1. Booking dinyatakan sah setelah pembayaran Booking Fee (DP) diverifikasi.\n2. Perubahan jadwal dapat diajukan maksimal H-3 selama slot masih tersedia.\n3. Peserta acara wajib mengikuti ketentuan minimum order minuman Beezy Coffee Space.",
      thank_you_note: "Thanks for your Business!",
      signer_name: "",
      signer_role: "Event & Booking Coordinator",
    },
    rooms: [
      {
        id: "room_beezy_vip",
        name: "VIP Room",
        capacity_label: "up to 36 people",
        max_pax: 36,
        description:
          "Privat, tenang, fokus. Pas buat meeting, private dinner, atau acara intimate.",
        image_url: "preset:beezy_vip",
        color: "#7C3AED",
        base_price: 2500000,
        min_spend: 2000000,
        dp_default: 1000000,
        active: true,
      },
      {
        id: "room_beezy_regular",
        name: "Regular Room",
        capacity_label: "up to 60 people",
        max_pax: 60,
        description:
          "Open, santai, gampang diatur. Cocok buat gathering, workshop, sampai nobar rame-rame.",
        image_url: "preset:beezy_regular",
        color: "#0EA5E9",
        base_price: 3500000,
        min_spend: 3000000,
        dp_default: 1500000,
        active: true,
      },
      {
        id: "room_beezy_smoking",
        name: "Indoor Smoking Room",
        capacity_label: "up to 30 people",
        max_pax: 30,
        description: "Exhaust kencang, jadi udara tetap fresh dan nggak pengap.",
        image_url: "preset:beezy_smoking",
        color: "#D97706",
        base_price: 2000000,
        min_spend: 1500000,
        dp_default: 750000,
        active: true,
      },
    ],
    created_at: nowIso,
    updated_at: nowIso,
  };
}

export function ensureBookingState(db: Record<string, any>): boolean {
  let mutated = false;
  if (!Array.isArray(db.booking_outlets)) {
    db.booking_outlets = [];
    mutated = true;
  }
  if (!Array.isArray(db.bookings)) {
    db.bookings = [];
    mutated = true;
  }
  if (!Array.isArray(db.booking_invoices)) {
    db.booking_invoices = [];
    mutated = true;
  }
  if (db.booking_outlets.length === 0) {
    db.booking_outlets.push(makeDefaultBeezyOutlet(new Date().toISOString()));
    mutated = true;
  } else {
    for (const o of db.booking_outlets) {
      if (!o || o.deleted) continue;
      if (o.public_path === undefined) {
        o.public_path =
          o.id === "outlet_beezy_coffee_space" || o.slug === "beezy-coffee-space"
            ? "formbooking"
            : `formbooking/${o.slug || "booking"}`;
        mutated = true;
      }
      if (o.public_domain === undefined) {
        o.public_domain = "";
        mutated = true;
      }
      if (!o.invoice_defaults || typeof o.invoice_defaults !== "object") {
        o.invoice_defaults = {};
        mutated = true;
      }
      if (!o.invoice_defaults._red_theme_migrated) {
        if (!o.invoice_defaults.accent_color || o.invoice_defaults.accent_color === "#B45309") {
          o.invoice_defaults.accent_color = "#DC2626";
        }
        o.invoice_defaults._red_theme_migrated = true;
        mutated = true;
      }
      if (o.invoice_defaults.website === undefined) {
        o.invoice_defaults.website = "aslispace.id";
        mutated = true;
      }
      if (o.invoice_defaults.thank_you_note === undefined) {
        o.invoice_defaults.thank_you_note = "Thanks for your Business!";
        mutated = true;
      }
    }
  }
  for (const b of db.bookings) {
    if (!b || b.deleted) continue;
    if (!Array.isArray(b.attachments)) {
      b.attachments = normalizeBookingAttachments([], b);
      mutated = true;
    }
  }
  return mutated;
}

export function resolveBookingPipelineLink(db: Record<string, any>, outletId: string, bookingId: string): string {
  const pipelines = Array.isArray(db?.workspace?.sales_pipelines) ? db.workspace.sales_pipelines : [];
  const exact = pipelines.find(
    (p: any) => p && p.pipeline_mode === "b2c" && p.booking_outlet_id && String(p.booking_outlet_id) === String(outletId)
  );
  const fallbackB2c =
    exact ||
    pipelines.find((p: any) => p && p.id === "b2c_fnb") ||
    pipelines.find((p: any) => p && p.pipeline_mode === "b2c");
  const pipeId = fallbackB2c?.id || "b2c_fnb";
  return `/sales?pipeline=${encodeURIComponent(pipeId)}&booking=${encodeURIComponent(bookingId)}`;
}

export function createBookingOutlet(
  db: Record<string, any>,
  opts: {
    name: string;
    slug?: string;
    public_path?: string;
    public_domain?: string;
    tagline?: string;
    intro_copy?: string;
    drink_price_note?: string;
    menu_url?: string;
    tixfly_url?: string;
    cover_image?: string;
    logo_url?: string;
    accent_color?: string;
    address?: string;
    phone?: string;
    email?: string;
    whatsapp_pic?: string;
    default_pic_id?: string;
    public_form_enabled?: boolean;
    operating_hours?: any;
    bank_info?: any;
    terms?: any[];
    rooms?: any[];
    created_by_id?: string;
    created_by_name?: string;
  }
) {
  ensureBookingState(db);
  const name = cleanStr(opts.name, 100) || "Outlet Baru";
  const baseSlug = slugifyOutlet(opts.slug || name);
  const existingSlugs = new Set(
    (db.booking_outlets || []).filter((o: any) => o && !o.deleted).map((o: any) => String(o.slug || "").toLowerCase())
  );
  let slug = baseSlug;
  let suffix = 2;
  while (existingSlugs.has(slug)) {
    slug = `${baseSlug}-${suffix++}`;
  }

  const nowIso = new Date().toISOString();
  const accent = cleanHexColor(opts.accent_color, "#FF5364");
  const newOutlet = {
    id: `outlet_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    slug,
    public_path: cleanPublicPath(opts.public_path, `formbooking/${slug}`),
    public_domain: cleanPublicDomain(opts.public_domain),
    name,
    tagline: cleanStr(opts.tagline || `Host Your Next Event at ${name}`, 160),
    intro_copy: cleanStr(
      opts.intro_copy ||
        `Rayakan momen spesial, meeting tim, atau workshop kreatif Anda di ${name}. Isi detail rencana acara Anda di bawah ini agar tim kami segera membantu.`,
      1000
    ),
    drink_price_note: cleanStr(opts.drink_price_note || "", 120),
    menu_url: cleanSafeUrl(opts.menu_url),
    tixfly_url: cleanSafeUrl(opts.tixfly_url || "https://tixfly.id"),
    cover_image: cleanSafeUrl(opts.cover_image || "preset:beezy_cover"),
    logo_url: cleanSafeUrl(opts.logo_url),
    accent_color: accent,
    address: cleanStr(opts.address || "Jakarta, Indonesia", 300),
    phone: cleanStr(opts.phone, 40),
    whatsapp_pic: cleanStr(opts.whatsapp_pic || opts.phone, 40),
    default_pic_id: cleanStr(opts.default_pic_id || opts.created_by_id || "", 80),
    public_form_enabled: opts.public_form_enabled !== false,
    operating_hours: {
      open: cleanStr(opts.operating_hours?.open || "08:00", 10),
      close: cleanStr(opts.operating_hours?.close || "23:00", 10),
    },
    bank_info: {
      bank_name: cleanStr(opts.bank_info?.bank_name || "BCA", 60),
      account_number: cleanStr(opts.bank_info?.account_number || "", 60),
      account_holder: cleanStr(opts.bank_info?.account_holder || name, 120),
      qris_note: cleanStr(opts.bank_info?.qris_note || "", 240),
    },
    terms:
      Array.isArray(opts.terms) && opts.terms.length > 0
        ? opts.terms.map((t: any) => cleanStr(t, 400)).filter(Boolean).slice(0, 6)
        : [
            `My booking is confirmed only after ${name} verifies the required booking fee payment.`,
            `Event participants agree to follow the F&B minimum order terms of ${name}.`,
            "I have provided accurate information about my event and space requirements.",
          ],
    invoice_defaults: {
      company_name: name,
      company_subtitle: "Part of ASLI Group",
      address: cleanStr(opts.address || "Jakarta, Indonesia", 300),
      phone: cleanStr(opts.phone, 40),
      email: cleanStr(opts.email, 120),
      website: "aslispace.id",
      accent_color: "#DC2626",
      _red_theme_migrated: true,
      tax_percent: 0,
      service_percent: 0,
      payment_notes: "Booking fee (DP) mengunci jadwal ruangan. Pelunasan maksimal H-1 acara.",
      terms: "1. Booking sah setelah DP diverifikasi.\n2. Perubahan jadwal maksimal H-3 selama slot tersedia.",
      thank_you_note: "Thanks for your Business!",
      signer_name: cleanStr(opts.created_by_name || "", 120),
      signer_role: "Event & Booking Coordinator",
    },
    rooms:
      Array.isArray(opts.rooms) && opts.rooms.length > 0
        ? opts.rooms.map((r: any, idx: number) => ({
            id: cleanStr(r.id || `room_${Date.now()}_${idx}`, 80),
            name: cleanStr(r.name || `Ruangan ${idx + 1}`, 100),
            capacity_label: cleanStr(r.capacity_label || `up to ${Number(r.max_pax) || 30} people`, 60),
            max_pax: Math.max(1, Number(r.max_pax) || 30),
            description: cleanStr(r.description, 400),
            image_url: cleanSafeUrl(r.image_url || "preset:beezy_regular"),
            color: cleanHexColor(r.color, "#0EA5E9"),
            base_price: Math.max(0, Number(r.base_price) || 0),
            min_spend: Math.max(0, Number(r.min_spend) || 0),
            dp_default: Math.max(0, Number(r.dp_default) || 0),
            active: r.active !== false,
          }))
        : [
            {
              id: `room_${Date.now()}_main`,
              name: "Main Event Space",
              capacity_label: "up to 40 people",
              max_pax: 40,
              description: "Ruang serbaguna untuk gathering, meeting, dan acara komunitas.",
              image_url: "preset:beezy_regular",
              color: "#0EA5E9",
              base_price: 2500000,
              min_spend: 2000000,
              dp_default: 1000000,
              active: true,
            },
          ],
    created_at: nowIso,
    updated_at: nowIso,
  };

  db.booking_outlets.push(newOutlet);
  return newOutlet;
}

export function findSlotConflict(
  db: Record<string, any>,
  opts: {
    outlet_id: string;
    room_id: string;
    event_date: string;
    start_time: string;
    end_time: string;
    exclude_booking_id?: string;
  }
): any | null {
  if (!opts.outlet_id || !opts.room_id || !isValidIsoDate(opts.event_date)) return null;
  const reqStart = parseTimeToMinutes(opts.start_time);
  const reqEnd = parseTimeToMinutes(opts.end_time);
  if (reqStart === null || reqEnd === null || reqEnd <= reqStart) return null;

  const list = Array.isArray(db.bookings) ? db.bookings : [];
  for (const b of list) {
    if (!b || b.deleted) continue;
    if (opts.exclude_booking_id && String(b.id) === String(opts.exclude_booking_id)) continue;
    if (String(b.outlet_id) !== String(opts.outlet_id)) continue;
    if (String(b.room_id) !== String(opts.room_id)) continue;
    if (String(b.event_date) !== String(opts.event_date)) continue;
    if (!LOCKING_STAGES.has(String(b.stage || ""))) continue;

    const exStart = parseTimeToMinutes(String(b.start_time || ""));
    const exEnd = parseTimeToMinutes(resolveEndTime(String(b.start_time || ""), String(b.end_time || ""), b.duration_label));
    if (exStart === null || exEnd === null) continue;
    if (reqStart < exEnd && reqEnd > exStart) {
      return b;
    }
  }
  return null;
}

function generateBookingCode(db: Record<string, any>, outlet: any): string {
  const year = new Date().getFullYear();
  const prefixRaw = cleanStr(outlet?.name || "BKG", 20)
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase()
    .slice(0, 3);
  const prefix = prefixRaw || "BKG";
  const count = (Array.isArray(db.bookings) ? db.bookings.length : 0) + 1;
  return `${prefix}-${year}-${String(count).padStart(3, "0")}`;
}

function generateInvoiceNumber(db: Record<string, any>, outlet: any): string {
  const year = new Date().getFullYear();
  const month = String(new Date().getMonth() + 1).padStart(2, "0");
  const prefixRaw = cleanStr(outlet?.name || "INV", 20)
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase()
    .slice(0, 3);
  const prefix = prefixRaw || "BZY";
  const existing = (Array.isArray(db.booking_invoices) ? db.booking_invoices : []).filter(
    (inv: any) => inv && !inv.deleted
  ).length;
  return `INV-${prefix}-${year}${month}-${String(existing + 1).padStart(3, "0")}`;
}

function computeInvoiceTotals(payload: any) {
  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const items = rawItems.map((it: any, idx: number) => {
    const qty = Math.max(0, Number(it?.qty ?? 1) || 0);
    const unit_price = Math.max(0, Number(it?.unit_price ?? 0) || 0);
    return {
      id: cleanStr(it?.id || `item_${idx + 1}`, 60),
      description: cleanStr(it?.description || "Item", 240),
      details: cleanStr(it?.details || "", 300),
      qty,
      unit_price,
      amount: Math.round(qty * unit_price),
    };
  });
  const subtotal = items.reduce((sum: number, it: any) => sum + it.amount, 0);
  const discount_amount = Math.max(0, Math.min(subtotal, Math.round(Number(payload.discount_amount ?? 0) || 0)));
  const afterDiscount = Math.max(0, subtotal - discount_amount);
  const service_percent = Math.max(0, Math.min(50, Number(payload.service_percent ?? 0) || 0));
  const tax_percent = Math.max(0, Math.min(50, Number(payload.tax_percent ?? 0) || 0));
  const service_amount = Math.round((afterDiscount * service_percent) / 100);
  const tax_amount = Math.round(((afterDiscount + service_amount) * tax_percent) / 100);
  const grand_total = afterDiscount + service_amount + tax_amount;
  const dp_deduction = Math.max(0, Math.min(grand_total, Math.round(Number(payload.dp_deduction ?? 0) || 0)));
  const invoice_type = ["dp", "settlement", "full"].includes(String(payload.invoice_type || ""))
    ? String(payload.invoice_type)
    : "full";
  const amount_due =
    invoice_type === "settlement" ? Math.max(0, grand_total - dp_deduction) : grand_total;

  return {
    items,
    subtotal,
    discount_amount,
    service_percent,
    service_amount,
    tax_percent,
    tax_amount,
    grand_total,
    dp_deduction: invoice_type === "settlement" ? dp_deduction : 0,
    amount_due,
    invoice_type,
  };
}

function formatDateLongServer(isoDate: string): string {
  if (!isoDate) return "-";
  try {
    const [y, m, d] = String(isoDate).split("-").map(Number);
    if (!y || !m || !d) return isoDate;
    const months = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember",
    ];
    return `${d} ${months[m - 1] || m} ${y}`;
  } catch {
    return isoDate;
  }
}

const VALID_ATT_KINDS = new Set(["dp_receipt", "settlement_receipt", "invoice_proof", "other"]);

function normalizeBookingAttachments(rawList: any, booking?: any): any[] {
  if (
    Array.isArray(rawList) &&
    rawList.length === 0 &&
    !booking?.dp_receipt_url &&
    !booking?.settlement_receipt_url
  ) {
    return [];
  }
  const result: any[] = [];
  const seenUrls = new Set<string>();
  let cachedNowIso = "";
  const getNowIso = () => cachedNowIso || (cachedNowIso = new Date().toISOString());

  const pushUnique = (item: any) => {
    const url = cleanSafeUrl(item?.url);
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    const kind = VALID_ATT_KINDS.has(String(item?.kind || "")) ? String(item.kind) : "other";
    result.push({
      id: cleanStr(item?.id || `att_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`, 80),
      kind,
      name: cleanStr(item?.name || "Lampiran", 180),
      url,
      uploaded_by: cleanStr(item?.uploaded_by || "", 120),
      created_at: cleanStr(item?.created_at || getNowIso(), 40),
    });
  };

  if (Array.isArray(rawList)) {
    for (const item of rawList) pushUnique(item);
  }
  if (booking?.dp_receipt_url) {
    pushUnique({
      id: `att_dp_${booking.id || "legacy"}`,
      kind: "dp_receipt",
      name: booking.dp_receipt_name || "Bukti Transfer DP",
      url: booking.dp_receipt_url,
      uploaded_by: booking.full_name || "Client",
      created_at: booking.created_at || getNowIso(),
    });
  }
  if (booking?.settlement_receipt_url) {
    pushUnique({
      id: `att_sett_${booking.id || "legacy"}`,
      kind: "settlement_receipt",
      name: booking.settlement_receipt_name || "Bukti Pelunasan",
      url: booking.settlement_receipt_url,
      uploaded_by: booking.full_name || "Admin",
      created_at: booking.updated_at || getNowIso(),
    });
  }
  return result;
}

function syncLegacyReceiptsFromAttachments(booking: any) {
  const list = Array.isArray(booking.attachments) ? booking.attachments : [];
  const dpAtt = list.find((a: any) => a.kind === "dp_receipt");
  const settAtt = list.find((a: any) => a.kind === "settlement_receipt");
  if (dpAtt && !booking.dp_receipt_url) {
    booking.dp_receipt_url = dpAtt.url;
    booking.dp_receipt_name = dpAtt.name;
  }
  if (settAtt && !booking.settlement_receipt_url) {
    booking.settlement_receipt_url = settAtt.url;
    booking.settlement_receipt_name = settAtt.name;
  }
}

function buildAutoInvoiceForBooking(
  db: Record<string, any>,
  booking: any,
  outlet: any,
  actor?: { user_id?: string; name?: string } | null
) {
  const defaults = outlet?.invoice_defaults || {};
  const nowIso = new Date().toISOString();
  const issueDate = nowIso.slice(0, 10);
  const dueDt = new Date();
  dueDt.setDate(dueDt.getDate() + 3);
  const dueDate = dueDt.toISOString().slice(0, 10);

  const totalAmt = Math.max(0, Number(booking.total_amount || 0));
  const dpAmt = Math.max(0, Number(booking.dp_amount || 0));
  const hasDp = dpAmt > 0 && !booking.settlement_verified;
  const invoiceType = booking.settlement_verified ? "settlement" : hasDp ? "dp" : "full";

  const facilitiesStr =
    Array.isArray(booking.facilities) && booking.facilities.length > 0
      ? ` · Fasilitas: ${booking.facilities.join(", ")}`
      : "";
  const scheduleDetail = `${formatDateLongServer(booking.event_date)} (${booking.start_time || "10:00"}–${booking.end_time || "12:00"} WIB)${
    booking.expected_pax ? ` · ${booking.expected_pax}` : ""
  }${facilitiesStr}`;

  const items =
    invoiceType === "dp"
      ? [
          {
            id: "item_1",
            description: `Booking Fee (DP) · ${booking.room_name || "Event Space"}`,
            details: `${scheduleDetail}${totalAmt > 0 ? ` · Total Paket Rp ${totalAmt.toLocaleString("id-ID")}` : ""}`,
            qty: 1,
            unit_price: dpAmt,
          },
        ]
      : [
          {
            id: "item_1",
            description: `Sewa & Paket Event Space · ${booking.room_name || "Event Space"}`,
            details: scheduleDetail,
            qty: 1,
            unit_price: totalAmt || dpAmt,
          },
        ];

  const calc = computeInvoiceTotals({
    items,
    discount_amount: 0,
    service_percent: Number(defaults.service_percent || 0),
    tax_percent: Number(defaults.tax_percent || 0),
    dp_deduction: invoiceType === "settlement" ? dpAmt : 0,
    invoice_type: invoiceType,
  });

  const status = booking.settlement_verified
    ? "paid"
    : booking.dp_verified
      ? "dp_paid"
      : "unpaid";

  return {
    id: `inv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    invoice_number: generateInvoiceNumber(db, outlet),
    booking_id: booking.id,
    booking_code: booking.booking_code,
    outlet_id: outlet.id,
    outlet_name: outlet.name,
    invoice_type: calc.invoice_type,
    status,
    auto_generated: true,
    issue_date: issueDate,
    due_date: dueDate,
    branding: {
      logo_url: cleanSafeUrl(outlet.logo_url || ""),
      company_name: cleanStr(defaults.company_name || outlet.name || "Beezy Coffee Space", 140),
      company_subtitle: cleanStr(defaults.company_subtitle || "", 180),
      address: cleanStr(defaults.address || outlet.address || "", 300),
      phone: cleanStr(defaults.phone || outlet.phone || "", 60),
      email: cleanStr(defaults.email || "", 120),
      website: cleanStr(defaults.website || "aslispace.id", 120),
      accent_color: cleanHexColor(defaults.accent_color, "#DC2626"),
      bank_name: cleanStr(outlet.bank_info?.bank_name || "BCA", 60),
      account_number: cleanStr(outlet.bank_info?.account_number || "", 60),
      account_holder: cleanStr(outlet.bank_info?.account_holder || outlet.name || "", 140),
      qris_note: cleanStr(outlet.bank_info?.qris_note || "", 300),
    },
    bill_to: {
      name: cleanStr(booking.full_name || "", 140),
      organization: cleanStr(booking.organization_name || "", 140),
      phone: cleanStr(booking.phone || "", 40),
      email: cleanStr(booking.email || "", 120),
      address: cleanStr(booking.client_address || "", 240),
      event_summary: `${booking.room_name || ""} · ${formatDateLongServer(booking.event_date)} (${booking.start_time || ""}–${booking.end_time || ""} WIB)`,
    },
    items: calc.items,
    subtotal: calc.subtotal,
    discount_amount: calc.discount_amount,
    service_percent: calc.service_percent,
    service_amount: calc.service_amount,
    tax_percent: calc.tax_percent,
    tax_amount: calc.tax_amount,
    grand_total: calc.grand_total,
    dp_deduction: calc.dp_deduction,
    amount_due: calc.amount_due,
    notes: cleanStr(defaults.payment_notes || "", 1000),
    terms: cleanStr(defaults.terms || "", 1500),
    thank_you_note: cleanStr(defaults.thank_you_note || "Thanks for your Business!", 180),
    signer_name: cleanStr(defaults.signer_name || actor?.name || booking.pic_user_name || "", 120),
    signer_role: cleanStr(defaults.signer_role || "Event & Booking Coordinator", 120),
    attachments: Array.isArray(booking.attachments) ? booking.attachments.map((a: any) => ({ ...a })) : [],
    created_by_id: actor?.user_id || "",
    created_by_name: actor?.name || booking.full_name || "Form Publik",
    created_at: nowIso,
    updated_at: nowIso,
  };
}

function syncBookingToLinkedInvoices(db: Record<string, any>, booking: any): any[] {
  const synced: any[] = [];
  const linked = (db.booking_invoices || []).filter(
    (inv: any) => inv && !inv.deleted && inv.booking_id === booking.id
  );
  const nowIso = new Date().toISOString();
  const eventSummary = `${booking.room_name || ""} · ${formatDateLongServer(booking.event_date)} (${booking.start_time || ""}–${booking.end_time || ""} WIB)`;

  for (const inv of linked) {
    inv.bill_to = {
      ...(inv.bill_to || {}),
      name: cleanStr(booking.full_name || inv.bill_to?.name, 140),
      organization: cleanStr(booking.organization_name ?? inv.bill_to?.organization, 140),
      phone: cleanStr(booking.phone ?? inv.bill_to?.phone, 40),
      email: cleanStr(booking.email ?? inv.bill_to?.email, 120),
      address: cleanStr(booking.client_address ?? inv.bill_to?.address, 240),
      event_summary: eventSummary,
    };
    inv.attachments = Array.isArray(booking.attachments)
      ? booking.attachments.map((a: any) => ({ ...a }))
      : inv.attachments || [];

    if (inv.auto_generated && inv.status === "unpaid" && Array.isArray(inv.items) && inv.items.length === 1) {
      const targetPrice =
        inv.invoice_type === "dp" ? Number(booking.dp_amount || 0) : Number(booking.total_amount || 0);
      if (targetPrice > 0) {
        inv.items[0].unit_price = targetPrice;
      }
      const calc = computeInvoiceTotals(inv);
      inv.items = calc.items;
      inv.subtotal = calc.subtotal;
      inv.discount_amount = calc.discount_amount;
      inv.service_amount = calc.service_amount;
      inv.tax_amount = calc.tax_amount;
      inv.grand_total = calc.grand_total;
      inv.dp_deduction = calc.dp_deduction;
      inv.amount_due = calc.amount_due;
    }
    if (booking.settlement_verified && inv.status !== "void") {
      inv.status = "paid";
    } else if (booking.dp_verified && inv.invoice_type === "dp" && inv.status === "unpaid") {
      inv.status = "dp_paid";
    }
    inv.updated_at = nowIso;
    synced.push(inv);
  }
  return synced;
}

const STAGE_ORDER_MAP: Record<string, number> = {
  lead_in: 1,
  follow_up: 2,
  hold_slot: 3,
  dp_verified: 4,
  paid: 5,
  completed: 6,
  cancelled: 7,
};

function getTodayJakartaIso(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {}
  return new Date().toISOString().slice(0, 10);
}

interface AutoStageResult {
  changed: boolean;
  from: string;
  to: string;
  reason: string;
  blocked_reason?: string;
}

function reconcileBookingAutoStage(
  db: Record<string, any>,
  booking: any,
  opts?: {
    actor?: { user_id?: string; name?: string } | null;
    hadFollowUpNote?: boolean;
    hadOfferUpdate?: boolean;
    hadManualInvoice?: boolean;
    silent?: boolean;
  }
): AutoStageResult {
  const prevStage = String(booking?.stage || "lead_in");
  if (!booking || booking.deleted || prevStage === "cancelled") {
    return { changed: false, from: prevStage, to: prevStage, reason: "" };
  }

  const nowIso = new Date().toISOString();
  const todayIso = getTodayJakartaIso();
  const activeInvoices = (Array.isArray(db.booking_invoices) ? db.booking_invoices : []).filter(
    (inv: any) => inv && !inv.deleted && inv.booking_id === booking.id && inv.status !== "void"
  );

  const hasPaidInvoice = activeInvoices.some((inv: any) => inv.status === "paid");
  const hasDpPaidInvoice = activeInvoices.some((inv: any) => inv.status === "dp_paid");
  const hasManualActiveInvoice = activeInvoices.some((inv: any) => !inv.auto_generated);

  // Sync payment verification flags upward from linked invoice statuses
  if (hasPaidInvoice) {
    if (!booking.dp_verified) {
      booking.dp_verified = true;
      booking.dp_paid_at = booking.dp_paid_at || nowIso;
    }
    if (!booking.settlement_verified) {
      booking.settlement_verified = true;
      booking.settlement_paid_at = booking.settlement_paid_at || nowIso;
    }
  } else if (hasDpPaidInvoice && !booking.dp_verified) {
    booking.dp_verified = true;
    booking.dp_paid_at = booking.dp_paid_at || nowIso;
  }

  const attachments = Array.isArray(booking.attachments) ? booking.attachments : [];
  const hasDpProof = Boolean(
    booking.dp_receipt_url ||
      attachments.some((a: any) => a && (a.kind === "dp_receipt" || a.kind === "invoice_proof"))
  );
  const hasSettlementProof = Boolean(
    booking.settlement_receipt_url ||
      attachments.some((a: any) => a && a.kind === "settlement_receipt")
  );
  const hasAnyPaymentProof = hasDpProof || hasSettlementProof || attachments.length > 0;
  const hasFollowUpActivity =
    Boolean(opts?.hadFollowUpNote) ||
    Boolean(cleanStr(booking.notes, 2000)) ||
    (Array.isArray(booking.activities) &&
      booking.activities.some((a: any) => a && (a.type === "note" || a.type === "invoice")));

  const isEventPast = Boolean(isValidIsoDate(booking.event_date) && String(booking.event_date) < todayIso);

  let targetStage = prevStage;
  let reason = "";

  if ((booking.settlement_verified || hasPaidInvoice) && isEventPast) {
    targetStage = "completed";
    reason = "Pelunasan & invoice sudah lunas serta tanggal acara telah selesai";
  } else if (booking.settlement_verified || hasPaidInvoice) {
    targetStage = "paid";
    reason = hasPaidInvoice ? "Invoice telah berstatus Lunas (Paid)" : "Pelunasan booking telah terverifikasi";
  } else if (booking.dp_verified || hasDpPaidInvoice) {
    targetStage = "dp_verified";
    reason = hasDpPaidInvoice ? "Invoice DP berstatus DP Paid" : "Pembayaran DP telah terverifikasi";
  } else if (hasAnyPaymentProof) {
    targetStage = "hold_slot";
    reason = hasSettlementProof
      ? "Lampiran bukti pelunasan telah diunggah (menunggu konfirmasi)"
      : "Lampiran bukti DP / pembayaran telah diunggah";
  } else if (hasManualActiveInvoice || opts?.hadManualInvoice || hasFollowUpActivity || opts?.hadOfferUpdate) {
    targetStage = "follow_up";
    reason =
      hasManualActiveInvoice || opts?.hadManualInvoice
        ? "Invoice penawaran telah diterbitkan"
        : "Catatan follow-up / penawaran telah diperbarui";
  }

  const prevRank = STAGE_ORDER_MAP[prevStage] || 1;
  const targetRank = STAGE_ORDER_MAP[targetStage] || 1;
  if (targetRank <= prevRank) {
    return { changed: false, from: prevStage, to: prevStage, reason: "" };
  }

  // Ensure calendar anti-overlap integrity before auto-promoting into a locking stage
  if (LOCKING_STAGES.has(targetStage) && !LOCKING_STAGES.has(prevStage)) {
    const validSchedule =
      isValidIsoDate(booking.event_date) && parseTimeToMinutes(booking.start_time) !== null;
    const endTime = resolveEndTime(booking.start_time, booking.end_time, booking.duration_label);
    const conflict = validSchedule
      ? findSlotConflict(db, {
          outlet_id: booking.outlet_id,
          room_id: booking.room_id,
          event_date: booking.event_date,
          start_time: booking.start_time,
          end_time: endTime,
          exclude_booking_id: booking.id,
        })
      : null;
    if (!validSchedule || conflict) {
      const blockedReason = !validSchedule
        ? "Tahap belum bisa naik otomatis karena tanggal/jam acara belum lengkap."
        : `Tahap belum bisa mengunci slot otomatis karena jadwal bentrok dengan ${conflict.full_name} (${conflict.booking_code}).`;
      return {
        changed: false,
        from: prevStage,
        to: prevStage,
        reason: "",
        blocked_reason: blockedReason,
      };
    }
  }

  booking.stage = targetStage;
  booking.updated_at = nowIso;
  if (!opts?.silent) {
    const stageMeta = BOOKING_STAGES.find((s) => s.key === targetStage);
    if (!Array.isArray(booking.activities)) booking.activities = [];
    booking.activities.unshift({
      id: `act_${Date.now()}_autostg_${crypto.randomBytes(2).toString("hex")}`,
      type: "auto_stage",
      text: `Tahap otomatis diperbarui ke "${stageMeta?.label || targetStage}" (${reason}).`,
      actor_id: opts?.actor?.user_id || "",
      actor_name: opts?.actor?.name || "Sistem Otomatis",
      created_at: nowIso,
    });
  }

  return { changed: true, from: prevStage, to: targetStage, reason };
}

interface BookingLookupContext {
  userById: Map<string, any>;
  outletById: Map<string, any>;
  roomsByOutletId: Map<string, Map<string, any>>;
}

let bookingCacheEpoch = 0;
export function bumpBookingOverviewCache() {
  bookingCacheEpoch += 1;
}
const bookingOverviewMemo = new WeakMap<object, { sig: string; payload: any }>();

function buildBookingLookupContext(db: Record<string, any>): BookingLookupContext {
  const userById = new Map<string, any>();
  for (const u of Array.isArray(db.users) ? db.users : []) {
    if (u?.user_id) userById.set(String(u.user_id).trim(), u);
  }
  const outletById = new Map<string, any>();
  const roomsByOutletId = new Map<string, Map<string, any>>();
  for (const o of Array.isArray(db.booking_outlets) ? db.booking_outlets : []) {
    if (!o?.id) continue;
    const oid = String(o.id);
    outletById.set(oid, o);
    const rMap = new Map<string, any>();
    for (const r of Array.isArray(o.rooms) ? o.rooms : []) {
      if (r?.id) rMap.set(String(r.id), r);
    }
    roomsByOutletId.set(oid, rMap);
  }
  return { userById, outletById, roomsByOutletId };
}

function hydrateBookingUserSnapshots(
  db: Record<string, any>,
  booking: any,
  ctx?: BookingLookupContext
) {
  const lookupUser = (rawUid: unknown) => {
    const uid = String(rawUid || "").trim();
    if (!uid) return null;
    if (ctx) {
      if (ctx.userById.has(uid)) return ctx.userById.get(uid);
      const resolved = resolveUserFromDb(db, uid);
      ctx.userById.set(uid, resolved);
      return resolved;
    }
    return resolveUserFromDb(db, uid);
  };
  const refUser = booking.referred_by_id ? lookupUser(booking.referred_by_id) : null;
  const picUser = booking.pic_user_id ? lookupUser(booking.pic_user_id) : null;
  const outlet = ctx
    ? ctx.outletById.get(String(booking.outlet_id || ""))
    : (db.booking_outlets || []).find((o: any) => o && o.id === booking.outlet_id);
  const room = ctx
    ? ctx.roomsByOutletId.get(String(booking.outlet_id || ""))?.get(String(booking.room_id || ""))
    : (outlet?.rooms || []).find((r: any) => r && r.id === booking.room_id);
  return {
    ...booking,
    attachments: normalizeBookingAttachments(booking.attachments, booking),
    referred_by_name: refUser?.name || booking.referred_by_name || "",
    referred_by_avatar: refUser?.avatar || "",
    pic_user_name: picUser?.name || booking.pic_user_name || "",
    pic_user_avatar: picUser?.avatar || "",
    outlet_name: outlet?.name || booking.outlet_name || "",
    outlet_slug: outlet?.slug || "",
    room_name: room?.name || booking.room_name || "",
    room_color: room?.color || "#6366F1",
  };
}

const publicUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = new Set([
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "application/pdf",
    ]);
    if (allowed.has(String(file.mimetype || "").toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error("Format file harus JPG, PNG, WEBP, atau PDF (maks. 10 MB)."));
    }
  },
}).single("file");

export function registerBookingHubRoutes(app: Express, deps: BookingHubDeps) {
  const {
    db,
    getReqUser,
    sanitizeUser,
    saveDbToFile,
    broadcast,
    createNotification,
    getActiveRoomSlug,
    resolvePublicBookingRoom,
    savePublicUploadedFile,
  } = deps;

  const publicSubmitLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { detail: "Terlalu banyak pengiriman form. Coba beberapa menit lagi." },
  });

  const publicUploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { detail: "Terlalu banyak unggahan bukti pembayaran. Coba beberapa menit lagi." },
  });

  // -------------------------------------------------------------------------
  // PUBLIC CLIENT BOOKING FORM ENDPOINTS (No Auth Required)
  // -------------------------------------------------------------------------

  const handleGetPublicBooking = (req: Request, res: Response) => {
    const slug = cleanStr(req.params.slug || "default", 160).toLowerCase();
    const roomHint = cleanStr(req.query.room || req.query.w || "", 80).toLowerCase();
    const resolved = resolvePublicBookingRoom(slug, roomHint);
    if (!resolved) {
      return res.status(404).json({ detail: "Form booking outlet tidak ditemukan." });
    }
    return resolved.runInRoom(() => {
      ensureBookingState(resolved.roomDb);
      const outlet = findPublicOutlet(resolved.roomDb, slug);
      if (!outlet) {
        return res.status(404).json({ detail: "Outlet tidak ditemukan." });
      }
      if (outlet.public_form_enabled === false) {
        return res.status(403).json({ detail: "Form booking publik untuk outlet ini sedang dinonaktifkan sementara." });
      }
      const picUser = outlet.default_pic_id ? resolveUserFromDb(resolved.roomDb, outlet.default_pic_id) : null;
      return res.json({
        room_slug: resolved.roomSlug,
        outlet: {
          id: outlet.id,
          slug: outlet.slug,
          name: outlet.name,
          tagline: outlet.tagline,
          intro_copy: outlet.intro_copy,
          drink_price_note: outlet.drink_price_note,
          menu_url: outlet.menu_url,
          tixfly_url: outlet.tixfly_url,
          cover_image: outlet.cover_image,
          logo_url: outlet.logo_url,
          accent_color: outlet.accent_color || "#B45309",
          address: outlet.address || "",
          phone: outlet.phone || "",
          whatsapp_pic: outlet.whatsapp_pic || outlet.phone || "",
          pic_name: picUser?.name || outlet.invoice_defaults?.signer_name || "Event Coordinator",
          operating_hours: outlet.operating_hours || { open: "08:00", close: "23:00" },
          bank_info: outlet.bank_info || {},
          terms: Array.isArray(outlet.terms) ? outlet.terms : [],
          rooms: (Array.isArray(outlet.rooms) ? outlet.rooms : [])
            .filter((r: any) => r && r.active !== false)
            .map((r: any) => ({
              id: r.id,
              name: r.name,
              capacity_label: r.capacity_label,
              max_pax: r.max_pax,
              description: r.description,
              image_url: r.image_url,
              color: r.color || "#B45309",
              min_spend: r.min_spend || 0,
              dp_default: r.dp_default || 0,
            })),
        },
      });
    });
  };
  app.get("/api/public/booking", handleGetPublicBooking);
  app.get("/api/public/booking/:slug", handleGetPublicBooking);

  // Public availability endpoint: returns ONLY locked time slots per room (zero client PII!)
  app.get("/api/public/booking/:slug/availability", (req: Request, res: Response) => {
    const slug = cleanStr(req.params.slug, 100).toLowerCase();
    const date = cleanStr(req.query.date, 20);
    const roomHint = cleanStr(req.query.room || req.query.w || "", 80).toLowerCase();
    if (!isValidIsoDate(date)) {
      return res.status(400).json({ detail: "Format tanggal tidak valid (YYYY-MM-DD)." });
    }
    const resolved = resolvePublicBookingRoom(slug, roomHint);
    if (!resolved) {
      return res.status(404).json({ detail: "Outlet tidak ditemukan." });
    }
    return resolved.runInRoom(() => {
      ensureBookingState(resolved.roomDb);
      const outlet = findPublicOutlet(resolved.roomDb, slug);
      if (!outlet) {
        return res.status(404).json({ detail: "Outlet tidak ditemukan." });
      }
      const busySlots = (resolved.roomDb.bookings || [])
        .filter(
          (b: any) =>
            b &&
            !b.deleted &&
            String(b.outlet_id) === String(outlet.id) &&
            String(b.event_date) === date &&
            LOCKING_STAGES.has(String(b.stage || ""))
        )
        .map((b: any) => ({
          room_id: b.room_id,
          start_time: b.start_time,
          end_time: resolveEndTime(b.start_time, b.end_time, b.duration_label),
          status: b.stage === "hold_slot" ? "hold" : "booked",
        }))
        .sort((a: any, b: any) => String(a.start_time).localeCompare(String(b.start_time)));

      return res.json({ date, outlet_id: outlet.id, busy_slots: busySlots });
    });
  });

  app.post("/api/public/booking/:slug/upload", publicUploadLimiter, (req: Request, res: Response) => {
    publicUploadMiddleware(req as any, res as any, async (err: any) => {
      if (err) {
        return res.status(400).json({ detail: err.message || "Gagal mengunggah file." });
      }
      const file = (req as any).file;
      if (!file) {
        return res.status(400).json({ detail: "File tidak ditemukan." });
      }
      const slug = cleanStr(req.params.slug, 100).toLowerCase();
      const roomHint = cleanStr(req.query.room || req.query.w || "", 80).toLowerCase();
      const resolved = resolvePublicBookingRoom(slug, roomHint);
      if (!resolved) {
        return res.status(404).json({ detail: "Outlet tidak ditemukan." });
      }
      try {
        const saved = await resolved.runInRoom(() =>
          savePublicUploadedFile(resolved.roomDb, {
            originalname: file.originalname || "receipt.jpg",
            mimetype: file.mimetype || "application/octet-stream",
            size: file.size || file.buffer?.length || 0,
            buffer: file.buffer,
          })
        );
        return res.json(saved);
      } catch (e: any) {
        return res.status(500).json({ detail: e?.message || "Gagal menyimpan bukti transfer." });
      }
    });
  });

  app.post("/api/public/booking/:slug/submit", publicSubmitLimiter, (req: Request, res: Response) => {
    const slug = cleanStr(req.params.slug, 100).toLowerCase();
    const roomHint = cleanStr(req.query.room || req.query.w || req.body?.room_slug || "", 80).toLowerCase();
    const resolved = resolvePublicBookingRoom(slug, roomHint);
    if (!resolved) {
      return res.status(404).json({ detail: "Outlet tidak ditemukan." });
    }
    return resolved.runInRoom(() => {
      const roomDb = resolved.roomDb;
      ensureBookingState(roomDb);
      const outlet = findPublicOutlet(roomDb, slug);
      if (!outlet || outlet.public_form_enabled === false) {
        return res.status(403).json({ detail: "Form booking untuk outlet ini sedang tidak menerima pengajuan." });
      }

      const body = req.body || {};
      const full_name = cleanStr(body.full_name, 140);
      const phone = cleanStr(body.phone, 40);
      const email = cleanStr(body.email, 120);
      const booking_type = cleanStr(body.booking_type || "Individual", 60);
      const organization_name = cleanStr(body.organization_name, 140);
      const client_address = cleanStr(body.client_address, 240);
      const hear_about = cleanStr(body.hear_about, 80);
      const event_description = cleanStr(body.event_description, 1500);
      const expected_pax = cleanStr(body.expected_pax, 60);
      const room_id = cleanStr(body.room_id, 80);
      const event_access = cleanStr(body.event_access || "Not decided yet", 60);
      const event_date = cleanStr(body.event_date, 20);
      const start_time = cleanStr(body.start_time, 10);
      const duration_label = cleanStr(body.duration_label || "1–2 hours", 60);
      const facilities = Array.isArray(body.facilities)
        ? body.facilities.map((f: any) => cleanStr(f, 80)).filter(Boolean).slice(0, 12)
        : [];
      const use_tixfly = cleanStr(body.use_tixfly || "No, I'll manage registration myself", 80);
      const confirmations_accepted = Boolean(body.confirmations_accepted);
      const dp_receipt_url = cleanSafeUrl(body.dp_receipt_url);
      const dp_receipt_name = cleanStr(body.dp_receipt_name, 180);

      if (!full_name) return res.status(400).json({ detail: "Nama lengkap wajib diisi." });
      if (!phone) return res.status(400).json({ detail: "Nomor WhatsApp / telepon wajib diisi." });
      if (!event_description) return res.status(400).json({ detail: "Deskripsi singkat acara wajib diisi." });
      if (!isValidIsoDate(event_date)) return res.status(400).json({ detail: "Tanggal acara wajib dipilih." });
      if (parseTimeToMinutes(start_time) === null) return res.status(400).json({ detail: "Jam mulai wajib diisi." });
      if (!confirmations_accepted) {
        return res.status(400).json({ detail: "Harap menyetujui seluruh syarat konfirmasi booking." });
      }

      const activeRooms = (outlet.rooms || []).filter((r: any) => r && r.active !== false);
      const selectedRoom = activeRooms.find((r: any) => r.id === room_id) || activeRooms[0];
      if (!selectedRoom) {
        return res.status(400).json({ detail: "Ruangan yang dipilih tidak tersedia." });
      }

      const end_time = resolveEndTime(start_time, body.end_time, duration_label);
      const conflict = findSlotConflict(roomDb, {
        outlet_id: outlet.id,
        room_id: selectedRoom.id,
        event_date,
        start_time,
        end_time,
      });
      if (conflict) {
        const conflictEnd = resolveEndTime(conflict.start_time, conflict.end_time, conflict.duration_label);
        return res.status(409).json({
          detail: `${selectedRoom.name} sudah terisi pada tanggal ${event_date} pukul ${conflict.start_time}–${conflictEnd}. Silakan pilih jam atau ruangan lain.`,
          conflict: {
            room_id: selectedRoom.id,
            room_name: selectedRoom.name,
            start_time: conflict.start_time,
            end_time: conflictEnd,
            status: conflict.stage === "hold_slot" ? "hold" : "booked",
          },
        });
      }

      const nowIso = new Date().toISOString();
      const bookingCode = generateBookingCode(roomDb, outlet);
      const defaultPic = outlet.default_pic_id ? resolveUserFromDb(roomDb, outlet.default_pic_id) : null;
      const attachments = normalizeBookingAttachments(body.attachments, {
        id: "new",
        full_name,
        dp_receipt_url,
        dp_receipt_name: dp_receipt_name || "Bukti Transfer / Invoice",
        created_at: nowIso,
      });

      const newBooking: any = {
        id: `bkg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        booking_code: bookingCode,
        outlet_id: outlet.id,
        outlet_name: outlet.name,
        room_id: selectedRoom.id,
        room_name: selectedRoom.name,
        full_name,
        phone,
        email,
        booking_type,
        organization_name,
        client_address,
        hear_about,
        event_description,
        expected_pax,
        event_access,
        event_date,
        start_time,
        end_time,
        duration_label,
        facilities,
        use_tixfly,
        confirmations_accepted: true,
        stage: "lead_in",
        source: "public_form",
        referred_by_id: "",
        referred_by_name: "Form Publik Client",
        pic_user_id: defaultPic?.user_id || "",
        pic_user_name: defaultPic?.name || "",
        hold_expires_at: "",
        total_amount: Number(selectedRoom.base_price || selectedRoom.min_spend || 0),
        dp_amount: Number(selectedRoom.dp_default || 0),
        dp_verified: false,
        dp_paid_at: "",
        dp_receipt_url: dp_receipt_url || attachments[0]?.url || "",
        dp_receipt_name: dp_receipt_name || attachments[0]?.name || "",
        settlement_amount: 0,
        settlement_verified: false,
        settlement_paid_at: "",
        settlement_receipt_url: "",
        settlement_receipt_name: "",
        attachments,
        notes: "",
        activities: [] as any[],
        created_at: nowIso,
        updated_at: nowIso,
      };

      const autoInvoice = buildAutoInvoiceForBooking(roomDb, newBooking, outlet, null);
      if (attachments.length > 0) {
        newBooking.stage = "hold_slot";
      }
      newBooking.activities.push({
        id: `act_${Date.now()}`,
        type: "submitted",
        text: `Client mengajukan booking via Form Publik (${selectedRoom.name}, ${event_date} ${start_time}–${end_time})${attachments.length > 0 ? " + lampiran bukti pembayaran (tahap otomatis ke Hold Slot)" : ""} · Invoice ${autoInvoice.invoice_number} otomatis disiapkan.`,
        actor_id: "",
        actor_name: full_name,
        created_at: nowIso,
      });

      roomDb.bookings.unshift(newBooking);
      roomDb.booking_invoices.unshift(autoInvoice);
      bumpBookingOverviewCache();
      saveDbToFile(true);

      // Notify outlet default PIC (or active admins if no PIC configured)
      const recipients = new Set<string>();
      if (defaultPic?.user_id) {
        recipients.add(String(defaultPic.user_id));
      } else {
        for (const u of roomDb.users || []) {
          if (u && u.user_id && !u.is_bot && u.status === "active" && ["super_admin", "admin"].includes(u.role)) {
            recipients.add(String(u.user_id));
          }
        }
      }
      for (const uid of recipients) {
        try {
          createNotification({
            user_id: uid,
            type: "booking_new",
            title: `Booking Baru · ${outlet.name}`,
            body: `${full_name} mengajukan ${selectedRoom.name} (${event_date} ${start_time}–${end_time}). Invoice ${autoInvoice.invoice_number} siap export PDF.`,
            link: resolveBookingPipelineLink(roomDb, outlet.id, newBooking.id),
          });
        } catch {}
      }
      try {
        const hydratedNewBooking = hydrateBookingUserSnapshots(roomDb, newBooking);
        broadcast({
          type: "booking_updated",
          action: "created",
          is_public_booking: true,
          booking_id: newBooking.id,
          invoice_id: autoInvoice.id,
          outlet_id: outlet.id,
          outlet_name: outlet.name,
          room_name: selectedRoom.name,
          client_name: full_name,
          booking: hydratedNewBooking,
          invoice: autoInvoice,
        });
      } catch {}

      return res.status(201).json({
        booking_code: bookingCode,
        booking: {
          id: newBooking.id,
          booking_code: bookingCode,
          full_name,
          phone,
          email,
          organization_name,
          client_address,
          outlet_name: outlet.name,
          room_name: selectedRoom.name,
          event_date,
          start_time,
          end_time,
          duration_label,
          total_amount: newBooking.total_amount,
          dp_amount: newBooking.dp_amount,
          dp_receipt_uploaded: attachments.length > 0,
          attachments_count: attachments.length,
        },
        invoice_number: autoInvoice.invoice_number,
        bank_info: outlet.bank_info || {},
        whatsapp_pic: outlet.whatsapp_pic || outlet.phone || "",
        pic_name: defaultPic?.name || outlet.invoice_defaults?.signer_name || "Tim Booking",
      });
    });
  });

  // -------------------------------------------------------------------------
  // INTERNAL AUTHENTICATED BOOKING HUB ENDPOINTS
  // -------------------------------------------------------------------------

  app.get("/api/bookings/overview", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });

    let mutatedState = ensureBookingState(db);
    const todayJakarta = getTodayJakartaIso();
    for (const b of Array.isArray(db.bookings) ? db.bookings : []) {
      if (!b || b.deleted || b.stage !== "paid") continue;
      if (isValidIsoDate(b.event_date) && String(b.event_date) < todayJakarta) {
        const resAuto = reconcileBookingAutoStage(db, b, { silent: false });
        if (resAuto.changed) mutatedState = true;
      }
    }
    if (mutatedState) {
      bumpBookingOverviewCache();
      saveDbToFile();
    }

    const rawOutlets = Array.isArray(db.booking_outlets) ? db.booking_outlets : [];
    const rawBookings = Array.isArray(db.bookings) ? db.bookings : [];
    const rawInvoices = Array.isArray(db.booking_invoices) ? db.booking_invoices : [];
    const rawUsers = Array.isArray(db.users) ? db.users : [];
    const todayStr = new Date().toISOString().slice(0, 10);
    const roomSlug = getActiveRoomSlug();
    const sig = `${roomSlug}:${Number(db.revision || 0)}:${bookingCacheEpoch}:${rawOutlets.length}:${rawBookings.length}:${rawInvoices.length}:${rawUsers.length}:${todayStr}`;
    const cached = bookingOverviewMemo.get(db);
    if (cached && cached.sig === sig) {
      return res.json(cached.payload);
    }

    const ctx = buildBookingLookupContext(db);
    const outlets = rawOutlets.filter((o: any) => o && !o.deleted);
    const bookings = rawBookings
      .filter((b: any) => b && !b.deleted)
      .map((b: any) => hydrateBookingUserSnapshots(db, b, ctx))
      .sort((a: any, b: any) => String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || "")));

    const invoices = rawInvoices
      .filter((inv: any) => inv && !inv.deleted)
      .sort((a: any, b: any) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    const team_members = rawUsers
      .filter((u: any) => u && u.user_id && !u.is_bot && u.role !== "assistant" && u.status !== "deleted")
      .map((u: any) => sanitizeUser(u));

    let total_leads = 0;
    let active_holds = 0;
    let confirmed_count = 0;
    let upcoming_events = 0;
    let total_dp_collected = 0;
    let total_revenue = 0;
    for (const b of bookings) {
      const st = b.stage;
      if (st === "lead_in" || st === "follow_up") total_leads += 1;
      else if (st === "hold_slot") active_holds += 1;
      if (st === "dp_verified" || st === "paid" || st === "completed") {
        confirmed_count += 1;
        total_revenue += Number(b.total_amount) || 0;
      }
      if (st !== "cancelled") {
        if (b.event_date >= todayStr && LOCKING_STAGES.has(st)) upcoming_events += 1;
        if (b.dp_verified) total_dp_collected += Number(b.dp_amount) || 0;
      }
    }
    const stats = {
      total_leads,
      active_holds,
      confirmed_count,
      upcoming_events,
      total_dp_collected,
      total_revenue,
    };

    const payload = {
      room_slug: roomSlug,
      stages: BOOKING_STAGES,
      outlets,
      bookings,
      invoices,
      team_members,
      stats,
    };
    bookingOverviewMemo.set(db, { sig, payload });
    return res.json(payload);
  });

  app.get("/api/bookings/availability", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const outlet_id = cleanStr(req.query.outlet_id, 80);
    const event_date = cleanStr(req.query.event_date || req.query.date, 20);
    const room_id = cleanStr(req.query.room_id, 80);
    const exclude_booking_id = cleanStr(req.query.exclude_booking_id, 80);

    if (!outlet_id || !isValidIsoDate(event_date)) {
      return res.status(400).json({ detail: "outlet_id dan event_date wajib diisi." });
    }

    const slots = (db.bookings || [])
      .filter((b: any) => {
        if (!b || b.deleted) return false;
        if (exclude_booking_id && String(b.id) === exclude_booking_id) return false;
        if (String(b.outlet_id) !== outlet_id) return false;
        if (room_id && String(b.room_id) !== room_id) return false;
        if (String(b.event_date) !== event_date) return false;
        return LOCKING_STAGES.has(String(b.stage || ""));
      })
      .map((b: any) => ({
        booking_id: b.id,
        booking_code: b.booking_code,
        full_name: b.full_name,
        room_id: b.room_id,
        start_time: b.start_time,
        end_time: resolveEndTime(b.start_time, b.end_time, b.duration_label),
        stage: b.stage,
      }));

    return res.json({ outlet_id, event_date, slots });
  });

  // Outlets CRUD
  app.post("/api/bookings/outlets", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const body = req.body || {};
    const name = cleanStr(body.name, 100);
    if (!name) return res.status(400).json({ detail: "Nama outlet wajib diisi." });

    const newOutlet = createBookingOutlet(db, {
      ...body,
      name,
      created_by_id: reqUser.user_id,
      created_by_name: reqUser.name || "",
    });
    bumpBookingOverviewCache();
    saveDbToFile(true);
    broadcast({ type: "booking_updated", action: "outlet_created", outlet_id: newOutlet.id, outlet: newOutlet });
    return res.status(201).json({ outlet: newOutlet });
  });

  app.patch("/api/bookings/outlets/:id", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const id = cleanStr(req.params.id, 80);
    const outlet = (db.booking_outlets || []).find((o: any) => o && !o.deleted && o.id === id);
    if (!outlet) return res.status(404).json({ detail: "Outlet tidak ditemukan." });

    const body = req.body || {};
    if (body.name !== undefined) outlet.name = cleanStr(body.name, 100) || outlet.name;
    if (body.slug !== undefined) {
      const nextSlug = slugifyOutlet(body.slug);
      const conflictSlug = (db.booking_outlets || []).some(
        (o: any) => o && !o.deleted && o.id !== id && String(o.slug || "").toLowerCase() === nextSlug
      );
      if (conflictSlug) return res.status(409).json({ detail: "Slug URL publik sudah digunakan outlet lain." });
      outlet.slug = nextSlug;
    }
    if (body.public_path !== undefined) {
      outlet.public_path = cleanPublicPath(body.public_path, `formbooking/${outlet.slug}`);
    }
    if (body.public_domain !== undefined) {
      outlet.public_domain = cleanPublicDomain(body.public_domain);
    }
    if (body.tagline !== undefined) outlet.tagline = cleanStr(body.tagline, 180);
    if (body.intro_copy !== undefined) outlet.intro_copy = cleanStr(body.intro_copy, 1500);
    if (body.drink_price_note !== undefined) outlet.drink_price_note = cleanStr(body.drink_price_note, 120);
    if (body.menu_url !== undefined) outlet.menu_url = cleanSafeUrl(body.menu_url);
    if (body.tixfly_url !== undefined) outlet.tixfly_url = cleanSafeUrl(body.tixfly_url);
    if (body.cover_image !== undefined) outlet.cover_image = cleanSafeUrl(body.cover_image);
    if (body.logo_url !== undefined) outlet.logo_url = cleanSafeUrl(body.logo_url);
    if (body.accent_color !== undefined) outlet.accent_color = cleanHexColor(body.accent_color, outlet.accent_color || "#B45309");
    if (body.address !== undefined) outlet.address = cleanStr(body.address, 300);
    if (body.phone !== undefined) outlet.phone = cleanStr(body.phone, 40);
    if (body.whatsapp_pic !== undefined) outlet.whatsapp_pic = cleanStr(body.whatsapp_pic, 40);
    if (body.default_pic_id !== undefined) outlet.default_pic_id = cleanStr(body.default_pic_id, 80);
    if (body.public_form_enabled !== undefined) outlet.public_form_enabled = Boolean(body.public_form_enabled);
    if (body.operating_hours && typeof body.operating_hours === "object") {
      outlet.operating_hours = {
        open: cleanStr(body.operating_hours.open || "08:00", 10),
        close: cleanStr(body.operating_hours.close || "23:00", 10),
      };
    }
    if (body.bank_info && typeof body.bank_info === "object") {
      outlet.bank_info = {
        bank_name: cleanStr(body.bank_info.bank_name, 60),
        account_number: cleanStr(body.bank_info.account_number, 60),
        account_holder: cleanStr(body.bank_info.account_holder, 140),
        qris_note: cleanStr(body.bank_info.qris_note, 300),
      };
    }
    if (Array.isArray(body.terms)) {
      outlet.terms = body.terms.map((t: any) => cleanStr(t, 400)).filter(Boolean).slice(0, 8);
    }
    if (body.invoice_defaults && typeof body.invoice_defaults === "object") {
      outlet.invoice_defaults = {
        ...(outlet.invoice_defaults || {}),
        company_name: cleanStr(body.invoice_defaults.company_name ?? outlet.name, 140),
        company_subtitle: cleanStr(body.invoice_defaults.company_subtitle ?? "", 180),
        address: cleanStr(body.invoice_defaults.address ?? outlet.address, 300),
        phone: cleanStr(body.invoice_defaults.phone ?? outlet.phone, 40),
        email: cleanStr(body.invoice_defaults.email ?? "", 120),
        website: cleanStr(body.invoice_defaults.website ?? "aslispace.id", 120),
        accent_color: cleanHexColor(body.invoice_defaults.accent_color, outlet.accent_color || "#DC2626"),
        tax_percent: Math.max(0, Math.min(50, Number(body.invoice_defaults.tax_percent ?? 0) || 0)),
        service_percent: Math.max(0, Math.min(50, Number(body.invoice_defaults.service_percent ?? 0) || 0)),
        payment_notes: cleanStr(body.invoice_defaults.payment_notes ?? "", 800),
        terms: cleanStr(body.invoice_defaults.terms ?? "", 1200),
        thank_you_note: cleanStr(body.invoice_defaults.thank_you_note ?? "Thanks for your Business!", 180),
        signer_name: cleanStr(body.invoice_defaults.signer_name ?? "", 120),
        signer_role: cleanStr(body.invoice_defaults.signer_role ?? "", 120),
      };
    }
    if (Array.isArray(body.rooms)) {
      outlet.rooms = body.rooms
        .filter((r: any) => r && cleanStr(r.name, 100))
        .map((r: any, idx: number) => ({
          id: cleanStr(r.id || `room_${Date.now()}_${idx}`, 80),
          name: cleanStr(r.name, 100),
          capacity_label: cleanStr(r.capacity_label || `up to ${Number(r.max_pax) || 30} people`, 60),
          max_pax: Math.max(1, Number(r.max_pax) || 30),
          description: cleanStr(r.description, 400),
          image_url: cleanSafeUrl(r.image_url),
          color: cleanHexColor(r.color, "#0EA5E9"),
          base_price: Math.max(0, Number(r.base_price) || 0),
          min_spend: Math.max(0, Number(r.min_spend) || 0),
          dp_default: Math.max(0, Number(r.dp_default) || 0),
          active: r.active !== false,
        }));
    }

    outlet.updated_at = new Date().toISOString();
    bumpBookingOverviewCache();
    saveDbToFile(true);
    broadcast({ type: "booking_updated", outlet_id: outlet.id });
    return res.json({ outlet });
  });

  // Bookings CRUD
  app.post("/api/bookings", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const body = req.body || {};
    const outlet =
      (db.booking_outlets || []).find((o: any) => o && !o.deleted && o.id === body.outlet_id) ||
      (db.booking_outlets || []).find((o: any) => o && !o.deleted);
    if (!outlet) return res.status(404).json({ detail: "Outlet tidak ditemukan." });

    const full_name = cleanStr(body.full_name, 140);
    const phone = cleanStr(body.phone, 40);
    if (!full_name) return res.status(400).json({ detail: "Nama client / pemesan wajib diisi." });

    const room =
      (outlet.rooms || []).find((r: any) => r && r.id === body.room_id) ||
      (outlet.rooms || [])[0];
    if (!room) return res.status(400).json({ detail: "Outlet belum memiliki ruangan." });

    const event_date = cleanStr(body.event_date, 20);
    const start_time = cleanStr(body.start_time || "10:00", 10);
    const duration_label = cleanStr(body.duration_label || "1–2 hours", 60);
    const end_time = resolveEndTime(start_time, body.end_time, duration_label);
    const stage = VALID_STAGE_SET.has(String(body.stage || "")) ? String(body.stage) : "lead_in";

    if (LOCKING_STAGES.has(stage)) {
      if (!isValidIsoDate(event_date) || parseTimeToMinutes(start_time) === null) {
        return res.status(400).json({ detail: "Tanggal dan jam acara wajib diisi untuk mengunci slot ruangan." });
      }
      const conflict = findSlotConflict(db, {
        outlet_id: outlet.id,
        room_id: room.id,
        event_date,
        start_time,
        end_time,
      });
      if (conflict) {
        const cEnd = resolveEndTime(conflict.start_time, conflict.end_time, conflict.duration_label);
        return res.status(409).json({
          detail: `Jadwal bentrok! ${room.name} pada ${event_date} pukul ${conflict.start_time}–${cEnd} sudah dipakai oleh ${conflict.full_name} (${conflict.booking_code}).`,
        });
      }
    }

    const nowIso = new Date().toISOString();
    const referredById = cleanStr(body.referred_by_id || reqUser.user_id, 80);
    const referredByUser = resolveUserFromDb(db, referredById);
    const picUserId = cleanStr(body.pic_user_id || outlet.default_pic_id || reqUser.user_id, 80);
    const picUser = resolveUserFromDb(db, picUserId);

    const dp_receipt_url = cleanSafeUrl(body.dp_receipt_url);
    const dp_receipt_name = cleanStr(body.dp_receipt_name, 180);
    const settlement_receipt_url = cleanSafeUrl(body.settlement_receipt_url);
    const settlement_receipt_name = cleanStr(body.settlement_receipt_name, 180);

    const attachments = normalizeBookingAttachments(body.attachments, {
      id: "new",
      full_name,
      dp_receipt_url,
      dp_receipt_name: dp_receipt_name || "Bukti Pembayaran DP",
      settlement_receipt_url,
      settlement_receipt_name: settlement_receipt_name || "Bukti Pelunasan",
      created_at: nowIso,
    });

    const newBooking: any = {
      id: `bkg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      booking_code: generateBookingCode(db, outlet),
      outlet_id: outlet.id,
      outlet_name: outlet.name,
      room_id: room.id,
      room_name: room.name,
      full_name,
      phone,
      email: cleanStr(body.email, 120),
      booking_type: cleanStr(body.booking_type || "Individual", 60),
      organization_name: cleanStr(body.organization_name, 140),
      client_address: cleanStr(body.client_address, 240),
      hear_about: cleanStr(body.hear_about || "Internal Referral", 80),
      event_description: cleanStr(body.event_description, 1500),
      expected_pax: cleanStr(body.expected_pax || "10–20 people", 60),
      event_access: cleanStr(body.event_access || "Invite Only", 60),
      event_date: isValidIsoDate(event_date) ? event_date : "",
      start_time,
      end_time,
      duration_label,
      facilities: Array.isArray(body.facilities)
        ? body.facilities.map((f: any) => cleanStr(f, 80)).filter(Boolean)
        : [],
      use_tixfly: cleanStr(body.use_tixfly || "No, I'll manage registration myself", 80),
      confirmations_accepted: true,
      stage,
      source: cleanStr(body.source || "internal_referral", 40),
      referred_by_id: referredById,
      referred_by_name: referredByUser?.name || reqUser.name || "",
      pic_user_id: picUserId,
      pic_user_name: picUser?.name || "",
      hold_expires_at: cleanStr(body.hold_expires_at, 40),
      total_amount: Math.max(0, Number(body.total_amount ?? room.base_price ?? 0) || 0),
      dp_amount: Math.max(0, Number(body.dp_amount ?? room.dp_default ?? 0) || 0),
      dp_verified: stage === "dp_verified" || stage === "paid" || stage === "completed" || Boolean(body.dp_verified),
      dp_paid_at:
        stage === "dp_verified" || stage === "paid" || stage === "completed"
          ? nowIso
          : "",
      dp_receipt_url,
      dp_receipt_name,
      settlement_amount: Math.max(0, Number(body.settlement_amount ?? 0) || 0),
      settlement_verified: stage === "paid" || stage === "completed" || Boolean(body.settlement_verified),
      settlement_paid_at: stage === "paid" || stage === "completed" ? nowIso : "",
      settlement_receipt_url,
      settlement_receipt_name,
      attachments,
      notes: cleanStr(body.notes, 2000),
      activities: [] as any[],
      created_at: nowIso,
      updated_at: nowIso,
    };

    syncLegacyReceiptsFromAttachments(newBooking);

    const autoInvoice = body.skip_auto_invoice
      ? null
      : buildAutoInvoiceForBooking(db, newBooking, outlet, {
          user_id: reqUser.user_id,
          name: reqUser.name,
        });

    newBooking.activities.push({
      id: `act_${Date.now()}`,
      type: "created",
      text:
        body.source === "calendar_direct"
          ? `${reqUser.name} menjadwalkan langsung di Kalender (${room.name}, ${event_date} ${start_time}–${end_time})${autoInvoice ? ` · Invoice ${autoInvoice.invoice_number} otomatis dibuat.` : "."}`
          : `${reqUser.name} menambahkan lead booking${picUser && picUser.user_id !== reqUser.user_id ? ` dan menugaskan follow-up ke ${picUser.name}` : ""}${autoInvoice ? ` · Invoice ${autoInvoice.invoice_number} otomatis dibuat.` : "."}`,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "",
      created_at: nowIso,
    });

    db.bookings.unshift(newBooking);
    if (autoInvoice) {
      db.booking_invoices.unshift(autoInvoice);
    }
    bumpBookingOverviewCache();
    saveDbToFile(true);

    if (picUserId && picUserId !== reqUser.user_id) {
      try {
        createNotification({
          user_id: picUserId,
          type: "booking_assigned",
          title: `Lead Booking Baru dari ${reqUser.name}`,
          body: `${full_name} · ${outlet.name} (${room.name}${event_date ? ` · ${event_date} ${start_time}` : ""})`,
          link: resolveBookingPipelineLink(db, outlet.id, newBooking.id),
        });
      } catch {}
    }

    const hydratedCreated = hydrateBookingUserSnapshots(db, newBooking);
    broadcast({
      type: "booking_updated",
      action: "created",
      is_public_booking: false,
      booking_id: newBooking.id,
      invoice_id: autoInvoice?.id,
      outlet_id: outlet.id,
      booking: hydratedCreated,
      invoice: autoInvoice,
    });
    return res.status(201).json({
      booking: hydratedCreated,
      invoice: autoInvoice,
    });
  });

  app.patch("/api/bookings/:id", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const id = cleanStr(req.params.id, 80);
    const booking = (db.bookings || []).find((b: any) => b && !b.deleted && b.id === id);
    if (!booking) return res.status(404).json({ detail: "Booking tidak ditemukan." });

    const body = req.body || {};
    const nextOutletId = cleanStr(body.outlet_id ?? booking.outlet_id, 80);
    const outlet = (db.booking_outlets || []).find((o: any) => o && !o.deleted && o.id === nextOutletId);
    if (!outlet) return res.status(404).json({ detail: "Outlet tidak ditemukan." });

    const nextRoomId = cleanStr(body.room_id ?? booking.room_id, 80);
    const room = (outlet.rooms || []).find((r: any) => r && r.id === nextRoomId) || (outlet.rooms || [])[0];
    const nextDate = body.event_date !== undefined ? cleanStr(body.event_date, 20) : booking.event_date;
    const nextStart = body.start_time !== undefined ? cleanStr(body.start_time, 10) : booking.start_time;
    const nextDuration = body.duration_label !== undefined ? cleanStr(body.duration_label, 60) : booking.duration_label;
    const nextEnd =
      body.end_time !== undefined || body.start_time !== undefined || body.duration_label !== undefined
        ? resolveEndTime(nextStart, body.end_time ?? (body.start_time !== undefined ? "" : booking.end_time), nextDuration)
        : booking.end_time;
    const nextStage =
      body.stage !== undefined && VALID_STAGE_SET.has(String(body.stage))
        ? String(body.stage)
        : booking.stage;

    if (LOCKING_STAGES.has(nextStage)) {
      if (!isValidIsoDate(nextDate) || parseTimeToMinutes(nextStart) === null) {
        return res.status(400).json({ detail: "Lengkapi tanggal dan jam acara sebelum mengunci ruangan." });
      }
      const conflict = findSlotConflict(db, {
        outlet_id: outlet.id,
        room_id: room?.id || nextRoomId,
        event_date: nextDate,
        start_time: nextStart,
        end_time: nextEnd,
        exclude_booking_id: booking.id,
      });
      if (conflict) {
        const cEnd = resolveEndTime(conflict.start_time, conflict.end_time, conflict.duration_label);
        return res.status(409).json({
          detail: `Slot bentrok! ${room?.name || "Ruangan"} pada ${nextDate} pukul ${conflict.start_time}–${cEnd} sudah dipakai oleh ${conflict.full_name} (${conflict.booking_code}).`,
        });
      }
    }

    const nowIso = new Date().toISOString();
    const prevStage = booking.stage;
    const prevPic = booking.pic_user_id;
    const logs: any[] = [];

    if (nextStage !== prevStage) {
      const stageMeta = BOOKING_STAGES.find((s) => s.key === nextStage);
      logs.push({
        id: `act_${Date.now()}_stg`,
        type: "stage",
        text: `${reqUser.name} mengubah status ke "${stageMeta?.label || nextStage}".`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "",
        created_at: nowIso,
      });
    }

    booking.outlet_id = outlet.id;
    booking.outlet_name = outlet.name;
    booking.room_id = room?.id || nextRoomId;
    booking.room_name = room?.name || booking.room_name;
    booking.event_date = nextDate;
    booking.start_time = nextStart;
    booking.end_time = nextEnd;
    booking.duration_label = nextDuration;
    booking.stage = nextStage;

    if (body.full_name !== undefined) booking.full_name = cleanStr(body.full_name, 140) || booking.full_name;
    if (body.phone !== undefined) booking.phone = cleanStr(body.phone, 40);
    if (body.email !== undefined) booking.email = cleanStr(body.email, 120);
    if (body.booking_type !== undefined) booking.booking_type = cleanStr(body.booking_type, 60);
    if (body.organization_name !== undefined) booking.organization_name = cleanStr(body.organization_name, 140);
    if (body.client_address !== undefined) booking.client_address = cleanStr(body.client_address, 240);
    if (body.hear_about !== undefined) booking.hear_about = cleanStr(body.hear_about, 80);
    if (body.event_description !== undefined) booking.event_description = cleanStr(body.event_description, 1500);
    if (body.expected_pax !== undefined) booking.expected_pax = cleanStr(body.expected_pax, 60);
    if (body.event_access !== undefined) booking.event_access = cleanStr(body.event_access, 60);
    if (Array.isArray(body.facilities)) {
      booking.facilities = body.facilities.map((f: any) => cleanStr(f, 80)).filter(Boolean);
    }
    if (body.use_tixfly !== undefined) booking.use_tixfly = cleanStr(body.use_tixfly, 80);
    if (body.hold_expires_at !== undefined) booking.hold_expires_at = cleanStr(body.hold_expires_at, 40);
    if (body.notes !== undefined) booking.notes = cleanStr(body.notes, 2000);

    if (body.referred_by_id !== undefined) {
      booking.referred_by_id = cleanStr(body.referred_by_id, 80);
      const u = resolveUserFromDb(db, booking.referred_by_id);
      if (u?.name) booking.referred_by_name = u.name;
    }
    if (body.pic_user_id !== undefined) {
      booking.pic_user_id = cleanStr(body.pic_user_id, 80);
      const u = resolveUserFromDb(db, booking.pic_user_id);
      booking.pic_user_name = u?.name || "";
      if (booking.pic_user_id && booking.pic_user_id !== prevPic) {
        logs.push({
          id: `act_${Date.now()}_pic`,
          type: "assign",
          text: `${reqUser.name} mengalihkan PIC follow-up ke ${booking.pic_user_name || "anggota tim"}.`,
          actor_id: reqUser.user_id,
          actor_name: reqUser.name || "",
          created_at: nowIso,
        });
        if (booking.pic_user_id !== reqUser.user_id) {
          try {
            createNotification({
              user_id: booking.pic_user_id,
              type: "booking_assigned",
              title: `PIC Booking Dialihkan oleh ${reqUser.name}`,
              body: `${booking.full_name} · ${booking.outlet_name} (${booking.room_name})`,
              link: resolveBookingPipelineLink(db, booking.outlet_id, booking.id),
            });
          } catch {}
        }
      }
    }

    if (body.total_amount !== undefined) booking.total_amount = Math.max(0, Number(body.total_amount) || 0);
    if (body.dp_amount !== undefined) booking.dp_amount = Math.max(0, Number(body.dp_amount) || 0);
    if (body.dp_receipt_url !== undefined) booking.dp_receipt_url = cleanSafeUrl(body.dp_receipt_url);
    if (body.dp_receipt_name !== undefined) booking.dp_receipt_name = cleanStr(body.dp_receipt_name, 180);
    if (body.dp_verified !== undefined) {
      const nextDp = Boolean(body.dp_verified);
      if (nextDp && !booking.dp_verified) {
        booking.dp_paid_at = nowIso;
        logs.push({
          id: `act_${Date.now()}_dp`,
          type: "payment",
          text: `${reqUser.name} memverifikasi pembayaran DP (Rp ${Number(booking.dp_amount || 0).toLocaleString("id-ID")}).`,
          actor_id: reqUser.user_id,
          actor_name: reqUser.name || "",
          created_at: nowIso,
        });
      }
      booking.dp_verified = nextDp;
    }

    if (body.settlement_amount !== undefined) {
      booking.settlement_amount = Math.max(0, Number(body.settlement_amount) || 0);
    }
    if (body.settlement_receipt_url !== undefined) {
      booking.settlement_receipt_url = cleanSafeUrl(body.settlement_receipt_url);
    }
    if (body.settlement_receipt_name !== undefined) {
      booking.settlement_receipt_name = cleanStr(body.settlement_receipt_name, 180);
    }
    if (body.settlement_verified !== undefined) {
      const nextSett = Boolean(body.settlement_verified);
      if (nextSett && !booking.settlement_verified) {
        booking.settlement_paid_at = nowIso;
        logs.push({
          id: `act_${Date.now()}_sett`,
          type: "payment",
          text: `${reqUser.name} mengonfirmasi Pelunasan booking.`,
          actor_id: reqUser.user_id,
          actor_name: reqUser.name || "",
          created_at: nowIso,
        });
      }
      booking.settlement_verified = nextSett;
    }

    // Unified attachments sync
    booking.attachments = normalizeBookingAttachments(booking.attachments, booking);
    if (Array.isArray(body.attachments)) {
      booking.attachments = normalizeBookingAttachments(body.attachments);
    }
    if (body.add_attachment && typeof body.add_attachment === "object" && body.add_attachment.url) {
      const addedName = cleanStr(body.add_attachment.name || "Lampiran", 180);
      booking.attachments = normalizeBookingAttachments([
        ...(booking.attachments || []),
        { ...body.add_attachment, uploaded_by: body.add_attachment.uploaded_by || reqUser.name || "" },
      ]);
      logs.push({
        id: `act_${Date.now()}_att`,
        type: "attachment",
        text: `${reqUser.name} mengunggah lampiran "${addedName}".`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "",
        created_at: nowIso,
      });
    }
    if (body.remove_attachment_id) {
      const removeId = cleanStr(body.remove_attachment_id, 80);
      const targetAtt = (booking.attachments || []).find((a: any) => a.id === removeId);
      booking.attachments = (booking.attachments || []).filter((a: any) => a.id !== removeId);
      if (targetAtt) {
        if (booking.dp_receipt_url === targetAtt.url) {
          booking.dp_receipt_url = "";
          booking.dp_receipt_name = "";
        }
        if (booking.settlement_receipt_url === targetAtt.url) {
          booking.settlement_receipt_url = "";
          booking.settlement_receipt_name = "";
        }
        logs.push({
          id: `act_${Date.now()}_rmatt`,
          type: "attachment",
          text: `${reqUser.name} menghapus lampiran "${targetAtt.name}".`,
          actor_id: reqUser.user_id,
          actor_name: reqUser.name || "",
          created_at: nowIso,
        });
      }
    }
    syncLegacyReceiptsFromAttachments(booking);

    const explicitStageChanged =
      body.stage !== undefined && VALID_STAGE_SET.has(String(body.stage)) && String(body.stage) !== prevStage;
    if (explicitStageChanged) {
      // Sync verification flags when user manually advances to DP Verified / Paid / Completed
      if (booking.stage === "dp_verified" && body.dp_verified === undefined && !booking.dp_verified) {
        booking.dp_verified = true;
        booking.dp_paid_at = booking.dp_paid_at || nowIso;
      }
      if ((booking.stage === "paid" || booking.stage === "completed") && body.settlement_verified === undefined) {
        if (!booking.dp_verified) {
          booking.dp_verified = true;
          booking.dp_paid_at = booking.dp_paid_at || nowIso;
        }
        if (!booking.settlement_verified) {
          booking.settlement_verified = true;
          booking.settlement_paid_at = booking.settlement_paid_at || nowIso;
        }
      }
    }

    if (!Array.isArray(booking.activities)) booking.activities = [];
    if (logs.length > 0) {
      booking.activities.unshift(...logs);
    }
    booking.updated_at = nowIso;

    let auto_stage_transition: AutoStageResult | null = null;
    if (!explicitStageChanged) {
      const hadOfferUpdate = Boolean(
        (body.notes !== undefined && cleanStr(body.notes, 2000)) ||
          (body.total_amount !== undefined && Number(body.total_amount) > 0 && booking.stage === "lead_in")
      );
      const resAuto = reconcileBookingAutoStage(db, booking, {
        actor: { user_id: reqUser.user_id, name: reqUser.name },
        hadOfferUpdate,
      });
      if (resAuto.changed || resAuto.blocked_reason) {
        auto_stage_transition = resAuto;
      }
    }

    const synced_invoices = syncBookingToLinkedInvoices(db, booking);
    const hydratedBooking = hydrateBookingUserSnapshots(db, booking);

    bumpBookingOverviewCache();
    saveDbToFile(true);
    broadcast({
      type: "booking_updated",
      action: "updated",
      booking_id: booking.id,
      outlet_id: booking.outlet_id,
      booking: hydratedBooking,
      synced_invoices,
    });
    return res.json({ booking: hydratedBooking, synced_invoices, auto_stage_transition });
  });

  app.post("/api/bookings/:id/notes", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const id = cleanStr(req.params.id, 80);
    const booking = (db.bookings || []).find((b: any) => b && !b.deleted && b.id === id);
    if (!booking) return res.status(404).json({ detail: "Booking tidak ditemukan." });

    const text = cleanStr(req.body?.text, 1500);
    if (!text) return res.status(400).json({ detail: "Catatan follow-up tidak boleh kosong." });

    const nowIso = new Date().toISOString();
    if (!Array.isArray(booking.activities)) booking.activities = [];
    booking.activities.unshift({
      id: `act_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      type: "note",
      text,
      actor_id: reqUser.user_id,
      actor_name: reqUser.name || "",
      created_at: nowIso,
    });
    booking.updated_at = nowIso;

    const autoStage = reconcileBookingAutoStage(db, booking, {
      actor: { user_id: reqUser.user_id, name: reqUser.name },
      hadFollowUpNote: true,
    });
    const hydratedBooking = hydrateBookingUserSnapshots(db, booking);

    bumpBookingOverviewCache();
    saveDbToFile(true);
    broadcast({
      type: "booking_updated",
      action: "updated",
      booking_id: booking.id,
      outlet_id: booking.outlet_id,
      booking: hydratedBooking,
    });
    return res.json({
      booking: hydratedBooking,
      auto_stage_transition: autoStage.changed ? autoStage : null,
    });
  });

  app.delete("/api/bookings/:id", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const id = cleanStr(req.params.id, 80);
    const booking = (db.bookings || []).find((b: any) => b && !b.deleted && b.id === id);
    if (!booking) return res.status(404).json({ detail: "Booking tidak ditemukan." });

    booking.deleted = true;
    booking.updated_at = new Date().toISOString();
    bumpBookingOverviewCache();
    saveDbToFile(true);
    broadcast({ type: "booking_updated", booking_id: id });
    return res.json({ ok: true });
  });

  // Invoices CRUD
  app.post("/api/bookings/invoices", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const body = req.body || {};
    const booking = body.booking_id
      ? (db.bookings || []).find((b: any) => b && !b.deleted && b.id === body.booking_id)
      : null;
    const outlet =
      (db.booking_outlets || []).find((o: any) => o && !o.deleted && o.id === (body.outlet_id || booking?.outlet_id)) ||
      (db.booking_outlets || []).find((o: any) => o && !o.deleted);
    if (!outlet) return res.status(404).json({ detail: "Outlet tidak ditemukan." });

    const nowIso = new Date().toISOString();
    const calc = computeInvoiceTotals(body);
    const defaults = outlet.invoice_defaults || {};
    const brandingRaw = body.branding || {};

    const invoiceAttachments = normalizeBookingAttachments(
      Array.isArray(body.attachments) ? body.attachments : booking?.attachments,
      booking || undefined
    );

    const invoice = {
      id: `inv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      invoice_number: cleanStr(body.invoice_number, 60) || generateInvoiceNumber(db, outlet),
      booking_id: booking?.id || "",
      booking_code: booking?.booking_code || "",
      outlet_id: outlet.id,
      outlet_name: outlet.name,
      invoice_type: calc.invoice_type,
      status: ["unpaid", "dp_paid", "paid", "void"].includes(String(body.status || ""))
        ? String(body.status)
        : "unpaid",
      issue_date: isValidIsoDate(body.issue_date) ? body.issue_date : nowIso.slice(0, 10),
      due_date: isValidIsoDate(body.due_date) ? body.due_date : nowIso.slice(0, 10),
      branding: {
        logo_url: cleanSafeUrl(brandingRaw.logo_url ?? outlet.logo_url),
        company_name: cleanStr(brandingRaw.company_name ?? defaults.company_name ?? outlet.name, 140),
        company_subtitle: cleanStr(brandingRaw.company_subtitle ?? defaults.company_subtitle ?? "", 180),
        address: cleanStr(brandingRaw.address ?? defaults.address ?? outlet.address ?? "", 300),
        phone: cleanStr(brandingRaw.phone ?? defaults.phone ?? outlet.phone ?? "", 60),
        email: cleanStr(brandingRaw.email ?? defaults.email ?? "", 120),
        website: cleanStr(brandingRaw.website ?? defaults.website ?? "aslispace.id", 120),
        accent_color: cleanHexColor(brandingRaw.accent_color, defaults.accent_color || outlet.accent_color || "#DC2626"),
        bank_name: cleanStr(brandingRaw.bank_name ?? outlet.bank_info?.bank_name ?? "", 60),
        account_number: cleanStr(brandingRaw.account_number ?? outlet.bank_info?.account_number ?? "", 60),
        account_holder: cleanStr(brandingRaw.account_holder ?? outlet.bank_info?.account_holder ?? "", 140),
        qris_note: cleanStr(brandingRaw.qris_note ?? outlet.bank_info?.qris_note ?? "", 300),
      },
      bill_to: {
        name: cleanStr(body.bill_to?.name ?? booking?.full_name ?? "", 140),
        organization: cleanStr(body.bill_to?.organization ?? booking?.organization_name ?? "", 140),
        phone: cleanStr(body.bill_to?.phone ?? booking?.phone ?? "", 40),
        email: cleanStr(body.bill_to?.email ?? booking?.email ?? "", 120),
        address: cleanStr(body.bill_to?.address ?? booking?.client_address ?? "", 240),
        event_summary: cleanStr(
          body.bill_to?.event_summary ??
            (booking
              ? `${booking.room_name || ""} · ${booking.event_date || ""} (${booking.start_time || ""}–${booking.end_time || ""})`
              : ""),
          240
        ),
      },
      items: calc.items,
      subtotal: calc.subtotal,
      discount_amount: calc.discount_amount,
      service_percent: calc.service_percent,
      service_amount: calc.service_amount,
      tax_percent: calc.tax_percent,
      tax_amount: calc.tax_amount,
      grand_total: calc.grand_total,
      dp_deduction: calc.dp_deduction,
      amount_due: calc.amount_due,
      notes: cleanStr(body.notes ?? defaults.payment_notes ?? "", 1000),
      terms: cleanStr(body.terms ?? defaults.terms ?? "", 1500),
      thank_you_note: cleanStr(body.thank_you_note ?? defaults.thank_you_note ?? "Thanks for your Business!", 180),
      signer_name: cleanStr(body.signer_name ?? defaults.signer_name ?? reqUser.name ?? "", 120),
      signer_role: cleanStr(body.signer_role ?? defaults.signer_role ?? "Event Coordinator", 120),
      attachments: invoiceAttachments,
      created_by_id: reqUser.user_id,
      created_by_name: reqUser.name || "",
      created_at: nowIso,
      updated_at: nowIso,
    };

    db.booking_invoices.unshift(invoice);
    let auto_stage_transition: AutoStageResult | null = null;
    if (booking) {
      if (Array.isArray(body.attachments)) {
        booking.attachments = normalizeBookingAttachments(
          [...(booking.attachments || []), ...invoiceAttachments],
          booking
        );
        syncLegacyReceiptsFromAttachments(booking);
      }
      if (!Array.isArray(booking.activities)) booking.activities = [];
      booking.activities.unshift({
        id: `act_${Date.now()}_inv`,
        type: "invoice",
        text: `${reqUser.name} menerbitkan ${invoice.invoice_type === "dp" ? "Invoice DP" : invoice.invoice_type === "settlement" ? "Invoice Pelunasan" : "Invoice"} ${invoice.invoice_number} (Rp ${invoice.amount_due.toLocaleString("id-ID")}).`,
        actor_id: reqUser.user_id,
        actor_name: reqUser.name || "",
        created_at: nowIso,
      });
      booking.updated_at = nowIso;
      const autoStage = reconcileBookingAutoStage(db, booking, {
        actor: { user_id: reqUser.user_id, name: reqUser.name },
        hadManualInvoice: true,
      });
      if (autoStage.changed || autoStage.blocked_reason) {
        auto_stage_transition = autoStage;
      }
    }

    const hydratedBooking = booking ? hydrateBookingUserSnapshots(db, booking) : null;
    bumpBookingOverviewCache();
    saveDbToFile(true);
    broadcast({
      type: "booking_updated",
      action: "invoice_created",
      invoice_id: invoice.id,
      booking_id: booking?.id,
      invoice,
      booking: hydratedBooking,
    });
    return res.status(201).json({
      invoice,
      booking: hydratedBooking,
      auto_stage_transition,
    });
  });

  app.patch("/api/bookings/invoices/:id", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const id = cleanStr(req.params.id, 80);
    const invoice = (db.booking_invoices || []).find((inv: any) => inv && !inv.deleted && inv.id === id);
    if (!invoice) return res.status(404).json({ detail: "Invoice tidak ditemukan." });

    const body = req.body || {};
    const mergedForCalc = {
      items: body.items !== undefined ? body.items : invoice.items,
      discount_amount: body.discount_amount !== undefined ? body.discount_amount : invoice.discount_amount,
      service_percent: body.service_percent !== undefined ? body.service_percent : invoice.service_percent,
      tax_percent: body.tax_percent !== undefined ? body.tax_percent : invoice.tax_percent,
      dp_deduction: body.dp_deduction !== undefined ? body.dp_deduction : invoice.dp_deduction,
      invoice_type: body.invoice_type !== undefined ? body.invoice_type : invoice.invoice_type,
    };
    const calc = computeInvoiceTotals(mergedForCalc);

    if (body.invoice_number !== undefined) invoice.invoice_number = cleanStr(body.invoice_number, 60) || invoice.invoice_number;
    if (body.status !== undefined && ["unpaid", "dp_paid", "paid", "void"].includes(String(body.status))) {
      invoice.status = String(body.status);
    }
    if (body.issue_date !== undefined && isValidIsoDate(body.issue_date)) invoice.issue_date = body.issue_date;
    if (body.due_date !== undefined && isValidIsoDate(body.due_date)) invoice.due_date = body.due_date;
    if (body.branding && typeof body.branding === "object") {
      invoice.branding = {
        ...(invoice.branding || {}),
        logo_url: body.branding.logo_url !== undefined ? cleanSafeUrl(body.branding.logo_url) : invoice.branding?.logo_url || "",
        company_name: cleanStr(body.branding.company_name ?? invoice.branding?.company_name, 140),
        company_subtitle: cleanStr(body.branding.company_subtitle ?? invoice.branding?.company_subtitle, 180),
        address: cleanStr(body.branding.address ?? invoice.branding?.address, 300),
        phone: cleanStr(body.branding.phone ?? invoice.branding?.phone, 60),
        email: cleanStr(body.branding.email ?? invoice.branding?.email, 120),
        website: cleanStr(body.branding.website ?? invoice.branding?.website ?? "aslispace.id", 120),
        accent_color: cleanHexColor(body.branding.accent_color, invoice.branding?.accent_color || "#DC2626"),
        bank_name: cleanStr(body.branding.bank_name ?? invoice.branding?.bank_name, 60),
        account_number: cleanStr(body.branding.account_number ?? invoice.branding?.account_number, 60),
        account_holder: cleanStr(body.branding.account_holder ?? invoice.branding?.account_holder, 140),
        qris_note: cleanStr(body.branding.qris_note ?? invoice.branding?.qris_note, 300),
      };
    }
    if (body.bill_to && typeof body.bill_to === "object") {
      invoice.bill_to = {
        ...(invoice.bill_to || {}),
        name: cleanStr(body.bill_to.name ?? invoice.bill_to?.name, 140),
        organization: cleanStr(body.bill_to.organization ?? invoice.bill_to?.organization, 140),
        phone: cleanStr(body.bill_to.phone ?? invoice.bill_to?.phone, 40),
        email: cleanStr(body.bill_to.email ?? invoice.bill_to?.email, 120),
        address: cleanStr(body.bill_to.address ?? invoice.bill_to?.address, 240),
        event_summary: cleanStr(body.bill_to.event_summary ?? invoice.bill_to?.event_summary, 240),
      };
    }

    invoice.invoice_type = calc.invoice_type;
    invoice.items = calc.items;
    invoice.subtotal = calc.subtotal;
    invoice.discount_amount = calc.discount_amount;
    invoice.service_percent = calc.service_percent;
    invoice.service_amount = calc.service_amount;
    invoice.tax_percent = calc.tax_percent;
    invoice.tax_amount = calc.tax_amount;
    invoice.grand_total = calc.grand_total;
    invoice.dp_deduction = calc.dp_deduction;
    invoice.amount_due = calc.amount_due;
    if (body.notes !== undefined) invoice.notes = cleanStr(body.notes, 1000);
    if (body.terms !== undefined) invoice.terms = cleanStr(body.terms, 1500);
    if (body.thank_you_note !== undefined) invoice.thank_you_note = cleanStr(body.thank_you_note, 180);
    if (body.signer_name !== undefined) invoice.signer_name = cleanStr(body.signer_name, 120);
    if (body.signer_role !== undefined) invoice.signer_role = cleanStr(body.signer_role, 120);
    if (Array.isArray(body.attachments)) {
      invoice.attachments = normalizeBookingAttachments(body.attachments);
    }
    invoice.updated_at = new Date().toISOString();

    const linkedBooking = invoice.booking_id
      ? (db.bookings || []).find((b: any) => b && !b.deleted && b.id === invoice.booking_id)
      : null;

    let auto_stage_transition: AutoStageResult | null = null;
    if (linkedBooking) {
      if (Array.isArray(body.attachments)) {
        linkedBooking.attachments = normalizeBookingAttachments(invoice.attachments);
        // Clear legacy receipt fields if their URL was removed from attachments
        const urls = new Set(linkedBooking.attachments.map((a: any) => a.url));
        if (linkedBooking.dp_receipt_url && !urls.has(linkedBooking.dp_receipt_url)) {
          linkedBooking.dp_receipt_url = "";
          linkedBooking.dp_receipt_name = "";
        }
        if (linkedBooking.settlement_receipt_url && !urls.has(linkedBooking.settlement_receipt_url)) {
          linkedBooking.settlement_receipt_url = "";
          linkedBooking.settlement_receipt_name = "";
        }
        syncLegacyReceiptsFromAttachments(linkedBooking);
        linkedBooking.updated_at = invoice.updated_at;
      }
      const autoStage = reconcileBookingAutoStage(db, linkedBooking, {
        actor: { user_id: reqUser.user_id, name: reqUser.name },
        hadManualInvoice: true,
      });
      if (autoStage.changed || autoStage.blocked_reason) {
        auto_stage_transition = autoStage;
      }
    }

    const hydratedBooking = linkedBooking ? hydrateBookingUserSnapshots(db, linkedBooking) : null;
    bumpBookingOverviewCache();
    saveDbToFile(true);
    broadcast({
      type: "booking_updated",
      action: "invoice_updated",
      invoice_id: invoice.id,
      booking_id: linkedBooking?.id,
      invoice,
      booking: hydratedBooking,
    });
    return res.json({
      invoice,
      booking: hydratedBooking,
      auto_stage_transition,
    });
  });

  app.delete("/api/bookings/invoices/:id", (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser?.user_id) return res.status(401).json({ detail: "Unauthorized" });
    ensureBookingState(db);

    const id = cleanStr(req.params.id, 80);
    const invoice = (db.booking_invoices || []).find((inv: any) => inv && !inv.deleted && inv.id === id);
    if (!invoice) return res.status(404).json({ detail: "Invoice tidak ditemukan." });

    invoice.deleted = true;
    invoice.updated_at = new Date().toISOString();
    bumpBookingOverviewCache();
    saveDbToFile(true);
    broadcast({ type: "booking_updated", invoice_id: id });
    return res.json({ ok: true });
  });
}
