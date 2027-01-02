import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Layers,
  Lock,
  Magnet,
  Music,
  Pause,
  Play,
  Plus,
  Scissors,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AppSelect } from "../../../components/ui/select";
import { uid, type StudioAsset, type VideoClip, type VideoProjectData, type VideoTransitionType } from "../studioTypes";
import FontPickerDropdown from "../components/FontPickerDropdown";
import { ensureStudioFontLoaded } from "../fontLibrary";
import { triggerDownload } from "../studioExporters";

const VIDEO_TRANSITIONS: Array<{ id: VideoTransitionType; label: string; badge: string }> = [
  { id: "none", label: "Tanpa Transisi", badge: "OFF" },
  { id: "fade", label: "Fade / Dissolve", badge: "FADE" },
  { id: "slide-left", label: "Slide Kiri", badge: "←" },
  { id: "slide-right", label: "Slide Kanan", badge: "→" },
  { id: "slide-up", label: "Slide Atas", badge: "↑" },
  { id: "slide-down", label: "Slide Bawah", badge: "↓" },
  { id: "zoom", label: "Zoom In", badge: "IN+" },
  { id: "zoom-out", label: "Zoom Out", badge: "OUT-" },
  { id: "wipe-right", label: "Wipe Horisontal", badge: "WIPE H" },
  { id: "wipe-up", label: "Wipe Vertikal", badge: "WIPE V" },
  { id: "blur-dissolve", label: "Blur Dissolve", badge: "BLUR" },
  { id: "pop", label: "Pop Bounce", badge: "POP" },
];

export interface VideoEditorProps {
  data: VideoProjectData;
  onChange: (next: VideoProjectData) => void;
  assets: StudioAsset[];
  onUploadAsset: (file: File) => Promise<StudioAsset | null>;
  projectName: string;
  onExportLogged: (format: string, detail: string) => void;
  exportModalOpen: boolean;
  onCloseExportModal: () => void;
}

function fmtTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, "0");
  return `${String(m).padStart(2, "0")}:${rem}`;
}

function smoothStep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

const TRACK_ROW_HEIGHT = 44;

export default function VideoEditor({
  data,
  onChange,
  assets,
  onUploadAsset,
  projectName,
  onExportLogged,
  exportModalOpen,
  onCloseExportModal,
}: VideoEditorProps) {
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string>(data.clips[0]?.id || "");
  const [timelineZoom, setTimelineZoom] = useState(72); // pixels per second
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapLineTime, setSnapLineTime] = useState<number | null>(null);
  const [hoverTrackId, setHoverTrackId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<"media" | "text" | "scenes" | "transitions">("media");
  const [transitionPhase, setTransitionPhase] = useState<"in" | "out">("in");
  const [transitionTargetScope, setTransitionTargetScope] = useState<"selected" | "backgrounds" | "texts">("selected");
  const [customTransitionDur, setCustomTransitionDur] = useState<number>(0.6);
  const [exportingWebm, setExportingWebm] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaUploadRef = useRef<HTMLInputElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const playheadNeedleRef = useRef<HTMLDivElement>(null);
  const timeDisplayRef = useRef<HTMLSpanElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioCacheRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const dragRef = useRef<any>(null);
  const timelineDragRafRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(currentTime);
  const timelineZoomRef = useRef<number>(timelineZoom);
  timelineZoomRef.current = timelineZoom;
  if (!isPlaying) {
    currentTimeRef.current = currentTime;
  }

  const selectedClip = useMemo(
    () => data.clips.find((c) => c.id === selectedClipId) || null,
    [data.clips, selectedClipId]
  );

  // Preload images/videos/fonts referenced by clips
  useEffect(() => {
    data.clips.forEach((clip) => {
      if (clip.fontFamily) {
        ensureStudioFontLoaded(clip.fontFamily);
      }
      if (!clip.src) return;
      if (clip.type === "image" && !imageCacheRef.current.has(clip.src)) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = clip.src;
        imageCacheRef.current.set(clip.src, img);
      }
      if (clip.type === "video" && !videoCacheRef.current.has(clip.src)) {
        const vid = document.createElement("video");
        vid.crossOrigin = "anonymous";
        vid.muted = true;
        vid.playsInline = true;
        vid.src = clip.src;
        videoCacheRef.current.set(clip.src, vid);
      }
      if (clip.type === "audio" && !audioCacheRef.current.has(clip.src)) {
        const aud = document.createElement("audio");
        aud.crossOrigin = "anonymous";
        aud.src = clip.src;
        audioCacheRef.current.set(clip.src, aud);
      }
    });
  }, [data.clips]);

  // Synchronize audio playback with playhead, mute state, and clip volume
  useEffect(() => {
    const activeAudioSrcs = new Set<string>();
    data.clips.forEach((clip) => {
      if (clip.type !== "audio" || !clip.src) return;
      const aud = audioCacheRef.current.get(clip.src);
      if (!aud) return;
      const track = data.tracks.find((t) => t.id === clip.trackId);
      const isActive = isPlaying && !track?.muted && currentTime >= clip.start && currentTime <= clip.start + clip.duration;
      if (isActive) {
        activeAudioSrcs.add(clip.src);
        aud.volume = Math.max(0, Math.min(1, clip.volume ?? 1));
        aud.playbackRate = Math.max(0.25, Math.min(4, clip.speed || 1));
        const targetT = Math.max(0, clip.trimStart + (currentTime - clip.start) * (clip.speed || 1));
        if (Math.abs(aud.currentTime - targetT) > 0.35) {
          try {
            aud.currentTime = targetT;
          } catch {}
        }
        if (aud.paused) {
          aud.play().catch(() => {});
        }
      }
    });
    audioCacheRef.current.forEach((aud, src) => {
      if (!activeAudioSrcs.has(src) && !aud.paused) {
        aud.pause();
      }
    });
  }, [isPlaying, currentTime, data.clips, data.tracks]);

  useEffect(() => {
    const map = audioCacheRef.current;
    return () => {
      map.forEach((aud) => aud.pause());
    };
  }, []);

  // Render composite frame at any given time `t`
  const renderFrameAt = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const cw = canvas.width;
      const ch = canvas.height;
      const ctx = canvas.getContext("2d")!;
      ctx.save();
      ctx.fillStyle = data.background || "#0F172A";
      ctx.fillRect(0, 0, cw, ch);

      // Render tracks bottom-to-top (reverse array order so top tracks draw last)
      const orderedTracks = [...data.tracks].reverse();
      for (const trk of orderedTracks) {
        if (trk.hidden || trk.type === "audio") continue;
        const activeClips = data.clips.filter(
          (c) => c.trackId === trk.id && t >= c.start && t <= c.start + c.duration
        );
        for (const clip of activeClips) {
          const localT = t - clip.start;
          const rawProgress = Math.max(0, Math.min(1, localT / Math.max(0.05, clip.duration)));
          const useEasyEase = clip.easyEase !== false;
          const progress = useEasyEase ? smoothStep(rawProgress) : rawProgress;

          // Interpolate Start -> End Keyframe (Auto Easy Ease smooth curve)
          const kf = clip.keyframeEnd?.enabled ? clip.keyframeEnd : null;
          let xPct = kf ? clip.x + (kf.x - clip.x) * progress : clip.x;
          let yPct = kf ? clip.y + (kf.y - clip.y) * progress : clip.y;
          let scale = kf ? clip.scale + (kf.scale - clip.scale) * progress : clip.scale;
          const rotation = kf ? clip.rotation + (kf.rotation - clip.rotation) * progress : clip.rotation;
          let opacity = kf ? clip.opacity + (kf.opacity - clip.opacity) * progress : clip.opacity;

          let wipeClipX: number | null = null;
          let wipeClipY: number | null = null;
          let blurPx = 0;

          // Transition In easing (Auto Easy Ease smoothStep)
          const inDur = Math.max(0, Math.min(clip.duration * 0.9, clip.transitionDuration || 0));
          if (clip.transitionIn !== "none" && inDur > 0 && localT < inDur) {
            const tr = Math.max(0, Math.min(1, localT / inDur));
            const ease = useEasyEase ? smoothStep(tr) : 1 - Math.pow(1 - tr, 3);
            if (clip.transitionIn === "fade") opacity *= ease;
            else if (clip.transitionIn === "slide-left") xPct += (1 - ease) * 40;
            else if (clip.transitionIn === "slide-right") xPct -= (1 - ease) * 40;
            else if (clip.transitionIn === "slide-up") yPct += (1 - ease) * 26;
            else if (clip.transitionIn === "slide-down") yPct -= (1 - ease) * 26;
            else if (clip.transitionIn === "zoom") {
              scale *= 0.7 + 0.3 * ease;
              opacity *= ease;
            } else if (clip.transitionIn === "zoom-out") {
              scale *= 1.32 - 0.32 * ease;
              opacity *= ease;
            } else if (clip.transitionIn === "pop") {
              const overshoot = 1 - Math.pow(1 - tr, 3) * Math.cos(tr * Math.PI * 1.4);
              scale *= Math.max(0.25, 0.3 + 0.7 * overshoot);
              opacity *= Math.min(1, tr * 2.2);
            } else if (clip.transitionIn === "wipe-right") {
              wipeClipX = ease;
            } else if (clip.transitionIn === "wipe-up") {
              wipeClipY = ease;
            } else if (clip.transitionIn === "blur-dissolve") {
              blurPx += (1 - ease) * 14;
              opacity *= ease;
            }
          }

          // Transition Out easing (Auto Easy Ease smoothStep)
          const outType = clip.transitionOut || "none";
          const outDur = Math.max(0, Math.min(clip.duration * 0.9, clip.transitionOutDuration ?? 0));
          const remainT = clip.duration - localT;
          if (outType !== "none" && outDur > 0 && remainT < outDur) {
            const trOut = Math.max(0, Math.min(1, remainT / outDur));
            const easeOut = useEasyEase ? smoothStep(trOut) : 1 - Math.pow(1 - trOut, 3);
            if (outType === "fade") opacity *= easeOut;
            else if (outType === "slide-left") xPct -= (1 - easeOut) * 40;
            else if (outType === "slide-right") xPct += (1 - easeOut) * 40;
            else if (outType === "slide-up") yPct -= (1 - easeOut) * 26;
            else if (outType === "slide-down") yPct += (1 - easeOut) * 26;
            else if (outType === "zoom") {
              scale *= 1.28 - 0.28 * easeOut;
              opacity *= easeOut;
            } else if (outType === "zoom-out") {
              scale *= 0.7 + 0.3 * easeOut;
              opacity *= easeOut;
            } else if (outType === "pop") {
              scale *= Math.max(0.2, easeOut);
              opacity *= easeOut;
            } else if (outType === "wipe-right") {
              wipeClipX = wipeClipX === null ? easeOut : Math.min(wipeClipX, easeOut);
            } else if (outType === "wipe-up") {
              wipeClipY = wipeClipY === null ? easeOut : Math.min(wipeClipY, easeOut);
            } else if (outType === "blur-dissolve") {
              blurPx += (1 - easeOut) * 14;
              opacity *= easeOut;
            }
          }

          ctx.save();
          if (wipeClipX !== null || wipeClipY !== null) {
            ctx.beginPath();
            const rw = wipeClipX !== null ? cw * wipeClipX : cw;
            const rh = wipeClipY !== null ? ch * wipeClipY : ch;
            ctx.rect(0, wipeClipY !== null ? ch - rh : 0, rw, rh);
            ctx.clip();
          }

          ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
          const bVal = 100 + (clip.brightness || 0);
          const cVal = 100 + (clip.contrast || 0);
          const sVal = 100 + (clip.saturation || 0);
          const filters: string[] = [];
          if (bVal !== 100 || cVal !== 100 || sVal !== 100) {
            filters.push(`brightness(${bVal}%) contrast(${cVal}%) saturate(${sVal}%)`);
          }
          if (blurPx > 0.2) {
            filters.push(`blur(${blurPx.toFixed(1)}px)`);
          }
          if (filters.length > 0) {
            ctx.filter = filters.join(" ");
          }

          ctx.translate((xPct / 100) * cw, (yPct / 100) * ch);
          if (rotation) ctx.rotate((rotation * Math.PI) / 180);
          ctx.scale(scale, scale);

          if (clip.type === "color") {
            ctx.fillStyle = clip.color || "#0F172A";
            ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
          } else if (clip.type === "image" && clip.src) {
            const img = imageCacheRef.current.get(clip.src);
            if (img && img.complete && img.naturalWidth > 0) {
              const aspect = img.naturalWidth / img.naturalHeight;
              let dw = cw * 0.85;
              let dh = dw / aspect;
              if (dh > ch * 0.85) {
                dh = ch * 0.85;
                dw = dh * aspect;
              }
              ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
            }
          } else if (clip.type === "video" && clip.src) {
            const vid = videoCacheRef.current.get(clip.src);
            if (vid && vid.readyState >= 2) {
              const targetSrcTime = clip.trimStart + localT * (clip.speed || 1);
              if (Math.abs(vid.currentTime - targetSrcTime) > 0.25) {
                try {
                  vid.currentTime = targetSrcTime;
                } catch {}
              }
              ctx.drawImage(vid, -cw / 2, -ch / 2, cw, ch);
            }
          } else if (clip.type === "text" && clip.text) {
            const fSize = (clip.fontSize || 64) * (cw / 1920);
            ctx.font = `700 ${Math.max(18, fSize)}px "${clip.fontFamily || "DM Sans"}", sans-serif`;
            const lines = clip.text.split("\n");
            const lineH = fSize * 1.25;
            const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 80);
            const totalH = lines.length * lineH;
            if (clip.textBg && clip.textBg !== "transparent") {
              ctx.fillStyle = clip.textBg;
              ctx.beginPath();
              ctx.roundRect(-maxW / 2 - 28, -totalH / 2 - 14, maxW + 56, totalH + 28, 14);
              ctx.fill();
            }
            ctx.fillStyle = clip.textColor || "#FFFFFF";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            lines.forEach((line, idx) => {
              ctx.fillText(line, 0, -totalH / 2 + lineH * (idx + 0.5));
            });
          }

          ctx.restore();
        }
      }
      ctx.restore();
    },
    [data]
  );

  const renderFrameAtRef = useRef(renderFrameAt);
  renderFrameAtRef.current = renderFrameAt;

  useEffect(() => {
    renderFrameAt(currentTime);
    if (playheadNeedleRef.current) {
      playheadNeedleRef.current.style.left = `${currentTime * timelineZoom}px`;
    }
    if (timeDisplayRef.current) {
      timeDisplayRef.current.textContent = fmtTime(currentTime);
    }
  }, [currentTime, timelineZoom, renderFrameAt]);

  // Zero-re-render 60fps playback loop: drives canvas, playhead needle & timecode directly via DOM refs
  useEffect(() => {
    if (!isPlaying) return;
    let last = performance.now();
    let lastUiSync = last;
    let rafId = 0;

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const next = currentTimeRef.current + dt;
      if (next >= data.duration) {
        currentTimeRef.current = 0;
        renderFrameAtRef.current(0);
        if (playheadNeedleRef.current) playheadNeedleRef.current.style.left = "0px";
        if (timeDisplayRef.current) timeDisplayRef.current.textContent = fmtTime(0);
        setCurrentTime(0);
        setIsPlaying(false);
        return;
      }
      currentTimeRef.current = next;
      renderFrameAtRef.current(next);
      if (playheadNeedleRef.current) {
        playheadNeedleRef.current.style.left = `${next * timelineZoomRef.current}px`;
      }
      if (timeDisplayRef.current) {
        timeDisplayRef.current.textContent = fmtTime(next);
      }
      // Low-frequency React sync (4Hz) keeps audio & UI controls synced without 60fps tree diffing
      if (now - lastUiSync >= 250) {
        lastUiSync = now;
        setCurrentTime(next);
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      setCurrentTime(Number(currentTimeRef.current.toFixed(2)));
    };
  }, [isPlaying, data.duration]);

  // Drag clip (cross-track + magnetic snap), trim handles, or scrub playhead on timeline
  useEffect(() => {
    const findSnap = (candidate: number, excludeClipId: string): number | null => {
      if (!snapEnabled) return null;
      const threshold = 10 / Math.max(24, timelineZoom);
      const targets = [0, currentTime];
      data.clips.forEach((oc) => {
        if (oc.id === excludeClipId) return;
        targets.push(oc.start, oc.start + oc.duration);
      });
      let best: number | null = null;
      let bestDist = threshold;
      for (const t of targets) {
        const dist = Math.abs(candidate - t);
        if (dist <= bestDist) {
          bestDist = dist;
          best = t;
        }
      }
      return best;
    };

    let lastMoveClientX = 0;
    let lastMoveClientY = 0;

    const processTimelineMove = () => {
      timelineDragRafRef.current = 0;
      const d = dragRef.current;
      if (!d) return;

      if (d.mode === "scrub" && rulerRef.current) {
        const rect = rulerRef.current.getBoundingClientRect();
        const t = Math.max(0, Math.min(data.duration, (lastMoveClientX - rect.left) / timelineZoom));
        setCurrentTime(Number(t.toFixed(2)));
        return;
      }

      const dt = (lastMoveClientX - d.startX) / timelineZoom;
      let activeSnap: number | null = null;
      let nextHoverTrack: string | null = null;

      onChange({
        ...data,
        clips: data.clips.map((c) => {
          if (c.id !== d.clipId) return c;
          if (d.mode === "move") {
            let nextStart = Math.max(0, d.origStart + dt);
            const snapStart = findSnap(nextStart, c.id);
            const snapEnd = findSnap(nextStart + d.origDuration, c.id);
            if (snapStart !== null && (snapEnd === null || Math.abs(snapStart - nextStart) <= Math.abs(snapEnd - (nextStart + d.origDuration)))) {
              nextStart = Math.max(0, snapStart);
              activeSnap = snapStart;
            } else if (snapEnd !== null) {
              nextStart = Math.max(0, snapEnd - d.origDuration);
              activeSnap = snapEnd;
            }

            // Cross-track drag calculation
            let nextTrackId = c.trackId;
            if (typeof d.origTrackIdx === "number" && typeof d.startY === "number") {
              const rowDelta = Math.round((lastMoveClientY - d.startY) / TRACK_ROW_HEIGHT);
              const targetIdx = Math.max(0, Math.min(data.tracks.length - 1, d.origTrackIdx + rowDelta));
              const targetTrack = data.tracks[targetIdx];
              const compatible = targetTrack && (c.type === "audio" ? targetTrack.type === "audio" : targetTrack.type !== "audio");
              if (compatible && targetTrack) {
                nextTrackId = targetTrack.id;
                nextHoverTrack = targetTrack.id;
              }
            }
            return {
              ...c,
              trackId: nextTrackId,
              start: Number(nextStart.toFixed(2)),
            };
          }
          if (d.mode === "trim-right") {
            let nextDur = Math.max(0.4, d.origDuration + dt);
            const snapEnd = findSnap((d.origStart ?? c.start) + nextDur, c.id);
            if (snapEnd !== null) {
              nextDur = Math.max(0.4, snapEnd - (d.origStart ?? c.start));
              activeSnap = snapEnd;
            }
            return { ...c, duration: Number(nextDur.toFixed(2)) };
          }
          if (d.mode === "trim-left") {
            let delta = Math.min(d.origDuration - 0.4, Math.max(-d.origStart, dt));
            const snapStart = findSnap(d.origStart + delta, c.id);
            if (snapStart !== null) {
              delta = Math.min(d.origDuration - 0.4, Math.max(-d.origStart, snapStart - d.origStart));
              activeSnap = snapStart;
            }
            return {
              ...c,
              start: Number((d.origStart + delta).toFixed(2)),
              duration: Number((d.origDuration - delta).toFixed(2)),
              trimStart: Math.max(0, Number((d.origTrim + delta).toFixed(2))),
            };
          }
          return c;
        }),
      });
      setSnapLineTime(activeSnap);
      setHoverTrackId(nextHoverTrack);
    };

    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      lastMoveClientX = e.clientX;
      lastMoveClientY = e.clientY;
      if (!timelineDragRafRef.current) {
        timelineDragRafRef.current = requestAnimationFrame(processTimelineMove);
      }
    };
    const onUp = () => {
      if (timelineDragRafRef.current) {
        cancelAnimationFrame(timelineDragRafRef.current);
        timelineDragRafRef.current = 0;
      }
      dragRef.current = null;
      setSnapLineTime(null);
      setHoverTrackId(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (timelineDragRafRef.current) {
        cancelAnimationFrame(timelineDragRafRef.current);
        timelineDragRafRef.current = 0;
      }
    };
  }, [data, onChange, timelineZoom, snapEnabled, currentTime]);

  const updateSelectedClip = (patch: Partial<VideoClip>) => {
    if (!selectedClipId) return;
    onChange({
      ...data,
      clips: data.clips.map((c) => (c.id === selectedClipId ? { ...c, ...patch } : c)),
    });
  };

  const handleSplitAtPlayhead = () => {
    if (!selectedClip) return;
    if (currentTime <= selectedClip.start + 0.2 || currentTime >= selectedClip.start + selectedClip.duration - 0.2) {
      return;
    }
    const leftDur = Number((currentTime - selectedClip.start).toFixed(2));
    const rightDur = Number((selectedClip.duration - leftDur).toFixed(2));
    const rightClip: VideoClip = {
      ...JSON.parse(JSON.stringify(selectedClip)),
      id: uid("clp"),
      name: `${selectedClip.name} (2)`,
      start: Number(currentTime.toFixed(2)),
      duration: rightDur,
      trimStart: Number((selectedClip.trimStart + leftDur).toFixed(2)),
    };
    onChange({
      ...data,
      clips: [
        ...data.clips.map((c) => (c.id === selectedClip.id ? { ...c, duration: leftDur } : c)),
        rightClip,
      ],
    });
    setSelectedClipId(rightClip.id);
  };

  const handleRippleDelete = () => {
    if (!selectedClip) return;
    const gap = selectedClip.duration;
    const trkId = selectedClip.trackId;
    const afterTime = selectedClip.start;
    onChange({
      ...data,
      clips: data.clips
        .filter((c) => c.id !== selectedClip.id)
        .map((c) => (c.trackId === trkId && c.start > afterTime ? { ...c, start: Math.max(0, Number((c.start - gap).toFixed(2))) } : c)),
    });
    setSelectedClipId("");
  };

  const addClip = (partial: Partial<VideoClip>) => {
    const clip: VideoClip = {
      id: uid("clp"),
      trackId: partial.trackId || "trk_text",
      type: partial.type || "text",
      name: partial.name || "Klip Baru",
      start: Number(currentTime.toFixed(2)),
      duration: 4,
      trimStart: 0,
      x: 50,
      y: 50,
      scale: 1,
      rotation: 0,
      opacity: 1,
      speed: 1,
      transitionIn: "fade",
      transitionDuration: 0.5,
      easyEase: true,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
      text: partial.type === "text" ? "JUDUL / SUBTITLE" : undefined,
      fontFamily: "DM Sans",
      fontSize: 64,
      textColor: "#FFFFFF",
      textBg: "#0F172A",
      ...partial,
    };
    const nextDuration = Math.max(data.duration, Math.ceil(clip.start + clip.duration + 1));
    onChange({ ...data, duration: nextDuration, clips: [...data.clips, clip] });
    setSelectedClipId(clip.id);
  };

  // Real WebM Video Export via Canvas captureStream + MediaRecorder
  const handleExportWebm = async () => {
    const canvas = canvasRef.current;
    if (!canvas || exportingWebm || typeof MediaRecorder === "undefined") return;
    setIsPlaying(false);
    setExportingWebm(true);
    setExportProgress(0);
    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
      });
      recorder.start();
      const fps = 30;
      const totalFrames = Math.max(15, Math.round(data.duration * fps));
      for (let f = 0; f <= totalFrames; f++) {
        const t = (f / totalFrames) * data.duration;
        renderFrameAt(t);
        setExportProgress(Math.round((f / totalFrames) * 100));
        await new Promise((r) => setTimeout(r, 1000 / fps));
      }
      recorder.stop();
      const blob = await donePromise;
      const safeBase = (projectName || "asli-video").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
      triggerDownload(blob, `${safeBase}.webm`);
      onExportLogged("WEBM", `${data.width}×${data.height} · ${data.duration}s`);
      onCloseExportModal();
    } finally {
      setExportingWebm(false);
      setExportProgress(0);
    }
  };

  const handleExportFramePng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const safeBase = (projectName || "frame").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
      triggerDownload(blob, `${safeBase}-frame.png`);
      onExportLogged("PNG", `Frame @ ${fmtTime(currentTime)}`);
      onCloseExportModal();
    }, "image/png");
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#F5F7FB] dark:bg-[#0D121D]">
      {/* TOP WORKSPACE: MEDIA LIBRARY + PREVIEW MONITOR + INSPECTOR */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT MEDIA & ELEMENT DRAWER */}
        <aside className="flex w-[304px] shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
          <div className="grid grid-cols-4 border-b border-slate-200 p-2 gap-1 dark:border-slate-800">
            {[
              { id: "media", label: "Media", icon: Film },
              { id: "text", label: "Teks", icon: Type },
              { id: "scenes", label: "Scene", icon: Layers },
              { id: "transitions", label: "Transisi", icon: Sparkles },
            ].map((tb) => {
              const Icon = tb.icon;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setLeftTab(tb.id as any)}
                  className={`flex h-9 items-center justify-center gap-1 rounded-xl text-[12px] font-semibold cursor-pointer ${
                    leftTab === tb.id
                      ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon size={13} />
                  <span>{tb.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-[13px]">
            {leftTab === "media" && (
              <>
                <button
                  type="button"
                  onClick={() => mediaUploadRef.current?.click()}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] text-[13px] font-semibold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
                >
                  <Upload size={15} />
                  <span>Unggah Video / Gambar / Audio</span>
                </button>
                <input
                  ref={mediaUploadRef}
                  type="file"
                  accept="video/*,image/*,audio/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    const up = await onUploadAsset(f);
                    if (!up?.url) return;
                    if (f.type.startsWith("video/")) {
                      addClip({ trackId: "trk_video", type: "video", name: up.name, src: up.url, duration: 6 });
                    } else if (f.type.startsWith("audio/")) {
                      addClip({ trackId: "trk_audio", type: "audio", name: up.name, src: up.url, duration: 8 });
                    } else {
                      addClip({ trackId: "trk_overlay", type: "image", name: up.name, src: up.url, duration: 4 });
                    }
                  }}
                />
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Rasio Video</p>
                  <AppSelect
                    value={`${data.width}x${data.height}`}
                    onValueChange={(v) => {
                      const [w, h] = v.split("x").map(Number);
                      onChange({ ...data, width: w, height: h });
                    }}
                    options={[
                      { value: "1920x1080", label: "16:9 YouTube / Landscape (1920×1080)" },
                      { value: "1080x1920", label: "9:16 Reels / TikTok (1080×1920)" },
                      { value: "1080x1080", label: "1:1 Square Social (1080×1080)" },
                    ]}
                    className="h-8 w-full text-xs"
                  />
                </div>
                {assets.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Dari Pustaka Aset</p>
                    {assets.slice(0, 8).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() =>
                          addClip({
                            trackId: a.type === "audio" ? "trk_audio" : a.type === "video" ? "trk_video" : "trk_overlay",
                            type: a.type === "audio" ? "audio" : a.type === "video" ? "video" : "image",
                            name: a.name,
                            src: a.url,
                            duration: 4,
                          })
                        }
                        className="flex w-full items-center gap-2 rounded-lg border border-slate-200 p-2 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                      >
                        {a.type === "audio" ? <Music size={14} className="text-[#FF5364]" /> : <ImageIcon size={14} className="text-slate-500" />}
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">{a.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {leftTab === "text" && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    addClip({
                      trackId: "trk_text",
                      type: "text",
                      name: "Judul Utama",
                      text: "JUDUL VIDEO UTAMA",
                      fontSize: 78,
                      textColor: "#FFFFFF",
                      textBg: "transparent",
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                >
                  <div className="font-bold text-slate-900 dark:text-white">Title Overlay</div>
                  <div className="text-[10px] text-slate-400">Judul besar dengan animasi masuk</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addClip({
                      trackId: "trk_text",
                      type: "text",
                      name: "Subtitle Bawah",
                      text: "Tulis teks subtitle atau caption di sini",
                      fontSize: 40,
                      y: 84,
                      textColor: "#FFFFFF",
                      textBg: "rgba(15,23,42,0.88)",
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                >
                  <div className="font-bold text-slate-900 dark:text-white">Subtitle / Caption Bar</div>
                  <div className="text-[10px] text-slate-400">Posisi bawah otomatis terbaca</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addClip({
                      trackId: "trk_text",
                      type: "text",
                      name: "CTA Badge",
                      text: "PELAJARI SELENGKAPNYA",
                      fontSize: 48,
                      textColor: "#FFFFFF",
                      textBg: "#FF5364",
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                >
                  <div className="font-bold text-[#FF5364]">Call-to-Action Coral</div>
                  <div className="text-[10px] text-slate-400">Highlight tombol akhir video</div>
                </button>
              </div>
            )}

            {leftTab === "scenes" && (
              <div className="space-y-2">
                {[
                  { name: "Scene Deep Navy", color: "#0F172A" },
                  { name: "Scene ASLISPACE Red", color: "#FF5364" },
                  { name: "Scene Slate Studio", color: "#1E293B" },
                  { name: "Scene Clean White", color: "#FFFFFF" },
                ].map((sc) => (
                  <button
                    key={sc.name}
                    type="button"
                    onClick={() =>
                      addClip({ trackId: "trk_video", type: "color", name: sc.name, color: sc.color, duration: 4 })
                    }
                    className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 p-2 hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                  >
                    <span className="h-7 w-10 rounded border border-black/15" style={{ backgroundColor: sc.color }} />
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{sc.name}</span>
                  </button>
                ))}
              </div>
            )}

            {leftTab === "transitions" && (
              <div className="space-y-4">
                {/* Phase: Masuk (In) vs Keluar (Out) */}
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setTransitionPhase("in")}
                    className={`h-8 rounded-lg text-xs font-bold cursor-pointer ${
                      transitionPhase === "in"
                        ? "bg-white text-slate-900 shadow-xs dark:bg-[#FF5364] dark:text-white"
                        : "text-slate-500"
                    }`}
                  >
                    Transisi Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransitionPhase("out")}
                    className={`h-8 rounded-lg text-xs font-bold cursor-pointer ${
                      transitionPhase === "out"
                        ? "bg-white text-slate-900 shadow-xs dark:bg-[#FF5364] dark:text-white"
                        : "text-slate-500"
                    }`}
                  >
                    Transisi Keluar
                  </button>
                </div>

                {/* Target Scope: Selected Clip / All Backgrounds / All Texts */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Target Penerapan</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: "selected", label: "Klip Aktif" },
                      { id: "backgrounds", label: "Background" },
                      { id: "texts", label: "Semua Teks" },
                    ].map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setTransitionTargetScope(sc.id as any)}
                        className={`h-8 rounded-lg border px-1.5 text-[11px] font-semibold cursor-pointer ${
                          transitionTargetScope === sc.id
                            ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]"
                            : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Duration Slider + Input */}
                <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Durasi {transitionPhase === "in" ? "Masuk" : "Keluar"}
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step={0.1}
                        min={0.1}
                        max={5}
                        value={customTransitionDur}
                        onChange={(e) => setCustomTransitionDur(Math.max(0.1, Math.min(5, Number(e.target.value) || 0.5)))}
                        className="h-7 w-14 rounded-md border border-slate-200 bg-slate-50 px-1.5 text-right font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                      <span className="text-[11px] text-slate-400">det</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={4.0}
                    step={0.05}
                    value={customTransitionDur}
                    onChange={(e) => {
                      const dur = Number(e.target.value);
                      setCustomTransitionDur(dur);
                      onChange({
                        ...data,
                        clips: data.clips.map((c) => {
                          const match =
                            transitionTargetScope === "selected"
                              ? c.id === selectedClipId
                              : transitionTargetScope === "backgrounds"
                                ? c.type === "video" || c.type === "image" || c.type === "color"
                                : c.type === "text";
                          if (!match) return c;
                          return transitionPhase === "in"
                            ? { ...c, transitionDuration: dur }
                            : { ...c, transitionOutDuration: dur };
                        }),
                      });
                    }}
                    className="h-2 w-full accent-[#FF5364]"
                  />
                </div>

                {/* Preset Transition Grid */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Pilih Gaya Transisi</p>
                  <div className="grid grid-cols-2 gap-2">
                    {VIDEO_TRANSITIONS.map((tr) => {
                      const activeType =
                        transitionPhase === "in"
                          ? selectedClip?.transitionIn === tr.id
                          : (selectedClip?.transitionOut || "none") === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => {
                            const dur = tr.id === "none" ? 0 : customTransitionDur;
                            let previewTargetTime: number | null = null;
                            onChange({
                              ...data,
                              clips: data.clips.map((c) => {
                                const match =
                                  transitionTargetScope === "selected"
                                    ? c.id === selectedClipId
                                    : transitionTargetScope === "backgrounds"
                                      ? c.type === "video" || c.type === "image" || c.type === "color"
                                      : c.type === "text";
                                if (!match) return c;
                                if (previewTargetTime === null && tr.id !== "none") {
                                  previewTargetTime =
                                    transitionPhase === "in"
                                      ? Number((c.start + Math.min(c.duration * 0.4, dur * 0.45)).toFixed(2))
                                      : Number((c.start + c.duration - Math.min(c.duration * 0.4, dur * 0.45)).toFixed(2));
                                }
                                return transitionPhase === "in"
                                  ? { ...c, transitionIn: tr.id, transitionDuration: dur }
                                  : { ...c, transitionOut: tr.id, transitionOutDuration: dur };
                              }),
                            });
                            if (previewTargetTime !== null) {
                              setCurrentTime(previewTargetTime);
                            }
                          }}
                          className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                            activeType
                              ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]"
                              : "border-slate-200 hover:border-[#FF5364]/60 dark:border-slate-800"
                          }`}
                        >
                          <span className="font-mono text-[10px] font-bold opacity-75">{tr.badge}</span>
                          <span className="mt-1 text-xs font-bold text-slate-800 dark:text-slate-100">{tr.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER VIDEO MONITOR */}
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center bg-[#101624] p-5">
          <div className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl border border-slate-700/80 bg-black shadow-2xl">
            <canvas
              ref={canvasRef}
              width={data.width}
              height={data.height}
              className="max-h-[48vh] max-w-full object-contain"
            />
          </div>

          {/* Transport Controls */}
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-700/80 bg-[#151C2C] px-4 py-1.5 text-white">
            <button
              type="button"
              onClick={() => setCurrentTime(0)}
              className="text-slate-300 hover:text-white cursor-pointer"
              title="Ke Awal"
            >
              <SkipBack size={15} />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF5364] text-white hover:bg-[#F04456] cursor-pointer"
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => setCurrentTime(data.duration)}
              className="text-slate-300 hover:text-white cursor-pointer"
              title="Ke Akhir"
            >
              <SkipForward size={15} />
            </button>
            <span className="ml-2 font-mono text-xs tabular-nums text-slate-200">
              <span ref={timeDisplayRef}>{fmtTime(currentTime)}</span>{" "}
              <span className="text-slate-500">/ {fmtTime(data.duration)}</span>
            </span>
            <span className="ml-2 font-mono text-[10px] text-slate-400">
              {data.width}×{data.height} · {data.fps}fps
            </span>
          </div>
        </div>

        {/* RIGHT CLIP PROPERTIES INSPECTOR */}
        <aside className="flex w-[328px] shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
          <div className="flex h-11 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {selectedClip ? `Inspektor · ${selectedClip.type}` : "Inspektor Klip"}
            </span>
            {selectedClip && (
              <button
                type="button"
                onClick={handleRippleDelete}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                title="Ripple Delete Klip"
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[13px]">
            {selectedClip ? (
              <>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-500">Nama Klip</label>
                  <input
                    value={selectedClip.name}
                    onChange={(e) => updateSelectedClip({ name: e.target.value })}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                {selectedClip.type === "text" && (
                  <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <textarea
                      rows={2}
                      value={selectedClip.text || ""}
                      onChange={(e) => updateSelectedClip({ text: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <FontPickerDropdown
                      value={selectedClip.fontFamily || "DM Sans"}
                      onChange={(v) => {
                        ensureStudioFontLoaded(v);
                        updateSelectedClip({ fontFamily: v });
                      }}
                      className="h-8 text-xs"
                      ariaLabel="Font Video"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                        <input
                          type="color"
                          value={selectedClip.textColor || "#FFFFFF"}
                          onChange={(e) => updateSelectedClip({ textColor: e.target.value })}
                          className="h-5 w-6"
                        />
                        <span className="text-[10px]">Teks</span>
                      </label>
                      <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                        <input
                          type="color"
                          value={selectedClip.textBg && selectedClip.textBg !== "transparent" ? selectedClip.textBg : "#0F172A"}
                          onChange={(e) => updateSelectedClip({ textBg: e.target.value })}
                          className="h-5 w-6"
                        />
                        <span className="text-[10px]">Latar</span>
                      </label>
                    </div>
                  </div>
                )}

                {selectedClip.type === "color" && (
                  <label className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selectedClip.color || "#0F172A"}
                      onChange={(e) => updateSelectedClip({ color: e.target.value })}
                      className="h-8 w-10 rounded border border-slate-200"
                    />
                    <span className="font-mono text-xs">{selectedClip.color}</span>
                  </label>
                )}

                {/* Transform & Keyframe Animation */}
                <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Transformasi &amp; Transisi</p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400">X%</span>
                      <input type="number" value={selectedClip.x} onChange={(e) => updateSelectedClip({ x: Number(e.target.value) })} className="w-full bg-transparent text-right font-mono text-xs outline-none" />
                    </label>
                    <label className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400">Y%</span>
                      <input type="number" value={selectedClip.y} onChange={(e) => updateSelectedClip({ y: Number(e.target.value) })} className="w-full bg-transparent text-right font-mono text-xs outline-none" />
                    </label>
                    <label className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400">Scale</span>
                      <input type="number" step="0.05" value={selectedClip.scale} onChange={(e) => updateSelectedClip({ scale: Number(e.target.value) || 1 })} className="w-full bg-transparent text-right font-mono text-xs outline-none" />
                    </label>
                    <label className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400">Speed</span>
                      <input type="number" step="0.25" min={0.25} max={4} value={selectedClip.speed} onChange={(e) => updateSelectedClip({ speed: Number(e.target.value) || 1 })} className="w-full bg-transparent text-right font-mono text-xs outline-none" />
                    </label>
                  </div>

                  <div className="space-y-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                    <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Transisi Masuk (In)</p>
                    <AppSelect
                      value={selectedClip.transitionIn}
                      onValueChange={(v) =>
                        updateSelectedClip({
                          transitionIn: v as VideoTransitionType,
                          transitionDuration: v === "none" ? 0 : selectedClip.transitionDuration || 0.6,
                        })
                      }
                      options={VIDEO_TRANSITIONS.map((tr) => ({ value: tr.id, label: tr.label }))}
                      className="h-9 w-full text-xs"
                    />
                    {selectedClip.transitionIn !== "none" && (
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Durasi Masuk</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {(selectedClip.transitionDuration || 0).toFixed(2)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={Math.max(0.5, Number((selectedClip.duration * 0.9).toFixed(2)))}
                          step={0.05}
                          value={selectedClip.transitionDuration || 0.5}
                          onChange={(e) => updateSelectedClip({ transitionDuration: Number(e.target.value) })}
                          className="h-2 w-full accent-[#FF5364]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                    <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Transisi Keluar (Out)</p>
                    <AppSelect
                      value={selectedClip.transitionOut || "none"}
                      onValueChange={(v) =>
                        updateSelectedClip({
                          transitionOut: v as VideoTransitionType,
                          transitionOutDuration: v === "none" ? 0 : selectedClip.transitionOutDuration || 0.6,
                        })
                      }
                      options={VIDEO_TRANSITIONS.map((tr) => ({ value: tr.id, label: tr.label }))}
                      className="h-9 w-full text-xs"
                    />
                    {selectedClip.transitionOut && selectedClip.transitionOut !== "none" && (
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Durasi Keluar</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {(selectedClip.transitionOutDuration || 0).toFixed(2)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={Math.max(0.5, Number((selectedClip.duration * 0.9).toFixed(2)))}
                          step={0.05}
                          value={selectedClip.transitionOutDuration || 0.5}
                          onChange={(e) => updateSelectedClip({ transitionOutDuration: Number(e.target.value) })}
                          className="h-2 w-full accent-[#FF5364]"
                        />
                      </div>
                    )}
                  </div>

                  <label className="flex h-10 items-center justify-between rounded-xl border border-slate-200 px-3 dark:border-slate-700 cursor-pointer">
                    <span className="text-[13px] font-semibold">Auto Easy Ease (Gerak Halus)</span>
                    <input
                      type="checkbox"
                      checked={selectedClip.easyEase !== false}
                      onChange={(e) => updateSelectedClip({ easyEase: e.target.checked })}
                      className="h-4 w-4 accent-[#FF5364]"
                    />
                  </label>

                  <label className="flex h-10 items-center justify-between rounded-xl border border-slate-200 px-3 dark:border-slate-700 cursor-pointer">
                    <span className="text-[13px] font-semibold">Animasi Keyframe (Start→End)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedClip.keyframeEnd?.enabled)}
                      onChange={(e) =>
                        updateSelectedClip({
                          keyframeEnd: {
                            enabled: e.target.checked,
                            x: selectedClip.x,
                            y: Math.max(10, selectedClip.y - 6),
                            scale: Number((selectedClip.scale * 1.08).toFixed(2)),
                            rotation: selectedClip.rotation,
                            opacity: selectedClip.opacity,
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#FF5364]"
                    />
                  </label>
                </div>

                {/* Color Grading & Audio */}
                <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Warna &amp; Audio</p>
                  {[
                    { k: "brightness", label: "Brightness" },
                    { k: "contrast", label: "Contrast" },
                    { k: "saturation", label: "Saturation" },
                  ].map((s) => (
                    <div key={s.k} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>{s.label}</span>
                        <span className="font-mono">{(selectedClip as any)[s.k]}</span>
                      </div>
                      <input
                        type="range"
                        min={-80}
                        max={80}
                        value={(selectedClip as any)[s.k]}
                        onChange={(e) => updateSelectedClip({ [s.k]: Number(e.target.value) } as any)}
                        className="w-full accent-[#FF5364]"
                      />
                    </div>
                  ))}
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Volume Audio</span>
                      <span className="font-mono">{Math.round((selectedClip.volume ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      value={Math.round((selectedClip.volume ?? 1) * 100)}
                      onChange={(e) => updateSelectedClip({ volume: Number(e.target.value) / 100 })}
                      className="w-full accent-[#FF5364]"
                    />
                  </div>
                </div>
              </>
            ) : (
              <p className="py-8 text-center text-slate-400">Pilih klip pada timeline untuk mengubah properti.</p>
            )}
          </div>
        </aside>
      </div>

      {/* BOTTOM MULTITRACK TIMELINE */}
      <div className="flex h-64 shrink-0 flex-col border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
        {/* Timeline Action Toolbar */}
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 px-4 text-[13px] dark:border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSplitAtPlayhead}
              disabled={!selectedClip}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#FF5364] disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Scissors size={14} /> Split di Playhead
            </button>
            <button
              type="button"
              disabled={!selectedClip}
              onClick={() => {
                if (!selectedClip) return;
                const copy: VideoClip = {
                  ...JSON.parse(JSON.stringify(selectedClip)),
                  id: uid("clp"),
                  start: Number((selectedClip.start + selectedClip.duration + 0.1).toFixed(2)),
                };
                onChange({ ...data, duration: Math.max(data.duration, Math.ceil(copy.start + copy.duration)), clips: [...data.clips, copy] });
                setSelectedClipId(copy.id);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#FF5364] disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Copy size={14} /> Duplikat
            </button>
            <button
              type="button"
              disabled={!selectedClip}
              onClick={handleRippleDelete}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-900/50 cursor-pointer"
            >
              <Trash2 size={14} /> Ripple Delete
            </button>
            <button
              type="button"
              onClick={() => setSnapEnabled((s) => !s)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                snapEnabled
                  ? "border-[#FF5364]/40 bg-[#FF5364]/10 text-[#FF5364]"
                  : "border-slate-200 text-slate-500 dark:border-slate-700"
              }`}
              title="Snap Magnet ke Playhead & Tepi Klip"
            >
              <Magnet size={13} /> Snap: {snapEnabled ? "Aktif" : "Mati"}
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-500">Zoom Timeline</span>
            <input
              type="range"
              min={30}
              max={140}
              value={timelineZoom}
              onChange={(e) => setTimelineZoom(Number(e.target.value))}
              className="h-2 w-32 accent-[#FF5364]"
            />
          </div>
        </div>

        {/* Tracks + Scrubber Body */}
        <div className="flex flex-1 overflow-hidden">
          {/* Track Headers */}
          <div className="w-44 shrink-0 border-r border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#111827]">
            <div className="h-6 border-b border-slate-200 px-2.5 text-[10px] font-bold leading-6 text-slate-400 dark:border-slate-800">
              TRACKS ({data.tracks.length})
            </div>
            {data.tracks.map((trk) => (
              <div
                key={trk.id}
                className="flex h-11 items-center justify-between border-b border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200"
              >
                <span className="truncate">{trk.name}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...data,
                        tracks: data.tracks.map((t) => (t.id === trk.id ? { ...t, hidden: !t.hidden } : t)),
                      })
                    }
                    className="text-slate-400 hover:text-slate-800 cursor-pointer"
                  >
                    {trk.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...data,
                        tracks: data.tracks.map((t) => (t.id === trk.id ? { ...t, muted: !t.muted } : t)),
                      })
                    }
                    className="text-slate-400 hover:text-slate-800 cursor-pointer"
                  >
                    {trk.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Scrollable Clips Area */}
          <div className="relative flex-1 overflow-x-auto overflow-y-auto bg-slate-100/70 dark:bg-[#0D121D]">
            <div style={{ width: Math.max(900, (data.duration + 4) * timelineZoom) }} className="relative min-h-full">
              {/* Time Ruler */}
              <div
                ref={rulerRef}
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const t = Math.max(0, Math.min(data.duration, (e.clientX - rect.left) / timelineZoom));
                  setCurrentTime(Number(t.toFixed(2)));
                  dragRef.current = { mode: "scrub" };
                }}
                className="relative h-6 border-b border-slate-200 bg-white cursor-pointer dark:border-slate-800 dark:bg-[#151C2C]"
              >
                {Array.from({ length: Math.ceil(data.duration) + 2 }).map((_, sec) => (
                  <span
                    key={sec}
                    style={{ left: sec * timelineZoom }}
                    className="absolute top-0 h-full border-l border-slate-300 pl-1 font-mono text-[9px] text-slate-400 dark:border-slate-700"
                  >
                    {sec}s
                  </span>
                ))}
              </div>

              {/* Track Rows & Clips */}
              {data.tracks.map((trk, trackIdx) => (
                <div
                  key={trk.id}
                  className={`relative h-11 border-b border-slate-200/80 transition-colors dark:border-slate-800/80 ${
                    hoverTrackId === trk.id ? "bg-[#FF5364]/10" : ""
                  }`}
                >
                  {data.clips
                    .filter((c) => c.trackId === trk.id)
                    .map((clip) => {
                      const isSel = clip.id === selectedClipId;
                      const bg =
                        clip.type === "text"
                          ? "bg-[#FF5364] text-white"
                          : clip.type === "audio"
                            ? "bg-emerald-600 text-white"
                            : "bg-[#0F172A] text-white dark:bg-slate-700";
                      return (
                        <div
                          key={clip.id}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedClipId(clip.id);
                            dragRef.current = {
                              mode: "move",
                              clipId: clip.id,
                              startX: e.clientX,
                              startY: e.clientY,
                              origStart: clip.start,
                              origDuration: clip.duration,
                              origTrackIdx: trackIdx,
                              clipType: clip.type,
                            };
                          }}
                          style={{
                            left: clip.start * timelineZoom,
                            width: Math.max(28, clip.duration * timelineZoom),
                          }}
                          className={`group absolute bottom-1 top-1 flex items-center rounded-md px-2 text-[11px] font-semibold select-none cursor-move ${bg} ${
                            isSel ? "ring-2 ring-amber-400" : ""
                          }`}
                        >
                          {/* Visual Transition-In & Transition-Out Duration Bars */}
                          {clip.transitionIn !== "none" && clip.transitionDuration > 0 && (
                            <div
                              style={{ width: Math.min(clip.duration * timelineZoom * 0.48, clip.transitionDuration * timelineZoom) }}
                              className="pointer-events-none absolute bottom-0 left-0 top-0 rounded-l-md border-r border-white/40 bg-white/20"
                              title={`Transisi Masuk: ${clip.transitionIn} (${clip.transitionDuration}s)`}
                            />
                          )}
                          {clip.transitionOut && clip.transitionOut !== "none" && (clip.transitionOutDuration || 0) > 0 && (
                            <div
                              style={{
                                width: Math.min(
                                  clip.duration * timelineZoom * 0.48,
                                  (clip.transitionOutDuration || 0) * timelineZoom
                                ),
                              }}
                              className="pointer-events-none absolute bottom-0 right-0 top-0 rounded-r-md border-l border-amber-300/60 bg-amber-300/20"
                              title={`Transisi Keluar: ${clip.transitionOut} (${clip.transitionOutDuration}s)`}
                            />
                          )}
                          {/* Left Trim Handle */}
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedClipId(clip.id);
                              dragRef.current = {
                                mode: "trim-left",
                                clipId: clip.id,
                                startX: e.clientX,
                                origStart: clip.start,
                                origDuration: clip.duration,
                                origTrim: clip.trimStart,
                              };
                            }}
                            className="absolute bottom-0 left-0 top-0 w-2.5 cursor-ew-resize rounded-l-md hover:bg-white/40"
                          />
                          <span className="relative z-10 truncate">{clip.name}</span>
                          {clip.easyEase !== false && (
                            <span className="ml-1 shrink-0 rounded bg-white/20 px-1 text-[9px] font-bold">EE</span>
                          )}
                          {/* Right Trim Handle */}
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedClipId(clip.id);
                              dragRef.current = {
                                mode: "trim-right",
                                clipId: clip.id,
                                startX: e.clientX,
                                origStart: clip.start,
                                origDuration: clip.duration,
                              };
                            }}
                            className="absolute bottom-0 right-0 top-0 w-2.5 cursor-ew-resize rounded-r-md hover:bg-white/40"
                          />
                        </div>
                      );
                    })}
                </div>
              ))}

              {/* Magnetic Snap Guide Line */}
              {snapLineTime !== null && (
                <div
                  style={{ left: snapLineTime * timelineZoom }}
                  className="pointer-events-none absolute bottom-0 top-0 z-10 w-[2px] bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]"
                />
              )}

              {/* Playhead Needle */}
              <div
                ref={playheadNeedleRef}
                style={{ left: currentTime * timelineZoom }}
                className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-[#FF5364]"
              >
                <div className="h-3 w-3 -translate-x-[5px] rounded-b-sm bg-[#FF5364]" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* VIDEO EXPORT MODAL */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Ekspor Video Editor</h3>
              <button type="button" onClick={onCloseExportModal} className="text-xs text-slate-400 cursor-pointer">
                Tutup
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <p>
                Resolusi aktif: <strong className="font-mono">{data.width}×{data.height}px</strong> · Durasi{" "}
                <strong className="font-mono">{data.duration}s</strong> ({data.fps} fps).
              </p>
              <p className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                Ekspor video langsung dari browser menggunakan MediaRecorder menghasilkan file <strong>WebM (VP9)</strong> real-time. Untuk transcoding MP4 H.264 server-side diperlukan integrasi FFmpeg.
              </p>
              {exportingWebm && (
                <div className="space-y-1">
                  <div className="flex justify-between font-semibold text-[#FF5364]">
                    <span>Merender Video...</span>
                    <span className="font-mono">{exportProgress}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className="h-full bg-[#FF5364] transition-all" style={{ width: `${exportProgress}%` }} />
                  </div>
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={exportingWebm}
                onClick={handleExportFramePng}
                className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 cursor-pointer"
              >
                Ekspor Frame PNG
              </button>
              <button
                type="button"
                disabled={exportingWebm}
                onClick={handleExportWebm}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FF5364] px-4 text-xs font-bold text-white hover:bg-[#F04456] disabled:opacity-50 cursor-pointer"
              >
                <Download size={14} />
                <span>{exportingWebm ? "Merender..." : "Render Video (.webm)"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
