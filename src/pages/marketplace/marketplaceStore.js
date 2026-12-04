import { api } from "../../lib/api";
import { DEFAULT_ROOM_SLUG, getActiveRoomSlug, roomStorageKey } from "../../lib/roomContext";

const statsKey = (rid = getActiveRoomSlug()) => roomStorageKey("circle_marketplace_stats_cache", rid);
const listingsKey = (rid = getActiveRoomSlug()) => roomStorageKey("circle_marketplace_listings_cache", rid);
const gwStatusKey = (rid = getActiveRoomSlug()) => roomStorageKey("circle_marketplace_gw_cache", rid);
const deletedListingsKey = (rid = getActiveRoomSlug()) => roomStorageKey("circle_marketplace_deleted_ids", rid);
const stateKey = (uid, rid = getActiveRoomSlug()) => roomStorageKey(`circle_marketplace_state_${uid || "anon"}`, rid);
const isDefaultRoom = () => getActiveRoomSlug() === DEFAULT_ROOM_SLUG;

export const INSTANT_SEED_VOUCHERS = [
  {
    id: "vch_teman_kantor",
    code: "TEMANKANTOR",
    title: "Diskon Rekan Kerja 10%",
    description: "Potongan 10% hingga Rp 50.000 untuk transaksi minimal Rp 50.000",
    discount_type: "percent",
    discount_value: 10,
    max_discount: 50000,
    min_spend: 50000,
    active: true,
  },
  {
    id: "vch_asli_hemat",
    code: "ASLIHEMAT",
    title: "Potongan Langsung Rp 15.000",
    description: "Hemat langsung Rp 15.000 untuk transaksi minimal Rp 100.000",
    discount_type: "fixed",
    discount_value: 15000,
    max_discount: 15000,
    min_spend: 100000,
    active: true,
  },
];

export const INSTANT_SEED_LISTINGS = [
  {
    id: "mkt_seed_keyboard",
    title: "Mechanical Keyboard Wireless 75% CNC Aluminum",
    description:
      "Keyboard mechanical compact 75% gasket mount, hot-swappable, switch tactile linear senyap cocok untuk kerja di kantor maupun WFH. Lengkap dengan box, keycap cadangan, dan kabel braided USB-C.",
    price: 1250000,
    compare_price: 1550000,
    category: "Elektronik",
    condition: "Bekas Mulus",
    stock: 2,
    sold_count: 3,
    rating_avg: 4.9,
    rating_count: 2,
    variants: ["Silver Frost · Tactile", "Slate Grey · Linear"],
    delivery_options: ["pickup_office", "desk_delivery", "courier"],
    pickup_location: "Meja Engineering Lt. 4",
    image_key: "seed_keyboard",
    seller_id: "user_admin1",
    seller_name: "Budi Santoso",
    seller_department: "Engineering",
    seller: {
      user_id: "user_admin1",
      name: "Budi Santoso",
      department: "Engineering",
      job_title: "Employee",
    },
    status: "active",
  },
  {
    id: "mkt_seed_coffee",
    title: "Paket Kopi Arabika Gayo & Cold Brew Botol 500ml",
    description:
      "Roasting fresh setiap akhir pekan khusus untuk rekan kantor. Notes cokelat, karamel, dan clean finish. Tersedia pilihan whole bean atau giling medium untuk V60/AeroPress + bonus 1 botol cold brew siap minum.",
    price: 95000,
    compare_price: 125000,
    category: "Makanan & Minuman",
    condition: "Baru",
    stock: 14,
    sold_count: 19,
    rating_avg: 5.0,
    rating_count: 4,
    variants: ["Biji Utuh 250g + Cold Brew", "Giling V60 250g + Cold Brew"],
    delivery_options: ["pickup_office", "desk_delivery"],
    pickup_location: "Pantry Lt. 3 / Meja Product",
    image_key: "seed_coffee",
    seller_id: "user_admin1",
    seller_name: "Siti Rahma",
    seller_department: "Product",
    seller: {
      user_id: "user_admin1",
      name: "Siti Rahma",
      department: "Product",
      job_title: "Employee",
    },
    status: "active",
  },
  {
    id: "mkt_seed_tote",
    title: "Tas Kerja Kanvas & Kulit Minimalist Work Tote 14\"",
    description:
      "Tas kerja harian muat laptop hingga 14 inch, kompartemen botol minum internal, saku resleting untuk charger & kartu akses kantor. Kondisi baru masih berlabel, hadiah doorprize yang belum terpakai.",
    price: 385000,
    compare_price: 490000,
    category: "Preloved",
    condition: "Baru",
    stock: 1,
    sold_count: 2,
    rating_avg: 4.8,
    rating_count: 1,
    variants: ["Warm Sand / Cognac"],
    delivery_options: ["pickup_office", "desk_delivery", "courier"],
    pickup_location: "Studio Design Lt. 2",
    image_key: "seed_tote",
    seller_id: "user_admin1",
    seller_name: "Dian Pratama",
    seller_department: "Design",
    seller: {
      user_id: "user_admin1",
      name: "Dian Pratama",
      department: "Design",
      job_title: "Employee",
    },
    status: "active",
  },
  {
    id: "mkt_seed_charger",
    title: "Stand MagSafe & Pen Tray Meja Aluminium + Kayu Oak",
    description:
      "Desk organizer premium dengan wireless fast charging 15W terintegrasi untuk ponsel & earbuds serta baki kayu oak alami. Membuat meja kerja tetap rapi tanpa kabel berantakan.",
    price: 420000,
    compare_price: 520000,
    category: "Barang",
    condition: "Baru",
    stock: 5,
    sold_count: 7,
    rating_avg: 4.9,
    rating_count: 3,
    variants: ["Natural Oak + Silver", "Walnut Dark + Space Grey"],
    delivery_options: ["pickup_office", "desk_delivery", "courier"],
    pickup_location: "Area Management Lt. 5",
    image_key: "seed_charger",
    seller_id: "user_admin1",
    seller_name: "Admin ASLI RI",
    seller_department: "Management",
    seller: {
      user_id: "user_admin1",
      name: "Admin ASLI RI",
      department: "Management",
      job_title: "Super Admin",
    },
    status: "active",
  },
];

const DEFAULT_STATS = {
  total_listings: 4,
  active_listings: 4,
  total_orders: 0,
  completed_orders: 0,
  pending_verification: 0,
  gmv: 0,
};

const DEFAULT_GW_INFO = {
  payment_gateway: {
    enabled: true,
    provider: "midtrans",
    provider_label: "Midtrans (Snap & Core API)",
    environment: "sandbox",
    midtrans_is_production: false,
    mode: "snap_popup",
    auto_verify: true,
    expiry_minutes: 60,
    live_credentials_configured: false,
    runtime_mode: "sandbox_simulator",
    midtrans_snap_js_url: "https://app.sandbox.midtrans.com/snap/snap.js",
    midtrans_api_base_url: "https://app.sandbox.midtrans.com/snap/v1/transactions",
    webhook_paths: {
      midtrans: "/api/marketplace/webhooks/midtrans",
      unified: "/api/marketplace/webhooks/payment",
    },
    env_vars_detected: {
      MIDTRANS_IS_PRODUCTION: false,
      MIDTRANS_MERCHANT_ID: false,
      MIDTRANS_SERVER_KEY: false,
      MIDTRANS_CLIENT_KEY: false,
      XENDIT_SECRET_KEY: false,
      DOKU_SECRET_KEY: false,
    },
  },
  webhook_logs: [
    {
      id: "wh_seed_init",
      provider: "midtrans",
      event_type: "gateway.ready",
      order_number: "SYSTEM-CHECK",
      transaction_status: "ready",
      payment_type: "snap_qris_va",
      gross_amount: 0,
      status_code: "200",
      verified_signature: true,
      message: "Endpoint Webhook Payment Gateway (/api/marketplace/webhooks/midtrans) siap menerima HTTP Notification.",
      created_at: new Date().toISOString(),
    },
  ],
};

const EMPTY_STATS = {
  total_listings: 0,
  active_listings: 0,
  total_orders: 0,
  completed_orders: 0,
  pending_verification: 0,
  gmv: 0,
};

const MEMORY_STATS_BY_ROOM = new Map();
const MEMORY_GW_BY_ROOM = new Map();
const MEMORY_STATE = new Map();
const MEMORY_DELETED_BY_ROOM = new Map();

export function clearMarketplaceCache() {
  MEMORY_STATS_BY_ROOM.clear();
  MEMORY_GW_BY_ROOM.clear();
  MEMORY_STATE.clear();
  MEMORY_DELETED_BY_ROOM.clear();
  inFlightPrefetch = null;
  inFlightPrefetchUid = null;
  lastPrefetchAt = 0;
}

export function getCachedMarketplaceStats() {
  const rid = getActiveRoomSlug();
  if (MEMORY_STATS_BY_ROOM.has(rid)) return MEMORY_STATS_BY_ROOM.get(rid);
  try {
    const raw = localStorage.getItem(statsKey(rid));
    if (raw) {
      const parsed = JSON.parse(raw);
      MEMORY_STATS_BY_ROOM.set(rid, parsed);
      return parsed;
    }
  } catch {}
  return rid === DEFAULT_ROOM_SLUG ? DEFAULT_STATS : EMPTY_STATS;
}

export function setCachedMarketplaceStats(stats) {
  if (!stats || typeof stats !== "object") return;
  const rid = getActiveRoomSlug();
  const base = rid === DEFAULT_ROOM_SLUG ? DEFAULT_STATS : EMPTY_STATS;
  const next = { ...base, ...stats };
  MEMORY_STATS_BY_ROOM.set(rid, next);
  try {
    localStorage.setItem(statsKey(rid), JSON.stringify(next));
  } catch {}
}

export function getCachedGatewayInfo() {
  const rid = getActiveRoomSlug();
  if (MEMORY_GW_BY_ROOM.has(rid)) return MEMORY_GW_BY_ROOM.get(rid);
  try {
    const raw = localStorage.getItem(gwStatusKey(rid));
    if (raw) {
      const parsed = JSON.parse(raw);
      MEMORY_GW_BY_ROOM.set(rid, parsed);
      return parsed;
    }
  } catch {}
  return rid === DEFAULT_ROOM_SLUG
    ? DEFAULT_GW_INFO
    : { ...DEFAULT_GW_INFO, webhook_logs: [] };
}

export function setCachedGatewayInfo(info) {
  if (!info || typeof info !== "object") return;
  const rid = getActiveRoomSlug();
  const prev = MEMORY_GW_BY_ROOM.get(rid);
  const next = {
    payment_gateway: info.payment_gateway || prev?.payment_gateway || DEFAULT_GW_INFO.payment_gateway,
    webhook_logs: Array.isArray(info.webhook_logs)
      ? info.webhook_logs
      : prev?.webhook_logs || (rid === DEFAULT_ROOM_SLUG ? DEFAULT_GW_INFO.webhook_logs : []),
  };
  MEMORY_GW_BY_ROOM.set(rid, next);
  try {
    localStorage.setItem(gwStatusKey(rid), JSON.stringify(next));
  } catch {}
}

export function getDeletedMarketplaceListingIds() {
  const rid = getActiveRoomSlug();
  let set = MEMORY_DELETED_BY_ROOM.get(rid);
  if (!set) {
    set = new Set();
    MEMORY_DELETED_BY_ROOM.set(rid, set);
  }
  try {
    const rawDel = localStorage.getItem(deletedListingsKey(rid));
    if (rawDel) {
      const parsedDel = JSON.parse(rawDel);
      if (Array.isArray(parsedDel)) {
        parsedDel.forEach((id) => id && set.add(String(id)));
      }
    }
  } catch {}
  return set;
}

export function markMarketplaceListingDeleted(id, uid) {
  const cleanId = String(id || "").trim();
  if (!cleanId) return;
  const rid = getActiveRoomSlug();
  const deletedSet = getDeletedMarketplaceListingIds();
  deletedSet.add(cleanId);
  try {
    localStorage.setItem(deletedListingsKey(rid), JSON.stringify(Array.from(deletedSet)));
  } catch {}

  try {
    const rawListings = localStorage.getItem(listingsKey(rid));
    if (rawListings) {
      const parsed = JSON.parse(rawListings);
      if (Array.isArray(parsed)) {
        localStorage.setItem(
          listingsKey(rid),
          JSON.stringify(parsed.filter((l) => l && String(l.id) !== cleanId))
        );
      }
    }
  } catch {}

  const keys = [stateKey(uid, rid), stateKey("anon", rid)];
  keys.forEach((k) => {
    const mem = MEMORY_STATE.get(k);
    if (mem && typeof mem === "object" && Array.isArray(mem.listings)) {
      MEMORY_STATE.set(k, {
        ...mem,
        listings: mem.listings.filter((l) => l && String(l.id) !== cleanId),
      });
    }
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && Array.isArray(parsed.listings)) {
          localStorage.setItem(
            k,
            JSON.stringify({
              ...parsed,
              listings: parsed.listings.filter((l) => l && String(l.id) !== cleanId),
            })
          );
        }
      }
    } catch {}
  });
}

export function getCachedMarketplaceListings() {
  const rid = getActiveRoomSlug();
  const deletedSet = getDeletedMarketplaceListingIds();
  try {
    const raw = localStorage.getItem(listingsKey(rid));
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((l) => l && !deletedSet.has(String(l.id)));
      }
    }
  } catch {}
  if (rid !== DEFAULT_ROOM_SLUG) return [];
  return INSTANT_SEED_LISTINGS.filter((l) => l && !deletedSet.has(String(l.id)));
}

export const DEFAULT_MARKETPLACE_COPYWRITING = {
  store_name: "ASLI Market",
  store_tagline: "Jual beli aman, preloved terkurasi & titip beli sesama rekan kerja.",
  cart_btn_label: "Keranjang",
  sell_btn_label: "Jual Barang / Jasa",
  banner_kicker: "INTERNAL EMPLOYEE EXCHANGE",
  banner_title: "Temukan Produk Pilihan & Jasa Rekan Kantor",
  banner_subtitle:
    "Dukung sesama tim lewat transaksi QRIS, Virtual Account, E-Wallet, atau COD antar-meja.",
  banner_promo_prefix: "Kode",
  banner_promo_code: "TEMANKANTOR",
  banner_promo_text: "diskon 10%.",
  tab_explore_label: "Jelajahi",
  tab_orders_label: "Pesanan Saya",
  tab_seller_label: "Toko Saya",
  tab_wishlist_label: "Favorit",
  search_placeholder: "Cari barang, makanan, preloved, atau nama rekan...",
  add_to_cart_label: "+ Keranjang",
  sold_out_label: "Stok Habis",
  empty_explore_title: "Produk tidak ditemukan",
  empty_wishlist_title: "Belum ada produk di daftar Favorit",
  empty_explore_subtitle:
    "Coba ubah kata kunci pencarian atau jadilah yang pertama menawarkan barang di kategori ini.",
  empty_orders_title: "Belum ada pesanan pembelian",
  empty_orders_subtitle:
    "Pesanan Anda dan status pembayarannya akan tercatat otomatis di sini.",
  empty_orders_cta: "Jelajahi Katalog",
  seller_kpi_products_label: "Produk Saya",
  seller_kpi_pending_label: "Pesanan Perlu Diproses",
  seller_kpi_revenue_label: "Total Omzet Toko",
  seller_incoming_title: "Pesanan Masuk",
  seller_incoming_empty: "Belum ada pesanan masuk ke toko Anda.",
  seller_catalog_title: "Etalase Produk Saya",
  seller_add_product_btn: "Tambah Produk",
  seller_catalog_empty_title: "Anda belum memiliki produk yang dijual",
  seller_catalog_empty_subtitle:
    "Jual barang preloved, camilan, gadget, atau jasa ke sesama rekan kerja.",
  cart_drawer_title: "Keranjang Belanja",
  cart_empty_title: "Keranjang Anda masih kosong",
  cart_empty_subtitle:
    "Tambahkan barang atau jasa dari rekan kantor ke keranjang untuk checkout lebih cepat.",
  cart_checkout_btn: "Lanjut ke Pembayaran",
  disabled_title: "Fitur Marketplace Sedang Dinonaktifkan",
  disabled_subtitle:
    "Super Admin menonaktifkan sementara fitur Marketplace internal untuk workspace ini. Seluruh data produk dan riwayat transaksi tetap aman tersimpan.",
  back_to_dashboard_btn: "Kembali ke Dashboard",
  open_settings_btn: "Aktifkan di Pengaturan",
};

export function reconcileMarketplaceEnabledCache(uid, enabledBool, marketplaceConfig = null) {
  if (typeof enabledBool !== "boolean") return;
  const deletedSet = getDeletedMarketplaceListingIds();
  const keys = [stateKey(uid), stateKey("anon")];
  keys.forEach((k) => {
    const existing = MEMORY_STATE.get(k);
    if (existing && typeof existing === "object") {
      const updated = {
        ...existing,
        enabled: enabledBool,
        ...(marketplaceConfig && typeof marketplaceConfig === "object"
          ? { config: { ...(existing.config || {}), ...marketplaceConfig } }
          : {}),
        listings: Array.isArray(existing.listings)
          ? existing.listings.filter((l) => l && !deletedSet.has(String(l.id)))
          : enabledBool
          ? getCachedMarketplaceListings()
          : [],
      };
      MEMORY_STATE.set(k, updated);
    }
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const updated = {
            ...parsed,
            enabled: enabledBool,
            ...(marketplaceConfig && typeof marketplaceConfig === "object"
              ? { config: { ...(parsed.config || {}), ...marketplaceConfig } }
              : {}),
            listings: Array.isArray(parsed.listings)
              ? parsed.listings.filter((l) => l && !deletedSet.has(String(l.id)))
              : enabledBool
              ? getCachedMarketplaceListings()
              : [],
          };
          localStorage.setItem(k, JSON.stringify(updated));
        }
      }
    } catch {}
  });
}

export function getInitialMarketplaceState(uid, ws) {
  const k = stateKey(uid);
  const wsEnabledKnown = typeof ws?.marketplace_enabled === "boolean";
  const deletedSet = getDeletedMarketplaceListingIds();
  const reconcileWithWs = (candidate) => {
    if (!candidate || typeof candidate !== "object") return candidate;
    const resolvedEnabled = wsEnabledKnown ? ws.marketplace_enabled : candidate.enabled !== false;
    const resolvedListings = Array.isArray(candidate.listings)
      ? candidate.listings.filter((l) => l && !deletedSet.has(String(l.id)))
      : resolvedEnabled
      ? getCachedMarketplaceListings()
      : [];
    const rawConfig = {
      ...DEFAULT_MARKETPLACE_COPYWRITING,
      ...(candidate.config || {}),
      ...(ws?.marketplace_config || {}),
    };
    if (/^circle\s+market$/i.test(String(rawConfig.store_name || "").trim())) {
      rawConfig.store_name = "ASLI Market";
    }
    const merged = {
      ...candidate,
      enabled: resolvedEnabled,
      listings: resolvedListings,
      config: rawConfig,
    };
    MEMORY_STATE.set(k, merged);
    return merged;
  };

  if (MEMORY_STATE.has(k)) {
    return reconcileWithWs(MEMORY_STATE.get(k));
  }
  try {
    const raw = localStorage.getItem(k);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.listings)) {
        return reconcileWithWs(parsed);
      }
    }
  } catch {}
  return {
    enabled: ws?.marketplace_enabled !== false,
    config: {
      ...DEFAULT_MARKETPLACE_COPYWRITING,
      store_name:
        !isDefaultRoom() && ws?.name
          ? `${ws.name} Market`
          : DEFAULT_MARKETPLACE_COPYWRITING.store_name,
      ...(ws?.marketplace_config || {}),
      banner_enabled: ws?.marketplace_config?.banner_enabled !== false,
      banner_image_url: ws?.marketplace_config?.banner_image_url || "",
      banner_overlay_style:
        ws?.marketplace_config?.banner_overlay_style || "dark_slate",
      allow_qris: ws?.marketplace_config?.allow_qris !== false,
      allow_bank_transfer: ws?.marketplace_config?.allow_bank_transfer !== false,
      allow_ewallet: ws?.marketplace_config?.allow_ewallet !== false,
      allow_cod: ws?.marketplace_config?.allow_cod !== false,
      allow_payroll: ws?.marketplace_config?.allow_payroll !== false,
      platform_fee_pct: Number(ws?.marketplace_config?.platform_fee_pct ?? 0),
      payment_gateway_enabled: ws?.marketplace_config?.payment_gateway_enabled !== false,
      payment_gateway_provider: ws?.marketplace_config?.payment_gateway_provider || "midtrans",
      payment_gateway_env: ws?.marketplace_config?.payment_gateway_env || "sandbox",
      payment_gateway_mode: ws?.marketplace_config?.payment_gateway_mode || "snap_popup",
      payment_gateway_auto_verify: ws?.marketplace_config?.payment_gateway_auto_verify !== false,
      payment_expiry_minutes: Number(ws?.marketplace_config?.payment_expiry_minutes ?? 60),
    },
    payment_gateway: getCachedGatewayInfo().payment_gateway,
    listings: getCachedMarketplaceListings(),
    orders: [],
    cart: [],
    wishlist: [],
    reviews: [],
    vouchers: isDefaultRoom() ? INSTANT_SEED_VOUCHERS : [],
    stats: getCachedMarketplaceStats(),
  };
}

export function setCachedMarketplaceState(uid, nextState) {
  if (!nextState || typeof nextState !== "object") return;
  const rid = getActiveRoomSlug();
  const k = stateKey(uid, rid);
  const deletedSet = getDeletedMarketplaceListingIds();
  if (Array.isArray(nextState.deleted_listing_ids)) {
    nextState.deleted_listing_ids.forEach((id) => id && deletedSet.add(String(id)));
    try {
      localStorage.setItem(deletedListingsKey(rid), JSON.stringify(Array.from(deletedSet)));
    } catch {}
  }
  const cleanListings = Array.isArray(nextState.listings)
    ? nextState.listings.filter((l) => l && !deletedSet.has(String(l.id)))
    : nextState.listings;
  const sanitizedConfig =
    nextState.config && /^circle\s+market$/i.test(String(nextState.config.store_name || "").trim())
      ? { ...nextState.config, store_name: "ASLI Market" }
      : nextState.config;
  const sanitizedState = {
    ...nextState,
    ...(sanitizedConfig ? { config: sanitizedConfig } : {}),
    ...(Array.isArray(cleanListings) ? { listings: cleanListings } : {}),
  };

  MEMORY_STATE.set(k, sanitizedState);
  try {
    localStorage.setItem(k, JSON.stringify(sanitizedState));
    if (Array.isArray(cleanListings)) {
      localStorage.setItem(listingsKey(rid), JSON.stringify(cleanListings));
    }
  } catch {}
  if (sanitizedState.stats && typeof sanitizedState.stats === "object") {
    setCachedMarketplaceStats(sanitizedState.stats);
  }
  if (sanitizedState.payment_gateway) {
    setCachedGatewayInfo({ payment_gateway: sanitizedState.payment_gateway });
  }
}

let inFlightPrefetch = null;
let inFlightPrefetchUid = null;
let lastPrefetchAt = 0;

export async function prefetchMarketplaceState(uid, force = false) {
  const rid = getActiveRoomSlug();
  const cacheIdentity = `${rid}::${uid || "anon"}`;
  const now = Date.now();
  if (!force && inFlightPrefetch && inFlightPrefetchUid === cacheIdentity) {
    return inFlightPrefetch;
  }
  if (!force && now - lastPrefetchAt < 1200 && MEMORY_STATE.has(stateKey(uid, rid))) {
    return MEMORY_STATE.get(stateKey(uid, rid));
  }
  inFlightPrefetchUid = cacheIdentity;
  inFlightPrefetch = (async () => {
    try {
      const { data } = await api.get("/marketplace/state");
      if (data && typeof data === "object") {
        lastPrefetchAt = Date.now();
        setCachedMarketplaceState(uid, data);
        return data;
      }
    } catch {}
    finally {
      inFlightPrefetch = null;
    }
    return null;
  })();
  return inFlightPrefetch;
}

export function evaluateVoucherInstant(code, subtotal, vouchers = [], t) {
  const tr = typeof t === "function" ? t : (_, fb) => fb;
  const clean = String(code || "").trim().toUpperCase();
  if (!clean) return { error: tr("mkt_voucher_empty_err", "Masukkan kode voucher.") };
  const list = Array.isArray(vouchers) && vouchers.length > 0
    ? vouchers
    : (isDefaultRoom() ? INSTANT_SEED_VOUCHERS : []);
  const voucher = list.find(
    (v) => v.active !== false && String(v.code || "").toUpperCase() === clean
  );
  if (!voucher) {
    return { error: tr("mkt_voucher_invalid_err", "Kode voucher tidak ditemukan atau sudah tidak berlaku.") };
  }
  if (subtotal < Number(voucher.min_spend || 0)) {
    return {
      error: `${tr("mkt_voucher_min_spend_prefix", "Minimal belanja")} Rp ${Number(voucher.min_spend).toLocaleString("id-ID")} ${tr("mkt_voucher_min_spend_suffix", "untuk voucher")} ${voucher.code}.`,
    };
  }
  const discount =
    voucher.discount_type === "percent"
      ? Math.min(
          Number(voucher.max_discount || 99999999),
          Math.round((subtotal * Number(voucher.discount_value || 0)) / 100)
        )
      : Math.min(subtotal, Number(voucher.discount_value || 0));
  return { voucher, discount };
}
