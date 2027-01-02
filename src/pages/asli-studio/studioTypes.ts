import { STUDIO_FONT_FAMILY_NAMES } from "./fontLibrary";

export type StudioModuleId = "graphic" | "photo" | "video" | "presentation" | "document" | "email";

export interface BrandColor {
  id: string;
  name: string;
  hex: string;
}

export interface BrandFont {
  id: string;
  role: string;
  family: string;
  weight: number;
}

export interface BrandLogo {
  id: string;
  name: string;
  url: string;
  variant: string;
}

export interface BrandKit {
  brand_name: string;
  tagline?: string;
  colors: BrandColor[];
  fonts: BrandFont[];
  logos: BrandLogo[];
  custom_fonts?: Array<{ id: string; name: string; url: string }>;
  updated_at?: string;
}

export interface StudioAsset {
  id: string;
  name: string;
  type: "image" | "video" | "audio" | "vector" | "font" | "document";
  category: string;
  folder_id?: string | null;
  url: string;
  mime_type?: string;
  size?: number;
  starred?: boolean;
  created_at?: string;
}

export interface StudioFolder {
  id: string;
  name: string;
  scope: "projects" | "assets";
  created_at?: string;
}

export type StudioRole = "owner" | "editor" | "commenter" | "viewer";
export type StudioCollaboratorRole = "editor" | "commenter" | "viewer";

export interface StudioCollaborator {
  user_id: string;
  role: StudioCollaboratorRole;
  name?: string;
  email?: string;
  avatar_url?: string | null;
  title?: string;
  added_by?: string;
  added_at?: string;
}

export interface StudioShareSettings {
  visibility: "private" | "workspace" | "link";
  allow_comments: boolean;
  share_token?: string;
  link_enabled?: boolean;
  link_role?: StudioCollaboratorRole;
}

export interface StudioMemberOption {
  user_id: string;
  name: string;
  email: string;
  avatar_url?: string | null;
  role?: string;
  department?: string;
}

export interface StudioPresenceUser {
  client_id: string;
  user_id: string;
  name: string;
  avatar_url?: string | null;
  role: StudioRole;
  color: string;
  x?: number | null;
  y?: number | null;
  artboardId?: string | null;
  selectedIds?: string[];
  editingNodeId?: string | null;
  lastActive?: number;
}

export interface StudioComment {
  id: string;
  text: string;
  author_id: string;
  author_name: string;
  author_avatar?: string | null;
  resolved?: boolean;
  created_at: string;
  artboard_id?: string | null;
}

export interface StudioProjectSummary {
  id: string;
  name: string;
  module: StudioModuleId;
  folder_id?: string | null;
  starred?: boolean;
  trashed?: boolean;
  trashed_at?: string | null;
  thumbnail_meta?: { accent?: string; label?: string; dims?: string; preview_url?: string | null } | null;
  mini_preview?: {
    artboard: { width: number; height: number; background?: any };
    nodes: any[];
  } | null;
  share_settings?: StudioShareSettings;
  collaborators?: StudioCollaborator[];
  my_role?: StudioRole;
  is_owner?: boolean;
  revision?: number;
  versions_count?: number;
  comments_count?: number;
  created_by?: string;
  created_by_name?: string;
  owner_name?: string;
  owner_avatar?: string | null;
  updated_at?: string;
  created_at?: string;
}

export interface StudioProject extends StudioProjectSummary {
  data: any;
  versions?: Array<{ id: string; label: string; saved_by: string; saved_at: string; data: any }>;
  comments?: StudioComment[];
}

export interface StudioTemplate {
  id: string;
  name: string;
  module: StudioModuleId;
  category: string;
  description: string;
  accent: string;
  dimensionsLabel?: string;
  is_custom?: boolean;
  data: any;
}

export interface AiStatusInfo {
  configured: boolean;
  provider: string | null;
  message: string;
}

export interface StudioConsoleConfig {
  hero_eyebrow: string;
  hero_title: string;
  hero_subtitle: string;
  hero_banner_url: string;
  studio_logo_url: string;
  updated_at?: string;
}

// ==========================================
// 1. GRAPHIC DESIGN EDITOR TYPES
// ==========================================
export interface ArtboardPreset {
  id: string;
  name: string;
  category: string;
  width: number;
  height: number;
}

export const ARTBOARD_PRESETS: ArtboardPreset[] = [
  { id: "ig_post", name: "Instagram Post", category: "Social", width: 1080, height: 1350 },
  { id: "ig_square", name: "Instagram Square (1:1)", category: "Social", width: 1080, height: 1080 },
  { id: "ig_story", name: "Instagram Story", category: "Social", width: 1080, height: 1920 },
  { id: "fb_post", name: "Facebook Post", category: "Social", width: 1200, height: 630 },
  { id: "fb_cover", name: "Facebook Cover", category: "Social", width: 1640, height: 624 },
  { id: "linkedin_post", name: "LinkedIn Post", category: "Social", width: 1200, height: 1200 },
  { id: "yt_thumb", name: "YouTube Thumbnail", category: "Video", width: 1280, height: 720 },
  { id: "yt_cover", name: "YouTube Cover", category: "Video", width: 2560, height: 1440 },
  { id: "tiktok", name: "TikTok Vertical", category: "Video", width: 1080, height: 1920 },
  { id: "presentation", name: "Presentation 16:9", category: "Deck", width: 1920, height: 1080 },
  { id: "a4", name: "A4 Print", category: "Print", width: 1240, height: 1754 },
  { id: "a3", name: "A3 Poster", category: "Print", width: 1754, height: 2480 },
  { id: "custom", name: "Custom Dimensions", category: "Custom", width: 1200, height: 900 },
];

export interface FillStyle {
  type: "solid" | "linear" | "radial";
  color: string;
  gradientFrom?: string;
  gradientTo?: string;
  gradientAngle?: number;
}

export type GraphicNodeType =
  | "text"
  | "rect"
  | "circle"
  | "polygon"
  | "star"
  | "line"
  | "arrow"
  | "path"
  | "icon"
  | "image";

export interface PathPoint {
  x: number; // normalized 0..1 inside bounding box
  y: number;
  cx?: number; // optional quadratic control point
  cy?: number;
}

export interface GraphicNode {
  id: string;
  artboardId: string;
  groupId?: string | null;
  clippedToId?: string | null;
  isMask?: boolean;
  type: GraphicNodeType;
  name: string;
  x: number; // relative to artboard top-left
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  flipX?: boolean;
  flipY?: boolean;
  locked?: boolean;
  hidden?: boolean;
  // Fill & Stroke
  fill: FillStyle;
  strokeColor?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed" | "dotted";
  strokePosition?: "inside" | "outside";
  cornerRadius?: number;
  lockRadius?: boolean;
  polygonSides?: number;
  // Shadow
  shadowEnabled?: boolean;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  // Text specific
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  fontStyle?: "normal" | "italic";
  textAlign?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: number;
  paragraphSpacing?: number;
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
  textBgColor?: string;
  textOutlineColor?: string;
  textOutlineWidth?: number;
  textOutlinePosition?: "outside" | "inside";
  textCurve?: number; // -100..100 arc curve
  // Path specific
  points?: PathPoint[];
  closedPath?: boolean;
  // Vector Icon specific (inline scalable SVG colored by node.fill)
  svgBody?: string;
  svgViewBox?: string;
  // Polygon clip / mask for images (normalized 0..1 inside node box)
  clipPoints?: PathPoint[];
  // Image & Unified Photo Studio specific
  src?: string;
  originalSrc?: string;
  retouchedSrc?: string;
  imageFit?: "cover" | "contain";
  cropX?: number;
  cropY?: number;
  cropZoom?: number;
  blendMode?: BlendModeId;
  straighten?: number;
  basicEnabled?: boolean;
  basic?: PhotoBasicAdjustments;
  color?: PhotoColorCorrection;
  filters?: PhotoFilterSettings;
  harmonize?: PhotoHarmonizeSettings;
  relight?: PhotoRelightSettings;
}

export interface Artboard {
  id: string;
  name: string;
  x: number; // position in infinite workspace
  y: number;
  width: number;
  height: number;
  background: FillStyle;
}

export interface GraphicProjectData {
  artboards: Artboard[];
  nodes: GraphicNode[];
  guides: Array<{ id: string; axis: "x" | "y"; position: number }>;
  recentColors: string[];
}

// ==========================================
// 2. PHOTO EDITOR TYPES
// ==========================================
export interface PhotoBasicAdjustments {
  brightness: number; // -100..100
  contrast: number; // -100..100
  exposure: number; // -100..100
  saturation: number; // -100..100
  vibrance: number; // -100..100
  temperature: number; // -100..100
  tint: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  whites: number; // -100..100
  blacks: number; // -100..100
  gamma: number; // 0.2..3.0 (default 1)
  clarity: number; // -100..100
  texture: number; // -100..100
  sharpness: number; // 0..100
  dehaze: number; // -100..100
  vignette: number; // -100..100
  grain: number; // 0..100
  blur: number; // 0..25
}

export interface PhotoLevelsChannel {
  inBlack: number; // 0..250
  inMid: number; // 0.1..5.0 (default 1.0)
  inWhite: number; // 5..255
  outBlack: number; // 0..255
  outWhite: number; // 0..255
}

export interface CurvePoint {
  x: number; // 0..255
  y: number; // 0..255
}

export interface HslBand {
  h: number; // -180..180
  s: number; // -100..100
  l: number; // -100..100
}

export type HslBandKey =
  | "master"
  | "reds"
  | "oranges"
  | "yellows"
  | "greens"
  | "cyans"
  | "blues"
  | "purples"
  | "magentas";

export interface PhotoColorCorrection {
  enabled: boolean;
  levels: {
    rgb: PhotoLevelsChannel;
    r: PhotoLevelsChannel;
    g: PhotoLevelsChannel;
    b: PhotoLevelsChannel;
  };
  curves: {
    rgb: CurvePoint[];
    r: CurvePoint[];
    g: CurvePoint[];
    b: CurvePoint[];
  };
  colorBalance: {
    shadows: [number, number, number]; // CR, MG, YB (-100..100)
    midtones: [number, number, number];
    highlights: [number, number, number];
  };
  hsl: Record<HslBandKey, HslBand>;
  bwEnabled: boolean;
  bwMix: [number, number, number]; // R, G, B weights
  photoFilterColor: string;
  photoFilterDensity: number; // 0..100
  gradientMapEnabled: boolean;
  gradientMapLow: string;
  gradientMapHigh: string;
  invert: boolean;
  posterize: number; // 0 (off) or 2..24
  threshold: number; // 0 (off) or 1..254
  channelMixer: [number, number, number]; // R, G, B gain % (0..200)
}

export interface PhotoFilterSettings {
  activeCategory: "blur" | "sharpen" | "noise" | "distort" | "stylize";
  gaussianBlur: number;
  motionBlur: number;
  radialBlur: number;
  tiltShift: number;
  unsharpAmount: number;
  highPass: number;
  addNoise: number;
  reduceNoise: number;
  twirl: number; // -100..100
  ripple: number; // 0..100
  pinch: number; // -100..100
  emboss: number; // 0..100
  findEdges: number; // 0..100
  glowingEdges: number; // 0..100
}

export type BlendModeId =
  | "source-over"
  | "multiply"
  | "screen"
  | "overlay"
  | "soft-light"
  | "hard-light"
  | "darken"
  | "lighten"
  | "color-dodge"
  | "color-burn"
  | "difference"
  | "exclusion"
  | "hue"
  | "saturation"
  | "color"
  | "luminosity";

export interface PhotoLayer {
  id: string;
  name: string;
  type: "base" | "image" | "paint" | "text" | "shape" | "gradient";
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: BlendModeId;
  // Optional overlay properties
  src?: string;
  dataUrl?: string; // persisted paint/mask bitmap
  maskDataUrl?: string;
  maskInverted?: boolean;
  text?: string;
  fontSize?: number;
  color?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  gradientFrom?: string;
  gradientTo?: string;
}

export interface BackdropColorProfile {
  meanRgb: [number, number, number];
  topRgb: [number, number, number];
  bottomRgb: [number, number, number];
  shadowRgb: [number, number, number];
  highlightRgb: [number, number, number];
  meanLab: [number, number, number]; // [L (0..100), a, b]
  stdLab: [number, number, number];
  p05L: number;
  p95L: number;
  lightDirX: number; // -1..1 detected dominant light direction
  lightDirY: number; // -1..1
  label?: string;
}

export interface PhotoHarmonizeSettings {
  enabled: boolean;
  strength: number; // 0..100 overall mix
  colorMatch: number; // 0..100 Lab color cast & temp transfer
  toneMatch: number; // 0..100 luminance, shadow floor & contrast match
  lightWrap: number; // 0..100 edge backdrop light wrap
  autoDirectionLight: boolean;
  customTint?: string; // optional manual tint override
  backdropProfile?: BackdropColorProfile | null;
}

export type RelightPresetId =
  | "custom"
  | "studio_beauty"
  | "golden_hour"
  | "neon_dual"
  | "dramatic_noir"
  | "cool_moonlight";

export interface PhotoRelightSettings {
  enabled: boolean;
  preset: RelightPresetId;
  lightX: number; // -1..1
  lightY: number; // -1..1
  lightZ: number; // 0.2..1.5
  keyIntensity: number; // 0..150
  keyColor: string;
  softness: number; // 10..100
  ambient: number; // -80..80
  relief: number; // 0..100
  rimEnabled: boolean;
  rimAngle: number; // 0..360 deg
  rimIntensity: number; // 0..120
  rimColor: string;
}

export interface PhotoProjectData {
  imageSrc: string;
  imageWidth: number;
  imageHeight: number;
  rotation: number; // degrees
  flipH: boolean;
  flipV: boolean;
  straighten: number; // -45..45
  crop: { x: number; y: number; w: number; h: number } | null; // normalized 0..1
  basicEnabled: boolean;
  basic: PhotoBasicAdjustments;
  color: PhotoColorCorrection;
  filters: PhotoFilterSettings;
  harmonize?: PhotoHarmonizeSettings;
  relight?: PhotoRelightSettings;
  layers: PhotoLayer[];
}

// ==========================================
// 3. VIDEO EDITOR TYPES
// ==========================================
export type VideoTrackType = "video" | "overlay" | "text" | "audio";

export type VideoTransitionType =
  | "none"
  | "fade"
  | "slide-left"
  | "slide-right"
  | "slide-up"
  | "slide-down"
  | "zoom"
  | "zoom-out"
  | "wipe-right"
  | "wipe-up"
  | "blur-dissolve"
  | "pop";

export interface VideoClip {
  id: string;
  trackId: string;
  type: "video" | "image" | "text" | "color" | "audio";
  name: string;
  start: number; // seconds
  duration: number; // seconds
  trimStart: number; // source offset
  src?: string;
  color?: string;
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  textColor?: string;
  textBg?: string;
  // Transform & Keyframes
  x: number; // % 0..100
  y: number; // % 0..100
  scale: number; // 0.1..3
  rotation: number;
  opacity: number;
  easyEase?: boolean;
  keyframeEnd?: { enabled: boolean; x: number; y: number; scale: number; rotation: number; opacity: number };
  // Effects & Custom Transitions
  speed: number;
  transitionIn: VideoTransitionType;
  transitionDuration: number;
  transitionOut?: VideoTransitionType;
  transitionOutDuration?: number;
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  // Audio
  volume: number; // 0..2
  fadeIn: number;
  fadeOut: number;
  muted?: boolean;
}

export interface VideoTrack {
  id: string;
  name: string;
  type: VideoTrackType;
  muted?: boolean;
  locked?: boolean;
  hidden?: boolean;
}

export interface VideoProjectData {
  width: number;
  height: number;
  fps: number;
  duration: number;
  background: string;
  tracks: VideoTrack[];
  clips: VideoClip[];
}

// ==========================================
// 4. PRESENTATION BUILDER TYPES
// ==========================================
export type SlideElementType = "text" | "shape" | "image" | "table" | "chart" | "icon";

export interface SlideElement {
  id: string;
  type: SlideElementType;
  x: number; // 0..1280
  y: number; // 0..720
  width: number;
  height: number;
  rotation?: number;
  opacity?: number;
  animation?: "none" | "fade" | "slide-up" | "zoom";
  // Text
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  align?: "left" | "center" | "right";
  // Shape
  shapeKind?: "rect" | "rounded" | "circle" | "line";
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  // Image
  src?: string;
  // Table
  tableRows?: string[][];
  // Chart
  chartType?: "bar" | "line" | "pie";
  chartData?: Array<{ label: string; value: number; color?: string }>;
  // Icon
  iconName?: string;
}

export interface PresentationSlide {
  id: string;
  title: string;
  layout: "title" | "content" | "two-col" | "kpi" | "image" | "quote" | "blank";
  background: string;
  transition: "none" | "fade" | "slide" | "zoom";
  notes: string;
  elements: SlideElement[];
}

export interface PresentationTheme {
  id: string;
  name: string;
  bg: string;
  surface: string;
  primary: string;
  accent: string;
  text: string;
  muted: string;
  font: string;
}

export interface PresentationProjectData {
  themeId: string;
  slides: PresentationSlide[];
}

// ==========================================
// 5. DOCUMENT EDITOR TYPES
// ==========================================
export interface DocumentPage {
  id: string;
  html: string;
}

export interface DocumentProjectData {
  pageSize: "A4" | "Letter" | "A3";
  orientation: "portrait" | "landscape";
  margins: { top: number; right: number; bottom: number; left: number }; // px
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  defaultFont: string;
  defaultFontSize: number;
  pages: DocumentPage[];
}

// ==========================================
// SHARED CONSTANTS & UTILITIES
// ==========================================
export const STUDIO_FONTS: string[] = STUDIO_FONT_FAMILY_NAMES;

export const PRESENTATION_THEMES: PresentationTheme[] = [
  {
    id: "asli_navy",
    name: "ASLISPACE Executive",
    bg: "#FFFFFF",
    surface: "#F5F7FB",
    primary: "#0F172A",
    accent: "#FF5364",
    text: "#0F172A",
    muted: "#64748B",
    font: "DM Sans",
  },
  {
    id: "midnight_studio",
    name: "Midnight Dark",
    bg: "#0F172A",
    surface: "#1E293B",
    primary: "#F8FAFC",
    accent: "#FF5364",
    text: "#F8FAFC",
    muted: "#94A3B8",
    font: "DM Sans",
  },
  {
    id: "editorial_warm",
    name: "Editorial Warm",
    bg: "#FAF8F5",
    surface: "#F1ECE4",
    primary: "#1C1917",
    accent: "#D9463E",
    text: "#1C1917",
    muted: "#78716C",
    font: "Playfair Display",
  },
  {
    id: "precision_slate",
    name: "Precision Slate",
    bg: "#F8FAFC",
    surface: "#E2E8F0",
    primary: "#0F172A",
    accent: "#2563EB",
    text: "#0F172A",
    muted: "#475569",
    font: "Plus Jakarta Sans",
  },
];

export const DEFAULT_PHOTO_BASIC: PhotoBasicAdjustments = {
  brightness: 0,
  contrast: 0,
  exposure: 0,
  saturation: 0,
  vibrance: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  gamma: 1,
  clarity: 0,
  texture: 0,
  sharpness: 0,
  dehaze: 0,
  vignette: 0,
  grain: 0,
  blur: 0,
};

export const DEFAULT_LEVELS_CHANNEL: PhotoLevelsChannel = {
  inBlack: 0,
  inMid: 1,
  inWhite: 255,
  outBlack: 0,
  outWhite: 255,
};

export const DEFAULT_PHOTO_COLOR: PhotoColorCorrection = {
  enabled: true,
  levels: {
    rgb: { ...DEFAULT_LEVELS_CHANNEL },
    r: { ...DEFAULT_LEVELS_CHANNEL },
    g: { ...DEFAULT_LEVELS_CHANNEL },
    b: { ...DEFAULT_LEVELS_CHANNEL },
  },
  curves: {
    rgb: [
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ],
    r: [
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ],
    g: [
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ],
    b: [
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ],
  },
  colorBalance: {
    shadows: [0, 0, 0],
    midtones: [0, 0, 0],
    highlights: [0, 0, 0],
  },
  hsl: {
    master: { h: 0, s: 0, l: 0 },
    reds: { h: 0, s: 0, l: 0 },
    oranges: { h: 0, s: 0, l: 0 },
    yellows: { h: 0, s: 0, l: 0 },
    greens: { h: 0, s: 0, l: 0 },
    cyans: { h: 0, s: 0, l: 0 },
    blues: { h: 0, s: 0, l: 0 },
    purples: { h: 0, s: 0, l: 0 },
    magentas: { h: 0, s: 0, l: 0 },
  },
  bwEnabled: false,
  bwMix: [30, 59, 11],
  photoFilterColor: "#F59E0B",
  photoFilterDensity: 0,
  gradientMapEnabled: false,
  gradientMapLow: "#0F172A",
  gradientMapHigh: "#FF5364",
  invert: false,
  posterize: 0,
  threshold: 0,
  channelMixer: [100, 100, 100],
};

export const DEFAULT_PHOTO_FILTERS: PhotoFilterSettings = {
  activeCategory: "blur",
  gaussianBlur: 0,
  motionBlur: 0,
  radialBlur: 0,
  tiltShift: 0,
  unsharpAmount: 0,
  highPass: 0,
  addNoise: 0,
  reduceNoise: 0,
  twirl: 0,
  ripple: 0,
  pinch: 0,
  emboss: 0,
  findEdges: 0,
  glowingEdges: 0,
};

export const DEFAULT_PHOTO_HARMONIZE: PhotoHarmonizeSettings = {
  enabled: false,
  strength: 78,
  colorMatch: 75,
  toneMatch: 62,
  lightWrap: 48,
  autoDirectionLight: true,
  backdropProfile: null,
};

export const DEFAULT_PHOTO_RELIGHT: PhotoRelightSettings = {
  enabled: false,
  preset: "studio_beauty",
  lightX: 0.45,
  lightY: -0.55,
  lightZ: 0.72,
  keyIntensity: 80,
  keyColor: "#FFF2DF",
  softness: 58,
  ambient: -10,
  relief: 55,
  rimEnabled: true,
  rimAngle: 215,
  rimIntensity: 38,
  rimColor: "#7DD3FC",
};

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = (hex || "#000000").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 15, g: 23, b: 42 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToHex(h: number, s: number, l: number): string {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0, g = 0, b = 0;
  const hn = ((h % 360) + 360) % 360;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function isSafeLinkUrl(raw: string): boolean {
  const s = (raw || "").trim();
  return /^(https?:\/\/|mailto:|tel:)/i.test(s);
}

// ==========================================
// 6. EMAIL BUILDER TYPES
// ==========================================
export type EmailBlockType =
  | "header"
  | "hero"
  | "heading"
  | "text"
  | "image"
  | "youtube"
  | "button"
  | "columns"
  | "callout"
  | "divider"
  | "spacer"
  | "social"
  | "footer";

export type EmailFontStack =
  | "jakarta"
  | "roboto"
  | "helvetica"
  | "dm-sans"
  | "inter"
  | "poppins"
  | "montserrat"
  | "open-sans"
  | "lato"
  | "sans"
  | "modern"
  | "serif"
  | "playfair"
  | "mono";
export type EmailAlign = "left" | "center" | "right";
export type EmailButtonRadius = "pill" | "rounded" | "square";
export type EmailYouTubePlayStyle = "youtube-red" | "dark-solid" | "minimal-ring";
export type EmailYouTubeFrame = "clean" | "browser" | "card";

export interface EmailTheme {
  outerBg: string;
  paperBg: string;
  contentWidth: number;
  cardRadius: number;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  fontStack: EmailFontStack;
}

export interface EmailSocialLink {
  id: string;
  label: string;
  url: string;
}

export interface EmailColumnItem {
  id: string;
  imageUrl?: string;
  eyebrow?: string;
  title: string;
  body: string;
  linkLabel?: string;
  linkUrl?: string;
}

export interface EmailBlockBase {
  id: string;
  type: EmailBlockType;
  bgColor?: string;
  paddingTop?: number;
  paddingBottom?: number;
  paddingX?: number;
}

export interface EmailHeaderBlock extends EmailBlockBase {
  type: "header";
  brandName: string;
  tagline?: string;
  logoUrl?: string;
  logoHeight?: number;
  linkUrl?: string;
  align: EmailAlign;
  textColor?: string;
  showBorderBottom?: boolean;
}

export interface EmailHeroBlock extends EmailBlockBase {
  type: "hero";
  imageUrl?: string;
  imageAlt?: string;
  eyebrow?: string;
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaUrl?: string;
  ctaBgColor?: string;
  ctaTextColor?: string;
  align: EmailAlign;
  titleColor?: string;
  subtitleColor?: string;
}

export interface EmailHeadingBlock extends EmailBlockBase {
  type: "heading";
  text: string;
  size: number;
  align: EmailAlign;
  color?: string;
  italic?: boolean;
  fontWeight?: number;
}

export interface EmailTextBlock extends EmailBlockBase {
  type: "text";
  text: string;
  size: number;
  lineHeight: number;
  align: EmailAlign;
  color?: string;
  italic?: boolean;
  fontWeight?: number;
}

export interface EmailImageBlock extends EmailBlockBase {
  type: "image";
  src: string;
  alt: string;
  linkUrl?: string;
  caption?: string;
  radius: number;
  fullWidth: boolean;
  align: EmailAlign;
}

export interface EmailYouTubeBlock extends EmailBlockBase {
  type: "youtube";
  youtubeUrl: string;
  videoId: string;
  customThumbnailUrl?: string;
  title: string;
  duration?: string;
  caption?: string;
  playStyle: EmailYouTubePlayStyle;
  frameStyle: EmailYouTubeFrame;
  showPlayOverlay?: boolean;
  showWatchLink: boolean;
  watchLinkLabel: string;
}

export interface EmailButtonBlock extends EmailBlockBase {
  type: "button";
  label: string;
  url: string;
  buttonColor: string;
  textColor: string;
  radius: EmailButtonRadius;
  align: EmailAlign;
  fullWidth: boolean;
  borderColor?: string;
  openInNewTab: boolean;
}

export interface EmailColumnsBlock extends EmailBlockBase {
  type: "columns";
  items: [EmailColumnItem, EmailColumnItem];
  cardBg?: string;
  borderColor?: string;
}

export interface EmailCalloutBlock extends EmailBlockBase {
  type: "callout";
  eyebrow?: string;
  title: string;
  body: string;
  highlightCode?: string;
  calloutBg: string;
  borderColor: string;
  accentColor: string;
  align: EmailAlign;
}

export interface EmailDividerBlock extends EmailBlockBase {
  type: "divider";
  color: string;
  thickness: number;
  style: "solid" | "dashed";
}

export interface EmailSpacerBlock extends EmailBlockBase {
  type: "spacer";
  height: number;
}

export interface EmailSocialBlock extends EmailBlockBase {
  type: "social";
  heading?: string;
  align: EmailAlign;
  links: EmailSocialLink[];
  linkColor?: string;
}

export interface EmailFooterBlock extends EmailBlockBase {
  type: "footer";
  companyName: string;
  address: string;
  copyright: string;
  note?: string;
  unsubscribeLabel: string;
  unsubscribeUrl: string;
  preferencesLabel?: string;
  preferencesUrl?: string;
  align: EmailAlign;
  textColor?: string;
  showBorderTop?: boolean;
}

export type EmailBlock =
  | EmailHeaderBlock
  | EmailHeroBlock
  | EmailHeadingBlock
  | EmailTextBlock
  | EmailImageBlock
  | EmailYouTubeBlock
  | EmailButtonBlock
  | EmailColumnsBlock
  | EmailCalloutBlock
  | EmailDividerBlock
  | EmailSpacerBlock
  | EmailSocialBlock
  | EmailFooterBlock;

export interface EmailBuilderData {
  subject: string;
  preheader: string;
  theme: EmailTheme;
  blocks: EmailBlock[];
}

