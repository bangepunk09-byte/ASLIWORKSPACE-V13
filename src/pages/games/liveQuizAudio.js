// Dedicated Web Audio BGM & SFX engine for ASLISPACE LIVE QUIZ
// Zero external asset dependencies; persists independent BGM & SFX volume controls.

const STORAGE_KEY = "asli_live_quiz_audio_v1";

const DEFAULT_SETTINGS = {
  bgmEnabled: true,
  bgmVolume: 0.42, // 0..1
  sfxEnabled: true,
  sfxVolume: 0.78, // 0..1
};

let audioCtx = null;
let bgmMasterGain = null;
let sfxMasterGain = null;
let bgmTimer = null;
let activeMood = null; // "lobby" | "question" | "urgent" | "podium" | null
let stepIndex = 0;
let settings = loadSettings();
const listeners = new Set();

function clamp01(v, fallback = 0.5) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      bgmEnabled: parsed.bgmEnabled !== false,
      bgmVolume: clamp01(parsed.bgmVolume, DEFAULT_SETTINGS.bgmVolume),
      sfxEnabled: parsed.sfxEnabled !== false,
      sfxVolume: clamp01(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
  listeners.forEach((fn) => {
    try {
      fn({ ...settings, activeMood });
    } catch {}
  });
}

function ensureContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
    bgmMasterGain = audioCtx.createGain();
    sfxMasterGain = audioCtx.createGain();
    bgmMasterGain.gain.value = settings.bgmEnabled ? settings.bgmVolume * 0.34 : 0;
    sfxMasterGain.gain.value = settings.sfxEnabled ? settings.sfxVolume : 0;
    bgmMasterGain.connect(audioCtx.destination);
    sfxMasterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function syncGains() {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  if (bgmMasterGain) {
    const target = settings.bgmEnabled ? settings.bgmVolume * 0.34 : 0;
    bgmMasterGain.gain.cancelScheduledValues(now);
    bgmMasterGain.gain.setTargetAtTime(target, now, 0.06);
  }
  if (sfxMasterGain) {
    const target = settings.sfxEnabled ? settings.sfxVolume : 0;
    sfxMasterGain.gain.cancelScheduledValues(now);
    sfxMasterGain.gain.setTargetAtTime(target, now, 0.03);
  }
}

export function getQuizAudioSettings() {
  return { ...settings, activeMood };
}

export function subscribeQuizAudio(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function updateQuizAudioSettings(patch) {
  settings = {
    bgmEnabled: patch.bgmEnabled !== undefined ? Boolean(patch.bgmEnabled) : settings.bgmEnabled,
    bgmVolume: patch.bgmVolume !== undefined ? clamp01(patch.bgmVolume, settings.bgmVolume) : settings.bgmVolume,
    sfxEnabled: patch.sfxEnabled !== undefined ? Boolean(patch.sfxEnabled) : settings.sfxEnabled,
    sfxVolume: patch.sfxVolume !== undefined ? clamp01(patch.sfxVolume, settings.sfxVolume) : settings.sfxVolume,
  };
  if (settings.bgmEnabled && settings.bgmVolume > 0 && activeMood) {
    ensureContext();
    startLoopIfNeeded();
  } else if (!settings.bgmEnabled || settings.bgmVolume <= 0) {
    stopTimerOnly();
  }
  syncGains();
  saveSettings();
}

export function unlockQuizAudio() {
  const ctx = ensureContext();
  if (!ctx) return;
  syncGains();
  if (activeMood && settings.bgmEnabled && settings.bgmVolume > 0 && !bgmTimer) {
    startLoopIfNeeded();
  }
}

function playSynthNote(ctx, dest, freq, startOffset, duration, type = "triangle", gainPeak = 0.22, cutoff = 1800) {
  if (!freq || freq <= 0) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(cutoff, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(now);
  osc.stop(now + duration + 0.03);
}

function playPercussion(ctx, dest, kind, startOffset = 0) {
  const now = ctx.currentTime + startOffset;
  if (kind === "kick") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.14);
  } else if (kind === "kick_punch") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.12);
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.145);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.155);
  } else if (kind === "clap") {
    [0, 0.014].forEach((off, i) => {
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(i === 0 ? 1850 : 1450, now + off);
      bp.Q.setValueAtTime(0.95, now + off);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + off);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.18 : 0.14, now + off + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + off + (i === 0 ? 0.045 : 0.11));
      noise.connect(bp);
      bp.connect(gain);
      gain.connect(dest);
      noise.start(now + off);
      noise.stop(now + off + 0.13);
    });
  } else if (kind === "hat") {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(4200, now);
    filter.type = "highpass";
    filter.frequency.setValueAtTime(3200, now);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.04);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.05);
  } else if (kind === "hat_bright") {
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(6200, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.048);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    noise.start(now);
    noise.stop(now + 0.06);
  }
}

// Musical patterns (Hz)
const PATTERNS = {
  lobby: {
    stepMs: 260, // ~115 BPM eighth notes — upbeat & warm
    bass: [130.81, 0, 130.81, 0, 174.61, 0, 174.61, 0, 196.0, 0, 196.0, 0, 164.81, 0, 146.83, 0],
    lead: [523.25, 0, 659.25, 587.33, 523.25, 0, 440.0, 0, 587.33, 0, 659.25, 783.99, 659.25, 0, 587.33, 0],
    chords: [
      [261.63, 329.63, 392.0],
      [349.23, 440.0, 523.25],
      [392.0, 493.88, 587.33],
      [329.63, 392.0, 493.88],
    ],
  },
  question: {
    stepMs: 225, // ~133 BPM focused game-show drive
    bass: [146.83, 0, 146.83, 174.61, 196.0, 0, 174.61, 0, 130.81, 0, 130.81, 164.81, 196.0, 0, 146.83, 0],
    lead: [587.33, 440.0, 523.25, 587.33, 659.25, 587.33, 523.25, 440.0, 523.25, 392.0, 440.0, 523.25, 587.33, 523.25, 440.0, 0],
    chords: [
      [293.66, 349.23, 440.0],
      [392.0, 493.88, 587.33],
      [261.63, 329.63, 392.0],
      [293.66, 349.23, 440.0],
    ],
  },
  urgent: {
    stepMs: 175, // Fast exciting countdown pulse in last 5 seconds
    bass: [164.81, 164.81, 196.0, 164.81, 220.0, 196.0, 164.81, 146.83],
    lead: [659.25, 783.99, 880.0, 783.99, 987.77, 880.0, 783.99, 659.25],
    chords: [
      [329.63, 392.0, 493.88],
      [392.0, 493.88, 587.33],
    ],
  },
  podium: {
    stepMs: 196, // ~153 BPM energetic celebration anthem (4-on-the-floor!)
    bass: [
      130.81, 261.63, 130.81, 261.63,
      196.0, 392.0, 196.0, 392.0,
      220.0, 440.0, 220.0, 440.0,
      174.61, 349.23, 196.0, 392.0,
    ],
    lead: [
      523.25, 659.25, 783.99, 1046.5,
      987.77, 783.99, 659.25, 783.99,
      880.0, 1046.5, 1174.66, 1046.5,
      880.0, 783.99, 1046.5, 1318.51,
    ],
    chords: [
      [261.63, 329.63, 392.0, 523.25],
      [196.0, 246.94, 293.66, 392.0],
      [220.0, 261.63, 329.63, 440.0],
      [174.61, 220.0, 261.63, 349.23],
    ],
  },
};

function stopTimerOnly() {
  if (bgmTimer) {
    clearInterval(bgmTimer);
    bgmTimer = null;
  }
}

function tickBgmStep() {
  if (!activeMood || !settings.bgmEnabled || settings.bgmVolume <= 0) {
    stopTimerOnly();
    return;
  }
  const ctx = ensureContext();
  if (!ctx || !bgmMasterGain || ctx.state !== "running") return;

  const pat = PATTERNS[activeMood] || PATTERNS.lobby;
  const idx = stepIndex % pat.bass.length;
  const bassFreq = pat.bass[idx];
  const leadFreq = pat.lead[stepIndex % pat.lead.length];

  if (activeMood === "podium") {
    if (bassFreq) {
      playSynthNote(ctx, bgmMasterGain, bassFreq, 0, pat.stepMs / 980, "sawtooth", 0.22, 920);
      playSynthNote(ctx, bgmMasterGain, bassFreq / 2, 0, pat.stepMs / 950, "triangle", 0.24, 520);
    }
    if (leadFreq) {
      playSynthNote(ctx, bgmMasterGain, leadFreq, 0, pat.stepMs / 1020, "triangle", 0.19, 3200);
      if (idx % 2 === 0) {
        playSynthNote(ctx, bgmMasterGain, leadFreq * 1.0, 0, pat.stepMs / 1150, "sine", 0.11, 4000);
      }
    }
    // Driving four-on-the-floor kick on every quarter beat + crisp clap on backbeats
    if (idx % 2 === 0) {
      playPercussion(ctx, bgmMasterGain, "kick_punch", 0);
    } else {
      playPercussion(ctx, bgmMasterGain, "hat_bright", 0);
    }
    if (idx % 4 === 2) {
      playPercussion(ctx, bgmMasterGain, "clap", 0);
    }
    // Energetic chord stabs on downbeat and upbeat anticipation
    if (idx % 4 === 0 || idx % 4 === 3) {
      const chord = pat.chords[Math.floor(idx / 4) % pat.chords.length];
      const dur = idx % 4 === 0 ? (pat.stepMs * 2.2) / 1000 : (pat.stepMs * 0.9) / 1000;
      const peak = idx % 4 === 0 ? 0.085 : 0.055;
      chord.forEach((f) => playSynthNote(ctx, bgmMasterGain, f, 0, dur, "sawtooth", peak, 1650));
    }
  } else {
    if (bassFreq) {
      playSynthNote(ctx, bgmMasterGain, bassFreq, 0, pat.stepMs / 950, "triangle", 0.32, 750);
    }
    if (leadFreq) {
      playSynthNote(ctx, bgmMasterGain, leadFreq, 0, pat.stepMs / 1050, "sine", 0.16, 2200);
    }
    if (idx % 4 === 0) {
      const chord = pat.chords[Math.floor(idx / 4) % pat.chords.length];
      chord.forEach((f) => playSynthNote(ctx, bgmMasterGain, f, 0, (pat.stepMs * 3.4) / 1000, "triangle", 0.08, 1200));
      playPercussion(ctx, bgmMasterGain, "kick", 0);
    } else if (idx % 2 === 1) {
      playPercussion(ctx, bgmMasterGain, "hat", 0);
    }
  }

  stepIndex += 1;
}

function startLoopIfNeeded() {
  stopTimerOnly();
  if (!activeMood || !settings.bgmEnabled || settings.bgmVolume <= 0) return;
  const pat = PATTERNS[activeMood] || PATTERNS.lobby;
  tickBgmStep();
  bgmTimer = setInterval(tickBgmStep, pat.stepMs);
}

export function setQuizBgmMood(mood) {
  const next = mood || null;
  if (activeMood === next && (next === null || bgmTimer)) return;
  activeMood = next;
  stepIndex = 0;
  if (!next) {
    stopTimerOnly();
  } else if (settings.bgmEnabled && settings.bgmVolume > 0) {
    ensureContext();
    syncGains();
    startLoopIfNeeded();
  }
  listeners.forEach((fn) => {
    try {
      fn({ ...settings, activeMood });
    } catch {}
  });
}

export function stopQuizBgm() {
  activeMood = null;
  stopTimerOnly();
  listeners.forEach((fn) => {
    try {
      fn({ ...settings, activeMood });
    } catch {}
  });
}

let cachedNoiseBuffer = null;

function getNoiseBuffer(ctx) {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 1.2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

function playSnareHit(ctx, dest, startOffset, volume = 0.16, tight = true) {
  const now = ctx.currentTime + startOffset;
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const hp = ctx.createBiquadFilter();
  hp.type = "bandpass";
  hp.frequency.setValueAtTime(tight ? 2300 : 1850, now);
  hp.Q.setValueAtTime(1.1, now);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, now);
  nGain.gain.linearRampToValueAtTime(volume, now + 0.004);
  nGain.gain.exponentialRampToValueAtTime(0.0008, now + (tight ? 0.068 : 0.14));

  noise.connect(hp);
  hp.connect(nGain);
  nGain.connect(dest);
  noise.start(now);
  noise.stop(now + (tight ? 0.08 : 0.16));

  // Snare shell body tone
  const body = ctx.createOscillator();
  const bGain = ctx.createGain();
  body.type = "triangle";
  body.frequency.setValueAtTime(tight ? 205 : 185, now);
  body.frequency.exponentialRampToValueAtTime(115, now + 0.045);
  bGain.gain.setValueAtTime(volume * 0.42, now);
  bGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
  body.connect(bGain);
  bGain.connect(dest);
  body.start(now);
  body.stop(now + 0.06);
}

function playCymbalCrash(ctx, dest, startOffset = 0, volume = 0.22) {
  const now = ctx.currentTime + startOffset;
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.setValueAtTime(3400, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.95);

  noise.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  noise.start(now);
  noise.stop(now + 1.0);
}

export function playQuizSfx(kind = "join", forceEnabled = null) {
  const enabled = forceEnabled !== null ? Boolean(forceEnabled) : settings.sfxEnabled;
  if (!enabled || settings.sfxVolume <= 0) return;
  try {
    const ctx = ensureContext();
    if (!ctx || !sfxMasterGain) return;
    syncGains();

    const tone = (freq, start, dur, type = "sine", peak = 0.18) => {
      playSynthNote(ctx, sfxMasterGain, freq, start, dur, type, peak, 3600);
    };

    if (kind === "join") {
      tone(587.33, 0, 0.09, "triangle", 0.2);
      tone(880.0, 0.075, 0.16, "triangle", 0.22);
    } else if (kind === "click") {
      tone(660, 0, 0.055, "sine", 0.15);
    } else if (kind === "lock") {
      tone(523.25, 0, 0.07, "triangle", 0.18);
      tone(783.99, 0.055, 0.1, "triangle", 0.2);
    } else if (kind === "start") {
      tone(440, 0, 0.1, "triangle", 0.22);
      tone(554.37, 0.09, 0.1, "triangle", 0.22);
      tone(659.25, 0.18, 0.12, "triangle", 0.24);
      tone(880, 0.28, 0.24, "triangle", 0.26);
    } else if (kind === "tick") {
      tone(980, 0, 0.05, "square", 0.08);
    } else if (kind === "reveal") {
      tone(523.25, 0, 0.08, "triangle", 0.16);
      tone(659.25, 0.07, 0.09, "triangle", 0.18);
      tone(783.99, 0.14, 0.16, "triangle", 0.2);
    } else if (kind === "correct") {
      // Celebratory sparkle pop + rising major-7th arpeggio + bright shimmer tail
      playPercussion(ctx, sfxMasterGain, "kick", 0);
      tone(523.25, 0, 0.1, "triangle", 0.24);
      tone(659.25, 0.055, 0.12, "triangle", 0.24);
      tone(783.99, 0.11, 0.14, "triangle", 0.26);
      tone(987.77, 0.17, 0.16, "triangle", 0.24);
      tone(1046.5, 0.22, 0.34, "triangle", 0.3);
      tone(1318.51, 0.26, 0.32, "sine", 0.22);
      tone(1567.98, 0.32, 0.38, "sine", 0.18);
      tone(2093.0, 0.38, 0.32, "sine", 0.12);
    } else if (kind === "streak") {
      // Extra energetic sparkle flourish for answer streaks >= 2
      const run = [1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0];
      run.forEach((freq, i) => {
        tone(freq, i * 0.045, 0.18 + (i === run.length - 1 ? 0.24 : 0), "sine", 0.16 + i * 0.012);
      });
    } else if (kind === "wrong") {
      // Playful descending cartoon wah-wah trombone glide + soft low thump
      playPercussion(ctx, sfxMasterGain, "kick", 0);
      const slide = (startFreq, endFreq, startOffset, dur, peak = 0.17) => {
        const t0 = ctx.currentTime + startOffset;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(startFreq, t0);
        osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(1100, t0);
        filter.frequency.exponentialRampToValueAtTime(340, t0 + dur);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(sfxMasterGain);
        osc.start(t0);
        osc.stop(t0 + dur + 0.04);
      };
      slide(311.13, 277.18, 0, 0.18, 0.16);
      slide(277.18, 246.94, 0.19, 0.19, 0.15);
      slide(233.08, 174.61, 0.39, 0.34, 0.14);
      tone(110.0, 0.39, 0.28, "triangle", 0.14);
    } else if (kind === "drumroll") {
      // Suspenseful 3.6s accelerating snare drum roll crescendo
      let t = 0;
      const totalDur = 3.6;
      let hitIdx = 0;
      while (t < totalDur) {
        const progress = t / totalDur;
        const interval = 0.088 - progress * 0.038; // speeds up from 88ms to 50ms
        const accent = hitIdx % 4 === 0 ? 1.18 : 0.85;
        const vol = (0.045 + progress * progress * 0.24) * accent;
        playSnareHit(ctx, sfxMasterGain, t, Math.min(0.32, vol), true);
        t += interval;
        hitIdx += 1;
      }
    } else if (kind === "drumroll_short") {
      // Shorter 1.8s snare roll when fewer players are on podium
      let t = 0;
      const totalDur = 1.8;
      let hitIdx = 0;
      while (t < totalDur) {
        const progress = t / totalDur;
        const interval = 0.08 - progress * 0.03;
        const accent = hitIdx % 4 === 0 ? 1.16 : 0.86;
        const vol = (0.055 + progress * progress * 0.22) * accent;
        playSnareHit(ctx, sfxMasterGain, t, Math.min(0.3, vol), true);
        t += interval;
        hitIdx += 1;
      }
    } else if (kind === "podium_step") {
      // Crisp snare rim + rising chime for #3 / #2 reveal
      playSnareHit(ctx, sfxMasterGain, 0, 0.22, false);
      tone(440, 0.02, 0.14, "triangle", 0.2);
      tone(659.25, 0.08, 0.2, "triangle", 0.22);
    } else if (kind === "fanfare") {
      // Grand champion reveal: cymbal crash + snare punch + bright brass-like fanfare chord
      playSnareHit(ctx, sfxMasterGain, 0, 0.28, false);
      playCymbalCrash(ctx, sfxMasterGain, 0.02, 0.22);
      tone(523.25, 0, 0.16, "triangle", 0.25);
      tone(659.25, 0.11, 0.16, "triangle", 0.25);
      tone(783.99, 0.22, 0.18, "triangle", 0.28);
      tone(1046.5, 0.34, 0.55, "triangle", 0.32);
      tone(783.99, 0.34, 0.52, "sine", 0.18);
      tone(523.25, 0.34, 0.5, "sine", 0.16);
    } else if (kind === "powerup") {
      // Punchy dual synth shimmer + warm bass swell for 2x Points activation
      playPercussion(ctx, sfxMasterGain, "kick", 0);
      tone(293.66, 0, 0.28, "triangle", 0.22);
      tone(587.33, 0, 0.1, "triangle", 0.24);
      tone(880, 0.055, 0.12, "triangle", 0.26);
      tone(1174.66, 0.11, 0.18, "triangle", 0.28);
      tone(1567.98, 0.17, 0.28, "sine", 0.24);
      tone(2349.32, 0.22, 0.3, "sine", 0.15);
    } else if (kind === "fifty_fifty") {
      // Crisp double-pop swoosh for eliminating wrong options
      tone(720, 0, 0.06, "sine", 0.2);
      tone(480, 0.055, 0.08, "triangle", 0.18);
      tone(960, 0.12, 0.12, "triangle", 0.16);
    } else if (kind === "firework") {
      // Festive muted shell pop + delicate crackle shimmer
      const now = ctx.currentTime;
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1100 + Math.random() * 600, now);
      bp.Q.setValueAtTime(0.7, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.14, now + 0.006);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(sfxMasterGain);
      noise.start(now);
      noise.stop(now + 0.26);

      // Faint twinkling high-frequency sparkles
      [0.05, 0.11, 0.16].forEach((off) => {
        tone(1600 + Math.random() * 1400, off, 0.09, "sine", 0.045);
      });
    }
  } catch {
    // Ignore autoplay blocks gracefully
  }
}
