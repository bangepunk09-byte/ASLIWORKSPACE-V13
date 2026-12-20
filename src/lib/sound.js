// Web Audio API Synthesizer for high-fidelity UI sound effects without external network dependencies

let audioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export const isSoundEnabled = () => {
  if (typeof window === "undefined") return true;
  return localStorage.getItem("circle_sound_effects") !== "disabled";
};

export const setSoundEnabled = (enabled) => {
  if (typeof window === "undefined") return;
  localStorage.setItem("circle_sound_effects", enabled ? "enabled" : "disabled");
};

export const NOTIFICATION_SOUND_PRESETS = [
  { id: "bbm", name: "BBM Classic Chime", desc: "3-nada kristal klasik BlackBerry Messenger" },
  { id: "marimba", name: "Elegant Marimba", desc: "Ketukan marimba hangat 2-nada" },
  { id: "crystal", name: "Crystal Bell", desc: "Lonceng kaca jernih & modern" },
  { id: "chime_up", name: "Harmony Triad", desc: "Akord naik 3-nada lembut" },
  { id: "double_pop", name: "Modern Double Pop", desc: "Ketukan pop ganda ringan" },
  { id: "laser_ping", name: "Digital Sonar Ping", desc: "Nada ping futuristik & tegas" },
  { id: "cash_register", name: "Mesin Kasir (Ka-Ching!)", desc: "Dentingan laci & lonceng mesin kasir klasik" },
];

export const DEFAULT_WS_SOUND_CONFIG = {
  message_preset: "bbm",
  message_custom_file_id: "",
  message_custom_name: "",
  notif_preset: "marimba",
  notif_custom_file_id: "",
  notif_custom_name: "",
  volume: 100,
};

let cachedWsSoundConfig = null;

export function getWorkspaceSoundConfig() {
  if (cachedWsSoundConfig) return cachedWsSoundConfig;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("circle_ws_sound_config");
      if (raw) {
        cachedWsSoundConfig = { ...DEFAULT_WS_SOUND_CONFIG, ...JSON.parse(raw) };
        return cachedWsSoundConfig;
      }
    } catch {}
  }
  return DEFAULT_WS_SOUND_CONFIG;
}

export function setWorkspaceSoundConfig(cfg) {
  if (!cfg || typeof cfg !== "object") return;
  cachedWsSoundConfig = { ...DEFAULT_WS_SOUND_CONFIG, ...cfg };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("circle_ws_sound_config", JSON.stringify(cachedWsSoundConfig));
    } catch {}
  }
}

const audioElementCache = new Map();

function playCustomAudioFile(fileId, volumeScale = 1, onFallback) {
  if (typeof window === "undefined" || !fileId) {
    onFallback?.();
    return;
  }
  try {
    const src = fileId.startsWith("http") || fileId.startsWith("/") || fileId.startsWith("data:")
      ? fileId
      : `/api/files/${fileId}`;
    let audio = audioElementCache.get(src);
    if (!audio) {
      audio = new Audio(src);
      audio.preload = "auto";
      audioElementCache.set(src, audio);
    }
    audio.volume = Math.max(0.05, Math.min(1, Number(volumeScale) || 1));
    audio.currentTime = 0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        onFallback?.();
      });
    }
  } catch {
    onFallback?.();
  }
}

function playSynthNotifPreset(ctx, now, presetId = "bbm", vol = 1) {
  const v = Math.max(0.1, Math.min(1.5, Number(vol) || 1));
  switch (presetId) {
    case "marimba": {
      [659.25, 987.77].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.16 * v, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.36);
      });
      break;
    }
    case "crystal": {
      [1174.66, 1760.0].forEach((freq, idx) => {
        const t0 = now + idx * 0.075;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.17 * v, t0 + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.42);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.44);
      });
      break;
    }
    case "chime_up": {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const t0 = now + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.14 * v, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.32);
      });
      break;
    }
    case "double_pop": {
      [0, 0.095].forEach((delay, idx) => {
        const t0 = now + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(idx === 0 ? 480 : 640, t0);
        osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 780 : 980, t0 + 0.065);
        gain.gain.setValueAtTime(0.16 * v, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.095);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.1);
      });
      break;
    }
    case "laser_ping": {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1480, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);
      osc.frequency.setValueAtTime(1320, now + 0.12);
      gain.gain.setValueAtTime(0.16 * v, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
      break;
    }
    case "bbm":
    default: {
      const notes = [
        { freq: 1046.5, delay: 0.0, dur: 0.14, gain: 0.15 * v },   // C6
        { freq: 1318.51, delay: 0.082, dur: 0.16, gain: 0.16 * v }, // E6
        { freq: 1567.98, delay: 0.165, dur: 0.34, gain: 0.18 * v }, // G6
      ];
      notes.forEach(({ freq, delay, dur, gain: peak }) => {
        const t0 = now + delay;
        const osc1 = ctx.createOscillator();
        const g1 = ctx.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(freq, t0);
        g1.gain.setValueAtTime(0.001, t0);
        g1.gain.linearRampToValueAtTime(peak, t0 + 0.004);
        g1.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
        osc1.connect(g1);
        g1.connect(ctx.destination);
        osc1.start(t0);
        osc1.stop(t0 + dur + 0.02);

        const osc2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(freq * 2.003, t0);
        g2.gain.setValueAtTime(0.001, t0);
        g2.gain.linearRampToValueAtTime(peak * 0.28, t0 + 0.003);
        g2.gain.exponentialRampToValueAtTime(0.0008, t0 + Math.min(0.11, dur * 0.65));
        osc2.connect(g2);
        g2.connect(ctx.destination);
        osc2.start(t0);
        osc2.stop(t0 + Math.min(0.13, dur * 0.7));

        const osc3 = ctx.createOscillator();
        const g3 = ctx.createGain();
        osc3.type = "triangle";
        osc3.frequency.setValueAtTime(freq * 3, t0);
        g3.gain.setValueAtTime(peak * 0.14, t0);
        g3.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.024);
        osc3.connect(g3);
        g3.connect(ctx.destination);
        osc3.start(t0);
        osc3.stop(t0 + 0.028);
      });
      break;
    }

    case "cash_register": {
      playCashRegisterChime(ctx, now, v);
      break;
    }
  }
}

function playCashRegisterChime(ctx, now, volScale = 1) {
  const v = Math.max(0.2, Math.min(1.25, Number(volScale) || 1));

  // 1. "Ka-" mechanical register key latch + metal drawer rail slide (0ms - 95ms)
  playNoiseBurst(ctx, now, 0.045, 2500, 3.2, 0.24 * v);
  playTone(ctx, { type: "triangle", freq: 210, endFreq: 86, start: now, dur: 0.075, peak: 0.22 * v });
  playNoiseBurst(ctx, now + 0.038, 0.055, 3800, 3.8, 0.2 * v);
  playNoiseBurst(ctx, now + 0.076, 0.048, 5400, 4.6, 0.17 * v);

  // 2. "-CHING!" brass cash-register bell strike & shimmering metallic overtones (110ms+)
  const bellStart = now + 0.11;
  // Crisp striker hammer impact
  playNoiseBurst(ctx, bellStart, 0.018, 6900, 2.4, 0.22 * v);

  // Fundamental B6 (1975.53 Hz) + shimmer pair + harmonic fifth E7 (2637.02 Hz) + brass inharmonic partials
  const bellPartials = [
    { freq: 1975.53, dur: 0.78, peak: 0.22 * v, type: "sine" },
    { freq: 1983.0, dur: 0.68, peak: 0.12 * v, type: "sine" },
    { freq: 2637.02, dur: 0.62, peak: 0.17 * v, type: "sine" },
    { freq: 3951.07, dur: 0.44, peak: 0.1 * v, type: "sine" },
    { freq: 5444.0, dur: 0.32, peak: 0.065 * v, type: "triangle" },
  ];
  bellPartials.forEach((p) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(p.freq, bellStart);
    gain.gain.setValueAtTime(0.0008, bellStart);
    gain.gain.linearRampToValueAtTime(p.peak, bellStart + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0008, bellStart + p.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(bellStart);
    osc.stop(bellStart + p.dur + 0.03);
  });

  // 3. Subtle coin clink sparkle tail inside cash drawer (190ms & 255ms)
  playTone(ctx, { type: "sine", freq: 4186.0, endFreq: 4220.0, start: bellStart + 0.08, dur: 0.11, peak: 0.055 * v });
  playTone(ctx, { type: "sine", freq: 5274.0, endFreq: 5210.0, start: bellStart + 0.145, dur: 0.1, peak: 0.042 * v });
}

export function playSoundPreview(presetId = "bbm", { customFileId = "", volume = 100 } = {}) {
  const volScale = Math.max(0.1, Math.min(1, (Number(volume) || 100) / 100));
  if (presetId === "custom" && customFileId) {
    playCustomAudioFile(customFileId, volScale, () => {
      const ctx = getAudioContext();
      if (ctx) playSynthNotifPreset(ctx, ctx.currentTime, "bbm", volScale);
    });
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) return;
  playSynthNotifPreset(ctx, ctx.currentTime, presetId, volScale);
}

let lastBbmSoundAt = 0;

export function playSound(type = "click") {
  if (!isSoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const wsCfg = getWorkspaceSoundConfig();
    const volScale = Math.max(0.1, Math.min(1, (Number(wsCfg.volume) || 100) / 100));

    switch (type) {
      case "bbm":
      case "message_notif": {
        const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (nowMs - lastBbmSoundAt < 350) return;
        lastBbmSoundAt = nowMs;

        const msgPreset = wsCfg.message_preset || "bbm";
        if (msgPreset === "custom" && wsCfg.message_custom_file_id) {
          playCustomAudioFile(wsCfg.message_custom_file_id, volScale, () => {
            playSynthNotifPreset(ctx, ctx.currentTime, "bbm", volScale);
          });
          return;
        }
        playSynthNotifPreset(ctx, now, msgPreset, volScale);
        break;
      }

      case "message": {
        // Warm dual-tone pop
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, now); // D5
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.08); // A5
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      }

      case "task_done": {
        // Triumphant ascending triad chord (C5 - E5 - G5)
        [523.25, 659.25, 783.99].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + idx * 0.06);
          gain.gain.setValueAtTime(0.12, now + idx * 0.06);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.3);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.06);
          osc.stop(now + idx * 0.06 + 0.32);
        });
        break;
      }

      case "task_create": {
        // Crisp bubble pop
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.07);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.11);
        break;
      }

      case "cash_register":
      case "booking_new": {
        playCashRegisterChime(ctx, now, volScale);
        break;
      }

      case "notification": {
        const notifPreset = wsCfg.notif_preset || "marimba";
        if (notifPreset === "custom" && wsCfg.notif_custom_file_id) {
          playCustomAudioFile(wsCfg.notif_custom_file_id, volScale, () => {
            playSynthNotifPreset(ctx, ctx.currentTime, "marimba", volScale);
          });
          return;
        }
        playSynthNotifPreset(ctx, now, notifPreset, volScale);
        break;
      }

      case "meeting": {
        // Soft bell harmony for calendar & schedule
        [440, 554.37, 659.25].forEach((freq) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.42);
        });
        break;
      }

      case "post": {
        // Smooth uplifting pop + warm harmonic chime when publishing a post
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(523.25, now); // C5
        osc1.frequency.exponentialRampToValueAtTime(783.99, now + 0.09); // G5
        gain1.gain.setValueAtTime(0.14, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc1.connect(gain1);
        gain1.connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.23);

        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = "triangle";
        osc2.frequency.setValueAtTime(1046.5, now + 0.055); // C6 soft sparkle
        gain2.gain.setValueAtTime(0.07, now + 0.055);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc2.connect(gain2);
        gain2.connect(ctx.destination);
        osc2.start(now + 0.055);
        osc2.stop(now + 0.27);
        break;
      }

      case "pop": {
        // Light bubbly pop for reactions, pins, tags, and quick toggles
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.055);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.09);
        break;
      }

      case "check": {
        // Crisp upward checkmark tick
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.exponentialRampToValueAtTime(987.77, now + 0.06);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      }

      case "uncheck": {
        // Soft downward tick when unchecking an item
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(380, now + 0.06);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      }

      case "tab": {
        // Ultra-light switch tick for navigation & tab changes
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.exponentialRampToValueAtTime(500, now + 0.032);
        gain.gain.setValueAtTime(0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.05);
        break;
      }

      case "trash":
      case "delete": {
        // Gentle low swoosh-thud for deleting items or chats
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.12);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      }

      case "archive": {
        // Warm settle tone for archiving/restoring items
        [493.88, 392.0].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + idx * 0.055);
          gain.gain.setValueAtTime(0.085, now + idx * 0.055);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.14);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.055);
          osc.stop(now + idx * 0.055 + 0.15);
        });
        break;
      }

      case "success": {
        // Pleasant two-note confirmation chime
        [587.33, 880].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + idx * 0.06);
          gain.gain.setValueAtTime(0.11, now + idx * 0.06);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.2);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.06);
          osc.stop(now + idx * 0.06 + 0.22);
        });
        break;
      }

      case "keyboard": {
        // Tactile mechanical keystroke click with subtle pitch variation
        const jitter = 0.94 + Math.random() * 0.12;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(920 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(240 * jitter, now + 0.024);
        gain.gain.setValueAtTime(0.055, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.032);
        break;
      }

      case "key_space": {
        // Deeper, fuller thock for Spacebar
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(165, now + 0.034);
        gain.gain.setValueAtTime(0.068, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.042);
        break;
      }

      case "key_enter": {
        // Crisp two-stage tactile return key click
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(290, now + 0.038);
        gain.gain.setValueAtTime(0.072, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.044);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.048);
        break;
      }

      case "key_delete": {
        // Soft low tap for Backspace/Delete
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(480, now);
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.026);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.034);
        break;
      }

      case "click":
      default: {
        // Subtle tactile UI tap
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.exponentialRampToValueAtTime(300, now + 0.04);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.06);
        break;
      }
    }
  } catch (err) {
    console.debug("Audio playback error:", err);
  }
}

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

const SILENT_KEYS = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "CapsLock",
  "Tab",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Insert",
  "ContextMenu",
  "NumLock",
  "ScrollLock",
  "Pause",
]);

let lastKeySoundAt = 0;

export function initKeyboardTypingSound() {
  if (typeof window === "undefined") return;
  if (window.__circleKeyboardSoundAttached) return;
  window.__circleKeyboardSoundAttached = true;

  window.addEventListener(
    "keydown",
    (e) => {
      if (!e || e.isComposing) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target;
      if (!target || typeof target !== "object") return;
      const tag = (target.tagName || "").toUpperCase();
      const isInput =
        tag === "INPUT" &&
        !NON_TEXT_INPUT_TYPES.has(String(target.type || "text").toLowerCase()) &&
        !target.readOnly &&
        !target.disabled;
      const isTextarea = tag === "TEXTAREA" && !target.readOnly && !target.disabled;
      const isEditable = Boolean(target.isContentEditable);

      if (!isInput && !isTextarea && !isEditable) return;

      const key = String(e.key || "");
      if (!key || SILENT_KEYS.has(key) || /^F\d{1,2}$/.test(key)) return;

      const nowMs = performance.now();
      if (nowMs - lastKeySoundAt < 22) return;
      lastKeySoundAt = nowMs;

      if (key === " " || e.code === "Space") {
        playSound("key_space");
      } else if (key === "Enter") {
        playSound("key_enter");
      } else if (key === "Backspace" || key === "Delete") {
        playSound("key_delete");
      } else if (key.length === 1) {
        playSound("keyboard");
      }
    },
    true
  );
}

if (typeof window !== "undefined") {
  initKeyboardTypingSound();
}

function playNoiseBurst(ctx, startTime, duration, freq, q, gainPeak) {
  const sampleRate = ctx.sampleRate || 44100;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frameCount, 1.8);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(freq, startTime);
  filter.Q.setValueAtTime(q, startTime);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainPeak, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(startTime);
  src.stop(startTime + duration + 0.01);
}

function playTone(ctx, { type = "sine", freq, endFreq, start, dur, peak = 0.14 }) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + dur * 0.85);
  }
  gain.gain.setValueAtTime(0.0008, start);
  gain.gain.linearRampToValueAtTime(peak, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

export function playReactionSound(emoji = "👍") {
  if (!isSoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const wsCfg = getWorkspaceSoundConfig();
    const vol = Math.max(0.25, Math.min(1.2, (Number(wsCfg?.volume ?? 100) || 100) / 100));
    const em = String(emoji || "👍").trim();

    if (em === "👍" || em === "👌" || em === "💪") {
      // Crisp upbeat double-pop + affirmative major fifth chime
      playTone(ctx, { type: "sine", freq: 520, endFreq: 860, start: now, dur: 0.09, peak: 0.16 * vol });
      playTone(ctx, { type: "triangle", freq: 783.99, start: now + 0.065, dur: 0.16, peak: 0.15 * vol });
      playTone(ctx, { type: "sine", freq: 1046.5, start: now + 0.12, dur: 0.24, peak: 0.16 * vol });
      return;
    }

    if (["❤️", "❤", "💖", "💗", "🥰", "😍", "💕", "💓", "💜", "💙", "🧡", "💚", "💛"].includes(em)) {
      // Warm melodic harp/bell love chord swell (F major 9 shimmer)
      const notes = [698.46, 880.0, 1046.5, 1396.91];
      notes.forEach((f, i) => {
        playTone(ctx, { type: "sine", freq: f, start: now + i * 0.055, dur: 0.36 - i * 0.03, peak: 0.13 * vol });
        playTone(ctx, { type: "triangle", freq: f * 2, start: now + i * 0.055, dur: 0.14, peak: 0.035 * vol });
      });
      return;
    }

    if (["😂", "🤣", "😄", "😆", "😁", "😀", "😊"].includes(em)) {
      // Playful bubbly giggle marimba hops
      const hops = [
        { f: 783.99, ef: 940, t: 0.0, d: 0.085 },
        { f: 987.77, ef: 1174, t: 0.075, d: 0.085 },
        { f: 1174.66, ef: 1396, t: 0.15, d: 0.09 },
        { f: 987.77, ef: 1244, t: 0.225, d: 0.085 },
        { f: 1318.51, ef: 1567.98, t: 0.295, d: 0.18 },
      ];
      hops.forEach((h) => {
        playTone(ctx, { type: "sine", freq: h.f, endFreq: h.ef, start: now + h.t, dur: h.d, peak: 0.14 * vol });
      });
      return;
    }

    if (["🎉", "🥳", "🎊", "✨", "🌟"].includes(em)) {
      // Festive party-popper POP + celebratory fanfare + high sparkle!
      playNoiseBurst(ctx, now, 0.095, 1800, 1.4, 0.26 * vol);
      playTone(ctx, { type: "sine", freq: 240, endFreq: 760, start: now, dur: 0.07, peak: 0.18 * vol });
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      fanfare.forEach((f, i) => {
        playTone(ctx, {
          type: i >= 4 ? "sine" : "triangle",
          freq: f,
          start: now + 0.055 + i * 0.048,
          dur: i === fanfare.length - 1 ? 0.36 : 0.18,
          peak: (i >= 4 ? 0.11 : 0.14) * vol,
        });
      });
      return;
    }

    if (["😮", "🤯", "😱", "😲", "😯"].includes(em)) {
      // Expressive surprised rising "woooah!" glide + bright sparkle peak
      playTone(ctx, { type: "sine", freq: 340, endFreq: 940, start: now, dur: 0.24, peak: 0.16 * vol });
      playTone(ctx, { type: "triangle", freq: 1174.66, start: now + 0.19, dur: 0.22, peak: 0.12 * vol });
      return;
    }

    if (["🙏", "🙌", "🤝", "🥹"].includes(em)) {
      // Serene resonant warm harmonic bell chord (D major shimmer)
      const chord = [587.33, 880.0, 1174.66, 1479.98];
      chord.forEach((f, i) => {
        playTone(ctx, { type: "sine", freq: f, start: now + i * 0.045, dur: 0.48, peak: (0.12 - i * 0.015) * vol });
      });
      return;
    }

    if (em === "👀" || em === "🤔") {
      // Playful curious sneaky pizzicato pluck
      playTone(ctx, { type: "triangle", freq: 659.25, endFreq: 698.46, start: now, dur: 0.08, peak: 0.15 * vol });
      playTone(ctx, { type: "triangle", freq: 932.33, endFreq: 987.77, start: now + 0.095, dur: 0.16, peak: 0.15 * vol });
      return;
    }

    if (em === "🔥" || em === "🚀") {
      // Energetic sizzling whoosh + punchy rising power chord
      playNoiseBurst(ctx, now, 0.18, 1200, 0.9, 0.18 * vol);
      [440, 659.25, 880, 1318.51].forEach((f, i) => {
        playTone(ctx, { type: "triangle", freq: f, endFreq: f * 1.06, start: now + i * 0.045, dur: 0.22, peak: 0.13 * vol });
      });
      return;
    }

    if (em === "👏") {
      // 3 crisp rhythmic mini-clap bursts + cheerful ding
      [0, 0.085, 0.17].forEach((t, i) => {
        playNoiseBurst(ctx, now + t, 0.065, 1650 + i * 220, 2.2, 0.22 * vol);
      });
      playTone(ctx, { type: "sine", freq: 1174.66, start: now + 0.21, dur: 0.22, peak: 0.12 * vol });
      return;
    }

    if (["💯", "✅", "⭐", "🤩", "🎯", "🏆"].includes(em)) {
      // Heroic upward sparkle run
      [523.25, 659.25, 783.99, 987.77, 1318.51].forEach((f, i) => {
        playTone(ctx, { type: "sine", freq: f, start: now + i * 0.042, dur: 0.22, peak: 0.13 * vol });
      });
      return;
    }

    // Deterministic festive pentatonic sparkle for any other emoji
    const code = em.codePointAt(0) || 128077;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const baseIdx = code % (pentatonic.length - 2);
    playTone(ctx, { type: "sine", freq: pentatonic[baseIdx], endFreq: pentatonic[baseIdx] * 1.15, start: now, dur: 0.1, peak: 0.14 * vol });
    playTone(ctx, { type: "triangle", freq: pentatonic[baseIdx + 1], start: now + 0.06, dur: 0.16, peak: 0.13 * vol });
    playTone(ctx, { type: "sine", freq: pentatonic[baseIdx + 2], start: now + 0.12, dur: 0.24, peak: 0.13 * vol });
  } catch {
    // ignore Web Audio autoplay restrictions
  }
}

/**
 * Swept bandpass-filtered pink/white noise burst for silky cinematic air whooshes.
 */
function playAirWhoosh(ctx, startTime, { duration = 0.24, startFreq = 320, endFreq = 2600, q = 1.6, peak = 0.2 } = {}) {
  const sampleRate = ctx.sampleRate || 44100;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);

  // Smooth bell-shaped noise envelope (zero clicks at start/end)
  let prev = 0;
  for (let i = 0; i < frameCount; i++) {
    const t = i / frameCount;
    const env = Math.sin(Math.PI * t) * Math.pow(1 - t * 0.25, 0.7);
    const white = Math.random() * 2 - 1;
    // Light low-pass smoothing for silky air texture
    prev = prev * 0.35 + white * 0.65;
    data[i] = prev * env;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.setValueAtTime(q, startTime);
  filter.frequency.setValueAtTime(Math.max(80, startFreq), startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), startTime + duration * 0.88);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0008, startTime);
  gain.gain.linearRampToValueAtTime(peak, startTime + duration * 0.32);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(startTime);
  src.stop(startTime + duration + 0.02);
}

/**
 * Studio-grade procedural sound effects exclusively for Qrapped (Quarterly Wrapped).
 * Effects:
 * - "open": Cinematic rising whoosh + warm major-9th shimmer + soft sub punch
 * - "whoosh_next": Crisp forward swipe whoosh + subtle airy harmonic rise
 * - "whoosh_prev": Soft reverse swipe whoosh + gentle downward tone
 * - "reveal_award": Airy whoosh into triumphant celebratory award fanfare
 * - "reveal_rank": Sports-broadcast hype whoosh + punchy rising stadium sting
 * - "reveal_finale": Wide cinematic whoosh + lush grand summary chord shimmer
 * - "pop_expand": Tactile glassy bubble pop for cards, rows & 16:9 hotspots
 * - "quarter_switch": Orbital swish + dual crystal chime
 * - "download_png": Crisp camera shutter click + cheerful save chime
 * - "close": Silky downward exit whoosh
 */
export function playQrappedSound(effect = "whoosh_next", { muted = false } = {}) {
  if (muted || !isSoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const wsCfg = getWorkspaceSoundConfig();
    const vol = Math.max(0.25, Math.min(1.15, (Number(wsCfg?.volume ?? 100) || 100) / 100));

    switch (effect) {
      case "open": {
        // Silky rising air whoosh + soft sub drop + sparkling major-9 chord
        playAirWhoosh(ctx, now, { duration: 0.34, startFreq: 260, endFreq: 2800, q: 1.4, peak: 0.24 * vol });
        playTone(ctx, { type: "sine", freq: 145, endFreq: 68, start: now, dur: 0.24, peak: 0.16 * vol });
        const shimmer = [523.25, 659.25, 783.99, 987.77, 1174.66]; // C5 E5 G5 B5 D6
        shimmer.forEach((f, idx) => {
          playTone(ctx, {
            type: idx >= 3 ? "sine" : "triangle",
            freq: f,
            start: now + 0.06 + idx * 0.048,
            dur: 0.42 - idx * 0.025,
            peak: (idx >= 3 ? 0.085 : 0.1) * vol,
          });
        });
        break;
      }

      case "whoosh_next": {
        // Energetic forward air whoosh + subtle upward synth tail
        playAirWhoosh(ctx, now, { duration: 0.22, startFreq: 360, endFreq: 2900, q: 1.75, peak: 0.24 * vol });
        playTone(ctx, { type: "sine", freq: 440, endFreq: 740, start: now + 0.03, dur: 0.13, peak: 0.075 * vol });
        playTone(ctx, { type: "triangle", freq: 880, endFreq: 1174.66, start: now + 0.075, dur: 0.11, peak: 0.045 * vol });
        break;
      }

      case "whoosh_prev": {
        // Reverse air whoosh sweeping high-to-low
        playAirWhoosh(ctx, now, { duration: 0.2, startFreq: 2400, endFreq: 340, q: 1.7, peak: 0.21 * vol });
        playTone(ctx, { type: "sine", freq: 660, endFreq: 415, start: now + 0.025, dur: 0.12, peak: 0.065 * vol });
        break;
      }

      case "reveal_award": {
        // Crisp whoosh + triumphant golden trophy fanfare + sparkle
        playAirWhoosh(ctx, now, { duration: 0.2, startFreq: 400, endFreq: 2700, q: 1.6, peak: 0.2 * vol });
        const fanfare = [
          { f: 523.25, t: 0.06, d: 0.22, p: 0.12, type: "triangle" }, // C5
          { f: 659.25, t: 0.12, d: 0.22, p: 0.12, type: "triangle" }, // E5
          { f: 783.99, t: 0.18, d: 0.26, p: 0.13, type: "triangle" }, // G5
          { f: 1046.5, t: 0.25, d: 0.48, p: 0.15, type: "sine" },     // C6
          { f: 1318.51, t: 0.29, d: 0.44, p: 0.1, type: "sine" },     // E6
          { f: 1567.98, t: 0.34, d: 0.36, p: 0.075, type: "sine" },   // G6 sparkle
        ];
        fanfare.forEach((n) => {
          playTone(ctx, { type: n.type, freq: n.f, start: now + n.t, dur: n.d, peak: n.p * vol });
        });
        break;
      }

      case "reveal_rank": {
        // Sports-broadcast hype swoosh + punchy rising stadium sting
        playAirWhoosh(ctx, now, { duration: 0.22, startFreq: 340, endFreq: 3100, q: 1.5, peak: 0.24 * vol });
        playTone(ctx, { type: "sine", freq: 160, endFreq: 72, start: now + 0.08, dur: 0.18, peak: 0.18 * vol });
        [587.33, 880.0, 1174.66].forEach((f, idx) => {
          playTone(ctx, {
            type: idx === 2 ? "sine" : "triangle",
            freq: f,
            endFreq: f * 1.015,
            start: now + 0.09 + idx * 0.06,
            dur: idx === 2 ? 0.42 : 0.22,
            peak: (idx === 2 ? 0.14 : 0.12) * vol,
          });
        });
        break;
      }

      case "reveal_finale": {
        // Lush cinematic wide whoosh + grand crystalline orbital reveal chord
        playAirWhoosh(ctx, now, { duration: 0.32, startFreq: 280, endFreq: 3200, q: 1.35, peak: 0.24 * vol });
        playTone(ctx, { type: "sine", freq: 174.61, endFreq: 87.31, start: now + 0.05, dur: 0.32, peak: 0.15 * vol });
        const finaleChord = [523.25, 659.25, 783.99, 987.77, 1318.51, 1567.98];
        finaleChord.forEach((f, idx) => {
          playTone(ctx, {
            type: idx >= 4 ? "sine" : "triangle",
            freq: f,
            start: now + 0.07 + idx * 0.05,
            dur: 0.56 - idx * 0.03,
            peak: (idx >= 4 ? 0.085 : 0.11) * vol,
          });
        });
        break;
      }

      case "pop_expand": {
        // Crisp glassy bubble pop for interactive hotspots, task rows & award cards
        playTone(ctx, { type: "sine", freq: 460, endFreq: 860, start: now, dur: 0.075, peak: 0.12 * vol });
        playTone(ctx, { type: "triangle", freq: 1174.66, start: now + 0.035, dur: 0.1, peak: 0.055 * vol });
        break;
      }

      case "quarter_switch": {
        // Crisp orbital swish + 2-note crystal bell
        playAirWhoosh(ctx, now, { duration: 0.18, startFreq: 520, endFreq: 2400, q: 1.9, peak: 0.18 * vol });
        playTone(ctx, { type: "sine", freq: 739.99, start: now + 0.05, dur: 0.16, peak: 0.1 * vol });
        playTone(ctx, { type: "sine", freq: 987.77, start: now + 0.11, dur: 0.24, peak: 0.11 * vol });
        break;
      }

      case "download_png": {
        // Crisp camera shutter snap + celebratory two-note save ding
        playNoiseBurst(ctx, now, 0.045, 4200, 1.8, 0.24 * vol);
        playTone(ctx, { type: "triangle", freq: 340, endFreq: 180, start: now, dur: 0.04, peak: 0.14 * vol });
        playTone(ctx, { type: "sine", freq: 880.0, start: now + 0.07, dur: 0.2, peak: 0.12 * vol });
        playTone(ctx, { type: "sine", freq: 1318.51, start: now + 0.13, dur: 0.34, peak: 0.14 * vol });
        break;
      }

      case "quiz_correct": {
        // Joyful arcade sparkle fanfare when guessing right
        playAirWhoosh(ctx, now, { duration: 0.16, startFreq: 480, endFreq: 2600, q: 1.7, peak: 0.18 * vol });
        [587.33, 739.99, 880.0, 1174.66].forEach((f, idx) => {
          playTone(ctx, {
            type: idx === 3 ? "sine" : "triangle",
            freq: f,
            start: now + 0.04 + idx * 0.052,
            dur: idx === 3 ? 0.36 : 0.18,
            peak: (idx === 3 ? 0.14 : 0.11) * vol,
          });
        });
        break;
      }

      case "quiz_reveal": {
        // Friendly playful reveal chime when answer opens
        playAirWhoosh(ctx, now, { duration: 0.16, startFreq: 420, endFreq: 2100, q: 1.6, peak: 0.16 * vol });
        playTone(ctx, { type: "sine", freq: 523.25, start: now + 0.04, dur: 0.16, peak: 0.1 * vol });
        playTone(ctx, { type: "triangle", freq: 783.99, start: now + 0.11, dur: 0.24, peak: 0.11 * vol });
        break;
      }

      case "resolution_save": {
        // Warm inspiring chord when saving next-quarter resolution
        [523.25, 659.25, 987.77, 1318.51].forEach((f, idx) => {
          playTone(ctx, {
            type: idx >= 2 ? "sine" : "triangle",
            freq: f,
            start: now + idx * 0.045,
            dur: 0.38,
            peak: (idx >= 2 ? 0.095 : 0.11) * vol,
          });
        });
        break;
      }

      case "close": {
        // Gentle downward exit whoosh
        playAirWhoosh(ctx, now, { duration: 0.18, startFreq: 1800, endFreq: 280, q: 1.5, peak: 0.16 * vol });
        playTone(ctx, { type: "sine", freq: 520, endFreq: 290, start: now + 0.02, dur: 0.12, peak: 0.06 * vol });
        break;
      }

      default: {
        playAirWhoosh(ctx, now, { duration: 0.2, startFreq: 380, endFreq: 2400, q: 1.7, peak: 0.2 * vol });
        break;
      }
    }
  } catch {
    // ignore Web Audio autoplay restrictions
  }
}



