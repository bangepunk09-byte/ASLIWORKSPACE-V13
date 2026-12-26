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
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  Circle,
  Copy,
  Crop,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  FolderPlus,
  Frame,
  Grid,
  Group,
  Hand,
  Hexagon,
  Image as ImageIcon,
  Layers,
  Lock,
  Minus,
  MousePointer2,
  Move,
  PaintBucket,
  PenTool,
  Pencil,
  Pipette,
  Plus,
  Ruler,
  Search,
  Shapes,
  Sparkles,
  Square,
  Star,
  Trash2,
  Type,
  Ungroup,
  Unlock,
  Upload,
  ZoomIn,
  ZoomOut,
  Maximize2,
} from "lucide-react";
import { AppSelect } from "../../../components/ui/select";
import {
  ARTBOARD_PRESETS,
  STUDIO_FONTS,
  hexToRgb,
  rgbToHsl,
  uid,
  type Artboard,
  type BrandKit,
  type FillStyle,
  type GraphicNode,
  type GraphicNodeType,
  type GraphicProjectData,
  type PathPoint,
  type StudioAsset,
} from "../studioTypes";
import { exportGraphicArtboards } from "../studioExporters";

type GraphicTool =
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

export interface GraphicDesignEditorProps {
  data: GraphicProjectData;
  onChange: (next: GraphicProjectData) => void;
  brandKit: BrandKit;
  assets: StudioAsset[];
  onUploadAsset: (file: File) => Promise<StudioAsset | null>;
  projectName: string;
  onExportLogged: (format: string, detail: string) => void;
  exportModalOpen: boolean;
  onCloseExportModal: () => void;
  zoom: number;
  onZoomChange: (z: number) => void;
}

function cssFill(fill: FillStyle): string {
  if (!fill) return "#0F172A";
  if (fill.type === "linear") {
    return `linear-gradient(${fill.gradientAngle ?? 135}deg, ${fill.gradientFrom || fill.color || "#0F172A"}, ${fill.gradientTo || "#FF5364"})`;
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
  onCloseExportModal,
  zoom,
  onZoomChange,
}: GraphicDesignEditorProps) {
  const [tool, setTool] = useState<GraphicTool>("select");
  const [leftTab, setLeftTab] = useState<"elements" | "text" | "assets" | "brand" | "layers">("elements");
  const [activeArtboardId, setActiveArtboardId] = useState<string>(data.artboards[0]?.id || "");
  const [selectedArtboardIds, setSelectedArtboardIds] = useState<string[]>(
    data.artboards[0]?.id ? [data.artboards[0].id] : []
  );
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [layerSearch, setLayerSearch] = useState("");
  const [showRulers, setShowRulers] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [pan, setPan] = useState({ x: 80, y: 50 });
  const [activeSnapLines, setActiveSnapLines] = useState<{ x?: number; y?: number; artboardId?: string } | null>(null);
  const [clipboardNodes, setClipboardNodes] = useState<GraphicNode[]>([]);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  const [penDraft, setPenDraft] = useState<{ artboardId: string; points: Array<{ x: number; y: number }> } | null>(null);
  const [drawDraft, setDrawDraft] = useState<{ artboardId: string; points: Array<{ x: number; y: number }> } | null>(null);
  const [newArtboardPreset, setNewArtboardPreset] = useState<string>("ig_post");
  const [colorModel, setColorModel] = useState<"HEX" | "RGB" | "HSL">("HEX");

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

  const selectedNodes = useMemo(
    () => data.nodes.filter((n) => selectedNodeIds.includes(n.id)),
    [data.nodes, selectedNodeIds]
  );
  const primaryNode = selectedNodes[0] || null;

  const updateData = useCallback(
    (updater: (prev: GraphicProjectData) => GraphicProjectData) => {
      onChange(updater(data));
    },
    [data, onChange]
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

  // Add Artboard
  const handleAddArtboard = (presetId?: string) => {
    const preset = ARTBOARD_PRESETS.find((p) => p.id === (presetId || newArtboardPreset)) || ARTBOARD_PRESETS[0];
    const maxRight = data.artboards.reduce((acc, ab) => Math.max(acc, ab.x + ab.width), 0);
    const ab: Artboard = {
      id: uid("ab"),
      name: `${preset.name} ${data.artboards.length + 1}`,
      x: data.artboards.length === 0 ? 80 : maxRight + 140,
      y: data.artboards[0]?.y ?? 100,
      width: preset.width,
      height: preset.height,
      background: { type: "solid", color: "#FFFFFF" },
    };
    updateData((prev) => ({ ...prev, artboards: [...prev.artboards, ab] }));
    setActiveArtboardId(ab.id);
    setSelectedArtboardIds([ab.id]);
    setSelectedNodeIds([]);
  };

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

  // Add Node helper
  const addNodeToActiveArtboard = (type: GraphicNodeType, extra: Partial<GraphicNode> = {}) => {
    const targetAb = activeArtboard || data.artboards[0];
    if (!targetAb) return;
    const w = extra.width ?? (type === "text" ? 420 : type === "line" || type === "arrow" ? 320 : 240);
    const h = extra.height ?? (type === "text" ? 84 : type === "line" || type === "arrow" ? 28 : 240);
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
                        ? "Gambar"
                        : "Vektor"),
      x: Math.round((targetAb.width - w) / 2),
      y: Math.round((targetAb.height - h) / 2),
      width: w,
      height: h,
      rotation: 0,
      opacity: 1,
      fill: { type: "solid", color: type === "text" ? "#0F172A" : "#FF5364" },
      strokeColor: type === "line" || type === "arrow" ? "#0F172A" : undefined,
      strokeWidth: type === "line" || type === "arrow" ? 6 : 0,
      strokeStyle: "solid",
      cornerRadius: type === "rect" ? 16 : 0,
      polygonSides: 6,
      fontFamily: "DM Sans",
      fontSize: 48,
      fontWeight: 700,
      lineHeight: 1.2,
      letterSpacing: 0,
      textAlign: "left",
      text: type === "text" ? "Ketik judul di sini" : undefined,
      ...extra,
    };
    updateData((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
    setSelectedNodeIds([node.id]);
    setTool("select");
  };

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
        x: n.x + 28,
        y: n.y + 28,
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
      nodes: prev.nodes.map((n) =>
        posMap.has(n.id) ? { ...n, [axis === "h" ? "x" : "y"]: posMap.get(n.id)! } : n
      ),
    }));
  };

  const toggleGroupSelected = () => {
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
  };

  // Fit active artboard to screen
  const fitToScreen = useCallback(() => {
    const vp = viewportRef.current;
    const ab = activeArtboard || data.artboards[0];
    if (!vp || !ab) return;
    const pad = 110;
    const z = Math.min((vp.clientWidth - pad) / ab.width, (vp.clientHeight - pad) / ab.height, 1.2);
    const clampedZ = Math.max(0.15, Number(z.toFixed(2)));
    onZoomChange(clampedZ);
    setPan({
      x: Math.round((vp.clientWidth - ab.width * clampedZ) / 2 - ab.x * clampedZ),
      y: Math.round((vp.clientHeight - ab.height * clampedZ) / 2 - ab.y * clampedZ),
    });
  }, [activeArtboard, data.artboards, onZoomChange]);

  useEffect(() => {
    const t = setTimeout(fitToScreen, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if ((e.key === "Delete" || e.key === "Backspace") && selectedNodeIds.length > 0) {
        e.preventDefault();
        deleteSelectedNodes();
      } else if (mod && e.key.toLowerCase() === "c" && selectedNodes.length > 0) {
        e.preventDefault();
        setClipboardNodes(JSON.parse(JSON.stringify(selectedNodes)));
      } else if (mod && e.key.toLowerCase() === "v" && clipboardNodes.length > 0) {
        e.preventDefault();
        const abId = activeArtboard?.id || data.artboards[0]?.id;
        if (!abId) return;
        const pasted = clipboardNodes.map((n) => ({
          ...JSON.parse(JSON.stringify(n)),
          id: uid("nd"),
          artboardId: abId,
          x: n.x + 24,
          y: n.y + 24,
        }));
        updateData((prev) => ({ ...prev, nodes: [...prev.nodes, ...pasted] }));
        setSelectedNodeIds(pasted.map((p) => p.id));
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateSelectedNodes();
      } else if (e.key === "Escape") {
        if (penDraft && penDraft.points.length >= 2) {
          finalizePathDraft(penDraft.artboardId, penDraft.points, false);
        }
        setPenDraft(null);
        setContextMenu(null);
        setEditingTextId(null);
      } else if (e.key === "Enter" && penDraft && penDraft.points.length >= 2) {
        finalizePathDraft(penDraft.artboardId, penDraft.points, false);
        setPenDraft(null);
      } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) && selectedNodeIds.length > 0) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        updateSelectedNodes((n) => (n.locked ? {} : { x: n.x + dx, y: n.y + dy }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedNodeIds,
    selectedNodes,
    clipboardNodes,
    activeArtboard,
    data.artboards,
    deleteSelectedNodes,
    duplicateSelectedNodes,
    penDraft,
    updateData,
    updateSelectedNodes,
  ]);

  const finalizePathDraft = (abId: string, pts: Array<{ x: number; y: number }>, closed: boolean) => {
    if (pts.length < 2) return;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const w = Math.max(24, Math.max(...xs) - minX);
    const h = Math.max(24, Math.max(...ys) - minY);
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
  };

  // Pointer handlers for canvas interactions (move/resize/rotate/pan/artboard-drag/draw)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = (e.clientX - d.startX) / zoom;
      const dy = (e.clientY - d.startY) / zoom;

      if (d.mode === "pan") {
        setPan({ x: d.origPanX + (e.clientX - d.startX), y: d.origPanY + (e.clientY - d.startY) });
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
          if (Math.abs(cx - ab.width / 2) < 10) {
            snapX = ab.width / 2 - orig.w / 2 - orig.x;
            guideInfo = { ...(guideInfo || {}), x: ab.width / 2, artboardId: ab.id };
          }
          if (Math.abs(cy - ab.height / 2) < 10) {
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
        if (h.includes("e")) nw = Math.max(16, d.origW + dx);
        if (h.includes("s")) nh = Math.max(16, d.origH + dy);
        if (h.includes("w")) {
          nw = Math.max(16, d.origW - dx);
          nx = d.origX + (d.origW - nw);
        }
        if (h.includes("n")) {
          nh = Math.max(16, d.origH - dy);
          ny = d.origY + (d.origH - nh);
        }
        updateData((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === d.nodeId ? { ...n, x: Math.round(nx), y: Math.round(ny), width: Math.round(nw), height: Math.round(nh) } : n
          ),
        }));
      } else if (d.mode === "node-rotate") {
        const angle = (Math.atan2(e.clientY - d.centerY, e.clientX - d.centerX) * 180) / Math.PI + 90;
        const snapped = e.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
        updateData((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === d.nodeId ? { ...n, rotation: snapped } : n)),
        }));
      } else if (d.mode === "draw") {
        const rect = d.artboardEl.getBoundingClientRect();
        const px = (e.clientX - rect.left) / zoom;
        const py = (e.clientY - rect.top) / zoom;
        setDrawDraft((prev) => (prev ? { ...prev, points: [...prev.points, { x: px, y: py }] } : prev));
      }
    };

    const onUp = () => {
      const d = dragRef.current;
      if (d?.mode === "draw") {
        setDrawDraft((curr) => {
          if (curr && curr.points.length >= 2) {
            // Downsample slightly for clean vector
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
    };
  }, [zoom, data.artboards, snapEnabled, updateData]);

  const handleViewportPointerDown = (e: React.PointerEvent) => {
    setContextMenu(null);
    if (tool === "hand" || e.button === 1) {
      e.preventDefault();
      dragRef.current = { mode: "pan", startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
      return;
    }
    if (tool === "zoom") {
      onZoomChange(Math.max(0.15, Math.min(3, Number((zoom + (e.altKey ? -0.15 : 0.15)).toFixed(2)))));
      return;
    }
    if (e.target === viewportRef.current) {
      setSelectedNodeIds([]);
      setEditingTextId(null);
    }
  };

  const handleArtboardPointerDown = (e: React.PointerEvent, ab: Artboard) => {
    e.stopPropagation();
    setContextMenu(null);
    setActiveArtboardId(ab.id);
    if (!selectedArtboardIds.includes(ab.id)) {
      setSelectedArtboardIds([ab.id]);
    }

    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const localX = (e.clientX - rect.left) / zoom;
    const localY = (e.clientY - rect.top) / zoom;

    if (tool === "hand") {
      dragRef.current = { mode: "pan", startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
      return;
    }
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
      addNodeToActiveArtboard("rect", { x: Math.round(localX - 90), y: Math.round(localY - 90), width: 180, height: 180 });
      return;
    }
    if (tool === "line") {
      addNodeToActiveArtboard("arrow", { x: Math.round(localX - 120), y: Math.round(localY - 12), width: 240, height: 24 });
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
    setActiveArtboardId(node.artboardId);

    if (tool === "eyedropper") {
      const hex = node.fill?.color || "#0F172A";
      pushRecentColor(hex);
      setTool("select");
      return;
    }
    if (tool === "hand") {
      dragRef.current = { mode: "pan", startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
      return;
    }
    if (editingTextId === node.id) return;

    let nextIds = selectedNodeIds;
    if (e.shiftKey) {
      nextIds = selectedNodeIds.includes(node.id)
        ? selectedNodeIds.filter((i) => i !== node.id)
        : [...selectedNodeIds, node.id];
    } else if (!selectedNodeIds.includes(node.id)) {
      // If grouped, select group peers
      if (node.groupId && tool !== "direct") {
        nextIds = data.nodes.filter((n) => n.groupId === node.groupId).map((n) => n.id);
      } else {
        nextIds = [node.id];
      }
    }
    setSelectedNodeIds(nextIds);

    if (node.locked) return;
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

  const toolsList: Array<{ id: GraphicTool; label: string; icon: any; keyHint: string }> = [
    { id: "select", label: "Selection (V)", icon: MousePointer2, keyHint: "V" },
    { id: "direct", label: "Direct Select (A)", icon: Move, keyHint: "A" },
    { id: "artboard", label: "Artboard (F)", icon: Frame, keyHint: "F" },
    { id: "text", label: "Text (T)", icon: Type, keyHint: "T" },
    { id: "shape", label: "Shape (R)", icon: Square, keyHint: "R" },
    { id: "pen", label: "Pen Path (P)", icon: PenTool, keyHint: "P" },
    { id: "draw", label: "Draw Brush (B)", icon: Pencil, keyHint: "B" },
    { id: "line", label: "Line / Arrow (L)", icon: ArrowRight, keyHint: "L" },
    { id: "image", label: "Image (I)", icon: ImageIcon, keyHint: "I" },
    { id: "crop", label: "Crop Image (C)", icon: Crop, keyHint: "C" },
    { id: "gradient", label: "Gradient (G)", icon: PaintBucket, keyHint: "G" },
    { id: "eyedropper", label: "Eyedropper (E)", icon: Pipette, keyHint: "E" },
    { id: "hand", label: "Hand Pan (H)", icon: Hand, keyHint: "H" },
    { id: "zoom", label: "Zoom (Z)", icon: ZoomIn, keyHint: "Z" },
  ];

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-[#F5F7FB] dark:bg-[#0D121D]">
      {/* 1. LEFT COMPACT TOOL RAIL */}
      <div className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-slate-200 bg-white py-2 dark:border-slate-800 dark:bg-[#151C2C] overflow-y-auto">
        {toolsList.map((tItem) => {
          const Icon = tItem.icon;
          const active = tool === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              title={tItem.label}
              onClick={() => {
                setTool(tItem.id);
                if (tItem.id === "artboard") handleAddArtboard();
                if (tItem.id === "image") fileInputRef.current?.click();
                if (tItem.id === "gradient" && primaryNode) {
                  updateSelectedNodes({
                    fill: {
                      type: "linear",
                      color: primaryNode.fill.color,
                      gradientFrom: primaryNode.fill.color || "#0F172A",
                      gradientTo: "#FF5364",
                      gradientAngle: 135,
                    },
                  });
                }
              }}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                active
                  ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              }`}
            >
              <Icon size={15} />
            </button>
          );
        })}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const uploaded = await onUploadAsset(f);
            if (uploaded?.url) {
              addNodeToActiveArtboard("image", { name: uploaded.name, src: uploaded.url, width: 420, height: 320 });
            }
          }}
        />
      </div>

      {/* 2. EXPANDABLE LEFT ASSET & LAYER PANEL */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
        <div className="grid grid-cols-5 border-b border-slate-200 p-1.5 gap-1 dark:border-slate-800">
          {[
            { id: "elements", icon: Shapes, label: "Elemen" },
            { id: "text", icon: Type, label: "Teks" },
            { id: "assets", icon: ImageIcon, label: "Aset" },
            { id: "brand", icon: Sparkles, label: "Brand" },
            { id: "layers", icon: Layers, label: "Layer" },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = leftTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLeftTab(tab.id as any)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          {leftTab === "elements" && (
            <>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Bentuk &amp; Vektor</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "Persegi", icon: Square, fn: () => addNodeToActiveArtboard("rect", { cornerRadius: 0 }) },
                    { label: "Rounded", icon: Square, fn: () => addNodeToActiveArtboard("rect", { cornerRadius: 28, name: "Rounded Box" }) },
                    { label: "Lingkaran", icon: Circle, fn: () => addNodeToActiveArtboard("circle") },
                    { label: "Poligon", icon: Hexagon, fn: () => addNodeToActiveArtboard("polygon", { polygonSides: 6 }) },
                    { label: "Bintang", icon: Star, fn: () => addNodeToActiveArtboard("star") },
                    { label: "Garis", icon: Minus, fn: () => addNodeToActiveArtboard("line") },
                    { label: "Panah", icon: ArrowRight, fn: () => addNodeToActiveArtboard("arrow") },
                    { label: "Pen Path", icon: PenTool, fn: () => setTool("pen") },
                    { label: "Gambar", icon: Pencil, fn: () => setTool("draw") },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={item.fn}
                        className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 py-2.5 text-[11px] font-medium text-slate-700 hover:border-[#FF5364] hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/40 dark:text-slate-200 dark:hover:border-[#FF5364] cursor-pointer"
                      >
                        <Icon size={16} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Tambah Artboard Preset</p>
                <div className="space-y-1.5">
                  {ARTBOARD_PRESETS.slice(0, 8).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddArtboard(p.id)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:border-[#FF5364] hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/70 cursor-pointer"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{p.name}</span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {p.width}×{p.height}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {leftTab === "text" && (
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Preset Tipografi</p>
              <button
                type="button"
                onClick={() =>
                  addNodeToActiveArtboard("text", {
                    name: "Display Heading",
                    text: "JUDUL UTAMA",
                    fontSize: 82,
                    fontWeight: 700,
                    width: 640,
                    height: 110,
                  })
                }
                className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
              >
                <div className="text-lg font-bold text-slate-900 dark:text-white">Display Heading</div>
                <div className="text-[11px] text-slate-400">DM Sans · 82px Bold</div>
              </button>
              <button
                type="button"
                onClick={() =>
                  addNodeToActiveArtboard("text", {
                    name: "Subheading",
                    text: "Subjudul Presentasi & Kampanye",
                    fontSize: 42,
                    fontWeight: 600,
                    width: 560,
                    height: 76,
                  })
                }
                className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
              >
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">Subheading</div>
                <div className="text-[11px] text-slate-400">DM Sans · 42px SemiBold</div>
              </button>
              <button
                type="button"
                onClick={() =>
                  addNodeToActiveArtboard("text", {
                    name: "Body Copy",
                    text: "Teks deskripsi ringkas dengan keterbacaan tinggi untuk konten sosial maupun cetak.",
                    fontSize: 26,
                    fontWeight: 400,
                    lineHeight: 1.45,
                    width: 540,
                    height: 110,
                  })
                }
                className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
              >
                <div className="text-xs text-slate-600 dark:text-slate-300">Body Copy Paragraph</div>
                <div className="text-[11px] text-slate-400">DM Sans · 26px Regular</div>
              </button>
              <button
                type="button"
                onClick={() =>
                  addNodeToActiveArtboard("text", {
                    name: "Curved Badge Text",
                    text: "ASLISPACE STUDIO EDITION",
                    fontSize: 32,
                    fontWeight: 700,
                    letterSpacing: 3,
                    textCurve: 42,
                    textAlign: "center",
                    width: 480,
                    height: 160,
                  })
                }
                className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
              >
                <div className="text-xs font-bold tracking-widest text-[#FF5364]">TEKS MELENGKUNG (ARC)</div>
                <div className="text-[11px] text-slate-400">Text-on-Path · Dapat diatur radiusnya</div>
              </button>
            </div>
          )}

          {leftTab === "assets" && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
              >
                <Upload size={14} />
                <span>Unggah Gambar ke Kanvas</span>
              </button>
              {assets.filter((a) => a.type === "image").length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-[11px] text-slate-400 dark:border-slate-700">
                  Belum ada aset gambar di pustaka. Unggah gambar untuk memasukkannya ke artboard.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {assets
                    .filter((a) => a.type === "image")
                    .map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() =>
                          addNodeToActiveArtboard("image", {
                            name: asset.name,
                            src: asset.url,
                            width: 420,
                            height: 320,
                          })
                        }
                        className="group overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-left hover:border-[#FF5364] dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                      >
                        <img src={asset.url} alt={asset.name} className="h-20 w-full object-cover" />
                        <div className="truncate px-1.5 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-300">
                          {asset.name}
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {leftTab === "brand" && (
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Warna Brand</p>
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
                      className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 p-1.5 hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                    >
                      <span className="h-7 w-full rounded-md border border-black/10" style={{ backgroundColor: c.hex }} />
                      <span className="w-full truncate text-center text-[10px] font-medium text-slate-600 dark:text-slate-300">
                        {c.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Logo Brand</p>
                <div className="space-y-2">
                  {brandKit.logos.map((lg) => (
                    <button
                      key={lg.id}
                      type="button"
                      onClick={() =>
                        addNodeToActiveArtboard("image", {
                          name: lg.name,
                          src: lg.url,
                          width: 220,
                          height: 80,
                          imageFit: "contain",
                        })
                      }
                      className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 p-2 hover:border-[#FF5364] dark:border-slate-800 cursor-pointer"
                    >
                      <img src={lg.url} alt={lg.name} className="h-8 w-8 object-contain rounded bg-slate-100 p-1" />
                      <span className="truncate font-semibold text-slate-700 dark:text-slate-200">{lg.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {leftTab === "layers" && (
            <div className="space-y-2.5">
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
                  <div key={ab.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveArtboardId(ab.id);
                        setSelectedNodeIds([]);
                      }}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] font-bold cursor-pointer ${
                        activeArtboardId === ab.id
                          ? "bg-slate-900 text-white dark:bg-[#FF5364]"
                          : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      <span className="truncate">{ab.name}</span>
                      <span className="font-mono text-[10px] opacity-75">{abNodes.length}</span>
                    </button>
                    {abNodes.map((nd) => {
                      const isSel = selectedNodeIds.includes(nd.id);
                      return (
                        <div
                          key={nd.id}
                          onClick={(e) => {
                            setActiveArtboardId(nd.artboardId);
                            if (e.shiftKey) {
                              setSelectedNodeIds((prev) =>
                                prev.includes(nd.id) ? prev.filter((x) => x !== nd.id) : [...prev, nd.id]
                              );
                            } else {
                              setSelectedNodeIds([nd.id]);
                            }
                          }}
                          className={`group flex items-center gap-1.5 rounded-md px-2 py-1.5 cursor-pointer ${
                            isSel
                              ? "bg-[#FF5364]/12 text-[#FF5364] font-semibold"
                              : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          }`}
                        >
                          <span className="h-3.5 w-3.5 shrink-0 rounded border border-black/15" style={{ background: cssFill(nd.fill) }} />
                          <span className="flex-1 truncate text-[11px]">{nd.name}</span>
                          {nd.groupId && <span className="text-[9px] font-mono text-slate-400">GRP</span>}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateData((prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((x) => (x.id === nd.id ? { ...x, locked: !x.locked } : x)),
                              }));
                            }}
                            className="opacity-60 hover:opacity-100 cursor-pointer"
                            title="Kunci / Buka Kunci"
                          >
                            {nd.locked ? <Lock size={11} /> : <Unlock size={11} />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateData((prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((x) => (x.id === nd.id ? { ...x, hidden: !x.hidden } : x)),
                              }));
                            }}
                            className="opacity-60 hover:opacity-100 cursor-pointer"
                            title="Sembunyikan / Tampilkan"
                          >
                            {nd.hidden ? <EyeOff size={11} /> : <Eye size={11} />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* 3. CENTRAL INFINITE MULTI-ARTBOARD WORKSPACE + BOTTOM BAR */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Sub-toolbar for Workspace View Controls */}
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-[#151C2C]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowRulers((v) => !v)}
              className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold cursor-pointer ${
                showRulers
                  ? "bg-slate-900 text-white dark:bg-[#FF5364]"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Ruler size={12} />
              <span>Penggaris</span>
            </button>
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold cursor-pointer ${
                showGrid
                  ? "bg-slate-900 text-white dark:bg-[#FF5364]"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Grid size={12} />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setSnapEnabled((v) => !v)}
              className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold cursor-pointer ${
                snapEnabled
                  ? "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white"
                  : "text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <span>Snap: {snapEnabled ? "Aktif" : "Mati"}</span>
            </button>
            {penDraft && (
              <div className="ml-2 flex items-center gap-1.5 rounded-md bg-[#FF5364]/10 px-2 py-0.5 text-[11px] font-semibold text-[#FF5364]">
                <span>Pen Mode ({penDraft.points.length} titik)</span>
                <button
                  type="button"
                  onClick={() => {
                    finalizePathDraft(penDraft.artboardId, penDraft.points, false);
                    setPenDraft(null);
                  }}
                  className="underline cursor-pointer"
                >
                  Selesai
                </button>
                <button
                  type="button"
                  onClick={() => {
                    finalizePathDraft(penDraft.artboardId, penDraft.points, true);
                    setPenDraft(null);
                  }}
                  className="underline cursor-pointer"
                >
                  Tutup Bentuk
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {selectedNodes.length >= 2 && (
              <button
                type="button"
                onClick={toggleGroupSelected}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Group size={12} />
                <span>Grup</span>
              </button>
            )}
            {primaryNode?.groupId && (
              <button
                type="button"
                onClick={toggleGroupSelected}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Ungroup size={12} />
                <span>Pisah Grup</span>
              </button>
            )}
            <button
              type="button"
              onClick={fitToScreen}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              title="Sesuaikan Layar"
            >
              <Maximize2 size={12} />
              <span>Fit</span>
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(0.15, Number((zoom - 0.1).toFixed(2))))}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <ZoomOut size={12} />
            </button>
            <span className="w-11 text-center font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(3, Number((zoom + 0.1).toFixed(2))))}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <ZoomIn size={12} />
            </button>
          </div>
        </div>

        {/* Viewport Canvas */}
        <div
          ref={viewportRef}
          onPointerDown={handleViewportPointerDown}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              const delta = e.deltaY > 0 ? -0.06 : 0.06;
              onZoomChange(Math.max(0.15, Math.min(3, Number((zoom + delta).toFixed(2)))));
            } else {
              setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
            }
          }}
          className={`relative flex-1 overflow-hidden select-none ${
            tool === "hand" ? "cursor-grab active:cursor-grabbing" : tool === "eyedropper" ? "cursor-crosshair" : "cursor-default"
          }`}
          style={{
            backgroundImage: showGrid
              ? "radial-gradient(circle, rgba(100,116,139,0.28) 1px, transparent 1px)"
              : undefined,
            backgroundSize: `${Math.max(12, Math.round(24 * zoom))}px ${Math.max(12, Math.round(24 * zoom))}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
        >
          {/* Optional Rulers */}
          {showRulers && (
            <>
              <div className="pointer-events-none absolute left-5 right-0 top-0 z-20 flex h-5 items-end border-b border-slate-300/70 bg-white/85 px-2 font-mono text-[9px] text-slate-400 backdrop-blur-xs dark:border-slate-700 dark:bg-[#151C2C]/85">
                {Array.from({ length: 18 }).map((_, i) => (
                  <span key={i} className="inline-block w-24 shrink-0 border-l border-slate-300 pl-1 dark:border-slate-700">
                    {Math.round((i * 96 - pan.x) / zoom)}
                  </span>
                ))}
              </div>
              <div className="pointer-events-none absolute bottom-0 left-0 top-5 z-20 flex w-5 flex-col border-r border-slate-300/70 bg-white/85 font-mono text-[9px] text-slate-400 backdrop-blur-xs dark:border-slate-700 dark:bg-[#151C2C]/85">
                {Array.from({ length: 12 }).map((_, i) => (
                  <span key={i} className="flex h-20 shrink-0 items-start justify-center border-t border-slate-300 pt-0.5 dark:border-slate-700">
                    {Math.round((i * 80 - pan.y) / zoom)}
                  </span>
                ))}
              </div>
            </>
          )}

          {/* World Transform Container */}
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            {data.artboards.map((ab) => {
              const isActive = ab.id === activeArtboardId;
              const abNodes = data.nodes.filter((n) => n.artboardId === ab.id && !n.hidden);
              return (
                <div
                  key={ab.id}
                  style={{ position: "absolute", left: ab.x, top: ab.y, width: ab.width, height: ab.height }}
                >
                  {/* Artboard Header Label (Drag to freely move artboard) */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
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
                    className={`absolute -top-9 left-0 flex items-center gap-2 rounded-md px-2 py-1 text-xs font-semibold cursor-move whitespace-nowrap ${
                      isActive
                        ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                        : "bg-white/90 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                    }`}
                    style={{ transformOrigin: "bottom left", transform: `scale(${Math.min(2.2, Math.max(0.85, 1 / zoom))})` }}
                  >
                    <Frame size={12} />
                    <span>{ab.name}</span>
                    <span className="font-mono text-[10px] opacity-70 tabular-nums">
                      {ab.width}×{ab.height}
                    </span>
                  </div>

                  {/* Artboard Surface */}
                  <div
                    onPointerDown={(e) => handleArtboardPointerDown(e, ab)}
                    className={`relative h-full w-full overflow-hidden shadow-lg transition-shadow ${
                      isActive ? "ring-2 ring-[#FF5364]" : "ring-1 ring-slate-300 dark:ring-slate-700"
                    }`}
                    style={{ background: cssFill(ab.background) }}
                  >
                    {/* Smart Snap Guides */}
                    {activeSnapLines?.artboardId === ab.id && activeSnapLines.x !== undefined && (
                      <div
                        className="pointer-events-none absolute bottom-0 top-0 z-40 w-[2px] bg-[#FF5364]"
                        style={{ left: activeSnapLines.x }}
                      />
                    )}
                    {activeSnapLines?.artboardId === ab.id && activeSnapLines.y !== undefined && (
                      <div
                        className="pointer-events-none absolute left-0 right-0 z-40 h-[2px] bg-[#FF5364]"
                        style={{ top: activeSnapLines.y }}
                      />
                    )}

                    {/* Nodes inside Artboard */}
                    {abNodes.map((node) => {
                      const isSel = selectedNodeIds.includes(node.id);
                      const isEditing = editingTextId === node.id;
                      const shadowCss = node.shadowEnabled
                        ? `${node.shadowOffsetX ?? 0}px ${node.shadowOffsetY ?? 8}px ${node.shadowBlur ?? 18}px ${node.shadowColor || "rgba(15,23,42,0.28)"}`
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
                            transform: `rotate(${node.rotation || 0}deg) scale(${node.flipX ? -1 : 1}, ${node.flipY ? -1 : 1})`,
                            cursor: node.locked ? "not-allowed" : "move",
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
                                d={
                                  node.points
                                    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x * node.width} ${p.y * node.height}`)
                                    .join(" ") + (node.closedPath ? " Z" : "")
                                }
                                fill={node.closedPath ? node.fill.color : "none"}
                                stroke={node.strokeColor || node.fill.color || "#0F172A"}
                                strokeWidth={Math.max(2, node.strokeWidth || 4)}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          )}

                          {node.type === "image" && (
                            <div
                              className="h-full w-full overflow-hidden"
                              style={{ borderRadius: node.cornerRadius || 0, border: borderCss, boxShadow: shadowCss }}
                            >
                              {node.src ? (
                                <img
                                  src={node.src}
                                  alt={node.name}
                                  draggable={false}
                                  className="h-full w-full pointer-events-none"
                                  style={{
                                    objectFit: node.imageFit || "cover",
                                    transform: `translate(${node.cropX || 0}px, ${node.cropY || 0}px) scale(${node.cropZoom || 1})`,
                                  }}
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-slate-200 text-slate-500">
                                  <ImageIcon size={32} />
                                </div>
                              )}
                            </div>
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
                                  fontSize: node.fontSize || 36,
                                  fontWeight: node.fontWeight || 600,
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
                                  fontSize={node.fontSize || 32}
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
                                  fontSize: node.fontSize || 36,
                                  fontWeight: node.fontWeight || 600,
                                  fontStyle: node.fontStyle || "normal",
                                  color: node.fill.color || "#0F172A",
                                  textAlign: node.textAlign || "left",
                                  lineHeight: node.lineHeight || 1.25,
                                  letterSpacing: `${node.letterSpacing || 0}px`,
                                  backgroundColor: node.textBgColor && node.textBgColor !== "transparent" ? node.textBgColor : undefined,
                                  padding: node.textBgColor && node.textBgColor !== "transparent" ? "4px 8px" : undefined,
                                  borderRadius: node.textBgColor && node.textBgColor !== "transparent" ? 8 : undefined,
                                  WebkitTextStroke:
                                    node.textOutlineWidth && node.textOutlineColor
                                      ? `${node.textOutlineWidth}px ${node.textOutlineColor}`
                                      : undefined,
                                  textShadow: shadowCss,
                                }}
                              >
                                {applyTextCase(node.text || "", node.textTransform)}
                              </div>
                            ))}

                          {/* Resize & Rotate Handles for Single Selection */}
                          {isSel && selectedNodeIds.length === 1 && !node.locked && !isEditing && (
                            <>
                              {["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((h) => {
                                const pos: React.CSSProperties = {
                                  position: "absolute",
                                  width: Math.max(10, 10 / zoom),
                                  height: Math.max(10, 10 / zoom),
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
                                    className="rounded-xs border-2 border-[#FF5364] bg-white shadow-xs"
                                  />
                                );
                              })}
                              {/* Rotate Handle */}
                              <div
                                style={{
                                  position: "absolute",
                                  left: "50%",
                                  top: -28 / zoom,
                                  width: Math.max(12, 12 / zoom),
                                  height: Math.max(12, 12 / zoom),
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
                                className="rounded-full border-2 border-[#0F172A] bg-[#FF5364] cursor-grab"
                                title="Putar Objek"
                              />
                            </>
                          )}
                        </div>
                      );
                    })}

                    {/* Live Pen / Draw Preview Overlay */}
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
                          strokeWidth={4}
                          strokeLinecap="round"
                        />
                      </svg>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* BOTTOM ARTBOARD NAVIGATION BAR */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-[#151C2C]">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1">
            {data.artboards.map((ab, idx) => {
              const isActive = ab.id === activeArtboardId;
              const isMultiSelected = selectedArtboardIds.includes(ab.id);
              return (
                <div
                  key={ab.id}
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
                  }}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? "border-[#FF5364] bg-[#0F172A] text-white dark:bg-[#FF5364]"
                      : isMultiSelected
                        ? "border-[#FF5364]/60 bg-[#FF5364]/10 text-[#FF5364]"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-60">{idx + 1}</span>
                  <span className="max-w-[130px] truncate">{ab.name}</span>
                  <span className="font-mono text-[10px] opacity-65 tabular-nums">
                    {ab.width}×{ab.height}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <AppSelect
              value={newArtboardPreset}
              onValueChange={setNewArtboardPreset}
              options={ARTBOARD_PRESETS.map((p) => ({ value: p.id, label: `${p.name} (${p.width}×${p.height})` }))}
              className="h-8 w-48 text-xs"
            />
            <button
              type="button"
              onClick={() => handleAddArtboard(newArtboardPreset)}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0F172A] px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer whitespace-nowrap"
            >
              <Plus size={13} />
              <span>Artboard</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. RIGHT CONTEXTUAL PROPERTIES INSPECTOR */}
      <aside className="flex w-72 shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
        <div className="flex h-9 items-center justify-between border-b border-slate-200 px-3 dark:border-slate-800">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {primaryNode ? `Properti · ${primaryNode.type}` : "Properti Artboard"}
          </span>
          {primaryNode && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={duplicateSelectedNodes}
                className="flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 cursor-pointer"
                title="Duplikat (Ctrl+D)"
              >
                <Copy size={12} />
              </button>
              <button
                type="button"
                onClick={deleteSelectedNodes}
                className="flex h-6 w-6 items-center justify-center rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                title="Hapus"
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          {primaryNode ? (
            <>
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
                        className="flex h-7 flex-1 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:border-[#FF5364] hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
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
                      className="flex h-7 items-center justify-center gap-1 rounded-md border border-slate-200 text-[11px] font-medium text-slate-700 hover:border-[#FF5364] dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <AlignHorizontalSpaceAround size={12} />
                      <span>Distribusi H</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => distributeSelected("v")}
                      className="flex h-7 items-center justify-center gap-1 rounded-md border border-slate-200 text-[11px] font-medium text-slate-700 hover:border-[#FF5364] dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <AlignVerticalSpaceAround size={12} />
                      <span>Distribusi V</span>
                    </button>
                  </div>
                )}
              </div>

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
                    <label key={f.k} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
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
                  <label className="flex flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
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
                    className={`flex h-7 w-8 items-center justify-center rounded-lg border cursor-pointer ${
                      primaryNode.flipX ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]" : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    }`}
                    title="Balik Horizontal"
                  >
                    <FlipHorizontal2 size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSelectedNodes((n) => ({ flipY: !n.flipY }))}
                    className={`flex h-7 w-8 items-center justify-center rounded-lg border cursor-pointer ${
                      primaryNode.flipY ? "border-[#FF5364] bg-[#FF5364]/10 text-[#FF5364]" : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    }`}
                    title="Balik Vertikal"
                  >
                    <FlipVertical2 size={13} />
                  </button>
                </div>

                {/* Z-Order */}
                <div className="grid grid-cols-4 gap-1">
                  <button type="button" onClick={() => moveZOrder("front")} className="flex h-7 items-center justify-center rounded border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer" title="Bring to Front"><ArrowUpToLine size={12} /></button>
                  <button type="button" onClick={() => moveZOrder("forward")} className="flex h-7 items-center justify-center rounded border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer" title="Bring Forward"><ArrowUp size={12} /></button>
                  <button type="button" onClick={() => moveZOrder("backward")} className="flex h-7 items-center justify-center rounded border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer" title="Send Backward"><ArrowDown size={12} /></button>
                  <button type="button" onClick={() => moveZOrder("back")} className="flex h-7 items-center justify-center rounded border border-slate-200 hover:border-[#FF5364] dark:border-slate-700 cursor-pointer" title="Send to Back"><ArrowDownToLine size={12} /></button>
                </div>

                {/* Opacity & Corner Radius */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Opasitas</span>
                    <span className="font-mono tabular-nums">{Math.round((primaryNode.opacity ?? 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((primaryNode.opacity ?? 1) * 100)}
                    onChange={(e) => updateSelectedNodes({ opacity: Number(e.target.value) / 100 })}
                    className="w-full accent-[#FF5364]"
                  />
                </div>
                {(primaryNode.type === "rect" || primaryNode.type === "image") && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Radius Sudut</span>
                      <span className="font-mono tabular-nums">{primaryNode.cornerRadius || 0}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={180}
                      value={primaryNode.cornerRadius || 0}
                      onChange={(e) => updateSelectedNodes({ cornerRadius: Number(e.target.value) })}
                      className="w-full accent-[#FF5364]"
                    />
                  </div>
                )}
              </div>

              {/* Fill & Color System */}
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
                        className="h-8 w-10 cursor-pointer rounded border border-slate-200 bg-transparent p-0.5 dark:border-slate-700"
                      />
                      <input
                        value={primaryNode.fill.color || "#0F172A"}
                        onChange={(e) => updateSelectedNodes({ fill: { ...primaryNode.fill, color: e.target.value } })}
                        className="h-8 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setColorModel((m) => (m === "HEX" ? "RGB" : m === "RGB" ? "HSL" : "HEX"))}
                        className="h-8 rounded-lg border border-slate-200 px-2 text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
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
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                        <input
                          type="color"
                          value={primaryNode.fill.gradientFrom || "#0F172A"}
                          onChange={(e) =>
                            updateSelectedNodes({ fill: { ...primaryNode.fill, gradientFrom: e.target.value } })
                          }
                          className="h-5 w-6 cursor-pointer"
                        />
                        <span className="text-[10px] text-slate-500">Mulai</span>
                      </label>
                      <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                        <input
                          type="color"
                          value={primaryNode.fill.gradientTo || "#FF5364"}
                          onChange={(e) =>
                            updateSelectedNodes({ fill: { ...primaryNode.fill, gradientTo: e.target.value } })
                          }
                          className="h-5 w-6 cursor-pointer"
                        />
                        <span className="text-[10px] text-slate-500">Akhir</span>
                      </label>
                    </div>
                    {primaryNode.fill.type === "linear" && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-slate-500">
                          <span>Sudut Gradasi</span>
                          <span className="font-mono">{primaryNode.fill.gradientAngle ?? 135}°</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={primaryNode.fill.gradientAngle ?? 135}
                          onChange={(e) =>
                            updateSelectedNodes({ fill: { ...primaryNode.fill, gradientAngle: Number(e.target.value) } })
                          }
                          className="w-full accent-[#FF5364]"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Recent & Brand Swatches */}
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

              {/* Typography Panel */}
              {primaryNode.type === "text" && (
                <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tipografi Lanjutan</p>
                  <textarea
                    rows={2}
                    value={primaryNode.text || ""}
                    onChange={(e) => updateSelectedNodes({ text: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-800 outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
                        value={primaryNode.fontSize || 36}
                        onChange={(e) => updateSelectedNodes({ fontSize: Math.max(8, Number(e.target.value) || 12) })}
                        className="w-full bg-transparent text-right font-mono text-xs outline-none tabular-nums"
                      />
                    </label>
                    <AppSelect
                      value={String(primaryNode.fontWeight || 600)}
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
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
                      <span className="text-[10px] text-slate-400">LH</span>
                      <input
                        type="number"
                        step="0.05"
                        value={primaryNode.lineHeight || 1.2}
                        onChange={(e) => updateSelectedNodes({ lineHeight: Number(e.target.value) || 1.2 })}
                        className="w-full bg-transparent text-right font-mono text-xs outline-none tabular-nums"
                      />
                    </label>
                    <label className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
                      <span className="text-[10px] text-slate-400">LS</span>
                      <input
                        type="number"
                        step="0.5"
                        value={primaryNode.letterSpacing || 0}
                        onChange={(e) => updateSelectedNodes({ letterSpacing: Number(e.target.value) || 0 })}
                        className="w-full bg-transparent text-right font-mono text-xs outline-none tabular-nums"
                      />
                    </label>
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
                            : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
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

              {/* Stroke & Shadow */}
              <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Stroke &amp; Efek</p>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryNode.strokeColor || "#0F172A"}
                    onChange={(e) => updateSelectedNodes({ strokeColor: e.target.value })}
                    className="h-7 w-8 cursor-pointer rounded border border-slate-200 dark:border-slate-700"
                  />
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={primaryNode.strokeWidth || 0}
                    onChange={(e) => updateSelectedNodes({ strokeWidth: Number(e.target.value) || 0 })}
                    className="h-7 w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                    title="Ketebalan Garis"
                  />
                  <AppSelect
                    value={primaryNode.strokeStyle || "solid"}
                    onValueChange={(v) => updateSelectedNodes({ strokeStyle: v as any })}
                    options={[
                      { value: "solid", label: "Solid" },
                      { value: "dashed", label: "Dashed" },
                      { value: "dotted", label: "Dotted" },
                    ]}
                    className="h-7 flex-1 text-[11px]"
                  />
                </div>
                <label className="flex items-center justify-between pt-1 cursor-pointer">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Drop Shadow</span>
                  <input
                    type="checkbox"
                    checked={Boolean(primaryNode.shadowEnabled)}
                    onChange={(e) => updateSelectedNodes({ shadowEnabled: e.target.checked })}
                    className="accent-[#FF5364]"
                  />
                </label>
              </div>
            </>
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
                  className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Ubah Ukuran Preset</label>
                <AppSelect
                  value="custom"
                  onValueChange={(pid) => {
                    const p = ARTBOARD_PRESETS.find((x) => x.id === pid);
                    if (!p || pid === "custom") return;
                    updateData((prev) => ({
                      ...prev,
                      artboards: prev.artboards.map((a) =>
                        a.id === activeArtboard.id ? { ...a, width: p.width, height: p.height } : a
                      ),
                    }));
                  }}
                  options={ARTBOARD_PRESETS.map((p) => ({ value: p.id, label: `${p.name} (${p.width}×${p.height})` }))}
                  className="h-8 w-full text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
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
                <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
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
                  className="h-8 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Geser Kiri
                </button>
                <button
                  type="button"
                  onClick={() => handleReorderArtboard(activeArtboard.id, 1)}
                  className="h-8 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Geser Kanan
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicateArtboard(activeArtboard.id)}
                  className="flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Copy size={12} />
                  <span>Duplikat</span>
                </button>
                <button
                  type="button"
                  disabled={data.artboards.length <= 1}
                  onClick={() => handleDeleteArtboard(activeArtboard.id)}
                  className="flex h-8 items-center justify-center gap-1 rounded-lg border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-900/50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  <Trash2 size={12} />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </aside>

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

      {/* MULTI-ARTBOARD EXPORT MODAL */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Ekspor Graphic Design</h3>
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
                  <input
                    type="checkbox"
                    checked={expTransparent}
                    onChange={(e) => setExpTransparent(e.target.checked)}
                    className="accent-[#FF5364]"
                  />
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
              <button
                type="button"
                onClick={onCloseExportModal}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
              >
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
