import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import DOMPurify from "dompurify";
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDown,
  ArrowDownToLine,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  Bold,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Columns2,
  Copy,
  Crop,
  Download,
  Expand,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Frame,
  Grid,
  GripHorizontal,
  Group,
  Hand,
  Hexagon,
  Home,
  Image as ImageIcon,
  Italic,
  Keyboard,
  Layers,
  Layers2,
  LayoutGrid,
  LayoutTemplate,
  Lightbulb,
  Link2,
  Link2Off,
  Loader2,
  Lock,
  Maximize2,
  Menu,
  MessageSquare,
  Minus,
  MousePointer2,
  Palette,
  PenTool,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Search,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Star,
  Trash2,
  Type,
  Underline,
  Undo2,
  Ungroup,
  Unlock,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppSelect } from "../../../components/ui/select";
import { api, fileUrl } from "../../../lib/api";
import {
  ARTBOARD_PRESETS,
  DEFAULT_PHOTO_BASIC,
  DEFAULT_PHOTO_COLOR,
  DEFAULT_PHOTO_FILTERS,
  DEFAULT_PHOTO_HARMONIZE,
  DEFAULT_PHOTO_RELIGHT,
  uid,
  type AiStatusInfo,
  type Artboard,
  type BackdropColorProfile,
  type BrandKit,
  type FillStyle,
  type GraphicNode,
  type GraphicNodeType,
  type GraphicProjectData,
  type PathPoint,
  type StudioAsset,
  type StudioPresenceUser,
  type StudioRole,
} from "../studioTypes";
import { exportGraphicArtboards, triggerDownload } from "../studioExporters";
import { createSampleStudioPhotoDataUrl } from "../studioTemplatesData";
import {
  TYPOGRAPHY_PAIRINGS,
  TYPOGRAPHY_PAIRING_CATEGORIES,
  buildPairingNodes,
  type TypographyPairingCategory,
  type TypographyPairingTemplate,
} from "../typographyPairings";
import {
  formatBytesShort,
  stripImageMetadataAndBuildBlob,
  type MetadataStripResult,
} from "../metadataCleaner";
import AdjustedImageNodeView from "./AdjustedImageNodeView";
import StudioColorPicker from "../components/StudioColorPicker";
import { AdjustTabInspector, type RetouchToolId } from "./PhotoInspectorPanel";
import type { BgRemovalOptions } from "./bgRemovalEngine";
import { sampleArtboardBackdropForNode } from "./harmonizeRelightEngine";
import { smartExpandImageCanvas, smartRemoveBackgroundCanvas } from "./photoPixelEngine";
import FontPickerDropdown from "../components/FontPickerDropdown";
import { ensureStudioFontLoaded } from "../fontLibrary";
import IconPackBrowser from "../components/IconPackBrowser";
import ShapePackBrowser from "../components/ShapePackBrowser";
import PatternPackBrowser from "../components/PatternPackBrowser";
import UiUxTemplateThumb from "../components/UiUxTemplateThumb";
import {
  UI_UX_TEMPLATES,
  UI_UX_CATEGORIES,
  UI_UX_COMPLEXITY_FILTERS,
  UI_SVG_BARCODE,
  UI_SVG_QR_DARK,
  buildUiUxNodes,
  type UiUxCategory,
  type UiUxComplexity,
  type UiUxTemplate,
} from "../uiUxKitData";

export type GraphicTool =
  | "select"
  | "hand"
  | "frame"
  | "section"
  | "slice"
  | "rect"
  | "circle"
  | "line"
  | "arrow"
  | "polygon"
  | "star"
  | "pen_crop"
  | "pen_vector"
  | "draw"
  | "text";

type LeftDrawerTab = "elements" | "text" | "pen" | "frames" | "media" | "brand" | "metadata" | null;
type InspectorTab = "design" | "layers" | "photo";
type TopDropdownId = "menu" | "tabs" | null;

export interface GraphicDesignEditorProps {
  data: GraphicProjectData;
  onChange: (next: GraphicProjectData) => void;
  brandKit: BrandKit;
  assets: StudioAsset[];
  onUploadAsset: (file: File) => Promise<StudioAsset | null>;
  projectName: string;
  onRenameProject?: (nextName: string) => void;
  savingState?: "saved" | "saving" | "dirty";
  onExportLogged: (format: string, detail: string) => void;
  exportModalOpen: boolean;
  onOpenExportModal?: () => void;
  onCloseExportModal: () => void;
  zoom: number;
  onZoomChange: (z: number) => void;
  aiStatus: AiStatusInfo;
  initialRightTab?: "properties" | "adjust" | "effects" | "retouch" | "layers";
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSaveNow?: () => void;
  onSaveSnapshot?: () => void;
  onSaveAsTemplate?: () => void;
  onBackToConsole?: () => void;
  headerRightSlot?: React.ReactNode;
  openProjectTabs?: Array<{ id: string; name: string }>;
  activeProjectId?: string | null;
  onSwitchProjectTab?: (id: string) => void;
  onCloseProjectTab?: (id: string) => void;
  onNewProjectTab?: () => void;
  myRole?: StudioRole;
  collabStatus?: "idle" | "connecting" | "connected" | "reconnecting";
  presence?: StudioPresenceUser[];
  remoteCursors?: Map<string, StudioPresenceUser>;
  myClientId?: string | null;
  onCursorMove?: (payload: {
    x: number | null;
    y: number | null;
    artboardId?: string | null;
    selectedIds?: string[];
    editingNodeId?: string | null;
  }) => void;
  onOpenShareModal?: () => void;
  onOpenComments?: () => void;
  commentsCount?: number;
  onSelectionChange?: (selectedIds: string[], editingNodeId: string | null) => void;
}

function PresenceAvatarChip({
  name,
  avatarUrl,
  color,
  title,
}: {
  name?: string;
  avatarUrl?: string | null;
  color: string;
  title: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);
  const av = avatarUrl ? fileUrl(avatarUrl) : "";
  return (
    <div
      title={title}
      className="relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-brand/10 text-[10.5px] font-bold text-ink shadow-xs ring-2 select-none"
      style={{ borderColor: color, boxShadow: `0 0 0 2px ${color}` }}
    >
      {av && !imgFailed ? (
        <img
          src={av}
          alt={name || ""}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        (name || "U").trim().charAt(0).toUpperCase()
      )}
    </div>
  );
}

function cssFill(fill?: FillStyle): string {
  if (!fill) return "#181920";
  if (fill.type === "linear") {
    return `linear-gradient(${fill.gradientAngle ?? 135}deg, ${fill.gradientFrom || fill.color || "#181920"}, ${
      fill.gradientTo || "#FF5364"
    })`;
  }
  if (fill.type === "radial") {
    return `radial-gradient(circle, ${fill.gradientFrom || fill.color || "#FF5364"}, ${fill.gradientTo || "#181920"})`;
  }
  return fill.color || "#181920";
}

function createPolygonPoints(sides: number): string {
  return Array.from({ length: Math.max(3, sides) })
    .map((_, i) => {
      const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
      return `${(50 + 48 * Math.cos(a)).toFixed(1)},${(50 + 48 * Math.sin(a)).toFixed(1)}`;
    })
    .join(" ");
}

function createStarPoints(pts = 5): string {
  return Array.from({ length: pts * 2 })
    .map((_, i) => {
      const r = i % 2 === 0 ? 48 : 21;
      const a = (i * Math.PI) / pts - Math.PI / 2;
      return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
    })
    .join(" ");
}

function sanitizeIconSvgBody(rawBody: string): string {
  const wrapped = `<svg xmlns="http://www.w3.org/2000/svg">${rawBody || ""}</svg>`;
  const clean = DOMPurify.sanitize(wrapped, {
    USE_PROFILES: { svg: true, svgFilters: true },
  });
  const match = clean.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/i);
  return match ? match[1] : "";
}

function isDarkHexColor(hex?: string): boolean {
  const clean = (hex || "#FFFFFF").replace("#", "").trim();
  const full =
    clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "F").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return false;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 145;
}

function renderSvgMaskClipPath(mask: GraphicNode, clipId: string, scale = 1) {
  if (mask.type === "icon") return null;
  const mw = mask.width * scale;
  const mh = mask.height * scale;
  const cx = mask.x * scale + mw / 2;
  const cy = mask.y * scale + mh / 2;
  const transform = `translate(${cx} ${cy}) rotate(${mask.rotation || 0}) scale(${mask.flipX ? -1 : 1} ${mask.flipY ? -1 : 1}) translate(${-mw / 2} ${-mh / 2})`;
  let shapeEl: React.ReactNode;
  if (mask.type === "circle") {
    shapeEl = <ellipse cx={mw / 2} cy={mh / 2} rx={mw / 2} ry={mh / 2} transform={transform} />;
  } else if (mask.type === "polygon") {
    const sides = Math.max(3, mask.polygonSides ?? 6);
    const pts = Array.from({ length: sides })
      .map((_, i) => {
        const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
        return `${(mw / 2 + (mw / 2) * Math.cos(a)).toFixed(1)},${(mh / 2 + (mh / 2) * Math.sin(a)).toFixed(1)}`;
      })
      .join(" ");
    shapeEl = <polygon points={pts} transform={transform} />;
  } else if (mask.type === "star") {
    const outerR = Math.min(mw, mh) / 2;
    const innerR = outerR * 0.44;
    const pts = Array.from({ length: 10 })
      .map((_, i) => {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        return `${(mw / 2 + r * Math.cos(a)).toFixed(1)},${(mh / 2 + r * Math.sin(a)).toFixed(1)}`;
      })
      .join(" ");
    shapeEl = <polygon points={pts} transform={transform} />;
  } else if (mask.type === "path" && mask.points && mask.points.length >= 3) {
    const d =
      mask.points
        .map((pt, idx) => {
          const px = (pt.x * mw).toFixed(1);
          const py = (pt.y * mh).toFixed(1);
          if (idx === 0) return `M ${px} ${py}`;
          if (pt.cx !== undefined && pt.cy !== undefined) {
            return `Q ${(pt.cx * mw).toFixed(1)} ${(pt.cy * mh).toFixed(1)} ${px} ${py}`;
          }
          return `L ${px} ${py}`;
        })
        .join(" ") + " Z";
    shapeEl = <path d={d} transform={transform} />;
  } else {
    const r = Math.min((mask.cornerRadius ?? 0) * scale, mw / 2, mh / 2);
    shapeEl = <rect x={0} y={0} width={mw} height={mh} rx={r} ry={r} transform={transform} />;
  }
  return (
    <clipPath key={clipId} id={clipId} clipPathUnits="userSpaceOnUse">
      {shapeEl}
    </clipPath>
  );
}

function buildClipWrapperStyle(
  mask: GraphicNode | undefined,
  clipId: string,
  abW: number,
  abH: number,
  scale = 1
): React.CSSProperties {
  if (!mask) return {};
  if (mask.type === "icon" && mask.svgBody) {
    const w = Math.max(1, Math.round(abW * scale));
    const h = Math.max(1, Math.round(abH * scale));
    const mw = mask.width * scale;
    const mh = mask.height * scale;
    const cx = mask.x * scale + mw / 2;
    const cy = mask.y * scale + mh / 2;
    const transform = `translate(${cx} ${cy}) rotate(${mask.rotation || 0}) scale(${mask.flipX ? -1 : 1} ${mask.flipY ? -1 : 1}) translate(${-mw / 2} ${-mh / 2})`;
    const safeBody = sanitizeIconSvgBody(mask.svgBody).replace(/currentColor/gi, "#000000");
    const vb = mask.svgViewBox || "0 0 24 24";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g transform="${transform}"><svg x="0" y="0" width="${mw}" height="${mh}" viewBox="${vb}" fill="#000000" color="#000000">${safeBody}</svg></g></svg>`;
    const maskUrl = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
    return {
      WebkitMaskImage: maskUrl,
      maskImage: maskUrl,
      WebkitMaskRepeat: "no-repeat",
      maskRepeat: "no-repeat",
      WebkitMaskSize: "100% 100%",
      maskSize: "100% 100%",
    };
  }
  return { clipPath: `url(#${clipId})` };
}

const PANEL_POS_STORAGE_KEY = "aslistudio_panel_pos_v3";

function loadSavedPanelPositions(): { left: { x: number; y: number }; right: { x: number; y: number } } {
  const fallback = { left: { x: 16, y: 16 }, right: { x: 0, y: 0 } };
  try {
    const raw = localStorage.getItem(PANEL_POS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      left: {
        x: typeof parsed?.left?.x === "number" ? parsed.left.x : 16,
        y: typeof parsed?.left?.y === "number" ? Math.max(16, parsed.left.y) : 16,
      },
      right: {
        x: typeof parsed?.right?.x === "number" ? parsed.right.x : 0,
        y: typeof parsed?.right?.y === "number" ? parsed.right.y : 0,
      },
    };
  } catch {
    return fallback;
  }
}

function buildCurvedTextSvg(node: GraphicNode) {
  const curve = node.textCurve || 0;
  const w = Math.max(120, node.width);
  const h = Math.max(60, node.height);
  const midY = h / 2;
  const ctrlY = midY - curve * 1.3;
  const pathId = `arc_${node.id}`;
  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} className="overflow-visible pointer-events-none">
      <defs>
        <path id={pathId} d={`M 8 ${midY} Q ${w / 2} ${ctrlY} ${w - 8} ${midY}`} fill="none" />
      </defs>
      <text
        fill={node.fill?.color || "#FFFFFF"}
        fontFamily={node.fontFamily || "DM Sans"}
        fontSize={node.fontSize || 36}
        fontWeight={node.fontWeight || 700}
        letterSpacing={node.letterSpacing || 0}
      >
        <textPath href={`#${pathId}`} startOffset="50%" textAnchor="middle">
          {node.text || "Curved Text"}
        </textPath>
      </text>
    </svg>
  );
}

let sharedTextMetricsCtx: CanvasRenderingContext2D | null = null;
function getTextMetricsCtx(): CanvasRenderingContext2D | null {
  if (sharedTextMetricsCtx) return sharedTextMetricsCtx;
  if (typeof document === "undefined") return null;
  try {
    const c = document.createElement("canvas");
    sharedTextMetricsCtx = c.getContext("2d");
  } catch {
    sharedTextMetricsCtx = null;
  }
  return sharedTextMetricsCtx;
}

/**
 * Computes the vertical shift (in unscaled canvas px) needed to visually center
 * the rendered glyph ink inside CSS's line-box so fonts with large descender space
 * (e.g. Bebas Neue, Oswald, Anton, uppercase headlines) have equal top & bottom margins.
 */
function computeVisualTextShiftY(opts: {
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fontStyle?: string;
  letterSpacing?: number;
  textTransform?: string;
  maxWidth: number;
}): number {
  const ctx = getTextMetricsCtx();
  if (!ctx) return 0;

  const fs = Math.max(8, Number(opts.fontSize) || 48);
  const raw = String(opts.text || "Teks");
  const transformed =
    opts.textTransform === "uppercase"
      ? raw.toUpperCase()
      : opts.textTransform === "lowercase"
        ? raw.toLowerCase()
        : opts.textTransform === "capitalize"
          ? raw.replace(/\b\w/g, (ch) => ch.toUpperCase())
          : raw;

  ctx.save();
  ctx.font = `${opts.fontStyle || "normal"} ${opts.fontWeight || 700} ${fs}px "${opts.fontFamily || "DM Sans"}", "DM Sans", sans-serif`;
  ctx.textBaseline = "alphabetic";

  const ls = Number(opts.letterSpacing) || 0;
  const maxW = Math.max(20, Number(opts.maxWidth) || 300);
  const measureW = (line: string) => {
    if (!line) return 0;
    const base = ctx.measureText(line).width;
    return Math.max(0, base + Math.max(0, line.length - 1) * ls);
  };

  const visualLines: string[] = [];
  for (const para of transformed.split("\n")) {
    if (!para) {
      visualLines.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const w of words) {
      const cand = current ? `${current} ${w}` : w;
      if (current && measureW(cand) > maxW) {
        visualLines.push(current);
        current = w;
      } else {
        current = cand;
      }
    }
    if (current) visualLines.push(current);
  }

  const nonEmpty = visualLines.filter((l) => l.trim().length > 0);
  const firstSample = nonEmpty[0] || "H";
  const lastSample = nonEmpty[nonEmpty.length - 1] || firstSample;

  const mFirst = ctx.measureText(firstSample);
  const mLast = firstSample === lastSample ? mFirst : ctx.measureText(lastSample);
  ctx.restore();

  const fontAscent = mFirst.fontBoundingBoxAscent ?? fs * 0.78;
  const fontDescent = mLast.fontBoundingBoxDescent ?? fs * 0.22;
  const actualAscent = mFirst.actualBoundingBoxAscent ?? fontAscent * 0.92;
  const actualDescent = mLast.actualBoundingBoxDescent ?? 0;

  const topGap = fontAscent - actualAscent;
  const bottomGap = fontDescent - actualDescent;
  const shift = (bottomGap - topGap) / 2;
  if (!Number.isFinite(shift)) return 0;
  return Math.max(-fs * 0.35, Math.min(fs * 0.35, shift));
}

const STUDIO_INPUT =
  "h-8 w-full rounded-lg border border-border bg-surface2 px-2.5 text-xs font-medium text-ink outline-none focus:border-brand tabular-nums";

function resolveEditorImgSrc(raw?: string): string {
  if (!raw) return "";
  if (raw.startsWith("data:") || raw.startsWith("blob:") || raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw;
  }
  return fileUrl(raw);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Gagal membaca file"));
    reader.readAsDataURL(file);
  });
}

function SafeStudioThumb({
  src,
  alt,
  className = "h-20 w-full object-cover",
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const resolved = useMemo(() => resolveEditorImgSrc(src), [src]);

  useEffect(() => {
    setBroken(false);
  }, [resolved]);

  if (!resolved || broken) {
    return (
      <div className={`flex items-center justify-center bg-surface2 text-sub ${className}`}>
        <ImageIcon size={20} />
      </div>
    );
  }
  return <img src={resolved} alt={alt} onError={() => setBroken(true)} className={className} />;
}

/**
 * Live miniature renderer for multi-layer typography pairings.
 * Faithfully scales every layer (highlight boxes, hollow outline echoes,
 * overlapping script/serif lockups, dividers, rotated stamps) so cards match
 * the user's GRAVITY V2, Opposites Attract, and Editorial reference boards.
 */
const TypographyPairingThumb = React.memo(function TypographyPairingThumb({
  tpl,
}: {
  tpl: TypographyPairingTemplate;
}) {
  const bw = Math.max(240, tpl.boxWidth || 560);
  const bh = Math.max(120, tpl.boxHeight || 260);
  const stageW = 160;
  const stageH = 104;
  const scale = Math.min((stageW - 14) / bw, (stageH - 14) / bh);
  const scaledW = bw * scale;
  const scaledH = bh * scale;
  const offsetX = (stageW - scaledW) / 2;
  const offsetY = (stageH - scaledH) / 2;

  return (
    <div
      className="relative w-full overflow-hidden"
      style={{
        height: stageH,
        backgroundColor: tpl.previewBg || "#0A0B0E",
      }}
    >
      <div
        className="pointer-events-none absolute origin-top-left"
        style={{
          left: offsetX,
          top: offsetY,
          width: bw,
          height: bh,
          transform: `scale(${scale})`,
        }}
      >
        {tpl.layers.map((layer, idx) => {
          if (layer.kind === "rect") {
            return (
              <div
                key={idx}
                style={{
                  position: "absolute",
                  left: layer.dx,
                  top: layer.dy,
                  width: layer.width,
                  height: layer.height,
                  backgroundColor: layer.color || "#2563EB",
                  borderRadius: layer.cornerRadius || 0,
                  border:
                    layer.textOutlineWidth && layer.textOutlineColor
                      ? `${layer.textOutlineWidth}px solid ${layer.textOutlineColor}`
                      : undefined,
                  opacity: layer.opacity ?? 1,
                  transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
                }}
              />
            );
          }

          const hasBg = Boolean(layer.textBgColor && layer.textBgColor !== "transparent");
          const hasOutline = Boolean(layer.textOutlineWidth && layer.textOutlineColor);
          const isHollow = hasOutline && (layer.color === "transparent" || layer.color === "rgba(0,0,0,0)");

          return (
            <div
              key={idx}
              style={{
                position: "absolute",
                left: layer.dx,
                top: layer.dy,
                width: layer.width,
                height: layer.height,
                fontFamily: `"${layer.fontFamily || tpl.headingFont}", sans-serif`,
                fontSize: layer.fontSize || 48,
                fontWeight: layer.fontWeight || 700,
                fontStyle: layer.fontStyle || "normal",
                textAlign: layer.textAlign || "left",
                lineHeight: layer.lineHeight ?? 1.08,
                letterSpacing: `${layer.letterSpacing || 0}px`,
                textTransform: layer.textTransform || "none",
                color: isHollow ? "transparent" : layer.color || "#FFFFFF",
                opacity: layer.opacity ?? 1,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                overflow: "visible",
                transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
                WebkitTextStroke: hasOutline
                  ? `${!isHollow && layer.textOutlineWidth ? layer.textOutlineWidth * 2 : layer.textOutlineWidth}px ${layer.textOutlineColor}`
                  : undefined,
                paintOrder: hasOutline ? "stroke fill" : undefined,
              }}
            >
              {hasBg ? (
                <span
                  style={{
                    display: "inline-block",
                    backgroundColor: layer.textBgColor,
                    padding: "4px 10px",
                    borderRadius: 4,
                    boxDecorationBreak: "clone",
                    WebkitBoxDecorationBreak: "clone",
                  }}
                >
                  {layer.text}
                </span>
              ) : (
                layer.text
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

export default function GraphicDesignEditor({
  data,
  onChange,
  brandKit,
  assets,
  onUploadAsset,
  projectName,
  onRenameProject,
  savingState: _savingState = "saved",
  onExportLogged,
  exportModalOpen,
  onOpenExportModal,
  onCloseExportModal,
  zoom,
  onZoomChange,
  aiStatus,
  initialRightTab,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  onSaveNow,
  onSaveSnapshot,
  onSaveAsTemplate,
  onBackToConsole,
  headerRightSlot,
  openProjectTabs,
  activeProjectId,
  onSwitchProjectTab,
  onCloseProjectTab,
  onNewProjectTab,
  myRole = "owner",
  collabStatus = "idle",
  presence = [],
  remoteCursors,
  myClientId = null,
  onCursorMove,
  onOpenShareModal,
  onOpenComments,
  commentsCount = 0,
  onSelectionChange,
}: GraphicDesignEditorProps) {
  const isReadOnly = myRole === "viewer" || myRole === "commenter";
  const safeData: GraphicProjectData = useMemo(() => {
    const artboards =
      Array.isArray(data?.artboards) && data.artboards.length > 0
        ? data.artboards
        : [
            {
              id: "ab_1",
              name: "Slide 1",
              x: 120,
              y: 100,
              width: 1080,
              height: 1350,
              background: { type: "solid" as const, color: "#FFFFFF" },
            },
          ];
    return {
      artboards,
      nodes: Array.isArray(data?.nodes) ? data.nodes : [],
      guides: Array.isArray(data?.guides) ? data.guides : [],
      recentColors: Array.isArray(data?.recentColors) ? data.recentColors : [],
    };
  }, [data]);

  // Selection & Navigation State
  const [activeTool, setActiveTool] = useState<GraphicTool>("select");
  const [openDropdown, setOpenDropdown] = useState<TopDropdownId>(null);
  const [leftDrawer, setLeftDrawer] = useState<LeftDrawerTab>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>(() =>
    initialRightTab === "adjust" || initialRightTab === "retouch"
      ? "photo"
      : initialRightTab === "layers"
        ? "layers"
        : "design"
  );
  const [photoSubMode, setPhotoSubMode] = useState<"basic" | "professional" | "studio" | "retouching">(() =>
    initialRightTab === "retouch" ? "retouching" : "basic"
  );

  const [activeArtboardId, setActiveArtboardId] = useState<string>(safeData.artboards[0].id);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<GraphicNode[]>([]);

  // Floating HUD State
  const [slidesStripOpen, setSlidesStripOpen] = useState(true);
  const [showSocialMargins, setShowSocialMargins] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [lockAspect, setLockAspect] = useState(true);
  const [layoutSectionEnabled, setLayoutSectionEnabled] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [fontMetricsTick, setFontMetricsTick] = useState(0);

  useEffect(() => {
    if (typeof document === "undefined" || !("fonts" in document)) return;
    let cancelled = false;
    const bump = () => {
      if (!cancelled) setFontMetricsTick((t) => t + 1);
    };
    document.fonts.ready.then(bump).catch(() => {});
    document.fonts.addEventListener("loadingdone", bump);
    return () => {
      cancelled = true;
      document.fonts.removeEventListener("loadingdone", bump);
    };
  }, []);

  // Ensure any non-Google fonts (Fontshare, Open Foundry, etc.) used in loaded project load automatically
  const usedFontFamiliesKey = useMemo(() => {
    const set = new Set<string>();
    for (const n of safeData.nodes) {
      if (n.type === "text" && n.fontFamily) set.add(n.fontFamily);
    }
    for (const bf of brandKit.fonts || []) {
      if (bf.family) set.add(bf.family);
    }
    return Array.from(set).sort().join("|");
  }, [safeData.nodes, brandKit.fonts]);

  useEffect(() => {
    if (!usedFontFamiliesKey) return;
    for (const fam of usedFontFamiliesKey.split("|")) {
      if (fam) ensureStudioFontLoaded(fam);
    }
  }, [usedFontFamiliesKey]);

  // Canvas Pan, Marquee Selection & Spacebar
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [snapGuides, setSnapGuides] = useState<{ x?: number; y?: number }>({});
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Context Menu
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string | null } | null>(null);

  // Pen & Freehand Drawing
  const [penDraft, setPenDraft] = useState<Array<{ x: number; y: number }>>([]);
  const [drawStroke, setDrawStroke] = useState<Array<{ x: number; y: number }>>([]);

  // Photo Retouching & AI State
  const [histogram, setHistogram] = useState<{ r: number[]; g: number[]; b: number[] }>(() => ({
    r: Array(64).fill(0),
    g: Array(64).fill(0),
    b: Array(64).fill(0),
  }));
  const [compareSplit, setCompareSplit] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [activeRetouchTool, setActiveRetouchTool] = useState<RetouchToolId | null>(null);
  const [brushSize, setBrushSize] = useState(28);
  const [brushOpacity, setBrushOpacity] = useState(85);
  const [brushHardness, setBrushHardness] = useState(65);
  const [brushColor, setBrushColor] = useState("#FF5364");
  const [cloneSource, setCloneSource] = useState<{ x: number; y: number } | null>(null);
  const [aiBusy, setAiBusy] = useState<"remove_bg" | "expand" | "harmonize" | null>(null);

  // Left Drawer Filters & Custom Frame Inputs
  const [elementsSubTab, setElementsSubTab] = useState<"uiux" | "icons" | "shapes" | "patterns">("uiux");
  const [uiUxQuery, setUiUxQuery] = useState("");
  const [uiUxCategory, setUiUxCategory] = useState<"Semua" | UiUxCategory>("Semua");
  const [uiUxLevel, setUiUxLevel] = useState<"Semua" | UiUxComplexity>("Semua");
  const [pairingQuery, setPairingQuery] = useState("");
  const [pairingCategory, setPairingCategory] = useState<"Semua" | TypographyPairingCategory>("Semua");
  const [customW, setCustomW] = useState(1080);
  const [customH, setCustomH] = useState(1350);

  // Inline Metadata Stripper inside Left Drawer
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaResults, setMetaResults] = useState<MetadataStripResult[]>([]);
  const metaInputRef = useRef<HTMLInputElement>(null);

  // Export Settings
  const [exportFormat, setExportFormat] = useState<"png" | "jpg" | "svg" | "pdf">("png");
  const [exportScale, setExportScale] = useState<number>(2);
  const [exportQuality, setExportQuality] = useState<number>(0.94);
  const [exportTransparent, setExportTransparent] = useState<boolean>(false);
  const [exportScope, setExportScope] = useState<"active" | "all">("active");
  const [exportStripExif, setExportStripExif] = useState<boolean>(true);
  const [exportBusy, setExportBusy] = useState(false);

  // Inline project title edit
  const [titleDraft, setTitleDraft] = useState(projectName);
  useEffect(() => setTitleDraft(projectName), [projectName]);

  // Draggable Floating Left Tool Dock & Right Inspector Positions (persisted locally)
  const [panelPositions, setPanelPositions] = useState(loadSavedPanelPositions);
  const persistPanelPositions = useCallback((next: { left: { x: number; y: number }; right: { x: number; y: number } }) => {
    setPanelPositions(next);
    try {
      localStorage.setItem(PANEL_POS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }, []);

  const startDragLeftDock = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = panelPositions.left.x;
      const origY = panelPositions.left.y;
      let latest = panelPositions;
      const onMove = (mv: PointerEvent) => {
        const vpRect = viewportRef.current?.getBoundingClientRect();
        const maxX = Math.max(16, (vpRect?.width || window.innerWidth) - 72);
        const maxY = Math.max(16, (vpRect?.height || window.innerHeight) - 360);
        const nx = Math.max(12, Math.min(maxX, Math.round(origX + (mv.clientX - startX))));
        const ny = Math.max(16, Math.min(maxY, Math.round(origY + (mv.clientY - startY))));
        latest = { ...latest, left: { x: nx, y: ny } };
        setPanelPositions(latest);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        persistPanelPositions(latest);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [panelPositions, persistPanelPositions]
  );

  const startDragRightPanel = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = panelPositions.right.x;
      const origY = panelPositions.right.y;
      let latest = panelPositions;
      const onMove = (mv: PointerEvent) => {
        const vpRect = viewportRef.current?.getBoundingClientRect();
        const vpW = vpRect?.width || window.innerWidth;
        const vpH = vpRect?.height || window.innerHeight;
        // right offset: 0 = default right:16; negative moves left toward center/left edge
        const minDx = -(vpW - 348);
        const maxDx = 0;
        const minDy = 0;
        const maxDy = Math.max(0, vpH - 340);
        const nx = Math.max(minDx, Math.min(maxDx, Math.round(origX + (mv.clientX - startX))));
        const ny = Math.max(minDy, Math.min(maxDy, Math.round(origY + (mv.clientY - startY))));
        latest = { ...latest, right: { x: nx, y: ny } };
        setPanelPositions(latest);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        persistPanelPositions(latest);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [panelPositions, persistPanelPositions]
  );

  const resetLeftDockPos = useCallback(() => {
    persistPanelPositions({ ...panelPositions, left: { x: 16, y: 16 } });
    toast.success("Posisi panel tools kiri dikembalikan");
  }, [panelPositions, persistPanelPositions]);

  const resetRightPanelPos = useCallback(() => {
    persistPanelPositions({ ...panelPositions, right: { x: 0, y: 0 } });
    toast.success("Posisi panel inspektor kanan dikembalikan");
  }, [panelPositions, persistPanelPositions]);

  const resetAllPanelPositions = useCallback(() => {
    persistPanelPositions({ left: { x: 16, y: 16 }, right: { x: 0, y: 0 } });
    toast.success("Posisi panel kiri & kanan dikembalikan ke default");
  }, [persistPanelPositions]);

  const hasMovedPanels =
    panelPositions.left.x !== 16 ||
    panelPositions.left.y !== 16 ||
    panelPositions.right.x !== 0 ||
    panelPositions.right.y !== 0;

  // Refs for smooth RAF drag/pan/resize
  const viewportRef = useRef<HTMLDivElement>(null);
  const fileUploadRef = useRef<HTMLInputElement>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const safeDataRef = useRef(safeData);
  safeDataRef.current = safeData;

  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const marqueeDragRef = useRef<{
    startX: number;
    startY: number;
    baseSelected: string[];
    additive: boolean;
  } | null>(null);
  const dragOpRef = useRef<{
    mode: "move" | "resize" | "rotate";
    handle?: string;
    startClientX: number;
    startClientY: number;
    origNodes: Map<
      string,
      { x: number; y: number; width: number; height: number; rotation: number; fontSize?: number; cornerRadius?: number }
    >;
    groupBox?: { x: number; y: number; width: number; height: number };
    centerClient?: { x: number; y: number };
    artboardId: string;
  } | null>(null);
  const rafMoveRef = useRef<number>(0);

  // Active Artboard & Selection Computations
  const activeArtboard: Artboard = useMemo(() => {
    return safeData.artboards.find((a) => a.id === activeArtboardId) || safeData.artboards[0];
  }, [safeData.artboards, activeArtboardId]);

  useEffect(() => {
    if (!safeData.artboards.some((a) => a.id === activeArtboardId)) {
      setActiveArtboardId(safeData.artboards[0].id);
    }
  }, [safeData.artboards, activeArtboardId]);

  const activeArtboardNodes = useMemo(
    () => safeData.nodes.filter((n) => n.artboardId === activeArtboard.id),
    [safeData.nodes, activeArtboard.id]
  );

  const availableImagesOnArtboard = useMemo(
    () => activeArtboardNodes.filter((n) => n.type === "image"),
    [activeArtboardNodes]
  );

  const selectedNodes = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const set = new Set(selectedIds);
    return safeData.nodes.filter((n) => set.has(n.id));
  }, [safeData.nodes, selectedIds]);

  const isSingleGroupSelected = useMemo(() => {
    if (selectedNodes.length < 2) return false;
    const gid = selectedNodes[0]?.groupId;
    return Boolean(gid) && selectedNodes.every((n) => n.groupId === gid);
  }, [selectedNodes]);

  const hasGroupedSelection = useMemo(
    () => selectedNodes.some((n) => Boolean(n.groupId)),
    [selectedNodes]
  );

  const primarySelectedNode = useMemo(() => {
    if (selectedIds.length === 0) return null;
    return safeData.nodes.find((n) => n.id === selectedIds[0]) || null;
  }, [safeData.nodes, selectedIds]);

  const activeImageNode = useMemo(() => {
    if (primarySelectedNode?.type === "image") return primarySelectedNode;
    return null;
  }, [primarySelectedNode]);

  const filteredPairings = useMemo(() => {
    const q = pairingQuery.trim().toLowerCase();
    return TYPOGRAPHY_PAIRINGS.filter((p) => {
      if (pairingCategory !== "Semua" && p.category !== pairingCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.headingFont.toLowerCase().includes(q) ||
        p.bodyFont.toLowerCase().includes(q) ||
        p.fontsLabel.toLowerCase().includes(q)
      );
    });
  }, [pairingQuery, pairingCategory]);

  // Fit Active Artboard nicely in Center Viewport
  const fitArtboardToScreen = useCallback(
    (targetAb?: Artboard) => {
      const vp = viewportRef.current;
      const ab = targetAb || activeArtboard;
      if (!vp || !ab) return;
      const rect = vp.getBoundingClientRect();
      const availW = Math.max(320, rect.width - 420);
      const availH = Math.max(260, rect.height - 250);
      const fitZ = Math.max(0.15, Math.min(1.1, Math.min(availW / ab.width, availH / ab.height)));
      const rounded = Math.round(fitZ * 100) / 100;
      onZoomChange(rounded);
      const centerX = (rect.width - 332 + 64) / 2;
      const centerY = (rect.height + 56 - 110) / 2;
      setPan({
        x: Math.round(centerX - (ab.x + ab.width / 2) * rounded),
        y: Math.round(centerY - (ab.y + ab.height / 2) * rounded),
      });
    },
    [activeArtboard, onZoomChange]
  );

  // Fit on initial mount
  const didAutoFitRef = useRef(false);
  useEffect(() => {
    if (didAutoFitRef.current) return;
    didAutoFitRef.current = true;
    const t = setTimeout(() => fitArtboardToScreen(safeData.artboards[0]), 60);
    return () => clearTimeout(t);
  }, [fitArtboardToScreen, safeData.artboards]);

  // Notify collab hub about local selection & text editing (prevents remote overwrites on active nodes)
  useEffect(() => {
    onSelectionChange?.(selectedIds, editingTextId);
    onCursorMove?.({
      x: null,
      y: null,
      artboardId: activeArtboardId || null,
      selectedIds,
      editingNodeId: editingTextId,
    });
  }, [selectedIds, editingTextId, activeArtboardId, onSelectionChange, onCursorMove]);

  // Mutators
  const commit = useCallback(
    (next: GraphicProjectData) => {
      if (isReadOnly) return;
      onChange(next);
    },
    [onChange, isReadOnly]
  );

  const updateNodes = useCallback(
    (updater: (nodes: GraphicNode[]) => GraphicNode[]) => {
      commit({ ...safeDataRef.current, nodes: updater(safeDataRef.current.nodes) });
    },
    [commit]
  );

  const updateSelectedNode = useCallback(
    (patch: Partial<GraphicNode>) => {
      if (!primarySelectedNode) return;
      if (patch.fontFamily) {
        ensureStudioFontLoaded(patch.fontFamily);
      }
      updateNodes((nodes) => nodes.map((n) => (n.id === primarySelectedNode.id ? { ...n, ...patch } : n)));
    },
    [primarySelectedNode, updateNodes]
  );

  const updateActiveArtboard = useCallback(
    (patch: Partial<Artboard>) => {
      commit({
        ...safeDataRef.current,
        artboards: safeDataRef.current.artboards.map((a) => (a.id === activeArtboard.id ? { ...a, ...patch } : a)),
      });
    },
    [commit, activeArtboard.id]
  );

  // Artboard / Frame Operations
  const addArtboard = useCallback(
    (width = 1080, height = 1350, name?: string, bgColor = "#FFFFFF") => {
      const cur = safeDataRef.current;
      const rightmost = cur.artboards.reduce((acc, a) => Math.max(acc, a.x + a.width), 0);
      const newAb: Artboard = {
        id: uid("ab"),
        name: name || `Slide ${cur.artboards.length + 1}`,
        x: cur.artboards.length === 0 ? 120 : rightmost + 140,
        y: cur.artboards[0]?.y ?? 100,
        width,
        height,
        background: { type: "solid", color: bgColor },
      };
      commit({ ...cur, artboards: [...cur.artboards, newAb] });
      setActiveArtboardId(newAb.id);
      setSelectedIds([]);
      setTimeout(() => fitArtboardToScreen(newAb), 40);
      toast.success(`Frame "${newAb.name}" (${width}×${height}) ditambahkan`);
    },
    [commit, fitArtboardToScreen]
  );

  const duplicateActiveArtboard = useCallback(() => {
    const cur = safeDataRef.current;
    const rightmost = cur.artboards.reduce((acc, a) => Math.max(acc, a.x + a.width), 0);
    const newAbId = uid("ab");
    const clonedAb: Artboard = {
      ...activeArtboard,
      id: newAbId,
      name: `${activeArtboard.name} Copy`,
      x: rightmost + 140,
      background: { ...activeArtboard.background },
    };
    const clonedNodes = cur.nodes
      .filter((n) => n.artboardId === activeArtboard.id)
      .map((n) => ({
        ...n,
        id: uid("nd"),
        artboardId: newAbId,
        fill: { ...n.fill },
      }));
    commit({
      ...cur,
      artboards: [...cur.artboards, clonedAb],
      nodes: [...cur.nodes, ...clonedNodes],
    });
    setActiveArtboardId(newAbId);
    setSelectedIds([]);
    setTimeout(() => fitArtboardToScreen(clonedAb), 40);
    toast.success("Frame diduplikasi");
  }, [activeArtboard, commit, fitArtboardToScreen]);

  const deleteArtboard = useCallback(
    (abId: string) => {
      const cur = safeDataRef.current;
      if (cur.artboards.length <= 1) {
        toast.info("Minimal harus ada 1 Frame aktif");
        return;
      }
      const ARTBOARD_GAP = 140;
      const removedIdx = cur.artboards.findIndex((a) => a.id === abId);
      const startX = cur.artboards[0]?.x ?? 120;
      let cursorX = startX;
      const remaining = cur.artboards
        .filter((a) => a.id !== abId)
        .map((a) => {
          const next = a.x === cursorX ? a : { ...a, x: cursorX };
          cursorX += a.width + ARTBOARD_GAP;
          return next;
        });
      commit({
        ...cur,
        artboards: remaining,
        nodes: cur.nodes.filter((n) => n.artboardId !== abId),
      });
      if (activeArtboardId === abId) {
        const nextIdx = Math.max(0, Math.min(removedIdx === -1 ? 0 : removedIdx, remaining.length - 1));
        setActiveArtboardId(remaining[nextIdx].id);
        setSelectedIds([]);
      }
      toast.success("Frame dihapus");
    },
    [activeArtboardId, commit]
  );

  // Measure tight text box dimensions so Headline / Subjudul / Body fit snugly with balanced margins
  const measureTextBounds = useCallback(
    (opts: {
      text: string;
      fontFamily: string;
      fontSize: number;
      fontWeight: number;
      fontStyle?: string;
      lineHeight: number;
      letterSpacing?: number;
      textTransform?: string;
      maxWidth: number;
      preferExplicitWidth?: number;
    }) => {
      const rawText = String(opts.text || "Teks");
      const transformed =
        opts.textTransform === "uppercase"
          ? rawText.toUpperCase()
          : opts.textTransform === "lowercase"
            ? rawText.toLowerCase()
            : rawText;
      const fs = Math.max(8, Number(opts.fontSize) || 48);
      const lh = Math.max(0.95, Number(opts.lineHeight) || 1.08);
      const ls = Number(opts.letterSpacing) || 0;
      const maxW = Math.max(60, Math.round(opts.preferExplicitWidth ?? opts.maxWidth));
      const paragraphs = transformed.split("\n");

      let ctx: CanvasRenderingContext2D | null = null;
      try {
        const c = document.createElement("canvas");
        ctx = c.getContext("2d");
      } catch {}

      if (ctx) {
        const weight = opts.fontWeight || 700;
        const style = opts.fontStyle || "normal";
        ctx.font = `${style} ${weight} ${fs}px "${opts.fontFamily || "DM Sans"}", sans-serif`;
      }

      const measureLine = (line: string) => {
        if (!line) return 0;
        const base = ctx ? ctx.measureText(line).width : line.length * fs * 0.56;
        return Math.max(0, base + Math.max(0, line.length - 1) * ls);
      };

      let totalLines = 0;
      let widestLine = 0;
      for (const para of paragraphs) {
        const trimmed = para.length === 0 ? " " : para;
        const fullW = measureLine(trimmed);
        if (fullW <= maxW) {
          totalLines += 1;
          widestLine = Math.max(widestLine, fullW);
        } else {
          // Word-wrap to estimate exact rendered line count
          const words = trimmed.split(/\s+/);
          let current = "";
          for (const word of words) {
            const candidate = current ? `${current} ${word}` : word;
            const cw = measureLine(candidate);
            if (cw > maxW && current) {
              totalLines += 1;
              widestLine = Math.max(widestLine, measureLine(current));
              current = word;
            } else {
              current = candidate;
            }
          }
          if (current) {
            totalLines += 1;
            widestLine = Math.max(widestLine, measureLine(current));
          }
        }
      }

      const safetyPadX = Math.ceil(fs * 0.12);
      const fitW = opts.preferExplicitWidth
        ? Math.round(opts.preferExplicitWidth)
        : Math.max(40, Math.min(maxW, Math.ceil(widestLine + safetyPadX)));
      const fitH = Math.max(Math.ceil(fs * lh), Math.ceil(Math.max(1, totalLines) * fs * lh));
      return { width: fitW, height: fitH };
    },
    []
  );

  // Add Node Helpers
  const addNodeToActiveArtboard = useCallback(
    (type: GraphicNodeType, overrides: Partial<GraphicNode> = {}) => {
      const ab = activeArtboard;
      const isText = type === "text";
      const textDefaults = isText
        ? {
            text: overrides.text ?? "Tulis Judul Desain",
            fontFamily: overrides.fontFamily || brandKit.fonts[0]?.family || "DM Sans",
            fontSize: overrides.fontSize ?? 64,
            fontWeight: overrides.fontWeight ?? 700,
            fontStyle: overrides.fontStyle || "normal",
            textAlign: (overrides.textAlign || "left") as "left" | "center" | "right",
            lineHeight:
              overrides.lineHeight ??
              ((overrides.fontSize ?? 64) >= 52 ? 1.06 : (overrides.fontSize ?? 64) >= 32 ? 1.15 : 1.3),
            letterSpacing: overrides.letterSpacing ?? ((overrides.fontSize ?? 64) >= 52 ? -1 : 0),
            textTransform: overrides.textTransform,
          }
        : null;

      const measuredText = textDefaults
        ? measureTextBounds({
            text: textDefaults.text,
            fontFamily: textDefaults.fontFamily,
            fontSize: textDefaults.fontSize,
            fontWeight: textDefaults.fontWeight,
            fontStyle: textDefaults.fontStyle,
            lineHeight: textDefaults.lineHeight,
            letterSpacing: textDefaults.letterSpacing,
            textTransform: textDefaults.textTransform,
            maxWidth: Math.round(ab.width * 0.84),
            preferExplicitWidth: overrides.width,
          })
        : null;

      const defaultW = measuredText
        ? measuredText.width
        : type === "line" || type === "arrow"
          ? Math.min(440, Math.round(ab.width * 0.45))
          : Math.min(340, Math.round(ab.width * 0.34));
      const defaultH = measuredText
        ? measuredText.height
        : type === "line" || type === "arrow"
          ? 32
          : Math.min(340, Math.round(ab.width * 0.34));

      const w = overrides.width ?? defaultW;
      const h = overrides.height ?? defaultH;
      const node: GraphicNode = {
        id: uid("nd"),
        artboardId: ab.id,
        type,
        name:
          overrides.name ||
          (type === "text"
            ? "Headline Text"
            : type === "rect"
              ? "Rectangle"
              : type === "circle"
                ? "Ellipse"
                : type === "polygon"
                  ? "Polygon"
                  : type === "star"
                    ? "Star"
                    : type === "line"
                      ? "Line"
                      : type === "arrow"
                        ? "Arrow"
                        : type === "icon"
                          ? "Vector Icon"
                          : type === "image"
                            ? "Photo Layer"
                            : "Vector Shape"),
        x: overrides.x ?? Math.round((ab.width - w) / 2),
        y: overrides.y ?? Math.round((ab.height - h) / 2),
        width: w,
        height: h,
        rotation: 0,
        opacity: 1,
        fill:
          overrides.fill ||
          (type === "text"
            ? { type: "solid", color: "#0F172A" }
            : { type: "solid", color: brandKit.colors[1]?.hex || "#FF5364" }),
        cornerRadius: type === "rect" ? 16 : 0,
        ...(textDefaults || {}),
        ...(type === "line" || type === "arrow" ? { strokeColor: "#FF5364", strokeWidth: 6 } : {}),
        ...overrides,
      };

      updateNodes((nodes) => [...nodes, node]);
      setSelectedIds([node.id]);
      setActiveTool("select");
      if (type === "image") {
        setInspectorTab("photo");
      } else {
        setInspectorTab("design");
      }
      return node;
    },
    [activeArtboard, brandKit, updateNodes, measureTextBounds]
  );

  const addSectionToActiveArtboard = useCallback(() => {
    const ab = activeArtboard;
    const w = Math.round(ab.width * 0.78);
    const h = Math.round(ab.height * 0.42);
    addNodeToActiveArtboard("rect", {
      name: "Section Container",
      x: Math.round((ab.width - w) / 2),
      y: Math.round((ab.height - h) / 2),
      width: w,
      height: h,
      fill: { type: "solid", color: "#F1F5F9" },
      strokeColor: "#CBD5E1",
      strokeWidth: 2,
      strokeStyle: "dashed",
      cornerRadius: 24,
      opacity: 0.9,
    });
    toast.success("Section ditambahkan ke Frame");
  }, [activeArtboard, addNodeToActiveArtboard]);

  const insertImageOnArtboard = useCallback(
    (src: string, name: string, natW = 800, natH = 600) => {
      const ab = activeArtboard;
      const ratio = natW / Math.max(1, natH);
      let w = Math.min(ab.width * 0.8, natW);
      let h = w / ratio;
      if (h > ab.height * 0.78) {
        h = ab.height * 0.78;
        w = h * ratio;
      }
      addNodeToActiveArtboard("image", {
        name,
        src,
        originalSrc: src,
        width: Math.round(w),
        height: Math.round(h),
        imageFit: "cover",
        cornerRadius: 12,
        basicEnabled: true,
        basic: { ...DEFAULT_PHOTO_BASIC },
        color: JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
        filters: { ...DEFAULT_PHOTO_FILTERS },
      });
    },
    [activeArtboard, addNodeToActiveArtboard]
  );

  const handleUploadImageFile = async (file: File) => {
    try {
      const localDataUrl = await readFileAsDataUrl(file);
      let uploaded: StudioAsset | null = null;
      try {
        uploaded = await onUploadAsset(file);
      } catch {
        uploaded = null;
      }
      const src = uploaded?.url || localDataUrl;
      const previewSrc = resolveEditorImgSrc(src);
      const cleanName = file.name.replace(/\.[^/.]+$/, "") || "Foto";

      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        insertImageOnArtboard(src, cleanName, img.naturalWidth || 900, img.naturalHeight || 900);
        setInspectorTab("photo");
        toast.success("Foto ditambahkan — panel Photo & Retouch siap digunakan");
      };
      img.onerror = () => {
        // Fallback to guaranteed local DataURL if remote URL fails to decode
        const fallbackImg = new Image();
        fallbackImg.onload = () => {
          insertImageOnArtboard(localDataUrl, cleanName, fallbackImg.naturalWidth || 900, fallbackImg.naturalHeight || 900);
          setInspectorTab("photo");
          toast.success("Foto ditambahkan ke kanvas");
        };
        fallbackImg.onerror = () => {
          insertImageOnArtboard(localDataUrl, cleanName, 800, 800);
          setInspectorTab("photo");
        };
        fallbackImg.src = localDataUrl;
      };
      img.src = previewSrc;
    } catch {
      toast.error("Gagal membaca file gambar. Coba file JPG/PNG/WebP lain.");
    }
  };

  const handleInsertSamplePhoto = useCallback(
    (variant: "editorial" | "product" | "architecture" = "editorial") => {
      const url = createSampleStudioPhotoDataUrl(variant);
      const label = variant === "product" ? "Studio Product" : variant === "architecture" ? "Architecture" : "Studio Editorial";
      insertImageOnArtboard(url, label, 1200, 800);
      toast.success("Foto studio ditambahkan ke Frame");
    },
    [insertImageOnArtboard]
  );

  const handleInsertTypographyPairing = useCallback(
    (tpl: TypographyPairingTemplate) => {
      const ab = activeArtboard;
      const created = buildPairingNodes(tpl, ab);
      updateNodes((nodes) => [...nodes, ...created]);
      setSelectedIds(created.map((n) => n.id));
      setInspectorTab("design");
      toast.success(`Pairing "${tpl.name}" ditambahkan`);
    },
    [activeArtboard, updateNodes]
  );

  const handleInsertUiUxTemplate = useCallback(
    (tpl: UiUxTemplate) => {
      const ab = activeArtboard;
      const created = buildUiUxNodes(tpl, ab);
      updateNodes((nodes) => [...nodes, ...created]);
      setSelectedIds(created.map((n) => n.id));
      setInspectorTab("design");
      toast.success(`Komponen "${tpl.name}" ditambahkan (${created.length} layer)`);
    },
    [activeArtboard, updateNodes]
  );

  const handleInsertApiIcon = useCallback(
    (payload: { body: string; viewBox: string; name: string }) => {
      const ab = activeArtboard;
      const size = Math.max(72, Math.min(160, Math.round(Math.min(ab.width, ab.height) * 0.14)));
      const bgRefHex =
        ab.background?.type === "solid"
          ? ab.background.color
          : ab.background?.gradientFrom || ab.background?.color || "#FFFFFF";
      const defaultIconColor = isDarkHexColor(bgRefHex) ? "#FFFFFF" : "#0F172A";
      const safeBody = sanitizeIconSvgBody(payload.body);
      if (!safeBody) {
        toast.error("Ikon tidak dapat dimuat.");
        return;
      }
      addNodeToActiveArtboard("icon", {
        name: `Ikon ${payload.name}`,
        svgBody: safeBody,
        svgViewBox: payload.viewBox || "0 0 24 24",
        width: size,
        height: size,
        cornerRadius: 0,
        fill: { type: "solid", color: defaultIconColor },
      });
      setInspectorTab("design");
      toast.success(`Ikon "${payload.name}" ditambahkan — ubah warnanya di panel kanan`);
    },
    [activeArtboard, addNodeToActiveArtboard]
  );

  const handleInsertApiShape = useCallback(
    (payload: { body: string; viewBox: string; name: string }) => {
      const ab = activeArtboard;
      const size = Math.max(120, Math.min(280, Math.round(Math.min(ab.width, ab.height) * 0.22)));
      const safeBody = sanitizeIconSvgBody(payload.body);
      if (!safeBody) {
        toast.error("Bentuk tidak dapat dimuat.");
        return;
      }
      addNodeToActiveArtboard("icon", {
        name: `Bentuk ${payload.name}`,
        svgBody: safeBody,
        svgViewBox: payload.viewBox || "0 0 24 24",
        width: size,
        height: size,
        cornerRadius: 0,
        fill: { type: "solid", color: brandKit.colors[1]?.hex || "#FF5364" },
      });
      setInspectorTab("design");
      toast.success(`Bentuk "${payload.name}" ditambahkan — ubah warnanya di panel kanan`);
    },
    [activeArtboard, addNodeToActiveArtboard, brandKit.colors]
  );

  const handleInsertPattern = useCallback(
    (payload: { name: string; svgBody: string; svgViewBox: string; opacity: number }) => {
      const ab = activeArtboard;
      const bgRefHex =
        ab.background?.type === "solid"
          ? ab.background.color
          : ab.background?.gradientFrom || ab.background?.color || "#FFFFFF";
      const patternColor = isDarkHexColor(bgRefHex) ? "#FFFFFF" : "#0F172A";
      const safeBody = sanitizeIconSvgBody(payload.svgBody);
      if (!safeBody) {
        toast.error("Pattern tidak dapat dimuat.");
        return;
      }
      const node: GraphicNode = {
        id: uid("nd"),
        artboardId: ab.id,
        type: "icon",
        name: payload.name,
        svgBody: safeBody,
        svgViewBox: payload.svgViewBox || `0 0 ${ab.width} ${ab.height}`,
        x: 0,
        y: 0,
        width: ab.width,
        height: ab.height,
        rotation: 0,
        opacity: payload.opacity,
        cornerRadius: 0,
        fill: { type: "solid", color: patternColor },
      };
      // Insert pattern right behind existing artboard layers so content stays readable on top
      updateNodes((nodes) => {
        const firstAbIdx = nodes.findIndex((n) => n.artboardId === ab.id);
        if (firstAbIdx === -1) return [...nodes, node];
        const next = [...nodes];
        next.splice(firstAbIdx, 0, node);
        return next;
      });
      setSelectedIds([node.id]);
      setActiveTool("select");
      setInspectorTab("design");
      toast.success(`${payload.name} diterapkan di belakang layer`);
    },
    [activeArtboard, updateNodes]
  );

  const filteredUiUxTemplates = useMemo(() => {
    const q = uiUxQuery.trim().toLowerCase();
    return UI_UX_TEMPLATES.filter((tpl) => {
      if (uiUxCategory !== "Semua" && tpl.category !== uiUxCategory) return false;
      if (uiUxLevel !== "Semua" && tpl.level !== uiUxLevel) return false;
      if (!q) return true;
      const hay = `${tpl.name} ${tpl.category} ${tpl.level} ${tpl.description} ${tpl.tags.join(" ")}`.toLowerCase();
      return q.split(/\s+/).every((part) => hay.includes(part));
    });
  }, [uiUxQuery, uiUxCategory, uiUxLevel]);

  // Layer Order, Delete, Duplicate, Copy, Paste, Lock, Group, Clipping Mask
  const deleteSelectedNodes = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    updateNodes((nodes) => {
      const removedIds = new Set(nodes.filter((n) => set.has(n.id) && !n.locked).map((n) => n.id));
      return nodes
        .filter((n) => !removedIds.has(n.id))
        .map((n) => (n.clippedToId && removedIds.has(n.clippedToId) ? { ...n, clippedToId: null } : n));
    });
    setSelectedIds([]);
  }, [selectedIds, updateNodes]);

  const duplicateSelectedNodes = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const toDup = safeDataRef.current.nodes.filter((n) => set.has(n.id));
    const groupRemap = new Map<string, string>();
    const clones = toDup.map((n) => {
      let nextGroupId = n.groupId ?? null;
      if (nextGroupId) {
        if (!groupRemap.has(nextGroupId)) groupRemap.set(nextGroupId, uid("grp"));
        nextGroupId = groupRemap.get(nextGroupId)!;
      }
      return {
        ...n,
        id: uid("nd"),
        name: `${n.name} Copy`,
        x: n.x + 28,
        y: n.y + 28,
        locked: false,
        groupId: nextGroupId,
        fill: { ...n.fill },
      };
    });
    updateNodes((nodes) => [...nodes, ...clones]);
    setSelectedIds(clones.map((c) => c.id));
  }, [selectedIds, updateNodes]);

  const copySelectedNodes = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    setClipboard(safeDataRef.current.nodes.filter((n) => set.has(n.id)));
    toast.success(`${selectedIds.length} layer disalin`);
  }, [selectedIds]);

  const pasteClipboardNodes = useCallback(() => {
    if (clipboard.length === 0) return;
    const groupRemap = new Map<string, string>();
    const clones = clipboard.map((n) => {
      let nextGroupId = n.groupId ?? null;
      if (nextGroupId) {
        if (!groupRemap.has(nextGroupId)) groupRemap.set(nextGroupId, uid("grp"));
        nextGroupId = groupRemap.get(nextGroupId)!;
      }
      return {
        ...n,
        id: uid("nd"),
        artboardId: activeArtboard.id,
        x: n.x + 24,
        y: n.y + 24,
        locked: false,
        groupId: nextGroupId,
        fill: { ...n.fill },
      };
    });
    updateNodes((nodes) => [...nodes, ...clones]);
    setSelectedIds(clones.map((c) => c.id));
  }, [clipboard, activeArtboard.id, updateNodes]);

  const toggleLockNode = useCallback(
    (nodeId: string) => {
      updateNodes((nodes) => nodes.map((n) => (n.id === nodeId ? { ...n, locked: !n.locked } : n)));
    },
    [updateNodes]
  );

  const toggleHideNode = useCallback(
    (nodeId: string) => {
      updateNodes((nodes) => nodes.map((n) => (n.id === nodeId ? { ...n, hidden: !n.hidden } : n)));
    },
    [updateNodes]
  );

  const reorderNode = useCallback(
    (nodeId: string, dir: "forward" | "front" | "backward" | "back") => {
      updateNodes((nodes) => {
        const target = nodes.find((n) => n.id === nodeId);
        if (!target) return nodes;
        const others = nodes.filter((n) => n.artboardId !== target.artboardId);
        const list = nodes.filter((n) => n.artboardId === target.artboardId);
        const idx = list.findIndex((n) => n.id === nodeId);
        if (idx === -1) return nodes;
        const next = [...list];
        const [item] = next.splice(idx, 1);
        if (dir === "front") next.push(item);
        else if (dir === "back") next.unshift(item);
        else if (dir === "forward") next.splice(Math.min(next.length, idx + 1), 0, item);
        else if (dir === "backward") next.splice(Math.max(0, idx - 1), 0, item);
        return [...others, ...next];
      });
    },
    [updateNodes]
  );

  const groupSelectedNodes = useCallback(() => {
    if (selectedIds.length < 2) {
      toast.info("Pilih minimal 2 layer (Shift+Klik atau drag seleksi) untuk Group");
      return;
    }
    const gid = uid("grp");
    const set = new Set(selectedIds);
    updateNodes((nodes) => nodes.map((n) => (set.has(n.id) ? { ...n, groupId: gid } : n)));
    toast.success(`${selectedIds.length} layer digabung dalam Group`);
  }, [selectedIds, updateNodes]);

  const ungroupSelectedNodes = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const groupIdsToRelease = new Set<string>();
    safeDataRef.current.nodes.forEach((n) => {
      if (set.has(n.id) && n.groupId) groupIdsToRelease.add(n.groupId);
    });
    if (groupIdsToRelease.size === 0) {
      toast.info("Layer terpilih belum tergabung dalam Group");
      return;
    }
    updateNodes((nodes) =>
      nodes.map((n) =>
        set.has(n.id) || (n.groupId && groupIdsToRelease.has(n.groupId)) ? { ...n, groupId: null } : n
      )
    );
    // Keep only the primary item selected so each layer can immediately be moved individually
    setSelectedIds(selectedIds[0] ? [selectedIds[0]] : []);
    toast.success("Group dilepas — setiap elemen kini bisa digeser terpisah");
  }, [selectedIds, updateNodes]);

  // Clipping Mask Operations
  const hasClipMaskSelection = useMemo(() => {
    if (selectedNodes.length === 0) return false;
    return selectedNodes.some(
      (n) => Boolean(n.clippedToId) || Boolean(n.isMask) || safeData.nodes.some((c) => c.clippedToId === n.id)
    );
  }, [selectedNodes, safeData.nodes]);

  const applyClippingMask = useCallback(() => {
    if (selectedIds.length === 0) {
      toast.info("Pilih 2 layer (misal Shape di bawah + Foto di atas) untuk Clipping Mask");
      return;
    }
    const allNodes = safeDataRef.current.nodes;
    const abNodesAll = allNodes.filter((n) => n.artboardId === activeArtboard.id);

    // Case A: Single layer selected -> clip to the layer directly beneath it
    if (selectedIds.length === 1) {
      const targetId = selectedIds[0];
      const idx = abNodesAll.findIndex((n) => n.id === targetId);
      if (idx <= 0) {
        toast.info("Letakkan shape mask tepat di bawah layer ini, atau gunakan Clipping Mask Cepat di panel kanan");
        return;
      }
      const below = abNodesAll[idx - 1];
      updateNodes((nodes) =>
        nodes.map((n) => {
          if (n.id === below.id) return { ...n, isMask: true };
          if (n.id === targetId) return { ...n, clippedToId: below.id, isMask: false };
          return n;
        })
      );
      toast.success(`Layer dimasukkan ke Clipping Mask "${below.name}"`);
      return;
    }

    // Case B: 2+ layers selected -> bottom-most shape (or bottom-most layer) becomes the mask
    const set = new Set(selectedIds);
    const orderedSel = abNodesAll.filter((n) => set.has(n.id));
    if (orderedSel.length < 2) {
      toast.info("Pilih minimal 2 layer pada frame yang sama untuk Clipping Mask");
      return;
    }
    const shapeTypes = new Set<GraphicNodeType>(["rect", "circle", "polygon", "star", "path", "icon"]);
    const maskNode = orderedSel.find((n) => shapeTypes.has(n.type)) || orderedSel[0];
    const clippedIds = new Set(orderedSel.filter((n) => n.id !== maskNode.id).map((n) => n.id));

    updateNodes((nodes) => {
      const others = nodes.filter((n) => n.artboardId !== activeArtboard.id);
      const abList = nodes.filter((n) => n.artboardId === activeArtboard.id);
      const remaining = abList.filter((n) => !clippedIds.has(n.id));
      const maskIdx = remaining.findIndex((n) => n.id === maskNode.id);
      const clippedItems = abList
        .filter((n) => clippedIds.has(n.id))
        .map((n) => ({ ...n, clippedToId: maskNode.id, isMask: false }));
      const updatedRemaining = remaining.map((n) =>
        n.id === maskNode.id ? { ...n, isMask: true, clippedToId: null } : n
      );
      updatedRemaining.splice(maskIdx + 1, 0, ...clippedItems);
      return [...others, ...updatedRemaining];
    });
    setSelectedIds(Array.from(clippedIds));
    toast.success(`Clipping Mask diterapkan menggunakan "${maskNode.name}"`);
  }, [selectedIds, activeArtboard.id, updateNodes]);

  const quickClipWithShape = useCallback(
    (shape: "circle" | "rect" | "polygon" | "star") => {
      const target = primarySelectedNode;
      if (!target) return;
      const isSquareShape = shape === "circle" || shape === "polygon" || shape === "star";
      const size = Math.min(target.width, target.height);
      const mw = isSquareShape ? Math.round(size * 0.92) : Math.round(target.width);
      const mh = isSquareShape ? Math.round(size * 0.92) : Math.round(target.height);
      const mx = Math.round(target.x + (target.width - mw) / 2);
      const my = Math.round(target.y + (target.height - mh) / 2);
      const labelMap: Record<typeof shape, string> = {
        circle: "Mask Lingkaran",
        rect: "Mask Rounded",
        polygon: "Mask Hexagon",
        star: "Mask Bintang",
      };
      const maskNode: GraphicNode = {
        id: uid("msk"),
        artboardId: target.artboardId,
        type: shape,
        name: labelMap[shape],
        x: mx,
        y: my,
        width: Math.max(40, mw),
        height: Math.max(40, mh),
        rotation: 0,
        opacity: 1,
        fill: { type: "solid", color: "#1E293B" },
        cornerRadius: shape === "rect" ? 48 : 0,
        polygonSides: shape === "polygon" ? 6 : undefined,
        isMask: true,
      };
      updateNodes((nodes) => {
        const idx = nodes.findIndex((n) => n.id === target.id);
        if (idx === -1) return nodes;
        const next = [...nodes];
        next[idx] = { ...target, clippedToId: maskNode.id, isMask: false };
        next.splice(idx, 0, maskNode);
        return next;
      });
      setSelectedIds([target.id]);
      toast.success(`${labelMap[shape]} diterapkan — geser foto untuk atur posisi di dalam mask`);
    },
    [primarySelectedNode, updateNodes]
  );

  const releaseClippingMask = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const affectedMaskIds = new Set<string>();
    safeDataRef.current.nodes.forEach((n) => {
      if (set.has(n.id)) {
        if (n.isMask) affectedMaskIds.add(n.id);
        if (n.clippedToId) affectedMaskIds.add(n.clippedToId);
      }
    });
    updateNodes((nodes) =>
      nodes
        .filter((n) => !(affectedMaskIds.has(n.id) && n.id.startsWith("msk_")))
        .map((n) => {
          const shouldUnclip = set.has(n.id) || (n.clippedToId && affectedMaskIds.has(n.clippedToId));
          const shouldUnmask = affectedMaskIds.has(n.id);
          if (!shouldUnclip && !shouldUnmask) return n;
          return {
            ...n,
            clippedToId: shouldUnclip ? null : n.clippedToId,
            isMask: shouldUnmask ? false : n.isMask,
          };
        })
    );
    setSelectedIds((prev) => prev.filter((id) => !(affectedMaskIds.has(id) && id.startsWith("msk_"))));
    toast.success("Clipping Mask dilepas");
  }, [selectedIds, updateNodes]);

  // Alignment relative to Active Frame (shifts grouped lockups intact as a unit)
  const alignSelected = useCallback(
    (mode: "left" | "centerX" | "right" | "top" | "centerY" | "bottom") => {
      if (selectedIds.length === 0) return;
      const set = new Set(selectedIds);
      const ab = activeArtboard;
      const targets = safeDataRef.current.nodes.filter((n) => set.has(n.id) && !n.locked);
      if (targets.length === 0) return;

      const singleGroup =
        targets.length >= 2 && Boolean(targets[0].groupId) && targets.every((t) => t.groupId === targets[0].groupId);

      if (singleGroup) {
        const minX = Math.min(...targets.map((t) => t.x));
        const minY = Math.min(...targets.map((t) => t.y));
        const maxX = Math.max(...targets.map((t) => t.x + t.width));
        const maxY = Math.max(...targets.map((t) => t.y + t.height));
        const bw = maxX - minX;
        const bh = maxY - minY;
        let dx = 0;
        let dy = 0;
        if (mode === "left") dx = -minX;
        else if (mode === "centerX") dx = Math.round((ab.width - bw) / 2 - minX);
        else if (mode === "right") dx = Math.round(ab.width - bw - minX);
        else if (mode === "top") dy = -minY;
        else if (mode === "centerY") dy = Math.round((ab.height - bh) / 2 - minY);
        else dy = Math.round(ab.height - bh - minY);
        updateNodes((nodes) =>
          nodes.map((n) => (set.has(n.id) && !n.locked ? { ...n, x: n.x + dx, y: n.y + dy } : n))
        );
        return;
      }

      updateNodes((nodes) =>
        nodes.map((n) => {
          if (!set.has(n.id) || n.locked) return n;
          if (mode === "left") return { ...n, x: 0 };
          if (mode === "centerX") return { ...n, x: Math.round((ab.width - n.width) / 2) };
          if (mode === "right") return { ...n, x: Math.round(ab.width - n.width) };
          if (mode === "top") return { ...n, y: 0 };
          if (mode === "centerY") return { ...n, y: Math.round((ab.height - n.height) / 2) };
          return { ...n, y: Math.round(ab.height - n.height) };
        })
      );
    },
    [selectedIds, activeArtboard, updateNodes]
  );

  // Pen Tool Commit (Crop Foto OR Vector Shape)
  const commitPenPath = useCallback(() => {
    if (penDraft.length < 3) {
      setPenDraft([]);
      return;
    }
    if (activeTool === "pen_crop") {
      const targetImg = activeImageNode || availableImagesOnArtboard[availableImagesOnArtboard.length - 1];
      if (!targetImg) {
        toast.info("Tambahkan foto ke Frame terlebih dahulu untuk Pen Crop");
        setPenDraft([]);
        return;
      }
      const clipPoints: PathPoint[] = penDraft.map((p) => ({
        x: Math.max(0, Math.min(1, (p.x - targetImg.x) / Math.max(1, targetImg.width))),
        y: Math.max(0, Math.min(1, (p.y - targetImg.y) / Math.max(1, targetImg.height))),
      }));
      updateNodes((nodes) => nodes.map((n) => (n.id === targetImg.id ? { ...n, clipPoints } : n)));
      setSelectedIds([targetImg.id]);
      setPenDraft([]);
      setActiveTool("select");
      toast.success("Crop seleksi Pen berhasil diterapkan pada foto");
      return;
    }

    // Vector Shape Path
    const xs = penDraft.map((p) => p.x);
    const ys = penDraft.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const w = Math.max(24, Math.max(...xs) - minX);
    const h = Math.max(24, Math.max(...ys) - minY);
    const points: PathPoint[] = penDraft.map((p) => ({
      x: (p.x - minX) / w,
      y: (p.y - minY) / h,
    }));
    addNodeToActiveArtboard("path", {
      name: "Vector Path",
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(w),
      height: Math.round(h),
      points,
      closedPath: true,
      fill: { type: "solid", color: "#FF5364" },
      strokeColor: "#FFFFFF",
      strokeWidth: 3,
    });
    setPenDraft([]);
    toast.success("Shape Vektor berhasil dibuat");
  }, [penDraft, activeTool, activeImageNode, availableImagesOnArtboard, updateNodes, addNodeToActiveArtboard]);

  const loadHtmlImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat gambar sumber"));
      el.src = src;
    });

  // AI Photo Actions (10x Remove Background, Adobe-style Harmonize & Expand Image)
  const runAiRemoveBg = useCallback(
    async (options: BgRemovalOptions | number = 38) => {
      if (!activeImageNode) return;
      const baseSrc = activeImageNode.originalSrc || activeImageNode.src;
      if (!baseSrc) return;
      setAiBusy("remove_bg");
      try {
        await new Promise((r) => setTimeout(r, 18));
        const resolvedSrc =
          baseSrc.startsWith("data:") || baseSrc.startsWith("blob:") || baseSrc.startsWith("http")
            ? baseSrc
            : fileUrl(baseSrc);
        const imgEl = await loadHtmlImage(resolvedSrc);
        const res = smartRemoveBackgroundCanvas(imgEl, options);
        updateNodes((nodes) =>
          nodes.map((n) =>
            n.id === activeImageNode.id
              ? { ...n, originalSrc: n.originalSrc || n.src, retouchedSrc: res.dataUrl }
              : n
          )
        );
        toast.success("Background berhasil dihapus dengan presisi Alpha Matting");
      } catch (err: any) {
        toast.error(err?.message || "Gagal menghapus background");
      } finally {
        setAiBusy(null);
      }
    },
    [activeImageNode, updateNodes]
  );

  const runHarmonize = useCallback(
    async (customProfile?: BackdropColorProfile) => {
      if (!activeImageNode) return;
      setAiBusy("harmonize");
      try {
        const profile =
          customProfile ||
          (await sampleArtboardBackdropForNode(activeArtboard, safeData.nodes, activeImageNode));
        const prevHarmonize = {
          ...DEFAULT_PHOTO_HARMONIZE,
          ...(activeImageNode.harmonize || {}),
        };
        updateNodes((nodes) =>
          nodes.map((n) =>
            n.id === activeImageNode.id
              ? {
                  ...n,
                  harmonize: {
                    ...prevHarmonize,
                    enabled: true,
                    backdropProfile: profile,
                  },
                }
              : n
          )
        );
        setInspectorTab("photo");
        setPhotoSubMode("studio");
        toast.success(
          customProfile
            ? `Foto di-harmonize ke suasana ${customProfile.label || "pilihan"}`
            : `Warna, tone & edge light-wrap diselaraskan ke ${activeArtboard.name}`
        );
      } catch (err: any) {
        toast.error(err?.message || "Gagal melakukan harmonize dengan background");
      } finally {
        setAiBusy(null);
      }
    },
    [activeImageNode, activeArtboard, safeData.nodes, updateNodes]
  );

  const runAiExpand = useCallback(
    async (aspectRatio: string, prompt: string) => {
      if (!activeImageNode) return;
      const src = activeImageNode.retouchedSrc || activeImageNode.src;
      if (!src) return;
      setAiBusy("expand");
      try {
        let expandedUrl: string | null = null;
        if (aiStatus.configured) {
          try {
            const resp = await api.post("/asli-studio/ai-image", {
              prompt: prompt || `Seamlessly extend this studio photograph to aspect ratio ${aspectRatio}`,
              aspectRatio,
            });
            if (resp?.data?.image_url) expandedUrl = resp.data.image_url;
          } catch {}
        }
        if (!expandedUrl) {
          const imgEl = await loadHtmlImage(src);
          const expanded = smartExpandImageCanvas(imgEl, aspectRatio, prompt);
          expandedUrl = expanded.dataUrl;
        }
        const [rw, rh] = aspectRatio.split(":").map(Number);
        const nextW = activeImageNode.width;
        const nextH = rw && rh ? Math.round((nextW * rh) / rw) : activeImageNode.height;
        updateNodes((nodes) =>
          nodes.map((n) =>
            n.id === activeImageNode.id ? { ...n, retouchedSrc: expandedUrl!, width: nextW, height: nextH } : n
          )
        );
        toast.success(`Foto diperluas ke rasio ${aspectRatio}`);
      } catch (err: any) {
        toast.error(err?.message || "Gagal memperluas gambar");
      } finally {
        setAiBusy(null);
      }
    },
    [activeImageNode, aiStatus.configured, updateNodes]
  );

  // Inline Metadata Cleaner Handler
  const handleCleanMetadataFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (arr.length === 0) {
      toast.error("Pilih file gambar (JPG, PNG, atau WebP)");
      return;
    }
    setMetaBusy(true);
    try {
      const processed: MetadataStripResult[] = [];
      for (const file of arr) {
        const res = await stripImageMetadataAndBuildBlob(file);
        triggerDownload(res.cleanBlob, res.cleanFilename);
        processed.push(res);
      }
      setMetaResults((prev) => [...processed, ...prev].slice(0, 8));
      toast.success(`${processed.length} gambar dibersihkan dari EXIF/GPS & otomatis diunduh`);
    } catch (err: any) {
      toast.error(err?.message || "Gagal membersihkan metadata gambar");
    } finally {
      setMetaBusy(false);
    }
  };

  // Export Handler
  const runExport = async () => {
    setExportBusy(true);
    try {
      const targets = exportScope === "all" ? safeData.artboards : [activeArtboard];
      await exportGraphicArtboards(targets, safeData.nodes, {
        format: exportFormat,
        scale: exportScale,
        quality: exportQuality,
        transparentBg: exportTransparent,
        projectName,
      });
      onExportLogged(
        exportFormat.toUpperCase(),
        `${targets.length} frame · ${exportScale}x${exportStripExif ? " · EXIF bersih" : ""}`
      );
      toast.success(`Ekspor ${exportFormat.toUpperCase()} selesai (${targets.length} frame)`);
      onCloseExportModal();
    } catch (err: any) {
      toast.error(err?.message || "Gagal mengekspor desain");
    } finally {
      setExportBusy(false);
    }
  };

  // Keyboard Shortcuts (Figma-style + Undo/Redo/Hand/Zoom/Nudge)
  useEffect(() => {
    const isInputTarget = (t: EventTarget | null) => {
      if (!(t instanceof HTMLElement)) return false;
      const tag = t.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || t.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isInputTarget(e.target) && !editingTextId) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      if (isInputTarget(e.target) || editingTextId) {
        if (e.key === "Escape") {
          setEditingTextId(null);
        }
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault();
        onUndo?.();
        return;
      }
      if (mod && (key === "y" || (key === "z" && e.shiftKey))) {
        e.preventDefault();
        onRedo?.();
        return;
      }
      if (mod && key === "s") {
        e.preventDefault();
        onSaveNow?.();
        return;
      }
      if (mod && key === "c") {
        e.preventDefault();
        copySelectedNodes();
        return;
      }
      if (mod && key === "v") {
        e.preventDefault();
        pasteClipboardNodes();
        return;
      }
      if (mod && key === "d") {
        e.preventDefault();
        duplicateSelectedNodes();
        return;
      }
      if (mod && key === "g" && !e.shiftKey) {
        e.preventDefault();
        groupSelectedNodes();
        return;
      }
      if (mod && key === "g" && e.shiftKey) {
        e.preventDefault();
        ungroupSelectedNodes();
        return;
      }
      if (mod && (e.altKey || e.shiftKey) && key === "m") {
        e.preventDefault();
        if (hasClipMaskSelection) releaseClippingMask();
        else applyClippingMask();
        return;
      }
      if (mod && key === "a") {
        e.preventDefault();
        setSelectedIds(activeArtboardNodes.filter((n) => !n.hidden && !n.locked).map((n) => n.id));
        return;
      }

      if (key === "v") setActiveTool("select");
      else if (key === "h") setActiveTool("hand");
      else if (key === "f") {
        setActiveTool("frame");
        addArtboard(1080, 1350);
      } else if (key === "s" && e.shiftKey) {
        addSectionToActiveArtboard();
      } else if (key === "r") addNodeToActiveArtboard("rect");
      else if (key === "o") addNodeToActiveArtboard("circle");
      else if (key === "l" && e.shiftKey) addNodeToActiveArtboard("arrow");
      else if (key === "l") addNodeToActiveArtboard("line");
      else if (key === "t") addNodeToActiveArtboard("text");
      else if (key === "p" && e.shiftKey) {
        setActiveTool("pen_vector");
        setPenDraft([]);
        toast.info("Pen Vektor aktif: klik titik di Frame, lalu tekan Enter untuk menyelesaikan");
      } else if (key === "p") {
        setActiveTool("pen_crop");
        setPenDraft([]);
        toast.info("Pen Crop Foto aktif: klik titik di atas foto, lalu tekan Enter untuk crop");
      } else if (key === "b") setActiveTool("draw");
      else if (key === "0") fitArtboardToScreen();
      else if (key === "=" || key === "+") onZoomChange(Math.min(5, Math.round((zoomRef.current + 0.1) * 100) / 100));
      else if (key === "-") onZoomChange(Math.max(0.15, Math.round((zoomRef.current - 0.1) * 100) / 100));
      else if (key === "enter" && (activeTool === "pen_crop" || activeTool === "pen_vector")) {
        e.preventDefault();
        commitPenPath();
      } else if (key === "escape") {
        setPenDraft([]);
        setActiveRetouchTool(null);
        setOpenDropdown(null);
        setContextMenu(null);
        setPreviewOpen(false);
        setActiveTool("select");
      } else if (key === "delete" || key === "backspace") {
        e.preventDefault();
        deleteSelectedNodes();
      } else if (["arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key) && selectedIds.length > 0) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        const set = new Set(selectedIds);
        updateNodes((nodes) =>
          nodes.map((n) => (set.has(n.id) && !n.locked ? { ...n, x: n.x + dx, y: n.y + dy } : n))
        );
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePressed(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    editingTextId,
    onUndo,
    onRedo,
    onSaveNow,
    copySelectedNodes,
    pasteClipboardNodes,
    duplicateSelectedNodes,
    groupSelectedNodes,
    ungroupSelectedNodes,
    hasClipMaskSelection,
    applyClippingMask,
    releaseClippingMask,
    activeArtboardNodes,
    addArtboard,
    addSectionToActiveArtboard,
    addNodeToActiveArtboard,
    fitArtboardToScreen,
    onZoomChange,
    activeTool,
    commitPenPath,
    deleteSelectedNodes,
    selectedIds,
    updateNodes,
  ]);

  // Smooth Wheel Zoom & Pan (non-passive listener so Ctrl/Pinch or direct wheel zooms cleanly)
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) < 1) {
        const rect = vp.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const oldZ = zoomRef.current;
        const factor = e.deltaY < 0 ? 1.09 : 0.92;
        const newZ = Math.max(0.15, Math.min(5, Math.round(oldZ * factor * 100) / 100));
        const curPan = panRef.current;
        const worldX = (mx - curPan.x) / oldZ;
        const worldY = (my - curPan.y) / oldZ;
        onZoomChange(newZ);
        setPan({
          x: Math.round(mx - worldX * newZ),
          y: Math.round(my - worldY * newZ),
        });
      } else {
        setPan((prev) => ({
          x: Math.round(prev.x - e.deltaX),
          y: Math.round(prev.y - e.deltaY),
        }));
      }
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [onZoomChange]);

  // Global Pointer Move & Up for RAF-smooth Node Drag / Resize / Rotate / Canvas Pan / Marquee Multi-Select
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (panDragRef.current) {
        const { startX, startY, origX, origY } = panDragRef.current;
        setPan({ x: Math.round(origX + (e.clientX - startX)), y: Math.round(origY + (e.clientY - startY)) });
        return;
      }

      if (marqueeDragRef.current) {
        const vp = viewportRef.current;
        if (!vp) return;
        const rect = vp.getBoundingClientRect();
        const curX = e.clientX - rect.left;
        const curY = e.clientY - rect.top;
        const { startX, startY, baseSelected, additive } = marqueeDragRef.current;
        const rx = Math.min(startX, curX);
        const ry = Math.min(startY, curY);
        const rw = Math.abs(curX - startX);
        const rh = Math.abs(curY - startY);
        setMarquee({ x: rx, y: ry, w: rw, h: rh });

        if (rw >= 4 || rh >= 4) {
          const z = zoomRef.current;
          const p = panRef.current;
          const worldLeft = (rx - p.x) / z;
          const worldTop = (ry - p.y) / z;
          const worldRight = (rx + rw - p.x) / z;
          const worldBottom = (ry + rh - p.y) / z;

          const abMap = new Map(safeDataRef.current.artboards.map((a) => [a.id, a]));
          const hits: string[] = [];
          for (const n of safeDataRef.current.nodes) {
            if (n.hidden || n.locked) continue;
            const ab = abMap.get(n.artboardId);
            if (!ab) continue;
            const nLeft = ab.x + n.x;
            const nTop = ab.y + n.y;
            const nRight = nLeft + n.width;
            const nBottom = nTop + n.height;
            if (nLeft <= worldRight && nRight >= worldLeft && nTop <= worldBottom && nBottom >= worldTop) {
              hits.push(n.id);
            }
          }
          const merged = additive ? Array.from(new Set([...baseSelected, ...hits])) : hits;
          setSelectedIds(merged);
        }
        return;
      }

      const op = dragOpRef.current;
      if (!op) return;
      const clientX = e.clientX;
      const clientY = e.clientY;
      const shiftKey = e.shiftKey;

      if (rafMoveRef.current) cancelAnimationFrame(rafMoveRef.current);
      rafMoveRef.current = requestAnimationFrame(() => {
        rafMoveRef.current = 0;
        const z = zoomRef.current;
        const dx = (clientX - op.startClientX) / z;
        const dy = (clientY - op.startClientY) / z;
        const ab = safeDataRef.current.artboards.find((a) => a.id === op.artboardId);

        if (op.mode === "move") {
          let snapX: number | undefined;
          let snapY: number | undefined;
          let adjDx = dx;
          let adjDy = dy;

          if (snapEnabled && ab && op.origNodes.size >= 1) {
            const origList = Array.from(op.origNodes.values());
            const minX = Math.min(...origList.map((o) => o.x));
            const minY = Math.min(...origList.map((o) => o.y));
            const maxX = Math.max(...origList.map((o) => o.x + o.width));
            const maxY = Math.max(...origList.map((o) => o.y + o.height));
            const boxW = maxX - minX;
            const boxH = maxY - minY;
            const candX = minX + dx;
            const candY = minY + dy;
            const cx = candX + boxW / 2;
            const cy = candY + boxH / 2;
            if (Math.abs(cx - ab.width / 2) < 8) {
              adjDx = ab.width / 2 - boxW / 2 - minX;
              snapX = ab.width / 2;
            } else if (Math.abs(candX) < 6) {
              adjDx = -minX;
              snapX = 0;
            } else if (Math.abs(candX + boxW - ab.width) < 6) {
              adjDx = ab.width - boxW - minX;
              snapX = ab.width;
            }
            if (Math.abs(cy - ab.height / 2) < 8) {
              adjDy = ab.height / 2 - boxH / 2 - minY;
              snapY = ab.height / 2;
            } else if (Math.abs(candY) < 6) {
              adjDy = -minY;
              snapY = 0;
            } else if (Math.abs(candY + boxH - ab.height) < 6) {
              adjDy = ab.height - boxH - minY;
              snapY = ab.height;
            }
          }
          setSnapGuides({ x: snapX, y: snapY });

          updateNodes((nodes) =>
            nodes.map((n) => {
              const orig = op.origNodes.get(n.id);
              if (!orig) return n;
              return { ...n, x: Math.round(orig.x + adjDx), y: Math.round(orig.y + adjDy) };
            })
          );
        } else if (op.mode === "resize" && op.handle) {
          if (op.groupBox && op.origNodes.size >= 2) {
            const box = op.groupBox;
            const aspect = box.width / Math.max(1, box.height);
            let gx = box.x;
            let gy = box.y;
            let gw = box.width;
            let gh = box.height;
            if (op.handle.includes("e")) gw = Math.max(24, box.width + dx);
            if (op.handle.includes("s")) gh = Math.max(24, box.height + dy);
            if (op.handle.includes("w")) {
              gw = Math.max(24, box.width - dx);
              gx = box.x + (box.width - gw);
            }
            if (op.handle.includes("n")) {
              gh = Math.max(24, box.height - dy);
              gy = box.y + (box.height - gh);
            }
            // Keep group typography lockups proportional on corner drag unless user holds Alt
            if ((shiftKey || lockAspect) && op.handle.length === 2) {
              gh = Math.max(24, gw / aspect);
              if (op.handle.includes("n")) gy = box.y + (box.height - gh);
            }
            const scaleX = gw / Math.max(1, box.width);
            const scaleY = gh / Math.max(1, box.height);
            const fontScale = op.handle.length === 2 ? Math.min(scaleX, scaleY) : Math.sqrt(scaleX * scaleY);
            updateNodes((nodes) =>
              nodes.map((n) => {
                const orig = op.origNodes.get(n.id);
                if (!orig) return n;
                const nextW = Math.max(1, Math.round(orig.width * scaleX));
                const nextH = Math.max(1, Math.round(orig.height * scaleY));
                const nextNode: GraphicNode = {
                  ...n,
                  x: Math.round(gx + (orig.x - box.x) * scaleX),
                  y: Math.round(gy + (orig.y - box.y) * scaleY),
                  width: nextW,
                  height: nextH,
                };
                if (n.type === "text" && orig.fontSize) {
                  nextNode.fontSize = Math.max(8, Math.round(orig.fontSize * fontScale));
                }
                if (n.lockRadius && orig.cornerRadius && orig.cornerRadius > 0) {
                  const origMin = Math.max(1, Math.min(orig.width, orig.height));
                  const nextMin = Math.max(1, Math.min(nextW, nextH));
                  const effectiveOrigR = Math.min(orig.cornerRadius, origMin / 2);
                  nextNode.cornerRadius = Math.max(0, Math.round(effectiveOrigR * (nextMin / origMin)));
                }
                return nextNode;
              })
            );
          } else {
            const [id, orig] = Array.from(op.origNodes.entries())[0];
            const aspect = orig.width / Math.max(1, orig.height);
            updateNodes((nodes) =>
              nodes.map((n) => {
                if (n.id !== id) return n;
                const minDim = n.type === "rect" || n.type === "line" || n.type === "arrow" ? 1 : 20;
                let nx = orig.x;
                let ny = orig.y;
                let nw = orig.width;
                let nh = orig.height;
                if (op.handle!.includes("e")) nw = Math.max(minDim, orig.width + dx);
                if (op.handle!.includes("s")) nh = Math.max(minDim, orig.height + dy);
                if (op.handle!.includes("w")) {
                  nw = Math.max(minDim, orig.width - dx);
                  nx = orig.x + (orig.width - nw);
                }
                if (op.handle!.includes("n")) {
                  nh = Math.max(minDim, orig.height - dy);
                  ny = orig.y + (orig.height - nh);
                }
                if ((shiftKey || lockAspect) && op.handle!.length === 2) {
                  nh = Math.max(minDim, nw / aspect);
                  if (op.handle!.includes("n")) ny = orig.y + (orig.height - nh);
                }
                const nextW = Math.round(nw);
                const nextH = Math.round(nh);
                const patch: Partial<GraphicNode> = {
                  x: Math.round(nx),
                  y: Math.round(ny),
                  width: nextW,
                  height: nextH,
                };
                if (n.type === "text" && orig.fontSize && op.handle && op.handle.length === 2 && shiftKey) {
                  patch.fontSize = Math.max(8, Math.round(orig.fontSize * (nw / Math.max(1, orig.width))));
                }
                if (n.lockRadius && orig.cornerRadius && orig.cornerRadius > 0) {
                  const origMin = Math.max(1, Math.min(orig.width, orig.height));
                  const nextMin = Math.max(1, Math.min(nextW, nextH));
                  const effectiveOrigR = Math.min(orig.cornerRadius, origMin / 2);
                  patch.cornerRadius = Math.max(0, Math.round(effectiveOrigR * (nextMin / origMin)));
                }
                return { ...n, ...patch };
              })
            );
          }
        } else if (op.mode === "rotate" && op.centerClient) {
          const [id] = Array.from(op.origNodes.entries())[0];
          const ang =
            (Math.atan2(clientY - op.centerClient.y, clientX - op.centerClient.x) * 180) / Math.PI + 90;
          const snapped = shiftKey ? Math.round(ang / 15) * 15 : Math.round(ang);
          updateNodes((nodes) => nodes.map((n) => (n.id === id ? { ...n, rotation: ((snapped % 360) + 360) % 360 } : n)));
        }
      });
    };

    const onPointerUp = () => {
      if (panDragRef.current) {
        panDragRef.current = null;
        setIsPanning(false);
      }
      if (marqueeDragRef.current) {
        marqueeDragRef.current = null;
        setMarquee(null);
      }
      if (dragOpRef.current) {
        dragOpRef.current = null;
        setSnapGuides({});
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [snapEnabled, lockAspect, updateNodes]);

  const startMarqueeSelection = (e: React.PointerEvent) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    marqueeDragRef.current = {
      startX,
      startY,
      baseSelected: additive ? selectedIds : [],
      additive,
    };
    setMarquee({ x: startX, y: startY, w: 0, h: 0 });
    if (!additive) {
      setSelectedIds([]);
      setEditingTextId(null);
      setActiveRetouchTool(null);
    }
  };

  // Start Node Dragging (Supports Alt+Click to drill into a single child of a group)
  const beginMoveNodes = (e: React.PointerEvent, node: GraphicNode) => {
    if (spacePressed || activeTool === "hand") return;
    if (activeTool === "pen_crop" || activeTool === "pen_vector" || activeTool === "draw") return;
    if (node.type === "image" && activeRetouchTool && selectedIds.includes(node.id)) return;

    e.stopPropagation();
    setContextMenu(null);
    setOpenDropdown(null);
    setActiveArtboardId(node.artboardId);

    const isMultiKey = e.shiftKey || e.ctrlKey || e.metaKey;
    const isDirectChild = e.altKey;
    let nextSel: string[];
    if (isDirectChild) {
      nextSel = [node.id];
    } else if (isMultiKey) {
      const targetIds = node.groupId
        ? safeData.nodes.filter((n) => n.groupId === node.groupId).map((n) => n.id)
        : [node.id];
      const allSelected = targetIds.every((id) => selectedIds.includes(id));
      nextSel = allSelected
        ? selectedIds.filter((id) => !targetIds.includes(id))
        : Array.from(new Set([...selectedIds, ...targetIds]));
    } else if (selectedIds.includes(node.id)) {
      nextSel = selectedIds;
    } else if (node.groupId) {
      nextSel = safeData.nodes.filter((n) => n.groupId === node.groupId).map((n) => n.id);
    } else {
      nextSel = [node.id];
    }
    setSelectedIds(nextSel);

    if (node.locked) return;

    const origNodes = new Map<
      string,
      { x: number; y: number; width: number; height: number; rotation: number; fontSize?: number; cornerRadius?: number }
    >();
    safeData.nodes.forEach((n) => {
      if (nextSel.includes(n.id) && !n.locked) {
        origNodes.set(n.id, {
          x: n.x,
          y: n.y,
          width: n.width,
          height: n.height,
          rotation: n.rotation || 0,
          fontSize: n.fontSize,
          cornerRadius: n.cornerRadius,
        });
      }
    });

    dragOpRef.current = {
      mode: "move",
      startClientX: e.clientX,
      startClientY: e.clientY,
      origNodes,
      artboardId: node.artboardId,
    };
  };

  // Start Single Node Resizing
  const beginResizeNode = (e: React.PointerEvent, node: GraphicNode, handle: string) => {
    e.stopPropagation();
    if (node.locked) return;
    const origNodes = new Map([
      [
        node.id,
        {
          x: node.x,
          y: node.y,
          width: node.width,
          height: node.height,
          rotation: node.rotation || 0,
          fontSize: node.fontSize,
          cornerRadius: node.cornerRadius,
        },
      ],
    ]);
    dragOpRef.current = {
      mode: "resize",
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origNodes,
      artboardId: node.artboardId,
    };
  };

  // Start Group / Multi-Selection Proportional Resizing
  const beginResizeGroup = (
    e: React.PointerEvent,
    nodesToScale: GraphicNode[],
    artboardId: string,
    groupBox: { x: number; y: number; width: number; height: number },
    handle: string
  ) => {
    e.stopPropagation();
    const origNodes = new Map<
      string,
      { x: number; y: number; width: number; height: number; rotation: number; fontSize?: number; cornerRadius?: number }
    >();
    nodesToScale.forEach((n) => {
      if (!n.locked) {
        origNodes.set(n.id, {
          x: n.x,
          y: n.y,
          width: n.width,
          height: n.height,
          rotation: n.rotation || 0,
          fontSize: n.fontSize,
          cornerRadius: n.cornerRadius,
        });
      }
    });
    if (origNodes.size === 0) return;
    dragOpRef.current = {
      mode: "resize",
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origNodes,
      groupBox,
      artboardId,
    };
  };

  // Start Node Rotation
  const beginRotateNode = (e: React.PointerEvent, node: GraphicNode, el: HTMLElement | null) => {
    e.stopPropagation();
    if (node.locked || !el) return;
    const rect = el.getBoundingClientRect();
    const origNodes = new Map([
      [node.id, { x: node.x, y: node.y, width: node.width, height: node.height, rotation: node.rotation || 0 }],
    ]);
    dragOpRef.current = {
      mode: "rotate",
      startClientX: e.clientX,
      startClientY: e.clientY,
      origNodes,
      centerClient: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
      artboardId: node.artboardId,
    };
  };

  // Helper to render crisp vector/native-zoom node (zero CSS transform scale blur!)
  const renderNodeInner = (node: GraphicNode, isSelected: boolean, renderScale = 1) => {
    const s = renderScale;
    const shadowCss = node.shadowEnabled
      ? `${(node.shadowOffsetX ?? 0) * s}px ${(node.shadowOffsetY ?? 8) * s}px ${(node.shadowBlur ?? 18) * s}px ${
          node.shadowColor || "rgba(0,0,0,0.35)"
        }`
      : undefined;
    const isOutsideStroke = node.strokePosition === "outside";
    const strokeSpec =
      node.strokeWidth && node.strokeColor
        ? `${node.strokeWidth * s}px ${node.strokeStyle || "solid"} ${node.strokeColor}`
        : undefined;
    const borderCss = !isOutsideStroke ? strokeSpec : undefined;
    const outlineCss = isOutsideStroke ? strokeSpec : undefined;

    if (node.type === "image") {
      return (
        <AdjustedImageNodeView
          node={node}
          isSelected={isSelected}
          retouchTool={activeRetouchTool}
          brushSize={brushSize}
          brushOpacity={brushOpacity}
          brushHardness={brushHardness}
          brushColor={brushColor}
          cloneSource={cloneSource}
          onSetCloneSource={setCloneSource}
          onCommitRetouch={(url) =>
            updateNodes((nodes) => nodes.map((n) => (n.id === node.id ? { ...n, retouchedSrc: url } : n)))
          }
          compareSplit={compareSplit}
          splitPct={splitPct}
          onSplitPctChange={setSplitPct}
          onHistogramUpdate={isSelected ? setHistogram : undefined}
          shadowCss={shadowCss}
          borderCss={borderCss}
          outlineCss={outlineCss}
          renderScale={s}
        />
      );
    }

    if (node.type === "text") {
      const isEditing = editingTextId === node.id;
      if (node.textCurve && Math.abs(node.textCurve) > 2 && !isEditing) {
        return buildCurvedTextSvg(node);
      }
      const hasBg = Boolean(node.textBgColor && node.textBgColor !== "transparent");
      const hasOutline = Boolean(node.textOutlineWidth && node.textOutlineColor);
      const isGradFill = node.fill?.type === "linear" || node.fill?.type === "radial";
      const isHollow =
        !isGradFill && hasOutline && (node.fill?.color === "transparent" || node.fill?.color === "rgba(0,0,0,0)");
      const isOutsideOutline = (node.textOutlinePosition || "outside") === "outside";
      const effectiveStrokeW =
        hasOutline && node.textOutlineWidth
          ? isOutsideOutline && !isHollow
            ? node.textOutlineWidth * 2
            : node.textOutlineWidth
          : 0;
      const strokeStyleObj: React.CSSProperties = hasOutline
        ? {
            WebkitTextStroke: `${effectiveStrokeW * s}px ${node.textOutlineColor}`,
            paintOrder: isOutsideOutline ? "stroke fill" : "fill stroke",
          }
        : {};
      const gradTextStyle: React.CSSProperties =
        isGradFill && !isHollow
          ? {
              backgroundImage: cssFill(node.fill),
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              WebkitTextFillColor: "transparent",
              color: "transparent",
            }
          : {};
      const effectiveLineHeight = node.lineHeight || ((node.fontSize || 48) >= 52 ? 1.06 : 1.14);
      const justifyAlign =
        node.textAlign === "center" ? "center" : node.textAlign === "right" ? "flex-end" : "flex-start";
      void fontMetricsTick;
      const visualShiftPx = isEditing
        ? 0
        : computeVisualTextShiftY({
            text: node.text || "Teks",
            fontFamily: node.fontFamily || "DM Sans",
            fontSize: node.fontSize || 48,
            fontWeight: node.fontWeight || 700,
            fontStyle: node.fontStyle,
            letterSpacing: node.letterSpacing,
            textTransform: node.textTransform,
            maxWidth: Math.max(40, node.width - (hasBg ? 20 : 0)),
          });
      return (
        <div
          className="flex h-full w-full flex-col justify-center overflow-visible whitespace-pre-wrap break-words"
          style={{
            alignItems: hasBg ? justifyAlign : "stretch",
            fontFamily: `"${node.fontFamily || "DM Sans"}", sans-serif`,
            fontSize: (node.fontSize || 48) * s,
            fontWeight: node.fontWeight || 700,
            fontStyle: node.fontStyle || "normal",
            textAlign: node.textAlign || "left",
            lineHeight: effectiveLineHeight,
            letterSpacing: `${(node.letterSpacing || 0) * s}px`,
            textTransform: node.textTransform || "none",
            color: isHollow ? "transparent" : node.fill?.color || "#0F172A",
            textShadow: shadowCss,
            ...strokeStyleObj,
            ...(!hasBg && !isEditing ? gradTextStyle : {}),
          }}
        >
          {isEditing ? (
            <textarea
              autoFocus
              value={node.text || ""}
              onChange={(e) => {
                const nextText = e.target.value;
                const fitted = measureTextBounds({
                  text: nextText,
                  fontFamily: node.fontFamily || "DM Sans",
                  fontSize: node.fontSize || 48,
                  fontWeight: node.fontWeight || 700,
                  fontStyle: node.fontStyle,
                  lineHeight: effectiveLineHeight,
                  letterSpacing: node.letterSpacing,
                  textTransform: node.textTransform,
                  maxWidth: Math.max(node.width, 40),
                  preferExplicitWidth: node.width,
                });
                updateNodes((nodes) =>
                  nodes.map((n) =>
                    n.id === node.id ? { ...n, text: nextText, height: fitted.height } : n
                  )
                );
              }}
              onBlur={() => setEditingTextId(null)}
              onPointerDown={(e) => e.stopPropagation()}
              className="h-full w-full resize-none overflow-hidden bg-transparent p-0 outline-none"
              style={{
                font: "inherit",
                color: isHollow
                  ? node.textOutlineColor || "#FFFFFF"
                  : isGradFill
                    ? node.fill?.gradientFrom || node.fill?.color || "#FFFFFF"
                    : "inherit",
                textAlign: "inherit",
                letterSpacing: "inherit",
                lineHeight: "inherit",
                textTransform: "inherit",
                backgroundColor: hasBg ? node.textBgColor : undefined,
                borderRadius: hasBg ? 6 * s : undefined,
                padding: hasBg ? `${4 * s}px ${10 * s}px` : 0,
              }}
            />
          ) : hasBg ? (
            <span
              style={{
                display: "inline-block",
                backgroundColor: node.textBgColor,
                borderRadius: 4 * s,
                padding: `${4 * s}px ${10 * s}px`,
                boxDecorationBreak: "clone",
                WebkitBoxDecorationBreak: "clone",
              }}
            >
              <span
                style={{
                  display: "inline-block",
                  ...(isGradFill && !isHollow ? { ...gradTextStyle, ...strokeStyleObj } : {}),
                  ...(visualShiftPx ? { transform: `translateY(${visualShiftPx * s}px)` } : {}),
                }}
              >
                {node.text || "Teks"}
              </span>
            </span>
          ) : (
            <span
              className="block w-full"
              style={{
                lineHeight: "inherit",
                ...(visualShiftPx ? { transform: `translateY(${visualShiftPx * s}px)` } : {}),
              }}
            >
              {node.text || "Teks"}
            </span>
          )}
        </div>
      );
    }

    if (node.type === "rect") {
      return (
        <div
          className="h-full w-full"
          style={{
            background: cssFill(node.fill),
            borderRadius: (node.cornerRadius || 0) * s,
            border: borderCss,
            outline: outlineCss,
            outlineOffset: 0,
            boxShadow: shadowCss,
          }}
        />
      );
    }

    if (node.type === "circle") {
      return (
        <div
          className="h-full w-full rounded-full"
          style={{
            background: cssFill(node.fill),
            border: borderCss,
            outline: outlineCss,
            outlineOffset: 0,
            boxShadow: shadowCss,
          }}
        />
      );
    }

    if (node.type === "polygon" || node.type === "star") {
      const pts = node.type === "star" ? createStarPoints(5) : createPolygonPoints(node.polygonSides || 6);
      const gradId = `poly_grad_${node.id}`;
      const isGrad = node.fill?.type === "linear" || node.fill?.type === "radial";
      const rad = (((node.fill?.gradientAngle ?? 135) - 90) * Math.PI) / 180;
      const sw = node.strokeWidth || 0;
      const svgSw = isOutsideStroke ? sw * 2 : sw;
      return (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          shapeRendering="geometricPrecision"
          className="h-full w-full overflow-visible"
          style={{ filter: shadowCss ? `drop-shadow(${shadowCss})` : undefined }}
        >
          {isGrad && (
            <defs>
              {node.fill?.type === "linear" ? (
                <linearGradient
                  id={gradId}
                  x1={`${(50 - Math.cos(rad) * 50).toFixed(1)}%`}
                  y1={`${(50 - Math.sin(rad) * 50).toFixed(1)}%`}
                  x2={`${(50 + Math.cos(rad) * 50).toFixed(1)}%`}
                  y2={`${(50 + Math.sin(rad) * 50).toFixed(1)}%`}
                >
                  <stop offset="0%" stopColor={node.fill.gradientFrom || node.fill.color || "#FF5364"} />
                  <stop offset="100%" stopColor={node.fill.gradientTo || "#1E1F24"} />
                </linearGradient>
              ) : (
                <radialGradient id={gradId} cx="50%" cy="50%" r="65%">
                  <stop offset="0%" stopColor={node.fill.gradientFrom || node.fill.color || "#FF5364"} />
                  <stop offset="100%" stopColor={node.fill.gradientTo || "#1E1F24"} />
                </radialGradient>
              )}
            </defs>
          )}
          <polygon
            points={pts}
            fill={isGrad ? `url(#${gradId})` : node.fill?.color || "#FF5364"}
            stroke={sw > 0 ? node.strokeColor : undefined}
            strokeWidth={svgSw}
            strokeDasharray={
              node.strokeStyle === "dashed" ? "8 5" : node.strokeStyle === "dotted" ? "2 4" : undefined
            }
            paintOrder={isOutsideStroke ? "stroke fill" : "fill stroke"}
          />
        </svg>
      );
    }

    if (node.type === "line" || node.type === "arrow") {
      const sc = node.strokeColor || node.fill?.color || "#FF5364";
      const sw = Math.max(2, node.strokeWidth || 5);
      return (
        <svg
          viewBox={`0 0 ${Math.max(20, node.width)} ${Math.max(20, node.height)}`}
          shapeRendering="geometricPrecision"
          className="h-full w-full overflow-visible"
          style={{ filter: shadowCss ? `drop-shadow(${shadowCss})` : undefined }}
        >
          <line
            x1={4}
            y1={node.height / 2}
            x2={node.width - 4}
            y2={node.height / 2}
            stroke={sc}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeDasharray={node.strokeStyle === "dashed" ? "12 8" : node.strokeStyle === "dotted" ? "3 7" : undefined}
          />
          {node.type === "arrow" && (
            <polyline
              points={`${node.width - 22},${node.height / 2 - 12} ${node.width - 4},${node.height / 2} ${node.width - 22},${node.height / 2 + 12}`}
              fill="none"
              stroke={sc}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      );
    }

    if (node.type === "path" && node.points && node.points.length >= 2) {
      const d =
        node.points
          .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${(pt.x * node.width).toFixed(1)} ${(pt.y * node.height).toFixed(1)}`)
          .join(" ") + (node.closedPath ? " Z" : "");
      return (
        <svg
          viewBox={`0 0 ${node.width} ${node.height}`}
          shapeRendering="geometricPrecision"
          className="h-full w-full overflow-visible"
          style={{ filter: shadowCss ? `drop-shadow(${shadowCss})` : undefined }}
        >
          <path
            d={d}
            fill={node.closedPath ? node.fill?.color || "#FF5364" : "none"}
            stroke={node.strokeColor || node.fill?.color || "#FF5364"}
            strokeWidth={Math.max(2, node.strokeWidth || 4)}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    if (node.type === "icon" && node.svgBody) {
      const gradId = `icon_grad_${node.id}`;
      const isGrad = node.fill?.type === "linear" || node.fill?.type === "radial";
      const safeBody = sanitizeIconSvgBody(node.svgBody);
      const renderedBody = isGrad ? safeBody.replace(/currentColor/gi, `url(#${gradId})`) : safeBody;
      const rad = (((node.fill?.gradientAngle ?? 135) - 90) * Math.PI) / 180;
      const isPattern = /<pattern\b/i.test(safeBody);
      return (
        <svg
          viewBox={node.svgViewBox || "0 0 24 24"}
          preserveAspectRatio={isPattern ? "xMidYMid slice" : "xMidYMid meet"}
          shapeRendering="geometricPrecision"
          className={`h-full w-full ${isPattern ? "overflow-hidden" : "overflow-visible"}`}
          style={{
            color: node.fill?.color || "#0F172A",
            fill: isGrad ? `url(#${gradId})` : "currentColor",
            filter: shadowCss ? `drop-shadow(${shadowCss})` : undefined,
          }}
        >
          {isGrad && (
            <defs>
              {node.fill?.type === "linear" ? (
                <linearGradient
                  id={gradId}
                  x1={`${(50 - Math.cos(rad) * 50).toFixed(1)}%`}
                  y1={`${(50 - Math.sin(rad) * 50).toFixed(1)}%`}
                  x2={`${(50 + Math.cos(rad) * 50).toFixed(1)}%`}
                  y2={`${(50 + Math.sin(rad) * 50).toFixed(1)}%`}
                >
                  <stop offset="0%" stopColor={node.fill.gradientFrom || node.fill.color || "#FF5364"} />
                  <stop offset="100%" stopColor={node.fill.gradientTo || "#1E293B"} />
                </linearGradient>
              ) : (
                <radialGradient id={gradId} cx="50%" cy="50%" r="65%">
                  <stop offset="0%" stopColor={node.fill.gradientFrom || node.fill.color || "#FF5364"} />
                  <stop offset="100%" stopColor={node.fill.gradientTo || "#1E293B"} />
                </radialGradient>
              )}
            </defs>
          )}
          <g dangerouslySetInnerHTML={{ __html: renderedBody }} />
        </svg>
      );
    }

    return null;
  };

  // Context Menu Target Node
  const contextNode = useMemo(
    () => (contextMenu?.nodeId ? safeData.nodes.find((n) => n.id === contextMenu.nodeId) || null : null),
    [contextMenu, safeData.nodes]
  );

  // Interactive Angle Dial for Rotate (matching image_4dc4e084.png!)
  const handleAngleDialPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!primarySelectedNode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const updateAng = (clientX: number, clientY: number) => {
      const deg = Math.round(((Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI + 450) % 360);
      updateSelectedNode({ rotation: deg });
    };
    updateAng(e.clientX, e.clientY);
    const onMove = (mv: PointerEvent) => updateAng(mv.clientX, mv.clientY);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Tool Active Indicators for Unified Left Tool Dock
  const isFrameGroup = activeTool === "frame" || activeTool === "section" || activeTool === "slice";
  const isPenGroup = activeTool === "pen_crop" || activeTool === "pen_vector" || activeTool === "draw";

  // Smart Left Popover Drawer Coordinates (automatically flips left if dock is dragged right)
  const leftDrawerWidth = leftDrawer === "elements" ? 392 : leftDrawer === "text" ? 376 : 316;
  const vpWidthEstimate = viewportRef.current?.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 1280);
  const drawerOpensLeft = panelPositions.left.x > vpWidthEstimate * 0.52;
  const leftDrawerLeft = drawerOpensLeft
    ? Math.max(16, panelPositions.left.x - leftDrawerWidth - 12)
    : Math.min(Math.max(16, vpWidthEstimate - leftDrawerWidth - 16), panelPositions.left.x + 64);

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden bg-background text-ink select-none"
      onClick={() => {
        setContextMenu(null);
        setOpenDropdown(null);
      }}
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadImageFile(f);
          e.target.value = "";
        }}
      />
      <input
        ref={metaInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleCleanMetadataFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* =================================================================== */}
      {/* DOCKED FULL-WIDTH HEADER BAR (Consistent with aslistudio Hub)       */}
      {/* =================================================================== */}
      <header className="relative z-40 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4">
          {/* Left: Beranda, Menu ≡, Project Title, Open Tabs Switcher, New Tab */}
          <div className="flex min-w-0 items-center gap-2.5">
            {onBackToConsole && (
              <button
                type="button"
                onClick={onBackToConsole}
                className="flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 text-xs font-semibold text-ink transition-colors hover:border-brand/50 hover:text-brand cursor-pointer"
                title="Kembali ke Beranda aslistudio"
              >
                <Home size={14} />
                <span className="hidden sm:inline">Beranda</span>
              </button>
            )}

            {/* Menu ≡ Dropdown */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "menu" ? null : "menu")}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  openDropdown === "menu" ? "bg-surface2 text-ink" : "text-sub hover:bg-surface2 hover:text-ink"
                }`}
                title="Menu File & Workspace"
              >
                <Menu size={16} />
              </button>
              {openDropdown === "menu" && (
                <div className="absolute left-0 top-11 z-50 w-56 rounded-xl border border-border bg-surface p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      onSaveNow?.();
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <span>Simpan Sekarang</span>
                    <span className="font-mono text-[10px] text-sub">Ctrl+S</span>
                  </button>
                  {onSaveSnapshot && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveSnapshot();
                        setOpenDropdown(null);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                    >
                      <span>Simpan Versi Snapshot</span>
                    </button>
                  )}
                  {onSaveAsTemplate && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveAsTemplate();
                        setOpenDropdown(null);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                    >
                      <span>Simpan Sebagai Template</span>
                    </button>
                  )}
                  <div className="my-1 h-px bg-border" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowGrid((v) => !v);
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <span>Tampilkan Grid Kanvas</span>
                    {showGrid && <Check size={13} className="text-[#FF5364]" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSocialMargins((v) => !v);
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <span>Social Safe Margins</span>
                    {showSocialMargins && <Check size={13} className="text-[#FF5364]" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLeftDrawer("metadata");
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <span>Hapus Metadata Gambar (EXIF)</span>
                    <ShieldCheck size={13} className="text-emerald-400" />
                  </button>
                  <div className="my-1 h-px bg-border" />
                  <button
                    type="button"
                    onClick={() => {
                      resetLeftDockPos();
                      resetRightPanelPos();
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <span>Reset Posisi Panel Tools</span>
                    <RotateCcw size={13} className="text-sub" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShortcutsModalOpen(true);
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <span>Pintasan Keyboard</span>
                    <Keyboard size={13} className="text-sub" />
                  </button>
                </div>
              )}
            </div>

            <input
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                const clean = titleDraft.trim();
                if (clean && clean !== projectName && onRenameProject) onRenameProject(clean);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              className="max-w-[200px] truncate rounded-xl bg-surface2/60 px-3 py-1.5 text-[13px] font-semibold text-ink outline-none hover:bg-surface2 focus:bg-surface2 focus:ring-1 focus:ring-brand"
            />

            {openProjectTabs && openProjectTabs.length > 1 && (
              <div className="relative hidden lg:block" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setOpenDropdown(openDropdown === "tabs" ? null : "tabs")}
                  className="flex h-8 items-center gap-1 rounded-xl border border-border bg-surface2 px-2.5 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                  title="Pindah Tab Desain Terbuka"
                >
                  <span>{openProjectTabs.length} Tab</span>
                  <ChevronDown size={11} />
                </button>
                {openDropdown === "tabs" && (
                  <div className="absolute left-0 top-10 z-50 w-56 rounded-xl border border-border bg-surface p-1.5 shadow-xl">
                    {openProjectTabs.map((tab) => {
                      const isCur = tab.id === activeProjectId;
                      return (
                        <div
                          key={tab.id}
                          className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-1.5 text-xs ${
                            isCur ? "bg-brand/12 font-semibold text-brand" : "text-ink hover:bg-surface2"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchProjectTab?.(tab.id);
                              setOpenDropdown(null);
                            }}
                            className="min-w-0 flex-1 truncate text-left cursor-pointer"
                          >
                            {tab.name}
                          </button>
                          {onCloseProjectTab && (
                            <button
                              type="button"
                              onClick={() => onCloseProjectTab(tab.id)}
                              className="flex h-5 w-5 items-center justify-center rounded text-sub hover:bg-surface hover:text-ink cursor-pointer"
                            >
                              <X size={11} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {onNewProjectTab && (
              <button
                type="button"
                onClick={onNewProjectTab}
                className="hidden h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface2 text-sub transition-colors hover:border-brand/50 hover:text-ink sm:flex cursor-pointer"
                title="Buat Desain Baru"
              >
                <Plus size={14} />
              </button>
            )}
          </div>

          {/* Right: Presence Avatars, Comments, Share, Undo, Redo, Preview ▶, Primary CTA Ekspor + Unified Studio Switcher */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Live Collaborator Avatars */}
            {presence.length > 0 && (
              <div className="hidden items-center sm:flex" title={`${presence.length} kolaborator aktif`}>
                {collabStatus === "reconnecting" && (
                  <span className="mr-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600">
                    Menyambung ulang...
                  </span>
                )}
                <div className="flex -space-x-2">
                  {presence.slice(0, 5).map((u) => {
                    const isSelf = myClientId && u.client_id === myClientId;
                    const roleTxt =
                      u.role === "owner"
                        ? "Pemilik"
                        : u.role === "editor"
                          ? "Editor"
                          : u.role === "commenter"
                            ? "Komentator"
                            : "Hanya Lihat";
                    return (
                      <PresenceAvatarChip
                        key={u.client_id}
                        name={u.name}
                        avatarUrl={u.avatar_url}
                        color={u.color}
                        title={`${u.name}${isSelf ? " (Anda)" : ""} · ${roleTxt}`}
                      />
                    );
                  })}
                  {presence.length > 5 && (
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface2 text-[10px] font-bold text-sub ring-2 ring-surface">
                      +{presence.length - 5}
                    </div>
                  )}
                </div>
              </div>
            )}

            {onOpenComments && (
              <button
                type="button"
                onClick={onOpenComments}
                className="relative flex h-9 items-center gap-1 rounded-xl border border-border bg-surface px-2.5 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                title="Komentar"
              >
                <MessageSquare size={14} />
                {commentsCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums">{commentsCount}</span>
                )}
              </button>
            )}

            {onOpenShareModal && (
              <button
                type="button"
                onClick={onOpenShareModal}
                className="flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                title="Bagikan Desain"
              >
                <Share2 size={13} />
                <span className="hidden md:inline">Bagikan</span>
              </button>
            )}

            {!isReadOnly && (
              <>
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={onUndo}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-sub hover:bg-surface2 hover:text-ink disabled:opacity-30 cursor-pointer"
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 size={15} />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={onRedo}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-sub hover:bg-surface2 hover:text-ink disabled:opacity-30 cursor-pointer"
                  title="Redo (Ctrl+Y)"
                >
                  <Redo2 size={15} />
                </button>
                <div className="mx-0.5 h-5 w-px bg-border" />
              </>
            )}

            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-ink hover:bg-surface2 cursor-pointer"
              title="Preview Slide / Presentasi"
            >
              <Play size={15} />
            </button>
            <button
              type="button"
              onClick={() => onOpenExportModal?.()}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#F14254] cursor-pointer"
            >
              <Upload size={13} />
              <span>Ekspor</span>
            </button>

            {headerRightSlot && (
              <>
                <div className="mx-0.5 h-5 w-px bg-border" />
                <div className="shrink-0">{headerRightSlot}</div>
              </>
            )}
          </div>
        </header>

      {/* =================================================================== */}
      {/* INFINITE CANVAS WORKSPACE + FLOATING HUD                            */}
      {/* =================================================================== */}
      <div className="relative min-h-0 flex-1 overflow-hidden">

        {/* Infinite Interactive Viewport */}
        <div
          ref={viewportRef}
          className={`absolute inset-0 overflow-hidden bg-surface2/80 dark:bg-[#0D111C] ${
            isPanning
              ? "cursor-grabbing"
              : spacePressed || activeTool === "hand"
                ? "cursor-grab"
                : activeTool === "pen_crop" || activeTool === "pen_vector" || activeTool === "draw"
                  ? "cursor-crosshair"
                  : "cursor-default"
          }`}
          style={
            showGrid
              ? {
                  backgroundImage: "radial-gradient(rgba(148,163,184,0.32) 1px, transparent 1px)",
                  backgroundSize: `${Math.max(12, Math.round(24 * zoom))}px ${Math.max(12, Math.round(24 * zoom))}px`,
                  backgroundPosition: `${pan.x}px ${pan.y}px`,
                }
              : undefined
          }
          onPointerMove={(e) => {
            if (!onCursorMove || !viewportRef.current) return;
            const rect = viewportRef.current.getBoundingClientRect();
            const wx = (e.clientX - rect.left - pan.x) / Math.max(0.05, zoom);
            const wy = (e.clientY - rect.top - pan.y) / Math.max(0.05, zoom);
            onCursorMove({
              x: wx,
              y: wy,
              artboardId: activeArtboardId || null,
              selectedIds,
              editingNodeId: editingTextId,
            });
          }}
          onPointerLeave={() => {
            if (!onCursorMove) return;
            onCursorMove({
              x: null,
              y: null,
              artboardId: activeArtboardId || null,
              selectedIds,
              editingNodeId: editingTextId,
            });
          }}
          onPointerDown={(e) => {
            setContextMenu(null);
            setOpenDropdown(null);
            if (e.button === 1 || spacePressed || activeTool === "hand") {
              e.preventDefault();
              setIsPanning(true);
              panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
              return;
            }
            if (e.button === 0 && e.target === e.currentTarget) {
              if (activeTool === "select" && !isReadOnly) {
                startMarqueeSelection(e);
              } else {
                setSelectedIds([]);
                setEditingTextId(null);
                setActiveRetouchTool(null);
              }
            }
          }}
        >
          {/* Read-only / Commenter role banner */}
          {isReadOnly && (
            <div className="pointer-events-auto absolute left-1/2 top-3 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-surface/95 px-4 py-1.5 text-[11.5px] font-semibold text-ink shadow-md backdrop-blur-md">
              <Eye size={13} className="text-brand" />
              <span>
                {myRole === "commenter"
                  ? "Mode Komentar — Anda dapat meninjau & menambahkan komentar pada desain ini."
                  : "Hanya Lihat — Anda tidak dapat mengubah desain ini."}
              </span>
              {myRole === "commenter" && onOpenComments && (
                <button
                  type="button"
                  onClick={onOpenComments}
                  className="ml-1 rounded-full bg-brand px-2.5 py-0.5 text-[10.5px] font-semibold text-white hover:bg-brand/90 cursor-pointer"
                >
                  Komentar
                </button>
              )}
            </div>
          )}
          {/* Native-Resolution Vector World Layer (No GPU Bitmap Scale Blur!) */}
          <div
            style={{
              position: "absolute",
              left: pan.x,
              top: pan.y,
            }}
          >
            {safeData.artboards.map((ab) => {
              const isActiveAb = ab.id === activeArtboard.id;
              const abNodes = safeData.nodes.filter((n) => n.artboardId === ab.id && !n.hidden);

              return (
                <div
                  key={ab.id}
                  style={{
                    position: "absolute",
                    left: ab.x * zoom,
                    top: ab.y * zoom,
                    width: ab.width * zoom,
                    height: ab.height * zoom,
                  }}
                  onPointerDown={(e) => {
                    if (spacePressed || activeTool === "hand") return;
                    setActiveArtboardId(ab.id);

                    // Pen Tool point placement
                    if (activeTool === "pen_crop" || activeTool === "pen_vector") {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const lx = (e.clientX - rect.left) / zoom;
                      const ly = (e.clientY - rect.top) / zoom;
                      setPenDraft((prev) => [...prev, { x: lx, y: ly }]);
                      return;
                    }

                    // Freehand Pencil Stroke
                    if (activeTool === "draw") {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const lx = (e.clientX - rect.left) / zoom;
                      const ly = (e.clientY - rect.top) / zoom;
                      const pts = [{ x: lx, y: ly }];
                      setDrawStroke(pts);
                      const onMove = (mv: PointerEvent) => {
                        const mx = (mv.clientX - rect.left) / zoom;
                        const my = (mv.clientY - rect.top) / zoom;
                        pts.push({ x: mx, y: my });
                        setDrawStroke([...pts]);
                      };
                      const onUp = () => {
                        window.removeEventListener("pointermove", onMove);
                        window.removeEventListener("pointerup", onUp);
                        if (pts.length >= 2) {
                          const xs = pts.map((p) => p.x);
                          const ys = pts.map((p) => p.y);
                          const minX = Math.min(...xs);
                          const minY = Math.min(...ys);
                          const w = Math.max(16, Math.max(...xs) - minX);
                          const h = Math.max(16, Math.max(...ys) - minY);
                          addNodeToActiveArtboard("path", {
                            name: "Freehand Stroke",
                            x: Math.round(minX),
                            y: Math.round(minY),
                            width: Math.round(w),
                            height: Math.round(h),
                            points: pts.map((p) => ({ x: (p.x - minX) / w, y: (p.y - minY) / h })),
                            closedPath: false,
                            strokeColor: "#FF5364",
                            strokeWidth: 5,
                          });
                        }
                        setDrawStroke([]);
                      };
                      window.addEventListener("pointermove", onMove);
                      window.addEventListener("pointerup", onUp);
                      return;
                    }

                    const isEmptySurface =
                      e.target === e.currentTarget ||
                      (e.target as HTMLElement)?.dataset?.artboardSurface === "true";
                    if (e.button === 0 && isEmptySurface) {
                      e.stopPropagation();
                      if (activeTool === "select") {
                        startMarqueeSelection(e);
                      } else {
                        setSelectedIds([]);
                        setEditingTextId(null);
                        setActiveRetouchTool(null);
                      }
                    }
                  }}
                >
                  {/* Artboard Title Above Frame (Always crisp native screen size) */}
                  <div className="pointer-events-auto absolute -top-7 left-0 flex items-center gap-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveArtboardId(ab.id);
                        setSelectedIds([]);
                      }}
                      className={`text-xs font-medium transition-colors cursor-pointer ${
                        isActiveAb ? "text-ink" : "text-sub hover:text-ink/90"
                      }`}
                    >
                      {ab.name}
                    </button>
                    <span className="font-mono text-[11px] text-sub tabular-nums">
                      {ab.width}×{ab.height}
                    </span>
                  </div>

                  {/* Artboard Surface */}
                  <div
                    data-artboard-surface="true"
                    className={`relative h-full w-full overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.45)] ${
                      isActiveAb ? "ring-1 ring-[#FF5364]/65" : "ring-1 ring-border"
                    }`}
                    style={{ background: cssFill(ab.background) }}
                  >
                    {/* Live SVG Clipping Mask Definitions for this Artboard */}
                    {(() => {
                      const usedMaskIds = new Set(abNodes.map((n) => n.clippedToId).filter(Boolean) as string[]);
                      const maskMap = new Map<string, GraphicNode>();
                      if (usedMaskIds.size > 0) {
                        safeData.nodes.forEach((n) => {
                          if (n.artboardId === ab.id && usedMaskIds.has(n.id)) {
                            maskMap.set(n.id, n);
                          }
                        });
                      }
                      const svgMasks = Array.from(maskMap.values()).filter((m) => m.type !== "icon");
                      return (
                        <>
                          {svgMasks.length > 0 && (
                            <svg width={0} height={0} className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
                              <defs>
                                {svgMasks.map((m) => renderSvgMaskClipPath(m, `ab_clip_${ab.id}_${m.id}`, zoom))}
                              </defs>
                            </svg>
                          )}

                          {abNodes.map((node) => {
                            const isSel = selectedIds.includes(node.id);
                            const activeMaskNode = node.clippedToId ? maskMap.get(node.clippedToId) : undefined;
                            const hasValidMask = Boolean(activeMaskNode);
                            const isMaskContainer = Boolean(node.isMask && maskMap.has(node.id));
                            const hasNodeTransform = Boolean(node.rotation || node.flipX || node.flipY);
                            const nodeEl = (
                              <div
                                key={hasValidMask ? undefined : node.id}
                                style={{
                                  position: "absolute",
                                  left: node.x * zoom,
                                  top: node.y * zoom,
                                  width: node.width * zoom,
                                  height: node.height * zoom,
                                  opacity: isMaskContainer ? 0 : (node.opacity ?? 1),
                                  transform: hasNodeTransform
                                    ? `rotate(${node.rotation || 0}deg) scaleX(${node.flipX ? -1 : 1}) scaleY(${node.flipY ? -1 : 1})`
                                    : undefined,
                                  mixBlendMode:
                                    node.blendMode && node.blendMode !== "source-over" ? (node.blendMode as any) : undefined,
                                }}
                                className={`group pointer-events-auto ${node.locked ? "cursor-default" : "cursor-move"}`}
                                onPointerDown={(e) => beginMoveNodes(e, node)}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  if (node.type === "text" && !node.locked) {
                                    setSelectedIds([node.id]);
                                    setEditingTextId(node.id);
                                  } else if (node.type === "image") {
                                    setSelectedIds([node.id]);
                                    setInspectorTab("photo");
                                  }
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setActiveArtboardId(node.artboardId);
                                  if (!selectedIds.includes(node.id)) {
                                    if (node.groupId) {
                                      setSelectedIds(safeData.nodes.filter((n) => n.groupId === node.groupId).map((n) => n.id));
                                    } else {
                                      setSelectedIds([node.id]);
                                    }
                                  }
                                  setContextMenu({ x: e.clientX, y: e.clientY, nodeId: node.id });
                                }}
                              >
                                {renderNodeInner(node, isSel, zoom)}
                              </div>
                            );

                            if (hasValidMask) {
                              return (
                                <div
                                  key={node.id}
                                  className="pointer-events-none absolute inset-0"
                                  style={buildClipWrapperStyle(
                                    activeMaskNode,
                                    `ab_clip_${ab.id}_${node.clippedToId}`,
                                    ab.width,
                                    ab.height,
                                    zoom
                                  )}
                                >
                                  {nodeEl}
                                </div>
                              );
                            }
                            return nodeEl;
                          })}
                        </>
                      );
                    })()}

                    {/* Unclipped Selection Outlines & 8 Precision Handles (Always crisp screen-pixel UI!) */}
                    {abNodes
                      .filter((n) => selectedIds.includes(n.id))
                      .map((node) => {
                        const isPrimary = selectedIds[0] === node.id;
                        const activeMask = node.clippedToId
                          ? safeData.nodes.find((m) => m.id === node.clippedToId && m.artboardId === ab.id)
                          : null;
                        return (
                          <React.Fragment key={`sel_${node.id}`}>
                            {activeMask && (
                              <div
                                className="pointer-events-none absolute z-10 border border-dashed border-emerald-400"
                                style={{
                                  left: activeMask.x * zoom,
                                  top: activeMask.y * zoom,
                                  width: activeMask.width * zoom,
                                  height: activeMask.height * zoom,
                                  borderRadius:
                                    activeMask.type === "circle" ? "9999px" : (activeMask.cornerRadius || 0) * zoom,
                                  transform: activeMask.rotation ? `rotate(${activeMask.rotation}deg)` : undefined,
                                }}
                              />
                            )}
                            <div
                              className={`pointer-events-none absolute z-20 ${
                                selectedIds.length >= 2 ? "ring-1 ring-[#FF5364]/65" : "ring-2 ring-[#FF5364]"
                              }`}
                              style={{
                                left: node.x * zoom,
                                top: node.y * zoom,
                                width: node.width * zoom,
                                height: node.height * zoom,
                                transform: node.rotation ? `rotate(${node.rotation}deg)` : undefined,
                              }}
                            >
                              {selectedIds.length === 1 && isPrimary && !node.locked && (
                                <>
                                  {["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((h) => {
                                    const pos: Record<string, string> = {
                                      nw: "-left-1.5 -top-1.5 cursor-nwse-resize",
                                      n: "left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize",
                                      ne: "-right-1.5 -top-1.5 cursor-nesw-resize",
                                      e: "-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize",
                                      se: "-right-1.5 -bottom-1.5 cursor-nwse-resize",
                                      s: "left-1/2 -bottom-1.5 -translate-x-1/2 cursor-ns-resize",
                                      sw: "-left-1.5 -bottom-1.5 cursor-nesw-resize",
                                      w: "-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize",
                                    };
                                    return (
                                      <div
                                        key={h}
                                        onPointerDown={(e) => beginResizeNode(e, node, h)}
                                        className={`pointer-events-auto absolute h-3 w-3 rounded-[3px] border-2 border-[#FF5364] bg-white shadow-sm ${pos[h]}`}
                                      />
                                    );
                                  })}
                                  {/* Rotate Handle */}
                                  <div
                                    onPointerDown={(e) => beginRotateNode(e, node, e.currentTarget.parentElement)}
                                    className="pointer-events-auto absolute -top-9 left-1/2 flex h-6 w-6 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-[#FF5364] bg-surface text-[#FF5364] shadow-md"
                                    title="Putar Layer"
                                  >
                                    <RotateCcw size={11} />
                                  </div>
                                </>
                              )}
                            </div>
                          </React.Fragment>
                        );
                      })}

                    {/* Combined Multi-Selection / Group Bounding Box + Proportional Resize Handles */}
                    {(() => {
                      const selInAb = abNodes.filter((n) => selectedIds.includes(n.id));
                      if (selInAb.length < 2) return null;
                      const minX = Math.min(...selInAb.map((n) => n.x));
                      const minY = Math.min(...selInAb.map((n) => n.y));
                      const maxX = Math.max(...selInAb.map((n) => n.x + n.width));
                      const maxY = Math.max(...selInAb.map((n) => n.y + n.height));
                      const groupBox = { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
                      const allSameGroup =
                        Boolean(selInAb[0].groupId) && selInAb.every((n) => n.groupId === selInAb[0].groupId);
                      const hasUnlocked = selInAb.some((n) => !n.locked);
                      return (
                        <div
                          className="pointer-events-none absolute z-20 border-2 border-[#FF5364] bg-[#FF5364]/[0.03]"
                          style={{
                            left: minX * zoom - 2,
                            top: minY * zoom - 2,
                            width: groupBox.width * zoom + 4,
                            height: groupBox.height * zoom + 4,
                          }}
                        >
                          {/* Quick Group / Ungroup + Clipping Mask Action Chip */}
                          <div
                            className="pointer-events-auto absolute -top-9 left-0 flex items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink shadow-lg"
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <span className="text-sub">
                              {allSameGroup ? `Grup · ${selInAb.length}` : `${selInAb.length} Layer`}
                            </span>
                            <span className="mx-0.5 h-3 w-px bg-border" />
                            {allSameGroup ? (
                              <button
                                type="button"
                                onClick={ungroupSelectedNodes}
                                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-brand hover:bg-brand/10 cursor-pointer"
                              >
                                <Ungroup size={11} /> Ungroup
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={groupSelectedNodes}
                                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-brand hover:bg-brand/10 cursor-pointer"
                              >
                                <Group size={11} /> Group
                              </button>
                            )}
                            <span className="mx-0.5 h-3 w-px bg-border" />
                            <button
                              type="button"
                              onClick={hasClipMaskSelection ? releaseClippingMask : applyClippingMask}
                              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-emerald-500 hover:bg-emerald-500/10 cursor-pointer"
                              title="Clipping Mask (Ctrl+Alt+M)"
                            >
                              <Layers2 size={11} /> {hasClipMaskSelection ? "Lepas Mask" : "Clip Mask"}
                            </button>
                          </div>

                          {/* 8 Proportional Group Resize Handles */}
                          {hasUnlocked &&
                            ["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((h) => {
                              const pos: Record<string, string> = {
                                nw: "-left-1.5 -top-1.5 cursor-nwse-resize",
                                n: "left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize",
                                ne: "-right-1.5 -top-1.5 cursor-nesw-resize",
                                e: "-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize",
                                se: "-right-1.5 -bottom-1.5 cursor-nwse-resize",
                                s: "left-1/2 -bottom-1.5 -translate-x-1/2 cursor-ns-resize",
                                sw: "-left-1.5 -bottom-1.5 cursor-nesw-resize",
                                w: "-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize",
                              };
                              return (
                                <div
                                  key={h}
                                  onPointerDown={(e) => beginResizeGroup(e, selInAb, ab.id, groupBox, h)}
                                  className={`pointer-events-auto absolute h-3.5 w-3.5 rounded-[3px] border-2 border-[#FF5364] bg-white shadow-sm ${pos[h]}`}
                                />
                              );
                            })}
                        </div>
                      );
                    })()}

                    {/* Social Safe Margins Overlay */}
                    {showSocialMargins && isActiveAb && (
                      <div className="pointer-events-none absolute inset-0 z-20">
                        <div className="absolute inset-x-0 top-0 h-[12%] border-b border-dashed border-[#FF5364]/70 bg-[#FF5364]/10" />
                        <div className="absolute inset-x-0 bottom-0 h-[18%] border-t border-dashed border-[#FF5364]/70 bg-[#FF5364]/10" />
                        <div className="absolute bottom-[18%] right-0 top-[12%] w-[14%] border-l border-dashed border-[#FF5364]/60 bg-[#FF5364]/8" />
                        <div className="absolute inset-[6%] border border-dashed border-sky-400/50" />
                      </div>
                    )}

                    {/* Magnetic Snap Guides */}
                    {isActiveAb && snapGuides.x !== undefined && (
                      <div
                        className="pointer-events-none absolute bottom-0 top-0 z-30 w-0.5 bg-[#FF5364]"
                        style={{ left: snapGuides.x * zoom }}
                      />
                    )}
                    {isActiveAb && snapGuides.y !== undefined && (
                      <div
                        className="pointer-events-none absolute left-0 right-0 z-30 h-0.5 bg-[#FF5364]"
                        style={{ top: snapGuides.y * zoom }}
                      />
                    )}

                    {/* Active Pen Tool Draft Overlay */}
                    {isActiveAb && penDraft.length > 0 && (
                      <svg
                        viewBox={`0 0 ${ab.width} ${ab.height}`}
                        className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible"
                      >
                        <polygon
                          points={penDraft.map((p) => `${p.x},${p.y}`).join(" ")}
                          fill="rgba(255, 83, 100, 0.16)"
                          stroke="#FF5364"
                          strokeWidth={2.5 / Math.max(0.25, zoom)}
                          strokeDasharray={`${7 / Math.max(0.25, zoom)} ${5 / Math.max(0.25, zoom)}`}
                        />
                        {penDraft.map((p, i) => (
                          <circle
                            key={i}
                            cx={p.x}
                            cy={p.y}
                            r={5.5 / Math.max(0.25, zoom)}
                            fill="#FFFFFF"
                            stroke="#FF5364"
                            strokeWidth={2 / Math.max(0.25, zoom)}
                          />
                        ))}
                      </svg>
                    )}

                    {/* Active Freehand Pencil Draft */}
                    {isActiveAb && drawStroke.length > 1 && (
                      <svg
                        viewBox={`0 0 ${ab.width} ${ab.height}`}
                        className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible"
                      >
                        <polyline
                          points={drawStroke.map((p) => `${p.x},${p.y}`).join(" ")}
                          fill="none"
                          stroke="#FF5364"
                          strokeWidth={5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Remote Collaborators' Selection Outlines & Live Cursors */}
            {remoteCursors &&
              remoteCursors.size > 0 &&
              Array.from(remoteCursors.values()).map((rc) => {
                const selectedNodes = (rc.selectedIds || [])
                  .map((nid) => {
                    const nd = safeData.nodes.find((n) => n.id === nid);
                    if (!nd) return null;
                    const ab = safeData.artboards.find((a) => a.id === nd.artboardId);
                    if (!ab) return null;
                    return { nd, ab };
                  })
                  .filter(Boolean) as Array<{ nd: GraphicNode; ab: Artboard }>;

                return (
                  <React.Fragment key={rc.client_id}>
                    {selectedNodes.map(({ nd, ab }) => (
                      <div
                        key={`${rc.client_id}_sel_${nd.id}`}
                        className="pointer-events-none absolute z-30 rounded-[2px]"
                        style={{
                          left: (ab.x + nd.x) * zoom - 2,
                          top: (ab.y + nd.y) * zoom - 2,
                          width: Math.max(2, nd.width * zoom + 4),
                          height: Math.max(2, nd.height * zoom + 4),
                          border: `1.5px solid ${rc.color}`,
                          boxShadow: `0 0 0 1px rgba(255,255,255,0.45)`,
                        }}
                      >
                        <div
                          className="absolute -top-5 left-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[9.5px] font-bold text-white shadow-sm"
                          style={{ backgroundColor: rc.color }}
                        >
                          {rc.name}
                        </div>
                      </div>
                    ))}
                    {typeof rc.x === "number" && typeof rc.y === "number" && (
                      <div
                        className="pointer-events-none absolute z-50 transition-transform duration-[55ms] ease-out"
                        style={{
                          left: 0,
                          top: 0,
                          transform: `translate(${rc.x * zoom}px, ${rc.y * zoom}px)`,
                        }}
                      >
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="drop-shadow-md">
                          <path
                            d="M3 2L16.5 9.2L10.3 10.7L8.4 17L3 2Z"
                            fill={rc.color}
                            stroke="#FFFFFF"
                            strokeWidth="1.5"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <div
                          className="ml-3 -mt-1 inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow-md"
                          style={{ backgroundColor: rc.color }}
                        >
                          {rc.name}
                        </div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
          </div>

          {/* Live Marquee / Rubber-Band Multi-Selection Rectangle */}
          {marquee && (marquee.w > 3 || marquee.h > 3) && (
            <div
              className="pointer-events-none absolute z-40 rounded-[3px] border-[1.5px] border-brand bg-brand/12"
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.w,
                height: marquee.h,
              }}
            />
          )}
        </div>

        {/* =================================================================== */}
        {/* FLOATING CONTEXT BAR FOR PHOTO RETOUCHING / PEN TOOL (BELOW HEADER) */}
        {/* =================================================================== */}
        {(activeTool === "pen_crop" || activeTool === "pen_vector") && (
          <div className="absolute left-1/2 top-4 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 shadow-xl">
            <span className="text-xs font-semibold text-ink">
              {activeTool === "pen_crop" ? "Mode Pen Crop Foto" : "Mode Pen Vektor"} ({penDraft.length} titik)
            </span>
            <button
              type="button"
              disabled={penDraft.length < 3}
              onClick={commitPenPath}
              className="rounded-lg bg-[#FF5364] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#F14254] disabled:opacity-40 cursor-pointer"
            >
              {activeTool === "pen_crop" ? "Terapkan Crop" : "Buat Shape"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPenDraft([]);
                setActiveTool("select");
              }}
              className="rounded-lg bg-surface2 px-2 py-1 text-[11px] text-ink/85 hover:text-ink cursor-pointer"
            >
              Batal
            </button>
          </div>
        )}

        {activeImageNode && activeTool === "select" && (
          <div className="absolute left-1/2 top-4 z-30 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-surface p-1.5 shadow-xl">
            <button
              type="button"
              onClick={() => {
                setInspectorTab("photo");
                setPhotoSubMode("basic");
              }}
              className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                inspectorTab === "photo" && photoSubMode === "basic"
                  ? "bg-[#FF5364] text-white"
                  : "text-ink hover:bg-surface2"
              }`}
            >
              <Sliders size={12} /> Adjust
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectorTab("photo");
                setPhotoSubMode("professional");
              }}
              className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                inspectorTab === "photo" && photoSubMode === "professional"
                  ? "bg-[#FF5364] text-white"
                  : "text-ink hover:bg-surface2"
              }`}
            >
              <Palette size={12} /> Curves
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectorTab("photo");
                setPhotoSubMode("studio");
                if (!activeImageNode.relight?.enabled) {
                  updateSelectedNode({
                    relight: { ...DEFAULT_PHOTO_RELIGHT, ...(activeImageNode.relight || {}), enabled: true },
                  });
                }
              }}
              className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                activeImageNode.relight?.enabled
                  ? "bg-[#FF5364] text-white"
                  : "text-ink hover:bg-surface2"
              }`}
            >
              <Lightbulb size={12} /> Relight
            </button>
            <button
              type="button"
              disabled={Boolean(aiBusy)}
              onClick={() => runHarmonize()}
              className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-40 cursor-pointer ${
                activeImageNode.harmonize?.enabled
                  ? "bg-[#FF5364] text-white"
                  : "text-ink hover:bg-surface2"
              }`}
            >
              {aiBusy === "harmonize" ? <Loader2 size={12} className="animate-spin" /> : <Layers2 size={12} />}
              Harmonize
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectorTab("photo");
                setPhotoSubMode("retouching");
              }}
              className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                inspectorTab === "photo" && photoSubMode === "retouching"
                  ? "bg-[#FF5364] text-white"
                  : "text-ink hover:bg-surface2"
              }`}
            >
              <Wand2 size={12} /> Retouch
            </button>
            <div className="mx-0.5 h-4 w-px bg-border" />
            <button
              type="button"
              disabled={Boolean(aiBusy)}
              onClick={() => runAiRemoveBg({ mode: "auto", sensitivity: 38 })}
              className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold text-ink hover:bg-surface2 hover:text-ink disabled:opacity-40 cursor-pointer"
            >
              {aiBusy === "remove_bg" ? <Loader2 size={12} className="animate-spin" /> : <Scissors size={12} className="text-[#FF5364]" />}
              Hapus BG
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTool("pen_crop");
                setPenDraft([]);
                toast.info("Klik titik-titik pada foto untuk memotong bebas");
              }}
              className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold text-ink hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <Crop size={12} /> Crop Pen
            </button>
            <button
              type="button"
              onClick={() => setCompareSplit((v) => !v)}
              className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                compareSplit ? "bg-[#FF5364] text-white" : "text-ink hover:bg-surface2"
              }`}
            >
              <Columns2 size={12} /> Split
            </button>
          </div>
        )}

        {/* =================================================================== */}
        {/* UNIFIED DRAGGABLE LEFT TOOL DOCK (All Primary + Drawer Tools)       */}
        {/* =================================================================== */}
        <aside
          style={{ left: panelPositions.left.x, top: panelPositions.left.y }}
          className="absolute z-30 flex max-h-[calc(100%-196px)] flex-col items-center gap-1 overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drag Handle */}
          <div
            onPointerDown={startDragLeftDock}
            onDoubleClick={resetLeftDockPos}
            className="flex h-5 w-9 cursor-grab items-center justify-center rounded-lg text-sub transition-colors hover:bg-surface2 hover:text-ink active:cursor-grabbing"
            title="Geser posisi toolbar · Klik 2× untuk reset"
          >
            <GripHorizontal size={14} />
          </div>

          {/* Pointer & Pan Navigation Tools */}
          <button
            type="button"
            onClick={() => setActiveTool("select")}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              activeTool === "select" && !leftDrawer
                ? "bg-[#FF5364] text-white shadow-sm"
                : activeTool === "select"
                  ? "bg-surface2 text-ink"
                  : "text-ink/85 hover:bg-surface2 hover:text-ink"
            }`}
            title="Move / Select (V)"
          >
            <MousePointer2 size={16} />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("hand")}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              activeTool === "hand"
                ? "bg-[#FF5364] text-white shadow-sm"
                : "text-ink/85 hover:bg-surface2 hover:text-ink"
            }`}
            title="Hand Pan Kanvas (H)"
          >
            <Hand size={16} />
          </button>

          <div className="my-0.5 h-px w-6 bg-border" />

          {/* Centralized Creation & Studio Drawer Tools */}
          {(
            [
              { id: "elements" as const, icon: LayoutGrid, title: "Elemen, Bentuk & Template (R, O, L)" },
              { id: "text" as const, icon: Type, title: `Teks & ${TYPOGRAPHY_PAIRINGS.length} Font Pairing (T)` },
              { id: "pen" as const, icon: PenTool, title: "Pen Crop, Pen Vektor & Pencil (P / B)", highlight: isPenGroup },
              { id: "frames" as const, icon: Frame, title: "Frame, Section & Ukuran (F)", highlight: isFrameGroup },
              { id: "media" as const, icon: ImageIcon, title: "Foto & Media" },
              { id: "brand" as const, icon: Palette, title: "Brand Kit" },
              { id: "metadata" as const, icon: ShieldCheck, title: "Hapus Metadata EXIF" },
            ] as Array<{ id: Exclude<LeftDrawerTab, null>; icon: React.ComponentType<any>; title: string; highlight?: boolean }>
          ).map((item) => {
            const Icon = item.icon;
            const active = leftDrawer === item.id || Boolean(item.highlight);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setLeftDrawer(leftDrawer === item.id ? null : item.id)}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  active
                    ? "bg-[#FF5364] text-white shadow-sm"
                    : "text-ink/85 hover:bg-surface2 hover:text-ink"
                }`}
                title={item.title}
              >
                <Icon size={17} />
              </button>
            );
          })}

          <div className="my-0.5 h-px w-6 bg-border" />

          {/* Photo Retouch Direct Trigger */}
          <button
            type="button"
            onClick={() => {
              if (activeImageNode) {
                setInspectorTab("photo");
              } else {
                fileUploadRef.current?.click();
              }
            }}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              inspectorTab === "photo"
                ? "bg-[#FF5364] text-white shadow-sm"
                : "text-ink/85 hover:bg-surface2 hover:text-ink"
            }`}
            title="Retouch & Color Grading Foto"
          >
            <Sliders size={16} />
          </button>
        </aside>

        {/* FLOATING LEFT POPOVER DRAWER (Dynamically anchored to Draggable Dock) */}
        {leftDrawer && (
          <div
            key={leftDrawer}
            style={{ left: leftDrawerLeft, top: 16, bottom: 88, width: leftDrawerWidth }}
            className="animate-fadeIn absolute z-30 flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <span className="text-xs font-semibold text-ink">
                {leftDrawer === "elements"
                  ? "Elemen & Pattern"
                  : leftDrawer === "text"
                    ? `Teks & ${TYPOGRAPHY_PAIRINGS.length} Typography Pairing`
                    : leftDrawer === "pen"
                      ? "Pen, Pencil & Masking"
                      : leftDrawer === "frames"
                        ? "Frame, Section & Ukuran"
                        : leftDrawer === "media"
                          ? "Foto & Aset Media"
                          : leftDrawer === "brand"
                            ? "Brand Kit"
                            : "Hapus Metadata Gambar"}
              </span>
              <button
                type="button"
                onClick={() => setLeftDrawer(null)}
                className="flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 pt-4 pb-8">
              {/* 1. ELEMENTS, UI/UX KIT, ICON PACK API & TEMPLATES */}
              {leftDrawer === "elements" && (
                <div className="space-y-3.5 pb-2">
                  {/* Segmented Sub-Tab Switcher */}
                  <div className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-surface2/80 p-1">
                    {(
                      [
                        { id: "uiux", label: "UI/UX" },
                        { id: "icons", label: "Ikon API" },
                        { id: "shapes", label: "Bentuk" },
                        { id: "patterns", label: "Pattern" },
                      ] as const
                    ).map((tab) => {
                      const active = elementsSubTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setElementsSubTab(tab.id)}
                          className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            active ? "bg-brand text-white shadow-xs" : "text-sub hover:text-ink"
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* SUB-TAB A: UI/UX COMPONENT KIT (Biometrik, Ticketing, Notifikasi, Button, Widget) */}
                  {elementsSubTab === "uiux" && (
                    <div className="space-y-3">
                      <div className="relative">
                        <Search size={13} className="pointer-events-none absolute left-3 top-2.5 text-sub" />
                        <input
                          value={uiUxQuery}
                          onChange={(e) => setUiUxQuery(e.target.value)}
                          placeholder="Cari biometrik, tiket, boarding, button, toast..."
                          className="h-9 w-full rounded-lg border border-border bg-surface2/70 pl-9 pr-8 text-xs text-ink placeholder:text-sub/70 outline-none focus:border-brand"
                        />
                        {uiUxQuery && (
                          <button
                            type="button"
                            onClick={() => setUiUxQuery("")}
                            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                            title="Hapus pencarian"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>

                      {/* Category Filter Buttons */}
                      <div className="flex flex-wrap gap-1.5">
                        {UI_UX_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setUiUxCategory(cat)}
                            className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              uiUxCategory === cat ? "bg-brand text-white" : "bg-surface2 text-sub hover:text-ink"
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>

                      {/* Complexity Level Filter + Count */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {UI_UX_COMPLEXITY_FILTERS.map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => setUiUxLevel(lvl)}
                              className={`h-7 rounded-lg border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                uiUxLevel === lvl
                                  ? "border-brand bg-brand/10 text-brand"
                                  : "border-border bg-surface text-sub hover:text-ink"
                              }`}
                            >
                              {lvl === "Semua" ? "Semua Level" : lvl}
                            </button>
                          ))}
                        </div>
                        <span className="text-[11px] text-sub tabular-nums">{filteredUiUxTemplates.length} item</span>
                      </div>

                      {filteredUiUxTemplates.length === 0 ? (
                        <div className="rounded-xl border border-border bg-surface2/50 p-5 text-center">
                          <p className="text-xs font-semibold text-ink">Komponen UI/UX tidak ditemukan</p>
                          <p className="mt-1 text-[11px] text-sub">
                            Coba kata kunci lain seperti "biometrik", "boarding", "kursi", "notifikasi", atau "button".
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setUiUxQuery("");
                              setUiUxCategory("Semua");
                              setUiUxLevel("Semua");
                            }}
                            className="mt-3 rounded-lg bg-brand px-3.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Reset Filter
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3 pb-2">
                          {filteredUiUxTemplates.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => handleInsertUiUxTemplate(tpl)}
                              className="opt-scroll-card group flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-left transition-all hover:border-brand hover:shadow-md cursor-pointer"
                              title={`${tpl.name} — ${tpl.description}`}
                            >
                              <UiUxTemplateThumb tpl={tpl} stageW={164} stageH={112} />
                              <div className="border-t border-border bg-surface px-3 py-2.5">
                                <div className="truncate text-[11px] font-semibold leading-tight text-ink group-hover:text-brand">
                                  {tpl.name}
                                </div>
                                <div className="mt-1 flex items-center gap-1 text-[10px] leading-tight text-sub">
                                  <span className="truncate">{tpl.level}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{tpl.category.split(" ")[0]}</span>
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* SUB-TAB B: FREE ICONIFY API ICON PACK BROWSER (5 BUNDLES) */}
                  {elementsSubTab === "icons" && <IconPackBrowser onInsertIcon={handleInsertApiIcon} />}

                  {/* SUB-TAB C: BASIC SHAPES, LINES & TICKET CODES */}
                  {elementsSubTab === "shapes" && (
                    <div className="space-y-4">
                      <div>
                        <p className="mb-2 text-[11px] font-semibold text-sub">Bentuk Dasar &amp; Garis</p>
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            { label: "Rectangle", type: "rect" as const, preview: <div className="h-7 w-10 rounded-md bg-[#FF5364]" /> },
                            { label: "Ellipse", type: "circle" as const, preview: <div className="h-8 w-8 rounded-full bg-sky-400" /> },
                            { label: "Polygon", type: "polygon" as const, preview: <Hexagon size={28} className="text-amber-400" /> },
                            { label: "Star", type: "star" as const, preview: <Star size={28} className="text-purple-400" /> },
                            { label: "Garis", type: "line" as const, preview: <div className="h-1 w-12 rounded-full bg-ink" /> },
                            { label: "Panah", type: "arrow" as const, preview: <ArrowRight size={24} className="text-emerald-400" /> },
                          ].map((el) => (
                            <button
                              key={el.label}
                              type="button"
                              onClick={() => addNodeToActiveArtboard(el.type)}
                              className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface2/70 p-3 transition-colors hover:border-brand cursor-pointer"
                            >
                              <div className="flex h-9 items-center justify-center">{el.preview}</div>
                              <span className="text-[11px] font-medium text-ink">{el.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="mb-2 text-[11px] font-semibold text-sub">Elemen Cepat Ticketing</p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              addNodeToActiveArtboard("image", {
                                name: "QR Code Vektor",
                                src: UI_SVG_QR_DARK,
                                originalSrc: UI_SVG_QR_DARK,
                                width: 160,
                                height: 160,
                                imageFit: "contain",
                                cornerRadius: 8,
                                basicEnabled: false,
                              })
                            }
                            className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface2/70 p-3 transition-colors hover:border-brand cursor-pointer"
                          >
                            <img src={UI_SVG_QR_DARK} alt="QR Code" className="h-10 w-10 rounded-md object-contain" />
                            <span className="text-[11px] font-medium text-ink">QR Code</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              addNodeToActiveArtboard("image", {
                                name: "Barcode E-Ticket",
                                src: UI_SVG_BARCODE,
                                originalSrc: UI_SVG_BARCODE,
                                width: 320,
                                height: 72,
                                imageFit: "contain",
                                cornerRadius: 0,
                                basicEnabled: false,
                              })
                            }
                            className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface2/70 p-3 transition-colors hover:border-brand cursor-pointer"
                          >
                            <img src={UI_SVG_BARCODE} alt="Barcode" className="h-8 w-24 rounded-xs bg-white object-contain p-1" />
                            <span className="text-[11px] font-medium text-ink">Barcode Tiket</span>
                          </button>
                        </div>
                      </div>

                      <ShapePackBrowser onInsertShape={handleInsertApiShape} />
                    </div>
                  )}

                  {/* SUB-TAB D: SEAMLESS & API-POWERED PATTERN LIBRARY */}
                  {elementsSubTab === "patterns" && (
                    <PatternPackBrowser
                      artboardWidth={activeArtboard.width}
                      artboardHeight={activeArtboard.height}
                      onInsertPattern={handleInsertPattern}
                    />
                  )}
                </div>
              )}

              {/* 2. TEXT & 178 FREE GOOGLE FONT PAIRINGS */}
              {leftDrawer === "text" && (
                <>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        addNodeToActiveArtboard("text", {
                          name: "Heading",
                          text: "Headline Utama",
                          fontSize: 72,
                          fontWeight: 800,
                          lineHeight: 1.06,
                        })
                      }
                      className="rounded-lg border border-border bg-surface2 py-2 text-xs font-bold text-ink hover:border-brand cursor-pointer"
                    >
                      Heading
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addNodeToActiveArtboard("text", {
                          name: "Subheading",
                          text: "Subjudul Ringkas",
                          fontSize: 38,
                          fontWeight: 600,
                        })
                      }
                      className="rounded-lg border border-border bg-surface2 py-2 text-xs font-semibold text-ink hover:border-[#FF5364] cursor-pointer"
                    >
                      Subjudul
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addNodeToActiveArtboard("text", {
                          name: "Body Copy",
                          text: "Paragraf deskripsi singkat untuk desain layout Anda.",
                          fontSize: 24,
                          fontWeight: 400,
                        })
                      }
                      className="rounded-lg border border-border bg-surface2 py-2 text-xs font-normal text-ink/80 hover:border-[#FF5364] cursor-pointer"
                    >
                      Body
                    </button>
                  </div>

                  <div className="space-y-2 border-t border-border pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-sub">
                        Font Pairings ({filteredPairings.length})
                      </span>
                      <span className="text-[10px] text-sub">Google Fonts Gratis</span>
                    </div>
                    <div className="relative">
                      <Search size={13} className="absolute left-2.5 top-2.5 text-sub" />
                      <input
                        value={pairingQuery}
                        onChange={(e) => setPairingQuery(e.target.value)}
                        placeholder="Cari gaya tipografi..."
                        className="h-8 w-full rounded-lg border border-border bg-surface2/70 pl-8 pr-2.5 text-xs text-ink placeholder:text-sub/70 outline-none focus:border-[#FF5364]"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {TYPOGRAPHY_PAIRING_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPairingCategory(cat)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                            pairingCategory === cat
                              ? "bg-[#FF5364] text-white"
                              : "bg-surface2 text-sub hover:text-ink"
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      {filteredPairings.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleInsertTypographyPairing(tpl)}
                          className="opt-scroll-card group flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-left transition-all hover:border-brand hover:shadow-md cursor-pointer"
                          title={`${tpl.name} (${tpl.headingFont} + ${tpl.bodyFont})`}
                        >
                          <TypographyPairingThumb tpl={tpl} />
                          <div className="flex items-center justify-between gap-1.5 border-t border-border bg-surface px-2.5 py-2 text-[10px]">
                            <span className="truncate font-semibold text-ink group-hover:text-brand">{tpl.name}</span>
                            <span className="shrink-0 font-mono text-[9px] text-sub">
                              {tpl.headingFont.split(" ")[0]}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* 2.5 PEN, PENCIL & CLIPPING MASK TOOLS */}
              {leftDrawer === "pen" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-sub">Alat Pen &amp; Gambar Bebas</p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool("pen_crop");
                        setPenDraft([]);
                        setLeftDrawer(null);
                        toast.info("Klik titik di atas foto untuk seleksi crop, lalu klik Terapkan");
                      }}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-medium cursor-pointer ${
                        activeTool === "pen_crop"
                          ? "border-brand bg-brand text-white"
                          : "border-border bg-surface2/70 text-ink hover:border-brand"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Crop size={15} />
                        <span>Pen Crop Foto</span>
                      </span>
                      <span className="font-mono text-[11px] opacity-75">P</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool("pen_vector");
                        setPenDraft([]);
                        setLeftDrawer(null);
                        toast.info("Klik titik di kanvas untuk menggambar shape vektor");
                      }}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-medium cursor-pointer ${
                        activeTool === "pen_vector"
                          ? "border-brand bg-brand text-white"
                          : "border-border bg-surface2/70 text-ink hover:border-brand"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <PenTool size={15} />
                        <span>Pen Vektor</span>
                      </span>
                      <span className="font-mono text-[11px] opacity-75">⇧P</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool("draw");
                        setLeftDrawer(null);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-medium cursor-pointer ${
                        activeTool === "draw"
                          ? "border-brand bg-brand text-white"
                          : "border-border bg-surface2/70 text-ink hover:border-brand"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Pencil size={15} />
                        <span>Pencil Freehand</span>
                      </span>
                      <span className="font-mono text-[11px] opacity-75">B</span>
                    </button>
                  </div>

                  <div className="space-y-2 border-t border-border pt-3">
                    <p className="text-[11px] font-semibold text-sub">Clipping Mask</p>
                    <p className="text-[11px] leading-relaxed text-sub">
                      Pilih 2 layer (Shape di bawah + Foto/Layer di atas) lalu klik Clipping Mask, atau gunakan mask cepat pada layer terpilih.
                    </p>
                    <button
                      type="button"
                      onClick={hasClipMaskSelection ? releaseClippingMask : applyClippingMask}
                      className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-brand text-xs font-semibold text-white hover:bg-[#F14254] cursor-pointer"
                    >
                      <Layers2 size={14} />
                      <span>{hasClipMaskSelection ? "Lepas Clipping Mask" : "Terapkan Clipping Mask"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 3. FRAMES, SECTION & PRESETS */}
              {leftDrawer === "frames" && (
                <>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => addArtboard(1080, 1350)}
                      className="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface2/70 py-2.5 text-[11px] font-semibold text-ink hover:border-brand cursor-pointer"
                    >
                      <Frame size={15} className="text-brand" />
                      <span>Frame</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addSectionToActiveArtboard()}
                      className="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface2/70 py-2.5 text-[11px] font-semibold text-ink hover:border-brand cursor-pointer"
                    >
                      <LayoutTemplate size={15} className="text-brand" />
                      <span>Section</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool("pen_crop");
                        setPenDraft([]);
                        setLeftDrawer(null);
                        toast.info("Slice / Pen Crop aktif: klik area foto untuk memotong");
                      }}
                      className="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface2/70 py-2.5 text-[11px] font-semibold text-ink hover:border-brand cursor-pointer"
                    >
                      <Scissors size={15} className="text-brand" />
                      <span>Slice</span>
                    </button>
                  </div>

                  <div className="space-y-2 rounded-xl border border-border bg-surface2/60 p-3">
                    <span className="text-[11px] font-semibold text-ink">Ukuran Kustom</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="mb-1 block text-[10px] text-sub">Lebar (px)</span>
                        <input
                          type="number"
                          value={customW}
                          onChange={(e) => setCustomW(Math.max(100, Number(e.target.value) || 1080))}
                          className={STUDIO_INPUT}
                        />
                      </div>
                      <div>
                        <span className="mb-1 block text-[10px] text-sub">Tinggi (px)</span>
                        <input
                          type="number"
                          value={customH}
                          onChange={(e) => setCustomH(Math.max(100, Number(e.target.value) || 1350))}
                          className={STUDIO_INPUT}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => addArtboard(customW, customH, `Frame ${customW}×${customH}`)}
                      className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#FF5364] text-xs font-semibold text-white hover:bg-[#F14254] cursor-pointer"
                    >
                      <Plus size={14} /> Tambah Frame Kustom
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-sub">Preset Standar</p>
                    {ARTBOARD_PRESETS.filter((p) => p.id !== "custom").map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => addArtboard(preset.width, preset.height, preset.name)}
                        className="flex w-full items-center justify-between rounded-xl border border-border bg-surface2/60 px-3 py-2.5 text-left transition-colors hover:border-[#FF5364] cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-medium text-ink">{preset.name}</div>
                          <div className="text-[10px] text-sub">{preset.category}</div>
                        </div>
                        <span className="font-mono text-[11px] text-sub tabular-nums">
                          {preset.width}×{preset.height}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* 4. PHOTO & MEDIA */}
              {leftDrawer === "media" && (
                <>
                  <button
                    type="button"
                    onClick={() => fileUploadRef.current?.click()}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#FF5364] text-xs font-semibold text-white hover:bg-[#F14254] cursor-pointer"
                  >
                    <Upload size={14} /> Unggah Foto dari Perangkat
                  </button>

                  <div>
                    <p className="mb-2 text-[11px] font-semibold text-sub">Foto Contoh Studio</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(["editorial", "product", "architecture"] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => handleInsertSamplePhoto(v)}
                          className="overflow-hidden rounded-lg border border-border bg-surface2/60 hover:border-[#FF5364] cursor-pointer"
                        >
                          <img src={createSampleStudioPhotoDataUrl(v)} alt={v} className="h-16 w-full object-cover" />
                          <span className="block py-1 text-[10px] font-medium capitalize text-ink/90">{v}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {assets.filter((a) => a.type === "image").length > 0 && (
                    <div>
                      <p className="mb-2 text-[11px] font-semibold text-sub">Asset Library Workspace</p>
                      <div className="grid grid-cols-2 gap-2">
                        {assets
                          .filter((a) => a.type === "image")
                          .map((asset) => (
                            <button
                              key={asset.id}
                              type="button"
                              onClick={() => insertImageOnArtboard(asset.url, asset.name)}
                              className="overflow-hidden rounded-xl border border-border bg-surface2 text-left transition-colors hover:border-brand cursor-pointer"
                            >
                              <SafeStudioThumb src={asset.url} alt={asset.name} className="h-20 w-full object-cover" />
                              <span className="block truncate px-2 py-1.5 text-[10px] font-medium text-ink">
                                {asset.name}
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* 5. BRAND KIT */}
              {leftDrawer === "brand" && (
                <>
                  <div>
                    <p className="mb-2 text-[11px] font-semibold text-sub">Palet Warna {brandKit.brand_name}</p>
                    <div className="grid grid-cols-4 gap-2">
                      {brandKit.colors.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            if (primarySelectedNode) {
                              updateSelectedNode({ fill: { type: "solid", color: c.hex } });
                            } else {
                              updateActiveArtboard({ background: { type: "solid", color: c.hex } });
                            }
                          }}
                          className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-surface2/60 p-2 hover:border-[#FF5364] cursor-pointer"
                          title={`Terapkan ${c.name} (${c.hex})`}
                        >
                          <div className="h-8 w-8 rounded-full border border-border shadow-xs" style={{ backgroundColor: c.hex }} />
                          <span className="font-mono text-[9px] text-sub">{c.hex}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {brandKit.logos.length > 0 && (
                    <div>
                      <p className="mb-2 text-[11px] font-semibold text-sub">Logo Brand</p>
                      <div className="grid grid-cols-2 gap-2">
                        {brandKit.logos.map((lg) => (
                          <button
                            key={lg.id}
                            type="button"
                            onClick={() => insertImageOnArtboard(lg.url, lg.name, 420, 420)}
                            className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-surface2/60 p-2.5 hover:border-[#FF5364] cursor-pointer"
                          >
                            <SafeStudioThumb src={lg.url} alt={lg.name} className="h-12 w-full object-contain" />
                            <span className="truncate text-[10px] text-ink">{lg.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* 6. REMOVE METADATA (EXIF/GPS/KAMERA) RIGHT INSIDE EDITOR */}
              {leftDrawer === "metadata" && (
                <div className="space-y-3">
                  <p className="text-xs leading-relaxed text-sub">
                    Hapus seluruh jejak EXIF, lokasi GPS, model kamera, &amp; metadata XMP secara instan sebelum gambar dipublikasikan.
                  </p>
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (e.dataTransfer.files) handleCleanMetadataFiles(e.dataTransfer.files);
                    }}
                    onClick={() => metaInputRef.current?.click()}
                    className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface2/60 px-4 py-7 text-center transition-colors hover:border-[#FF5364]"
                  >
                    {metaBusy ? (
                      <Loader2 size={22} className="animate-spin text-[#FF5364]" />
                    ) : (
                      <ShieldCheck size={24} className="text-emerald-400" />
                    )}
                    <div className="text-xs font-semibold text-ink">
                      {metaBusy ? "Membersihkan metadata..." : "Drop atau Pilih Gambar"}
                    </div>
                    <div className="text-[11px] text-sub">JPG, PNG, WebP · Otomatis terunduh bersih</div>
                  </div>

                  {metaResults.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-sub">Baru Dibersihkan</p>
                      {metaResults.map((res) => (
                        <div
                          key={res.id}
                          className="rounded-xl border border-border bg-surface2/60 p-2.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-ink">{res.cleanFilename}</span>
                            <button
                              type="button"
                              onClick={() => triggerDownload(res.cleanBlob, res.cleanFilename)}
                              className="shrink-0 text-[#FF5364] hover:underline cursor-pointer"
                            >
                              Unduh
                            </button>
                          </div>
                          <div className="mt-1 font-mono text-[10px] text-sub">
                            {res.width}×{res.height} · {formatBytesShort(res.originalSize)} → {formatBytesShort(res.cleanSize)}
                          </div>
                          <div className="mt-1 text-[10px] text-emerald-400">
                            {res.removedTags.length > 0
                              ? `Dihapus: ${res.removedTags.join(", ")}`
                              : "Diverifikasi bersih tanpa tag EXIF/GPS"}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* UNIFIED BOTTOM FLOATING BAR (Zero Overlap & Perfectly Centered)     */}
        {/* =================================================================== */}
        <div className="pointer-events-none absolute bottom-4 left-4 right-[348px] z-30 flex items-end justify-between gap-3 xl:grid xl:grid-cols-[1fr_auto_1fr] xl:items-end">
          {/* LEFT: Zoom Controls + Reset Panel */}
          <div className="pointer-events-auto flex items-center gap-2 justify-self-start">
            <div className="flex h-10 items-center gap-1 rounded-xl border border-border bg-surface px-2 shadow-xl">
              <button
                type="button"
                onClick={() => fitArtboardToScreen()}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                title="Paskan Kanvas ke Layar (0)"
              >
                <Maximize2 size={13} />
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  showGrid ? "bg-brand/15 text-brand" : "text-sub hover:bg-surface2 hover:text-ink"
                }`}
                title="Toggle Grid Kanvas"
              >
                <Grid size={13} />
              </button>
              <div className="mx-1 h-4 w-px bg-border" />
              <button
                type="button"
                onClick={() => onZoomChange(Math.max(0.15, Math.round((zoom - 0.1) * 100) / 100))}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                title="Perkecil (-)"
              >
                <Minus size={13} />
              </button>
              <button
                type="button"
                onClick={() => fitArtboardToScreen()}
                className="min-w-[52px] rounded-lg px-2 py-1 font-mono text-xs font-medium text-ink hover:bg-surface2 tabular-nums cursor-pointer"
                title="Paskan ke layar (0)"
              >
                {Math.round(zoom * 100)} %
              </button>
              <button
                type="button"
                onClick={() => onZoomChange(Math.min(5, Math.round((zoom + 0.1) * 100) / 100))}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                title="Perbesar (+)"
              >
                <Plus size={13} />
              </button>
              {!slidesStripOpen && (
                <button
                  type="button"
                  onClick={() => setSlidesStripOpen(true)}
                  className="ml-1 border-l border-border pl-2 pr-1 text-[11px] font-medium text-sub hover:text-ink cursor-pointer"
                >
                  {safeData.artboards.length} Frame
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={resetAllPanelPositions}
              className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium shadow-xl transition-colors cursor-pointer ${
                hasMovedPanels
                  ? "border-brand/50 bg-surface text-brand hover:bg-brand/10"
                  : "border-border bg-surface text-sub hover:bg-surface2 hover:text-ink"
              }`}
              title="Reset posisi panel kiri & kanan ke letak default"
            >
              <RotateCcw size={13} />
              <span className="whitespace-nowrap">Reset Panel</span>
            </button>
          </div>

          {/* CENTER: Slide/Frame Thumbnail Carousel */}
          <div className="flex min-w-0 justify-self-center">
            {slidesStripOpen && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-border bg-surface px-2.5 py-2 shadow-xl">
                <button
                  type="button"
                  onClick={() => setSlidesStripOpen(false)}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface2 text-sub hover:text-ink cursor-pointer"
                  title="Sembunyikan Strip Frame"
                >
                  <X size={11} />
                </button>
                <div className="flex max-w-[280px] items-center gap-2 overflow-x-auto px-1 py-0.5 xl:max-w-[360px]">
                  {safeData.artboards.map((ab, idx) => {
                    const active = ab.id === activeArtboard.id;
                    return (
                      <button
                        key={ab.id}
                        type="button"
                        onClick={() => {
                          setActiveArtboardId(ab.id);
                          setSelectedIds([]);
                          fitArtboardToScreen(ab);
                        }}
                        className={`relative flex h-14 w-11 shrink-0 rounded-[10px] border-2 p-[2px] transition-colors cursor-pointer ${
                          active
                            ? "border-brand bg-surface"
                            : "border-transparent bg-transparent opacity-80 hover:border-border hover:opacity-100"
                        }`}
                        title={`${ab.name} (${ab.width}×${ab.height})`}
                      >
                        <div
                          className="flex h-full w-full flex-col items-center justify-end overflow-hidden rounded-[6px] border border-black/10"
                          style={{ background: cssFill(ab.background) }}
                        >
                          <span className="w-full bg-black/55 py-0.5 text-center font-mono text-[9px] font-semibold leading-none text-white">
                            {idx + 1}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => addArtboard(1080, 1350)}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-white shadow-sm hover:bg-[#F14254] cursor-pointer"
                  title="Tambah Frame 1080×1350 (F)"
                >
                  <Plus size={13} />
                </button>
              </div>
            )}
          </div>

          {/* RIGHT: Frame Dimension & Quick Actions */}
          <div className="pointer-events-auto hidden items-center gap-2 justify-self-end xl:flex">
            <div className="flex h-10 items-center rounded-xl border border-border bg-surface px-3 font-mono text-xs font-medium text-ink shadow-xl tabular-nums">
              {activeArtboard.width}×{activeArtboard.height}
            </div>
            <button
              type="button"
              onClick={duplicateActiveArtboard}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-ink/80 shadow-xl hover:border-brand/50 hover:text-ink cursor-pointer"
              title="Duplikasi Frame Aktif"
            >
              <Copy size={14} />
            </button>
            <button
              type="button"
              onClick={() => deleteArtboard(activeArtboard.id)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-ink/80 shadow-xl hover:border-rose-500/50 hover:text-rose-400 cursor-pointer"
              title="Hapus Frame Aktif"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {/* =================================================================== */}
        {/* DRAGGABLE FLOATING RIGHT INSPECTOR PANEL (Design | Layers | Photo)  */}
        {/* =================================================================== */}
        <aside
          style={{
            right: 16 - panelPositions.right.x,
            top: 16 + panelPositions.right.y,
            maxHeight: `calc(100% - ${32 + panelPositions.right.y}px)`,
            height: `calc(100% - ${32 + panelPositions.right.y}px)`,
          }}
          className="absolute z-30 flex w-[316px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Draggable Top Handle Bar */}
          <div
            onPointerDown={startDragRightPanel}
            onDoubleClick={resetRightPanelPos}
            className="flex h-6 shrink-0 cursor-grab items-center justify-center border-b border-border/60 bg-surface2/45 text-sub transition-colors hover:bg-surface2 hover:text-ink active:cursor-grabbing"
            title="Geser posisi panel inspektor · Klik 2× untuk reset"
          >
            <GripHorizontal size={14} />
          </div>

          {/* Top Tabs: Design | Layers | Photo */}
          <div className="flex items-center gap-5 border-b border-border px-4 pt-3 pb-2.5">
            {(
              [
                { id: "design" as const, label: "Design" },
                { id: "layers" as const, label: "Layers", count: activeArtboardNodes.length },
                { id: "photo" as const, label: "Photo" },
              ] as const
            ).map((tab) => {
              const act = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`relative flex items-center gap-1 pb-1 text-[13px] font-semibold transition-colors cursor-pointer ${
                    act ? "text-ink" : "text-sub hover:text-ink"
                  }`}
                >
                  <span>{tab.label}</span>
                  {"count" in tab && tab.count > 0 && (
                    <span className="rounded bg-surface2 px-1.5 py-0.5 font-mono text-[10px] text-sub">
                      {tab.count}
                    </span>
                  )}
                  {act && <span className="absolute -bottom-[11px] left-0 right-0 h-0.5 rounded-full bg-brand" />}
                </button>
              );
            })}
          </div>

          <div key={inspectorTab} className="animate-tab-in flex-1 overflow-y-auto p-4">
            {/* TAB 1: DESIGN INSPECTOR */}
            {inspectorTab === "design" && (
              <div className="space-y-5">
                {selectedIds.length > 1 && (
                  <div className="rounded-xl border border-brand/30 bg-brand/8 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-ink">
                        {isSingleGroupSelected
                          ? `Grup · ${selectedIds.length} Layer`
                          : `${selectedIds.length} Layer Terpilih`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        className="text-[11px] font-medium text-sub hover:text-ink cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                    {isSingleGroupSelected && (
                      <p className="text-[10px] leading-snug text-sub">
                        Klik 2× teks untuk edit langsung, atau tahan Alt+Klik untuk pilih 1 elemen.
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-1.5">
                      {isSingleGroupSelected ? (
                        <button
                          type="button"
                          onClick={ungroupSelectedNodes}
                          className="flex h-8 items-center justify-center gap-1 rounded-lg border border-brand bg-brand text-[11px] font-semibold text-white hover:bg-[#F14254] cursor-pointer"
                        >
                          <Ungroup size={12} /> Ungroup
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={groupSelectedNodes}
                          className="flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-surface text-[11px] font-semibold text-ink hover:border-brand cursor-pointer"
                        >
                          <Group size={12} /> Group
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={hasClipMaskSelection ? releaseClippingMask : applyClippingMask}
                        className={`flex h-8 items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          hasClipMaskSelection
                            ? "border-emerald-500 bg-emerald-500 text-white"
                            : "border-border bg-surface text-ink hover:border-emerald-500"
                        }`}
                      >
                        <Layers2 size={12} /> {hasClipMaskSelection ? "Lepas Mask" : "Clipping Mask"}
                      </button>
                      <button
                        type="button"
                        onClick={duplicateSelectedNodes}
                        className="flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-surface text-[11px] font-semibold text-ink hover:border-brand cursor-pointer"
                      >
                        <Copy size={12} /> Duplikat
                      </button>
                      <button
                        type="button"
                        onClick={deleteSelectedNodes}
                        className="flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-surface text-[11px] font-semibold text-rose-500 hover:border-rose-500 cursor-pointer"
                      >
                        <Trash2 size={12} /> Hapus
                      </button>
                    </div>
                  </div>
                )}

                {primarySelectedNode ? (
                  <>
                    {/* LAYOUT SECTION */}
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink">Layout</span>
                        <button
                          type="button"
                          onClick={() => setLayoutSectionEnabled((v) => !v)}
                          className={`relative h-5 w-9 rounded-full transition-colors cursor-pointer ${
                            layoutSectionEnabled ? "bg-brand" : "bg-surface2"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                              layoutSectionEnabled ? "left-[18px]" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>

                      {layoutSectionEnabled && (
                        <>
                          {/* Figma 6-Way Alignment Strip */}
                          <div className="grid grid-cols-6 gap-1 rounded-lg bg-surface2 p-1">
                            {[
                              { m: "left" as const, icon: AlignHorizontalJustifyStart, t: "Rata Kiri" },
                              { m: "centerX" as const, icon: AlignHorizontalJustifyCenter, t: "Tengah Horizontal" },
                              { m: "right" as const, icon: AlignHorizontalJustifyEnd, t: "Rata Kanan" },
                              { m: "top" as const, icon: AlignVerticalJustifyStart, t: "Rata Atas" },
                              { m: "centerY" as const, icon: AlignVerticalJustifyCenter, t: "Tengah Vertikal" },
                              { m: "bottom" as const, icon: AlignVerticalJustifyEnd, t: "Rata Bawah" },
                            ].map((al) => {
                              const Icon = al.icon;
                              return (
                                <button
                                  key={al.m}
                                  type="button"
                                  onClick={() => alignSelected(al.m)}
                                  className="flex h-7 items-center justify-center rounded-md text-sub hover:bg-surface hover:text-ink cursor-pointer"
                                  title={al.t}
                                >
                                  <Icon size={13} />
                                </button>
                              );
                            })}
                          </div>

                          {/* Position X / Y */}
                          <div className="grid grid-cols-[64px_1fr_1fr] items-center gap-2">
                            <span className="text-[11px] text-sub">Position</span>
                            <div className="relative">
                              <input
                                type="number"
                                value={Math.round(primarySelectedNode.x)}
                                onChange={(e) => updateSelectedNode({ x: Number(e.target.value) || 0 })}
                                className="h-8 w-full rounded-lg border border-border bg-surface2 pl-2.5 pr-6 text-xs font-medium text-ink outline-none focus:border-brand tabular-nums"
                              />
                              <span className="pointer-events-none absolute right-2 top-2 font-mono text-[10px] text-sub">
                                X
                              </span>
                            </div>
                            <div className="relative">
                              <input
                                type="number"
                                value={Math.round(primarySelectedNode.y)}
                                onChange={(e) => updateSelectedNode({ y: Number(e.target.value) || 0 })}
                                className="h-8 w-full rounded-lg border border-border bg-surface2 pl-2.5 pr-6 text-xs font-medium text-ink outline-none focus:border-brand tabular-nums"
                              />
                              <span className="pointer-events-none absolute right-2 top-2 font-mono text-[10px] text-sub">
                                Y
                              </span>
                            </div>
                          </div>

                          {/* Size W / H + Aspect Lock */}
                          <div className="grid grid-cols-[64px_1fr_1fr] items-center gap-2">
                            <div className="flex items-center justify-between pr-1">
                              <span className="text-[11px] text-sub">Size</span>
                              <button
                                type="button"
                                onClick={() => setLockAspect((v) => !v)}
                                className={`${lockAspect ? "text-brand" : "text-sub hover:text-ink"} cursor-pointer`}
                                title="Kunci Rasio Aspek"
                              >
                                {lockAspect ? <Link2 size={12} /> : <Link2Off size={12} />}
                              </button>
                            </div>
                            <div className="relative">
                              <input
                                type="number"
                                min={1}
                                value={Math.round(primarySelectedNode.width)}
                                onChange={(e) => {
                                  const w = Math.max(1, Number(e.target.value) || 1);
                                  const nextH = lockAspect
                                    ? Math.max(1, Math.round(w * (primarySelectedNode.height / Math.max(1, primarySelectedNode.width))))
                                    : primarySelectedNode.height;
                                  const patch: Partial<GraphicNode> = lockAspect ? { width: w, height: nextH } : { width: w };
                                  if (primarySelectedNode.lockRadius && primarySelectedNode.cornerRadius) {
                                    const origMin = Math.max(1, Math.min(primarySelectedNode.width, primarySelectedNode.height));
                                    const nextMin = Math.max(1, Math.min(w, nextH));
                                    const effR = Math.min(primarySelectedNode.cornerRadius, origMin / 2);
                                    patch.cornerRadius = Math.max(0, Math.round(effR * (nextMin / origMin)));
                                  }
                                  updateSelectedNode(patch);
                                }}
                                className="h-8 w-full rounded-lg border border-border bg-surface2 pl-2.5 pr-6 text-xs font-medium text-ink outline-none focus:border-brand tabular-nums"
                              />
                              <span className="pointer-events-none absolute right-2 top-2 font-mono text-[10px] text-sub">
                                W
                              </span>
                            </div>
                            <div className="relative">
                              <input
                                type="number"
                                min={1}
                                value={Math.round(primarySelectedNode.height)}
                                onChange={(e) => {
                                  const h = Math.max(1, Number(e.target.value) || 1);
                                  const nextW = lockAspect
                                    ? Math.max(1, Math.round(h * (primarySelectedNode.width / Math.max(1, primarySelectedNode.height))))
                                    : primarySelectedNode.width;
                                  const patch: Partial<GraphicNode> = lockAspect ? { height: h, width: nextW } : { height: h };
                                  if (primarySelectedNode.lockRadius && primarySelectedNode.cornerRadius) {
                                    const origMin = Math.max(1, Math.min(primarySelectedNode.width, primarySelectedNode.height));
                                    const nextMin = Math.max(1, Math.min(nextW, h));
                                    const effR = Math.min(primarySelectedNode.cornerRadius, origMin / 2);
                                    patch.cornerRadius = Math.max(0, Math.round(effR * (nextMin / origMin)));
                                  }
                                  updateSelectedNode(patch);
                                }}
                                className="h-8 w-full rounded-lg border border-border bg-surface2 pl-2.5 pr-6 text-xs font-medium text-ink outline-none focus:border-brand tabular-nums"
                              />
                              <span className="pointer-events-none absolute right-2 top-2 font-mono text-[10px] text-sub">
                                H
                              </span>
                            </div>
                          </div>

                          {/* Rotate Interactive Dial + Degree Box + Flip */}
                          <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                            <span className="text-[11px] text-sub">Rotate</span>
                            <div className="flex items-center gap-2">
                              <div
                                onPointerDown={handleAngleDialPointer}
                                className="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface2"
                                title="Putar dial sudut"
                              >
                                <div
                                  className="absolute inset-0 flex justify-center pt-1"
                                  style={{ transform: `rotate(${primarySelectedNode.rotation || 0}deg)` }}
                                >
                                  <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                                </div>
                              </div>
                              <input
                                type="number"
                                value={Math.round(primarySelectedNode.rotation || 0)}
                                onChange={(e) => updateSelectedNode({ rotation: Number(e.target.value) || 0 })}
                                className="h-8 w-16 rounded-lg border border-border bg-surface2 px-2 text-xs font-medium text-ink outline-none focus:border-brand tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => updateSelectedNode({ flipX: !primarySelectedNode.flipX })}
                                className={`flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer ${
                                  primarySelectedNode.flipX
                                    ? "border-brand bg-brand/12 text-brand"
                                    : "border-border bg-surface2 text-sub hover:text-ink"
                                }`}
                                title="Flip Horizontal"
                              >
                                <FlipHorizontal2 size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelectedNode({ flipY: !primarySelectedNode.flipY })}
                                className={`flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer ${
                                  primarySelectedNode.flipY
                                    ? "border-brand bg-brand/12 text-brand"
                                    : "border-border bg-surface2 text-sub hover:text-ink"
                                }`}
                                title="Flip Vertical"
                              >
                                <FlipVertical2 size={13} />
                              </button>
                            </div>
                          </div>

                          {/* Single Corner Radius Control with Proportional Lock Radius */}
                          {(primarySelectedNode.type === "rect" || primarySelectedNode.type === "image") && (
                            <div className="space-y-1.5">
                              <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                                <div className="flex items-center justify-between pr-1">
                                  <span className="text-[11px] text-sub">Radius</span>
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedNode({ lockRadius: !primarySelectedNode.lockRadius })}
                                    className={`flex h-5 w-5 items-center justify-center rounded-md transition-colors cursor-pointer ${
                                      primarySelectedNode.lockRadius
                                        ? "bg-brand/15 text-brand"
                                        : "text-sub hover:bg-surface2 hover:text-ink"
                                    }`}
                                    title={
                                      primarySelectedNode.lockRadius
                                        ? "Lock Radius Aktif — bentuk sudut tetap proporsional saat ukuran diubah"
                                        : "Aktifkan Lock Radius agar bentuk sudut tetap sama saat objek diperbesar/diperkecil"
                                    }
                                  >
                                    {primarySelectedNode.lockRadius ? <Lock size={11} /> : <Unlock size={11} />}
                                  </button>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="range"
                                    min={0}
                                    max={Math.max(200, Math.round(Math.min(primarySelectedNode.width, primarySelectedNode.height) / 2))}
                                    value={primarySelectedNode.cornerRadius || 0}
                                    onChange={(e) => updateSelectedNode({ cornerRadius: Number(e.target.value) })}
                                    className="h-1.5 flex-1 cursor-pointer accent-[#FF5364]"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    value={primarySelectedNode.cornerRadius || 0}
                                    onChange={(e) => updateSelectedNode({ cornerRadius: Math.max(0, Number(e.target.value) || 0) })}
                                    className="h-7 w-14 rounded-md border border-border bg-surface2 px-1.5 text-center font-mono text-[11px] text-ink outline-none focus:border-brand tabular-nums"
                                  />
                                </div>
                              </div>
                              {primarySelectedNode.lockRadius && (
                                <p className="pl-[72px] text-[10px] text-sub">
                                  Lock Radius aktif · sudut otomatis menyesuaikan skala objek
                                </p>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </section>

                    {/* TEXT SECTION (Exact Playground Duperré structure!) */}
                    {primarySelectedNode.type === "text" && (
                      <section className="space-y-3 border-t border-border pt-4">
                        <span className="block text-xs font-semibold text-ink">Text</span>

                        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">Font</span>
                          <FontPickerDropdown
                            value={primarySelectedNode.fontFamily || "DM Sans"}
                            onChange={(v) => updateSelectedNode({ fontFamily: v })}
                            ariaLabel="Font Family"
                          />
                        </div>

                        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">Weight</span>
                          <AppSelect
                            value={String(primarySelectedNode.fontWeight || 700)}
                            onValueChange={(v) => updateSelectedNode({ fontWeight: Number(v) })}
                            options={[
                              { value: "300", label: "Light (300)" },
                              { value: "400", label: "Regular (400)" },
                              { value: "500", label: "Medium (500)" },
                              { value: "600", label: "SemiBold (600)" },
                              { value: "700", label: "Bold (700)" },
                              { value: "800", label: "ExtraBold (800)" },
                              { value: "900", label: "Black (900)" },
                            ]}
                            className="h-9 w-full text-xs"
                            aria-label="Font Weight"
                          />
                        </div>

                        <div className="grid grid-cols-[64px_1fr_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">Size</span>
                          <input
                            type="number"
                            min={8}
                            max={360}
                            value={primarySelectedNode.fontSize || 48}
                            onChange={(e) => updateSelectedNode({ fontSize: Math.max(8, Number(e.target.value) || 24) })}
                            className={STUDIO_INPUT}
                          />
                          <div className="relative">
                            <input
                              type="number"
                              step={0.05}
                              min={0.7}
                              max={3}
                              value={primarySelectedNode.lineHeight ?? 1.18}
                              onChange={(e) => updateSelectedNode({ lineHeight: Number(e.target.value) || 1.2 })}
                              className="h-8 w-full rounded-lg border border-border bg-surface2 pl-2 pr-6 text-xs text-ink outline-none focus:border-brand tabular-nums"
                              title="Line Height"
                            />
                            <span className="pointer-events-none absolute right-2 top-2 font-mono text-[9px] text-sub">
                              LH
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">Spacing</span>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={-8}
                              max={40}
                              step={0.5}
                              value={primarySelectedNode.letterSpacing || 0}
                              onChange={(e) => updateSelectedNode({ letterSpacing: Number(e.target.value) })}
                              className="h-1.5 flex-1 accent-[#FF5364]"
                            />
                            <span className="w-10 text-right font-mono text-[11px] text-ink tabular-nums">
                              {primarySelectedNode.letterSpacing || 0}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">Color</span>
                          <div className="flex items-center justify-end gap-2">
                            <span className="font-mono text-[11px] text-sub">
                              {primarySelectedNode.fill?.type === "linear"
                                ? "LINEAR"
                                : primarySelectedNode.fill?.type === "radial"
                                  ? "RADIAL"
                                  : primarySelectedNode.fill?.color === "transparent"
                                    ? "NONE"
                                    : (primarySelectedNode.fill?.color || "#0F172A").toUpperCase()}
                            </span>
                            <StudioColorPicker
                              allowGradient
                              allowTransparent
                              fill={primarySelectedNode.fill || { type: "solid", color: "#0F172A" }}
                              onFillChange={(nextFill) => updateSelectedNode({ fill: nextFill })}
                              brandColors={brandKit.colors.map((c) => c.hex)}
                              title="Warna & Gradasi Teks"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">Block BG</span>
                          {primarySelectedNode.textBgColor && primarySelectedNode.textBgColor !== "transparent" ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <span className="font-mono text-[11px] text-sub">
                                {primarySelectedNode.textBgColor.toUpperCase()}
                              </span>
                              <StudioColorPicker
                                value={primarySelectedNode.textBgColor}
                                onChange={(c) => updateSelectedNode({ textBgColor: c })}
                                brandColors={brandKit.colors.map((c) => c.hex)}
                                title="Ubah Warna Block Background Teks"
                              />
                              <button
                                type="button"
                                onClick={() => updateSelectedNode({ textBgColor: "transparent" })}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface2 text-sub transition-colors hover:border-brand hover:text-brand cursor-pointer"
                                title="Hapus Block Background Teks"
                                aria-label="Hapus Block Background Teks"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateSelectedNode({ textBgColor: "#1D4ED8" })}
                                className="flex h-7 items-center gap-1 rounded-lg border border-border bg-surface2 px-2.5 text-[11px] font-medium text-sub transition-colors hover:border-brand hover:text-ink cursor-pointer"
                                title="Tambah Block Background Teks"
                              >
                                <Plus size={12} />
                                Tambah BG
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Ergonomic Text Outline Card (Color + Stepper/Slider + Outside/Inside) */}
                        <div className="space-y-2.5 rounded-xl border border-border bg-surface2/60 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-ink">Outline Teks</span>
                            {(primarySelectedNode.textOutlineWidth || 0) > 0 ? (
                              <div className="flex items-center gap-1.5">
                                <StudioColorPicker
                                  value={primarySelectedNode.textOutlineColor || "#FFFFFF"}
                                  onChange={(c) =>
                                    updateSelectedNode({
                                      textOutlineColor: c,
                                      textOutlineWidth: Math.max(1, primarySelectedNode.textOutlineWidth || 2),
                                    })
                                  }
                                  brandColors={brandKit.colors.map((c) => c.hex)}
                                  title="Warna Outline Teks"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateSelectedNode({ textOutlineWidth: 0 })}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-sub transition-colors hover:border-brand hover:text-brand cursor-pointer"
                                  title="Hapus Outline Teks"
                                  aria-label="Hapus Outline Teks"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedNode({
                                    textOutlineWidth: 2,
                                    textOutlineColor: primarySelectedNode.textOutlineColor || "#FFFFFF",
                                    textOutlinePosition: primarySelectedNode.textOutlinePosition || "outside",
                                  })
                                }
                                className="flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-medium text-sub transition-colors hover:border-brand hover:text-ink cursor-pointer"
                              >
                                <Plus size={12} /> Tambah
                              </button>
                            )}
                          </div>

                          {(primarySelectedNode.textOutlineWidth || 0) > 0 && (
                            <div className="space-y-2">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelectedNode({
                                      textOutlineWidth: Math.max(
                                        0,
                                        Number(((primarySelectedNode.textOutlineWidth || 0) - 0.5).toFixed(1))
                                      ),
                                    })
                                  }
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-sub hover:border-brand hover:text-ink cursor-pointer"
                                  title="Kurangi Ketebalan"
                                >
                                  <Minus size={12} />
                                </button>
                                <input
                                  type="range"
                                  min={0.5}
                                  max={20}
                                  step={0.5}
                                  value={primarySelectedNode.textOutlineWidth || 0}
                                  onChange={(e) =>
                                    updateSelectedNode({ textOutlineWidth: Math.max(0, Number(e.target.value)) })
                                  }
                                  className="h-1.5 flex-1 cursor-pointer accent-[#FF5364]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelectedNode({
                                      textOutlineWidth: Math.min(
                                        24,
                                        Number(((primarySelectedNode.textOutlineWidth || 0) + 0.5).toFixed(1))
                                      ),
                                    })
                                  }
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-sub hover:border-brand hover:text-ink cursor-pointer"
                                  title="Tambah Ketebalan"
                                >
                                  <Plus size={12} />
                                </button>
                                <div className="flex h-7 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-surface font-mono text-[11px] font-medium text-ink tabular-nums">
                                  {primarySelectedNode.textOutlineWidth}px
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-0.5">
                                {(
                                  [
                                    { id: "outside" as const, label: "Outside" },
                                    { id: "inside" as const, label: "Inside" },
                                  ] as const
                                ).map((opt) => {
                                  const active = (primarySelectedNode.textOutlinePosition || "outside") === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => updateSelectedNode({ textOutlinePosition: opt.id })}
                                      className={`h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                        active ? "bg-brand/15 text-brand" : "text-sub hover:text-ink"
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">Align</span>
                          <div className="grid grid-cols-4 gap-1 rounded-lg bg-surface2 p-1">
                            {(
                              [
                                { v: "left" as const, icon: AlignLeft },
                                { v: "center" as const, icon: AlignCenter },
                                { v: "right" as const, icon: AlignRight },
                                { v: "left" as const, icon: AlignJustify, id: "justify" },
                              ] as const
                            ).map((al, i) => {
                              const Icon = al.icon;
                              const act = i < 3 && (primarySelectedNode.textAlign || "left") === al.v;
                              return (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => updateSelectedNode({ textAlign: al.v })}
                                  className={`flex h-7 items-center justify-center rounded-md cursor-pointer ${
                                    act ? "bg-brand/15 text-brand" : "text-sub hover:text-ink"
                                  }`}
                                >
                                  <Icon size={13} />
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">Style</span>
                          <div className="grid grid-cols-4 gap-1 rounded-lg bg-surface2 p-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedNode({ fontWeight: (primarySelectedNode.fontWeight || 700) >= 700 ? 400 : 800 })
                              }
                              className={`flex h-7 items-center justify-center rounded-md cursor-pointer ${
                                (primarySelectedNode.fontWeight || 700) >= 700
                                  ? "bg-surface text-ink"
                                  : "text-sub hover:text-ink"
                              }`}
                              title="Bold"
                            >
                              <Bold size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedNode({
                                  fontStyle: primarySelectedNode.fontStyle === "italic" ? "normal" : "italic",
                                })
                              }
                              className={`flex h-7 items-center justify-center rounded-md cursor-pointer ${
                                primarySelectedNode.fontStyle === "italic"
                                  ? "bg-surface text-ink"
                                  : "text-sub hover:text-ink"
                              }`}
                              title="Italic"
                            >
                              <Italic size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedNode({
                                  textBgColor:
                                    primarySelectedNode.textBgColor && primarySelectedNode.textBgColor !== "transparent"
                                      ? "transparent"
                                      : "#1D4ED8",
                                })
                              }
                              className={`flex h-7 items-center justify-center rounded-md text-[10px] font-bold cursor-pointer ${
                                primarySelectedNode.textBgColor && primarySelectedNode.textBgColor !== "transparent"
                                  ? "bg-brand/15 text-brand"
                                  : "text-sub hover:text-ink"
                              }`}
                              title="Aktifkan / Hapus Block Background Teks"
                            >
                              BG
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedNode({
                                  textTransform: primarySelectedNode.textTransform === "uppercase" ? "none" : "uppercase",
                                })
                              }
                              className={`flex h-7 items-center justify-center rounded-md text-[11px] font-bold cursor-pointer ${
                                primarySelectedNode.textTransform === "uppercase"
                                  ? "bg-surface text-ink"
                                  : "text-sub hover:text-ink"
                              }`}
                              title="UPPERCASE"
                            >
                              TT
                            </button>
                          </div>
                        </div>
                      </section>
                    )}

                    {/* DYNAMIC APPEARANCE & EFFECTS SECTION */}
                    <section className="space-y-3 border-t border-border pt-4">
                      <div>
                        <span className="block text-xs font-semibold text-ink">
                          {primarySelectedNode.type === "text"
                            ? "Efek & Transparansi"
                            : primarySelectedNode.type === "image"
                              ? "Efek & Bingkai"
                              : primarySelectedNode.type === "icon"
                                ? "Warna & Efek Ikon"
                                : "Warna & Efek"}
                        </span>
                        <span className="block text-[10px] text-sub">
                          {primarySelectedNode.type === "text"
                            ? "Atur transparansi, bayangan teks & clipping mask"
                            : primarySelectedNode.type === "image"
                              ? "Atur transparansi, bingkai, bayangan & mask foto"
                              : primarySelectedNode.type === "icon"
                                ? "Ubah warna solid, gradasi, transparansi & bayangan ikon"
                                : "Atur warna isi (fill), outline, bayangan & mask"}
                        </span>
                      </div>

                      {primarySelectedNode.type !== "image" && primarySelectedNode.type !== "text" && (
                        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                          <span className="text-[11px] text-sub">
                            {primarySelectedNode.type === "icon" ? "Warna" : "Fill"}
                          </span>
                          <div className="flex items-center justify-end gap-2">
                            <span className="font-mono text-[11px] text-sub">
                              {primarySelectedNode.fill?.type === "linear"
                                ? "LINEAR"
                                : primarySelectedNode.fill?.type === "radial"
                                  ? "RADIAL"
                                  : (primarySelectedNode.fill?.color || "#FF5364").toUpperCase()}
                            </span>
                            <StudioColorPicker
                              allowGradient
                              allowTransparent={primarySelectedNode.type !== "icon"}
                              fill={primarySelectedNode.fill || { type: "solid", color: "#FF5364" }}
                              onFillChange={(nextFill) => updateSelectedNode({ fill: nextFill })}
                              brandColors={brandKit.colors.map((c) => c.hex)}
                              title={primarySelectedNode.type === "icon" ? "Warna & Gradasi Ikon" : "Warna Isi & Gradasi Shape"}
                            />
                          </div>
                        </div>
                      )}

                      {/* Opacity Coral Slider + % Box */}
                      <div className="grid grid-cols-[64px_1fr_54px] items-center gap-2">
                        <span className="text-[11px] text-sub">Opacity</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round((primarySelectedNode.opacity ?? 1) * 100)}
                          onChange={(e) => updateSelectedNode({ opacity: Number(e.target.value) / 100 })}
                          className="h-1.5 w-full cursor-pointer accent-[#FF5364]"
                        />
                        <div className="flex h-7 items-center justify-center rounded-md border border-border bg-surface2 font-mono text-[11px] text-ink tabular-nums">
                          {Math.round((primarySelectedNode.opacity ?? 1) * 100)}%
                        </div>
                      </div>

                      {/* Ergonomic Outline / Border Card (Shapes & Images only — Text & Vector Icons use Fill/Outline Teks) */}
                      {primarySelectedNode.type !== "text" && primarySelectedNode.type !== "icon" && (
                        <div className="space-y-2.5 rounded-xl border border-border bg-surface2/60 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-ink">
                              {primarySelectedNode.type === "image" ? "Outline / Bingkai" : "Outline / Garis"}
                            </span>
                            {(primarySelectedNode.strokeWidth || 0) > 0 ? (
                              <div className="flex items-center gap-1.5">
                                <StudioColorPicker
                                  value={primarySelectedNode.strokeColor || "#FFFFFF"}
                                  onChange={(c) =>
                                    updateSelectedNode({
                                      strokeColor: c,
                                      strokeWidth: Math.max(1, primarySelectedNode.strokeWidth || 2),
                                    })
                                  }
                                  brandColors={brandKit.colors.map((c) => c.hex)}
                                  title="Warna Outline"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateSelectedNode({ strokeWidth: 0 })}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-sub transition-colors hover:border-brand hover:text-brand cursor-pointer"
                                  title="Hapus Outline"
                                  aria-label="Hapus Outline"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedNode({
                                    strokeWidth: 4,
                                    strokeColor: primarySelectedNode.strokeColor || "#FFFFFF",
                                    strokePosition: primarySelectedNode.strokePosition || "inside",
                                  })
                                }
                                className="flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-medium text-sub transition-colors hover:border-brand hover:text-ink cursor-pointer"
                              >
                                <Plus size={12} /> Tambah
                              </button>
                            )}
                          </div>

                          {(primarySelectedNode.strokeWidth || 0) > 0 && (
                            <div className="space-y-2">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelectedNode({
                                      strokeWidth: Math.max(0, (primarySelectedNode.strokeWidth || 0) - 1),
                                    })
                                  }
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-sub hover:border-brand hover:text-ink cursor-pointer"
                                  title="Kurangi Ketebalan"
                                >
                                  <Minus size={12} />
                                </button>
                                <input
                                  type="range"
                                  min={1}
                                  max={40}
                                  value={primarySelectedNode.strokeWidth || 0}
                                  onChange={(e) =>
                                    updateSelectedNode({ strokeWidth: Math.max(0, Number(e.target.value)) })
                                  }
                                  className="h-1.5 flex-1 cursor-pointer accent-[#FF5364]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelectedNode({
                                      strokeWidth: Math.min(60, (primarySelectedNode.strokeWidth || 0) + 1),
                                    })
                                  }
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-sub hover:border-brand hover:text-ink cursor-pointer"
                                  title="Tambah Ketebalan"
                                >
                                  <Plus size={12} />
                                </button>
                                <div className="flex h-7 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-surface font-mono text-[11px] font-medium text-ink tabular-nums">
                                  {primarySelectedNode.strokeWidth}px
                                </div>
                              </div>

                              {/* Inside vs Outside Toggle */}
                              {primarySelectedNode.type !== "line" &&
                                primarySelectedNode.type !== "arrow" &&
                                primarySelectedNode.type !== "path" && (
                                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-0.5">
                                    {(
                                      [
                                        { id: "inside" as const, label: "Inside" },
                                        { id: "outside" as const, label: "Outside" },
                                      ] as const
                                    ).map((opt) => {
                                      const active = (primarySelectedNode.strokePosition || "inside") === opt.id;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() => updateSelectedNode({ strokePosition: opt.id })}
                                          className={`h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                            active ? "bg-brand/15 text-brand" : "text-sub hover:text-ink"
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                              {/* Stroke Style: Solid / Dashed / Dotted */}
                              <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-0.5">
                                {(
                                  [
                                    { id: "solid" as const, label: "Solid" },
                                    { id: "dashed" as const, label: "Dashed" },
                                    { id: "dotted" as const, label: "Dotted" },
                                  ] as const
                                ).map((st) => {
                                  const active = (primarySelectedNode.strokeStyle || "solid") === st.id;
                                  return (
                                    <button
                                      key={st.id}
                                      type="button"
                                      onClick={() => updateSelectedNode({ strokeStyle: st.id })}
                                      className={`h-6 rounded-md text-[10px] font-medium transition-colors cursor-pointer ${
                                        active ? "bg-surface2 text-ink" : "text-sub hover:text-ink"
                                      }`}
                                    >
                                      {st.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Drop Shadow Toggle + Color + Blur + Y Offset */}
                      <div className="space-y-2 rounded-xl border border-border bg-surface2/60 p-2.5">
                        <label className="flex items-center justify-between text-xs font-medium text-ink cursor-pointer">
                          <span>Drop Shadow</span>
                          <input
                            type="checkbox"
                            checked={Boolean(primarySelectedNode.shadowEnabled)}
                            onChange={(e) => updateSelectedNode({ shadowEnabled: e.target.checked })}
                            className="accent-[#FF5364]"
                          />
                        </label>
                        {primarySelectedNode.shadowEnabled && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] text-sub">Warna Bayangan</span>
                              <StudioColorPicker
                                value={primarySelectedNode.shadowColor || "rgba(0,0,0,0.35)"}
                                onChange={(c) => updateSelectedNode({ shadowColor: c })}
                                brandColors={brandKit.colors.map((c) => c.hex)}
                                title="Warna Drop Shadow"
                              />
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-sub">
                              <span>Blur</span>
                              <span className="font-mono text-ink">{primarySelectedNode.shadowBlur ?? 18}px</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={64}
                              value={primarySelectedNode.shadowBlur ?? 18}
                              onChange={(e) => updateSelectedNode({ shadowBlur: Number(e.target.value) })}
                              className="h-1.5 w-full accent-[#FF5364]"
                            />
                            <div className="flex items-center justify-between text-[10px] text-sub">
                              <span>Jarak Vertikal (Y)</span>
                              <span className="font-mono text-ink">{primarySelectedNode.shadowOffsetY ?? 8}px</span>
                            </div>
                            <input
                              type="range"
                              min={-32}
                              max={48}
                              value={primarySelectedNode.shadowOffsetY ?? 8}
                              onChange={(e) => updateSelectedNode({ shadowOffsetY: Number(e.target.value) })}
                              className="h-1.5 w-full accent-[#FF5364]"
                            />
                          </div>
                        )}
                      </div>

                      {/* Clipping Mask Controls */}
                      <div className="space-y-2 rounded-xl border border-border bg-surface2/60 p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                            <Layers2 size={13} className="text-emerald-500" />
                            Clipping Mask
                          </span>
                          {(primarySelectedNode.clippedToId || primarySelectedNode.isMask) && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-500">
                              {primarySelectedNode.isMask ? "MASK" : "CLIPPED"}
                            </span>
                          )}
                        </div>
                        {primarySelectedNode.clippedToId || primarySelectedNode.isMask ? (
                          <div className="space-y-1.5">
                            <p className="text-[10px] leading-relaxed text-sub">
                              {primarySelectedNode.isMask
                                ? "Shape ini aktif sebagai mask untuk layer di atasnya."
                                : "Geser atau ubah ukuran layer ini untuk mengatur posisi di dalam mask."}
                            </p>
                            <button
                              type="button"
                              onClick={releaseClippingMask}
                              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface text-[11px] font-semibold text-ink hover:border-brand hover:text-brand cursor-pointer"
                            >
                              Lepas Clipping Mask
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="grid grid-cols-4 gap-1.5">
                              {[
                                { shape: "circle" as const, label: "Bulat", icon: Circle },
                                { shape: "rect" as const, label: "Rounded", icon: Square },
                                { shape: "polygon" as const, label: "Hex", icon: Hexagon },
                                { shape: "star" as const, label: "Star", icon: Star },
                              ].map((m) => {
                                const Icon = m.icon;
                                return (
                                  <button
                                    key={m.shape}
                                    type="button"
                                    onClick={() => quickClipWithShape(m.shape)}
                                    className="flex flex-col items-center gap-1 rounded-lg border border-border bg-surface py-1.5 text-[10px] font-medium text-ink hover:border-emerald-500 hover:text-emerald-500 cursor-pointer"
                                    title={`Clipping Mask ${m.label}`}
                                  >
                                    <Icon size={13} />
                                    <span>{m.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              onClick={applyClippingMask}
                              className="flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface text-[11px] font-medium text-sub hover:border-brand hover:text-ink cursor-pointer"
                            >
                              Mask ke Layer Tepat di Bawahnya
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Shortcut Button to Photo Retouch if Image Selected */}
                      {primarySelectedNode.type === "image" && (
                        <button
                          type="button"
                          onClick={() => setInspectorTab("photo")}
                          className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-[#FF5364]/15 text-xs font-semibold text-brand transition-colors hover:bg-[#FF5364] hover:text-white cursor-pointer"
                        >
                          <Sliders size={14} /> Buka Retouch &amp; Color Grading Foto
                        </button>
                      )}
                    </section>
                  </>
                ) : (
                  /* NO NODE SELECTED -> FRAME / ARTBOARD INSPECTOR */
                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <span className="block text-xs font-semibold text-ink">Frame Aktif</span>
                      <input
                        value={activeArtboard.name}
                        onChange={(e) => updateActiveArtboard({ name: e.target.value })}
                        className={STUDIO_INPUT}
                      />
                      {(() => {
                        const presetList = ARTBOARD_PRESETS.filter((p) => p.id !== "custom");
                        const matchedPreset =
                          presetList.find(
                            (p) =>
                              p.name === activeArtboard.name &&
                              p.width === activeArtboard.width &&
                              p.height === activeArtboard.height
                          ) ||
                          presetList.find(
                            (p) => p.width === activeArtboard.width && p.height === activeArtboard.height
                          );
                        const presetOptions = presetList.map((p) => ({
                          value: p.id,
                          label: `${p.name} (${p.width}×${p.height})`,
                        }));
                        if (!matchedPreset) {
                          presetOptions.push({
                            value: "custom",
                            label: `Kustom (${activeArtboard.width}×${activeArtboard.height})`,
                          });
                        }
                        return (
                          <AppSelect
                            value={matchedPreset ? matchedPreset.id : "custom"}
                            placeholder="Pilih Ukuran Preset..."
                            onValueChange={(v) => {
                              const p = presetList.find((x) => x.id === v);
                              if (p) updateActiveArtboard({ width: p.width, height: p.height, name: p.name });
                            }}
                            options={presetOptions}
                            className="h-9 w-full text-xs"
                            aria-label="Ukuran Preset Frame"
                          />
                        );
                      })()}

                      <div className="grid grid-cols-2 gap-2">
                        <div className="relative">
                          <input
                            type="number"
                            min={100}
                            value={activeArtboard.width}
                            onChange={(e) => updateActiveArtboard({ width: Math.max(100, Number(e.target.value) || 1080) })}
                            className="h-8 w-full rounded-lg border border-border bg-surface2 pl-2.5 pr-6 text-xs text-ink outline-none focus:border-brand tabular-nums"
                          />
                          <span className="pointer-events-none absolute right-2 top-2 font-mono text-[10px] text-sub">W</span>
                        </div>
                        <div className="relative">
                          <input
                            type="number"
                            min={100}
                            value={activeArtboard.height}
                            onChange={(e) => updateActiveArtboard({ height: Math.max(100, Number(e.target.value) || 1350) })}
                            className="h-8 w-full rounded-lg border border-border bg-surface2 pl-2.5 pr-6 text-xs text-ink outline-none focus:border-brand tabular-nums"
                          />
                          <span className="pointer-events-none absolute right-2 top-2 font-mono text-[10px] text-sub">H</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 border-t border-border pt-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">Background Frame</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-sub">
                            {activeArtboard.background.type === "linear"
                              ? "LINEAR"
                              : activeArtboard.background.type === "radial"
                                ? "RADIAL"
                                : (activeArtboard.background.color || "#FFFFFF").toUpperCase()}
                          </span>
                          <StudioColorPicker
                            allowGradient
                            size="md"
                            fill={activeArtboard.background}
                            onFillChange={(nextBg) => updateActiveArtboard({ background: nextBg })}
                            brandColors={brandKit.colors.map((c) => c.hex)}
                            title="Warna & Gradasi Background Frame"
                          />
                        </div>
                      </div>

                      {/* Brand Swatches (Circular) */}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {["#FFFFFF", "#0F172A", "#141519", "#F8FAFC", ...brandKit.colors.map((c) => c.hex)].slice(0, 10).map((hex, i) => (
                          <button
                            key={`${hex}_${i}`}
                            type="button"
                            onClick={() => updateActiveArtboard({ background: { type: "solid", color: hex } })}
                            className="h-7 w-7 rounded-full border border-border shadow-xs transition-transform hover:scale-110 cursor-pointer"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-border pt-4">
                      <span className="block text-xs font-semibold text-ink">Panduan Layout</span>
                      <label className="flex items-center justify-between rounded-lg border border-border bg-surface2/60 px-3 py-2 text-xs text-ink/90 cursor-pointer">
                        <span>Social Safe Margins</span>
                        <input
                          type="checkbox"
                          checked={showSocialMargins}
                          onChange={(e) => setShowSocialMargins(e.target.checked)}
                          className="accent-[#FF5364]"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-lg border border-border bg-surface2/60 px-3 py-2 text-xs text-ink/90 cursor-pointer">
                        <span>Magnetic Snap Guides</span>
                        <input
                          type="checkbox"
                          checked={snapEnabled}
                          onChange={(e) => setSnapEnabled(e.target.checked)}
                          className="accent-[#FF5364]"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-lg border border-border bg-surface2/60 px-3 py-2 text-xs text-ink/90 cursor-pointer">
                        <span>Kanvas Dot Grid</span>
                        <input
                          type="checkbox"
                          checked={showGrid}
                          onChange={(e) => setShowGrid(e.target.checked)}
                          className="accent-[#FF5364]"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: PHOTO RETOUCHING & COLOR GRADING (Full First-Class Studio!) */}
            {inspectorTab === "photo" && (
              <AdjustTabInspector
                imageNode={activeImageNode}
                availableImages={availableImagesOnArtboard}
                onSelectImageNode={(id) => setSelectedIds([id])}
                onUpdateImageNode={updateSelectedNode}
                onUploadPhotoToArtboard={() => fileUploadRef.current?.click()}
                onInsertSamplePhoto={handleInsertSamplePhoto}
                histogram={histogram}
                compareSplit={compareSplit}
                onToggleCompareSplit={() => setCompareSplit((v) => !v)}
                splitPct={splitPct}
                onSplitPctChange={setSplitPct}
                adjustMode={photoSubMode}
                onAdjustModeChange={setPhotoSubMode}
                activeRetouchTool={activeRetouchTool}
                onActivateRetouchTool={setActiveRetouchTool}
                brushSize={brushSize}
                onBrushSizeChange={setBrushSize}
                brushOpacity={brushOpacity}
                onBrushOpacityChange={setBrushOpacity}
                brushHardness={brushHardness}
                onBrushHardnessChange={setBrushHardness}
                brushColor={brushColor}
                onBrushColorChange={setBrushColor}
                cloneSource={cloneSource}
                aiStatus={aiStatus}
                onRunAiRemoveBg={runAiRemoveBg}
                onRunAiExpand={runAiExpand}
                onRunHarmonize={runHarmonize}
                aiBusy={aiBusy}
              />
            )}

            {/* TAB 2: LAYERS PANEL */}
            {inspectorTab === "layers" && (
              <div className="flex h-full flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    {activeArtboard.name} ({activeArtboardNodes.length})
                  </span>
                  <div className="flex items-center gap-1.5">
                    {activeArtboardNodes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allUnlocked = activeArtboardNodes.filter((n) => !n.locked).map((n) => n.id);
                          setSelectedIds(selectedIds.length === allUnlocked.length ? [] : allUnlocked);
                        }}
                        className="rounded-md bg-surface2 px-2 py-1 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                      >
                        {selectedIds.length > 0 && selectedIds.length === activeArtboardNodes.filter((n) => !n.locked).length
                          ? "Batal Semua"
                          : "Pilih Semua"}
                      </button>
                    )}
                    {hasGroupedSelection ? (
                      <button
                        type="button"
                        onClick={ungroupSelectedNodes}
                        className="rounded-md bg-brand px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#F14254] cursor-pointer"
                      >
                        Ungroup
                      </button>
                    ) : selectedIds.length > 1 ? (
                      <button
                        type="button"
                        onClick={groupSelectedNodes}
                        className="rounded-md bg-brand px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#F14254] cursor-pointer"
                      >
                        Group
                      </button>
                    ) : null}
                  </div>
                </div>

                <p className="text-[11px] text-sub">
                  Centang atau tahan <span className="font-mono font-semibold text-ink">Shift/Ctrl</span> untuk memilih beberapa layer sekaligus.
                </p>

                <div className="flex-1 space-y-1 overflow-y-auto">
                  {activeArtboardNodes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface2 px-4 py-8 text-center text-xs text-sub">
                      Belum ada layer di frame ini.
                    </div>
                  ) : (
                    [...activeArtboardNodes].reverse().map((node) => {
                      const isSel = selectedIds.includes(node.id);
                      const TypeIcon =
                        node.type === "text"
                          ? Type
                          : node.type === "image"
                            ? ImageIcon
                            : node.type === "icon"
                              ? Sparkles
                              : node.type === "circle"
                                ? Circle
                                : Square;
                      return (
                        <div
                          key={node.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            const multi = e.shiftKey || e.ctrlKey || e.metaKey;
                            setSelectedIds(
                              multi
                                ? isSel
                                  ? selectedIds.filter((i) => i !== node.id)
                                  : [...selectedIds, node.id]
                                : [node.id]
                            );
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!selectedIds.includes(node.id)) setSelectedIds([node.id]);
                            setContextMenu({ x: e.clientX, y: e.clientY, nodeId: node.id });
                          }}
                          className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                            isSel
                              ? "border-brand/40 bg-brand/10 text-brand font-semibold"
                              : "border-transparent bg-surface2/60 text-ink hover:bg-surface2"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSel}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() =>
                              setSelectedIds(
                                isSel ? selectedIds.filter((i) => i !== node.id) : [...selectedIds, node.id]
                              )
                            }
                            className="h-3.5 w-3.5 shrink-0 accent-[#FF5364] cursor-pointer"
                            aria-label={`Pilih ${node.name}`}
                          />
                          <TypeIcon size={13} className={`shrink-0 ${isSel ? "text-brand" : "text-sub"}`} />
                          <span
                            className={`min-w-0 flex-1 truncate ${node.hidden ? "opacity-40 line-through" : ""} ${
                              node.clippedToId ? "pl-2" : ""
                            }`}
                          >
                            {node.clippedToId ? `↳ ${node.name}` : node.name}
                          </span>
                          {node.isMask && (
                            <span
                              className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-500"
                              title="Shape Mask"
                            >
                              MASK
                            </span>
                          )}
                          {node.clippedToId && (
                            <span
                              className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold text-sky-500"
                              title="Layer di dalam Clipping Mask"
                            >
                              CLIP
                            </span>
                          )}
                          {node.groupId && (
                            <span
                              className="shrink-0 rounded bg-brand/12 px-1.5 py-0.5 text-[9px] font-bold text-brand"
                              title="Tergabung dalam Group"
                            >
                              GRP
                            </span>
                          )}
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleHideNode(node.id);
                              }}
                              className={`flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface hover:text-ink cursor-pointer ${
                                node.hidden ? "opacity-100 text-brand" : "opacity-60 group-hover:opacity-100"
                              }`}
                              title={node.hidden ? "Tampilkan" : "Sembunyikan"}
                            >
                              {node.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleLockNode(node.id);
                              }}
                              className={`flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface hover:text-ink cursor-pointer ${
                                node.locked ? "opacity-100 text-ink" : "opacity-60 group-hover:opacity-100"
                              }`}
                              title={node.locked ? "Buka Kunci" : "Kunci Layer"}
                            >
                              {node.locked ? <Lock size={12} /> : <Unlock size={12} />}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Social Margins Toggle neatly anchored inside Layers tab */}
                <div className="flex items-center justify-between rounded-xl border border-border bg-surface2 px-3 py-2.5">
                  <div>
                    <div className="text-xs font-semibold text-ink">Social Margins</div>
                    <div className="text-[10px] text-sub">Area aman teks IG &amp; TikTok</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSocialMargins((v) => !v)}
                    className={`relative h-5 w-9 rounded-full transition-colors cursor-pointer ${
                      showSocialMargins ? "bg-brand" : "bg-border"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                        showSocialMargins ? "left-[18px]" : "left-0.5"
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* =================================================================== */}
        {/* RIGHT-CLICK FLOATING CONTEXT MENU (100% Solid — NO Glass Styling)   */}
        {/* =================================================================== */}
        {contextMenu && contextNode && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: Math.min(window.innerWidth - 230, contextMenu.x),
              top: Math.min(window.innerHeight - 380, contextMenu.y),
            }}
            className="fixed z-50 w-52 rounded-2xl border border-border bg-surface p-1.5 shadow-xl"
          >
            {[
              { label: "Bring forward", icon: ArrowUp, fn: () => reorderNode(contextNode.id, "forward") },
              { label: "Bring to front", icon: ArrowUpToLine, fn: () => reorderNode(contextNode.id, "front") },
              { label: "Send backward", icon: ArrowDown, fn: () => reorderNode(contextNode.id, "backward") },
              { label: "Send to back", icon: ArrowDownToLine, fn: () => reorderNode(contextNode.id, "back") },
            ].map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.label}
                  type="button"
                  onClick={() => {
                    act.fn();
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 hover:text-ink cursor-pointer"
                >
                  <Icon size={13} className="text-sub" />
                  <span>{act.label}</span>
                </button>
              );
            })}

            <div className="my-1 h-px bg-border" />

            <button
              type="button"
              onClick={() => {
                deleteSelectedNodes();
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 hover:text-rose-400 cursor-pointer"
            >
              <Trash2 size={13} className="text-sub" />
              <span>Delete</span>
            </button>
            <button
              type="button"
              onClick={() => {
                duplicateSelectedNodes();
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <Copy size={13} className="text-sub" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => {
                toggleLockNode(contextNode.id);
                setContextMenu(null);
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                contextNode.locked
                  ? "bg-brand text-white"
                  : "text-ink hover:bg-brand hover:text-white"
              }`}
            >
              {contextNode.locked ? <Unlock size={13} /> : <Lock size={13} />}
              <span>{contextNode.locked ? "Unlock" : "Lock"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                copySelectedNodes();
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <Copy size={13} className="text-sub" />
              <span>Copy</span>
            </button>
            <button
              type="button"
              disabled={clipboard.length === 0}
              onClick={() => {
                pasteClipboardNodes();
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 hover:text-ink disabled:opacity-35 cursor-pointer"
            >
              <Layers size={13} className="text-sub" />
              <span>Paste</span>
            </button>

            <div className="my-1 h-px bg-border" />

            <button
              type="button"
              onClick={() => {
                groupSelectedNodes();
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <Group size={13} className="text-sub" />
              <span>Group</span>
            </button>
            <button
              type="button"
              onClick={() => {
                ungroupSelectedNodes();
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <Ungroup size={13} className="text-sub" />
              <span>Ungroup</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (hasClipMaskSelection) releaseClippingMask();
                else applyClippingMask();
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-emerald-500 hover:bg-surface2 cursor-pointer"
            >
              <Layers2 size={13} />
              <span>{hasClipMaskSelection ? "Lepas Clipping Mask" : "Buat Clipping Mask"}</span>
            </button>

            {contextNode.type === "image" && (
              <>
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab("photo");
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-brand hover:bg-surface2 cursor-pointer"
                >
                  <Sliders size={13} />
                  <span>Retouch &amp; Adjust Foto</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    runAiRemoveBg(34);
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 hover:text-ink cursor-pointer"
                >
                  <Scissors size={13} className="text-[#FF5364]" />
                  <span>Hapus Background</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* EXPORT MODAL (Triggered by Top-Right Ekspor Button)                 */}
      {/* =================================================================== */}
      <AnimatePresence>
        {exportModalOpen && (
          <motion.div
            key="studio-export-backdrop"
            role="dialog"
            aria-modal="true"
            data-motion-dialog="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/48 p-4 backdrop-blur-[2px]"
            onClick={onCloseExportModal}
          >
            <motion.div
              key="studio-export-card"
              initial={{ opacity: 0, y: 8, scale: 0.972 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.21, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: 4, scale: 0.976, transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
              className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 text-ink shadow-2xl will-change-transform"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-ink">Ekspor Desain</h3>
                <p className="text-xs text-sub">
                  {projectName} · {activeArtboard.width}×{activeArtboard.height}px
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseExportModal}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-4 gap-2">
                {(["png", "jpg", "svg", "pdf"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportFormat(fmt)}
                    className={`h-9 rounded-xl border font-semibold uppercase cursor-pointer ${
                      exportFormat === fmt
                        ? "border-brand bg-brand text-white"
                        : "border-border bg-surface2 text-ink/80 hover:text-ink"
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="mb-1.5 block text-[11px] text-sub">Skala Resolusi</span>
                  <AppSelect
                    value={String(exportScale)}
                    onValueChange={(v) => setExportScale(Number(v))}
                    options={[
                      { value: "1", label: "1x (Standar)" },
                      { value: "2", label: "2x (Retina HD)" },
                      { value: "3", label: "3x (Cetak Ultra)" },
                    ]}
                    className="h-9 w-full text-xs"
                    aria-label="Skala Resolusi"
                  />
                </div>
                <div>
                  <span className="mb-1.5 block text-[11px] text-sub">Cakupan Frame</span>
                  <AppSelect
                    value={exportScope}
                    onValueChange={(v) => setExportScope(v as any)}
                    options={[
                      { value: "active", label: `Frame Aktif (${activeArtboard.name})` },
                      { value: "all", label: `Semua Frame (${safeData.artboards.length})` },
                    ]}
                    className="h-9 w-full text-xs"
                    aria-label="Cakupan Frame"
                  />
                </div>
              </div>

              {exportFormat === "jpg" && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-sub">
                    <span>Kualitas JPG</span>
                    <span className="font-mono font-semibold text-ink">{Math.round(exportQuality * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={100}
                    value={Math.round(exportQuality * 100)}
                    onChange={(e) => setExportQuality(Number(e.target.value) / 100)}
                    className="h-1.5 w-full accent-[#FF5364]"
                  />
                </div>
              )}

              {exportFormat === "png" && (
                <label className="flex items-center justify-between rounded-xl border border-border bg-surface2/60 px-3 py-2.5 cursor-pointer">
                  <span className="text-ink">Background Transparan</span>
                  <input
                    type="checkbox"
                    checked={exportTransparent}
                    onChange={(e) => setExportTransparent(e.target.checked)}
                    className="accent-[#FF5364]"
                  />
                </label>
              )}

              <label className="flex items-center justify-between rounded-xl border border-border bg-surface2/60 px-3 py-2.5 cursor-pointer">
                <span className="flex items-center gap-2 text-ink">
                  <ShieldCheck size={14} className="text-emerald-400" />
                  Hapus Metadata EXIF/GPS Otomatis
                </span>
                <input
                  type="checkbox"
                  checked={exportStripExif}
                  onChange={(e) => setExportStripExif(e.target.checked)}
                  className="accent-[#FF5364]"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onCloseExportModal}
                  className="h-9 rounded-xl border border-border bg-surface2 px-4 text-xs font-medium text-ink/90 hover:text-ink cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={runExport}
                  className="flex h-9 items-center gap-2 rounded-xl bg-brand px-5 text-xs font-semibold text-white hover:bg-[#F14254] disabled:opacity-50 cursor-pointer"
                >
                  {exportBusy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                  Unduh {exportFormat.toUpperCase()}
                </button>
              </div>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =================================================================== */}
      {/* FULLSCREEN PREVIEW MODAL (▶)                                        */}
      {/* =================================================================== */}
      <AnimatePresence>
        {previewOpen && (
          <motion.div
            key="studio-preview-backdrop"
            role="dialog"
            aria-modal="true"
            data-motion-dialog="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0D0E12] p-6"
            onClick={() => setPreviewOpen(false)}
          >
          <div className="mb-4 flex w-full max-w-4xl items-center justify-between" onClick={(e) => e.stopPropagation()}>
            <span className="text-sm font-semibold text-white">
              Preview — {activeArtboard.name} ({activeArtboard.width}×{activeArtboard.height})
            </span>
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface2 text-ink hover:bg-surface2 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex items-center justify-center overflow-hidden rounded-xl border border-white/10 shadow-2xl"
            style={{
              width: Math.min(720, (activeArtboard.width / activeArtboard.height) * 560),
              height: Math.min(560, (activeArtboard.height / activeArtboard.width) * 720),
              background: cssFill(activeArtboard.background),
            }}
          >
            <div
              className="relative origin-top-left"
              style={{
                width: activeArtboard.width,
                height: activeArtboard.height,
                transform: `scale(${Math.min(
                  Math.min(720, (activeArtboard.width / activeArtboard.height) * 560) / activeArtboard.width,
                  Math.min(560, (activeArtboard.height / activeArtboard.width) * 720) / activeArtboard.height
                )})`,
              }}
            >
              {(() => {
                const vis = activeArtboardNodes.filter((n) => !n.hidden);
                const maskIds = new Set(vis.map((n) => n.clippedToId).filter(Boolean) as string[]);
                const masks = activeArtboardNodes.filter((n) => maskIds.has(n.id));
                const maskMap = new Map(masks.map((m) => [m.id, m]));
                const svgMasks = masks.filter((m) => m.type !== "icon");
                return (
                  <>
                    {svgMasks.length > 0 && (
                      <svg width={0} height={0} className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
                        <defs>{svgMasks.map((m) => renderSvgMaskClipPath(m, `prev_clip_${m.id}`))}</defs>
                      </svg>
                    )}
                    {vis.map((node) => {
                      if (node.isMask && maskIds.has(node.id)) return null;
                      const activeMaskNode = node.clippedToId ? maskMap.get(node.clippedToId) : undefined;
                      const inner = (
                        <div
                          key={activeMaskNode ? undefined : node.id}
                          style={{
                            position: "absolute",
                            left: node.x,
                            top: node.y,
                            width: node.width,
                            height: node.height,
                            opacity: node.opacity ?? 1,
                            transform: `rotate(${node.rotation || 0}deg) scaleX(${node.flipX ? -1 : 1}) scaleY(${node.flipY ? -1 : 1})`,
                          }}
                        >
                          {renderNodeInner(node, false)}
                        </div>
                      );
                      if (activeMaskNode) {
                        return (
                          <div
                            key={node.id}
                            className="pointer-events-none absolute inset-0"
                            style={buildClipWrapperStyle(
                              activeMaskNode,
                              `prev_clip_${activeMaskNode.id}`,
                              activeArtboard.width,
                              activeArtboard.height,
                              1
                            )}
                          >
                            {inner}
                          </div>
                        );
                      }
                      return inner;
                    })}
                  </>
                );
              })()}
            </div>
          </div>
          {safeData.artboards.length > 1 && (
            <div className="mt-4 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              {safeData.artboards.map((ab, idx) => (
                <button
                  key={ab.id}
                  type="button"
                  onClick={() => setActiveArtboardId(ab.id)}
                  className={`h-8 rounded-lg px-3 text-xs font-medium cursor-pointer ${
                    ab.id === activeArtboard.id ? "bg-brand text-white" : "bg-surface2 text-sub"
                  }`}
                >
                  Slide {idx + 1}
                </button>
              ))}
            </div>
          )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* =================================================================== */}
      {/* KEYBOARD SHORTCUTS MODAL                                            */}
      {/* =================================================================== */}
      <AnimatePresence>
        {shortcutsModalOpen && (
          <motion.div
            key="studio-shortcuts-backdrop"
            role="dialog"
            aria-modal="true"
            data-motion-dialog="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/48 p-4 backdrop-blur-[2px]"
            onClick={() => setShortcutsModalOpen(false)}
          >
            <motion.div
              key="studio-shortcuts-card"
              initial={{ opacity: 0, y: 8, scale: 0.972 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.21, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: 4, scale: 0.976, transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
              className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl will-change-transform"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Pintasan Keyboard aslistudio</span>
              <button
                type="button"
                onClick={() => setShortcutsModalOpen(false)}
                className="text-sub hover:text-ink cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                ["Move / Select", "V"],
                ["Hand Pan Kanvas", "H / Space+Drag"],
                ["Tambah Frame", "F"],
                ["Tambah Section", "⇧S"],
                ["Rectangle / Ellipse", "R / O"],
                ["Line / Arrow", "L / ⇧L"],
                ["Pen Crop / Vektor", "P / ⇧P"],
                ["Tambah Teks", "T"],
                ["Clipping Mask", "Ctrl+Alt+M"],
                ["Paskan ke Layar", "0"],
                ["Zoom In / Out", "Scroll / + -"],
                ["Undo / Redo", "Ctrl+Z / Ctrl+Y"],
                ["Duplikasi / Group", "Ctrl+D / Ctrl+G"],
              ].map(([lbl, k]) => (
                <div
                  key={lbl}
                  className="flex items-center justify-between rounded-lg border border-border bg-surface2/60 px-2.5 py-2"
                >
                  <span className="text-ink/90">{lbl}</span>
                  <span className="font-mono text-[11px] font-semibold text-brand">{k}</span>
                </div>
              ))}
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
