import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Cloud,
  Copy,
  Download,
  FileCheck2,
  FilePlus2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  Grid,
  History,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  List,
  Menu,
  MessageSquare,
  Moon,
  MoreHorizontal,
  Palette,
  PenTool,
  Play,
  Plus,
  Presentation,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { Avatar, VerifiedBadge, getAvailabilityStatusMeta } from "../../components/common";
import { AppSelect } from "../../components/ui/select";

const UserAvatar = Avatar as React.ComponentType<{ user?: any; size?: number; showStatus?: boolean; className?: string }>;
const UserVerifiedBadge = VerifiedBadge as React.ComponentType<{ user?: any; size?: number; className?: string }>;
import {
  type AiStatusInfo,
  type BrandKit,
  type GraphicProjectData,
  type StudioAsset,
  type StudioConsoleConfig,
  type StudioFolder,
  type StudioModuleId,
  type StudioProject,
  type StudioProjectSummary,
  type StudioTemplate,
} from "./studioTypes";
import {
  BUILTIN_STUDIO_TEMPLATES,
  createBlankGraphicData,
  createDefaultDataForModule,
  createPhotoGraphicData,
  photoProjectToGraphicProject,
} from "./studioTemplatesData";
import { triggerDownload } from "./studioExporters";
import GraphicDesignEditor from "./modules/GraphicDesignEditor";
import VideoEditor from "./modules/VideoEditor";
import PresentationBuilder from "./modules/PresentationBuilder";
import DocumentEditor from "./modules/DocumentEditor";

type HubSection = "projects" | "templates" | "brand" | "assets" | "trash" | "exports";

const MODULE_META: Record<
  StudioModuleId,
  { label: string; short: string; desc: string; icon: any; accent: string }
> = {
  graphic: {
    label: "Graphic & Photo Studio",
    short: "Desain & Foto",
    desc: "Multi-artboard, retouch foto, color grading, vektor & ekspor presisi",
    icon: PenTool,
    accent: "#FF5364",
  },
  photo: {
    label: "Photo Studio",
    short: "Edit Foto",
    desc: "Retouching non-destruktif, Curves, Levels, HSL, Filter & Layer",
    icon: SlidersHorizontal,
    accent: "#0F172A",
  },
  video: {
    label: "Video Editor",
    short: "Video",
    desc: "Timeline multitrack, keyframe, transisi & render WebM",
    icon: Film,
    accent: "#7C3AED",
  },
  presentation: {
    label: "Presentation Builder",
    short: "Presentasi",
    desc: "Slide 16:9, grafik data, tabel, presenter mode & ekspor PPTX/PDF",
    icon: Presentation,
    accent: "#2563EB",
  },
  document: {
    label: "Document Editor",
    short: "Dokumen",
    desc: "Dokumen A4/Letter berhalaman, outline otomatis & ekspor DOCX/PDF",
    icon: FileText,
    accent: "#16A34A",
  },
};

const TEMPLATE_CATEGORIES = [
  "Semua",
  "Sosial Media",
  "Presentasi",
  "Konten Video",
  "Digital Ads",
  "Cetak",
  "Branding",
  "Event",
  "Lainnya",
];

interface QuickPresetCard {
  id: string;
  label: string;
  dimLabel: string;
  category: string;
  icon: any;
  bgTint: string;
  iconBg: string;
  iconColor: string;
  isBlank?: boolean;
  onLaunch: () => void;
}

function formatDateShort(iso?: string): string {
  if (!iso) return "Baru saja";
  try {
    return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return iso;
  }
}

function getImageDimensionsFromUrl(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1200, height: img.naturalHeight || 800 });
    img.onerror = () => resolve({ width: 1200, height: 800 });
    img.src = url;
  });
}

function normalizeProjectForUnifiedEditor(proj: StudioProject): StudioProject {
  if (proj.module === "photo" && proj.data && !proj.data.artboards) {
    return {
      ...proj,
      data: photoProjectToGraphicProject(proj.data, proj.name),
    };
  }
  return proj;
}

function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function scanImageMetadataMarkers(bytes: Uint8Array, mime: string): string[] {
  const found = new Set<string>();
  const asciiSlice = (start: number, len: number) => {
    let out = "";
    const end = Math.min(bytes.length, start + len);
    for (let i = start; i < end; i++) out += String.fromCharCode(bytes[i]);
    return out;
  };
  if (mime.includes("jpeg") || mime.includes("jpg") || (bytes[0] === 0xff && bytes[1] === 0xd8)) {
    let i = 2;
    while (i + 4 < bytes.length) {
      if (bytes[i] !== 0xff) break;
      const marker = bytes[i + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker === 0xe1) {
        const hdr = asciiSlice(i + 4, 30);
        if (hdr.startsWith("Exif")) found.add("EXIF / Kamera");
        if (hdr.includes("ns.adobe.com/xap")) found.add("Adobe XMP");
      } else if (marker === 0xed) {
        found.add("IPTC / Photoshop");
      } else if (marker === 0xfe) {
        found.add("Komentar JPEG");
      }
      i += 2 + Math.max(2, segLen);
    }
    const maxScan = Math.min(bytes.length, 65536);
    for (let j = 0; j < maxScan - 4; j++) {
      if (bytes[j] === 71 && bytes[j + 1] === 80 && bytes[j + 2] === 83 && bytes[j + 3] === 0) {
        found.add("Koordinat GPS");
        break;
      }
    }
  } else if (mime.includes("png") || (bytes[0] === 0x89 && bytes[1] === 0x50)) {
    let i = 8;
    while (i + 8 < bytes.length) {
      const len = (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
      const tag = asciiSlice(i + 4, 4);
      if (tag === "eXIf") found.add("PNG EXIF");
      if (tag === "tEXt" || tag === "iTXt" || tag === "zTXt") found.add("PNG Text / Author Metadata");
      if (tag === "IEND" || len < 0) break;
      i += 12 + len;
    }
  } else if (mime.includes("webp")) {
    const hdr = asciiSlice(0, Math.min(bytes.length, 1024));
    if (hdr.includes("EXIF")) found.add("WebP EXIF");
    if (hdr.includes("XMP")) found.add("WebP XMP");
  }
  return Array.from(found);
}

interface MetadataStripResult {
  originalName: string;
  cleanFilename: string;
  width: number;
  height: number;
  originalSize: number;
  cleanSize: number;
  removedTags: string[];
  cleanBlob: Blob;
}

async function stripImageMetadataAndBuildBlob(file: File): Promise<MetadataStripResult> {
  const buf = await file.arrayBuffer();
  const removedTags = scanImageMetadataMarkers(new Uint8Array(buf), file.type || file.name.toLowerCase());
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("File gambar tidak dapat dibaca."));
      el.src = objUrl;
    });
    const w = Math.max(1, img.naturalWidth || 1080);
    const h = Math.max(1, img.naturalHeight || 1350);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, w, h);

    const outMime =
      file.type === "image/png"
        ? "image/png"
        : file.type === "image/webp"
          ? "image/webp"
          : "image/jpeg";
    const ext = outMime === "image/png" ? "png" : outMime === "image/webp" ? "webp" : "jpg";
    const cleanBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Gagal menulis file gambar bersih."))),
        outMime,
        outMime === "image/png" ? undefined : 0.95
      );
    });
    const baseName = file.name.replace(/\.[^/.]+$/, "") || "foto";
    return {
      originalName: file.name,
      cleanFilename: `${baseName}-clean.${ext}`,
      width: w,
      height: h,
      originalSize: file.size,
      cleanSize: cleanBlob.size,
      removedTags,
      cleanBlob,
    };
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function createMultiArtboardCampaignData(): GraphicProjectData {
  const base = createBlankGraphicData(1080, 1350, "Instagram Post 1080×1350");
  base.artboards.push(
    {
      id: "ab_2",
      name: "Story 1080×1920",
      x: 1320,
      y: 100,
      width: 1080,
      height: 1920,
      background: { type: "solid", color: "#0F172A" },
    },
    {
      id: "ab_3",
      name: "Banner 1920×1080",
      x: 2520,
      y: 100,
      width: 1920,
      height: 1080,
      background: { type: "solid", color: "#F8FAFC" },
    }
  );
  base.nodes.push(
    {
      id: "nd_ab2_title",
      artboardId: "ab_2",
      type: "text",
      name: "Story Headline",
      x: 96,
      y: 260,
      width: 880,
      height: 220,
      rotation: 0,
      opacity: 1,
      fill: { type: "solid", color: "#FFFFFF" },
      text: "ASLISPACE\nStory Series",
      fontFamily: "DM Sans",
      fontSize: 78,
      fontWeight: 700,
      lineHeight: 1.1,
      letterSpacing: -1.5,
      textAlign: "left",
    },
    {
      id: "nd_ab3_title",
      artboardId: "ab_3",
      type: "text",
      name: "Banner Title",
      x: 120,
      y: 360,
      width: 1280,
      height: 180,
      rotation: 0,
      opacity: 1,
      fill: { type: "solid", color: "#0F172A" },
      text: "Multi-Format Campaign Ready",
      fontFamily: "DM Sans",
      fontSize: 68,
      fontWeight: 700,
      lineHeight: 1.12,
      letterSpacing: -1.2,
      textAlign: "left",
    }
  );
  return base;
}

export default function AsliStudioConsole() {
  const { me, ws, currentRoomSlug } = useApp() as any;

  // Theme state (default Light Mode per aslistudio direction)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("asli_studio_theme") === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.title = "aslistudio — ASLISPACE";
    const root = document.documentElement;
    const prevHadDark = root.classList.contains("dark");
    if (darkMode) root.classList.add("dark");
    else root.classList.remove("dark");
    try {
      localStorage.setItem("asli_studio_theme", darkMode ? "dark" : "light");
    } catch {}
    return () => {
      if (prevHadDark) root.classList.add("dark");
      else root.classList.remove("dark");
    };
  }, [darkMode]);

  // Bootstrap state
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<StudioProjectSummary[]>([]);
  const [customTemplates, setCustomTemplates] = useState<StudioTemplate[]>([]);
  const [folders, setFolders] = useState<StudioFolder[]>([]);
  const [assets, setAssets] = useState<StudioAsset[]>([]);
  const [brandKit, setBrandKit] = useState<BrandKit>({
    brand_name: "ASLISPACE",
    colors: [
      { id: "c1", name: "Deep Navy", hex: "#0F172A" },
      { id: "c2", name: "ASLISPACE Red", hex: "#FF5364" },
      { id: "c3", name: "Slate Ink", hex: "#334155" },
      { id: "c4", name: "Pure Surface", hex: "#FFFFFF" },
    ],
    fonts: [{ id: "f1", role: "Heading", family: "DM Sans", weight: 700 }],
    logos: [{ id: "l1", name: "ASLISPACE Mark", url: "/assets/aistudio/Asset_1_2x_7df3eec2.png", variant: "dark" }],
  });
  const [studioConfig, setStudioConfig] = useState<StudioConsoleConfig>({
    hero_eyebrow: "Mulai Membuat",
    hero_title: "Desain, Edit Foto, dalam Satu Editor",
    hero_subtitle: "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace.",
    hero_banner_url: "",
    studio_logo_url: "",
  });
  const [exportsLog, setExportsLog] = useState<any[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatusInfo>({
    configured: false,
    provider: null,
    message: "AI Photo Studio siap (Hapus Background & Expand Gambar).",
  });

  // Hub UI state
  const [hubSection, setHubSection] = useState<HubSection>("projects");
  const [activeFolderId, setActiveFolderId] = useState<string>("all");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [templateCategory, setTemplateCategory] = useState<string>("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"updated" | "name">("updated");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [customizeModalOpen, setCustomizeModalOpen] = useState(false);
  const [configDraft, setConfigDraft] = useState<StudioConsoleConfig>({
    hero_eyebrow: "Mulai Membuat",
    hero_title: "Desain, Edit Foto, dalam Satu Editor",
    hero_subtitle: "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace.",
    hero_banner_url: "",
    studio_logo_url: "",
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [strippingMeta, setStrippingMeta] = useState(false);
  const [strippedMetaResult, setStrippedMetaResult] = useState<MetadataStripResult | null>(null);

  // Hub Popovers & Refs
  const [newDesignMenuOpen, setNewDesignMenuOpen] = useState(false);
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [projectMenuOpenId, setProjectMenuOpenId] = useState<string | null>(null);
  const [headerMoreOpen, setHeaderMoreOpen] = useState(false);

  // Active Project Editor state + Undo/Redo stack
  const [activeProject, setActiveProject] = useState<StudioProject | null>(null);
  const [editorInitialTab, setEditorInitialTab] = useState<"properties" | "adjust" | "effects" | "retouch" | "layers">("properties");
  const [editorDrawerOpen, setEditorDrawerOpen] = useState(true);
  const [undoStack, setUndoStack] = useState<any[]>([]);
  const [redoStack, setRedoStack] = useState<any[]>([]);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved">("saved");
  const [editorZoom, setEditorZoom] = useState(0.58);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [presenterMode, setPresenterMode] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [versionsModalOpen, setVersionsModalOpen] = useState(false);
  const [saveTplModalOpen, setSaveTplModalOpen] = useState(false);
  const [tplNameDraft, setTplNameDraft] = useState("");
  const [tplCatDraft, setTplCatDraft] = useState("Kustom Tim");
  const [commentText, setCommentText] = useState("");
  const [newBrandColorHex, setNewBrandColorHex] = useState("#2563EB");
  const [newBrandColorName, setNewBrandColorName] = useState("");

  const autosaveTimerRef = useRef<any>(null);
  const lastUndoAtRef = useRef<number>(0);
  const assetUploadRef = useRef<HTMLInputElement>(null);
  const brandLogoUploadRef = useRef<HTMLInputElement>(null);
  const deviceImportInputRef = useRef<HTMLInputElement>(null);
  const metaStripInputRef = useRef<HTMLInputElement>(null);
  const heroBannerUploadRef = useRef<HTMLInputElement>(null);
  const studioLogoUploadRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const presetStripRef = useRef<HTMLDivElement>(null);

  // Lazy-load decorative aslistudio fonts when Console mounts (keeps main ASLISPACE boot fast)
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (document.getElementById("aslistudio-extended-fonts")) return;
    const link = document.createElement("link");
    link.id = "aslistudio-extended-fonts";
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Anton&family=Archivo+Black&family=Bebas+Neue&family=Big+Shoulders+Display:wght@700;800&family=Bodoni+Moda:ital,wght@0,500;0,700;1,500;1,700&family=Caveat:wght@600;700&family=Cinzel:wght@600;700&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,700&family=DM+Serif+Display:ital@0;1&family=Dancing+Script:wght@600;700&family=Fraunces:ital,wght@0,600;0,700;1,600;1,700&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;600;700&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,400;0,600;0,700;1,400;1,600&family=Manrope:wght@500;600;700;800&family=Oswald:wght@500;600;700&family=Outfit:wght@500;600;700;800&family=Pacifico&family=Sacramento&family=Space+Grotesk:wght@500;600;700&family=Syne:wght@600;700;800&family=Unbounded:wght@500;700;800&display=swap";
    document.head.appendChild(link);
  }, []);

  // Close open popovers/dropdowns on outside pointerdown or Escape
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-studio-popover='true']")) return;
      setNewDesignMenuOpen(false);
      setNotifPopoverOpen(false);
      setProjectMenuOpenId(null);
      setHeaderMoreOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNewDesignMenuOpen(false);
        setNotifPopoverOpen(false);
        setProjectMenuOpenId(null);
        setHeaderMoreOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const canAccessStudio = useMemo(() => {
    if (!me?.user_id) return false;
    if (ws?.studio_enabled === false) return false;
    const role = String(me?.role || "").toLowerCase();
    return role === "super_admin" || me?.can_access_mini_studio === true;
  }, [me, ws]);

  const fetchBootstrap = useCallback(async () => {
    try {
      const { data } = await api.get("/asli-studio/bootstrap");
      setProjects(data.projects || []);
      setCustomTemplates(data.custom_templates || []);
      setFolders(data.folders || []);
      setAssets(data.assets || []);
      if (data.brand_kit) setBrandKit(data.brand_kit);
      if (data.studio_config) {
        setStudioConfig(data.studio_config);
        setConfigDraft(data.studio_config);
      }
      setExportsLog(data.exports || []);
      if (data.ai_status) setAiStatus(data.ai_status);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal memuat aslistudio.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canAccessStudio) {
      fetchBootstrap();
    } else {
      setLoading(false);
    }
  }, [canAccessStudio, fetchBootstrap]);

  // Ctrl+K shortcut in Homepage Console to focus Search
  useEffect(() => {
    if (activeProject) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeProject]);

  // Autosave active project after 1.1s idle
  const persistProjectNow = useCallback(async (proj: StudioProject) => {
    setSaveState("saving");
    try {
      const { data } = await api.patch(`/asli-studio/projects/${proj.id}`, {
        name: proj.name,
        data: proj.data,
        share_settings: proj.share_settings,
      });
      setProjects((prev) =>
        prev.map((p) => (p.id === proj.id ? { ...p, name: data.name, updated_at: data.updated_at } : p))
      );
      setSaveState("saved");
    } catch {
      setSaveState("unsaved");
    }
  }, []);

  const handleProjectDataChange = useCallback(
    (nextData: any) => {
      const now = Date.now();
      const shouldPushUndo = now - lastUndoAtRef.current > 450;
      lastUndoAtRef.current = now;

      setActiveProject((prev) => {
        if (!prev) return prev;
        if (shouldPushUndo) {
          setUndoStack((u) => [...u.slice(-29), prev.data]);
          setRedoStack([]);
        }
        const updated = { ...prev, data: nextData, updated_at: new Date().toISOString() };
        setSaveState("unsaved");
        if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = setTimeout(() => {
          persistProjectNow(updated);
        }, 1400);
        return updated;
      });
    },
    [persistProjectNow]
  );

  const handleUndo = useCallback(() => {
    if (!activeProject || undoStack.length === 0) return;
    const prevData = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, activeProject.data]);
    const updated = { ...activeProject, data: prevData };
    setActiveProject(updated);
    persistProjectNow(updated);
  }, [activeProject, undoStack, persistProjectNow]);

  const handleRedo = useCallback(() => {
    if (!activeProject || redoStack.length === 0) return;
    const nextData = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, activeProject.data]);
    const updated = { ...activeProject, data: nextData };
    setActiveProject(updated);
    persistProjectNow(updated);
  }, [activeProject, redoStack, persistProjectNow]);

  // Global Undo/Redo/Save shortcuts when editing
  useEffect(() => {
    if (!activeProject) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((mod && e.key.toLowerCase() === "y") || (mod && e.shiftKey && e.key.toLowerCase() === "z")) {
        e.preventDefault();
        handleRedo();
      } else if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        persistProjectNow(activeProject);
        toast.success("Proyek tersimpan.");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeProject, handleUndo, handleRedo, persistProjectNow]);

  // Create & Open Project (Routes photo templates/actions smoothly into unified Graphic + Photo flow)
  const createAndOpenProject = useCallback(
    async (
      moduleId: StudioModuleId,
      name?: string,
      templateData?: any,
      initialTab: "properties" | "adjust" | "effects" | "retouch" | "layers" = "properties"
    ) => {
      try {
        const isUnifiedPhoto = moduleId === "photo";
        const effectiveModule: StudioModuleId = isUnifiedPhoto ? "graphic" : moduleId;
        let preparedData: any;
        if (templateData) {
          const cloned = JSON.parse(JSON.stringify(templateData));
          preparedData = isUnifiedPhoto && !cloned.artboards ? photoProjectToGraphicProject(cloned, name || "Edit Foto") : cloned;
        } else {
          preparedData = isUnifiedPhoto ? createPhotoGraphicData() : createDefaultDataForModule(effectiveModule);
        }

        const payload = {
          module: effectiveModule,
          name: name || (isUnifiedPhoto ? "Edit Foto Studio" : "Graphic Design Baru"),
          folder_id: activeFolderId !== "all" && activeFolderId !== "starred" ? activeFolderId : null,
          data: preparedData,
        };
        const { data } = await api.post("/asli-studio/projects", payload);
        setProjects((prev) => [data, ...prev]);
        setEditorInitialTab(isUnifiedPhoto ? (initialTab === "properties" ? "adjust" : initialTab) : initialTab);
        setEditorDrawerOpen(true);
        setActiveProject(normalizeProjectForUnifiedEditor(data));
        setUndoStack([]);
        setRedoStack([]);
        setSaveState("saved");
        setEditorZoom(isUnifiedPhoto ? 0.68 : 0.56);
        setNewDesignMenuOpen(false);
        setHeaderMoreOpen(false);
      } catch (err: any) {
        toast.error(err?.response?.data?.detail || "Gagal membuat proyek baru.");
      }
    },
    [activeFolderId]
  );

  const openExistingProject = useCallback(async (id: string) => {
    try {
      const { data } = await api.get(`/asli-studio/projects/${id}`);
      const normalized = normalizeProjectForUnifiedEditor(data);
      const hasOnlyImage =
        (data.module === "photo") ||
        (normalized.data?.nodes?.length > 0 && normalized.data.nodes.every((n: any) => n.type === "image"));
      setEditorInitialTab(hasOnlyImage ? "adjust" : "properties");
      setEditorDrawerOpen(true);
      setActiveProject(normalized);
      setUndoStack([]);
      setRedoStack([]);
      setSaveState("saved");
      setEditorZoom(0.58);
      setHeaderMoreOpen(false);
    } catch {
      toast.error("Gagal membuka proyek.");
    }
  }, []);

  // Shared Asset Uploader across all modules
  const handleUploadAsset = useCallback(async (file: File): Promise<StudioAsset | null> => {
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data: up } = await api.post("/upload", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const url = up.url || `/api/files/${up.id}`;
      const type: StudioAsset["type"] = file.type.startsWith("video/")
        ? "video"
        : file.type.startsWith("audio/")
          ? "audio"
          : file.type.includes("svg")
            ? "vector"
            : "image";
      const { data: saved } = await api.post("/asli-studio/assets", {
        name: file.name,
        type,
        category: "Unggahan",
        url,
        mime_type: file.type,
        size: file.size,
      });
      setAssets((prev) => [saved, ...prev]);
      toast.success(`Aset "${file.name}" ditambahkan ke pustaka.`);
      return saved;
    } catch {
      toast.error("Gagal mengunggah aset.");
      return null;
    }
  }, []);

  // Device file import -> opens directly inside Unified Graphic + Photo Editor on Adjust tab!
  const handleOpenDeviceImageFile = useCallback(
    async (file: File) => {
      const saved = await handleUploadAsset(file);
      if (!saved) return;
      const dims = await getImageDimensionsFromUrl(saved.url);
      const cleanName = file.name.replace(/\.[^/.]+$/, "") || "Foto Impor";
      const data = createPhotoGraphicData(saved.url, Math.min(2400, Math.max(600, dims.width)), Math.min(2400, Math.max(450, dims.height)));
      await createAndOpenProject("graphic", cleanName, data, "adjust");
    },
    [handleUploadAsset, createAndOpenProject]
  );

  const handleStripImageMetadataFile = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Pilih file gambar JPG, PNG, atau WebP.");
      return;
    }
    setStrippingMeta(true);
    try {
      const res = await stripImageMetadataAndBuildBlob(file);
      setStrippedMetaResult(res);
      triggerDownload(res.cleanBlob, res.cleanFilename);
      toast.success(`Metadata bersih! Mengunduh ${res.cleanFilename}`);
    } catch (err: any) {
      toast.error(err?.message || "Gagal membersihkan metadata gambar.");
    } finally {
      setStrippingMeta(false);
    }
  }, []);

  const handleSaveStudioConfig = async () => {
    if (savingConfig) return;
    setSavingConfig(true);
    try {
      const { data } = await api.patch("/asli-studio/config", configDraft);
      setStudioConfig(data);
      setConfigDraft(data);
      setCustomizeModalOpen(false);
      toast.success("Tampilan beranda & logo aslistudio diperbarui.");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal menyimpan kustomisasi tampilan.");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleLogExport = useCallback(
    async (format: string, detail: string) => {
      if (!activeProject) return;
      toast.success(`Ekspor ${format} berhasil (${detail}).`);
      try {
        const { data } = await api.post("/asli-studio/exports", {
          project_id: activeProject.id,
          project_name: activeProject.name,
          module: activeProject.module,
          format,
          detail,
        });
        setExportsLog((prev) => [data, ...prev]);
      } catch {}
    },
    [activeProject]
  );

  const handleSaveAsTemplate = async () => {
    if (!activeProject) return;
    try {
      const { data } = await api.post("/asli-studio/templates", {
        name: tplNameDraft.trim() || `${activeProject.name} Template`,
        module: activeProject.module,
        category: tplCatDraft.trim() || "Kustom Tim",
        description: `Template dari proyek ${activeProject.name}`,
        accent: MODULE_META[activeProject.module].accent,
        data: activeProject.data,
      });
      setCustomTemplates((prev) => [data, ...prev]);
      setSaveTplModalOpen(false);
      setTplNameDraft("");
      toast.success("Template kustom berhasil dipublikasikan ke Template Center.");
    } catch {
      toast.error("Gagal menyimpan template.");
    }
  };

  const handleCreateSnapshot = async () => {
    if (!activeProject) return;
    try {
      const { data } = await api.post(`/asli-studio/projects/${activeProject.id}/versions`, {
        label: `Snapshot ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`,
        data: activeProject.data,
      });
      setActiveProject((p) => (p ? { ...p, versions: data.versions } : p));
      toast.success("Versi snapshot disimpan.");
    } catch {
      toast.error("Gagal menyimpan versi.");
    }
  };

  const handleAddComment = async () => {
    if (!activeProject || !commentText.trim()) return;
    try {
      const { data } = await api.post(`/asli-studio/projects/${activeProject.id}/comments`, {
        text: commentText.trim(),
      });
      setActiveProject((p) => (p ? { ...p, comments: data.comments } : p));
      setCommentText("");
    } catch {
      toast.error("Gagal mengirim komentar.");
    }
  };

  const closeActiveEditorToConsole = useCallback(() => {
    if (activeProject) {
      persistProjectNow(activeProject);
    }
    setActiveProject(null);
    setPresenterMode(false);
    setExportModalOpen(false);
    setHeaderMoreOpen(false);
  }, [activeProject, persistProjectNow]);

  const allTemplates = useMemo(
    () => [...customTemplates, ...BUILTIN_STUDIO_TEMPLATES],
    [customTemplates]
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects
      .filter((p) => (hubSection === "trash" ? Boolean(p.trashed) : !p.trashed))
      .filter((p) => {
        if (moduleFilter === "all") return true;
        if (moduleFilter === "graphic") return p.module === "graphic" || p.module === "photo";
        return p.module === moduleFilter;
      })
      .filter((p) => {
        if (hubSection !== "projects") return true;
        if (activeFolderId === "starred") return Boolean(p.starred);
        if (activeFolderId !== "all") return p.folder_id === activeFolderId;
        return true;
      })
      .filter((p) => (!q ? true : p.name.toLowerCase().includes(q)))
      .sort((a, b) =>
        sortBy === "name"
          ? a.name.localeCompare(b.name)
          : new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
      );
  }, [projects, hubSection, moduleFilter, activeFolderId, searchQuery, sortBy]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTemplates
      .filter((t) => {
        if (moduleFilter === "all") return true;
        if (moduleFilter === "graphic") return t.module === "graphic" || t.module === "photo";
        return t.module === moduleFilter;
      })
      .filter((t) =>
        !q
          ? true
          : t.name.toLowerCase().includes(q) ||
            t.category.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q)
      );
  }, [allTemplates, moduleFilter, searchQuery]);

  // Preset Strip matching image_3e984a21.png
  const quickPresets: QuickPresetCard[] = useMemo(
    () => [
      {
        id: "preset_blank",
        label: "Buat dari Kosong",
        dimLabel: "1080 × 1350",
        category: "Semua",
        icon: Plus,
        bgTint: "#F8FAFC",
        iconBg: "transparent",
        iconColor: "#64748B",
        isBlank: true,
        onLaunch: () => createAndOpenProject("graphic", "Desain Baru", createBlankGraphicData(1080, 1350, "Instagram Post"), "properties"),
      },
      {
        id: "preset_ig_post",
        label: "Instagram Post",
        dimLabel: "(1080 × 1350)",
        category: "Sosial Media",
        icon: ImageIcon,
        bgTint: "#FCE7F3",
        iconBg: "#EC4899",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("graphic", "Instagram Post", createBlankGraphicData(1080, 1350, "Instagram Post"), "properties"),
      },
      {
        id: "preset_ig_story",
        label: "Instagram Story",
        dimLabel: "(1080 × 1920)",
        category: "Sosial Media",
        icon: LayoutTemplate,
        bgTint: "#FFEDD5",
        iconBg: "#F97316",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("graphic", "Instagram Story", createBlankGraphicData(1080, 1920, "Instagram Story"), "properties"),
      },
      {
        id: "preset_reels",
        label: "Reels / Short Video",
        dimLabel: "(1080 × 1920)",
        category: "Konten Video",
        icon: Play,
        bgTint: "#F3E8FF",
        iconBg: "#9333EA",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("video", "Reels / Short Video"),
      },
      {
        id: "preset_presentation",
        label: "Presentasi",
        dimLabel: "(16:9)",
        category: "Presentasi",
        icon: Presentation,
        bgTint: "#DBEAFE",
        iconBg: "#3B82F6",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("presentation", "Presentasi 16:9"),
      },
      {
        id: "preset_poster",
        label: "Poster",
        dimLabel: "(A3)",
        category: "Cetak",
        icon: Layers,
        bgTint: "#FFE4E6",
        iconBg: "#FF5364",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("graphic", "Poster A3", createBlankGraphicData(1191, 1684, "Poster A3"), "properties"),
      },
      {
        id: "preset_banner",
        label: "Banner",
        dimLabel: "(1920 × 1080)",
        category: "Digital Ads",
        icon: Sparkles,
        bgTint: "#DCFCE7",
        iconBg: "#22C55E",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("graphic", "Banner 1920×1080", createBlankGraphicData(1920, 1080, "Banner Wide"), "properties"),
      },
      {
        id: "preset_doc",
        label: "Dokumen",
        dimLabel: "(A4)",
        category: "Branding",
        icon: FileText,
        bgTint: "#EDE9FE",
        iconBg: "#7C3AED",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("document", "Dokumen A4"),
      },
      {
        id: "preset_brand_card",
        label: "Brand Kit & Kartu",
        dimLabel: "(1050 × 600)",
        category: "Branding",
        icon: Sparkles,
        bgTint: "#FEF3C7",
        iconBg: "#D97706",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("graphic", "Brand Card", createBlankGraphicData(1050, 600, "Brand Card"), "properties"),
      },
      {
        id: "preset_event_flyer",
        label: "Undangan & Event",
        dimLabel: "(1080 × 1350)",
        category: "Event",
        icon: BookmarkPlus,
        bgTint: "#FCE7F3",
        iconBg: "#E11D48",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("graphic", "Poster Event", createBlankGraphicData(1080, 1350, "Event Flyer"), "properties"),
      },
      {
        id: "preset_yt_thumb",
        label: "Thumbnail & Lainnya",
        dimLabel: "(1280 × 720)",
        category: "Lainnya",
        icon: LayoutTemplate,
        bgTint: "#E0F2FE",
        iconBg: "#0284C7",
        iconColor: "#FFFFFF",
        onLaunch: () => createAndOpenProject("graphic", "YouTube Thumbnail", createBlankGraphicData(1280, 720, "YouTube Thumbnail"), "properties"),
      },
    ],
    [createAndOpenProject]
  );

  const visiblePresets = useMemo(() => {
    if (templateCategory === "Semua") return quickPresets;
    const matched = quickPresets.filter((p) => p.isBlank || p.category === templateCategory);
    return matched.length > 1 ? matched : quickPresets;
  }, [quickPresets, templateCategory]);

  // Access Gate
  if (!loading && !canAccessStudio) {
    const backHref = currentRoomSlug ? `/w/${currentRoomSlug}` : "/";
    return (
      <div
        className="flex h-[100dvh] w-full items-center justify-center bg-[#F5F7FB] p-6 text-slate-900 dark:bg-[#0D121D] dark:text-white"
        style={{ fontFamily: '"DM Sans", "Plus Jakarta Sans", sans-serif' }}
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-[#151C2C]">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#0F172A] text-[#FF5364]">
            <Palette size={22} />
          </div>
          <h1 className="text-base font-bold">Akses Terbatas — aslistudio</h1>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Platform aslistudio hanya dapat diakses oleh anggota yang memiliki izin Studio dari Super Admin.
          </p>
          <a
            href={backHref}
            className="mt-5 inline-flex h-9 items-center justify-center rounded-lg bg-[#0F172A] px-5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364]"
          >
            Kembali ke Workspace
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#F5F7FB] text-slate-900 dark:bg-[#0D121D] dark:text-slate-100 animate-crossfade"
      style={{ fontFamily: '"DM Sans", "Plus Jakarta Sans", sans-serif' }}
      data-testid="asli-studio-console"
    >
      {/* Hidden device file picker shared across Hero & Quick Actions */}
      <input
        ref={deviceImportInputRef}
        type="file"
        accept="image/*,.svg"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) await handleOpenDeviceImageFile(f);
        }}
      />

      {/* ====================================================== */}
      {/* ACTIVE EDITOR MODE                                     */}
      {/* ====================================================== */}
      {activeProject ? (
        <>
          {/* TOP BAR ROW 1 (Matched to image_41f8651f.png) */}
          <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-[#151C2C]">
            {/* Left Group: Hamburger + Brand + Divider + Editable Title + Cloud Status */}
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (activeProject.module === "graphic" || activeProject.module === "photo") {
                    setEditorDrawerOpen((v) => !v);
                  } else {
                    closeActiveEditorToConsole();
                  }
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                title={
                  activeProject.module === "graphic" || activeProject.module === "photo"
                    ? "Buka/Tutup Panel Aset"
                    : "Kembali ke Console"
                }
              >
                <Menu size={17} />
              </button>

              <button
                type="button"
                onClick={closeActiveEditorToConsole}
                className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                title="Kembali ke Beranda aslistudio"
              >
                <ArrowLeft size={14} />
              </button>

              <button
                type="button"
                onClick={closeActiveEditorToConsole}
                className="flex items-center gap-2.5 rounded-lg pr-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                title="Kembali ke Beranda aslistudio"
              >
                {studioConfig.studio_logo_url ? (
                  <img src={studioConfig.studio_logo_url} alt="aslistudio" className="h-8 w-8 rounded-full object-cover border border-slate-200 dark:border-slate-700" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF5364] text-[11px] font-extrabold text-white">
                    AS
                  </span>
                )}
                <div className="hidden sm:flex flex-col items-start leading-none">
                  <span className="text-[14px] font-extrabold tracking-tight text-slate-900 dark:text-white">aslistudio</span>
                  <span className="text-[11px] font-medium text-sub">@aslistudio</span>
                </div>
              </button>

              <div className="mx-1 hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-700" />

              <div className="flex items-center gap-1.5">
                <input
                  value={activeProject.name}
                  onChange={(e) => {
                    const next = { ...activeProject, name: e.target.value };
                    setActiveProject(next);
                    setSaveState("unsaved");
                  }}
                  onBlur={() => persistProjectNow(activeProject)}
                  className="h-8 w-36 sm:w-52 truncate rounded-lg border border-transparent bg-transparent px-2 text-xs font-bold text-slate-900 hover:border-slate-200 focus:border-[#FF5364] focus:bg-slate-50 focus:outline-none dark:text-white dark:hover:border-slate-700 dark:focus:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => persistProjectNow(activeProject)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                  title="Simpan proyek ke cloud (Ctrl+S)"
                >
                  <Cloud size={15} className={saveState === "saving" ? "animate-pulse text-[#FF5364]" : ""} />
                </button>
              </div>
            </div>

            {/* Right Actions: Undo, Redo, ✓ Tersimpan, Bagikan, Ekspor ⌄, Menu Chevron */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                title="Undo (Ctrl+Z)"
              >
                <Undo2 size={15} />
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                title="Redo (Ctrl+Y)"
              >
                <Redo2 size={15} />
              </button>

              <button
                type="button"
                onClick={() => persistProjectNow(activeProject)}
                className="hidden md:inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                title="Status Penyimpanan (Klik untuk simpan manual)"
              >
                {saveState === "saving" ? (
                  <span>Menyimpan...</span>
                ) : saveState === "saved" ? (
                  <>
                    <Check size={14} className="text-emerald-600" />
                    <span>Tersimpan</span>
                  </>
                ) : (
                  <>
                    <Save size={14} className="text-amber-500" />
                    <span>Belum Tersimpan</span>
                  </>
                )}
              </button>

              {activeProject.module === "presentation" && (
                <button
                  type="button"
                  onClick={() => setPresenterMode(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Play size={12} />
                  <span className="hidden sm:inline">Presentasi</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Share2 size={13} />
                <span className="hidden sm:inline">Bagikan</span>
              </button>

              <button
                type="button"
                onClick={() => setExportModalOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#FF5364] px-3.5 text-xs font-bold text-white hover:bg-[#F04456] cursor-pointer whitespace-nowrap"
              >
                <Download size={13} />
                <span>Ekspor</span>
                <ChevronDown size={12} className="opacity-85" />
              </button>

              {/* More actions menu (Version History, Save as Template, Theme, Console) */}
              <div className="relative" data-studio-popover="true">
                <button
                  type="button"
                  onClick={() => setHeaderMoreOpen((v) => !v)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                  title="Opsi Proyek & Tampilan"
                >
                  <ChevronDown size={14} />
                </button>
                {headerMoreOpen && (
                  <div className="absolute right-0 top-10 z-50 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#151C2C]">
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMoreOpen(false);
                        setTplNameDraft(`${activeProject.name} Template`);
                        setSaveTplModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <BookmarkPlus size={14} className="text-[#FF5364]" />
                      <span>Jadikan Template</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMoreOpen(false);
                        setVersionsModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <History size={14} />
                      <span>Riwayat Versi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDarkMode((d) => !d);
                        setHeaderMoreOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {darkMode ? <Sun size={14} /> : <Moon size={14} />}
                      <span>{darkMode ? "Mode Terang (Light)" : "Mode Gelap (Dark)"}</span>
                    </button>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      onClick={closeActiveEditorToConsole}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <ArrowLeft size={14} />
                      <span>Kembali ke Beranda</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* ACTIVE MODULE WORKSPACE (Graphic & Photo Unified in GraphicDesignEditor) */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {(activeProject.module === "graphic" || activeProject.module === "photo") && (
              <GraphicDesignEditor
                key={activeProject.id}
                data={activeProject.data}
                onChange={handleProjectDataChange}
                brandKit={brandKit}
                assets={assets}
                onUploadAsset={handleUploadAsset}
                projectName={activeProject.name}
                onExportLogged={handleLogExport}
                exportModalOpen={exportModalOpen}
                onOpenExportModal={() => setExportModalOpen(true)}
                onCloseExportModal={() => setExportModalOpen(false)}
                zoom={editorZoom}
                onZoomChange={setEditorZoom}
                aiStatus={aiStatus}
                initialRightTab={editorInitialTab}
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                onSaveNow={() => {
                  persistProjectNow(activeProject);
                  toast.success("Proyek tersimpan.");
                }}
                onBackToConsole={closeActiveEditorToConsole}
                darkMode={darkMode}
                onToggleDarkMode={() => setDarkMode((d) => !d)}
                drawerOpenExternal={editorDrawerOpen}
              />
            )}
            {activeProject.module === "video" && (
              <VideoEditor
                key={activeProject.id}
                data={activeProject.data}
                onChange={handleProjectDataChange}
                assets={assets}
                onUploadAsset={handleUploadAsset}
                projectName={activeProject.name}
                onExportLogged={handleLogExport}
                exportModalOpen={exportModalOpen}
                onCloseExportModal={() => setExportModalOpen(false)}
              />
            )}
            {activeProject.module === "presentation" && (
              <PresentationBuilder
                key={activeProject.id}
                data={activeProject.data}
                onChange={handleProjectDataChange}
                assets={assets}
                onUploadAsset={handleUploadAsset}
                projectName={activeProject.name}
                onExportLogged={handleLogExport}
                exportModalOpen={exportModalOpen}
                onCloseExportModal={() => setExportModalOpen(false)}
                presenterMode={presenterMode}
                onPresenterModeChange={setPresenterMode}
              />
            )}
            {activeProject.module === "document" && (
              <DocumentEditor
                key={activeProject.id}
                data={activeProject.data}
                onChange={handleProjectDataChange}
                onUploadAsset={handleUploadAsset}
                projectName={activeProject.name}
                onExportLogged={handleLogExport}
                exportModalOpen={exportModalOpen}
                onCloseExportModal={() => setExportModalOpen(false)}
              />
            )}
          </div>

          {/* SHARE & COMMENTS MODAL */}
          {shareModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
              <div className="flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                  <h3 className="text-sm font-bold">Bagikan &amp; Komentar Proyek</h3>
                  <button type="button" onClick={() => setShareModalOpen(false)} className="text-slate-400 cursor-pointer"><X size={16} /></button>
                </div>
                <div className="mt-4 space-y-3 text-xs">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-500">Izin Akses</label>
                    <AppSelect
                      value={activeProject.share_settings?.visibility || "workspace"}
                      onValueChange={(v) => {
                        const updated = {
                          ...activeProject,
                          share_settings: { ...(activeProject.share_settings || { allow_comments: true }), visibility: v as any },
                        };
                        setActiveProject(updated);
                        persistProjectNow(updated);
                      }}
                      options={[
                        { value: "private", label: "Pribadi (Hanya Pembuat)" },
                        { value: "workspace", label: "Anggota Studio Workspace" },
                        { value: "link", label: "Siapa Saja dengan Tautan Internal" },
                      ]}
                      className="h-9 w-full text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(window.location.href);
                      toast.success("Tautan proyek disalin.");
                    }}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 dark:border-slate-700 cursor-pointer"
                  >
                    <Copy size={13} /> Salin Tautan Proyek
                  </button>
                </div>

                <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-slate-200 pt-3 dark:border-slate-800">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-bold">
                    <MessageSquare size={13} className="text-[#FF5364]" /> Komentar Tim ({activeProject.comments?.length || 0})
                  </p>
                  <div className="flex-1 space-y-2 overflow-y-auto max-h-48 pr-1">
                    {(activeProject.comments || []).length === 0 ? (
                      <p className="py-4 text-center text-[11px] text-slate-400">Belum ada komentar review pada proyek ini.</p>
                    ) : (
                      activeProject.comments!.map((c) => (
                        <div key={c.id} className="rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-900">
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="font-bold text-slate-700 dark:text-slate-200">{c.author_name}</span>
                            <span>{formatDateShort(c.created_at)}</span>
                          </div>
                          <p className="mt-1 text-slate-700 dark:text-slate-300">{c.text}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleAddComment()}
                      placeholder="Tulis catatan review..."
                      className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={handleAddComment}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F172A] text-white dark:bg-[#FF5364] cursor-pointer"
                    >
                      <Send size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* VERSION HISTORY MODAL */}
          {versionsModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
              <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                  <h3 className="text-sm font-bold">Riwayat Versi Proyek</h3>
                  <button type="button" onClick={() => setVersionsModalOpen(false)} className="text-slate-400 cursor-pointer"><X size={16} /></button>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={handleCreateSnapshot}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 text-xs font-semibold text-white dark:bg-[#FF5364] cursor-pointer"
                  >
                    <Plus size={13} /> Simpan Snapshot Baru
                  </button>
                </div>
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto text-xs">
                  {(activeProject.versions || []).map((v) => (
                    <div key={v.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                      <div>
                        <div className="font-bold text-slate-800 dark:text-white">{v.label}</div>
                        <div className="text-[10px] text-slate-400">
                          {v.saved_by} · {formatDateShort(v.saved_at)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleProjectDataChange(JSON.parse(JSON.stringify(v.data)));
                          setVersionsModalOpen(false);
                          toast.success(`Versi "${v.label}" dipulihkan.`);
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-700 cursor-pointer"
                      >
                        Pulihkan
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SAVE AS TEMPLATE MODAL */}
          {saveTplModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
              <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
                <h3 className="text-sm font-bold">Publikasikan ke Template Center</h3>
                <div className="mt-3 space-y-2.5 text-xs">
                  <input
                    value={tplNameDraft}
                    onChange={(e) => setTplNameDraft(e.target.value)}
                    placeholder="Nama Template"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    value={tplCatDraft}
                    onChange={(e) => setTplCatDraft(e.target.value)}
                    placeholder="Kategori (mis. Kampanye, HR, Pitch)"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" onClick={() => setSaveTplModalOpen(false)} className="h-8 rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-slate-700 cursor-pointer">
                    Batal
                  </button>
                  <button type="button" onClick={handleSaveAsTemplate} className="h-8 rounded-lg bg-[#FF5364] px-3.5 text-xs font-bold text-white cursor-pointer">
                    Simpan Template
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        /* ====================================================== */
        /* PLATFORM CONSOLE HUB MODE (Exact ASLISPACE Sidebar)    */
        /* ====================================================== */
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* LEFT CONSOLE SIDEBAR — Matches Shell.jsx (248px / 76px, bg-sidebar, coral left indicator) */}
          <aside
            className={`flex shrink-0 flex-col border-r bg-sidebar transition-[width] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              sidebarCompact ? "w-[76px]" : "w-[248px]"
            }`}
          >
            {/* Brand Header */}
            <div className={`flex items-center gap-2.5 p-4 ${sidebarCompact ? "justify-center" : ""}`}>
              {studioConfig.studio_logo_url ? (
                <img
                  src={studioConfig.studio_logo_url}
                  alt="aslistudio"
                  className="h-9 w-9 shrink-0 rounded-full object-cover border border-slate-200/80 dark:border-slate-700"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-white shadow-xs">
                  AS
                </div>
              )}
              {!sidebarCompact && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-extrabold tracking-tight text-ink">aslistudio</p>
                  <p className="truncate text-xs text-sub">@aslistudio</p>
                </div>
              )}
              <button
                type="button"
                onClick={() => setSidebarCompact((c) => !c)}
                className="hidden lg:flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                title={sidebarCompact ? "Perluas Sidebar" : "Perkecil Sidebar"}
              >
                {sidebarCompact ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
              </button>
            </div>

            {/* Sidebar Search Pill (ASLISPACE style) */}
            <div className="px-3 mb-1">
              <button
                type="button"
                onClick={() => searchInputRef.current?.focus()}
                className={`flex h-10 w-full items-center gap-2 rounded-xl border bg-surface2 px-3 text-sm text-sub hover:text-ink transition-colors cursor-pointer ${
                  sidebarCompact ? "justify-center px-0" : ""
                }`}
              >
                <Search size={16} />
                {!sidebarCompact && (
                  <>
                    <span className="flex-1 text-left truncate">Cari...</span>
                    <kbd className="rounded-md border bg-surface px-1.5 text-[10px]">Ctrl K</kbd>
                  </>
                )}
              </button>
            </div>

            {/* Primary Navigation */}
            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-5">
              <nav className="space-y-0.5">
                {[
                  { id: "projects", label: "Proyek Saya", icon: LayoutGrid, count: projects.filter((p) => !p.trashed).length },
                  { id: "templates", label: "Template Center", icon: LayoutTemplate, count: allTemplates.length },
                  { id: "brand", label: "Brand Kit", icon: Sparkles },
                  { id: "assets", label: "Asset Library", icon: ImageIcon, count: assets.length },
                  { id: "exports", label: "Riwayat Ekspor", icon: Clock, count: exportsLog.length },
                  { id: "trash", label: "Sampah", icon: Trash2, count: projects.filter((p) => p.trashed).length },
                ].map((nav) => {
                  const Icon = nav.icon;
                  const active = hubSection === nav.id;
                  return (
                    <button
                      key={nav.id}
                      type="button"
                      title={nav.label}
                      onClick={() => {
                        setHubSection(nav.id as HubSection);
                        if (nav.id === "projects") setActiveFolderId("all");
                      }}
                      className={`group relative flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors cursor-pointer ${
                        active ? "bg-surface2 text-ink font-semibold" : "text-sub hover:bg-surface2 hover:text-ink"
                      } ${sidebarCompact ? "justify-center px-0" : ""}`}
                    >
                      {active && <span className="nav-indicator-y absolute left-0 top-2 bottom-2 w-1 rounded-full bg-brand" />}
                      <Icon size={18} className={`shrink-0 transition-colors duration-150 ${active ? "text-brand" : ""}`} />
                      {!sidebarCompact && <span className="flex-1 truncate text-left">{nav.label}</span>}
                      {!sidebarCompact && nav.count !== undefined && nav.count > 0 && (
                        <span className="font-mono text-xs text-sub tabular-nums">{nav.count}</span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Project Folders */}
              {!sidebarCompact && (
                <div className="space-y-1 border-t border-slate-200/70 dark:border-slate-800/70 pt-4">
                  <div className="flex items-center justify-between px-3 pb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-sub">FOLDER PROYEK</span>
                    <button
                      type="button"
                      onClick={() => setCreatingFolder((v) => !v)}
                      className="text-sub hover:text-brand cursor-pointer"
                      title="Buat Folder"
                    >
                      <FolderPlus size={15} />
                    </button>
                  </div>
                  {creatingFolder && (
                    <div className="flex gap-1.5 px-1 pb-1">
                      <input
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder="Nama folder..."
                        className="h-9 flex-1 rounded-xl border bg-surface px-2.5 text-[13px] outline-none focus:border-brand"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!newFolderName.trim()) return;
                          const { data } = await api.post("/asli-studio/folders", {
                            name: newFolderName.trim(),
                            scope: "projects",
                          });
                          setFolders((prev) => [...prev, data]);
                          setNewFolderName("");
                          setCreatingFolder(false);
                        }}
                        className="h-9 rounded-xl bg-brand px-3 text-xs font-bold text-white cursor-pointer"
                      >
                        OK
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setHubSection("projects");
                      setActiveFolderId("starred");
                    }}
                    className={`group relative flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors cursor-pointer ${
                      hubSection === "projects" && activeFolderId === "starred"
                        ? "bg-surface2 text-ink font-semibold"
                        : "text-sub hover:bg-surface2 hover:text-ink"
                    }`}
                  >
                    {hubSection === "projects" && activeFolderId === "starred" && (
                      <span className="nav-indicator-y absolute left-0 top-2 bottom-2 w-1 rounded-full bg-brand" />
                    )}
                    <Star size={17} className={hubSection === "projects" && activeFolderId === "starred" ? "text-brand" : ""} />
                    <span className="truncate">Berbintang</span>
                  </button>
                  {folders
                    .filter((f) => f.scope === "projects")
                    .map((f) => {
                      const active = hubSection === "projects" && activeFolderId === f.id;
                      return (
                        <div
                          key={f.id}
                          className={`group relative flex h-10 w-full items-center justify-between gap-1 rounded-xl px-3 text-sm font-medium transition-colors ${
                            active ? "bg-surface2 text-ink font-semibold" : "text-sub hover:bg-surface2 hover:text-ink"
                          }`}
                        >
                          {active && <span className="nav-indicator-y absolute left-0 top-2 bottom-2 w-1 rounded-full bg-brand" />}
                          <button
                            type="button"
                            onClick={() => {
                              setHubSection("projects");
                              setActiveFolderId(f.id);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                          >
                            <Folder size={17} className={`shrink-0 ${active ? "text-brand" : ""}`} />
                            <span className="truncate">{f.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await api.delete(`/asli-studio/folders/${f.id}`);
                              setFolders((prev) => prev.filter((x) => x.id !== f.id));
                              setProjects((prev) => prev.map((p) => (p.folder_id === f.id ? { ...p, folder_id: null } : p)));
                              if (activeFolderId === f.id) setActiveFolderId("all");
                              toast.success(`Folder "${f.name}" dihapus.`);
                            }}
                            className="hidden shrink-0 rounded p-1 text-sub hover:text-rose-500 group-hover:block cursor-pointer"
                            title="Hapus Folder"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Footer User Info — Matches ASLISPACE Profile Card */}
            <div className="border-t border-slate-200/70 dark:border-slate-800/70 px-3 py-3 space-y-2">
              <div className={`flex items-center ${sidebarCompact ? "justify-center" : "gap-2.5 px-1"}`}>
                <UserAvatar user={me} size={36} />
                {!sidebarCompact && (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 truncate text-[13px] font-bold text-ink leading-tight">
                      <span className="truncate">{me?.name || "Kreator"}</span>
                      <UserVerifiedBadge user={me} size={13} />
                    </div>
                    {(() => {
                      const sm = getAvailabilityStatusMeta(me?.availability_status);
                      return (
                        <span className={`mt-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none ${sm.badgeClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${sm.dotClass}`} />
                          <span>{sm.label}</span>
                        </span>
                      );
                    })()}
                  </div>
                )}
              </div>
              {!sidebarCompact && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfigDraft(studioConfig);
                      setCustomizeModalOpen(true);
                    }}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border bg-surface2 px-2.5 text-xs font-semibold text-ink hover:border-brand cursor-pointer"
                  >
                    <Sliders size={13} className="text-brand" />
                    <span>Kustomisasi</span>
                  </button>
                  <a
                    href={
                      currentRoomSlug && currentRoomSlug !== "asli-workspace"
                        ? `/w/${currentRoomSlug}/mini-studio`
                        : "/mini-studio"
                    }
                    className="flex h-9 items-center justify-center rounded-xl border bg-surface px-2.5 text-xs font-semibold text-sub hover:text-ink"
                  >
                    Mini Studio
                  </a>
                </div>
              )}
            </div>
          </aside>

          {/* MAIN CONSOLE VIEWPORT */}
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#F8FAFC] dark:bg-[#0D121D]">
            {/* Console Top Bar */}
            <div className="flex h-15 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white px-6 dark:border-slate-800 dark:bg-[#151C2C]">
              <div className="relative w-full max-w-md">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari proyek, template, aset, atau fitur..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-14 text-[13px] outline-none focus:border-[#FF5364] focus:bg-white dark:border-slate-700 dark:bg-slate-900"
                />
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 dark:border-slate-700 dark:bg-slate-800">
                  Ctrl K
                </kbd>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Notification Bell */}
                <div className="relative" data-studio-popover="true">
                  <button
                    type="button"
                    onClick={() => setNotifPopoverOpen((v) => !v)}
                    className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                    title="Aktivitas Studio"
                  >
                    <Bell size={15} />
                    {exportsLog.length > 0 && (
                      <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#FF5364]" />
                    )}
                  </button>
                  {notifPopoverOpen && (
                    <div className="absolute right-0 top-11 z-40 w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-[#151C2C]">
                      <div className="mb-2 flex items-center justify-between text-xs font-bold">
                        <span>Aktivitas Terbaru</span>
                        <button type="button" onClick={() => setNotifPopoverOpen(false)} className="text-slate-400 cursor-pointer"><X size={13} /></button>
                      </div>
                      {exportsLog.length === 0 ? (
                        <p className="py-3 text-center text-[11px] text-slate-400">Belum ada aktivitas ekspor terbaru.</p>
                      ) : (
                        <div className="max-h-52 space-y-2 overflow-y-auto text-[11px]">
                          {exportsLog.slice(0, 5).map((ex) => (
                            <div key={ex.id} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-900">
                              <div className="font-semibold text-slate-800 dark:text-white">{ex.project_name}</div>
                              <div className="text-slate-400">{ex.format} · {ex.detail}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {(hubSection === "projects" || hubSection === "templates" || hubSection === "trash") && (
                  <AppSelect
                    value={moduleFilter}
                    onValueChange={setModuleFilter}
                    options={[
                      { value: "all", label: "Semua Modul" },
                      { value: "graphic", label: "Graphic & Photo Studio" },
                      { value: "video", label: "Video Editor" },
                      { value: "presentation", label: "Presentation Builder" },
                      { value: "document", label: "Document Editor" },
                    ]}
                    className="h-9 w-40 text-xs"
                  />
                )}
                {hubSection === "projects" && (
                  <>
                    <AppSelect
                      value={sortBy}
                      onValueChange={(v) => setSortBy(v as any)}
                      options={[
                        { value: "updated", label: "Terakhir Diubah" },
                        { value: "name", label: "Urut Nama A–Z" },
                      ]}
                      className="h-9 w-38 text-xs"
                    />
                    <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => setViewMode("grid")}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer ${
                          viewMode === "grid" ? "bg-[#0F172A] text-white dark:bg-[#FF5364]" : "text-slate-400 hover:text-slate-700"
                        }`}
                      >
                        <Grid size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("list")}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer ${
                          viewMode === "list" ? "bg-[#0F172A] text-white dark:bg-[#FF5364]" : "text-slate-400 hover:text-slate-700"
                        }`}
                      >
                        <List size={13} />
                      </button>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                  title={darkMode ? "Switch ke Light Mode" : "Switch ke Dark Mode"}
                >
                  {darkMode ? <Sun size={14} /> : <Moon size={14} />}
                </button>
              </div>
            </div>

            {/* Scrollable Console Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* SECTION 1: HOMEPAGE HUB MATCHING image_3e984a21.png */}
              {hubSection === "projects" && (
                <>
                  {/* HERO BANNER (Customizable Text & Banner Photo + Logo) */}
                  <section className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-r from-[#FFFFFF] via-[#F2F5FE] to-[#DCE4FD] px-7 py-6 dark:border-slate-800 dark:from-[#151C2C] dark:via-[#192338] dark:to-[#1E2942]">
                    {studioConfig.hero_banner_url && (
                      <>
                        <img
                          src={studioConfig.hero_banner_url}
                          alt="Banner Beranda"
                          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 dark:opacity-30"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/90 via-white/75 to-white/30 dark:from-[#151C2C]/92 dark:via-[#151C2C]/80 dark:to-[#151C2C]/35" />
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setConfigDraft(studioConfig);
                        setCustomizeModalOpen(true);
                      }}
                      className="absolute right-4 top-4 z-20 inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/90 px-3 text-xs font-semibold text-slate-700 shadow-xs backdrop-blur-xs hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200 cursor-pointer"
                    >
                      <Sliders size={13} />
                      <span>Kustomisasi Banner &amp; Logo</span>
                    </button>

                    <div className="relative z-10 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                      {/* Left Copy & CTA */}
                      <div className="lg:col-span-6 space-y-3">
                        <div className="text-[13px] font-bold text-[#FF5364]">{studioConfig.hero_eyebrow || "Mulai Membuat"}</div>
                        <h1 className="text-2xl sm:text-[28px] font-extrabold leading-[1.15] tracking-tight text-[#0F172A] dark:text-white">
                          {studioConfig.hero_title || "Desain, Edit Foto, dalam Satu Editor"}
                        </h1>
                        <p className="max-w-md text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                          {studioConfig.hero_subtitle ||
                            "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace."}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          {/* Split Primary Button: + Buat Desain Baru | ⌄ (Default 1080×1350) */}
                          <div className="relative inline-flex" data-studio-popover="true">
                            <button
                              type="button"
                              onClick={() =>
                                createAndOpenProject(
                                  "graphic",
                                  "Graphic Design Baru",
                                  createBlankGraphicData(1080, 1350, "Instagram Post"),
                                  "properties"
                                )
                              }
                              className="inline-flex h-10 items-center gap-2 rounded-l-xl bg-[#0F172A] pl-4 pr-3.5 text-[13px] font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364] dark:hover:bg-[#F04456] cursor-pointer"
                            >
                              <Plus size={15} />
                              <span>Buat Desain Baru</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewDesignMenuOpen((v) => !v)}
                              className="inline-flex h-10 items-center justify-center rounded-r-xl border-l border-white/15 bg-[#0F172A] px-2.5 text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
                              title="Pilih ukuran atau modul"
                            >
                              <ChevronDown size={15} />
                            </button>

                            {newDesignMenuOpen && (
                              <div className="absolute left-0 top-11 z-40 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#151C2C]">
                                {[
                                  {
                                    label: "Desain Kosong (1080×1350)",
                                    icon: PenTool,
                                    run: () => createAndOpenProject("graphic", "Desain Baru", createBlankGraphicData(1080, 1350, "Instagram Post"), "properties"),
                                  },
                                  {
                                    label: "Edit Foto & Retouching",
                                    icon: ImageIcon,
                                    run: () => createAndOpenProject("photo", "Edit Foto Studio", undefined, "adjust"),
                                  },
                                  {
                                    label: "Multiple Artboard Campaign",
                                    icon: LayoutGrid,
                                    run: () => createAndOpenProject("graphic", "Kampanye Multi-Artboard", createMultiArtboardCampaignData(), "properties"),
                                  },
                                  {
                                    label: "Video Editor (Timeline)",
                                    icon: Film,
                                    run: () => createAndOpenProject("video", "Video Baru"),
                                  },
                                  {
                                    label: "Presentation Builder (16:9)",
                                    icon: Presentation,
                                    run: () => createAndOpenProject("presentation", "Presentasi Baru"),
                                  },
                                  {
                                    label: "Document Editor (A4)",
                                    icon: FileText,
                                    run: () => createAndOpenProject("document", "Dokumen Baru"),
                                  },
                                ].map((item) => {
                                  const Icon = item.icon;
                                  return (
                                    <button
                                      key={item.label}
                                      type="button"
                                      onClick={item.run}
                                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <Icon size={15} className="text-[#FF5364]" />
                                      <span>{item.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => deviceImportInputRef.current?.click()}
                            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 shadow-2xs hover:border-[#FF5364]/60 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                          >
                            <FolderOpen size={15} />
                            <span>Buka dari Perangkat</span>
                          </button>
                        </div>
                      </div>

                      {/* Right Decorative Stylized Studio Mockup */}
                      <div className="hidden lg:flex lg:col-span-6 justify-end pointer-events-none select-none">
                        <div className="relative h-48 w-full max-w-[460px]">
                          <div className="absolute right-0 top-1 flex h-16 w-16 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-100/80 text-xl font-extrabold text-indigo-500 shadow-xs">
                            Aa
                          </div>
                          <div className="absolute right-1 top-22 flex h-14 w-16 items-center justify-center rounded-xl border border-indigo-200/70 bg-indigo-200/60 text-indigo-500">
                            <ImageIcon size={20} />
                          </div>

                          <div className="absolute left-8 top-0 h-44 w-[310px] overflow-hidden rounded-xl border border-white/90 bg-white/90 shadow-lg backdrop-blur-xs">
                            <div className="flex h-6 items-center justify-end gap-1.5 border-b border-slate-100 bg-slate-50/90 px-2.5">
                              <span className="h-2 w-2 rounded-xs border border-slate-300" />
                              <span className="h-2 w-2 rounded-xs border border-slate-300" />
                              <span className="h-2 w-2 rounded-xs border border-slate-300" />
                            </div>
                            <div className="relative h-[152px] w-full bg-gradient-to-br from-indigo-100 via-sky-50 to-violet-100 p-3">
                              <svg viewBox="0 0 280 120" className="h-full w-full rounded-lg border border-sky-400/50 bg-gradient-to-b from-indigo-100 via-rose-100/50 to-sky-200">
                                <polygon points="30,120 115,34 195,120" fill="#818CF8" opacity="0.7" />
                                <polygon points="105,120 178,24 255,120" fill="#6366F1" opacity="0.75" />
                                <polygon points="145,62 178,24 202,55 182,52 168,66" fill="#FFFFFF" opacity="0.92" />
                                <polygon points="100,48 115,34 134,54 118,50" fill="#FFF1F2" opacity="0.88" />
                                <rect x="44" y="20" width="186" height="84" fill="none" stroke="#60A5FA" strokeWidth="1.4" />
                                <rect x="41" y="17" width="6" height="6" fill="#FFFFFF" stroke="#3B82F6" strokeWidth="1" />
                                <rect x="227" y="17" width="6" height="6" fill="#FFFFFF" stroke="#3B82F6" strokeWidth="1" />
                                <rect x="41" y="101" width="6" height="6" fill="#FFFFFF" stroke="#3B82F6" strokeWidth="1" />
                                <rect x="227" y="101" width="6" height="6" fill="#FFFFFF" stroke="#3B82F6" strokeWidth="1" />
                              </svg>
                            </div>
                          </div>

                          <div className="absolute left-0 top-3 flex w-11 flex-col items-center gap-2 rounded-xl bg-[#1E2538] py-2.5 text-slate-300 shadow-xl">
                            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/15 text-white text-[10px]">➤</span>
                            <span className="text-[11px] opacity-80">⌗</span>
                            <SlidersHorizontal size={12} className="opacity-80" />
                            <PenTool size={12} className="opacity-80" />
                            <span className="text-[11px] font-bold opacity-80">T</span>
                          </div>

                          <div className="absolute bottom-0 right-14 w-38 rounded-xl bg-[#1A2033] p-2.5 text-[9px] text-slate-200 shadow-xl">
                            {[
                              { k: "Exposure", pct: 68 },
                              { k: "Contrast", pct: 54 },
                              { k: "Highlights", pct: 80 },
                              { k: "Shadows", pct: 72 },
                            ].map((row) => (
                              <div key={row.k} className="mb-1.5 last:mb-0">
                                <div className="mb-0.5 flex justify-between text-[8px] text-slate-300">
                                  <span>{row.k}</span>
                                </div>
                                <div className="relative h-1 rounded-full bg-slate-700">
                                  <div className="h-1 rounded-full bg-indigo-400" style={{ width: `${row.pct}%` }} />
                                  <span
                                    className="absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-white shadow"
                                    style={{ left: `calc(${row.pct}% - 4px)` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* 6 QUICK-ACTION FEATURE CARDS */}
                  <section className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
                    {[
                      {
                        title: "Desain Kosong",
                        desc: "Default 1080 × 1350",
                        icon: Plus,
                        iconBg: "#EDE9FE",
                        iconColor: "#7C3AED",
                        onClick: () =>
                          createAndOpenProject("graphic", "Desain Kosong", createBlankGraphicData(1080, 1350, "Instagram Post"), "properties"),
                      },
                      {
                        title: "Edit Foto",
                        desc: "Retouch, color, detail",
                        icon: ImageIcon,
                        iconBg: "#E0F2FE",
                        iconColor: "#2563EB",
                        onClick: () => createAndOpenProject("photo", "Edit Foto Studio", undefined, "adjust"),
                      },
                      {
                        title: "Multiple Artboard",
                        desc: "Banyak ukuran dalam 1 file",
                        icon: LayoutGrid,
                        iconBg: "#F3E8FF",
                        iconColor: "#9333EA",
                        onClick: () =>
                          createAndOpenProject("graphic", "Kampanye Multi-Artboard", createMultiArtboardCampaignData(), "properties"),
                      },
                      {
                        title: "AI Tools",
                        desc: "Hapus background & expand",
                        icon: Wand2,
                        iconBg: "#FAE8FF",
                        iconColor: "#A855F7",
                        onClick: () => createAndOpenProject("photo", "AI Photo Retouch", undefined, "retouch"),
                      },
                      {
                        title: "Template",
                        desc: "Template siap pakai",
                        icon: Layers,
                        iconBg: "#FFE4E6",
                        iconColor: "#FF5364",
                        onClick: () => setHubSection("templates"),
                      },
                      {
                        title: "Impor File",
                        desc: "PSD, AI, PDF, SVG, JPG, PNG",
                        icon: FilePlus2,
                        iconBg: "#DCFCE7",
                        iconColor: "#16A34A",
                        onClick: () => deviceImportInputRef.current?.click(),
                      },
                    ].map((card) => {
                      const Icon = card.icon;
                      return (
                        <button
                          key={card.title}
                          type="button"
                          onClick={card.onClick}
                          className="group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 text-left transition-all hover:border-[#FF5364]/60 hover:shadow-xs dark:border-slate-800 dark:bg-[#151C2C] cursor-pointer"
                        >
                          <span
                            className="flex h-9 w-9 items-center justify-center rounded-lg"
                            style={{ backgroundColor: card.iconBg, color: card.iconColor }}
                          >
                            <Icon size={17} />
                          </span>
                          <div className="mt-3">
                            <div className="text-[13px] font-bold text-slate-900 group-hover:text-[#FF5364] dark:text-white">
                              {card.title}
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-400">
                              {card.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </section>

                  {/* QUICK IMAGE METADATA STRIPPER CARD (Drop/Pick -> Auto Clean Download) */}
                  <section
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={async (e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) await handleStripImageMetadataFile(f);
                    }}
                    className="rounded-2xl border border-dashed border-slate-300 bg-white p-4.5 transition-colors hover:border-[#FF5364] dark:border-slate-700 dark:bg-[#151C2C]"
                  >
                    <input
                      ref={metaStripInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) await handleStripImageMetadataFile(f);
                      }}
                    />
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                          <ShieldCheck size={20} />
                        </span>
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            Hapus Metadata Foto (EXIF, Lokasi GPS, Info Kamera)
                          </div>
                          <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">
                            Seret foto JPG / PNG / WebP ke sini atau pilih file untuk langsung unduh versi bersih tanpa metadata (resolusi tetap 100%).
                          </p>
                          {strippedMetaResult && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                              <FileCheck2 size={14} />
                              <span className="font-semibold">
                                {strippedMetaResult.cleanFilename} ({strippedMetaResult.width}×{strippedMetaResult.height} ·{" "}
                                {formatBytesShort(strippedMetaResult.cleanSize)})
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {strippedMetaResult.removedTags.length > 0
                                  ? `· Dihapus: ${strippedMetaResult.removedTags.join(", ")}`
                                  : "· Terverifikasi bersih tanpa tag EXIF/XMP/GPS"}
                              </span>
                              <button
                                type="button"
                                onClick={() => triggerDownload(strippedMetaResult.cleanBlob, strippedMetaResult.cleanFilename)}
                                className="font-bold text-[#FF5364] hover:underline cursor-pointer"
                              >
                                Unduh Ulang
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={strippingMeta}
                        onClick={() => metaStripInputRef.current?.click()}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 text-[13px] font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FF5364] cursor-pointer"
                      >
                        <Upload size={15} />
                        <span>{strippingMeta ? "Membersihkan..." : "Pilih Foto & Auto Unduh"}</span>
                      </button>
                    </div>
                  </section>

                  {/* PILIH TEMPLATE SECTION (Category Pills + Horizontal Preset Cards) */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">Pilih Template</h2>
                      <button
                        type="button"
                        onClick={() => setHubSection("templates")}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-[#FF5364] dark:text-slate-300 cursor-pointer"
                      >
                        <span>Lihat Semua Template</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>

                    {/* Category Filter Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {TEMPLATE_CATEGORIES.map((cat) => {
                        const active = templateCategory === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setTemplateCategory(cat)}
                            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                                : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-[#151C2C] dark:text-slate-300"
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>

                    {/* Horizontal Scrollable Preset Cards Strip */}
                    <div className="relative">
                      <div
                        ref={presetStripRef}
                        className="flex gap-3 overflow-x-auto pb-2 pr-10 scroll-smooth"
                      >
                        {visiblePresets.map((preset) => {
                          const Icon = preset.icon;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={preset.onLaunch}
                              className={`flex h-28 w-36 shrink-0 flex-col items-center justify-center rounded-xl p-3 text-center transition-all hover:-translate-y-0.5 hover:shadow-sm cursor-pointer ${
                                preset.isBlank
                                  ? "border border-dashed border-slate-300 bg-white hover:border-[#FF5364] dark:border-slate-700 dark:bg-[#151C2C]"
                                  : "border border-slate-200/70 dark:border-slate-800"
                              }`}
                              style={!preset.isBlank ? { backgroundColor: darkMode ? "#151C2C" : preset.bgTint } : undefined}
                            >
                              <span
                                className="flex h-9 w-9 items-center justify-center rounded-lg"
                                style={{
                                  backgroundColor: preset.isBlank ? "transparent" : preset.iconBg,
                                  color: preset.iconColor,
                                }}
                              >
                                <Icon size={preset.isBlank ? 22 : 16} />
                              </span>
                              <div className="mt-2.5 text-[11px] font-bold leading-tight text-slate-900 dark:text-white">
                                {preset.label}
                              </div>
                              {preset.dimLabel && (
                                <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                  {preset.dimLabel}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => presetStripRef.current?.scrollBy({ left: 260, behavior: "smooth" })}
                        className="absolute right-0 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:border-[#FF5364] hover:text-[#FF5364] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                        title="Geser kanan"
                      >
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  </section>

                  {/* PROYEK TERBARU SECTION */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        {activeFolderId === "starred"
                          ? "Proyek Berbintang"
                          : activeFolderId === "all"
                            ? "Proyek Terbaru"
                            : folders.find((f) => f.id === activeFolderId)?.name || "Folder"}
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFolderId("all");
                          setModuleFilter("all");
                          setSearchQuery("");
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-[#FF5364] dark:text-slate-300 cursor-pointer"
                      >
                        <span>Lihat Semua Proyek</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>

                    {filteredProjects.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-9 text-center dark:border-slate-700 dark:bg-[#151C2C]">
                        <p className="text-sm font-bold text-slate-800 dark:text-white">Belum ada proyek di tampilan ini</p>
                        <p className="mt-1 text-xs text-slate-500">
                          Klik &ldquo;Buat Desain Baru&rdquo;, &ldquo;Edit Foto&rdquo;, atau pilih ukuran template di atas untuk memulai.
                        </p>
                      </div>
                    ) : viewMode === "grid" ? (
                      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
                        {filteredProjects.map((p, idx) => {
                          const meta = MODULE_META[p.module] || MODULE_META.graphic;
                          const Icon = meta.icon;
                          const menuOpen = projectMenuOpenId === p.id;
                          return (
                            <div
                              key={p.id}
                              onClick={() => openExistingProject(p.id)}
                              className="group relative flex items-center gap-3 rounded-xl border border-slate-200/90 bg-white p-2.5 transition-all hover:border-[#FF5364] hover:shadow-xs dark:border-slate-800 dark:bg-[#151C2C] cursor-pointer"
                            >
                              {/* Miniature Thumbnail Card */}
                              <div
                                className="relative flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg"
                                style={{
                                  background:
                                    idx % 2 === 0
                                      ? "linear-gradient(135deg, #CBD5E1 0%, #818CF8 55%, #4F46E5 100%)"
                                      : "linear-gradient(135deg, #E0E7FF 0%, #818CF8 50%, #7C3AED 100%)",
                                }}
                              >
                                {idx % 2 === 0 ? (
                                  <svg viewBox="0 0 120 70" className="h-full w-full opacity-90">
                                    <polygon points="10,70 50,24 88,70" fill="#1E293B" opacity="0.55" />
                                    <polygon points="48,70 84,18 116,70" fill="#312E81" opacity="0.65" />
                                    <polygon points="71,36 84,18 96,34 84,31" fill="#FFFFFF" opacity="0.9" />
                                  </svg>
                                ) : (
                                  <span className="text-lg font-extrabold text-white/95 tracking-tight">Aa</span>
                                )}
                                <span className="absolute bottom-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-[#0F172A]/85 text-white">
                                  <Icon size={12} />
                                </span>
                              </div>

                              {/* Meta */}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <div className="truncate text-xs font-bold text-slate-900 dark:text-white">{p.name}</div>
                                  {p.starred && <Star size={11} className="shrink-0 text-amber-500" fill="currentColor" />}
                                </div>
                                <div className="mt-1 text-[11px] text-slate-400">
                                  {formatDateShort(p.updated_at)} · {meta.short}
                                </div>
                              </div>

                              {/* More (...) Button */}
                              <div className="relative" data-studio-popover="true">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setProjectMenuOpenId((curr) => (curr === p.id ? null : p.id));
                                  }}
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <MoreHorizontal size={15} />
                                </button>

                                {menuOpen && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute right-0 top-9 z-30 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#151C2C]"
                                  >
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setProjectMenuOpenId(null);
                                        const next = !p.starred;
                                        await api.patch(`/asli-studio/projects/${p.id}`, { starred: next });
                                        setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, starred: next } : x)));
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <Star size={12} className="text-amber-500" />
                                      <span>{p.starred ? "Hapus Bintang" : "Beri Bintang"}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setProjectMenuOpenId(null);
                                        const { data } = await api.post(`/asli-studio/projects/${p.id}/duplicate`);
                                        setProjects((prev) => [data, ...prev]);
                                        toast.success("Proyek diduplikasi.");
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <Copy size={12} />
                                      <span>Duplikat</span>
                                    </button>
                                    {folders.filter((f) => f.scope === "projects").length > 0 && (
                                      <div className="my-1 border-t border-slate-100 pt-1 dark:border-slate-800">
                                        <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                          Pindah ke Folder
                                        </div>
                                        {folders
                                          .filter((f) => f.scope === "projects")
                                          .map((f) => (
                                            <button
                                              key={f.id}
                                              type="button"
                                              onClick={async () => {
                                                setProjectMenuOpenId(null);
                                                await api.patch(`/asli-studio/projects/${p.id}`, { folder_id: f.id });
                                                setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, folder_id: f.id } : x)));
                                                toast.success(`Dipindahkan ke "${f.name}".`);
                                              }}
                                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-left text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                                p.folder_id === f.id ? "font-bold text-[#FF5364]" : "font-medium"
                                              }`}
                                            >
                                              <span className="truncate">{f.name}</span>
                                              {p.folder_id === f.id && <Check size={11} />}
                                            </button>
                                          ))}
                                      </div>
                                    )}
                                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setProjectMenuOpenId(null);
                                        await api.delete(`/asli-studio/projects/${p.id}`);
                                        setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, trashed: true } : x)));
                                        toast.success("Proyek dipindahkan ke Sampah.");
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                    >
                                      <Trash2 size={12} />
                                      <span>Pindah ke Sampah</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">Nama Proyek</th>
                              <th className="px-4 py-2.5 font-semibold">Modul</th>
                              <th className="px-4 py-2.5 font-semibold">Diperbarui</th>
                              <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {filteredProjects.map((p) => (
                              <tr
                                key={p.id}
                                onClick={() => openExistingProject(p.id)}
                                className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                              >
                                <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">{p.name}</td>
                                <td className="px-4 py-2.5 text-slate-500">{MODULE_META[p.module]?.label}</td>
                                <td className="px-4 py-2.5 font-mono text-slate-400">{formatDateShort(p.updated_at)}</td>
                                <td className="px-4 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      await api.delete(`/asli-studio/projects/${p.id}`);
                                      setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, trashed: true } : x)));
                                    }}
                                    className="text-rose-500 hover:underline cursor-pointer"
                                  >
                                    Hapus
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}

              {/* SECTION 2: TEMPLATE CENTER */}
              {hubSection === "templates" && (
                <section className="space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Template Center</h2>
                    <p className="text-xs text-slate-500">
                      Seluruh template di bawah dapat langsung dibuka, diedit penuh, dan disesuaikan dengan Brand Kit Anda.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredTemplates.map((tpl) => {
                      const meta = MODULE_META[tpl.module];
                      const Icon = meta.icon;
                      return (
                        <div
                          key={tpl.id}
                          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#151C2C]"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white"
                                style={{ backgroundColor: tpl.accent || meta.accent }}
                              >
                                <Icon size={15} />
                              </span>
                              <span className="font-mono text-[10px] font-semibold text-slate-400">
                                {meta.short} · {tpl.category}
                              </span>
                            </div>
                            <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">{tpl.name}</h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                              {tpl.description}
                            </p>
                          </div>
                          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                            <span className="font-mono text-[10px] text-slate-400">
                              {tpl.dimensionsLabel || (tpl.is_custom ? "Custom Team" : "Siap Edit")}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {tpl.is_custom && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.delete(`/asli-studio/templates/${tpl.id}`);
                                    setCustomTemplates((prev) => prev.filter((x) => x.id !== tpl.id));
                                  }}
                                  className="h-7 rounded-lg border border-rose-200 px-2 text-[11px] font-semibold text-rose-500 cursor-pointer"
                                >
                                  Hapus
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => createAndOpenProject(tpl.module, tpl.name, tpl.data)}
                                className="h-7 rounded-lg bg-[#0F172A] px-3 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
                              >
                                Gunakan Template
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* SECTION 3: BRAND KIT */}
              {hubSection === "brand" && (
                <section className="max-w-4xl space-y-6">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Brand Kit Workspace</h2>
                    <p className="text-xs text-slate-500">
                      Identitas warna, logo, dan tipografi bersama yang otomatis tersedia di seluruh editor aslistudio.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#151C2C]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Palet Warna Brand</h3>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={newBrandColorHex}
                          onChange={(e) => setNewBrandColorHex(e.target.value)}
                          className="h-8 w-8 rounded border border-slate-200 cursor-pointer"
                        />
                        <input
                          value={newBrandColorName}
                          onChange={(e) => setNewBrandColorName(e.target.value)}
                          placeholder="Nama warna..."
                          className="h-8 w-36 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const nextColors = [
                              ...brandKit.colors,
                              { id: `clr_${Date.now()}`, name: newBrandColorName.trim() || newBrandColorHex, hex: newBrandColorHex },
                            ];
                            const { data } = await api.patch("/asli-studio/brand-kit", { colors: nextColors });
                            setBrandKit(data);
                            setNewBrandColorName("");
                            toast.success("Warna brand ditambahkan.");
                          }}
                          className="h-8 rounded-lg bg-[#0F172A] px-3 text-xs font-bold text-white dark:bg-[#FF5364] cursor-pointer"
                        >
                          Tambah
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                      {brandKit.colors.map((c) => (
                        <div key={c.id} className="rounded-xl border border-slate-200 p-2 dark:border-slate-800">
                          <div className="h-14 w-full rounded-lg border border-black/10" style={{ backgroundColor: c.hex }} />
                          <div className="mt-2 truncate text-xs font-bold">{c.name}</div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                            <span>{c.hex}</span>
                            <button
                              type="button"
                              onClick={async () => {
                                const nextColors = brandKit.colors.filter((x) => x.id !== c.id);
                                const { data } = await api.patch("/asli-studio/brand-kit", { colors: nextColors });
                                setBrandKit(data);
                              }}
                              className="text-rose-500 hover:underline cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#151C2C]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Identitas Brand</h3>
                        <p className="text-[11px] text-slate-500">Nama brand dan logo yang dapat langsung disisipkan di editor.</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          value={brandKit.brand_name || ""}
                          onChange={(e) => setBrandKit((b) => ({ ...b, brand_name: e.target.value }))}
                          placeholder="Nama Brand..."
                          className="h-8 w-44 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const { data } = await api.patch("/asli-studio/brand-kit", { brand_name: brandKit.brand_name });
                            setBrandKit(data);
                            toast.success("Nama brand disimpan.");
                          }}
                          className="h-8 rounded-lg border border-slate-200 px-3 text-xs font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => brandLogoUploadRef.current?.click()}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 text-xs font-bold text-white dark:bg-[#FF5364] cursor-pointer"
                        >
                          <Upload size={12} /> Unggah Logo
                        </button>
                        <input
                          ref={brandLogoUploadRef}
                          type="file"
                          accept="image/*,.svg"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (!f) return;
                            const savedAsset = await handleUploadAsset(f);
                            if (!savedAsset?.url) return;
                            const nextLogos = [
                              ...(brandKit.logos || []),
                              { id: `lg_${Date.now()}`, name: f.name.replace(/\.[^/.]+$/, ""), url: savedAsset.url, variant: "dark" as const },
                            ];
                            const { data } = await api.patch("/asli-studio/brand-kit", { logos: nextLogos });
                            setBrandKit(data);
                            toast.success("Logo brand ditambahkan.");
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {(brandKit.logos || []).map((lg) => (
                        <div key={lg.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <img src={lg.url} alt={lg.name} className="h-9 w-9 shrink-0 rounded-lg bg-slate-100 object-contain p-1 dark:bg-slate-900" />
                            <span className="truncate text-xs font-semibold">{lg.name}</span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextLogos = (brandKit.logos || []).filter((x) => x.id !== lg.id);
                              const { data } = await api.patch("/asli-studio/brand-kit", { logos: nextLogos });
                              setBrandKit(data);
                            }}
                            className="text-rose-500 hover:underline text-[10px] cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#151C2C]">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Tipografi Standar</h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {brandKit.fonts.map((f) => (
                        <div key={f.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                          <div className="text-[10px] font-bold uppercase text-slate-400">{f.role}</div>
                          <div className="mt-1 text-lg" style={{ fontFamily: `"${f.family}", sans-serif`, fontWeight: f.weight }}>
                            {f.family}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">Weight {f.weight}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* SECTION 4: SHARED ASSET LIBRARY */}
              {hubSection === "assets" && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">Asset Library</h2>
                      <p className="text-xs text-slate-500">Unggah gambar, video, dan audio untuk digunakan ulang di seluruh modul.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => assetUploadRef.current?.click()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FF5364] px-4 text-xs font-bold text-white hover:bg-[#F04456] cursor-pointer"
                    >
                      <Upload size={14} /> Unggah Aset
                    </button>
                    <input
                      ref={assetUploadRef}
                      type="file"
                      accept="image/*,video/*,audio/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) await handleUploadAsset(f);
                      }}
                    />
                  </div>

                  {assets.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-[#151C2C]">
                      Belum ada aset tersimpan. Klik &ldquo;Unggah Aset&rdquo; untuk menambahkan file media.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                      {assets.map((a) => (
                        <div key={a.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
                          <div className="flex h-28 items-center justify-center bg-slate-100 dark:bg-slate-900">
                            {a.type === "image" || a.type === "vector" ? (
                              <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                            ) : (
                              <Film size={24} className="text-slate-400" />
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 p-2.5">
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold">{a.name}</div>
                              <div className="text-[10px] uppercase text-slate-400">{a.type}</div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await api.delete(`/asli-studio/assets/${a.id}`);
                                setAssets((prev) => prev.filter((x) => x.id !== a.id));
                              }}
                              className="text-rose-500 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* SECTION 5: EXPORT HISTORY */}
              {hubSection === "exports" && (
                <section className="space-y-3">
                  <h2 className="text-base font-bold">Riwayat Ekspor</h2>
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
                    {exportsLog.length === 0 ? (
                      <p className="p-8 text-center text-xs text-slate-400">Belum ada riwayat ekspor file.</p>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                          <tr>
                            <th className="px-4 py-2.5">Proyek</th>
                            <th className="px-4 py-2.5">Format</th>
                            <th className="px-4 py-2.5">Detail</th>
                            <th className="px-4 py-2.5">Waktu</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {exportsLog.map((e) => (
                            <tr key={e.id}>
                              <td className="px-4 py-2.5 font-semibold">{e.project_name}</td>
                              <td className="px-4 py-2.5 font-mono font-bold text-[#FF5364]">{e.format}</td>
                              <td className="px-4 py-2.5 text-slate-500">{e.detail}</td>
                              <td className="px-4 py-2.5 font-mono text-slate-400">{formatDateShort(e.created_at)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </section>
              )}

              {/* SECTION 6: TRASH & RESTORE */}
              {hubSection === "trash" && (
                <section className="space-y-3">
                  <h2 className="text-base font-bold">Sampah Proyek</h2>
                  {filteredProjects.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-400 dark:border-slate-700 dark:bg-[#151C2C]">
                      Folder sampah kosong.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {filteredProjects.map((p) => (
                        <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#151C2C]">
                          <div>
                            <div className="font-bold">{p.name}</div>
                            <div className="text-[11px] text-slate-400">{MODULE_META[p.module]?.label}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await api.patch(`/asli-studio/projects/${p.id}`, { trashed: false });
                                setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, trashed: false } : x)));
                                toast.success("Proyek dipulihkan.");
                              }}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                            >
                              <RotateCcw size={12} /> Pulihkan
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await api.delete(`/asli-studio/projects/${p.id}?permanent=true`);
                                setProjects((prev) => prev.filter((x) => x.id !== p.id));
                                toast.success("Proyek dihapus permanen.");
                              }}
                              className="h-8 rounded-lg bg-rose-600 px-3 font-semibold text-white cursor-pointer"
                            >
                              Hapus Permanen
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          </main>

          {/* CONSOLE BANNER & LOGO CUSTOMIZATION MODAL */}
          {customizeModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
              <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Kustomisasi Banner &amp; Logo aslistudio</h3>
                  <button type="button" onClick={() => setCustomizeModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                    <X size={16} />
                  </button>
                </div>

                <div className="mt-4 space-y-4 text-[13px]">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Logo Profil Studio</label>
                      <div className="flex items-center gap-2.5">
                        {configDraft.studio_logo_url ? (
                          <img src={configDraft.studio_logo_url} alt="Logo Studio" className="h-10 w-10 rounded-full object-cover border border-slate-200" />
                        ) : (
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-white">AS</span>
                        )}
                        <input
                          ref={studioLogoUploadRef}
                          type="file"
                          accept="image/*,.svg"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (!f) return;
                            const saved = await handleUploadAsset(f);
                            if (saved?.url) setConfigDraft((d) => ({ ...d, studio_logo_url: saved.url }));
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => studioLogoUploadRef.current?.click()}
                          className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                        >
                          Unggah Logo
                        </button>
                        {configDraft.studio_logo_url && (
                          <button
                            type="button"
                            onClick={() => setConfigDraft((d) => ({ ...d, studio_logo_url: "" }))}
                            className="text-xs text-rose-500 hover:underline cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Gambar Banner Beranda</label>
                      <div className="flex items-center gap-2">
                        <input
                          ref={heroBannerUploadRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (!f) return;
                            const saved = await handleUploadAsset(f);
                            if (saved?.url) setConfigDraft((d) => ({ ...d, hero_banner_url: saved.url }));
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => heroBannerUploadRef.current?.click()}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
                        >
                          <Upload size={13} />
                          <span>Unggah Banner</span>
                        </button>
                        {configDraft.hero_banner_url && (
                          <button
                            type="button"
                            onClick={() => setConfigDraft((d) => ({ ...d, hero_banner_url: "" }))}
                            className="text-xs text-rose-500 hover:underline cursor-pointer"
                          >
                            Hapus Banner
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Label Kecil (Eyebrow)</label>
                    <input
                      value={configDraft.hero_eyebrow}
                      onChange={(e) => setConfigDraft((d) => ({ ...d, hero_eyebrow: e.target.value }))}
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-[13px] outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Judul Utama Banner</label>
                    <input
                      value={configDraft.hero_title}
                      onChange={(e) => setConfigDraft((d) => ({ ...d, hero_title: e.target.value }))}
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-[13px] font-semibold outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Deskripsi Subjudul</label>
                    <textarea
                      rows={2}
                      value={configDraft.hero_subtitle}
                      onChange={(e) => setConfigDraft((d) => ({ ...d, hero_subtitle: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[13px] outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCustomizeModalOpen(false)}
                    className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={handleSaveStudioConfig}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#FF5364] px-4 text-xs font-bold text-white hover:bg-[#F04456] disabled:opacity-50 cursor-pointer"
                  >
                    <Save size={14} />
                    <span>{savingConfig ? "Menyimpan..." : "Simpan Tampilan"}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
