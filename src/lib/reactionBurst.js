import { playReactionSound, playSound } from "./sound";

let burstLayerEl = null;

function getBurstLayer() {
  if (typeof document === "undefined") return null;
  if (burstLayerEl && document.body.contains(burstLayerEl)) return burstLayerEl;
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.position = "fixed";
  el.style.inset = "0";
  el.style.pointerEvents = "none";
  el.style.overflow = "hidden";
  el.style.zIndex = "9999";
  document.body.appendChild(el);
  burstLayerEl = el;
  return el;
}

function resolveOriginPoint(origin) {
  if (typeof window === "undefined") return { x: 0, y: 0 };
  if (origin && typeof origin === "object") {
    if (typeof origin.clientX === "number" && typeof origin.clientY === "number" && (origin.clientX > 0 || origin.clientY > 0)) {
      return { x: origin.clientX, y: origin.clientY };
    }
    const targetEl = origin.currentTarget || origin.target || (origin instanceof HTMLElement ? origin : null);
    if (targetEl && typeof targetEl.getBoundingClientRect === "function") {
      const rect = targetEl.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
    }
  }
  return { x: window.innerWidth / 2, y: window.innerHeight * 0.6 };
}

/**
 * Spawns 6–8 festive floating emoji particles bursting upward from the click point.
 */
export function spawnReactionBurst(emoji, origin) {
  if (typeof window === "undefined" || !emoji) return;
  const layer = getBurstLayer();
  if (!layer) return;

  const { x, y } = resolveOriginPoint(origin);
  const count = 6 + Math.floor(Math.random() * 3); // 6, 7, or 8 emojis

  for (let i = 0; i < count; i++) {
    const particle = document.createElement("span");
    particle.textContent = String(emoji);
    particle.style.position = "fixed";
    particle.style.left = `${x}px`;
    particle.style.top = `${y}px`;
    particle.style.fontSize = `${Math.round(18 + Math.random() * 13)}px`;
    particle.style.lineHeight = "1";
    particle.style.userSelect = "none";
    particle.style.willChange = "transform, opacity";
    particle.style.transform = "translate(-50%, -50%) scale(0.2)";
    particle.style.opacity = "0";
    particle.style.filter = "drop-shadow(0 3px 6px rgba(15, 23, 42, 0.16))";
    layer.appendChild(particle);

    // Evenly fanned horizontal spread with organic jitter
    const spreadRatio = count > 1 ? i / (count - 1) - 0.5 : 0;
    const dx1 = spreadRatio * (90 + Math.random() * 55) + (Math.random() - 0.5) * 26;
    const dx2 = dx1 + (Math.random() - 0.5) * 44;
    const dyPeak = -(95 + Math.random() * 115);
    const dyMid = dyPeak * (0.48 + Math.random() * 0.14);
    const rotStart = (Math.random() - 0.5) * 26;
    const rotEnd = rotStart + (Math.random() - 0.5) * 56;
    const peakScale = 0.95 + Math.random() * 0.42;
    const duration = 820 + Math.floor(Math.random() * 380);
    const delay = Math.floor(Math.random() * 150);

    if (typeof particle.animate === "function") {
      const anim = particle.animate(
        [
          {
            transform: `translate(-50%, -50%) translate3d(0px, 0px, 0) scale(0.25) rotate(${rotStart}deg)`,
            opacity: 0,
            offset: 0,
          },
          {
            transform: `translate(-50%, -50%) translate3d(${(dx1 * 0.55).toFixed(1)}px, ${(dyMid * 0.45).toFixed(1)}px, 0) scale(${(peakScale * 1.12).toFixed(2)}) rotate(${(rotStart * 0.6).toFixed(1)}deg)`,
            opacity: 1,
            offset: 0.2,
          },
          {
            transform: `translate(-50%, -50%) translate3d(${dx1.toFixed(1)}px, ${dyMid.toFixed(1)}px, 0) scale(${peakScale.toFixed(2)}) rotate(${((rotStart + rotEnd) * 0.5).toFixed(1)}deg)`,
            opacity: 0.96,
            offset: 0.55,
          },
          {
            transform: `translate(-50%, -50%) translate3d(${dx2.toFixed(1)}px, ${dyPeak.toFixed(1)}px, 0) scale(${(peakScale * 0.82).toFixed(2)}) rotate(${rotEnd.toFixed(1)}deg)`,
            opacity: 0,
            offset: 1,
          },
        ],
        {
          duration,
          delay,
          easing: "cubic-bezier(0.22, 0.72, 0.25, 1)",
          fill: "forwards",
        }
      );
      anim.onfinish = () => {
        particle.remove();
      };
      anim.oncancel = () => {
        particle.remove();
      };
    } else {
      particle.remove();
    }
  }
}

/**
 * Triggers both the emoji-specific sound effect and 6–8 flying emojis when adding a reaction.
 */
export function triggerReactionEffect(emoji, origin, { added = true } = {}) {
  if (!added) {
    playSound("pop");
    return;
  }
  playReactionSound(emoji);
  spawnReactionBurst(emoji, origin);
}
