import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignHorizontalSpaceAround,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalSpaceAround,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  Award,
  Bookmark,
  Brush,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Circle,
  Columns2,
  Copy,
  Crop,
  Download,
  Droplet,
  Eraser,
  Expand,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Frame,
  Grid,
  Group,
  Hand,
  Heart,
  HelpCircle,
  Hexagon,
  Image as ImageIcon,
  Keyboard,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Lock,
  Maximize2,
  Minus,
  MousePointer2,
  Move,
  PaintBucket,
  PenTool,
  Pencil,
  Pipette,
  Play,
  Plus,
  RotateCcw,
  Ruler,
  Save,
  Scissors,
  Search,
  Settings,
  Shapes,
  Sliders,
  Sparkles,
  Square,
  Stamp,
  Star,
  ThumbsUp,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Redo2,
  Ungroup,
  Unlock,
  Upload,
  UploadCloud,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../lib/api";
import { AppSelect } from "../../../components/ui/select";
import {
  ARTBOARD_PRESETS,
  DEFAULT_PHOTO_BASIC,
  DEFAULT_PHOTO_COLOR,
  DEFAULT_PHOTO_FILTERS,
  STUDIO_FONTS,
  hexToRgb,
  rgbToHsl,
  uid,
  type AiStatusInfo,
  type Artboard,
  type BrandKit,
  type FillStyle,
  type GraphicNode,
  type GraphicNodeType,
  type GraphicProjectData,
  type PathPoint,
  type StudioAsset,
} from "../studioTypes";
import { exportGraphicArtboards, renderArtboardToCanvas } from "../studioExporters";
import { BUILTIN_STUDIO_TEMPLATES, createSampleStudioPhotoDataUrl } from "../studioTemplatesData";
import {
  TYPOGRAPHY_PAIRINGS,
  TYPOGRAPHY_PAIRING_CATEGORIES,
  buildPairingNodes,
  type TypographyPairingCategory,
  type TypographyPairingTemplate,
} from "../typographyPairings";
import AdjustedImageNodeView from "./AdjustedImageNodeView";
import {
  AdjustTabInspector,
  EffectsTabInspector,
  RetouchTabInspector,
  type RetouchToolId,
} from "./PhotoInspectorPanel";
import { smartExpandImageCanvas, smartRemoveBackgroundCanvas } from "./photoPixelEngine";

export type GraphicTool =
  | "select"
  | "direct"
  | "artboard"
  | "text"
  | "shape"
  | "pen"
  | "draw"
  | "line"
  | "image"
  | "crop"
  | "eyedropper"
  | "gradient"
  | "hand"
  | "zoom";

type LeftRailSection = "design" | "templates" | "assets" | "text" | "brand" | "uploads" | "projects" | "apps";
type RightTab = "properties" | "adjust" | "effects" | "retouch" | "layers";

export interface GraphicDesignEditorProps {
  data: GraphicProjectData;
  onChange: (next: GraphicProjectData) => void;
  brandKit: BrandKit;
  assets: StudioAsset[];
  onUploadAsset: (file: File) => Promise<StudioAsset | null>;
  projectName: string;
  onExportLogged: (format: string, detail: string) => void;
  exportModalOpen: boolean;
  onOpenExportModal?: () => void;
  onCloseExportModal: () => void;
  zoom: number;
  onZoomChange: (z: number) => void;
  aiStatus: AiStatusInfo;
  initialRightTab?: RightTab;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSaveNow?: () => void;
  onBackToConsole?: () => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  drawerOpenExternal?: boolean;
}

function cssFill(fill: FillStyle): string {
  if (!fill) return "#0F172A";
  if (fill.type === "linear") {
    return `linear-gradient(${fill.gradientAngle ?? 135}deg, ${fill.gradientFrom || fill.color || "#0F172A"}, ${
      fill.gradientTo || "#FF5364"
    })`;
  }
  if (fill.type === "radial") {
    return `radial-gradient(circle, ${fill.gradientFrom || fill.color || "#FF5364"}, ${fill.gradientTo || "#0F172A"})`;
  }
  return fill.color || "#0F172A";
}

function applyTextCase(txt: string, mode?: GraphicNode["textTransform"]): string {
  if (mode === "uppercase") return txt.toUpperCase();
  if (mode === "lowercase") return txt.toLowerCase();
  if (mode === "capitalize") return txt.replace(/\b\w/g, (c) => c.toUpperCase());
  return txt;
}

export default function GraphicDesignEditor({
  data,
  onChange,
  brandKit,
  assets,
  onUploadAsset,
  projectName,
  onExportLogged,
  exportModalOpen,
  onOpenExportModal,
  onCloseExportModal,
  zoom,
  onZoomChange,
  aiStatus,
  initialRightTab = "adjust",
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  onSaveNow,
  onBackToConsole,
  darkMode = false,
  onToggleDarkMode,
  drawerOpenExternal,
}: GraphicDesignEditorProps) {
  const [tool, setTool] = useState<GraphicTool>("select");
  const [retouchTool, setRetouchTool] = useState<RetouchToolId | null>(null);
  const [railSection, setRailSection] = useState<LeftRailSection>("design");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerSubTab, setDrawerSubTab] = useState<"elements" | "photo" | "video" | "audio">("elements");
  const [drawerSearch, setDrawerSearch] = useState("");
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [pairingSearch, setPairingSearch] = useState("");
  const [pairingCategory, setPairingCategory] = useState<"Semua" | TypographyPairingCategory>("Semua");
  const [pairingLimit, setPairingLimit] = useState(48);

  const [rightTab, setRightTab] = useState<RightTab>(initialRightTab);
  const [adjustMode, setAdjustMode] = useState<"basic" | "professional" | "retouching">("basic");

  const [activeArtboardId, setActiveArtboardId] = useState<string>(data.artboards[0]?.id || "");
  const [selectedArtboardIds, setSelectedArtboardIds] = useState<string[]>(
    data.artboards[0]?.id ? [data.artboards[0].id] : []
  );
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>(() => {
    const firstImg = data.nodes.find((n) => n.type === "image");
    return initialRightTab === "adjust" && firstImg ? [firstImg.id] : [];
  });
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [layerSearch, setLayerSearch] = useState("");
  const [showRulers, setShowRulers] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [scrollBehavior, setScrollBehavior] = useState<"zoom" | "pan">("zoom");
  const [isSpaceHeld, setIsSpaceHeld] = useState(false);
  const [pan, setPan] = useState({ x: 96, y: 72 });
  const [activeSnapLines, setActiveSnapLines] = useState<{ x?: number; y?: number; artboardId?: string } | null>(null);
  const [clipboardNodes, setClipboardNodes] = useState<GraphicNode[]>([]);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  const [penDraft, setPenDraft] = useState<{ artboardId: string; points: Array<{ x: number; y: number }> } | null>(null);
  const [penMode, setPenMode] = useState<"crop" | "vector">("crop");
  const [drawDraft, setDrawDraft] = useState<{ artboardId: string; points: Array<{ x: number; y: number }> } | null>(null);
  const [colorModel, setColorModel] = useState<"HEX" | "RGB" | "HSL">("HEX");

  // Top menu bar & modals
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Unified Photo / Retouching shared state
  const [histogram, setHistogram] = useState<{ r: number[]; g: number[]; b: number[] }>({
    r: new Array(64).fill(0),
    g: new Array(64).fill(0),
    b: new Array(64).fill(0),
  });
  const [compareSplit, setCompareSplit] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [brushSize, setBrushSize] = useState(32);
  const [brushOpacity, setBrushOpacity] = useState(85);
  const [brushHardness, setBrushHardness] = useState(75);
  const [brushColor, setBrushColor] = useState("#FF5364");
  const [cloneSource, setCloneSource] = useState<{ x: number; y: number } | null>(null);
  const [aiBusy, setAiBusy] = useState<"remove_bg" | "expand" | null>(null);

  // Export modal state
  const [expFormat, setExpFormat] = useState<"png" | "jpg" | "svg" | "pdf">("png");
  const [expScale, setExpScale] = useState<string>("2");
  const [expQuality, setExpQuality] = useState<number>(92);
  const [expTransparent, setExpTransparent] = useState<boolean>(false);
  const [expScope, setExpScope] = useState<"active" | "selected" | "all">("active");
  const [exporting, setExporting] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<any>(null);
  const wheelRafRef = useRef<number>(0);
  const pendingWheelRef = useRef<{ zoomFactor: number; panDx: number; panDy: number; clientX: number; clientY: number } | null>(null);
  const dragMoveRafRef = useRef<number>(0);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  useEffect(() => {
    if (drawerOpenExternal !== undefined) {
      setDrawerOpen(drawerOpenExternal);
    }
  }, [drawerOpenExternal]);

  useEffect(() => {
    if (!data.artboards.some((a) => a.id === activeArtboardId) && data.artboards[0]) {
      setActiveArtboardId(data.artboards[0].id);
      setSelectedArtboardIds([data.artboards[0].id]);
    }
  }, [data.artboards, activeArtboardId]);

  const activeArtboard = useMemo(
    () => data.artboards.find((a) => a.id === activeArtboardId) || data.artboards[0] || null,
    [data.artboards, activeArtboardId]
  );

  const activeArtboardImages = useMemo(
    () => data.nodes.filter((n) => n.artboardId === activeArtboard?.id && n.type === "image" && !n.hidden),
    [data.nodes, activeArtboard?.id]
  );

  const selectedNodes = useMemo(
    () => data.nodes.filter((n) => selectedNodeIds.includes(n.id)),
    [data.nodes, selectedNodeIds]
  );
  const primaryNode = selectedNodes[0] || null;

  // Target image for Adjust / Retouch tabs: selected image OR only image on active artboard
  const targetImageNode = useMemo(() => {
    if (primaryNode?.type === "image") return primaryNode;
    if (activeArtboardImages.length === 1) return activeArtboardImages[0];
    return null;
  }, [primaryNode, activeArtboardImages]);

  const filteredTypographyPairings = useMemo(() => {
    const q = pairingSearch.trim().toLowerCase();
    return TYPOGRAPHY_PAIRINGS.filter((tp) => {
      if (pairingCategory !== "Semua" && tp.category !== pairingCategory) return false;
      if (!q) return true;
      return (
        tp.name.toLowerCase().includes(q) ||
        tp.fontsLabel.toLowerCase().includes(q) ||
        tp.category.toLowerCase().includes(q) ||
        tp.layers.some((l) => (l.text || "").toLowerCase().includes(q))
      );
    });
  }, [pairingSearch, pairingCategory]);

  const updateData = useCallback(
    (updater: (prev: GraphicProjectData) => GraphicProjectData) => {
      onChange(updater(data));
    },
    [data, onChange]
  );

  const updateNodeById = useCallback(
    (nodeId: string, patch: Partial<GraphicNode>) => {
      updateData((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
      }));
    },
    [updateData]
  );

  const updateSelectedNodes = useCallback(
    (patch: Partial<GraphicNode> | ((n: GraphicNode) => Partial<GraphicNode>)) => {
      if (selectedNodeIds.length === 0) return;
      updateData((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (!selectedNodeIds.includes(n.id)) return n;
          const p = typeof patch === "function" ? patch(n) : patch;
          return { ...n, ...p };
        }),
      }));
    },
    [selectedNodeIds, updateData]
  );

  const pushRecentColor = useCallback(
    (hex: string) => {
      if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
      const upper = hex.toUpperCase();
      updateData((prev) => ({
        ...prev,
        recentColors: [upper, ...(prev.recentColors || []).filter((c) => c.toUpperCase() !== upper)].slice(0, 12),
      }));
    },
    [updateData]
  );

  // Add / Duplicate / Delete / Reorder Artboard
  const handleAddArtboard = useCallback(
    (presetId?: string) => {
      const preset = ARTBOARD_PRESETS.find((p) => p.id === (presetId || "ig_post")) || ARTBOARD_PRESETS[0];
      const maxRight = data.artboards.reduce((acc, ab) => Math.max(acc, ab.x + ab.width), 0);
      const ab: Artboard = {
        id: uid("ab"),
        name: `Artboard ${data.artboards.length + 1}`,
        x: data.artboards.length === 0 ? 100 : maxRight + 140,
        y: data.artboards[0]?.y ?? 100,
        width: preset.width,
        height: preset.height,
        background: { type: "solid", color: "#FFFFFF" },
      };
      updateData((prev) => ({ ...prev, artboards: [...prev.artboards, ab] }));
      setActiveArtboardId(ab.id);
      setSelectedArtboardIds([ab.id]);
      setSelectedNodeIds([]);
    },
    [data.artboards, updateData]
  );

  const handleDuplicateArtboard = (abId: string) => {
    const src = data.artboards.find((a) => a.id === abId);
    if (!src) return;
    const newId = uid("ab");
    const copyAb: Artboard = {
      ...JSON.parse(JSON.stringify(src)),
      id: newId,
      name: `${src.name} Copy`,
      x: src.x + src.width + 120,
    };
    const copiedNodes = data.nodes
      .filter((n) => n.artboardId === abId)
      .map((n) => ({ ...JSON.parse(JSON.stringify(n)), id: uid("nd"), artboardId: newId }));
    updateData((prev) => ({
      ...prev,
      artboards: [...prev.artboards, copyAb],
      nodes: [...prev.nodes, ...copiedNodes],
    }));
    setActiveArtboardId(newId);
    setSelectedArtboardIds([newId]);
    setSelectedNodeIds([]);
  };

  const handleDeleteArtboard = (abId: string) => {
    if (data.artboards.length <= 1) return;
    const nextAbs = data.artboards.filter((a) => a.id !== abId);
    updateData((prev) => ({
      ...prev,
      artboards: nextAbs,
      nodes: prev.nodes.filter((n) => n.artboardId !== abId),
    }));
    if (activeArtboardId === abId && nextAbs[0]) {
      setActiveArtboardId(nextAbs[0].id);
      setSelectedArtboardIds([nextAbs[0].id]);
    }
    setSelectedNodeIds([]);
  };

  const handleReorderArtboard = (abId: string, dir: -1 | 1) => {
    const idx = data.artboards.findIndex((a) => a.id === abId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= data.artboards.length) return;
    const next = [...data.artboards];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    updateData((prev) => ({ ...prev, artboards: next }));
  };

  // Add Node helper (generous, readable sizes so objects are never too tiny)
  const addNodeToActiveArtboard = useCallback(
    (type: GraphicNodeType, extra: Partial<GraphicNode> = {}) => {
      const targetAb = activeArtboard || data.artboards[0];
      if (!targetAb) return;
      const w =
        extra.width ??
        (type === "text" ? Math.round(targetAb.width * 0.62) : type === "line" || type === "arrow" ? 420 : type === "image" ? 640 : 340);
      const h =
        extra.height ??
        (type === "text" ? 110 : type === "line" || type === "arrow" ? 36 : type === "image" ? 460 : 340);
      const node: GraphicNode = {
        id: uid("nd"),
        artboardId: targetAb.id,
        type,
        name:
          extra.name ||
          (type === "text"
            ? "Teks Baru"
            : type === "rect"
              ? "Persegi"
              : type === "circle"
                ? "Lingkaran"
                : type === "polygon"
                  ? "Poligon"
                  : type === "star"
                    ? "Bintang"
                    : type === "arrow"
                      ? "Panah"
                      : type === "line"
                        ? "Garis"
                        : type === "image"
                          ? "Foto"
                          : "Vektor"),
        x: Math.round((targetAb.width - w) / 2),
        y: Math.round((targetAb.height - h) / 2),
        width: w,
        height: h,
        rotation: 0,
        opacity: 1,
        fill: { type: "solid", color: type === "text" ? "#0F172A" : "#FF5364" },
        strokeColor: type === "line" || type === "arrow" ? "#0F172A" : undefined,
        strokeWidth: type === "line" || type === "arrow" ? 8 : 0,
        strokeStyle: "solid",
        cornerRadius: type === "rect" ? 20 : 0,
        polygonSides: 6,
        fontFamily: "DM Sans",
        fontSize: 56,
        fontWeight: 700,
        lineHeight: 1.2,
        letterSpacing: 0,
        textAlign: "left",
        text: type === "text" ? "Ketik judul di sini" : undefined,
        ...(type === "image"
          ? {
              basicEnabled: true,
              basic: { ...DEFAULT_PHOTO_BASIC },
              color: JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
              filters: { ...DEFAULT_PHOTO_FILTERS },
              blendMode: "source-over" as const,
            }
          : {}),
        ...extra,
      };
      updateData((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
      setSelectedNodeIds([node.id]);
      setTool("select");
      setRetouchTool(null);
      if (type === "image") setRightTab("adjust");
      else if (rightTab === "adjust") setRightTab("properties");
    },
    [activeArtboard, data.artboards, rightTab, updateData]
  );

  // Z-order, Align, Group, Delete, Duplicate
  const deleteSelectedNodes = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    updateData((prev) => ({ ...prev, nodes: prev.nodes.filter((n) => !selectedNodeIds.includes(n.id)) }));
    setSelectedNodeIds([]);
  }, [selectedNodeIds, updateData]);

  const duplicateSelectedNodes = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    const copies = data.nodes
      .filter((n) => selectedNodeIds.includes(n.id))
      .map((n) => ({
        ...JSON.parse(JSON.stringify(n)),
        id: uid("nd"),
        name: `${n.name} Copy`,
        x: n.x + 32,
        y: n.y + 32,
      }));
    updateData((prev) => ({ ...prev, nodes: [...prev.nodes, ...copies] }));
    setSelectedNodeIds(copies.map((c) => c.id));
  }, [data.nodes, selectedNodeIds, updateData]);

  const moveZOrder = (mode: "front" | "forward" | "backward" | "back") => {
    if (selectedNodeIds.length !== 1) return;
    const id = selectedNodeIds[0];
    const idx = data.nodes.findIndex((n) => n.id === id);
    if (idx < 0) return;
    const next = [...data.nodes];
    const [item] = next.splice(idx, 1);
    if (mode === "front") next.push(item);
    else if (mode === "back") next.unshift(item);
    else if (mode === "forward") next.splice(Math.min(next.length, idx + 1), 0, item);
    else next.splice(Math.max(0, idx - 1), 0, item);
    updateData((prev) => ({ ...prev, nodes: next }));
  };

  const alignSelected = (dir: "left" | "centerH" | "right" | "top" | "centerV" | "bottom") => {
    if (!activeArtboard || selectedNodes.length === 0) return;
    updateSelectedNodes((n) => {
      if (dir === "left") return { x: 0 };
      if (dir === "centerH") return { x: Math.round((activeArtboard.width - n.width) / 2) };
      if (dir === "right") return { x: Math.round(activeArtboard.width - n.width) };
      if (dir === "top") return { y: 0 };
      if (dir === "centerV") return { y: Math.round((activeArtboard.height - n.height) / 2) };
      return { y: Math.round(activeArtboard.height - n.height) };
    });
  };

  const distributeSelected = (axis: "h" | "v") => {
    if (selectedNodes.length < 3) return;
    const sorted = [...selectedNodes].sort((a, b) => (axis === "h" ? a.x - b.x : a.y - b.y));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = axis === "h" ? last.x - first.x : last.y - first.y;
    const step = totalSpan / (sorted.length - 1);
    const posMap = new Map<string, number>();
    sorted.forEach((n, idx) => posMap.set(n.id, Math.round((axis === "h" ? first.x : first.y) + step * idx)));
    updateData((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (posMap.has(n.id) ? { ...n, [axis === "h" ? "x" : "y"]: posMap.get(n.id)! } : n)),
    }));
  };

  const toggleGroupSelected = useCallback(() => {
    if (selectedNodes.length < 2) {
      if (primaryNode?.groupId) {
        const gid = primaryNode.groupId;
        updateData((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.groupId === gid ? { ...n, groupId: null } : n)),
        }));
      }
      return;
    }
    const gid = uid("grp");
    updateSelectedNodes({ groupId: gid });
  }, [primaryNode?.groupId, selectedNodes.length, updateData, updateSelectedNodes]);

  // Fit active artboard to screen
  const fitToScreen = useCallback(
    (targetAbOverride?: Artboard) => {
      const vp = viewportRef.current;
      const ab = targetAbOverride || activeArtboard || data.artboards[0];
      if (!vp || !ab) return;
      const pad = 120;
      const z = Math.min((vp.clientWidth - pad) / ab.width, (vp.clientHeight - pad) / ab.height, 1.15);
      const clampedZ = Math.max(0.15, Number(z.toFixed(2)));
      onZoomChange(clampedZ);
      setPan({
        x: Math.round((vp.clientWidth - ab.width * clampedZ) / 2 - ab.x * clampedZ),
        y: Math.round((vp.clientHeight - ab.height * clampedZ) / 2 - ab.y * clampedZ),
      });
    },
    [activeArtboard, data.artboards, onZoomChange]
  );

  useEffect(() => {
    const t = setTimeout(() => fitToScreen(), 70);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cursor-centered zoom helper
  const zoomAtClientPoint = useCallback(
    (newZoomRaw: number, clientX?: number, clientY?: number) => {
      const vp = viewportRef.current;
      const oldZ = zoomRef.current;
      const nextZ = Math.max(0.15, Math.min(3.5, Number(newZoomRaw.toFixed(3))));
      if (!vp || Math.abs(nextZ - oldZ) < 0.001) return;
      const rect = vp.getBoundingClientRect();
      const mx = clientX !== undefined ? clientX - rect.left : rect.width / 2;
      const my = clientY !== undefined ? clientY - rect.top : rect.height / 2;
      const curPan = panRef.current;
      const nextPanX = mx - (mx - curPan.x) * (nextZ / oldZ);
      const nextPanY = my - (my - curPan.y) * (nextZ / oldZ);
      onZoomChange(Number(nextZ.toFixed(2)));
      setPan({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
    },
    [onZoomChange]
  );

  // Non-passive Wheel listener on viewport: RAF-coalesced Scroll Zoom (cursor-centered) or Pan
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const flushWheel = () => {
      wheelRafRef.current = 0;
      const pw = pendingWheelRef.current;
      pendingWheelRef.current = null;
      if (!pw) return;
      if (pw.zoomFactor !== 1) {
        zoomAtClientPoint(zoomRef.current * pw.zoomFactor, pw.clientX, pw.clientY);
      }
      if (pw.panDx !== 0 || pw.panDy !== 0) {
        setPan((p) => ({ x: Math.round(p.x + pw.panDx), y: Math.round(p.y + pw.panDy) }));
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const shouldZoom = scrollBehavior === "zoom" ? !e.shiftKey && !e.altKey : e.ctrlKey || e.metaKey;
      const cur = pendingWheelRef.current || { zoomFactor: 1, panDx: 0, panDy: 0, clientX: e.clientX, clientY: e.clientY };
      if (shouldZoom) {
        cur.zoomFactor *= e.deltaY > 0 ? 0.91 : 1.09;
        cur.clientX = e.clientX;
        cur.clientY = e.clientY;
      } else if (e.shiftKey) {
        cur.panDx -= e.deltaY || e.deltaX;
      } else {
        cur.panDx -= e.deltaX;
        cur.panDy -= e.deltaY;
      }
      pendingWheelRef.current = cur;
      if (!wheelRafRef.current) {
        wheelRafRef.current = requestAnimationFrame(flushWheel);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (wheelRafRef.current) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = 0;
      }
    };
  }, [scrollBehavior, zoomAtClientPoint]);

  const finalizePathDraft = useCallback(
    (abId: string, pts: Array<{ x: number; y: number }>, closed: boolean, modeOverride?: "crop" | "vector") => {
      if (pts.length < 2) return;
      const effectiveMode = modeOverride ?? penMode;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);

      if (effectiveMode === "crop" && pts.length >= 3) {
        const abImgs = data.nodes.filter((n) => n.artboardId === abId && n.type === "image" && !n.hidden);
        const candidate =
          (targetImageNode && targetImageNode.artboardId === abId ? targetImageNode : null) ||
          abImgs.find((n) => maxX >= n.x && minX <= n.x + n.width && maxY >= n.y && minY <= n.y + n.height) ||
          abImgs[0];

        if (candidate) {
          const clipPoints: PathPoint[] = pts.map((p) => ({
            x: Math.max(0, Math.min(1, Number(((p.x - candidate.x) / Math.max(1, candidate.width)).toFixed(4)))),
            y: Math.max(0, Math.min(1, Number(((p.y - candidate.y) / Math.max(1, candidate.height)).toFixed(4)))),
          }));
          updateNodeById(candidate.id, { clipPoints });
          setSelectedNodeIds([candidate.id]);
          setTool("select");
          toast.success("Crop seleksi Pen diterapkan ke foto");
          return;
        }
      }

      const w = Math.max(24, maxX - minX);
      const h = Math.max(24, maxY - minY);
      const normalized: PathPoint[] = pts.map((p) => ({
        x: (p.x - minX) / w,
        y: (p.y - minY) / h,
      }));
      const newNode: GraphicNode = {
        id: uid("nd"),
        artboardId: abId,
        type: "path",
        name: closed ? "Vektor Tertutup" : "Garis Vektor",
        x: Math.round(minX),
        y: Math.round(minY),
        width: Math.round(w),
        height: Math.round(h),
        rotation: 0,
        opacity: 1,
        fill: { type: "solid", color: "#FF5364" },
        strokeColor: "#0F172A",
        strokeWidth: 4,
        strokeStyle: "solid",
        points: normalized,
        closedPath: closed,
      };
      updateData((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
      setSelectedNodeIds([newNode.id]);
      setTool("select");
    },
    [penMode, data.nodes, targetImageNode, updateNodeById, updateData]
  );

  const loadHtmlImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Gagal memuat gambar"));
      img.src = src;
    });

  const uploadProcessedDataUrl = async (dataUrl: string, filename: string): Promise<string> => {
    try {
      const resp = await fetch(dataUrl);
      const blob = await resp.blob();
      const file = new File([blob], filename, { type: "image/png" });
      const fd = new FormData();
      fd.append("file", file);
      const { data: up } = await api.post("/upload", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      if (up?.file?.url) return up.file.url;
    } catch {
      // fallback to local dataUrl if upload fails
    }
    return dataUrl;
  };

  const handleAiRemoveBg = useCallback(
    async (sensitivity = 34) => {
      if (!targetImageNode || aiBusy) return;
      setAiBusy("remove_bg");
      try {
        const currentUrl = targetImageNode.retouchedSrc || targetImageNode.src;
        if (!currentUrl) return;
        const { data: aiRes } = await api.post("/asli-studio/ai-image", {
          action: "remove_bg",
          image_url: currentUrl,
        });

        let nextUrl = aiRes?.result_url as string | undefined;
        if (!nextUrl) {
          const img = await loadHtmlImage(currentUrl);
          const cutout = smartRemoveBackgroundCanvas(img, sensitivity);
          nextUrl = await uploadProcessedDataUrl(cutout.dataUrl, `cutout-${Date.now()}.png`);
        }

        updateNodeById(targetImageNode.id, {
          retouchedSrc: nextUrl,
          originalSrc: targetImageNode.originalSrc || targetImageNode.src,
        });
        toast.success("Background foto berhasil dihapus.");
      } catch (err: any) {
        toast.error(err?.message || "Gagal menghapus background foto.");
      } finally {
        setAiBusy(null);
      }
    },
    [targetImageNode, aiBusy, updateNodeById]
  );

  const handleAiExpand = useCallback(
    async (aspectRatio = "4:5", prompt = "") => {
      if (!targetImageNode || aiBusy) return;
      setAiBusy("expand");
      try {
        const currentUrl = targetImageNode.retouchedSrc || targetImageNode.src;
        if (!currentUrl) return;
        const { data: aiRes } = await api.post("/asli-studio/ai-image", {
          action: "expand",
          image_url: currentUrl,
          aspect_ratio: aspectRatio,
          prompt,
        });

        let nextUrl = aiRes?.result_url as string | undefined;
        let outW = targetImageNode.width;
        let outH = targetImageNode.height;
        if (nextUrl) {
          const img = await loadHtmlImage(nextUrl);
          outW = img.naturalWidth || outW;
          outH = img.naturalHeight || outH;
        } else {
          const img = await loadHtmlImage(currentUrl);
          const expanded = smartExpandImageCanvas(img, aspectRatio, prompt);
          nextUrl = await uploadProcessedDataUrl(expanded.dataUrl, `expanded-${Date.now()}.png`);
          outW = expanded.width;
          outH = expanded.height;
        }

        const curCx = targetImageNode.x + targetImageNode.width / 2;
        const curCy = targetImageNode.y + targetImageNode.height / 2;
        const scaleFit = Math.max(targetImageNode.width, targetImageNode.height) / Math.max(1, Math.max(outW, outH));
        const nextW = Math.round(outW * Math.max(scaleFit, 1));
        const nextH = Math.round(outH * Math.max(scaleFit, 1));

        updateNodeById(targetImageNode.id, {
          src: nextUrl,
          originalSrc: nextUrl,
          retouchedSrc: undefined,
          clipPoints: undefined,
          width: nextW,
          height: nextH,
          x: Math.round(curCx - nextW / 2),
          y: Math.round(curCy - nextH / 2),
        });
        toast.success(`Kanvas foto diperluas ke rasio ${aspectRatio}.`);
      } catch (err: any) {
        toast.error(err?.message || "Gagal memperluas gambar.");
      } finally {
        setAiBusy(null);
      }
    },
    [targetImageNode, aiBusy, updateNodeById]
  );

  // Full Keyboard Shortcuts (Space hold = Hand Pan, V/A/H/T/R/P/B/C/F/L/E/S/J/Z, 0 = Fit, Ctrl+C/V/D/G/A, Arrows)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Hold Spacebar -> Temporary Hand Pan tool
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        setIsSpaceHeld(true);
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && selectedNodeIds.length > 0) {
        e.preventDefault();
        deleteSelectedNodes();
      } else if (mod && key === "a" && activeArtboard) {
        e.preventDefault();
        setSelectedNodeIds(data.nodes.filter((n) => n.artboardId === activeArtboard.id).map((n) => n.id));
      } else if (mod && key === "c" && selectedNodes.length > 0) {
        e.preventDefault();
        setClipboardNodes(JSON.parse(JSON.stringify(selectedNodes)));
      } else if (mod && key === "v" && clipboardNodes.length > 0) {
        e.preventDefault();
        const abId = activeArtboard?.id || data.artboards[0]?.id;
        if (!abId) return;
        const pasted = clipboardNodes.map((n) => ({
          ...JSON.parse(JSON.stringify(n)),
          id: uid("nd"),
          artboardId: abId,
          x: n.x + 28,
          y: n.y + 28,
        }));
        updateData((prev) => ({ ...prev, nodes: [...prev.nodes, ...pasted] }));
        setSelectedNodeIds(pasted.map((p) => p.id));
      } else if (mod && key === "d") {
        e.preventDefault();
        duplicateSelectedNodes();
      } else if (mod && key === "g") {
        e.preventDefault();
        toggleGroupSelected();
      } else if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        zoomAtClientPoint(zoomRef.current * 1.15);
      } else if (mod && e.key === "-") {
        e.preventDefault();
        zoomAtClientPoint(zoomRef.current * 0.87);
      } else if (mod && e.key === "0") {
        e.preventDefault();
        fitToScreen();
      } else if (!mod && !e.altKey) {
        if (key === "v") {
          setTool("select");
          setRetouchTool(null);
        } else if (key === "a") {
          setTool("direct");
          setRetouchTool(null);
        } else if (key === "h") {
          setTool("hand");
          setRetouchTool(null);
        } else if (key === "t") {
          setTool("text");
          setRetouchTool(null);
        } else if (key === "r") {
          setTool("shape");
          setRetouchTool(null);
        } else if (key === "p") {
          setTool("pen");
          setRetouchTool(null);
        } else if (key === "b") {
          if (targetImageNode) {
            setRetouchTool("brush");
            setRightTab("adjust");
            setAdjustMode("retouching");
          } else {
            setTool("draw");
          }
        } else if (key === "c") {
          setTool("crop");
        } else if (key === "f") {
          handleAddArtboard();
        } else if (key === "l") {
          setTool("line");
        } else if (key === "e") {
          if (targetImageNode && retouchTool) setRetouchTool("eraser");
          else setTool("eyedropper");
        } else if (key === "s" && targetImageNode) {
          setRetouchTool("clone");
          setRightTab("adjust");
          setAdjustMode("retouching");
        } else if (key === "j" && targetImageNode) {
          setRetouchTool("heal");
          setRightTab("adjust");
          setAdjustMode("retouching");
        } else if (key === "z") {
          setTool("zoom");
        } else if (e.key === "0") {
          fitToScreen();
        } else if (e.key === "Escape") {
          if (penDraft && penDraft.points.length >= 2) {
            finalizePathDraft(penDraft.artboardId, penDraft.points, penMode === "crop");
          }
          setPenDraft(null);
          setContextMenu(null);
          setEditingTextId(null);
          setRetouchTool(null);
          setOpenMenu(null);
        } else if (e.key === "Enter" && penDraft && penDraft.points.length >= 2) {
          finalizePathDraft(penDraft.artboardId, penDraft.points, penMode === "crop");
          setPenDraft(null);
        } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) && selectedNodeIds.length > 0) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
          const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
          updateSelectedNodes((n) => (n.locked ? {} : { x: n.x + dx, y: n.y + dy }));
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpaceHeld(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    selectedNodeIds,
    selectedNodes,
    clipboardNodes,
    activeArtboard,
    data.artboards,
    data.nodes,
    deleteSelectedNodes,
    duplicateSelectedNodes,
    toggleGroupSelected,
    handleAddArtboard,
    fitToScreen,
    zoomAtClientPoint,
    penDraft,
    penMode,
    finalizePathDraft,
    updateData,
    updateSelectedNodes,
    targetImageNode,
    retouchTool,
  ]);

  // Global Pointer Move & Up for Pan / Move / Resize / Rotate / Draw (RAF-coalesced at 60fps)
  useEffect(() => {
    let lastClientX = 0;
    let lastClientY = 0;
    let lastShiftKey = false;

    const processMoveFrame = () => {
      dragMoveRafRef.current = 0;
      const d = dragRef.current;
      if (!d) return;
      const curZoom = zoomRef.current;
      const dx = (lastClientX - d.startX) / curZoom;
      const dy = (lastClientY - d.startY) / curZoom;

      if (d.mode === "pan") {
        setPan({ x: Math.round(d.origPanX + (lastClientX - d.startX)), y: Math.round(d.origPanY + (lastClientY - d.startY)) });
      } else if (d.mode === "artboard-move") {
        updateData((prev) => ({
          ...prev,
          artboards: prev.artboards.map((ab) =>
            ab.id === d.artboardId ? { ...ab, x: Math.round(d.origX + dx), y: Math.round(d.origY + dy) } : ab
          ),
        }));
      } else if (d.mode === "node-move") {
        const ab = data.artboards.find((a) => a.id === d.artboardId);
        let snapX = dx;
        let snapY = dy;
        let guideInfo: { x?: number; y?: number; artboardId?: string } | null = null;
        if (snapEnabled && ab && d.ids.length === 1) {
          const orig = d.origins[d.ids[0]];
          const cx = orig.x + dx + orig.w / 2;
          const cy = orig.y + dy + orig.h / 2;
          if (Math.abs(cx - ab.width / 2) < 12) {
            snapX = ab.width / 2 - orig.w / 2 - orig.x;
            guideInfo = { ...(guideInfo || {}), x: ab.width / 2, artboardId: ab.id };
          }
          if (Math.abs(cy - ab.height / 2) < 12) {
            snapY = ab.height / 2 - orig.h / 2 - orig.y;
            guideInfo = { ...(guideInfo || {}), y: ab.height / 2, artboardId: ab.id };
          }
        }
        setActiveSnapLines(guideInfo);
        updateData((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => {
            const o = d.origins[n.id];
            if (!o || n.locked) return n;
            return { ...n, x: Math.round(o.x + snapX), y: Math.round(o.y + snapY) };
          }),
        }));
      } else if (d.mode === "node-resize") {
        const h = d.handle as string;
        let nx = d.origX;
        let ny = d.origY;
        let nw = d.origW;
        let nh = d.origH;
        if (h.includes("e")) nw = Math.max(20, d.origW + dx);
        if (h.includes("s")) nh = Math.max(20, d.origH + dy);
        if (h.includes("w")) {
          nw = Math.max(20, d.origW - dx);
          nx = d.origX + (d.origW - nw);
        }
        if (h.includes("n")) {
          nh = Math.max(20, d.origH - dy);
          ny = d.origY + (d.origH - nh);
        }
        updateData((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === d.nodeId ? { ...n, x: Math.round(nx), y: Math.round(ny), width: Math.round(nw), height: Math.round(nh) } : n
          ),
        }));
      } else if (d.mode === "node-crop") {
        updateData((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === d.nodeId
              ? {
                  ...n,
                  cropX: Math.round(d.origCropX + dx),
                  cropY: Math.round(d.origCropY + dy),
                }
              : n
          ),
        }));
      } else if (d.mode === "node-rotate") {
        const angle = (Math.atan2(lastClientY - d.centerY, lastClientX - d.centerX) * 180) / Math.PI + 90;
        const snapped = lastShiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
        updateData((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === d.nodeId ? { ...n, rotation: snapped } : n)),
        }));
      } else if (d.mode === "draw") {
        const rect = d.artboardEl.getBoundingClientRect();
        const px = (lastClientX - rect.left) / curZoom;
        const py = (lastClientY - rect.top) / curZoom;
        setDrawDraft((prev) => (prev ? { ...prev, points: [...prev.points, { x: px, y: py }] } : prev));
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      lastShiftKey = e.shiftKey;
      if (!dragMoveRafRef.current) {
        dragMoveRafRef.current = requestAnimationFrame(processMoveFrame);
      }
    };

    const onUp = () => {
      if (dragMoveRafRef.current) {
        cancelAnimationFrame(dragMoveRafRef.current);
        dragMoveRafRef.current = 0;
      }
      const d = dragRef.current;
      if (d?.mode === "draw") {
        setDrawDraft((curr) => {
          if (curr && curr.points.length >= 2) {
            const sampled = curr.points.filter((_, idx) => idx % 2 === 0 || idx === curr.points.length - 1);
            finalizePathDraft(curr.artboardId, sampled, false);
          }
          return null;
        });
      }
      dragRef.current = null;
      setActiveSnapLines(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (dragMoveRafRef.current) {
        cancelAnimationFrame(dragMoveRafRef.current);
        dragMoveRafRef.current = 0;
      }
    };
  }, [data.artboards, snapEnabled, updateData, finalizePathDraft]);

  const effectivePanMode = isSpaceHeld || tool === "hand";

  const handleViewportPointerDown = (e: React.PointerEvent) => {
    setContextMenu(null);
    setOpenMenu(null);
    if (effectivePanMode || e.button === 1) {
      e.preventDefault();
      dragRef.current = { mode: "pan", startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
      return;
    }
    if (tool === "zoom") {
      zoomAtClientPoint(zoom * (e.altKey ? 0.84 : 1.18), e.clientX, e.clientY);
      return;
    }
    if (e.target === viewportRef.current || (e.target as HTMLElement).dataset?.canvasBg === "true") {
      setSelectedNodeIds([]);
      setEditingTextId(null);
    }
  };

  const handleArtboardPointerDown = (e: React.PointerEvent, ab: Artboard) => {
    e.stopPropagation();
    setContextMenu(null);
    setOpenMenu(null);
    setActiveArtboardId(ab.id);
    if (!selectedArtboardIds.includes(ab.id)) {
      setSelectedArtboardIds([ab.id]);
    }

    if (effectivePanMode || e.button === 1) {
      dragRef.current = { mode: "pan", startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
      return;
    }
    if (tool === "zoom") {
      zoomAtClientPoint(zoom * (e.altKey ? 0.84 : 1.18), e.clientX, e.clientY);
      return;
    }

    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const localX = (e.clientX - rect.left) / zoom;
    const localY = (e.clientY - rect.top) / zoom;

    if (tool === "eyedropper") {
      const hex = ab.background.color || "#FFFFFF";
      pushRecentColor(hex);
      if (primaryNode) updateSelectedNodes({ fill: { ...primaryNode.fill, type: "solid", color: hex } });
      setTool("select");
      return;
    }
    if (tool === "text") {
      addNodeToActiveArtboard("text", { x: Math.round(localX), y: Math.round(localY), text: "Teks Baru" });
      return;
    }
    if (tool === "shape") {
      addNodeToActiveArtboard("rect", { x: Math.round(localX - 150), y: Math.round(localY - 150), width: 300, height: 300 });
      return;
    }
    if (tool === "line") {
      addNodeToActiveArtboard("arrow", { x: Math.round(localX - 180), y: Math.round(localY - 18), width: 360, height: 36 });
      return;
    }
    if (tool === "pen") {
      setPenDraft((prev) => {
        if (!prev || prev.artboardId !== ab.id) return { artboardId: ab.id, points: [{ x: localX, y: localY }] };
        return { ...prev, points: [...prev.points, { x: localX, y: localY }] };
      });
      return;
    }
    if (tool === "draw") {
      setDrawDraft({ artboardId: ab.id, points: [{ x: localX, y: localY }] });
      dragRef.current = { mode: "draw", artboardId: ab.id, artboardEl: e.currentTarget };
      return;
    }
    setSelectedNodeIds([]);
    setEditingTextId(null);
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: GraphicNode) => {
    e.stopPropagation();
    setContextMenu(null);
    setOpenMenu(null);
    setActiveArtboardId(node.artboardId);

    if (effectivePanMode || e.button === 1) {
      dragRef.current = { mode: "pan", startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
      return;
    }
    if (tool === "zoom") {
      zoomAtClientPoint(zoom * (e.altKey ? 0.84 : 1.18), e.clientX, e.clientY);
      return;
    }
    if (tool === "eyedropper") {
      const hex = node.fill?.color || "#0F172A";
      pushRecentColor(hex);
      setTool("select");
      return;
    }
    if (tool === "pen" || tool === "draw") {
      const abEl = (e.currentTarget as HTMLElement).closest("[data-artboard-surface]") as HTMLElement | null;
      if (abEl) {
        const rect = abEl.getBoundingClientRect();
        const localX = (e.clientX - rect.left) / zoom;
        const localY = (e.clientY - rect.top) / zoom;
        if (tool === "pen") {
          setPenDraft((prev) => {
            if (!prev || prev.artboardId !== node.artboardId) return { artboardId: node.artboardId, points: [{ x: localX, y: localY }] };
            return { ...prev, points: [...prev.points, { x: localX, y: localY }] };
          });
        } else {
          setDrawDraft({ artboardId: node.artboardId, points: [{ x: localX, y: localY }] });
          dragRef.current = { mode: "draw", artboardId: node.artboardId, artboardEl: abEl };
        }
        return;
      }
    }
    if (editingTextId === node.id) return;

    let nextIds = selectedNodeIds;
    if (e.shiftKey) {
      nextIds = selectedNodeIds.includes(node.id)
        ? selectedNodeIds.filter((i) => i !== node.id)
        : [...selectedNodeIds, node.id];
    } else if (!selectedNodeIds.includes(node.id)) {
      if (node.groupId && tool !== "direct") {
        nextIds = data.nodes.filter((n) => n.groupId === node.groupId).map((n) => n.id);
      } else {
        nextIds = [node.id];
      }
    }
    setSelectedNodeIds(nextIds);
    if (tool === "crop" && node.type === "image" && !node.locked) {
      setRightTab("adjust");
      setAdjustMode("basic");
      dragRef.current = {
        mode: "node-crop",
        nodeId: node.id,
        startX: e.clientX,
        startY: e.clientY,
        origCropX: node.cropX || 0,
        origCropY: node.cropY || 0,
      };
      return;
    }

    if (node.locked || (retouchTool && node.type === "image")) return;
    const origins: Record<string, { x: number; y: number; w: number; h: number }> = {};
    data.nodes.forEach((n) => {
      if (nextIds.includes(n.id)) origins[n.id] = { x: n.x, y: n.y, w: n.width, h: n.height };
    });
    dragRef.current = {
      mode: "node-move",
      startX: e.clientX,
      startY: e.clientY,
      artboardId: node.artboardId,
      ids: nextIds,
      origins,
    };
  };

  const handleExecuteExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const targetArtboards =
        expScope === "all"
          ? data.artboards
          : expScope === "selected"
            ? data.artboards.filter((a) => selectedArtboardIds.includes(a.id))
            : activeArtboard
              ? [activeArtboard]
              : data.artboards.slice(0, 1);

      await exportGraphicArtboards(targetArtboards, data.nodes, {
        format: expFormat,
        scale: Number(expScale) || 2,
        quality: expQuality / 100,
        transparentBg: expTransparent,
        projectName,
      });
      onExportLogged(expFormat.toUpperCase(), `${targetArtboards.length} artboard · ${expScale}x`);
      onCloseExportModal();
    } finally {
      setExporting(false);
    }
  };

  const filteredLayers = useMemo(() => {
    const q = layerSearch.trim().toLowerCase();
    return [...data.nodes]
      .reverse()
      .filter((n) => (!q ? true : n.name.toLowerCase().includes(q) || n.type.includes(q)));
  }, [data.nodes, layerSearch]);

  const primaryColorHex = primaryNode?.fill?.color || activeArtboard?.background?.color || "#0F172A";
  const rgb = hexToRgb(primaryColorHex);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);

  const insertPhotoToArtboard = (srcUrl: string, label: string, cornerRadius = 0) => {
    const targetAb = activeArtboard || data.artboards[0];
    const w = targetAb ? Math.round(Math.min(targetAb.width * 0.85, 860)) : 680;
    const h = Math.round(w * 0.68);
    addNodeToActiveArtboard("image", {
      name: label,
      src: srcUrl,
      originalSrc: srcUrl,
      width: w,
      height: h,
      cornerRadius,
      basicEnabled: true,
      basic: { ...DEFAULT_PHOTO_BASIC },
      color: JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
      filters: { ...DEFAULT_PHOTO_FILTERS },
    });
  };

  // Helper to select & activate a retouching tool directly on an image
  const activateRetouchFromRail = (rt: RetouchToolId) => {
    if (!targetImageNode && activeArtboardImages[0]) {
      setSelectedNodeIds([activeArtboardImages[0].id]);
    }
    setRetouchTool((curr) => (curr === rt ? null : rt));
    setTool("select");
    setRightTab("adjust");
    setAdjustMode("retouching");
  };

  // Top Menu Dropdown Definitions matching image_41f8651f.png:
  // File, Edit, Objek, Teks, Efek, Foto, Warna, Bantuan
  const topMenus: Array<{
    id: string;
    label: string;
    items: Array<{ label: string; shortcut?: string; action: () => void; disabled?: boolean }>;
  }> = [
    {
      id: "file",
      label: "File",
      items: [
        { label: "Tambah Artboard Baru", shortcut: "F", action: () => handleAddArtboard() },
        { label: "Impor Gambar / Foto", action: () => fileInputRef.current?.click() },
        { label: "Simpan Proyek Sekarang", shortcut: "Ctrl+S", action: () => onSaveNow?.() },
        { label: "Ekspor PNG / JPG / SVG / PDF", action: () => onOpenExportModal?.() },
        { label: "Kembali ke Beranda Console", action: () => onBackToConsole?.() },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { label: "Undo", shortcut: "Ctrl+Z", action: () => onUndo?.(), disabled: !canUndo },
        { label: "Redo", shortcut: "Ctrl+Y", action: () => onRedo?.(), disabled: !canRedo },
        {
          label: "Salin Objek",
          shortcut: "Ctrl+C",
          action: () => selectedNodes.length && setClipboardNodes(JSON.parse(JSON.stringify(selectedNodes))),
          disabled: selectedNodes.length === 0,
        },
        { label: "Duplikat Terpilih", shortcut: "Ctrl+D", action: duplicateSelectedNodes, disabled: selectedNodes.length === 0 },
        { label: "Hapus Terpilih", shortcut: "Del", action: deleteSelectedNodes, disabled: selectedNodes.length === 0 },
      ],
    },
    {
      id: "objek",
      label: "Objek",
      items: [
        { label: "Bawa ke Paling Depan", action: () => moveZOrder("front"), disabled: selectedNodeIds.length !== 1 },
        { label: "Kirim ke Paling Belakang", action: () => moveZOrder("back"), disabled: selectedNodeIds.length !== 1 },
        { label: "Grupkan Terpilih", shortcut: "Ctrl+G", action: toggleGroupSelected, disabled: selectedNodeIds.length < 2 },
        { label: "Rata Tengah Horizontal", action: () => alignSelected("centerH"), disabled: selectedNodeIds.length === 0 },
        { label: "Rata Tengah Vertikal", action: () => alignSelected("centerV"), disabled: selectedNodeIds.length === 0 },
      ],
    },
    {
      id: "teks",
      label: "Teks",
      items: [
        {
          label: "Tambah Display Heading",
          action: () =>
            addNodeToActiveArtboard("text", { name: "Display Heading", text: "JUDUL UTAMA", fontSize: 78, fontWeight: 700, width: 640, height: 110 }),
        },
        {
          label: "Tambah Subheading",
          action: () =>
            addNodeToActiveArtboard("text", { name: "Subheading", text: "Subjudul Modern Studio", fontSize: 44, fontWeight: 600, width: 540, height: 80 }),
        },
        {
          label: "Tambah Paragraf Body",
          action: () =>
            addNodeToActiveArtboard("text", { name: "Body Copy", text: "Teks deskripsi ringkas dengan keterbacaan tinggi.", fontSize: 28, fontWeight: 400, width: 540, height: 100 }),
        },
        {
          label: "Tambah Teks Melengkung (Arc)",
          action: () =>
            addNodeToActiveArtboard("text", { name: "Arc Text", text: "ASLISPACE STUDIO", fontSize: 36, fontWeight: 700, textCurve: 44, textAlign: "center", width: 500, height: 160 }),
        },
      ],
    },
    {
      id: "efek",
      label: "Efek",
      items: [
        {
          label: "Buka Panel Efek & Filter",
          action: () => setRightTab("effects"),
        },
        {
          label: "Toggle Drop Shadow",
          action: () => updateSelectedNodes((n) => ({ shadowEnabled: !n.shadowEnabled })),
          disabled: selectedNodeIds.length === 0,
        },
        {
          label: "Tambah Blur Halus",
          action: () => {
            if (targetImageNode) {
              updateNodeById(targetImageNode.id, {
                filters: { ...DEFAULT_PHOTO_FILTERS, ...(targetImageNode.filters || {}), gaussianBlur: 6 },
              });
              setRightTab("effects");
            }
          },
        },
      ],
    },
    {
      id: "foto",
      label: "Foto",
      items: [
        { label: "Unggah Foto ke Artboard", action: () => fileInputRef.current?.click() },
        {
          label: "Masuk Mode Basic Adjustments",
          action: () => {
            setRightTab("adjust");
            setAdjustMode("basic");
          },
        },
        {
          label: "Masuk Professional Color Correction",
          action: () => {
            setRightTab("adjust");
            setAdjustMode("professional");
          },
        },
        {
          label: "Masuk Mode Photo Retouching",
          action: () => {
            setRightTab("adjust");
            setAdjustMode("retouching");
          },
        },
        {
          label: "Bandingkan Before / After",
          action: () => {
            setRightTab("adjust");
            setCompareSplit((v) => !v);
          },
        },
      ],
    },
    {
      id: "warna",
      label: "Warna",
      items: [
        {
          label: "Buka Curves & Levels",
          action: () => {
            setRightTab("adjust");
            setAdjustMode("professional");
          },
        },
        {
          label: "Mode Hitam-Putih (B&W Mixer)",
          action: () => {
            if (targetImageNode) {
              const cur = targetImageNode.color || JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR));
              updateNodeById(targetImageNode.id, {
                color: { ...cur, enabled: true, bwEnabled: !cur.bwEnabled },
              });
              setRightTab("adjust");
              setAdjustMode("professional");
            }
          },
        },
        {
          label: "Reset Koreksi Warna",
          action: () => {
            if (targetImageNode) {
              updateNodeById(targetImageNode.id, {
                basic: { ...DEFAULT_PHOTO_BASIC },
                color: JSON.parse(JSON.stringify(DEFAULT_PHOTO_COLOR)),
              });
            }
          },
        },
      ],
    },
    {
      id: "bantuan",
      label: "Bantuan",
      items: [
        { label: "Daftar Shortcut Keyboard", action: () => setShortcutsOpen(true) },
        { label: "Sesuaikan Kanvas ke Layar (Fit)", shortcut: "0", action: () => fitToScreen() },
        { label: darkMode ? "Ganti ke Light Mode" : "Ganti ke Dark Mode", action: () => onToggleDarkMode?.() },
      ],
    },
  ];

  const railNavItems: Array<{ id: LeftRailSection; label: string; icon: any }> = [
    { id: "design", label: "Desain", icon: Sparkles },
    { id: "templates", label: "Template", icon: LayoutTemplate },
    { id: "assets", label: "Asset", icon: ImageIcon },
    { id: "text", label: "Teks", icon: Type },
    { id: "brand", label: "Brand", icon: Bookmark },
    { id: "uploads", label: "Unggahan", icon: UploadCloud },
    { id: "projects", label: "Proyek", icon: FolderOpen },
    { id: "apps", label: "Aplikasi", icon: LayoutGrid },
  ];

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#F5F7FB] dark:bg-[#0B0F19]">
      {/* SUB-HEADER ROW 2: MENU BAR + PREVIEW & ZOOM CONTROLS (Matches image_41f8651f.png) */}
      <div className="relative z-30 flex h-10 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 text-xs dark:border-slate-800 dark:bg-[#151C2C]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {topMenus.map((m) => {
            const isOpen = openMenu === m.id;
            return (
              <div key={m.id} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((cur) => (cur === m.id ? null : m.id))}
                  className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isOpen
                      ? "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white"
                      : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  <span>{m.label}</span>
                  <ChevronDown size={11} className="opacity-60" />
                </button>
                {isOpen && (
                  <div className="fixed mt-1 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#151C2C]">
                    {m.items.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        disabled={item.disabled}
                        onClick={() => {
                          setOpenMenu(null);
                          item.action();
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <span>{item.label}</span>
                        {item.shortcut && <kbd className="font-mono text-[10px] text-slate-400">{item.shortcut}</kbd>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#FF5364] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            title="Pratinjau Desain Penuh"
          >
            <Play size={14} />
          </button>

          <div className="flex items-center rounded-lg border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => zoomAtClientPoint(zoom - 0.1)}
              className="flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Zoom Out (Ctrl+-)"
            >
              <Minus size={12} />
            </button>
            <span className="w-12 text-center font-mono text-[11px] font-semibold text-slate-800 tabular-nums dark:text-slate-100">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomAtClientPoint(zoom + 0.1)}
              className="flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Zoom In (Ctrl++)"
            >
              <Plus size={12} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => fitToScreen()}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            title="Sesuaikan Layar (Tekan 0)"
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* MAIN 4-COLUMN EDITOR SHELL */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* 1. LEFT DARK NAVY PRIMARY SIDEBAR RAIL */}
        <nav className="flex w-[68px] shrink-0 flex-col items-center justify-between bg-[#0F172A] py-2.5 text-slate-400 select-none">
          <div className="flex w-full flex-col items-center gap-1 px-1.5">
            {railNavItems.map((item) => {
              const Icon = item.icon;
              const active = drawerOpen && railSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (railSection === item.id) setDrawerOpen((o) => !o);
                    else {
                      setRailSection(item.id);
                      setDrawerOpen(true);
                    }
                  }}
                  className={`relative flex w-full flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px] font-semibold transition-colors cursor-pointer ${
                    active ? "bg-[#1E293B] text-[#FF5364]" : "text-slate-400 hover:bg-slate-800/70 hover:text-white"
                  }`}
                >
                  {active && <span className="absolute left-0 top-2.5 bottom-2.5 w-0.5 rounded-r bg-[#FF5364]" />}
                  <Icon size={17} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex w-14 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px] font-semibold text-slate-400 hover:bg-slate-800/70 hover:text-white cursor-pointer"
          >
            <Settings size={17} />
            <span>Pengaturan</span>
          </button>
        </nav>

        {/* 2. EXPANDABLE ASSET / ELEMENT / PHOTO DRAWER */}
        {drawerOpen && (
          <aside
            className={`flex shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C] ${
              railSection === "text" ? "w-[336px]" : "w-[280px]"
            }`}
          >
            {(railSection === "design" || railSection === "assets") && (
              <>
                <div className="grid grid-cols-4 border-b border-slate-200 px-2 dark:border-slate-800">
                  {(
                    [
                      { id: "elements", label: "Elemen" },
                      { id: "photo", label: "Foto" },
                      { id: "video", label: "Video" },
                      { id: "audio", label: "Audio" },
                    ] as const
                  ).map((st) => {
                    const active = drawerSubTab === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setDrawerSubTab(st.id)}
                        className={`relative py-3 text-[13px] font-semibold transition-colors cursor-pointer ${
                          active ? "text-[#FF5364]" : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
                        }`}
                      >
                        {st.label}
                        {active && <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-[#FF5364]" />}
                      </button>
                    );
                  })}
                </div>

                <div className="p-3.5 pb-2">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={drawerSearch}
                      onChange={(e) => setDrawerSearch(e.target.value)}
                      placeholder={drawerSubTab === "photo" ? "Cari foto..." : "Cari elemen..."}
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-[13px] text-slate-800 outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-3.5 pb-4 space-y-5 text-[13px]">
                  {drawerSubTab === "elements" && (() => {
                    const q = drawerSearch.trim().toLowerCase();
                    const shapesList = [
                      {
                        title: "Pen Crop Foto",
                        desc: "Seleksi & potong bebas",
                        icon: Scissors,
                        highlight: true,
                        fn: () => {
                          setPenMode("crop");
                          setTool("pen");
                          setRetouchTool(null);
                        },
                      },
                      { title: "Persegi", desc: "Kotak solid", icon: Square, fn: () => addNodeToActiveArtboard("rect", { cornerRadius: 0 }) },
                      { title: "Rounded Box", desc: "Sudut melengkung", icon: Square, rounded: true, fn: () => addNodeToActiveArtboard("rect", { cornerRadius: 36, name: "Rounded Box" }) },
                      { title: "Lingkaran", desc: "Bentuk bulat", icon: Circle, fn: () => addNodeToActiveArtboard("circle") },
                      { title: "Segitiga", desc: "3 sisi simetris", icon: Triangle, extra: true, fn: () => addNodeToActiveArtboard("polygon", { polygonSides: 3, name: "Segitiga" }) },
                      { title: "Poligon Segienam", desc: "Hexagon 6 sisi", icon: Hexagon, extra: true, fn: () => addNodeToActiveArtboard("polygon", { polygonSides: 6 }) },
                      { title: "Bintang", desc: "Ikon bintang", icon: Star, extra: true, fn: () => addNodeToActiveArtboard("star") },
                      { title: "Pen Vektor", desc: "Gambar kurva/shape", icon: PenTool, extra: true, fn: () => { setPenMode("vector"); setTool("pen"); } },
                      { title: "Gambar Bebas", desc: "Coretan tangan", icon: Pencil, extra: true, fn: () => setTool("draw") },
                    ].filter((s) => (q ? s.title.toLowerCase().includes(q) : expandedGroup === "shapes" || !s.extra));

                    const illusList = [
                      { title: "Editorial Scene", previewUrl: createSampleStudioPhotoDataUrl("editorial"), fn: () => insertPhotoToArtboard(createSampleStudioPhotoDataUrl("editorial"), "Ilustrasi Editorial") },
                      { title: "Badge Gelap", icon: Award, fn: () => addNodeToActiveArtboard("rect", { name: "Badge Kartu", width: 320, height: 110, cornerRadius: 18, fill: { type: "linear", color: "#0F172A", gradientFrom: "#0F172A", gradientTo: "#1E293B", gradientAngle: 135 } }) },
                      { title: "Produk Stage", previewUrl: createSampleStudioPhotoDataUrl("product"), fn: () => insertPhotoToArtboard(createSampleStudioPhotoDataUrl("product"), "Ilustrasi Produk") },
                      { title: "Bintang Aksen", icon: Star, fn: () => addNodeToActiveArtboard("star", { name: "Aksen Bintang", width: 220, height: 220 }) },
                      { title: "Arsitektur Scene", extra: true, previewUrl: createSampleStudioPhotoDataUrl("architecture"), fn: () => insertPhotoToArtboard(createSampleStudioPhotoDataUrl("architecture"), "Ilustrasi Arsitektur") },
                    ].filter((il) => (q ? il.title.toLowerCase().includes(q) : expandedGroup === "illus" || !(il as any).extra));

                    const linesList = [
                      { title: "Garis Solid", kind: "solid" as const, fn: () => addNodeToActiveArtboard("line", { strokeStyle: "solid", strokeWidth: 6 }) },
                      { title: "Garis Putus", kind: "dashed" as const, fn: () => addNodeToActiveArtboard("line", { name: "Garis Putus", strokeStyle: "dashed", strokeWidth: 6 }) },
                      { title: "Panah Arah", kind: "arrow" as const, fn: () => addNodeToActiveArtboard("arrow", { strokeWidth: 6 }) },
                      { title: "Garis Pen Vektor", kind: "pen" as const, fn: () => { setPenMode("vector"); setTool("pen"); } },
                    ].filter((l) => !q || l.title.toLowerCase().includes(q));

                    const framesList = [
                      { title: "Frame Persegi", radius: 24, variant: "editorial" as const },
                      { title: "Frame Lingkaran", radius: 999, variant: "product" as const },
                      { title: "Frame Landscape", radius: 14, variant: "architecture" as const },
                      { title: "Frame Rounded", radius: 48, variant: "editorial" as const },
                    ].filter((fr) => !q || fr.title.toLowerCase().includes(q));

                    const stickersList = [
                      { title: "Sparkle Badge", icon: Sparkles, fn: () => addNodeToActiveArtboard("star", { name: "Sparkle", width: 220, height: 220 }) },
                      { title: "Lencana Bulat", icon: Heart, fn: () => addNodeToActiveArtboard("circle", { name: "Lencana Bulat", width: 220, height: 220 }) },
                      { title: "Tombol CTA", icon: ThumbsUp, fn: () => addNodeToActiveArtboard("rect", { name: "CTA Tombol", width: 380, height: 96, cornerRadius: 48 }) },
                      { title: "Bintang Emas", icon: Star, fn: () => addNodeToActiveArtboard("star", { name: "Bintang Emas", fill: { type: "solid", color: "#F59E0B" }, width: 220, height: 220 }) },
                    ].filter((st) => !q || st.title.toLowerCase().includes(q));

                    const hasAny = shapesList.length + illusList.length + linesList.length + framesList.length + stickersList.length > 0;

                    return (
                      <>
                        {!hasAny && (
                          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-slate-400 dark:border-slate-700">
                            Tidak ada elemen cocok untuk &ldquo;{drawerSearch}&rdquo;.
                          </div>
                        )}
                        {/* Bentuk & Vektor */}
                        {shapesList.length > 0 && (
                          <div>
                            <div className="mb-2.5 flex items-center justify-between">
                              <span className="font-bold text-slate-900 dark:text-white">Bentuk &amp; Seleksi</span>
                              <button
                                type="button"
                                onClick={() => setExpandedGroup((g) => (g === "shapes" ? null : "shapes"))}
                                className="text-xs font-semibold text-slate-400 hover:text-[#FF5364] cursor-pointer"
                              >
                                {expandedGroup === "shapes" ? "Ringkas" : "Lihat Semua"}
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              {shapesList.map((s) => {
                                const Icon = s.icon;
                                return (
                                  <button
                                    key={s.title}
                                    type="button"
                                    title={s.desc}
                                    onClick={s.fn}
                                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition-all cursor-pointer ${
                                      (s as any).highlight
                                        ? "border-[#FF5364]/35 bg-[#FF5364]/6 text-[#FF5364] hover:bg-[#FF5364]/12"
                                        : "border-slate-200/80 bg-[#F8FAFC] text-slate-700 hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200"
                                    }`}
                                  >
                                    <div className="flex h-10 w-full items-center justify-center rounded-lg bg-white/80 dark:bg-slate-800/70">
                                      <Icon size={20} strokeWidth={1.8} className={(s as any).rounded ? "rounded-sm" : ""} />
                                    </div>
                                    <span className="w-full truncate text-[12px] font-semibold">{s.title}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Ilustrasi */}
                        {illusList.length > 0 && (
                          <div>
                            <div className="mb-2.5 flex items-center justify-between">
                              <span className="font-bold text-slate-900 dark:text-white">Ilustrasi &amp; Scene</span>
                              <button
                                type="button"
                                onClick={() => setExpandedGroup((g) => (g === "illus" ? null : "illus"))}
                                className="text-xs font-semibold text-slate-400 hover:text-[#FF5364] cursor-pointer"
                              >
                                {expandedGroup === "illus" ? "Ringkas" : "Lihat Semua"}
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              {illusList.map((il) => {
                                const Icon = il.icon || ImageIcon;
                                return (
                                  <button
                                    key={il.title}
                                    type="button"
                                    onClick={il.fn}
                                    className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2 text-center text-slate-700 transition-all hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200 cursor-pointer"
                                  >
                                    {(il as any).previewUrl ? (
                                      <img src={(il as any).previewUrl} alt={il.title} className="h-12 w-full rounded-lg object-cover" />
                                    ) : (
                                      <div className="flex h-12 w-full items-center justify-center rounded-lg bg-white/80 dark:bg-slate-800/70">
                                        <Icon size={20} strokeWidth={1.8} />
                                      </div>
                                    )}
                                    <span className="w-full truncate text-[12px] font-semibold">{il.title}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Garis & Panah */}
                        {linesList.length > 0 && (
                          <div>
                            <div className="mb-2.5 flex items-center justify-between">
                              <span className="font-bold text-slate-900 dark:text-white">Garis &amp; Panah</span>
                              <span className="text-[11px] font-mono text-slate-400">{linesList.length} item</span>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              {linesList.map((l) => (
                                <button
                                  key={l.title}
                                  type="button"
                                  onClick={l.fn}
                                  className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5 text-center text-slate-700 hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200 cursor-pointer"
                                >
                                  <div className="flex h-9 w-full items-center justify-center rounded-lg bg-white/80 dark:bg-slate-800/70">
                                    {l.kind === "solid" && <Minus size={22} />}
                                    {l.kind === "dashed" && <span className="w-7 border-t-2 border-dashed border-current" />}
                                    {l.kind === "arrow" && <ArrowRight size={20} />}
                                    {l.kind === "pen" && <PenTool size={18} />}
                                  </div>
                                  <span className="w-full truncate text-[12px] font-semibold">{l.title}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Frame & Mask */}
                        {framesList.length > 0 && (
                          <div>
                            <div className="mb-2.5 flex items-center justify-between">
                              <span className="font-bold text-slate-900 dark:text-white">Frame Foto</span>
                              <span className="text-[11px] font-mono text-slate-400">{framesList.length} frame</span>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              {framesList.map((fr) => (
                                <button
                                  key={fr.title}
                                  type="button"
                                  onClick={() => insertPhotoToArtboard(createSampleStudioPhotoDataUrl(fr.variant), fr.title, fr.radius)}
                                  className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5 text-center text-slate-700 hover:border-[#FF5364] dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200 cursor-pointer"
                                >
                                  <div className="flex h-11 w-full items-center justify-center rounded-lg bg-white/80 dark:bg-slate-800/70">
                                    <div
                                      className="h-9 w-12 bg-gradient-to-br from-sky-200 via-sky-400 to-slate-600"
                                      style={{ borderRadius: fr.radius === 999 ? "9999px" : 8, width: fr.radius === 999 ? 36 : 48 }}
                                    />
                                  </div>
                                  <span className="w-full truncate text-[12px] font-semibold">{fr.title}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Stiker & Ikon */}
                        {stickersList.length > 0 && (
                          <div>
                            <div className="mb-2.5 flex items-center justify-between">
                              <span className="font-bold text-slate-900 dark:text-white">Stiker &amp; Lencana</span>
                              <span className="text-[11px] font-mono text-slate-400">{stickersList.length} ikon</span>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              {stickersList.map((st) => {
                                const Icon = st.icon;
                                return (
                                  <button
                                    key={st.title}
                                    type="button"
                                    onClick={st.fn}
                                    className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5 text-center text-slate-700 hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200 cursor-pointer"
                                  >
                                    <div className="flex h-9 w-full items-center justify-center rounded-lg bg-white/80 dark:bg-slate-800/70">
                                      <Icon size={20} strokeWidth={1.8} />
                                    </div>
                                    <span className="w-full truncate text-[12px] font-semibold">{st.title}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {drawerSubTab === "photo" && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
                      >
                        <Upload size={13} />
                        <span>Unggah Foto ke Artboard</span>
                      </button>

                      <div>
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">Contoh Foto Studio</p>
                        <div className="grid grid-cols-1 gap-2">
                          {(
                            [
                              { id: "editorial" as const, label: "Mountain Sunset Editorial" },
                              { id: "product" as const, label: "Studio Product Stage" },
                              { id: "architecture" as const, label: "Architecture Daylight" },
                            ] as const
                          ).map((sample) => {
                            const url = createSampleStudioPhotoDataUrl(sample.id);
                            return (
                              <button
                                key={sample.id}
                                type="button"
                                onClick={() => insertPhotoToArtboard(url, sample.label)}
                                className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left hover:border-[#FF5364] dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                              >
                                <img src={url} alt={sample.label} className="h-20 w-full object-cover" />
                                <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                  <span className="truncate">{sample.label}</span>
                                  <span className="text-[#FF5364] opacity-0 group-hover:opacity-100">+ Edit</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {assets.filter((a) => a.type === "image").length > 0 && (
                        <div>
                          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">Pustaka Foto Workspace</p>
                          <div className="grid grid-cols-2 gap-2">
                            {assets
                              .filter((a) => a.type === "image")
                              .filter((a) => !drawerSearch || a.name.toLowerCase().includes(drawerSearch.toLowerCase()))
                              .map((a) => (
                                <button
                                  key={a.id}
                                  type="button"
                                  onClick={() => insertPhotoToArtboard(a.url, a.name)}
                                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left hover:border-[#FF5364] dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                                >
                                  <img src={a.url} alt={a.name} className="h-16 w-full object-cover" />
                                  <div className="truncate px-1.5 py-1 text-[10px] font-medium">{a.name}</div>
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {(drawerSubTab === "video" || drawerSubTab === "audio") && (
                    <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-[11px] text-slate-500 dark:border-slate-700">
                      Aset {drawerSubTab === "video" ? "Video" : "Audio"} tersedia dari modul Video Editor di Beranda Console.
                    </div>
                  )}
                </div>
              </>
            )}

            {railSection === "templates" && (
              <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                <p className="font-bold text-slate-900 dark:text-white">Template &amp; Ukuran Artboard</p>
                <div className="space-y-1.5">
                  {BUILTIN_STUDIO_TEMPLATES.filter((t) => t.module === "graphic").map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        if (tpl.data?.artboards?.length) {
                          onChange(JSON.parse(JSON.stringify(tpl.data)));
                          setActiveArtboardId(tpl.data.artboards[0].id);
                          setSelectedNodeIds([]);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                    >
                      <div className="font-bold text-slate-900 dark:text-white">{tpl.name}</div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {tpl.category} · {tpl.dimensionsLabel}
                      </div>
                    </button>
                  ))}
                </div>
                <p className="pt-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Tambah Artboard Cepat</p>
                <div className="space-y-1.5">
                  {ARTBOARD_PRESETS.slice(0, 8).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddArtboard(p.id)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                    >
                      <span className="font-semibold">{p.name}</span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {p.width}×{p.height}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {railSection === "text" && (
              <div className="flex flex-1 flex-col overflow-hidden">
                {/* Quick Single-Layer Text & Search Header */}
                <div className="shrink-0 space-y-3 border-b border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-bold text-slate-900 dark:text-white">Teks &amp; Font Pairing</span>
                    <span className="font-mono text-[11px] font-semibold text-[#FF5364] tabular-nums">
                      {TYPOGRAPHY_PAIRINGS.length} Preset Gratis
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        addNodeToActiveArtboard("text", { name: "Display Heading", text: "JUDUL UTAMA", fontSize: 84, fontWeight: 700, width: 680, height: 120 })
                      }
                      className="flex h-10 items-center justify-center rounded-xl bg-[#0F172A] px-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
                    >
                      + Tambah Judul
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addNodeToActiveArtboard("text", {
                          name: "Subheading",
                          text: "Subjudul Presentasi & Kampanye",
                          fontSize: 44,
                          fontWeight: 600,
                          width: 600,
                          height: 84,
                        })
                      }
                      className="flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
                    >
                      + Subjudul
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addNodeToActiveArtboard("text", {
                          name: "Body Copy",
                          text: "Teks deskripsi ringkas dengan keterbacaan tinggi untuk konten sosial maupun cetak.",
                          fontSize: 28,
                          fontWeight: 400,
                          lineHeight: 1.45,
                          width: 600,
                          height: 120,
                        })
                      }
                      className="flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:border-[#FF5364] dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200 cursor-pointer"
                    >
                      + Paragraf Teks
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addNodeToActiveArtboard("text", {
                          name: "Curved Badge Text",
                          text: "ASLISPACE STUDIO EDITION",
                          fontSize: 34,
                          fontWeight: 700,
                          letterSpacing: 3,
                          textCurve: 44,
                          textAlign: "center",
                          width: 520,
                          height: 170,
                        })
                      }
                      className="flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-[#FF5364] hover:border-[#FF5364] dark:border-slate-800 dark:bg-slate-900/60 cursor-pointer"
                    >
                      + Teks Melengkung
                    </button>
                  </div>

                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={pairingSearch}
                      onChange={(e) => {
                        setPairingSearch(e.target.value);
                        setPairingLimit(48);
                      }}
                      placeholder="Cari pairing atau font (mis. Playfair, Anton)..."
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {TYPOGRAPHY_PAIRING_CATEGORIES.map((cat) => {
                      const active = pairingCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setPairingCategory(cat);
                            setPairingLimit(48);
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Scrollable 2-Column Visual Font Pairing Templates Grid */}
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Klik template untuk pasang grup ke artboard</span>
                    <span className="font-mono tabular-nums">{filteredTypographyPairings.length} hasil</span>
                  </div>

                  {filteredTypographyPairings.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400 dark:border-slate-800">
                      Tidak ada template pairing yang cocok dengan pencarian Anda.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {filteredTypographyPairings.slice(0, pairingLimit).map((tpl: TypographyPairingTemplate) => {
                        const kicker = tpl.layers[0];
                        const head = tpl.layers.find((l) => l.name.includes("Headline") || l.name.includes("Display") || l.name.includes("Title") || l.name.includes("Highlight") || l.name.includes("Accent")) || tpl.layers[1] || tpl.layers[0];
                        const sub = tpl.layers[tpl.layers.length - 1];
                        const hasHighlightBox = Boolean(head?.textBgColor && head.textBgColor !== "transparent");

                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              const ab = activeArtboard || data.artboards[0];
                              if (!ab) return;
                              const created = buildPairingNodes(tpl, ab);
                              updateData((prev) => ({ ...prev, nodes: [...prev.nodes, ...created] }));
                              setSelectedNodeIds(created.map((n) => n.id));
                              setTool("select");
                              setRightTab("properties");
                              toast.success(`"${tpl.name}" ditambahkan (${tpl.fontsLabel})`);
                            }}
                            className="opt-scroll-card group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition-all hover:-translate-y-0.5 hover:border-[#FF5364] hover:shadow-md dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                            title={`${tpl.name} — ${tpl.fontsLabel}`}
                          >
                            {/* Visual Mini Canvas Preview */}
                            <div
                              className="flex h-24 w-full flex-col items-center justify-center overflow-hidden px-2 py-2 text-center"
                              style={{ backgroundColor: tpl.previewBg }}
                            >
                              {kicker && kicker !== head && kicker.kind === "text" && (
                                <span
                                  className="mb-0.5 max-w-full truncate text-[8px] font-bold uppercase tracking-widest"
                                  style={{
                                    color: kicker.color === "transparent" ? "#94A3B8" : kicker.color,
                                    fontFamily: `"${kicker.fontFamily || "DM Sans"}", sans-serif`,
                                  }}
                                >
                                  {kicker.text}
                                </span>
                              )}
                              {head && (
                                <span
                                  className="max-w-full truncate px-1.5 py-0.5 leading-tight"
                                  style={{
                                    fontFamily: `"${head.fontFamily || tpl.headingFont}", sans-serif`,
                                    fontSize: head.fontSize && head.fontSize >= 80 ? 15 : 13.5,
                                    fontWeight: head.fontWeight || 700,
                                    fontStyle: head.fontStyle || "normal",
                                    color: head.color === "transparent" ? "#FFFFFF" : head.color,
                                    backgroundColor: hasHighlightBox ? head.textBgColor : undefined,
                                    borderRadius: hasHighlightBox ? 4 : undefined,
                                    WebkitTextStroke:
                                      head.textOutlineWidth && head.textOutlineColor ? `0.7px ${head.textOutlineColor}` : undefined,
                                  }}
                                >
                                  {(head.text || tpl.name).split("\n")[0]}
                                </span>
                              )}
                              {sub && sub !== head && sub.kind === "text" && (
                                <span
                                  className="mt-0.5 max-w-full truncate text-[9px] opacity-85"
                                  style={{
                                    fontFamily: `"${sub.fontFamily || tpl.bodyFont}", sans-serif`,
                                    fontStyle: sub.fontStyle || "normal",
                                    color: tpl.darkPreview ? "#CBD5E1" : "#475569",
                                  }}
                                >
                                  {sub.text}
                                </span>
                              )}
                            </div>

                            {/* Template Name + Font Pair Label */}
                            <div className="border-t border-slate-100 px-2.5 py-2 dark:border-slate-800">
                              <div className="truncate text-[11.5px] font-bold text-slate-900 group-hover:text-[#FF5364] dark:text-white">
                                {tpl.name}
                              </div>
                              <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                                {tpl.fontsLabel}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {filteredTypographyPairings.length > pairingLimit && (
                    <button
                      type="button"
                      onClick={() => setPairingLimit((v) => v + 60)}
                      className="flex h-10 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                    >
                      Muat Lebih Banyak ({filteredTypographyPairings.length - pairingLimit} tersisa)
                    </button>
                  )}
                </div>
              </div>
            )}

            {railSection === "brand" && (
              <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
                <div>
                  <p className="mb-2 font-bold text-slate-900 dark:text-white">Warna Brand Kit</p>
                  <div className="grid grid-cols-3 gap-2">
                    {brandKit.colors.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          if (primaryNode) {
                            updateSelectedNodes({ fill: { ...primaryNode.fill, type: "solid", color: c.hex } });
                          } else if (activeArtboard) {
                            updateData((prev) => ({
                              ...prev,
                              artboards: prev.artboards.map((ab) =>
                                ab.id === activeArtboard.id ? { ...ab, background: { type: "solid", color: c.hex } } : ab
                              ),
                            }));
                          }
                          pushRecentColor(c.hex);
                        }}
                        className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 p-1.5 hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                      >
                        <span className="h-7 w-full rounded-lg border border-black/10" style={{ backgroundColor: c.hex }} />
                        <span className="w-full truncate text-center text-[10px] font-medium">{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 font-bold text-slate-900 dark:text-white">Logo Brand</p>
                  <div className="space-y-2">
                    {brandKit.logos.map((lg) => (
                      <button
                        key={lg.id}
                        type="button"
                        onClick={() =>
                          addNodeToActiveArtboard("image", {
                            name: lg.name,
                            src: lg.url,
                            originalSrc: lg.url,
                            width: 260,
                            height: 96,
                            imageFit: "contain",
                          })
                        }
                        className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 p-2 hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                      >
                        <img src={lg.url} alt={lg.name} className="h-8 w-8 rounded bg-slate-100 p-1 object-contain" />
                        <span className="truncate font-semibold">{lg.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {railSection === "uploads" && (
              <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
                >
                  <Upload size={14} />
                  <span>Unggah Foto / Aset</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  {assets
                    .filter((a) => a.type === "image" || a.type === "vector")
                    .map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => insertPhotoToArtboard(asset.url, asset.name)}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left hover:border-[#FF5364] dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                      >
                        <img src={asset.url} alt={asset.name} className="h-20 w-full object-cover" />
                        <div className="truncate px-2 py-1 text-[10px] font-medium">{asset.name}</div>
                      </button>
                    ))}
                </div>
              </div>
            )}

            {railSection === "projects" && (
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">Daftar Artboard</span>
                  <button
                    type="button"
                    onClick={() => handleAddArtboard()}
                    className="text-[11px] font-bold text-[#FF5364] hover:underline cursor-pointer"
                  >
                    + Tambah
                  </button>
                </div>
                {data.artboards.map((ab, idx) => (
                  <button
                    key={ab.id}
                    type="button"
                    onClick={() => {
                      setActiveArtboardId(ab.id);
                      fitToScreen(ab);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left cursor-pointer ${
                      ab.id === activeArtboardId
                        ? "border-[#FF5364] bg-[#FF5364]/8 text-[#FF5364]"
                        : "border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    <span className="font-semibold">
                      {idx + 1}. {ab.name}
                    </span>
                    <span className="font-mono text-[10px] opacity-75">
                      {ab.width}×{ab.height}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {railSection === "apps" && (
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
                <p className="font-bold text-slate-900 dark:text-white">Alat Foto &amp; Studio Pintar</p>
                {[
                  { title: "Basic Image Adjustments", desc: "Exposure, Kontras, Vibrance, Temp, Detail", act: () => { setRightTab("adjust"); setAdjustMode("basic"); } },
                  { title: "Professional Color Correction", desc: "Curves RGB, Levels, Color Balance, 9-Band HSL", act: () => { setRightTab("adjust"); setAdjustMode("professional"); } },
                  { title: "Retouching & Healing Brushes", desc: "Spot Healing, Clone Stamp, Dodge/Burn, Liquify", act: () => { setRightTab("adjust"); setAdjustMode("retouching"); } },
                  { title: "Before / After Wipe Compare", desc: "Bandingkan foto sebelum & sesudah edit", act: () => { setRightTab("adjust"); setCompareSplit(true); } },
                  { title: "AI Tools Studio", desc: aiStatus.configured ? "Siap digunakan" : "Butuh integrasi layanan AI", act: () => setRightTab("retouch") },
                ].map((app) => (
                  <button
                    key={app.title}
                    type="button"
                    onClick={app.act}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">{app.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{app.desc}</div>
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        {/* Hidden Shared Image Uploader */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.svg"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const uploaded = await onUploadAsset(f);
            if (uploaded?.url) {
              insertPhotoToArtboard(uploaded.url, uploaded.name);
            }
          }}
        />

        {/* 3. CENTRAL INFINITE WORKSPACE */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Top Canvas Toolbar Strip (Matches image_41f8651f.png) */}
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTool("select");
                  setRetouchTool(null);
                }}
                title="Select Tool (V)"
                className={`flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer ${
                  tool === "select" && !retouchTool
                    ? "border-[#FF5364]/40 bg-[#FF5364]/10 text-[#FF5364]"
                    : "border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <MousePointer2 size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setTool("hand");
                  setRetouchTool(null);
                }}
                title="Hand Pan (H atau tahan Spasi)"
                className={`flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer ${
                  effectivePanMode
                    ? "border-[#FF5364]/40 bg-[#FF5364]/10 text-[#FF5364]"
                    : "border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <Hand size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setTool("crop");
                  setRetouchTool(null);
                }}
                title="Crop / Frame (C)"
                className={`flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer ${
                  tool === "crop"
                    ? "border-[#FF5364]/40 bg-[#FF5364]/10 text-[#FF5364]"
                    : "border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <Crop size={14} />
              </button>
              <button
                type="button"
                onClick={() => handleAddArtboard()}
                title="Tambah Artboard (F)"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Frame size={14} />
              </button>

              <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />

              <button
                type="button"
                onClick={() => setShowRulers((v) => !v)}
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                  showRulers
                    ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <Ruler size={12} />
                <span>Penggaris</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                  showGrid
                    ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <Grid size={12} />
                <span>Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setSnapEnabled((v) => !v)}
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                  snapEnabled
                    ? "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white"
                    : "text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>Snap: {snapEnabled ? "Aktif" : "Mati"}</span>
              </button>

              {tool === "pen" && (
                <div className="ml-2 flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setPenMode("crop")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      penMode === "crop" ? "bg-[#FF5364] text-white" : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                    }`}
                  >
                    Seleksi &amp; Crop Foto
                  </button>
                  <button
                    type="button"
                    onClick={() => setPenMode("vector")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      penMode === "vector" ? "bg-[#0F172A] text-white dark:bg-white dark:text-slate-900" : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                    }`}
                  >
                    Bentuk Vektor
                  </button>
                </div>
              )}

              {penDraft && (
                <div className="ml-1 flex items-center gap-2 rounded-xl bg-[#FF5364]/12 px-3 py-1 text-[11px] font-semibold text-[#FF5364]">
                  <span>{penDraft.points.length} titik</span>
                  {penMode === "crop" ? (
                    <button
                      type="button"
                      disabled={penDraft.points.length < 3}
                      onClick={() => {
                        finalizePathDraft(penDraft.artboardId, penDraft.points, true, "crop");
                        setPenDraft(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-[#FF5364] px-2 py-0.5 text-white disabled:opacity-40 cursor-pointer"
                    >
                      <Check size={11} />
                      <span>Terapkan Crop</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          finalizePathDraft(penDraft.artboardId, penDraft.points, false, "vector");
                          setPenDraft(null);
                        }}
                        className="underline cursor-pointer"
                      >
                        Selesai
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          finalizePathDraft(penDraft.artboardId, penDraft.points, true, "vector");
                          setPenDraft(null);
                        }}
                        className="underline cursor-pointer"
                      >
                        Tutup Shape
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => setPenDraft(null)} className="text-slate-500 hover:text-slate-900 cursor-pointer">
                    Batal
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {tool === "crop" && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A]/8 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] dark:bg-white/10 dark:text-white">
                  <span>Mode Crop: Drag foto untuk geser posisi</span>
                  <button type="button" onClick={() => setTool("select")} className="text-[#FF5364] underline cursor-pointer">
                    Selesai
                  </button>
                </span>
              )}
              {retouchTool && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5364]/12 px-2.5 py-1 text-[11px] font-bold text-[#FF5364]">
                  <span>Mode Kuas: {retouchTool}</span>
                  <button type="button" onClick={() => setRetouchTool(null)} className="underline cursor-pointer">
                    Keluar
                  </button>
                </span>
              )}
              {selectedNodes.length >= 2 && (
                <button
                  type="button"
                  onClick={toggleGroupSelected}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold dark:border-slate-700 cursor-pointer"
                >
                  <Group size={13} /> Grup
                </button>
              )}
              {primaryNode?.groupId && (
                <button
                  type="button"
                  onClick={toggleGroupSelected}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold dark:border-slate-700 cursor-pointer"
                >
                  <Ungroup size={13} /> Pisah Grup
                </button>
              )}
              <button
                type="button"
                onClick={() => setScrollBehavior((s) => (s === "zoom" ? "pan" : "zoom"))}
                className="hidden xl:inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-[11px] font-semibold text-slate-600 hover:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                title="Klik untuk ganti perilaku scroll mouse"
              >
                <span>Scroll: {scrollBehavior === "zoom" ? "Zoom (Spasi+Drag: Geser)" : "Geser (Ctrl+Scroll: Zoom)"}</span>
              </button>
            </div>
          </div>

          {/* Infinite Canvas Viewport */}
          <div
            ref={viewportRef}
            onPointerDown={handleViewportPointerDown}
            className={`relative flex-1 overflow-hidden select-none bg-[#ECEFF5] dark:bg-[#0B0F19] ${
              effectivePanMode ? "cursor-grab active:cursor-grabbing" : tool === "eyedropper" || tool === "pen" ? "cursor-crosshair" : "cursor-default"
            }`}
            style={{
              backgroundImage: showGrid ? "radial-gradient(circle, rgba(100,116,139,0.28) 1px, transparent 1px)" : undefined,
              backgroundSize: `${Math.max(12, Math.round(24 * zoom))}px ${Math.max(12, Math.round(24 * zoom))}px`,
              backgroundPosition: `${pan.x}px ${pan.y}px`,
            }}
          >
            {/* Precision Pixel Rulers */}
            {showRulers && (
              <>
                <div className="pointer-events-none absolute left-5 right-0 top-0 z-20 flex h-5 items-end border-b border-slate-200 bg-white/95 font-mono text-[9px] text-slate-400 dark:border-slate-800 dark:bg-[#151C2C]/95">
                  {Array.from({ length: 18 }).map((_, i) => (
                    <span key={i} className="inline-block w-24 shrink-0 border-l border-slate-200 pl-1 dark:border-slate-700">
                      {Math.round((i * 96 - pan.x) / zoom)}
                    </span>
                  ))}
                </div>
                <div className="pointer-events-none absolute bottom-0 left-0 top-5 z-20 flex w-5 flex-col border-r border-slate-200 bg-white/95 font-mono text-[9px] text-slate-400 dark:border-slate-800 dark:bg-[#151C2C]/95">
                  {Array.from({ length: 14 }).map((_, i) => (
                    <span key={i} className="flex h-20 shrink-0 items-start justify-center border-t border-slate-200 pt-0.5 dark:border-slate-700">
                      {Math.round((i * 80 - pan.y) / zoom)}
                    </span>
                  ))}
                </div>
              </>
            )}

            {/* Floating Vertical Tool Pill on Left (Spacious 36x36 buttons) */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute left-7 top-8 z-20 flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/90 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-[#151C2C]"
            >
              {[
                { id: "select", title: "Selection (V)", icon: MousePointer2, active: tool === "select" && !retouchTool, fn: () => { setTool("select"); setRetouchTool(null); } },
                { id: "crop", title: "Crop (C)", icon: Crop, active: tool === "crop", fn: () => { setTool("crop"); setRetouchTool(null); } },
                { id: "frame", title: "Tambah Artboard (F)", icon: Grid, active: false, fn: () => handleAddArtboard() },
                { id: "pen", title: "Pen Seleksi Crop / Vektor (P)", icon: PenTool, active: tool === "pen", fn: () => { setTool("pen"); setRetouchTool(null); } },
                { id: "eraser", title: "Eraser Restore (E)", icon: Eraser, active: retouchTool === "eraser", fn: () => activateRetouchFromRail("eraser") },
                { id: "clone", title: "Clone Stamp (S)", icon: Stamp, active: retouchTool === "clone", fn: () => activateRetouchFromRail("clone") },
                { id: "heal", title: "Spot Healing (J)", icon: Wand2, active: retouchTool === "heal", fn: () => activateRetouchFromRail("heal") },
                { id: "blur", title: "Blur Brush", icon: Droplet, active: retouchTool === "blur", fn: () => activateRetouchFromRail("blur") },
                { id: "brush", title: "Brush / Draw (B)", icon: Pencil, active: tool === "draw" || retouchTool === "brush", fn: () => (targetImageNode ? activateRetouchFromRail("brush") : setTool("draw")) },
                { id: "text", title: "Teks (T)", icon: Type, active: tool === "text", fn: () => { setTool("text"); setRetouchTool(null); } },
                { id: "shape", title: "Shape Persegi (R)", icon: Square, active: tool === "shape", fn: () => { setTool("shape"); setRetouchTool(null); } },
                { id: "image", title: "Sisipkan Foto", icon: ImageIcon, active: false, fn: () => fileInputRef.current?.click() },
                { id: "hand", title: "Hand Pan (H / Spasi)", icon: Hand, active: effectivePanMode, fn: () => { setTool("hand"); setRetouchTool(null); } },
                { id: "zoom", title: "Zoom (Z)", icon: ZoomIn, active: tool === "zoom", fn: () => { setTool("zoom"); setRetouchTool(null); } },
                { id: "pipette", title: "Eyedropper", icon: Pipette, active: tool === "eyedropper", fn: () => { setTool("eyedropper"); setRetouchTool(null); } },
              ].map((bt) => {
                const Icon = bt.icon;
                return (
                  <button
                    key={bt.id}
                    type="button"
                    title={bt.title}
                    onClick={bt.fn}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                      bt.active
                        ? "bg-[#FF5364]/12 text-[#FF5364]"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Icon size={17} strokeWidth={1.85} />
                  </button>
                );
              })}
            </div>

            {/* World Transform Container */}
            <div data-canvas-bg="true" className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}>
              {data.artboards.map((ab) => {
                const isActive = ab.id === activeArtboardId;
                const abNodes = data.nodes.filter((n) => n.artboardId === ab.id && !n.hidden);
                return (
                  <div key={ab.id} style={{ position: "absolute", left: ab.x, top: ab.y, width: ab.width, height: ab.height }}>
                    {/* Artboard Header Pill (Drag to reposition freely, or pan when Hand/Space active) */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setContextMenu(null);
                        setOpenMenu(null);
                        if (effectivePanMode || e.button === 1) {
                          dragRef.current = { mode: "pan", startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
                          return;
                        }
                        setActiveArtboardId(ab.id);
                        setSelectedArtboardIds([ab.id]);
                        dragRef.current = {
                          mode: "artboard-move",
                          artboardId: ab.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: ab.x,
                          origY: ab.y,
                        };
                      }}
                      className={`absolute -top-10 left-0 flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-move whitespace-nowrap shadow-xs ${
                        isActive
                          ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                          : "border border-slate-200 bg-white/95 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                      style={{ transformOrigin: "bottom left", transform: `scale(${Math.min(2.2, Math.max(0.85, 1 / zoom))})` }}
                    >
                      <Move size={11} className="opacity-70" />
                      <span>{ab.name}</span>
                      <span className="font-mono text-[11px] opacity-75 tabular-nums">
                        {ab.width} × {ab.height}
                      </span>
                    </div>

                    {/* Artboard Canvas Surface */}
                    <div
                      data-artboard-surface={ab.id}
                      onPointerDown={(e) => handleArtboardPointerDown(e, ab)}
                      className={`relative h-full w-full overflow-hidden shadow-sm transition-shadow ${
                        isActive ? "ring-2 ring-[#FF5364]" : "ring-1 ring-slate-300 dark:ring-slate-700"
                      }`}
                      style={{ background: cssFill(ab.background) }}
                    >
                      {activeSnapLines?.artboardId === ab.id && activeSnapLines.x !== undefined && (
                        <div className="pointer-events-none absolute bottom-0 top-0 z-40 w-[2px] bg-[#FF5364]" style={{ left: activeSnapLines.x }} />
                      )}
                      {activeSnapLines?.artboardId === ab.id && activeSnapLines.y !== undefined && (
                        <div className="pointer-events-none absolute left-0 right-0 z-40 h-[2px] bg-[#FF5364]" style={{ top: activeSnapLines.y }} />
                      )}

                      {abNodes.map((node) => {
                        const isSel = selectedNodeIds.includes(node.id);
                        const isEditing = editingTextId === node.id;
                        const shadowCss = node.shadowEnabled
                          ? `${node.shadowOffsetX ?? 0}px ${node.shadowOffsetY ?? 8}px ${node.shadowBlur ?? 18}px ${
                              node.shadowColor || "rgba(15,23,42,0.28)"
                            }`
                          : undefined;
                        const borderCss =
                          node.strokeWidth && node.strokeColor && !["line", "arrow", "path", "text"].includes(node.type)
                            ? `${node.strokeWidth}px ${node.strokeStyle || "solid"} ${node.strokeColor}`
                            : undefined;

                        return (
                          <div
                            key={node.id}
                            onPointerDown={(e) => handleNodePointerDown(e, node)}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (node.type === "text" && !node.locked) setEditingTextId(node.id);
                              if (node.type === "image") setRightTab("adjust");
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setSelectedNodeIds([node.id]);
                              setContextMenu({ x: e.clientX, y: e.clientY, nodeId: node.id });
                            }}
                            style={{
                              position: "absolute",
                              left: node.x,
                              top: node.y,
                              width: node.width,
                              height: node.height,
                              opacity: node.opacity ?? 1,
                              mixBlendMode: (node.blendMode === "source-over" ? "normal" : node.blendMode) as any,
                              transform: `rotate(${node.rotation || 0}deg) scale(${node.flipX ? -1 : 1}, ${node.flipY ? -1 : 1})`,
                              cursor: effectivePanMode ? "grab" : node.locked ? "not-allowed" : tool === "crop" && node.type === "image" ? "move" : retouchTool && node.type === "image" ? "crosshair" : "move",
                            }}
                            className={isSel ? "outline outline-2 outline-[#FF5364] outline-offset-1" : ""}
                          >
                            {node.type === "rect" && (
                              <div
                                className="h-full w-full"
                                style={{
                                  background: cssFill(node.fill),
                                  borderRadius: node.cornerRadius || 0,
                                  border: borderCss,
                                  boxShadow: shadowCss,
                                }}
                              />
                            )}

                            {node.type === "circle" && (
                              <div
                                className="h-full w-full rounded-full"
                                style={{
                                  background: cssFill(node.fill),
                                  border: borderCss,
                                  boxShadow: shadowCss,
                                }}
                              />
                            )}

                            {(node.type === "polygon" || node.type === "star") && (
                              <svg className="h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
                                {node.type === "polygon" ? (
                                  <polygon
                                    points={Array.from({ length: node.polygonSides || 6 })
                                      .map((_, i) => {
                                        const a = (i * 2 * Math.PI) / (node.polygonSides || 6) - Math.PI / 2;
                                        return `${50 + 48 * Math.cos(a)},${50 + 48 * Math.sin(a)}`;
                                      })
                                      .join(" ")}
                                    fill={node.fill.color}
                                    stroke={node.strokeWidth ? node.strokeColor : "none"}
                                    strokeWidth={node.strokeWidth || 0}
                                  />
                                ) : (
                                  <polygon
                                    points={Array.from({ length: 10 })
                                      .map((_, i) => {
                                        const r = i % 2 === 0 ? 48 : 21;
                                        const a = (i * Math.PI) / 5 - Math.PI / 2;
                                        return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`;
                                      })
                                      .join(" ")}
                                    fill={node.fill.color}
                                    stroke={node.strokeWidth ? node.strokeColor : "none"}
                                    strokeWidth={node.strokeWidth || 0}
                                  />
                                )}
                              </svg>
                            )}

                            {(node.type === "line" || node.type === "arrow") && (
                              <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${node.width} ${node.height}`}>
                                <line
                                  x1={0}
                                  y1={node.height / 2}
                                  x2={node.width}
                                  y2={node.height / 2}
                                  stroke={node.strokeColor || node.fill.color || "#0F172A"}
                                  strokeWidth={Math.max(2, node.strokeWidth || 4)}
                                  strokeDasharray={node.strokeStyle === "dashed" ? "12 8" : node.strokeStyle === "dotted" ? "3 6" : undefined}
                                  strokeLinecap="round"
                                />
                                {node.type === "arrow" && (
                                  <polyline
                                    points={`${node.width - 18},${node.height / 2 - 10} ${node.width},${node.height / 2} ${node.width - 18},${node.height / 2 + 10}`}
                                    fill="none"
                                    stroke={node.strokeColor || node.fill.color || "#0F172A"}
                                    strokeWidth={Math.max(2, node.strokeWidth || 4)}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                )}
                              </svg>
                            )}

                            {node.type === "path" && node.points && node.points.length >= 2 && (
                              <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${node.width} ${node.height}`}>
                                <path
                                  d={node.points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x * node.width} ${p.y * node.height}`).join(" ") + (node.closedPath ? " Z" : "")}
                                  fill={node.closedPath ? node.fill.color : "none"}
                                  stroke={node.strokeColor || node.fill.color || "#0F172A"}
                                  strokeWidth={Math.max(2, node.strokeWidth || 4)}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}

                            {node.type === "image" && (
                              <AdjustedImageNodeView
                                node={node}
                                isSelected={isSel || targetImageNode?.id === node.id}
                                retouchTool={retouchTool}
                                brushSize={brushSize}
                                brushOpacity={brushOpacity}
                                brushHardness={brushHardness}
                                brushColor={brushColor}
                                cloneSource={cloneSource}
                                onSetCloneSource={setCloneSource}
                                onCommitRetouch={(url) => updateNodeById(node.id, { retouchedSrc: url, originalSrc: node.originalSrc || node.src })}
                                compareSplit={compareSplit}
                                splitPct={splitPct}
                                onSplitPctChange={setSplitPct}
                                onHistogramUpdate={setHistogram}
                                shadowCss={shadowCss}
                                borderCss={borderCss}
                              />
                            )}

                            {node.type === "text" &&
                              (isEditing ? (
                                <textarea
                                  autoFocus
                                  value={node.text || ""}
                                  onChange={(e) => updateSelectedNodes({ text: e.target.value })}
                                  onBlur={() => setEditingTextId(null)}
                                  className="h-full w-full resize-none bg-transparent outline-none"
                                  style={{
                                    fontFamily: `"${node.fontFamily || "DM Sans"}", sans-serif`,
                                    fontSize: node.fontSize || 48,
                                    fontWeight: node.fontWeight || 700,
                                    fontStyle: node.fontStyle || "normal",
                                    color: node.fill.color || "#0F172A",
                                    textAlign: node.textAlign || "left",
                                    lineHeight: node.lineHeight || 1.25,
                                    letterSpacing: `${node.letterSpacing || 0}px`,
                                  }}
                                />
                              ) : node.textCurve && Math.abs(node.textCurve) > 4 ? (
                                <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${node.width} ${node.height}`}>
                                  <defs>
                                    <path
                                      id={`curve_${node.id}`}
                                      d={`M 10 ${node.height * 0.65} Q ${node.width / 2} ${node.height * 0.65 - node.textCurve * 2} ${node.width - 10} ${node.height * 0.65}`}
                                    />
                                  </defs>
                                  <text
                                    fill={node.fill.color || "#0F172A"}
                                    fontFamily={`"${node.fontFamily || "DM Sans"}", sans-serif`}
                                    fontSize={node.fontSize || 36}
                                    fontWeight={node.fontWeight || 700}
                                    letterSpacing={node.letterSpacing || 0}
                                  >
                                    <textPath href={`#curve_${node.id}`} startOffset="50%" textAnchor="middle">
                                      {applyTextCase(node.text || "", node.textTransform)}
                                    </textPath>
                                  </text>
                                </svg>
                              ) : (
                                <div
                                  className="h-full w-full whitespace-pre-wrap break-words"
                                  style={{
                                    fontFamily: `"${node.fontFamily || "DM Sans"}", sans-serif`,
                                    fontSize: node.fontSize || 48,
                                    fontWeight: node.fontWeight || 700,
                                    fontStyle: node.fontStyle || "normal",
                                    color: node.fill.color || "#0F172A",
                                    textAlign: node.textAlign || "left",
                                    lineHeight: node.lineHeight || 1.25,
                                    letterSpacing: `${node.letterSpacing || 0}px`,
                                    backgroundColor: node.textBgColor && node.textBgColor !== "transparent" ? node.textBgColor : undefined,
                                    padding: node.textBgColor && node.textBgColor !== "transparent" ? "4px 8px" : undefined,
                                    borderRadius: node.textBgColor && node.textBgColor !== "transparent" ? 8 : undefined,
                                    WebkitTextStroke:
                                      node.textOutlineWidth && node.textOutlineColor ? `${node.textOutlineWidth}px ${node.textOutlineColor}` : undefined,
                                    textShadow: shadowCss,
                                  }}
                                >
                                  {applyTextCase(node.text || "", node.textTransform)}
                                </div>
                              ))}

                            {/* Generous & Friendly Resize + Rotate Handles */}
                            {isSel && selectedNodeIds.length === 1 && !node.locked && !isEditing && !retouchTool && (
                              <>
                                {["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((h) => {
                                  const sz = Math.max(13, Math.round(13 / zoom));
                                  const pos: React.CSSProperties = {
                                    position: "absolute",
                                    width: sz,
                                    height: sz,
                                    transform: "translate(-50%, -50%)",
                                    left: h.includes("w") ? "0%" : h.includes("e") ? "100%" : "50%",
                                    top: h.includes("n") ? "0%" : h.includes("s") ? "100%" : "50%",
                                    cursor: `${h}-resize`,
                                  };
                                  return (
                                    <div
                                      key={h}
                                      style={pos}
                                      onPointerDown={(e) => {
                                        e.stopPropagation();
                                        dragRef.current = {
                                          mode: "node-resize",
                                          nodeId: node.id,
                                          handle: h,
                                          startX: e.clientX,
                                          startY: e.clientY,
                                          origX: node.x,
                                          origY: node.y,
                                          origW: node.width,
                                          origH: node.height,
                                        };
                                      }}
                                      className="rounded-sm border-2 border-[#FF5364] bg-white shadow-sm"
                                    />
                                  );
                                })}
                                {/* Rotate Handle with stem */}
                                <div
                                  style={{
                                    position: "absolute",
                                    left: "50%",
                                    top: -18 / zoom,
                                    width: Math.max(2, 2 / zoom),
                                    height: 18 / zoom,
                                    transform: "translateX(-50%)",
                                    backgroundColor: "#FF5364",
                                  }}
                                  className="pointer-events-none"
                                />
                                <div
                                  style={{
                                    position: "absolute",
                                    left: "50%",
                                    top: -32 / zoom,
                                    width: Math.max(15, 15 / zoom),
                                    height: Math.max(15, 15 / zoom),
                                    transform: "translate(-50%, -50%)",
                                  }}
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    const parentRect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
                                    dragRef.current = {
                                      mode: "node-rotate",
                                      nodeId: node.id,
                                      centerX: parentRect.left + parentRect.width / 2,
                                      centerY: parentRect.top + parentRect.height / 2,
                                    };
                                  }}
                                  className="rounded-full border-2 border-[#0F172A] bg-[#FF5364] cursor-grab shadow-sm"
                                  title="Putar Objek (Tahan Shift untuk snap 15°)"
                                />
                              </>
                            )}
                          </div>
                        );
                      })}

                      {penDraft?.artboardId === ab.id && penDraft.points.length > 0 && (
                        <svg className="pointer-events-none absolute inset-0 h-full w-full">
                          <polyline
                            points={penDraft.points.map((p) => `${p.x},${p.y}`).join(" ")}
                            fill="none"
                            stroke="#FF5364"
                            strokeWidth={3}
                            strokeDasharray="6 4"
                          />
                          {penDraft.points.map((p, idx) => (
                            <circle key={idx} cx={p.x} cy={p.y} r={5} fill="#FFFFFF" stroke="#FF5364" strokeWidth={2} />
                          ))}
                        </svg>
                      )}
                      {drawDraft?.artboardId === ab.id && drawDraft.points.length > 1 && (
                        <svg className="pointer-events-none absolute inset-0 h-full w-full">
                          <polyline
                            points={drawDraft.points.map((p) => `${p.x},${p.y}`).join(" ")}
                            fill="none"
                            stroke="#0F172A"
                            strokeWidth={5}
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                    </div>

                    {/* Floating Photo Quick-AI & Mask Action Bar (Outside overflow-hidden surface) */}
                    {targetImageNode && targetImageNode.artboardId === ab.id && !retouchTool && !penDraft && (
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        className="absolute z-30 flex items-center gap-1.5 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-xl backdrop-blur-xs dark:border-slate-700 dark:bg-[#151C2C]/95 whitespace-nowrap"
                        style={{
                          left: Math.max(8, targetImageNode.x + targetImageNode.width / 2),
                          top: Math.max(12, targetImageNode.y + 12),
                          transformOrigin: "top center",
                          transform: `translate(-50%, 0) scale(${Math.min(1.85, Math.max(0.85, 1 / zoom))})`,
                        }}
                      >
                        <button
                          type="button"
                          disabled={Boolean(aiBusy)}
                          onClick={() => handleAiRemoveBg(34)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#FF5364] px-3 text-xs font-bold text-white hover:bg-[#F04456] disabled:opacity-50 cursor-pointer"
                        >
                          <Scissors size={13} />
                          <span>{aiBusy === "remove_bg" ? "Memproses..." : "Hapus Background"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(aiBusy)}
                          onClick={() => {
                            setRightTab("retouch");
                            handleAiExpand("4:5");
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-[#FF5364] hover:text-[#FF5364] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
                        >
                          <Expand size={13} />
                          <span>{aiBusy === "expand" ? "Memperluas..." : "Expand Gambar"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPenMode("crop");
                            setTool("pen");
                            setRetouchTool(null);
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
                        >
                          <PenTool size={13} />
                          <span>Crop Pen</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompareSplit((v) => !v)}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                            compareSplit
                              ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]"
                              : "border-slate-200 bg-white text-slate-700 hover:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          }`}
                        >
                          <Columns2 size={13} />
                          <span>Before/After</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* BOTTOM ARTBOARD NAVIGATION BAR (Matches image_41f8651f.png) */}
          <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1">
              <button
                type="button"
                onClick={() => handleAddArtboard()}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 hover:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
              >
                <Plus size={14} />
                <span>Artboard</span>
              </button>

              {data.artboards.map((ab, idx) => {
                const isActive = ab.id === activeArtboardId;
                return (
                  <button
                    key={ab.id}
                    type="button"
                    onClick={(e) => {
                      setActiveArtboardId(ab.id);
                      if (e.shiftKey) {
                        setSelectedArtboardIds((prev) =>
                          prev.includes(ab.id) ? (prev.length > 1 ? prev.filter((x) => x !== ab.id) : prev) : [...prev, ab.id]
                        );
                      } else {
                        setSelectedArtboardIds([ab.id]);
                      }
                      setSelectedNodeIds([]);
                      fitToScreen(ab);
                    }}
                    className={`relative flex h-10 w-12 shrink-0 flex-col items-start justify-between rounded-lg border p-1.5 text-[10px] font-bold transition-all cursor-pointer ${
                      isActive
                        ? "border-2 border-[#FF5364] bg-white text-[#0F172A] shadow-xs dark:bg-slate-900 dark:text-white"
                        : "border-slate-200 bg-slate-50/70 text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400"
                    }`}
                    title={`${ab.name} (${ab.width}×${ab.height})`}
                  >
                    <span>{idx + 1}</span>
                    <span className="h-1.5 w-full rounded-xs opacity-60" style={{ background: cssFill(ab.background) }} />
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => handleAddArtboard()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-500 hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-700 cursor-pointer"
                title="Tambah Artboard Baru"
              >
                <Plus size={15} />
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <AppSelect
                value={
                  ARTBOARD_PRESETS.find((p) => p.width === activeArtboard?.width && p.height === activeArtboard?.height)?.id || "custom"
                }
                onValueChange={(pid) => {
                  const p = ARTBOARD_PRESETS.find((x) => x.id === pid);
                  if (!p || !activeArtboard || pid === "custom") return;
                  updateData((prev) => ({
                    ...prev,
                    artboards: prev.artboards.map((a) =>
                      a.id === activeArtboard.id ? { ...a, width: p.width, height: p.height } : a
                    ),
                  }));
                }}
                options={ARTBOARD_PRESETS.map((p) => ({ value: p.id, label: `${p.name} (${p.width} × ${p.height})` }))}
                className="h-9 w-56 text-xs"
              />
            </div>
          </div>
        </div>

        {/* 4. RIGHT UNIFIED PROPERTIES + PHOTO STUDIO INSPECTOR (Spacious 352px Docked Panel) */}
        <aside className="flex w-[352px] shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
          {/* 5 Top Icon+Label Tabs */}
          <div className="grid grid-cols-5 border-b border-slate-200 px-2 dark:border-slate-800">
            {(
              [
                { id: "properties", label: "Properti", icon: LayoutGrid },
                { id: "adjust", label: "Adjust", icon: Sliders },
                { id: "effects", label: "Efek", icon: Sparkles },
                { id: "retouch", label: "Retouch", icon: Wand2 },
                { id: "layers", label: "Layer", icon: Layers },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = rightTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightTab(tab.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 py-3 text-xs font-semibold transition-colors cursor-pointer ${
                    active ? "text-[#FF5364]" : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <Icon size={16} />
                  <span>{tab.label}</span>
                  {active && <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-[#FF5364]" />}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[13px]">
            {/* TAB: ADJUST (Basic | Professional | Retouching) */}
            {rightTab === "adjust" && (
              <AdjustTabInspector
                imageNode={targetImageNode}
                availableImages={activeArtboardImages}
                onSelectImageNode={(id) => setSelectedNodeIds([id])}
                onUpdateImageNode={(patch) => targetImageNode && updateNodeById(targetImageNode.id, patch)}
                onUploadPhotoToArtboard={() => fileInputRef.current?.click()}
                onInsertSamplePhoto={(v) => insertPhotoToArtboard(createSampleStudioPhotoDataUrl(v || "editorial"), "Contoh Foto Studio")}
                histogram={histogram}
                compareSplit={compareSplit}
                onToggleCompareSplit={() => setCompareSplit((v) => !v)}
                splitPct={splitPct}
                onSplitPctChange={setSplitPct}
                adjustMode={adjustMode}
                onAdjustModeChange={setAdjustMode}
                activeRetouchTool={retouchTool}
                onActivateRetouchTool={(rt) => {
                  setRetouchTool(rt);
                  if (rt && targetImageNode) setSelectedNodeIds([targetImageNode.id]);
                }}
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
                onRunAiRemoveBg={handleAiRemoveBg}
                onRunAiExpand={handleAiExpand}
                aiBusy={aiBusy}
              />
            )}

            {/* TAB: EFEK */}
            {rightTab === "effects" && (
              <EffectsTabInspector
                selectedNode={primaryNode || targetImageNode}
                onUpdateNode={(patch) => {
                  const target = primaryNode || targetImageNode;
                  if (target) updateNodeById(target.id, patch);
                }}
              />
            )}

            {/* TAB: RETOUCH */}
            {rightTab === "retouch" && (
              <RetouchTabInspector
                imageNode={targetImageNode}
                availableImages={activeArtboardImages}
                onSelectImageNode={(id) => setSelectedNodeIds([id])}
                onUpdateImageNode={(patch) => targetImageNode && updateNodeById(targetImageNode.id, patch)}
                onUploadPhotoToArtboard={() => fileInputRef.current?.click()}
                onInsertSamplePhoto={(v) => insertPhotoToArtboard(createSampleStudioPhotoDataUrl(v || "editorial"), "Contoh Foto Studio")}
                histogram={histogram}
                compareSplit={compareSplit}
                onToggleCompareSplit={() => setCompareSplit((v) => !v)}
                splitPct={splitPct}
                onSplitPctChange={setSplitPct}
                activeRetouchTool={retouchTool}
                onActivateRetouchTool={(rt) => {
                  setRetouchTool(rt);
                  if (rt && targetImageNode) setSelectedNodeIds([targetImageNode.id]);
                }}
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
                onRunAiRemoveBg={handleAiRemoveBg}
                onRunAiExpand={handleAiExpand}
                aiBusy={aiBusy}
              />
            )}

            {/* TAB: LAYER */}
            {rightTab === "layers" && (
              <div className="space-y-3">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={layerSearch}
                    onChange={(e) => setLayerSearch(e.target.value)}
                    placeholder="Cari layer..."
                    className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2 text-xs text-slate-800 outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                {data.artboards.map((ab) => {
                  const abNodes = filteredLayers.filter((n) => n.artboardId === ab.id);
                  return (
                    <div key={ab.id} className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveArtboardId(ab.id);
                          setSelectedNodeIds([]);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                          activeArtboardId === ab.id
                            ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        <span className="truncate">{ab.name}</span>
                        <span className="font-mono text-[10px] opacity-75">{abNodes.length}</span>
                      </button>
                      {abNodes.map((nd) => {
                        const sel = selectedNodeIds.includes(nd.id);
                        return (
                          <div
                            key={nd.id}
                            onClick={() => {
                              setActiveArtboardId(ab.id);
                              setSelectedNodeIds([nd.id]);
                            }}
                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer ${
                              sel
                                ? "border-[#FF5364] bg-[#FF5364]/8 text-[#FF5364] font-semibold"
                                : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300"
                            }`}
                          >
                            <span className="flex-1 truncate">{nd.name}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateNodeById(nd.id, { locked: !nd.locked });
                              }}
                              className="opacity-60 hover:opacity-100 cursor-pointer"
                            >
                              {nd.locked ? <Lock size={12} /> : <Unlock size={12} />}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateNodeById(nd.id, { hidden: !nd.hidden });
                              }}
                              className="opacity-60 hover:opacity-100 cursor-pointer"
                            >
                              {nd.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB: PROPERTI */}
            {rightTab === "properties" &&
              (primaryNode ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white capitalize">
                      Properti · {primaryNode.type}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={duplicateSelectedNodes}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                        title="Duplikat (Ctrl+D)"
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={deleteSelectedNodes}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50 dark:border-rose-900/50 cursor-pointer"
                        title="Hapus"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Alignment & Distribute */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      {[
                        { id: "left", icon: AlignLeft, t: "Rata Kiri" },
                        { id: "centerH", icon: AlignHorizontalJustifyCenter, t: "Tengah H" },
                        { id: "right", icon: AlignRight, t: "Rata Kanan" },
                        { id: "top", icon: ArrowUpToLine, t: "Rata Atas" },
                        { id: "centerV", icon: AlignVerticalJustifyCenter, t: "Tengah V" },
                        { id: "bottom", icon: ArrowDownToLine, t: "Rata Bawah" },
                      ].map((al) => {
                        const Icon = al.icon;
                        return (
                          <button
                            key={al.id}
                            type="button"
                            onClick={() => alignSelected(al.id as any)}
                            title={al.t}
                            className="flex h-7 flex-1 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-[#FF5364] hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                          >
                            <Icon size={13} />
                          </button>
                        );
                      })}
                    </div>
                    {selectedNodes.length >= 3 && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => distributeSelected("h")}
                          className="flex h-7 items-center justify-center gap-1 rounded-lg border border-slate-200 text-[11px] font-medium dark:border-slate-700 cursor-pointer"
                        >
                          <AlignHorizontalSpaceAround size={12} /> Distribusi H
                        </button>
                        <button
                          type="button"
                          onClick={() => distributeSelected("v")}
                          className="flex h-7 items-center justify-center gap-1 rounded-lg border border-slate-200 text-[11px] font-medium dark:border-slate-700 cursor-pointer"
                        >
                          <AlignVerticalSpaceAround size={12} /> Distribusi V
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Quick shortcut to Adjust when image selected */}
                  {primaryNode.type === "image" && (
                    <button
                      type="button"
                      onClick={() => setRightTab("adjust")}
                      className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
                    >
                      <Sliders size={13} />
                      <span>Edit Foto &amp; Penyesuaian Warna</span>
                    </button>
                  )}

                  {/* Transform X/Y/W/H/Rot/Flip */}
                  <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Transformasi</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { k: "x", label: "X", val: primaryNode.x },
                        { k: "y", label: "Y", val: primaryNode.y },
                        { k: "width", label: "W", val: primaryNode.width },
                        { k: "height", label: "H", val: primaryNode.height },
                      ].map((f) => (
                        <label
                          key={f.k}
                          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
                        >
                          <span className="text-[10px] font-bold text-slate-400">{f.label}</span>
                          <input
                            type="number"
                            value={Math.round(f.val)}
                            onChange={(e) => updateSelectedNodes({ [f.k]: Number(e.target.value) || 0 } as any)}
                            className="w-full bg-transparent text-right font-mono text-xs text-slate-800 outline-none tabular-nums dark:text-white"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                        <span className="text-[10px] font-bold text-slate-400">Rot°</span>
                        <input
                          type="number"
                          value={Math.round(primaryNode.rotation || 0)}
                          onChange={(e) => updateSelectedNodes({ rotation: Number(e.target.value) || 0 })}
                          className="w-full bg-transparent text-right font-mono text-xs text-slate-800 outline-none tabular-nums dark:text-white"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => updateSelectedNodes((n) => ({ flipX: !n.flipX }))}
                        className={`flex h-8 w-9 items-center justify-center rounded-lg border cursor-pointer ${
                          primaryNode.flipX ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]" : "border-slate-200 dark:border-slate-700"
                        }`}
                        title="Flip Horizontal"
                      >
                        <FlipHorizontal2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedNodes((n) => ({ flipY: !n.flipY }))}
                        className={`flex h-8 w-9 items-center justify-center rounded-lg border cursor-pointer ${
                          primaryNode.flipY ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]" : "border-slate-200 dark:border-slate-700"
                        }`}
                        title="Flip Vertical"
                      >
                        <FlipVertical2 size={13} />
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      <button type="button" onClick={() => moveZOrder("front")} className="flex h-7 items-center justify-center rounded-lg border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer" title="Bring to Front"><ArrowUpToLine size={12} /></button>
                      <button type="button" onClick={() => moveZOrder("forward")} className="flex h-7 items-center justify-center rounded-lg border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer" title="Bring Forward"><ArrowUp size={12} /></button>
                      <button type="button" onClick={() => moveZOrder("backward")} className="flex h-7 items-center justify-center rounded-lg border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer" title="Send Backward"><ArrowDown size={12} /></button>
                      <button type="button" onClick={() => moveZOrder("back")} className="flex h-7 items-center justify-center rounded-lg border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer" title="Send to Back"><ArrowDownToLine size={12} /></button>
                    </div>

                    {(primaryNode.type === "rect" || primaryNode.type === "image") && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-slate-500">
                          <span>Radius Sudut</span>
                          <span className="font-mono tabular-nums">{primaryNode.cornerRadius || 0}px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={240}
                          value={primaryNode.cornerRadius || 0}
                          onChange={(e) => updateSelectedNodes({ cornerRadius: Number(e.target.value) })}
                          className="w-full accent-[#FF5364]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Fill & Color System */}
                  {primaryNode.type !== "image" && (
                    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Warna &amp; Fill</p>
                        <AppSelect
                          value={primaryNode.fill.type}
                          onValueChange={(v) =>
                            updateSelectedNodes({
                              fill: {
                                ...primaryNode.fill,
                                type: v as FillStyle["type"],
                                gradientFrom: primaryNode.fill.gradientFrom || primaryNode.fill.color,
                                gradientTo: primaryNode.fill.gradientTo || "#FF5364",
                                gradientAngle: primaryNode.fill.gradientAngle ?? 135,
                              },
                            })
                          }
                          options={[
                            { value: "solid", label: "Solid" },
                            { value: "linear", label: "Linear Gradient" },
                            { value: "radial", label: "Radial Gradient" },
                          ]}
                          className="h-7 w-32 text-[11px]"
                        />
                      </div>

                      {primaryNode.fill.type === "solid" ? (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={primaryNode.fill.color || "#0F172A"}
                              onChange={(e) => {
                                updateSelectedNodes({ fill: { ...primaryNode.fill, color: e.target.value } });
                                pushRecentColor(e.target.value);
                              }}
                              className="h-8 w-10 cursor-pointer rounded border border-slate-200 dark:border-slate-700"
                            />
                            <input
                              value={primaryNode.fill.color || "#0F172A"}
                              onChange={(e) => updateSelectedNodes({ fill: { ...primaryNode.fill, color: e.target.value } })}
                              className="h-8 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => setColorModel((m) => (m === "HEX" ? "RGB" : m === "RGB" ? "HSL" : "HEX"))}
                              className="h-8 rounded-lg border border-slate-200 px-2 text-[10px] font-bold dark:border-slate-700 cursor-pointer"
                            >
                              {colorModel}
                            </button>
                          </div>
                          <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                            {colorModel === "RGB"
                              ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
                              : colorModel === "HSL"
                                ? `hsl(${hsl.h}°, ${hsl.s}%, ${hsl.l}%)`
                                : primaryColorHex.toUpperCase()}
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                            <input
                              type="color"
                              value={primaryNode.fill.gradientFrom || "#0F172A"}
                              onChange={(e) => updateSelectedNodes({ fill: { ...primaryNode.fill, gradientFrom: e.target.value } })}
                              className="h-5 w-6 cursor-pointer"
                            />
                            <span className="text-[10px] text-slate-500">Mulai</span>
                          </label>
                          <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                            <input
                              type="color"
                              value={primaryNode.fill.gradientTo || "#FF5364"}
                              onChange={(e) => updateSelectedNodes({ fill: { ...primaryNode.fill, gradientTo: e.target.value } })}
                              className="h-5 w-6 cursor-pointer"
                            />
                            <span className="text-[10px] text-slate-500">Akhir</span>
                          </label>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {[...brandKit.colors.map((c) => c.hex), ...(data.recentColors || [])]
                          .filter((v, i, a) => a.indexOf(v) === i)
                          .slice(0, 10)
                          .map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => updateSelectedNodes({ fill: { ...primaryNode.fill, type: "solid", color: hex } })}
                              className="h-5 w-5 rounded border border-black/15 cursor-pointer"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Typography Controls */}
                  {primaryNode.type === "text" && (
                    <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tipografi Lanjutan</p>
                      <textarea
                        rows={2}
                        value={primaryNode.text || ""}
                        onChange={(e) => updateSelectedNodes({ text: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900"
                      />
                      <AppSelect
                        value={primaryNode.fontFamily || "DM Sans"}
                        onValueChange={(v) => updateSelectedNodes({ fontFamily: v })}
                        options={STUDIO_FONTS.map((f) => ({ value: f, label: f }))}
                        className="h-8 w-full text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
                          <span className="text-[10px] text-slate-400">Size</span>
                          <input
                            type="number"
                            value={primaryNode.fontSize || 48}
                            onChange={(e) => updateSelectedNodes({ fontSize: Math.max(8, Number(e.target.value) || 12) })}
                            className="w-full bg-transparent text-right font-mono text-xs outline-none tabular-nums"
                          />
                        </label>
                        <AppSelect
                          value={String(primaryNode.fontWeight || 700)}
                          onValueChange={(v) => updateSelectedNodes({ fontWeight: Number(v) })}
                          options={[
                            { value: "400", label: "Regular" },
                            { value: "500", label: "Medium" },
                            { value: "600", label: "SemiBold" },
                            { value: "700", label: "Bold" },
                            { value: "800", label: "ExtraBold" },
                          ]}
                          className="h-8 w-full text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(["left", "center", "right"] as const).map((al) => (
                          <button
                            key={al}
                            type="button"
                            onClick={() => updateSelectedNodes({ textAlign: al })}
                            className={`flex h-7 flex-1 items-center justify-center rounded-md border cursor-pointer ${
                              (primaryNode.textAlign || "left") === al
                                ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]"
                                : "border-slate-200 dark:border-slate-700"
                            }`}
                          >
                            {al === "left" ? <AlignLeft size={12} /> : al === "center" ? <AlignCenter size={12} /> : <AlignRight size={12} />}
                          </button>
                        ))}
                        <AppSelect
                          value={primaryNode.textTransform || "none"}
                          onValueChange={(v) => updateSelectedNodes({ textTransform: v as any })}
                          options={[
                            { value: "none", label: "Aa" },
                            { value: "uppercase", label: "AA" },
                            { value: "lowercase", label: "aa" },
                            { value: "capitalize", label: "Cap" },
                          ]}
                          className="h-7 w-20 text-[11px]"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-slate-500">
                          <span>Teks Melengkung (Arc)</span>
                          <span className="font-mono">{primaryNode.textCurve || 0}</span>
                        </div>
                        <input
                          type="range"
                          min={-100}
                          max={100}
                          value={primaryNode.textCurve || 0}
                          onChange={(e) => updateSelectedNodes({ textCurve: Number(e.target.value) })}
                          className="w-full accent-[#FF5364]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : activeArtboard ? (
                /* ARTBOARD PROPERTIES */
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Nama Artboard</label>
                    <input
                      value={activeArtboard.name}
                      onChange={(e) =>
                        updateData((prev) => ({
                          ...prev,
                          artboards: prev.artboards.map((a) => (a.id === activeArtboard.id ? { ...a, name: e.target.value } : a)),
                        }))
                      }
                      className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                      <span className="text-[10px] font-bold text-slate-400">W</span>
                      <input
                        type="number"
                        value={activeArtboard.width}
                        onChange={(e) =>
                          updateData((prev) => ({
                            ...prev,
                            artboards: prev.artboards.map((a) =>
                              a.id === activeArtboard.id ? { ...a, width: Math.max(100, Number(e.target.value) || 100) } : a
                            ),
                          }))
                        }
                        className="w-full bg-transparent text-right font-mono text-xs outline-none tabular-nums"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                      <span className="text-[10px] font-bold text-slate-400">H</span>
                      <input
                        type="number"
                        value={activeArtboard.height}
                        onChange={(e) =>
                          updateData((prev) => ({
                            ...prev,
                            artboards: prev.artboards.map((a) =>
                              a.id === activeArtboard.id ? { ...a, height: Math.max(100, Number(e.target.value) || 100) } : a
                            ),
                          }))
                        }
                        className="w-full bg-transparent text-right font-mono text-xs outline-none tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Latar Artboard</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={activeArtboard.background.color || "#FFFFFF"}
                        onChange={(e) =>
                          updateData((prev) => ({
                            ...prev,
                            artboards: prev.artboards.map((a) =>
                              a.id === activeArtboard.id
                                ? { ...a, background: { ...a.background, type: "solid", color: e.target.value } }
                                : a
                            ),
                          }))
                        }
                        className="h-8 w-10 cursor-pointer rounded border border-slate-200 dark:border-slate-700"
                      />
                      <input
                        value={activeArtboard.background.color || "#FFFFFF"}
                        onChange={(e) =>
                          updateData((prev) => ({
                            ...prev,
                            artboards: prev.artboards.map((a) =>
                              a.id === activeArtboard.id
                                ? { ...a, background: { ...a.background, type: "solid", color: e.target.value } }
                                : a
                            ),
                          }))
                        }
                        className="h-8 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => handleReorderArtboard(activeArtboard.id, -1)}
                      className="h-8 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 cursor-pointer"
                    >
                      Geser Kiri
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReorderArtboard(activeArtboard.id, 1)}
                      className="h-8 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 cursor-pointer"
                    >
                      Geser Kanan
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateArtboard(activeArtboard.id)}
                      className="flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 cursor-pointer"
                    >
                      <Copy size={12} /> Duplikat
                    </button>
                    <button
                      type="button"
                      disabled={data.artboards.length <= 1}
                      onClick={() => handleDeleteArtboard(activeArtboard.id)}
                      className="flex h-8 items-center justify-center gap-1 rounded-lg border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-900/50 cursor-pointer"
                    >
                      <Trash2 size={12} /> Hapus
                    </button>
                  </div>
                </div>
              ) : null)}
          </div>
        </aside>
      </div>

      {/* RIGHT-CLICK CONTEXT MENU */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-44 rounded-xl border border-slate-200 bg-white p-1.5 text-xs shadow-xl dark:border-slate-700 dark:bg-[#151C2C]"
          onClick={() => setContextMenu(null)}
        >
          <button type="button" onClick={duplicateSelectedNodes} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <Copy size={12} /> Duplikat
          </button>
          <button type="button" onClick={() => moveZOrder("front")} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <ArrowUpToLine size={12} /> Bawa ke Depan
          </button>
          <button type="button" onClick={() => moveZOrder("back")} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <ArrowDownToLine size={12} /> Kirim ke Belakang
          </button>
          <button type="button" onClick={deleteSelectedNodes} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer">
            <Trash2 size={12} /> Hapus Objek
          </button>
        </div>
      )}

      {/* PREVIEW MODAL (100% Pixel-Accurate Canvas Composite + Artboard Switching) */}
      {previewOpen && activeArtboard && (
        <PreviewArtboardModal
          artboards={data.artboards}
          activeArtboard={activeArtboard}
          nodes={data.nodes}
          onSelectArtboard={(id) => {
            setActiveArtboardId(id);
            setSelectedArtboardIds([id]);
          }}
          onClose={() => {
            setPreviewOpen(false);
            setPreviewDataUrl(null);
          }}
          previewDataUrl={previewDataUrl}
          onPreviewRendered={setPreviewDataUrl}
        />
      )}

      {/* KEYBOARD SHORTCUTS MODAL */}
      {shortcutsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                <Keyboard size={16} className="text-[#FF5364]" />
                <span>Shortcut Keyboard &amp; Navigasi</span>
              </div>
              <button type="button" onClick={() => setShortcutsOpen(false)} className="text-slate-400 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-1.5 text-xs">
              {[
                ["Zoom Kanvas Cepat", "Scroll Mouse (atau Ctrl + / -)"],
                ["Geser Kanvas (Hand Pan)", "Tahan Spasi + Drag / H / Klik Tengah"],
                ["Sesuaikan ke Layar", "0 atau klik tombol Fit"],
                ["Undo / Redo", "Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z)"],
                ["Selection / Direct / Teks / Shape", "V / A / T / R"],
                ["Tambah Artboard / Crop / Pen", "F / C / P"],
                ["Duplikat / Grup / Hapus", "Ctrl+D / Ctrl+G / Del"],
                ["Retouch Brush / Clone / Heal", "B / S / J (saat foto terpilih)"],
              ].map(([label, key]) => (
                <div key={label} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-900">
                  <span className="font-medium text-slate-700 dark:text-slate-200">{label}</span>
                  <kbd className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F172A] shadow-2xs dark:bg-slate-800 dark:text-slate-100">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* WORKSPACE SETTINGS MODAL */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <span className="text-sm font-bold">Pengaturan Workspace</span>
              <button type="button" onClick={() => setSettingsOpen(false)} className="text-slate-400 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <label className="flex items-center justify-between cursor-pointer">
                <span>Mode Gelap Editor</span>
                <input type="checkbox" checked={darkMode} onChange={() => onToggleDarkMode?.()} className="accent-[#FF5364]" />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Tampilkan Penggaris Piksel</span>
                <input type="checkbox" checked={showRulers} onChange={(e) => setShowRulers(e.target.checked)} className="accent-[#FF5364]" />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Tampilkan Grid Titik</span>
                <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} className="accent-[#FF5364]" />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Smart Snap Tengah Artboard</span>
                <input type="checkbox" checked={snapEnabled} onChange={(e) => setSnapEnabled(e.target.checked)} className="accent-[#FF5364]" />
              </label>
              <div className="space-y-1 pt-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Fungsi Scroll Mouse di Kanvas</span>
                <AppSelect
                  value={scrollBehavior}
                  onValueChange={(v) => setScrollBehavior(v as any)}
                  options={[
                    { value: "zoom", label: "Scroll = Zoom (Spasi+Drag untuk geser)" },
                    { value: "pan", label: "Scroll = Geser Kanvas (Ctrl+Scroll untuk zoom)" },
                  ]}
                  className="h-9 w-full text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MULTI-ARTBOARD EXPORT MODAL */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Ekspor Desain &amp; Foto</h3>
              <button type="button" onClick={onCloseExportModal} className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer">
                Tutup
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-300">Cakupan Artboard</label>
                <AppSelect
                  value={expScope}
                  onValueChange={(v) => setExpScope(v as any)}
                  options={[
                    { value: "active", label: `Artboard Aktif (${activeArtboard?.name || "1"})` },
                    { value: "selected", label: `Artboard Terpilih (${selectedArtboardIds.length})` },
                    { value: "all", label: `Semua Artboard (${data.artboards.length})` },
                  ]}
                  className="h-9 w-full text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Format File</label>
                  <AppSelect
                    value={expFormat}
                    onValueChange={(v) => setExpFormat(v as any)}
                    options={[
                      { value: "png", label: "PNG (Lossless)" },
                      { value: "jpg", label: "JPG (Compressed)" },
                      { value: "svg", label: "SVG (Vektor)" },
                      { value: "pdf", label: "PDF / PDF Print" },
                    ]}
                    className="h-9 w-full text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Skala Resolusi</label>
                  <AppSelect
                    value={expScale}
                    onValueChange={setExpScale}
                    options={[
                      { value: "1", label: "1x Standard" },
                      { value: "2", label: "2x Retina HD" },
                      { value: "3", label: "3x Print Ultra" },
                    ]}
                    className="h-9 w-full text-xs"
                  />
                </div>
              </div>
              {expFormat === "png" && (
                <label className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 cursor-pointer">
                  <span className="font-medium text-slate-700 dark:text-slate-200">Latar Belakang Transparan</span>
                  <input type="checkbox" checked={expTransparent} onChange={(e) => setExpTransparent(e.target.checked)} className="accent-[#FF5364]" />
                </label>
              )}
              {(expFormat === "jpg" || expFormat === "pdf") && (
                <div className="space-y-1">
                  <div className="flex justify-between text-slate-500">
                    <span>Kualitas Kompresi</span>
                    <span className="font-mono">{expQuality}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={100}
                    value={expQuality}
                    onChange={(e) => setExpQuality(Number(e.target.value))}
                    className="w-full accent-[#FF5364]"
                  />
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={onCloseExportModal} className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExecuteExport}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FF5364] px-4 text-xs font-bold text-white hover:bg-[#F04456] disabled:opacity-50 cursor-pointer"
              >
                <Download size={14} />
                <span>{exporting ? "Mengekspor..." : "Unduh Ekspor"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PreviewArtboardModal({
  artboards,
  activeArtboard,
  nodes,
  onSelectArtboard,
  onClose,
  previewDataUrl,
  onPreviewRendered,
}: {
  artboards: Artboard[];
  activeArtboard: Artboard;
  nodes: GraphicNode[];
  onSelectArtboard: (id: string) => void;
  onClose: () => void;
  previewDataUrl: string | null;
  onPreviewRendered: (url: string | null) => void;
}) {
  const activeIdx = Math.max(0, artboards.findIndex((a) => a.id === activeArtboard.id));

  useEffect(() => {
    let cancelled = false;
    onPreviewRendered(null);
    renderArtboardToCanvas(activeArtboard, nodes, { scale: 1, transparentBg: false })
      .then((canvas) => {
        if (!cancelled) {
          onPreviewRendered(canvas.toDataURL("image/png"));
        }
      })
      .catch(() => {
        if (!cancelled) onPreviewRendered(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeArtboard, nodes, onPreviewRendered]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && activeIdx < artboards.length - 1) {
        onSelectArtboard(artboards[activeIdx + 1].id);
      } else if (e.key === "ArrowLeft" && activeIdx > 0) {
        onSelectArtboard(artboards[activeIdx - 1].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIdx, artboards, onClose, onSelectArtboard]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/92 p-6 backdrop-blur-sm">
      <div className="flex items-center justify-between text-white">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold">
            Pratinjau — {activeArtboard.name} ({activeArtboard.width} × {activeArtboard.height})
          </span>
          {artboards.length > 1 && (
            <span className="rounded-lg bg-white/10 px-2.5 py-1 font-mono text-xs">
              Artboard {activeIdx + 1} / {artboards.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-4 text-xs font-bold hover:bg-white/20 cursor-pointer"
        >
          <X size={14} /> Tutup Pratinjau (Esc)
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-auto p-6">
        {artboards.length > 1 && activeIdx > 0 && (
          <button
            type="button"
            onClick={() => onSelectArtboard(artboards[activeIdx - 1].id)}
            className="absolute left-6 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            title="Artboard Sebelumnya"
          >
            <ChevronLeft size={20} />
          </button>
        )}

        {previewDataUrl ? (
          <img
            src={previewDataUrl}
            alt={activeArtboard.name}
            className="max-h-[78vh] max-w-[82vw] rounded-lg object-contain shadow-2xl ring-1 ring-white/15"
          />
        ) : (
          <div className="flex h-64 w-64 items-center justify-center rounded-xl border border-white/15 text-xs font-semibold text-white/70">
            Menyiapkan pratinjau...
          </div>
        )}

        {artboards.length > 1 && activeIdx < artboards.length - 1 && (
          <button
            type="button"
            onClick={() => onSelectArtboard(artboards[activeIdx + 1].id)}
            className="absolute right-6 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            title="Artboard Berikutnya"
          >
            <ChevronRight size={20} />
          </button>
        )}
      </div>
    </div>
  );
}

