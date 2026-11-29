import { api, errMsg } from "./api";

const AUTO_SYNC_MIN_INTERVAL_MS = 5 * 60 * 1000;
const lastAutoSyncByUser = new Map();

function mapGeolocationError(err) {
  if (!err) return "Gagal mendeteksi lokasi saat ini.";
  if (err.code === 1) {
    return "Izin lokasi ditolak browser. Aktifkan izin lokasi di pengaturan browser untuk melacak posisi Anda.";
  }
  if (err.code === 2) {
    return "Lokasi perangkat tidak dapat dideteksi saat ini. Pastikan GPS atau layanan lokasi aktif.";
  }
  if (err.code === 3) {
    return "Waktu pencarian lokasi habis. Silakan coba lagi.";
  }
  return err.message || "Gagal mendeteksi lokasi saat ini.";
}

function getCurrentBrowserPosition(options = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      const error = new Error("Browser tidak mendukung pelacakan lokasi GPS.");
      error.code = 0;
      reject(error);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        const mapped = new Error(mapGeolocationError(err));
        mapped.code = err?.code ?? 0;
        reject(mapped);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
        ...options,
      }
    );
  });
}

export async function getGeolocationPermissionState() {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return "unsupported";
  }
  if (!navigator.permissions?.query) {
    return "prompt";
  }
  try {
    const perm = await navigator.permissions.query({ name: "geolocation" });
    if (perm?.state === "granted" || perm?.state === "denied" || perm?.state === "prompt") {
      return perm.state;
    }
  } catch {
    // Safari / older WebViews may throw on permissions.query({ name: 'geolocation' })
  }
  return "prompt";
}

export function subscribeGeolocationPermissionChange(onChange) {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return () => {};
  }
  let permObj = null;
  let active = true;
  const handler = () => {
    if (active && permObj?.state) {
      onChange(permObj.state);
    }
  };
  navigator.permissions
    .query({ name: "geolocation" })
    .then((perm) => {
      if (!active || !perm) return;
      permObj = perm;
      if (typeof perm.addEventListener === "function") {
        perm.addEventListener("change", handler);
      } else {
        perm.onchange = handler;
      }
    })
    .catch(() => {});
  return () => {
    active = false;
    if (permObj) {
      if (typeof permObj.removeEventListener === "function") {
        permObj.removeEventListener("change", handler);
      } else if (permObj.onchange === handler) {
        permObj.onchange = null;
      }
    }
  };
}

export async function detectAndSyncLiveLocation(options = {}) {
  const pos = await getCurrentBrowserPosition(options);
  const lat = pos?.coords?.latitude;
  const lng = pos?.coords?.longitude;
  const accuracy = pos?.coords?.accuracy;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("Koordinat lokasi tidak valid.");
  }
  try {
    const { data } = await api.post("/users/me/live-location", {
      lat,
      lng,
      accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
    });
    return data;
  } catch (e) {
    throw new Error(errMsg(e, "Gagal menyimpan lokasi ke server."));
  }
}

export async function trackUserLiveLocation(userId) {
  if (!userId) throw new Error("Pengguna tidak ditemukan.");
  try {
    const { data } = await api.post(`/users/${encodeURIComponent(userId)}/track-location`);
    return data;
  } catch (e) {
    throw new Error(errMsg(e, "Gagal melacak lokasi pengguna."));
  }
}

export async function autoSyncLocationIfGranted(user, { force = false } = {}) {
  const uid = user?.user_id;
  if (!uid || user?.share_location === false) return null;
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return null;
  }
  const now = Date.now();
  const lastAt = lastAutoSyncByUser.get(uid) || 0;
  if (!force && now - lastAt < AUTO_SYNC_MIN_INTERVAL_MS) {
    return null;
  }
  try {
    const state = await getGeolocationPermissionState();
    if (state !== "granted") return null;
    lastAutoSyncByUser.set(uid, now);
    return await detectAndSyncLiveLocation({
      enableHighAccuracy: Boolean(force),
      timeout: 8000,
      maximumAge: force ? 0 : 120000,
    });
  } catch {
    return null;
  }
}

export async function autoActivateLocationOnOpen(user, { force = false, allowAutoPrompt = true } = {}) {
  const uid = user?.user_id;
  if (!uid || user?.share_location === false) {
    return { status: "disabled", data: null };
  }
  const state = await getGeolocationPermissionState();
  if (state === "unsupported") {
    return { status: "unsupported", data: null };
  }
  if (state === "denied") {
    return { status: "denied", data: null };
  }

  const now = Date.now();
  const lastAt = lastAutoSyncByUser.get(uid) || 0;
  if (state === "granted") {
    if (!force && now - lastAt < AUTO_SYNC_MIN_INTERVAL_MS) {
      return { status: "granted", data: null };
    }
    try {
      lastAutoSyncByUser.set(uid, now);
      const data = await detectAndSyncLiveLocation({
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: force ? 0 : 60000,
      });
      return { status: "granted", data };
    } catch (err) {
      if (err?.code === 1) return { status: "denied", data: null, error: err?.message };
      return { status: "granted", data: null, error: err?.message };
    }
  }

  // state === "prompt": automatically request GPS permission on open if allowed
  if (!allowAutoPrompt) {
    return { status: "needs_gesture", data: null };
  }
  try {
    lastAutoSyncByUser.set(uid, now);
    const data = await detectAndSyncLiveLocation({
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 60000,
    });
    return { status: "granted", data };
  } catch (err) {
    if (err?.code === 1) {
      const recheck = await getGeolocationPermissionState();
      return {
        status: recheck === "denied" ? "denied" : "needs_gesture",
        data: null,
        error: err?.message,
      };
    }
    // Timeout / Safari user-gesture requirement / GPS hardware off
    return { status: "needs_gesture", data: null, error: err?.message };
  }
}

export function resolveRadiusMeters(liveLocation) {
  if (!liveLocation) return null;
  const raw = Number(liveLocation.radius_meters ?? liveLocation.accuracy);
  if (!Number.isFinite(raw) || raw <= 0) return 50;
  return Math.max(10, Math.round(raw));
}

export function formatRadiusMeters(meters) {
  const n = Number(meters);
  if (!Number.isFinite(n) || n <= 0) return "radius ±50 m";
  if (n >= 1000) {
    const km = (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".", ",");
    return `radius ±${km} km`;
  }
  return `radius ±${Math.round(n)} m`;
}

export function formatDistanceMeters(meters) {
  const n = Number(meters);
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 1000) return `${Math.round(n)} m dari Anda`;
  const km = (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".", ",");
  return `${km} km dari Anda`;
}

export function formatLocationTimeAgo(iso) {
  if (!iso) return "";
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return "baru saja";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  try {
    return new Date(ts).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}
