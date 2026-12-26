import { useEffect, useRef, useState } from "react";
import { Music2, Sparkles, Volume2, VolumeX } from "lucide-react";
import {
  getQuizAudioSettings,
  playQuizSfx,
  subscribeQuizAudio,
  unlockQuizAudio,
  updateQuizAudioSettings,
} from "./liveQuizAudio";

export default function LiveQuizAudioControl({ variant = "surface", compact = false }) {
  const [open, setOpen] = useState(false);
  const [audio, setAudio] = useState(() => getQuizAudioSettings());
  const wrapRef = useRef(null);

  useEffect(() => {
    const unsub = subscribeQuizAudio(setAudio);
    const unlockOnce = () => unlockQuizAudio();
    window.addEventListener("pointerdown", unlockOnce, { passive: true });
    window.addEventListener("keydown", unlockOnce, { passive: true });
    return () => {
      unsub();
      window.removeEventListener("pointerdown", unlockOnce);
      window.removeEventListener("keydown", unlockOnce);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [open]);

  const anyActive = (audio.bgmEnabled && audio.bgmVolume > 0) || (audio.sfxEnabled && audio.sfxVolume > 0);
  const bgmPlaying = audio.bgmEnabled && audio.bgmVolume > 0 && Boolean(audio.activeMood);

  const btnCls =
    variant === "brand"
      ? "inline-flex h-10 items-center gap-2 rounded-xl bg-white/15 px-3 text-xs font-bold text-white backdrop-blur-xs transition-colors hover:bg-white/25 cursor-pointer"
      : "inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface2 cursor-pointer";

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          unlockQuizAudio();
          setOpen((v) => !v);
        }}
        className={btnCls}
        aria-label="Pengaturan Musik & Efek Suara"
        title="Atur Volume Musik & Efek Suara"
        data-testid="live-quiz-audio-mixer-btn"
      >
        {anyActive ? (
          bgmPlaying ? (
            <span className="inline-flex h-4 items-end gap-[2px] px-0.5" aria-hidden="true">
              <span className="lq-eq-bar w-[3px] rounded-full bg-current" style={{ animationDelay: "0ms" }} />
              <span className="lq-eq-bar w-[3px] rounded-full bg-current" style={{ animationDelay: "160ms" }} />
              <span className="lq-eq-bar w-[3px] rounded-full bg-current" style={{ animationDelay: "310ms" }} />
            </span>
          ) : (
            <Volume2 size={15} />
          )
        ) : (
          <VolumeX size={15} />
        )}
        {!compact && (
          <span className="hidden sm:inline whitespace-nowrap">
            {anyActive ? "Audio" : "Senyap"}
          </span>
        )}
      </button>

      {open && (
        <div
          className="animate-popover-enter absolute right-0 top-12 z-[160] w-72 rounded-2xl border border-border bg-surface p-4 text-ink shadow-2xl"
          data-testid="live-quiz-audio-mixer-popover"
        >
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-bold text-ink">Musik &amp; Efek Suara</p>
            <button
              type="button"
              onClick={() => {
                const next = !anyActive;
                updateQuizAudioSettings({ bgmEnabled: next, sfxEnabled: next });
                if (next) playQuizSfx("click", true);
              }}
              className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
            >
              {anyActive ? "Senyapkan Semua" : "Aktifkan Semua"}
            </button>
          </div>

          <div className="space-y-4">
            {/* Background Music Volume */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    unlockQuizAudio();
                    updateQuizAudioSettings({ bgmEnabled: !audio.bgmEnabled });
                  }}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer"
                >
                  <Music2 size={14} className={audio.bgmEnabled ? "text-brand" : "text-sub"} />
                  <span>Musik Latar</span>
                </button>
                <span className="text-xs font-bold tabular-nums text-sub">
                  {audio.bgmEnabled ? `${Math.round(audio.bgmVolume * 100)}%` : "Mati"}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={audio.bgmEnabled ? Math.round(audio.bgmVolume * 100) : 0}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  unlockQuizAudio();
                  updateQuizAudioSettings({
                    bgmEnabled: pct > 0,
                    bgmVolume: pct / 100,
                  });
                }}
                aria-label="Volume Musik Latar"
                data-testid="live-quiz-bgm-slider"
                className="h-2 w-full cursor-pointer appearance-none rounded-full bg-surface2 accent-[var(--brand)]"
              />
            </div>

            {/* Sound Effects Volume */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    unlockQuizAudio();
                    const next = !audio.sfxEnabled;
                    updateQuizAudioSettings({ sfxEnabled: next });
                    if (next) playQuizSfx("click", true);
                  }}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer"
                >
                  <Sparkles size={14} className={audio.sfxEnabled ? "text-amber-500" : "text-sub"} />
                  <span>Efek Suara</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      unlockQuizAudio();
                      playQuizSfx("correct", true);
                    }}
                    className="text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                  >
                    Tes
                  </button>
                  <span className="text-xs font-bold tabular-nums text-sub">
                    {audio.sfxEnabled ? `${Math.round(audio.sfxVolume * 100)}%` : "Mati"}
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={audio.sfxEnabled ? Math.round(audio.sfxVolume * 100) : 0}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  unlockQuizAudio();
                  updateQuizAudioSettings({
                    sfxEnabled: pct > 0,
                    sfxVolume: pct / 100,
                  });
                }}
                aria-label="Volume Efek Suara"
                data-testid="live-quiz-sfx-slider"
                className="h-2 w-full cursor-pointer appearance-none rounded-full bg-surface2 accent-[var(--brand)]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
