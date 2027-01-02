import { useState } from "react";
import { Download, Smartphone, Share, PlusSquare, CheckCircle2, WifiOff, X, ExternalLink } from "lucide-react";
import { usePWAInstall, useOnlineStatus } from "../hooks/usePWAInstall";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";

export function PWAInstallButton({ variant = "default", compact = false }) {
  const { t } = useApp() || {};
  const tr = t || ((_k, fb) => fb || _k);
  const { canNativeInstall, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const fullTabUrl = typeof window !== "undefined" ? window.location.href : "/";

  if (isInstalled) {
    if (variant === "card") {
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5">
          <CheckCircle2 size={20} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-ink">{tr("pwa_installed_title", "Aplikasi PWA Terpasang")}</p>
            <p className="text-[11px] text-sub">{tr("pwa_installed_desc", "ASLI berjalan dalam mode aplikasi mandiri.")}</p>
          </div>
        </div>
      );
    }
    return null;
  }

  const handleInstallClick = async () => {
    if (canNativeInstall) {
      const accepted = await install();
      if (accepted) {
        toast.success(tr("pwa_install_success", "Aplikasi aslispace berhasil dipasang ke perangkat Anda!"));
        return;
      }
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === "mobile-header" ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className="inline-flex h-8 items-center gap-1 rounded-full bg-brand px-3 text-[11px] font-bold text-white shadow-xs active:scale-95 transition-transform shrink-0"
          aria-label={tr("pwa_install_aria", "Pasang Aplikasi PWA")}
          data-testid="pwa-install-mobile-btn"
        >
          <Download size={13} />
          <span>{tr("pwa_install_short", "Pasang")}</span>
        </button>
      ) : variant === "sidebar" ? (
        <button
          type="button"
          onClick={handleInstallClick}
          title={tr("pwa_guide_title", "Install Aplikasi aslispace")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-brand/30 bg-brand/10 text-brand hover:bg-brand hover:text-white transition-colors font-semibold text-[11px] ${
            compact ? "h-8 w-8 p-0 mx-auto" : "h-8 flex-1 min-w-0 px-2.5"
          }`}
          data-testid="pwa-install-sidebar-btn"
        >
          <Download size={13} className="shrink-0" />
          {!compact && <span className="truncate">{tr("pwa_install_sidebar", "Pasang PWA")}</span>}
        </button>
      ) : variant === "card" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-surface2/60 p-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-xs">
              <Smartphone size={19} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-ink">{tr("pwa_card_title", "Pasang ASLI di Layar Utama")}</p>
              <p className="text-[11px] text-sub">{tr("pwa_card_desc", "Akses lebih cepat, layar penuh, dan dukungan offline.")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-white shadow-xs hover:opacity-95 active:scale-95 transition-all shrink-0"
            data-testid="pwa-install-card-btn"
          >
            <Download size={14} />
            <span>{tr("pwa_install_btn", "Pasang Aplikasi")}</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-xs hover:opacity-95 active:scale-95 transition-all shrink-0"
          data-testid="pwa-install-btn"
        >
          <Download size={15} />
          <span>{isIOS ? tr("pwa_install_ios_btn", "Pasang di iOS") : tr("pwa_install_btn", "Pasang Aplikasi")}</span>
        </button>
      )}

      <Dialog open={showGuide} onOpenChange={setShowGuide}>
        <DialogContent className="max-w-sm rounded-3xl bg-surface p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-base font-bold text-ink">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white">
                <Smartphone size={18} />
              </div>
              <span>{tr("pwa_guide_title", "Install Aplikasi aslispace")}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="mt-2 space-y-4 text-sm">
            <p className="text-xs text-sub leading-relaxed">
              {tr("pwa_guide_desc", "Pasang aslispace langsung di perangkat Anda untuk pengalaman layar penuh, akses instan, dan dukungan offline.")}
            </p>

            {isInIframe && (
              <div className="space-y-2.5 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 p-3.5">
                <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                  {tr("pwa_iframe_title", "Sedang dibuka di mode pratinjau")}
                </p>
                <p className="text-[11px] text-amber-700 dark:text-amber-200/90 leading-relaxed">
                  {tr("pwa_iframe_desc", "Browser tidak mengizinkan instalasi PWA dari dalam pratinjau. Buka aplikasi di tab browser penuh agar tombol Install muncul otomatis.")}
                </p>
                <a
                  href={fullTabUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-brand px-3.5 text-xs font-bold text-white shadow-xs hover:opacity-95"
                  data-testid="pwa-open-new-tab-link"
                >
                  <ExternalLink size={14} />
                  <span>{tr("pwa_open_tab_btn", "Buka di Tab Browser Penuh")}</span>
                </a>
              </div>
            )}

            {isIOS ? (
              <div className="space-y-2.5 rounded-2xl border bg-surface2/60 p-3.5">
                <p className="text-xs font-bold text-ink">{tr("pwa_guide_ios_title", "Panduan untuk iPhone / iPad:")}</p>
                <div className="flex items-start gap-2.5 text-xs text-sub">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">1</span>
                  <p>{tr("pwa_guide_ios_step1_prefix", "Ketuk ikon")} <strong>{tr("pwa_guide_ios_step1_bold", "Bagikan")}</strong> <Share size={13} className="inline text-brand mx-0.5" /> {tr("pwa_guide_ios_step1_suffix", "di bilah bawah Safari.")}</p>
                </div>
                <div className="flex items-start gap-2.5 text-xs text-sub">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">2</span>
                  <p>{tr("pwa_guide_ios_step2_prefix", "Gulir ke bawah dan pilih")} <strong>{tr("pwa_guide_ios_step2_bold", "Tambah ke Layar Utama")}</strong> <PlusSquare size={13} className="inline text-brand mx-0.5" />.</p>
                </div>
                <div className="flex items-start gap-2.5 text-xs text-sub">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">3</span>
                  <p>{tr("pwa_guide_ios_step3_prefix", "Ketuk")} <strong>{tr("pwa_guide_ios_step3_bold", "Tambah")}</strong> {tr("pwa_guide_ios_step3_suffix", "di pojok kanan atas.")}</p>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 rounded-2xl border bg-surface2/60 p-3.5">
                <p className="text-xs font-bold text-ink">{tr("pwa_guide_other_title", "Panduan untuk Android / Chrome / Edge Desktop:")}</p>
                <div className="flex items-start gap-2.5 text-xs text-sub">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">1</span>
                  <p>{tr("pwa_guide_other_step1", "Pastikan aplikasi dibuka langsung di tab Chrome atau Edge.")}</p>
                </div>
                <div className="flex items-start gap-2.5 text-xs text-sub">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">2</span>
                  <p>{tr("pwa_guide_other_step2_prefix", "Klik ikon")} <strong>{tr("pwa_guide_other_step2_bold", "Install App")}</strong> {tr("pwa_guide_other_step2_suffix", "di kanan kolom URL bar browser, atau buka menu browser.")}</p>
                </div>
                <div className="flex items-start gap-2.5 text-xs text-sub">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">3</span>
                  <p>{tr("pwa_guide_other_step3_prefix", "Pilih")} <strong>{tr("pwa_guide_other_step3_bold", "Install Aplikasi / Tambahkan ke Layar Utama")}</strong>.</p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="h-10 w-full rounded-full bg-brand text-xs font-bold text-white shadow-xs hover:opacity-95"
              data-testid="pwa-guide-close-btn"
            >
              {tr("pwa_guide_ok_btn", "Mengerti")}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function OfflineIndicator() {
  const { t } = useApp() || {};
  const tr = t || ((_k, fb) => fb || _k);
  const isOnline = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);

  if (isOnline || dismissed) return null;

  return (
    <div
      className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-4 left-3 right-3 md:left-4 md:right-auto z-50 flex items-center justify-between gap-3 rounded-2xl bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
      data-testid="offline-indicator"
    >
      <div className="flex items-center gap-2">
        <WifiOff size={15} className="shrink-0" />
        <span>{tr("pwa_offline_banner", "Mode Offline — Menggunakan data tersimpan.")}</span>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="rounded-lg p-1 hover:bg-white/20"
        aria-label={tr("common_close", "Tutup")}
      >
        <X size={14} />
      </button>
    </div>
  );
}
