import { getActiveSeasonalTheme, getSeasonalThemeOverride } from "./seasonalTheme";
import { roomStorageKey } from "./roomContext";

export const PROFILE_REMINDER_DELAY_AFTER_GREETING_MS = 6 * 60 * 60 * 1000; // 6 hours
export const HOLIDAY_GREETING_EVENT = "asli:holiday-greeting-shown";

// Window relative to Hari-H when the one-time greeting popup may fire
// (H-1 through H+2 so users opening their laptop right before/after a holiday still get greeted once)
const GREETING_WINDOW_BEFORE_DAYS = 1;
const GREETING_WINDOW_AFTER_DAYS = 2;

const GREETING_COPY = {
  tahun_baru: (year) => ({
    title: `Selamat Tahun Baru ${year}!`,
    message:
      "Semoga tahun ini membawa semangat baru, kesehatan, dan kolaborasi terbaik untuk seluruh tim kita.",
    cta: "Mulai Tahun Baru",
  }),
  imlek: (year) => ({
    title: `Selamat Tahun Baru Imlek ${year}!`,
    message:
      "Gong Xi Fa Cai! Semoga keberkahan, kemakmuran, dan kebahagiaan senantiasa menyertai Anda dan keluarga.",
    cta: "Terima Kasih",
  }),
  awal_ramadhan: () => ({
    title: "Marhaban ya Ramadan!",
    message:
      "Selamat menunaikan ibadah puasa. Semoga bulan penuh berkah ini membawa ketenangan, kesehatan, dan semangat berbagi.",
    cta: "Terima Kasih",
  }),
  nyepi: () => ({
    title: "Selamat Hari Suci Nyepi!",
    message:
      "Selamat merayakan Tahun Baru Saka dalam keheningan, kedamaian, dan refleksi diri yang menenangkan.",
    cta: "Terima Kasih",
  }),
  idulfitri: () => ({
    title: "Selamat Hari Raya Idulfitri!",
    message:
      "Mohon maaf lahir dan batin. Semoga kebahagiaan, kedamaian, dan silaturahmi hangat menyertai hari kemenangan ini.",
    cta: "Terima Kasih",
  }),
  paskah: () => ({
    title: "Selamat Hari Paskah!",
    message:
      "Semoga sukacita, harapan baru, dan kedamaian selalu memenuhi hari Anda bersama orang-orang terkasih.",
    cta: "Terima Kasih",
  }),
  waisak: () => ({
    title: "Selamat Hari Raya Waisak!",
    message:
      "Semoga kedamaian, kebijaksanaan, dan cinta kasih senantiasa menerangi langkah kita semua.",
    cta: "Terima Kasih",
  }),
  iduladha: () => ({
    title: "Selamat Hari Raya Iduladha!",
    message:
      "Semoga semangat keikhlasan, kepedulian, dan kebersamaan terus menginspirasi setiap langkah kita.",
    cta: "Terima Kasih",
  }),
  kemerdekaan: (year) => ({
    title: "Dirgahayu Republik Indonesia!",
    message: `Merdeka! Mari rayakan semangat persatuan, inovasi, dan karya terbaik untuk Indonesia di tahun ${year}.`,
    cta: "Merdeka!",
  }),
  halloween: () => ({
    title: "Happy Halloween!",
    message:
      "Selamat menikmati suasana seru hari ini bersama tim — tetap semangat berkarya dan bersenang-senang!",
    cta: "Terima Kasih",
  }),
  natal: () => ({
    title: "Selamat Hari Natal!",
    message:
      "Semoga damai, kehangatan, dan sukacita Natal senantiasa menyertai Anda beserta keluarga tercinta.",
    cta: "Terima Kasih",
  }),
  work_anniversary: (_year, theme) => {
    const yrs = theme?.yearsCompleted || 1;
    return {
      title: `Selamat Work Anniversary ke-${yrs}!`,
      message:
        "Terima kasih atas dedikasi, energi, dan kontribusi luar biasa Anda bersama tim. Semoga perjalanan ke depan semakin gemilang!",
      cta: "Terima Kasih",
    };
  },
};

export function getHolidayGreetingSeenKey(userId, holidayId, targetYear) {
  if (!userId || !holidayId) return null;
  const yr = targetYear || new Date().getFullYear();
  return roomStorageKey(`asli_holiday_greeting_seen_${userId}_${holidayId}_${yr}`);
}

export function getProfileReminderDeferKey(userId) {
  if (!userId) return null;
  return roomStorageKey(`asli_profile_reminder_defer_until_${userId}`);
}

export function hasSeenHolidayGreeting(userId, holidayId, targetYear) {
  const key = getHolidayGreetingSeenKey(userId, holidayId, targetYear);
  if (!key) return false;
  try {
    return Boolean(localStorage.getItem(key));
  } catch {
    return false;
  }
}

export function markHolidayGreetingSeen(userId, holidayId, targetYear) {
  const key = getHolidayGreetingSeenKey(userId, holidayId, targetYear);
  if (!key) return;
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {}
}

export function setProfileReminderDefer(userId, delayMs = PROFILE_REMINDER_DELAY_AFTER_GREETING_MS) {
  const key = getProfileReminderDeferKey(userId);
  const deferUntil = Date.now() + Math.max(0, Number(delayMs) || 0);
  if (key) {
    try {
      localStorage.setItem(key, String(deferUntil));
    } catch {}
  }
  try {
    window.dispatchEvent(
      new CustomEvent(HOLIDAY_GREETING_EVENT, { detail: { userId, deferUntil } })
    );
  } catch {}
  return deferUntil;
}

export function getProfileReminderDeferRemainingMs(userId) {
  const key = getProfileReminderDeferKey(userId);
  if (!key) return 0;
  try {
    const raw = Number(localStorage.getItem(key) || 0);
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    const remaining = raw - Date.now();
    if (remaining <= 0) {
      localStorage.removeItem(key);
      return 0;
    }
    return remaining;
  } catch {
    return 0;
  }
}

export function getActiveHolidayGreeting(me, now = new Date()) {
  if (!me?.user_id || me.is_bot || me.role === "assistant" || me.is_demo || me.status === "deleted") {
    return null;
  }

  const override = getSeasonalThemeOverride();
  const isOverridePreview = Boolean(
    override &&
      String(override).trim().toLowerCase() !== "general" &&
      String(override).trim().toLowerCase() !== "none"
  );

  const theme = getActiveSeasonalTheme(now, override, me.join_date);
  if (!theme || !theme.id) return null;

  const factory = GREETING_COPY[theme.id];
  if (!factory) return null;

  const diffDays = Number.isFinite(theme.diffDays) ? theme.diffDays : 0;
  if (!isOverridePreview) {
    if (diffDays < -GREETING_WINDOW_BEFORE_DAYS || diffDays > GREETING_WINDOW_AFTER_DAYS) {
      return null;
    }
  }

  const targetYear = theme.targetYear || now.getFullYear();
  if (!isOverridePreview && hasSeenHolidayGreeting(me.user_id, theme.id, targetYear)) {
    return null;
  }

  const copy = factory(targetYear, theme);
  return {
    theme,
    targetYear,
    isOverridePreview,
    key: `${theme.id}_${targetYear}`,
    title: copy.title,
    message: copy.message,
    cta: copy.cta,
  };
}
