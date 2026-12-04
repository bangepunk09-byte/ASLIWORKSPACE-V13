import { useEffect, useState } from "react";
import { Loader2, MapPin, Navigation, X } from "lucide-react";
import { useApp } from "../context/AppContext";

export default function GpsAutoActivatePrompt() {
  const { me, gpsStatus, gpsActivating, activateLiveGpsNow, t: tr } = useApp();
  const dismissKey = me?.user_id ? `circle_gps_prompt_dismissed_${me.user_id}` : "";
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!dismissKey) {
      setDismissed(false);
      return;
    }
    try {
      setDismissed(sessionStorage.getItem(dismissKey) === "1");
    } catch {
      setDismissed(false);
    }
  }, [dismissKey]);

  if (!me?.user_id || me?.share_location === false) return null;
  if (dismissed) return null;
  if (gpsStatus !== "needs_gesture" && gpsStatus !== "denied") return null;

  const isDenied = gpsStatus === "denied";

  const handleDismiss = () => {
    setDismissed(true);
    if (dismissKey) {
      try {
        sessionStorage.setItem(dismissKey, "1");
      } catch {}
    }
  };

  return (
    <div
      className="fixed bottom-[74px] inset-x-3 z-50 md:bottom-5 md:left-auto md:right-[76px] md:w-[360px] animate-in fade-in slide-in-from-bottom-3 duration-200 print:hidden"
      data-testid="gps-auto-activate-prompt"
    >
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-surface p-4 shadow-xl shadow-slate-900/10 dark:shadow-black/40">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
              isDenied
                ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                : "bg-rose-50 text-brand dark:bg-rose-950/40"
            }`}
          >
            <MapPin size={17} />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs sm:text-[13px] font-bold text-ink leading-snug">
                {isDenied
                  ? tr("common_gps_title_denied", "Izin Lokasi GPS Diblokir")
                  : tr("common_gps_title_enable", "Aktifkan Lokasi GPS")}
              </p>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label={tr("common_close", "Tutup")}
                className="rounded-lg p-1 text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer -mt-1 -mr-1"
                data-testid="gps-prompt-close-btn"
              >
                <X size={14} />
              </button>
            </div>
            <p className="mt-1 text-[11.5px] text-sub leading-relaxed">
              {isDenied
                ? tr("common_gps_desc_denied", "Browser memblokir akses lokasi. Izinkan Lokasi melalui ikon gembok di bilah alamat browser, lalu klik Coba Lagi.")
                : tr("common_gps_desc_enable", "Izinkan akses GPS sekali saja agar lokasi kerja Anda langsung aktif otomatis setiap kali membuka aplikasi.")}
            </p>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={gpsActivating}
                onClick={() => activateLiveGpsNow()}
                className="btn-accent inline-flex h-8 items-center gap-1.5 px-3.5 text-xs font-bold disabled:opacity-60 cursor-pointer"
                data-testid="gps-prompt-activate-btn"
              >
                {gpsActivating ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Navigation size={13} />
                )}
                <span>
                  {gpsActivating
                    ? tr("common_gps_detecting", "Mendeteksi GPS...")
                    : isDenied
                    ? tr("common_gps_retry", "Coba Lagi")
                    : tr("common_gps_activate_now", "Aktifkan GPS Sekarang")}
                </span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="inline-flex h-8 items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-surface px-3 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
                data-testid="gps-prompt-later-btn"
              >
                {tr("common_gps_later", "Nanti")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
