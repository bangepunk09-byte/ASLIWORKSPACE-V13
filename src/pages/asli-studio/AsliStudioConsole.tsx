import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  FileImage,
  Folder,
  FolderPlus,
  Frame,
  Grid,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Library,
  List,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Palette,
  PenTool,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, fileUrl, uploadFile } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import HoldToConfirmButton from "../../components/ui/HoldToConfirmButton";
import { useApp } from "../../context/AppContext";
import {
  type AiStatusInfo,
  type BrandKit,
  type GraphicProjectData,
  type StudioAsset,
  type StudioCollaborator,
  type StudioComment,
  type StudioConsoleConfig,
  type StudioFolder,
  type StudioModuleId,
  type StudioProject,
  type StudioProjectSummary,
  type StudioRole,
  type StudioShareSettings,
  type StudioTemplate,
} from "./studioTypes";
import {
  BUILTIN_STUDIO_TEMPLATES,
  createBlankGraphicData,
  createDefaultDataForModule,
  createPhotoGraphicData,
  photoProjectToGraphicProject,
} from "./studioTemplatesData";
import DOMPurify from "dompurify";
import { renderArtboardToCanvas, triggerDownload } from "./studioExporters";
import {
  formatBytesShort,
  stripImageMetadataAndBuildBlob,
  type MetadataStripResult,
} from "./metadataCleaner";
import GraphicDesignEditor from "./modules/GraphicDesignEditor";
import VideoEditor from "./modules/VideoEditor";
import PresentationBuilder from "./modules/PresentationBuilder";
import DocumentEditor from "./modules/DocumentEditor";
import EmailBuilderEditor from "./modules/EmailBuilderEditor";
import { createBlankEmailData } from "./email/emailTemplates";
import {
  installCustomFontFile,
  loadInstalledCustomFonts,
  removeCustomFont,
  type InstalledCustomFont,
} from "./customFontsStore";
import {
  STUDIO_FONT_LIBRARY,
  ensureStudioFontLoaded,
  preloadFontLibraryShowcase,
} from "./fontLibrary";
import {
  deleteStudioDraftLocal,
  loadAllStudioDraftsLocal,
  loadStudioSession,
  saveStudioDraftLocal,
  saveStudioSession,
} from "./studioDraftStore";
import UiUxTemplateThumb from "./components/UiUxTemplateThumb";
import StudioShareModal from "./components/StudioShareModal";
import StudioCommentsDrawer from "./components/StudioCommentsDrawer";
import FontLibraryModal from "./components/FontLibraryModal";
import { useStudioCollab } from "./useStudioCollab";
import {
  UI_UX_TEMPLATES,
  UI_UX_CATEGORIES,
  UI_UX_COMPLEXITY_FILTERS,
  buildUiUxNodes,
  type UiUxCategory,
  type UiUxComplexity,
  type UiUxTemplate,
} from "./uiUxKitData";

type HubSection = "projects" | "templates" | "metadata" | "brand_assets" | "exports" | "trash";

const TEMPLATE_CATEGORIES = [
  "Semua",
  "Biometrik & e-KYC",
  "Ticketing & Booking",
  "Social Media",
  "YouTube",
  "Print & Poster",
  "Product Photo",
  "Color Grading",
];

function formatDateShort(iso?: string): string {
  if (!iso) return "Baru saja";
  try {
    return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return iso;
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Gagal membaca file lokal."));
    reader.readAsDataURL(file);
  });
}

function getImageDimensionsFromUrl(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve({ width: img.naturalWidth || 1080, height: img.naturalHeight || 1350 });
    img.onerror = () => resolve({ width: 1080, height: 1350 });
    img.src = fileUrl(url);
  });
}

function StudioSafeImage({
  src,
  alt,
  className = "",
  fallbackLabel,
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}) {
  const [failed, setFailed] = useState(false);
  const resolved = src ? fileUrl(src) : "";
  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (!resolved || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 bg-surface2 text-sub ${className}`}
        aria-label={alt}
      >
        <FileImage size={20} className="opacity-60" />
        {fallbackLabel && <span className="max-w-[90%] truncate text-[10px] opacity-75">{fallbackLabel}</span>}
      </div>
    );
  }
  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}

function StudioPresenceAvatar({
  name,
  avatarUrl,
  color,
  title,
  size = 28,
}: {
  name?: string;
  avatarUrl?: string | null;
  color?: string;
  title?: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const resolved = avatarUrl ? fileUrl(avatarUrl) : "";
  useEffect(() => {
    setFailed(false);
  }, [resolved]);
  return (
    <div
      title={title}
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand/10 font-bold text-ink shadow-xs select-none"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(9, Math.round(size * 0.37)),
        ...(color ? { boxShadow: `0 0 0 2px ${color}` } : {}),
      }}
    >
      {resolved && !failed ? (
        <img
          src={resolved}
          alt={name || ""}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        (name || "U").trim().charAt(0).toUpperCase()
      )}
    </div>
  );
}

function normalizeProjectForEditor(proj: StudioProject): StudioProject {
  if (proj.module === "photo" && proj.data && !proj.data.artboards) {
    return {
      ...proj,
      module: "graphic",
      data: photoProjectToGraphicProject(proj.data, proj.name),
    };
  }
  return proj;
}

function createMultiFrameCampaignData(): GraphicProjectData {
  const base = createBlankGraphicData(1080, 1350, "Slide 1 · IG Post");
  base.artboards.push(
    {
      id: "ab_2",
      name: "Slide 2 · IG Story",
      x: 1320,
      y: 100,
      width: 1080,
      height: 1920,
      background: { type: "solid", color: "#141519" },
    },
    {
      id: "ab_3",
      name: "Slide 3 · Banner",
      x: 2540,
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
      name: "Banner Headline",
      x: 120,
      y: 360,
      width: 1200,
      height: 200,
      rotation: 0,
      opacity: 1,
      fill: { type: "solid", color: "#0F172A" },
      text: "Kampanye Visual Terpadu",
      fontFamily: "DM Sans",
      fontSize: 82,
      fontWeight: 700,
      lineHeight: 1.1,
      letterSpacing: -1.5,
      textAlign: "left",
    }
  );
  return base;
}

export interface AsliStudioConsoleProps {
  embedded?: boolean;
  isActive?: boolean;
  modeSwitcher?: React.ReactNode;
  onSwitchToMiniStudio?: (e?: React.MouseEvent<HTMLButtonElement>) => void;
}

export default function AsliStudioConsole({
  embedded = false,
  isActive = true,
  modeSwitcher,
  onSwitchToMiniStudio,
}: AsliStudioConsoleProps = {}) {
  const { me, ws, platformNotices, users: workspaceUsers } = useApp() as any;

  useEffect(() => {
    if (!embedded || isActive) {
      document.title = "aslispace";
    }
  }, [embedded, isActive]);

  // Lazy-load multi-source studio showcase fonts + persisted user-installed custom fonts
  useEffect(() => {
    loadInstalledCustomFonts().catch(() => {});
    preloadFontLibraryShowcase();
  }, []);

  // Bootstrap Data
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<StudioProjectSummary[]>([]);
  const [customTemplates, setCustomTemplates] = useState<StudioTemplate[]>([]);
  const [folders, setFolders] = useState<StudioFolder[]>([]);
  const [assets, setAssets] = useState<StudioAsset[]>([]);
  const [brandKit, setBrandKit] = useState<BrandKit>({
    brand_name: "ASLISPACE",
    colors: [
      { id: "c1", name: "Obsidian Ink", hex: "#141519" },
      { id: "c2", name: "Coral Signal", hex: "#FF5722" },
      { id: "c3", name: "Crimson Brand", hex: "#FF5364" },
      { id: "c4", name: "Pure Surface", hex: "#FFFFFF" },
    ],
    fonts: [{ id: "f1", role: "Heading", family: "DM Sans", weight: 700 }],
    logos: [],
  });
  const [studioConfig, setStudioConfig] = useState<StudioConsoleConfig>({
    hero_eyebrow: "Mulai Membuat",
    hero_title: "Desain, Edit Foto, dalam Satu Editor",
    hero_subtitle: "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace.",
    hero_banner_url: "",
    studio_logo_url: "",
  });
  const platformStudioBanner = platformNotices?.login_branding;
  const effectiveHeroBanner = {
    eyebrow:
      (typeof platformStudioBanner?.asli_studio_banner_eyebrow === "string" &&
        platformStudioBanner.asli_studio_banner_eyebrow.trim()) ||
      studioConfig.hero_eyebrow ||
      "Mulai Membuat",
    title:
      (typeof platformStudioBanner?.asli_studio_banner_title === "string" &&
        platformStudioBanner.asli_studio_banner_title.trim()) ||
      studioConfig.hero_title ||
      "Desain, Edit Foto, dalam Satu Editor",
    subtitle:
      (typeof platformStudioBanner?.asli_studio_banner_subtitle === "string" &&
        platformStudioBanner.asli_studio_banner_subtitle.trim()) ||
      studioConfig.hero_subtitle ||
      "Buat desain visual, edit dan retouch foto, atur compositing, hingga export—semua dalam satu workspace.",
    url:
      typeof platformStudioBanner?.asli_studio_banner_url === "string"
        ? platformStudioBanner.asli_studio_banner_url.trim()
        : studioConfig.hero_banner_url || "",
  };
  const [exportsLog, setExportsLog] = useState<any[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatusInfo>({
    configured: false,
    provider: null,
    message: "Smart Photo Engine siap digunakan.",
  });

  // Figma-style Multi-Tab State (Home tab = null, or active project ID)
  const [openTabs, setOpenTabs] = useState<StudioProject[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [editorInitialTab, setEditorInitialTab] = useState<"properties" | "adjust" | "effects" | "retouch" | "layers">("properties");

  // Per-active-tab Editor Undo/Redo & Zoom
  const [undoMap, setUndoMap] = useState<Record<string, any[]>>({});
  const [redoMap, setRedoMap] = useState<Record<string, any[]>>({});
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved");
  const [editorZoom, setEditorZoom] = useState(0.56);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [presenterMode, setPresenterMode] = useState(false);
  const [openingTransition, setOpeningTransition] = useState<{
    title: string;
    subtitle: string;
    fading?: boolean;
  } | null>(null);

  // Hub Navigation & Filtering
  const [hubSection, setHubSection] = useState<HubSection>("projects");
  const [ownershipFilter, setOwnershipFilter] = useState<"all" | "mine" | "shared">("all");
  const [activeFolderId, setActiveFolderId] = useState<string>("all");
  const [templateCategory, setTemplateCategory] = useState<string>("Semua");
  const [hubUiUxCat, setHubUiUxCat] = useState<"Semua" | UiUxCategory>("Semua");
  const [hubUiUxLvl, setHubUiUxLvl] = useState<"Semua" | UiUxComplexity>("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  // Sharing & Real-time Comments State
  const [shareModalTarget, setShareModalTarget] = useState<{ id: string; name: string } | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);

  // Metadata Stripper State (Homepage Quick Card + Dedicated Metadata View)
  const [strippingMeta, setStrippingMeta] = useState(false);
  const [metaHistory, setMetaHistory] = useState<MetadataStripResult[]>([]);

  // Studio Banner / Logo Customizer Modal
  const [customizeModalOpen, setCustomizeModalOpen] = useState(false);
  const [configDraft, setConfigDraft] = useState<StudioConsoleConfig>(studioConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  // Brand Kit quick add & Font Library
  const [newColorHex, setNewColorHex] = useState("#FF5722");
  const [newColorName, setNewColorName] = useState("");
  const [fontLibraryOpen, setFontLibraryOpen] = useState(false);
  const [fontLibraryTargetId, setFontLibraryTargetId] = useState<string | null>(null);
  const [installedCustomFonts, setInstalledCustomFonts] = useState<InstalledCustomFont[]>([]);
  const [installingBrandFont, setInstallingBrandFont] = useState(false);

  // Save As Template modal
  const [saveTplOpen, setSaveTplOpen] = useState(false);
  const [tplNameDraft, setTplNameDraft] = useState("");

  // Refs
  const autosaveRef = useRef<any>(null);
  const dirtyProjectsRef = useRef<Map<string, StudioProject>>(new Map());
  const sessionRestoredRef = useRef(false);
  const lastUndoAtRef = useRef<number>(0);
  const lastRemoteBroadcastRef = useRef<number>(0);
  const remoteOpDebounceRef = useRef<any>(null);
  const localLockedSelectionRef = useRef<{ ids: Set<string>; editingNodeId: string | null }>({
    ids: new Set(),
    editingNodeId: null,
  });
  const activeShareTokenMapRef = useRef<Map<string, string>>(new Map());
  const deviceImportRef = useRef<HTMLInputElement>(null);
  const metaDropInputRef = useRef<HTMLInputElement>(null);
  const assetUploadRef = useRef<HTMLInputElement>(null);
  const brandLogoUploadRef = useRef<HTMLInputElement>(null);
  const fontUploadInputRef = useRef<HTMLInputElement>(null);
  const heroBannerUploadRef = useRef<HTMLInputElement>(null);
  const studioLogoUploadRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const syncCustomFonts = () => {
      void loadInstalledCustomFonts().then((list) => {
        if (active) setInstalledCustomFonts(list);
      });
    };
    syncCustomFonts();
    window.addEventListener("aslistudio:fonts-changed", syncCustomFonts);
    return () => {
      active = false;
      window.removeEventListener("aslistudio:fonts-changed", syncCustomFonts);
    };
  }, []);

  const activeProject = useMemo(
    () => (activeTabId ? openTabs.find((t) => t.id === activeTabId) || null : null),
    [openTabs, activeTabId]
  );

  const activeProjectRole: StudioRole = useMemo(() => {
    if (!activeProject) return "owner";
    if (activeProject.my_role) return activeProject.my_role;
    if (activeProject.created_by && me?.user_id && activeProject.created_by === me.user_id) {
      return "owner";
    }
    return "owner";
  }, [activeProject, me?.user_id]);

  const canAccessStudio = useMemo(() => {
    if (!me?.user_id) return false;
    if (ws?.studio_enabled === false) return false;
    const role = String(me?.role || "").toLowerCase();
    return role === "super_admin" || me?.can_access_mini_studio === true;
  }, [me, ws]);

  const buildClientMiniPreview = useCallback((rawData: any) => {
    const artboards = Array.isArray(rawData?.artboards) ? rawData.artboards : [];
    const firstAb = artboards[0];
    if (!firstAb || !firstAb.width || !firstAb.height) return null;
    const rawNodes = Array.isArray(rawData?.nodes) ? rawData.nodes : [];
    const nodes = rawNodes
      .filter((n: any) => n && n.artboardId === firstAb.id && !n.hidden)
      .slice(0, 40)
      .map((n: any) => ({
        id: n.id,
        type: n.type,
        x: n.x || 0,
        y: n.y || 0,
        width: n.width || 0,
        height: n.height || 0,
        rotation: n.rotation || 0,
        opacity: n.opacity ?? 1,
        fill: n.fill,
        strokeColor: n.strokeColor,
        strokeWidth: n.strokeWidth,
        cornerRadius: n.cornerRadius,
        text: typeof n.text === "string" ? n.text.slice(0, 220) : undefined,
        fontSize: n.fontSize,
        fontWeight: n.fontWeight,
        fontFamily: n.fontFamily,
        fontStyle: n.fontStyle,
        textAlign: n.textAlign,
        lineHeight: n.lineHeight,
        letterSpacing: n.letterSpacing,
        textTransform: n.textTransform,
        textBgColor: n.textBgColor,
        src: typeof n.src === "string" && n.src.length <= 280000 ? n.src : undefined,
        svgBody: typeof n.svgBody === "string" && n.svgBody.length <= 8000 ? n.svgBody : undefined,
        svgViewBox: n.svgViewBox,
        flipX: Boolean(n.flipX),
        flipY: Boolean(n.flipY),
        isMask: Boolean(n.isMask),
      }));
    return {
      artboard: {
        width: firstAb.width,
        height: firstAb.height,
        background: firstAb.background,
      },
      nodes,
    };
  }, []);

  const generateStudioThumbnailUrl = useCallback(async (rawData: any): Promise<string | null> => {
    try {
      const artboards = Array.isArray(rawData?.artboards) ? rawData.artboards : [];
      const firstAb = artboards[0];
      if (!firstAb || !firstAb.width || !firstAb.height) return null;
      const nodes = Array.isArray(rawData?.nodes) ? rawData.nodes : [];
      const fullCanvas = await renderArtboardToCanvas(firstAb, nodes, { scale: 0.5 });
      const maxEdge = 360;
      const ratio = Math.min(1, maxEdge / Math.max(fullCanvas.width, fullCanvas.height, 1));
      const tw = Math.max(1, Math.round(fullCanvas.width * ratio));
      const th = Math.max(1, Math.round(fullCanvas.height * ratio));
      const thumbCanvas = document.createElement("canvas");
      thumbCanvas.width = tw;
      thumbCanvas.height = th;
      const tctx = thumbCanvas.getContext("2d");
      if (!tctx) return null;
      tctx.fillStyle = "#FFFFFF";
      tctx.fillRect(0, 0, tw, th);
      tctx.drawImage(fullCanvas, 0, 0, tw, th);
      const dataUrl = thumbCanvas.toDataURL("image/jpeg", 0.78);
      return dataUrl.length <= 220000 ? dataUrl : null;
    } catch {
      return null;
    }
  }, []);

  // Persist Active Project (RBAC-aware Backend + Local Draft Cleanup + Real Thumbnail Capture)
  const persistProjectNow = useCallback(async (proj: StudioProject) => {
    const role: StudioRole =
      proj.my_role ||
      (proj.created_by && me?.user_id && proj.created_by === me.user_id ? "owner" : "owner");
    if (role === "viewer" || role === "commenter") {
      dirtyProjectsRef.current.delete(proj.id);
      setSaveState("saved");
      return;
    }

    setSaveState("saving");
    saveStudioDraftLocal(proj, me?.user_id).catch(() => {});
    try {
      const firstAb = Array.isArray(proj.data?.artboards) ? proj.data.artboards[0] : null;
      const miniPreview = proj.module === "graphic" ? buildClientMiniPreview(proj.data) : null;
      const previewUrl =
        proj.module === "graphic" && firstAb ? await generateStudioThumbnailUrl(proj.data) : null;
      const nextThumbnailMeta = firstAb
        ? {
            ...(proj.thumbnail_meta || {}),
            dims: `${firstAb.width}×${firstAb.height}`,
            ...(previewUrl ? { preview_url: previewUrl } : {}),
          }
        : proj.thumbnail_meta || undefined;

      const shareTok = activeShareTokenMapRef.current.get(proj.id);
      const bodyPayload: any = {
        data: proj.data,
        ...(nextThumbnailMeta ? { thumbnail_meta: nextThumbnailMeta } : {}),
      };
      if (role === "owner") {
        bodyPayload.name = proj.name;
      }

      const { data } = await api.patch(`/asli-studio/projects/${proj.id}`, bodyPayload, {
        headers: shareTok ? { "X-Studio-Share-Token": shareTok } : undefined,
      });
      dirtyProjectsRef.current.delete(proj.id);
      setProjects((prev) =>
        prev.map((p) =>
          p.id === proj.id
            ? {
                ...p,
                name: data.name,
                updated_at: data.updated_at,
                revision: data.revision ?? p.revision,
                thumbnail_meta: data.thumbnail_meta || nextThumbnailMeta || p.thumbnail_meta,
                mini_preview: miniPreview || p.mini_preview || null,
              }
            : p
        )
      );
      setSaveState("saved");
    } catch {
      setSaveState("dirty");
    }
  }, [buildClientMiniPreview, generateStudioThumbnailUrl, me?.user_id]);

  const flushDirtyProjects = useCallback(() => {
    if (autosaveRef.current) {
      clearTimeout(autosaveRef.current);
      autosaveRef.current = null;
    }
    const pending = Array.from(dirtyProjectsRef.current.values());
    if (pending.length === 0) return;
    pending.forEach((proj) => {
      saveStudioDraftLocal(proj, me?.user_id).catch(() => {});
      persistProjectNow(proj);
    });
  }, [persistProjectNow, me?.user_id]);

  const fetchBootstrap = useCallback(async () => {
    try {
      const [{ data }, localDrafts] = await Promise.all([
        api.get("/asli-studio/bootstrap"),
        loadAllStudioDraftsLocal(me?.user_id),
      ]);
      const serverProjects: StudioProjectSummary[] = data.projects || [];
      setProjects(serverProjects);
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

      // Restore previous open editor session & unsaved IndexedDB drafts after refresh or menu navigation
      if (!sessionRestoredRef.current) {
        sessionRestoredRef.current = true;
        const savedSession = loadStudioSession(me?.user_id);
        const validHubSections: HubSection[] = ["projects", "templates", "metadata", "brand_assets", "exports", "trash"];
        if (savedSession?.hubSection && validHubSections.includes(savedSession.hubSection as HubSection)) {
          setHubSection(savedSession.hubSection as HubSection);
        }

        const draftById = new Map(localDrafts.map((d) => [d.id, d]));
        const aliveIds = new Set(serverProjects.filter((p) => !p.trashed).map((p) => p.id));
        const idsToRestore = (savedSession?.openTabIds || []).filter((id) => aliveIds.has(id));
        if (savedSession?.activeTabId && !idsToRestore.includes(savedSession.activeTabId) && aliveIds.has(savedSession.activeTabId)) {
          idsToRestore.push(savedSession.activeTabId);
        }

        if (idsToRestore.length > 0) {
          const restoredTabs: StudioProject[] = [];
          await Promise.all(
            idsToRestore.slice(0, 6).map(async (id) => {
              const localDraft = draftById.get(id);
              let serverProj: StudioProject | null = null;
              if (aliveIds.has(id)) {
                try {
                  const res = await api.get(`/asli-studio/projects/${id}`);
                  serverProj = normalizeProjectForEditor(res.data);
                } catch {
                  // fallback to local draft
                }
              }
              if (localDraft && serverProj) {
                const srvTs = serverProj.updated_at ? new Date(serverProj.updated_at).getTime() : 0;
                const chosen = localDraft.savedAt > srvTs + 1500 ? normalizeProjectForEditor(localDraft.project) : serverProj;
                restoredTabs.push(chosen);
                if (localDraft.savedAt > srvTs + 1500) {
                  persistProjectNow(chosen);
                }
              } else if (localDraft) {
                restoredTabs.push(normalizeProjectForEditor(localDraft.project));
              } else if (serverProj) {
                restoredTabs.push(serverProj);
              }
            })
          );

          if (restoredTabs.length > 0) {
            setOpenTabs(restoredTabs);
            const targetActive =
              savedSession?.activeTabId && restoredTabs.some((t) => t.id === savedSession.activeTabId)
                ? savedSession.activeTabId
                : null;
            if (targetActive) {
              const act = restoredTabs.find((t) => t.id === targetActive);
              const onlyImg =
                act &&
                (act.module === "photo" ||
                  (act.data?.nodes?.length > 0 && act.data.nodes.every((n: any) => n.type === "image")));
              setEditorInitialTab(onlyImg ? "adjust" : "properties");
              setActiveTabId(targetActive);
            }
          }
        }

        // Check URL for private share link invite (?studio_project=<id>&share_token=<token>)
        try {
          const urlParams = new URLSearchParams(window.location.search);
          const sharedProjId = urlParams.get("studio_project");
          const sharedToken = urlParams.get("share_token");
          if (sharedProjId && sharedToken) {
            activeShareTokenMapRef.current.set(sharedProjId, sharedToken);
            try {
              const { data: joinedProj } = await api.post(
                `/asli-studio/projects/${sharedProjId}/join-link`,
                { share_token: sharedToken }
              );
              const normalizedJoined = normalizeProjectForEditor(joinedProj);
              setProjects((prev) =>
                prev.some((p) => p.id === normalizedJoined.id)
                  ? prev.map((p) => (p.id === normalizedJoined.id ? { ...p, ...normalizedJoined } : p))
                  : [normalizedJoined, ...prev]
              );
              setOpenTabs((prev) =>
                prev.some((t) => t.id === normalizedJoined.id) ? prev : [...prev, normalizedJoined]
              );
              setActiveTabId(normalizedJoined.id);
              setEditorZoom(normalizedJoined.module === "email" ? 1 : 0.56);
              toast.success(`Membuka desain bersama "${normalizedJoined.name}"`);
            } catch (err: any) {
              toast.error(err?.response?.data?.detail || "Tautan berbagi tidak valid atau sudah dinonaktifkan.");
            } finally {
              urlParams.delete("studio_project");
              urlParams.delete("share_token");
              const nextQs = urlParams.toString();
              const cleanUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ""}${window.location.hash}`;
              window.history.replaceState({}, "", cleanUrl);
            }
          }
        } catch {}
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal memuat data aslistudio.");
    } finally {
      setLoading(false);
    }
  }, [persistProjectNow, me?.user_id]);

  useEffect(() => {
    if (canAccessStudio) fetchBootstrap();
    else setLoading(false);
  }, [canAccessStudio, fetchBootstrap]);

  // Persist active editing session (open tabs, active project, hub section) so switching menus or refreshing never loses place
  useEffect(() => {
    if (!sessionRestoredRef.current) return;
    saveStudioSession({
      activeTabId,
      openTabIds: openTabs.map((t) => t.id),
      hubSection,
    }, me?.user_id);
  }, [activeTabId, openTabs, hubSection, me?.user_id]);

  // Flush dirty drafts immediately on tab hide, page reload, studio switch, or component unmount
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") flushDirtyProjects();
    };
    const onBeforeUnload = () => flushDirtyProjects();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onBeforeUnload);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onBeforeUnload);
      window.removeEventListener("beforeunload", onBeforeUnload);
      flushDirtyProjects();
    };
  }, [flushDirtyProjects]);

  useEffect(() => {
    if (!isActive) flushDirtyProjects();
  }, [isActive, flushDirtyProjects]);

  // Ctrl+K search shortcut on Home Hub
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

  // Update Active Project Data with Undo Stack & Instant Local + Fast Cloud Autosave
  // =========================================================================
  // REAL-TIME COLLABORATION (WebSocket Room per Active Project)
  // =========================================================================
  const handleSelectionChange = useCallback((ids: string[], editingNodeId: string | null) => {
    localLockedSelectionRef.current = { ids: new Set(ids), editingNodeId };
  }, []);

  const applyRemoteOpToData = useCallback((curr: any, opType: string, payload: any) => {
    if (!curr || typeof curr !== "object") return curr;
    const lockedIds = localLockedSelectionRef.current.ids;
    const editingId = localLockedSelectionRef.current.editingNodeId;

    if (opType === "project:replace_data") {
      if (!payload || typeof payload !== "object") return curr;
      // Preserve nodes currently locked/text-edited by local user to avoid overwriting live typing
      if (Array.isArray(curr.nodes) && Array.isArray(payload.nodes) && editingId) {
        const localEditingNode = curr.nodes.find((n: any) => n && n.id === editingId);
        if (localEditingNode) {
          return {
            ...payload,
            nodes: payload.nodes.map((n: any) => (n && n.id === editingId ? localEditingNode : n)),
          };
        }
      }
      return payload;
    }

    if (opType === "graphic:nodes_patch") {
      const patches = Array.isArray(payload?.patches) ? payload.patches : [];
      if (patches.length === 0 || !Array.isArray(curr.nodes)) return curr;
      const map = new Map<string, any>();
      for (const p of patches) {
        if (!p?.id || !p.patch) continue;
        // Skip incoming patch if local user is actively editing/dragging that node
        if (p.id === editingId || lockedIds.has(p.id)) continue;
        map.set(p.id, p.patch);
      }
      if (map.size === 0) return curr;
      return {
        ...curr,
        nodes: curr.nodes.map((n: any) => {
          const patch = map.get(n?.id);
          if (!patch) return n;
          const { id: _id, type: _type, ...safePatch } = patch;
          return { ...n, ...safePatch };
        }),
      };
    }

    if (opType === "graphic:node_create") {
      const node = payload?.node;
      if (!node?.id || !Array.isArray(curr.nodes)) return curr;
      if (curr.nodes.some((n: any) => n?.id === node.id)) return curr;
      return { ...curr, nodes: [...curr.nodes, node] };
    }

    if (opType === "graphic:node_delete") {
      const ids: string[] = Array.isArray(payload?.ids) ? payload.ids : payload?.id ? [payload.id] : [];
      const idSet = new Set(ids.filter((id) => id !== editingId));
      if (idSet.size === 0 || !Array.isArray(curr.nodes)) return curr;
      return { ...curr, nodes: curr.nodes.filter((n: any) => n && !idSet.has(n.id)) };
    }

    if (opType === "graphic:nodes_reorder") {
      const order: string[] = Array.isArray(payload?.order) ? payload.order : [];
      if (order.length === 0 || !Array.isArray(curr.nodes)) return curr;
      const map = new Map<string, any>(curr.nodes.map((n: any) => [n.id, n]));
      const next: any[] = [];
      for (const id of order) {
        const n = map.get(id);
        if (n) {
          next.push(n);
          map.delete(id);
        }
      }
      for (const rest of map.values()) next.push(rest);
      return { ...curr, nodes: next };
    }

    if (opType === "graphic:artboard_patch") {
      const abId = payload?.id;
      const patch = payload?.patch;
      if (!abId || !patch || !Array.isArray(curr.artboards)) return curr;
      return {
        ...curr,
        artboards: curr.artboards.map((a: any) => (a?.id === abId ? { ...a, ...patch, id: abId } : a)),
      };
    }

    if (opType === "graphic:artboard_create") {
      const ab = payload?.artboard;
      if (!ab?.id || !Array.isArray(curr.artboards)) return curr;
      if (curr.artboards.some((a: any) => a?.id === ab.id)) return curr;
      return { ...curr, artboards: [...curr.artboards, ab] };
    }

    if (opType === "graphic:artboard_delete") {
      const abId = payload?.id;
      if (!abId || !Array.isArray(curr.artboards) || curr.artboards.length <= 1) return curr;
      return {
        ...curr,
        artboards: curr.artboards.filter((a: any) => a?.id !== abId),
        nodes: Array.isArray(curr.nodes) ? curr.nodes.filter((n: any) => n?.artboardId !== abId) : [],
      };
    }

    return curr;
  }, []);

  const handleRemoteOp = useCallback(
    (evt: { op_id: string; op_type: string; payload: any; revision: number }) => {
      if (!activeTabId) return;
      setOpenTabs((tabs) =>
        tabs.map((tab) => {
          if (tab.id !== activeTabId) return tab;
          const nextData = applyRemoteOpToData(tab.data, evt.op_type, evt.payload);
          if (nextData === tab.data) return tab;
          return { ...tab, data: nextData, revision: evt.revision ?? tab.revision };
        })
      );
    },
    [activeTabId, applyRemoteOpToData]
  );

  const handleRemoteComment = useCallback(
    (evt: { action: "created" | "updated" | "deleted"; comment: StudioComment; comments: StudioComment[] }) => {
      if (!activeTabId) return;
      setOpenTabs((tabs) =>
        tabs.map((tab) =>
          tab.id === activeTabId ? { ...tab, comments: evt.comments, comments_count: evt.comments.length } : tab
        )
      );
      setProjects((prev) =>
        prev.map((p) => (p.id === activeTabId ? { ...p, comments_count: evt.comments.length } : p))
      );
    },
    [activeTabId]
  );

  const handleRemoteAccessChanged = useCallback(
    (evt: {
      role: StudioRole | null;
      revoked: boolean;
      reason?: string;
      collaborators?: StudioCollaborator[];
      share_settings?: StudioShareSettings;
    }) => {
      if (!activeTabId) return;
      if (evt.revoked) {
        toast.error(evt.reason || "Akses Anda ke desain ini telah dicabut.");
        dirtyProjectsRef.current.delete(activeTabId);
        setOpenTabs((prev) => prev.filter((t) => t.id !== activeTabId));
        setProjects((prev) => prev.filter((p) => p.id !== activeTabId));
        setActiveTabId(null);
        setShareModalTarget(null);
        setCommentsOpen(false);
        return;
      }
      setOpenTabs((tabs) =>
        tabs.map((t) =>
          t.id === activeTabId
            ? {
                ...t,
                ...(evt.role ? { my_role: evt.role, is_owner: evt.role === "owner" } : {}),
                ...(evt.collaborators ? { collaborators: evt.collaborators } : {}),
                ...(evt.share_settings ? { share_settings: evt.share_settings } : {}),
              }
            : t
        )
      );
      setProjects((prev) =>
        prev.map((p) =>
          p.id === activeTabId
            ? {
                ...p,
                ...(evt.role ? { my_role: evt.role, is_owner: evt.role === "owner" } : {}),
                ...(evt.collaborators ? { collaborators: evt.collaborators } : {}),
                ...(evt.share_settings ? { share_settings: evt.share_settings } : {}),
              }
            : p
        )
      );
      if (evt.role && activeProject?.my_role && evt.role !== activeProject.my_role) {
        const label =
          evt.role === "editor" ? "Editor" : evt.role === "commenter" ? "Komentator" : "Hanya Lihat";
        toast.info(`Peran akses Anda diubah menjadi ${label}`);
      }
    },
    [activeTabId, activeProject?.my_role]
  );

  const handleRemoteMetaUpdated = useCallback(
    (patch: { name?: string }) => {
      if (!activeTabId || !patch?.name) return;
      setOpenTabs((tabs) => tabs.map((t) => (t.id === activeTabId ? { ...t, name: patch.name! } : t)));
      setProjects((prev) => prev.map((p) => (p.id === activeTabId ? { ...p, name: patch.name! } : p)));
    },
    [activeTabId]
  );

  const handleReconnectResync = useCallback(async () => {
    if (!activeTabId) return;
    const shareTok = activeShareTokenMapRef.current.get(activeTabId);
    try {
      const { data } = await api.get(`/asli-studio/projects/${activeTabId}`, {
        headers: shareTok ? { "X-Studio-Share-Token": shareTok } : undefined,
      });
      const fresh = normalizeProjectForEditor(data);
      setOpenTabs((tabs) => tabs.map((t) => (t.id === activeTabId ? fresh : t)));
    } catch {}
  }, [activeTabId]);

  const collab = useStudioCollab({
    projectId: activeTabId,
    shareToken: activeTabId ? activeShareTokenMapRef.current.get(activeTabId) || null : null,
    enabled: Boolean(activeTabId && canAccessStudio),
    onRemoteOp: handleRemoteOp,
    onCommentEvent: handleRemoteComment,
    onAccessChanged: handleRemoteAccessChanged,
    onMetaUpdated: handleRemoteMetaUpdated,
    onReconnectSync: handleReconnectResync,
  });

  const effectivePresence = useMemo(() => {
    const userMap = new Map<string, any>();
    if (Array.isArray(workspaceUsers)) {
      for (const u of workspaceUsers) {
        if (u?.user_id) userMap.set(String(u.user_id), u);
      }
    }
    const meAvatar = me?.avatar || me?.picture || me?.avatar_url || null;
    return collab.presence.map((u) => {
      const live = u.user_id ? userMap.get(String(u.user_id)) : null;
      const liveAvatar = live?.avatar || live?.picture || live?.avatar_url || null;
      const isSelf = (collab.myClientId && u.client_id === collab.myClientId) || (me?.user_id && u.user_id === me.user_id);
      const resolvedAvatar = u.avatar_url || liveAvatar || (isSelf ? meAvatar : null) || null;
      const resolvedName = u.name || live?.name || (isSelf ? me?.name : "") || "Pengguna";
      return {
        ...u,
        name: resolvedName,
        avatar_url: resolvedAvatar,
      };
    });
  }, [collab.presence, collab.myClientId, me?.user_id, me?.name, me?.avatar, me?.picture, me?.avatar_url, workspaceUsers]);

  const emitDeltaOrSnapshot = useCallback(
    (prevData: any, nextData: any) => {
      if (activeProjectRole !== "owner" && activeProjectRole !== "editor") return;
      const sendBroadcast = () => {
        try {
          if (
            Array.isArray(prevData?.nodes) &&
            Array.isArray(nextData?.nodes) &&
            Array.isArray(prevData?.artboards) &&
            Array.isArray(nextData?.artboards) &&
            prevData.artboards.length === nextData.artboards.length &&
            prevData.nodes.length === nextData.nodes.length
          ) {
            const changedPatches: Array<{ id: string; patch: any }> = [];
            for (let i = 0; i < nextData.nodes.length; i++) {
              const a = prevData.nodes[i];
              const b = nextData.nodes[i];
              if (a && b && a.id === b.id && a !== b) {
                const diff: any = {};
                let hasDiff = false;
                for (const key of Object.keys(b)) {
                  if (key === "id" || key === "type") continue;
                  if (a[key] !== b[key]) {
                    diff[key] = b[key];
                    hasDiff = true;
                  }
                }
                if (hasDiff) changedPatches.push({ id: b.id, patch: diff });
              }
            }
            if (changedPatches.length > 0 && changedPatches.length <= 40) {
              collab.sendOp("graphic:nodes_patch", { patches: changedPatches });
              return;
            }
          }
          collab.sendOp("project:replace_data", nextData);
        } catch {}
      };

      const now = Date.now();
      if (now - lastRemoteBroadcastRef.current >= 50) {
        lastRemoteBroadcastRef.current = now;
        sendBroadcast();
      } else {
        if (remoteOpDebounceRef.current) clearTimeout(remoteOpDebounceRef.current);
        remoteOpDebounceRef.current = setTimeout(() => {
          lastRemoteBroadcastRef.current = Date.now();
          sendBroadcast();
        }, 55);
      }
    },
    [activeProjectRole, collab]
  );

  const handleProjectDataChange = useCallback(
    (nextData: any) => {
      if (!activeTabId) return;
      if (activeProjectRole === "viewer" || activeProjectRole === "commenter") return;
      const now = Date.now();
      const shouldPushUndo = now - lastUndoAtRef.current > 420;
      lastUndoAtRef.current = now;

      let prevSnapshot: any = null;
      setOpenTabs((tabs) =>
        tabs.map((tab) => {
          if (tab.id !== activeTabId) return tab;
          prevSnapshot = tab.data;
          if (shouldPushUndo) {
            setUndoMap((prev) => ({
              ...prev,
              [tab.id]: [...(prev[tab.id] || []).slice(-29), tab.data],
            }));
            setRedoMap((prev) => ({ ...prev, [tab.id]: [] }));
          }
          const updated: StudioProject = { ...tab, data: nextData, updated_at: new Date().toISOString() };
          dirtyProjectsRef.current.set(updated.id, updated);
          saveStudioDraftLocal(updated, me?.user_id).catch(() => {});
          setSaveState("dirty");
          if (autosaveRef.current) clearTimeout(autosaveRef.current);
          autosaveRef.current = setTimeout(() => persistProjectNow(updated), 650);
          return updated;
        })
      );
      if (prevSnapshot !== null) {
        emitDeltaOrSnapshot(prevSnapshot, nextData);
      }
    },
    [activeTabId, activeProjectRole, persistProjectNow, me?.user_id, emitDeltaOrSnapshot]
  );

  const handleRenameActiveProject = useCallback(
    (nextName: string) => {
      if (!activeProject || activeProjectRole !== "owner") return;
      const updated = { ...activeProject, name: nextName, updated_at: new Date().toISOString() };
      dirtyProjectsRef.current.set(updated.id, updated);
      setOpenTabs((tabs) => tabs.map((t) => (t.id === activeProject.id ? updated : t)));
      persistProjectNow(updated);
    },
    [activeProject, activeProjectRole, persistProjectNow]
  );

  const handleUndo = useCallback(() => {
    if (!activeProject || activeProjectRole === "viewer" || activeProjectRole === "commenter") return;
    const stack = undoMap[activeProject.id] || [];
    if (stack.length === 0) return;
    const prevData = stack[stack.length - 1];
    setUndoMap((m) => ({ ...m, [activeProject.id]: stack.slice(0, -1) }));
    setRedoMap((m) => ({ ...m, [activeProject.id]: [...(m[activeProject.id] || []), activeProject.data] }));
    const updated = { ...activeProject, data: prevData, updated_at: new Date().toISOString() };
    dirtyProjectsRef.current.set(updated.id, updated);
    setOpenTabs((tabs) => tabs.map((t) => (t.id === activeProject.id ? updated : t)));
    collab.sendOp("project:replace_data", prevData);
    persistProjectNow(updated);
  }, [activeProject, activeProjectRole, undoMap, persistProjectNow, collab]);

  const handleRedo = useCallback(() => {
    if (!activeProject || activeProjectRole === "viewer" || activeProjectRole === "commenter") return;
    const stack = redoMap[activeProject.id] || [];
    if (stack.length === 0) return;
    const nextData = stack[stack.length - 1];
    setRedoMap((m) => ({ ...m, [activeProject.id]: stack.slice(0, -1) }));
    setUndoMap((m) => ({ ...m, [activeProject.id]: [...(m[activeProject.id] || []), activeProject.data] }));
    const updated = { ...activeProject, data: nextData, updated_at: new Date().toISOString() };
    dirtyProjectsRef.current.set(updated.id, updated);
    setOpenTabs((tabs) => tabs.map((t) => (t.id === activeProject.id ? updated : t)));
    collab.sendOp("project:replace_data", nextData);
    persistProjectNow(updated);
  }, [activeProject, activeProjectRole, redoMap, persistProjectNow, collab]);

  // Open / Create Project in Figma Tab Bar
  const openProjectInTab = useCallback(
    (proj: StudioProject, initTab: "properties" | "adjust" | "effects" | "retouch" | "layers" = "properties") => {
      const normalized = normalizeProjectForEditor(proj);
      setOpenTabs((prev) => {
        const exists = prev.some((t) => t.id === normalized.id);
        return exists ? prev.map((t) => (t.id === normalized.id ? normalized : t)) : [...prev, normalized];
      });
      setEditorInitialTab(initTab);
      setActiveTabId(normalized.id);
      setSaveState("saved");
      setEditorZoom(normalized.module === "email" ? 1 : 0.56);
    },
    []
  );

  const finishOpeningFadeOut = useCallback(async () => {
    // Let the freshly mounted editor lay out fonts, canvas, and auto-zoom behind the opaque overlay
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 140)))
    );
    setOpeningTransition((prev) => (prev ? { ...prev, fading: true } : null));
    await new Promise<void>((resolve) => setTimeout(resolve, 420));
    setOpeningTransition(null);
  }, []);

  const createAndOpenProject = useCallback(
    async (
      moduleId: StudioModuleId = "graphic",
      name?: string,
      templateData?: any,
      initialTab: "properties" | "adjust" | "effects" | "retouch" | "layers" = "properties"
    ) => {
      const isPhotoFlow = moduleId === "photo";
      const isEmailFlow = moduleId === "email";
      const displayName =
        name || (isPhotoFlow ? "Retouch Foto Baru" : isEmailFlow ? "Email Campaign Baru" : "Desain Layout Baru");
      setOpeningTransition({
        title: displayName,
        subtitle: isPhotoFlow
          ? "Menyiapkan ruang retouch foto..."
          : isEmailFlow
            ? "Menyiapkan Email Builder..."
            : "Menyiapkan kanvas kerja aslistudio...",
        fading: false,
      });
      try {
        const effectiveModule: StudioModuleId = isPhotoFlow ? "graphic" : moduleId;
        let preparedData: any;
        if (templateData) {
          const cloned = JSON.parse(JSON.stringify(templateData));
          preparedData = isPhotoFlow && !cloned.artboards ? photoProjectToGraphicProject(cloned, name || "Retouch Foto") : cloned;
        } else {
          preparedData = isPhotoFlow
            ? createPhotoGraphicData()
            : effectiveModule === "graphic"
              ? createBlankGraphicData(1080, 1350, "Slide 1")
              : createDefaultDataForModule(effectiveModule);
        }

        const firstAb = Array.isArray(preparedData?.artboards) ? preparedData.artboards[0] : null;
        const previewUrl =
          effectiveModule === "graphic" && firstAb ? await generateStudioThumbnailUrl(preparedData) : null;
        const payload = {
          module: effectiveModule,
          name: displayName,
          folder_id: activeFolderId !== "all" && activeFolderId !== "starred" ? activeFolderId : null,
          data: preparedData,
          ...(firstAb
            ? {
                thumbnail_meta: {
                  dims: `${firstAb.width}×${firstAb.height}`,
                  ...(previewUrl ? { preview_url: previewUrl } : {}),
                },
              }
            : {}),
        };
        const [{ data }] = await Promise.all([
          api.post("/asli-studio/projects", payload),
          new Promise<void>((resolve) => setTimeout(resolve, 1450)),
        ]);
        const withMini = {
          ...data,
          mini_preview: effectiveModule === "graphic" ? buildClientMiniPreview(data.data) : null,
        };
        setProjects((prev) => [withMini, ...prev]);
        openProjectInTab(data, isPhotoFlow ? "adjust" : initialTab);
        await finishOpeningFadeOut();
      } catch (err: any) {
        toast.error(err?.response?.data?.detail || "Gagal membuat desain baru.");
        setOpeningTransition(null);
      }
    },
    [activeFolderId, openProjectInTab, buildClientMiniPreview, generateStudioThumbnailUrl, finishOpeningFadeOut]
  );

  const openExistingProject = useCallback(
    async (id: string) => {
      const already = openTabs.find((t) => t.id === id);
      const summary = projects.find((p) => p.id === id);
      if (already) {
        setOpeningTransition({
          title: already.name,
          subtitle: "Membuka ruang kerja desain...",
          fading: false,
        });
        await new Promise<void>((resolve) => setTimeout(resolve, 260));
        setActiveTabId(already.id);
        await finishOpeningFadeOut();
        return;
      }
      setOpeningTransition({
        title: summary?.name || "Membuka Desain",
        subtitle: "Memuat layer dan kanvas aslistudio...",
        fading: false,
      });
      try {
        const [{ data }, localDrafts] = await Promise.all([
          api.get(`/asli-studio/projects/${id}`),
          loadAllStudioDraftsLocal(me?.user_id),
          new Promise<void>((resolve) => setTimeout(resolve, 1300)),
        ]);
        let normalized = normalizeProjectForEditor(data);
        const localDraft = localDrafts.find((d) => d.id === id);
        if (localDraft) {
          const srvTs = normalized.updated_at ? new Date(normalized.updated_at).getTime() : 0;
          if (localDraft.savedAt > srvTs + 1500) {
            normalized = normalizeProjectForEditor(localDraft.project);
            persistProjectNow(normalized);
          }
        }
        const onlyImg =
          data.module === "photo" ||
          (normalized.data?.nodes?.length > 0 && normalized.data.nodes.every((n: any) => n.type === "image"));
        openProjectInTab(normalized, onlyImg ? "adjust" : "properties");
        await finishOpeningFadeOut();
      } catch {
        toast.error("Gagal membuka project.");
        setOpeningTransition(null);
      }
    },
    [openTabs, projects, openProjectInTab, persistProjectNow, finishOpeningFadeOut, me?.user_id]
  );

  const closeTab = (tabId: string) => {
    const dirty = dirtyProjectsRef.current.get(tabId);
    if (dirty) persistProjectNow(dirty);
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next.length > 0 ? next[next.length - 1].id : null);
      }
      return next;
    });
  };

  // Asset Upload (uses official ASLISPACE uploadFile — preserves multipart boundary!)
  const handleUploadAsset = useCallback(async (file: File): Promise<StudioAsset | null> => {
    const type: StudioAsset["type"] = file.type.startsWith("video/")
      ? "video"
      : file.type.startsWith("audio/")
        ? "audio"
        : file.type.includes("svg")
          ? "vector"
          : "image";
    try {
      const up = await uploadFile(file, { skipCompress: type !== "image" });
      const rawUrl = up?.url || (up?.id ? `/api/files/${up.id}` : "");
      if (!rawUrl || rawUrl.includes("undefined")) {
        throw new Error("Respon unggah tidak memiliki URL file.");
      }
      const { data: saved } = await api.post("/asli-studio/assets", {
        name: file.name,
        type,
        category: "Unggahan",
        url: rawUrl,
        mime_type: file.type || up?.content_type || "image/png",
        size: file.size,
      });
      setAssets((prev) => [saved, ...prev]);
      return saved;
    } catch (err: any) {
      // Resilient local fallback for images so importing a photo into the canvas NEVER stalls
      if (type === "image") {
        try {
          const dataUrl = await readFileAsDataUrl(file);
          toast.warning("Disisipkan langsung dari perangkat (mode lokal)");
          return {
            id: `local_${Date.now()}`,
            name: file.name,
            type: "image",
            category: "Lokal",
            url: dataUrl,
            mime_type: file.type || "image/png",
            size: file.size,
            starred: false,
            created_at: new Date().toISOString(),
          };
        } catch {
          // fall through
        }
      }
      toast.error(err?.response?.data?.detail || "Gagal mengunggah aset.");
      return null;
    }
  }, []);

  const handleDeleteAsset = useCallback(async (assetId: string) => {
    setAssets((prev) => prev.filter((a) => a.id !== assetId));
    if (!assetId.startsWith("local_")) {
      try {
        await api.delete(`/asli-studio/assets/${assetId}`);
        toast.success("Aset dihapus dari pustaka");
      } catch {
        toast.error("Gagal menghapus aset di server.");
      }
    }
  }, []);

  const handleImportImageToEditor = async (file: File) => {
    const saved = await handleUploadAsset(file);
    let imgSrc = saved?.url || "";
    if (!imgSrc) {
      try {
        imgSrc = await readFileAsDataUrl(file);
      } catch {
        toast.error("Gagal membaca file foto.");
        return;
      }
    }
    const resolved = fileUrl(imgSrc);
    const dims = await getImageDimensionsFromUrl(resolved);
    const cleanName = file.name.replace(/\.[^/.]+$/, "") || "Foto Studio";
    const data = createPhotoGraphicData(
      resolved,
      Math.min(2400, Math.max(600, dims.width)),
      Math.min(2400, Math.max(450, dims.height))
    );
    await createAndOpenProject("graphic", cleanName, data, "adjust");
    toast.success(`Foto "${cleanName}" berhasil diimpor ke kanvas`);
  };

  // Remove Metadata Handler (Single or Batch)
  const handleCleanMetadataFiles = async (files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) {
      toast.error("Pilih file gambar (JPG, PNG, atau WebP).");
      return;
    }
    setStrippingMeta(true);
    try {
      const batch: MetadataStripResult[] = [];
      for (const file of imgs) {
        const res = await stripImageMetadataAndBuildBlob(file);
        triggerDownload(res.cleanBlob, res.cleanFilename);
        batch.push(res);
      }
      setMetaHistory((prev) => [...batch, ...prev].slice(0, 20));
      toast.success(`${batch.length} gambar bersih tanpa EXIF/GPS & otomatis diunduh`);
    } catch (err: any) {
      toast.error(err?.message || "Gagal membersihkan metadata gambar.");
    } finally {
      setStrippingMeta(false);
    }
  };

  // Project Actions (Star, Duplicate, Trash, Restore, Delete Permanently)
  const toggleStarProject = async (proj: StudioProjectSummary) => {
    try {
      await api.patch(`/asli-studio/projects/${proj.id}`, { starred: !proj.starred });
      setProjects((prev) => prev.map((p) => (p.id === proj.id ? { ...p, starred: !proj.starred } : p)));
    } catch {}
  };

  const duplicateProject = async (proj: StudioProjectSummary) => {
    try {
      const { data: full } = await api.get(`/asli-studio/projects/${proj.id}`);
      const { data: copy } = await api.post("/asli-studio/projects", {
        module: full.module,
        name: `${full.name} (Salinan)`,
        folder_id: full.folder_id || null,
        data: full.data,
      });
      setProjects((prev) => [copy, ...prev]);
      toast.success("Project diduplikasi");
    } catch {
      toast.error("Gagal menduplikasi project");
    }
  };

  const trashProject = async (id: string) => {
    try {
      await api.patch(`/asli-studio/projects/${id}`, { trashed: true });
      setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, trashed: true } : p)));
      closeTab(id);
      toast.success("Project dipindahkan ke Sampah");
    } catch {}
  };

  const restoreProject = async (id: string) => {
    try {
      await api.patch(`/asli-studio/projects/${id}`, { trashed: false });
      setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, trashed: false } : p)));
      toast.success("Project dipulihkan");
    } catch {}
  };

  const deleteProjectPermanently = async (id: string) => {
    try {
      await api.delete(`/asli-studio/projects/${id}`);
      deleteStudioDraftLocal(id, me?.user_id).catch(() => {});
      setProjects((prev) => prev.filter((p) => p.id !== id));
      toast.success("Project dihapus permanen");
    } catch {}
  };

  // Folder Create
  const handleCreateFolder = async () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    try {
      const { data } = await api.post("/asli-studio/folders", { name: clean, scope: "projects" });
      setFolders((prev) => [...prev, data]);
      setNewFolderName("");
      setCreatingFolder(false);
      toast.success(`Folder "${clean}" dibuat`);
    } catch {
      toast.error("Gagal membuat folder");
    }
  };

  // Studio Banner & Logo Customizer Save
  const handleUploadConfigImage = async (file: File, field: "hero_banner_url" | "studio_logo_url") => {
    const saved = await handleUploadAsset(file);
    if (saved?.url) {
      setConfigDraft((prev) => ({ ...prev, [field]: saved.url }));
      toast.success("Gambar berhasil diunggah");
    }
  };

  const handleSaveStudioConfig = async () => {
    setSavingConfig(true);
    try {
      const { data } = await api.patch("/asli-studio/config", {
        studio_logo_url: configDraft.studio_logo_url || "",
      });
      setStudioConfig(data);
      setConfigDraft(data);
      setCustomizeModalOpen(false);
      toast.success("Logo aslistudio diperbarui");
    } catch {
      toast.error("Gagal menyimpan kustomisasi");
    } finally {
      setSavingConfig(false);
    }
  };

  // Brand Kit Updates
  const handleAddBrandColor = async () => {
    const nextColors = [
      ...brandKit.colors,
      { id: `c_${Date.now()}`, name: newColorName.trim() || newColorHex.toUpperCase(), hex: newColorHex },
    ];
    const nextKit = { ...brandKit, colors: nextColors };
    setBrandKit(nextKit);
    setNewColorName("");
    try {
      await api.patch("/asli-studio/brand-kit", nextKit);
      toast.success("Warna ditambahkan ke Brand Kit");
    } catch {}
  };

  const handleRemoveBrandColor = async (id: string) => {
    const nextKit = { ...brandKit, colors: brandKit.colors.filter((c) => c.id !== id) };
    setBrandKit(nextKit);
    try {
      await api.patch("/asli-studio/brand-kit", nextKit);
    } catch {}
  };

  const handleUploadBrandLogo = async (file: File) => {
    const saved = await handleUploadAsset(file);
    if (!saved) return;
    const nextKit = {
      ...brandKit,
      logos: [...brandKit.logos, { id: `lg_${Date.now()}`, name: file.name.replace(/\.[^/.]+$/, ""), url: saved.url, variant: "custom" }],
    };
    setBrandKit(nextKit);
    try {
      await api.patch("/asli-studio/brand-kit", nextKit);
      toast.success("Logo ditambahkan ke Brand Kit");
    } catch {}
  };

  const handleApplyBrandFont = async (family: string, targetFontId?: string | null) => {
    ensureStudioFontLoaded(family);
    const existing = Array.isArray(brandKit.fonts) ? brandKit.fonts : [];
    const nextFonts = targetFontId
      ? existing.map((f) => (f.id === targetFontId ? { ...f, family } : f))
      : existing.some((f) => f.family.toLowerCase() === family.toLowerCase())
        ? existing
        : [
            ...existing,
            {
              id: `f_${Date.now()}`,
              role: existing.length === 0 ? "Heading" : existing.length === 1 ? "Body" : "Accent",
              family,
              weight: existing.length === 0 ? 700 : 500,
            },
          ];
    const nextKit = { ...brandKit, fonts: nextFonts };
    setBrandKit(nextKit);
    try {
      await api.patch("/asli-studio/brand-kit", nextKit);
      toast.success(`Font "${family}" disimpan ke Brand Kit`);
    } catch {}
  };

  const handleRemoveBrandFont = async (id: string) => {
    const nextKit = {
      ...brandKit,
      fonts: (brandKit.fonts || []).filter((f) => f.id !== id),
    };
    setBrandKit(nextKit);
    try {
      await api.patch("/asli-studio/brand-kit", nextKit);
      toast.success("Font brand dihapus");
    } catch {}
  };

  const handleInstallBrandFontFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setInstallingBrandFont(true);
    try {
      let lastFamily = "";
      for (const file of Array.from(files)) {
        const installed = await installCustomFontFile(file);
        lastFamily = installed.family;
      }
      const list = await loadInstalledCustomFonts();
      setInstalledCustomFonts(list);
      if (lastFamily) {
        toast.success(`Font "${lastFamily}" berhasil diinstal ke ASLI Studio`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Gagal menginstal font.");
    } finally {
      setInstallingBrandFont(false);
    }
  };

  const handleDeleteCustomFontItem = async (font: InstalledCustomFont) => {
    await removeCustomFont(font.id);
    setInstalledCustomFonts((prev) => prev.filter((f) => f.id !== font.id));
    toast.success(`Font "${font.family}" dihapus`);
  };

  // Log Export & Save Snapshot / Template
  const handleExportLogged = useCallback(
    async (format: string, detail: string) => {
      if (!activeProject) return;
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

  const handleSaveSnapshot = async () => {
    if (!activeProject) return;
    try {
      await api.post(`/asli-studio/projects/${activeProject.id}/versions`, {
        label: `Snapshot ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`,
        data: activeProject.data,
      });
      toast.success("Versi snapshot disimpan");
    } catch {
      toast.error("Gagal menyimpan snapshot");
    }
  };

  const handleSaveAsTemplate = async () => {
    if (!activeProject || !tplNameDraft.trim()) return;
    const isEmail = activeProject.module === "email";
    try {
      const { data } = await api.post("/asli-studio/templates", {
        name: tplNameDraft.trim(),
        module: activeProject.module,
        category: isEmail ? "Email Kustom" : "Kustom Tim",
        description: `Template dari ${activeProject.name}`,
        accent: isEmail
          ? activeProject.data?.theme?.accentColor || "#FF5364"
          : "#FF5722",
        data: activeProject.data,
      });
      setCustomTemplates((prev) => [data, ...prev]);
      setSaveTplOpen(false);
      setTplNameDraft("");
      toast.success(isEmail ? "Disimpan ke Template Email" : "Disimpan ke Template Layout");
    } catch {
      toast.error("Gagal menyimpan template");
    }
  };

  const handleDeleteTemplate = async (templateId: string) => {
    try {
      await api.delete(`/asli-studio/templates/${templateId}`);
      setCustomTemplates((prev) => prev.filter((t) => t.id !== templateId));
      toast.success("Template dihapus");
    } catch {
      toast.error("Gagal menghapus template");
    }
  };

  // Filtered Lists for Hub
  const isOwnedProject = useCallback(
    (p: StudioProjectSummary) => {
      if (typeof p.is_owner === "boolean") return p.is_owner;
      return Boolean(me?.user_id && p.created_by === me.user_id);
    },
    [me?.user_id]
  );

  const ownershipCounts = useMemo(() => {
    const alive = projects.filter((p) => !p.trashed);
    let mine = 0;
    let shared = 0;
    for (const p of alive) {
      if (isOwnedProject(p)) mine += 1;
      else shared += 1;
    }
    return { all: alive.length, mine, shared };
  }, [projects, isOwnedProject]);

  const activeProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects
      .filter((p) => !p.trashed)
      .filter((p) => {
        if (ownershipFilter === "mine") return isOwnedProject(p);
        if (ownershipFilter === "shared") return !isOwnedProject(p);
        return true;
      })
      .filter((p) => {
        if (activeFolderId === "starred") return Boolean(p.starred);
        if (activeFolderId !== "all") return p.folder_id === activeFolderId;
        return true;
      })
      .filter((p) => (!q ? true : p.name.toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime());
  }, [projects, searchQuery, activeFolderId, ownershipFilter, isOwnedProject]);

  const trashedProjects = useMemo(() => projects.filter((p) => p.trashed && isOwnedProject(p)), [projects, isOwnedProject]);

  const allTemplates = useMemo(() => {
    const merged = [
      ...customTemplates.filter((t) => t.module === "graphic" || t.module === "photo"),
      ...BUILTIN_STUDIO_TEMPLATES.filter((t) => t.module === "graphic" || t.module === "photo"),
    ];
    const q = searchQuery.trim().toLowerCase();
    return merged.filter((t) => {
      if (templateCategory !== "Semua" && t.category !== templateCategory) return false;
      if (q && !`${t.name} ${t.category} ${t.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [customTemplates, templateCategory, searchQuery]);

  const hubUiUxTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return UI_UX_TEMPLATES.filter((tpl) => {
      if (hubUiUxCat !== "Semua" && tpl.category !== hubUiUxCat) return false;
      if (hubUiUxLvl !== "Semua" && tpl.level !== hubUiUxLvl) return false;
      if (!q) return true;
      const hay = `${tpl.name} ${tpl.category} ${tpl.level} ${tpl.description} ${tpl.tags.join(" ")}`.toLowerCase();
      return q.split(/\s+/).every((part) => hay.includes(part));
    });
  }, [searchQuery, hubUiUxCat, hubUiUxLvl]);

  const openUiUxTemplateOnCanvas = (tpl: UiUxTemplate) => {
    const padX = Math.max(240, Math.round(tpl.boxWidth * 0.45));
    const padY = Math.max(240, Math.round(tpl.boxHeight * 0.45));
    const w = Math.max(1080, Math.round(tpl.boxWidth + padX));
    const h = Math.max(1080, Math.round(tpl.boxHeight + padY));
    const blank = createBlankGraphicData(w, h, tpl.name);
    blank.artboards[0].background = { type: "solid", color: tpl.previewBg || "#F8FAFC" };
    blank.nodes = buildUiUxNodes(tpl, blank.artboards[0]);
    void createAndOpenProject("graphic", tpl.name, blank);
  };

  // Access Gate
  if (!loading && !canAccessStudio) {
    return (
      <div
        className={`flex ${embedded ? "h-full" : "h-screen"} w-full flex-col items-center justify-center bg-background p-6 text-center text-ink`}
      >
        <div className="max-w-sm space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <PenTool size={22} />
          </div>
          <h2 className="text-base font-semibold text-ink">Akses aslistudio Dibatasi</h2>
          <p className="text-xs leading-relaxed text-sub">
            Akun Anda belum diaktifkan untuk mengakses aslistudio. Hubungi Super Admin workspace Anda.
          </p>
          {embedded && onSwitchToMiniStudio ? (
            <button
              type="button"
              onClick={(e) => onSwitchToMiniStudio(e)}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand px-5 text-xs font-semibold text-white hover:bg-brand/90 cursor-pointer"
            >
              <ArrowLeft size={14} /> Kembali ke Mini Studio
            </button>
          ) : (
            <a
              href="/"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand px-5 text-xs font-semibold text-white hover:bg-brand/90"
            >
              <ArrowLeft size={14} /> Kembali ke ASLISPACE
            </a>
          )}
        </div>
      </div>
    );
  }

  const folderOptions = [
    { value: "all", label: "Semua Folder" },
    { value: "starred", label: "Berbintang" },
    ...folders
      .filter((f) => f.scope === "projects")
      .map((f) => ({ value: f.id, label: f.name })),
  ];

  return (
    <div
      className={`animate-studio-fade-in relative flex ${embedded ? "h-full" : "h-screen"} w-full flex-col overflow-hidden bg-background text-ink`}
    >
      {/* Smooth Crossfade Studio Opening Transition Overlay */}
      <AnimatePresence>
        {openingTransition && !openingTransition.fading && (
          <motion.div
            key="studio-opening-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
            exit={{
              opacity: 0,
              pointerEvents: "none",
              transition: { duration: 0.26, ease: [0.32, 0.72, 0, 1] },
            }}
            className="absolute inset-0 z-[120] flex flex-col items-center justify-center bg-background px-6 text-center will-change-[opacity]"
          >
            <div className="flex w-full max-w-xs flex-col items-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-white shadow-lg">
                <PenTool size={24} />
              </div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand">aslistudio</p>
              <h3 className="mt-1.5 max-w-full truncate text-base font-bold text-ink">{openingTransition.title}</h3>
              <p className="mt-1 text-xs text-sub">{openingTransition.subtitle}</p>
              <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
                <div className="animate-studio-loader-progress h-full w-full rounded-full bg-brand" />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Hidden File Inputs */}
      <input
        ref={deviceImportRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportImageToEditor(f);
          e.target.value = "";
        }}
      />
      <input
        ref={metaDropInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleCleanMetadataFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={assetUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadAsset(f);
          e.target.value = "";
        }}
      />
      <input
        ref={brandLogoUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadBrandLogo(f);
          e.target.value = "";
        }}
      />
      <input
        ref={heroBannerUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadConfigImage(f, "hero_banner_url");
          e.target.value = "";
        }}
      />
      <input
        ref={studioLogoUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadConfigImage(f, "studio_logo_url");
          e.target.value = "";
        }}
      />

      {/* =================================================================== */}
      {/* SINGLE UNIFIED HEADER BAR (Hidden when GraphicDesignEditor merges it) */}
      {/* =================================================================== */}
      {!(activeProject && activeProject.module !== "video" && activeProject.module !== "presentation" && activeProject.module !== "document") && (
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            {!embedded && (
              <>
                <a
                  href="/"
                  className="mr-1 inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-sub transition-colors hover:bg-surface2 hover:text-ink whitespace-nowrap shrink-0"
                  title="Kembali ke ASLISPACE"
                >
                  <ArrowLeft size={14} />
                  <span className="hidden sm:inline">ASLISPACE</span>
                </a>
                <div className="mr-1 h-4 w-px bg-border shrink-0" />
              </>
            )}

            {/* Home Tab */}
            <button
              type="button"
              onClick={() => setActiveTabId(null)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTabId === null
                  ? "bg-surface2 text-ink shadow-xs"
                  : "text-sub hover:bg-surface2/70 hover:text-ink"
              }`}
              title="Beranda aslistudio"
            >
              <Home size={14} className={activeTabId === null ? "text-brand" : ""} />
              <span>Beranda</span>
            </button>

            {/* Open Document Tabs */}
            {openTabs.map((tab) => {
              const isAct = activeTabId === tab.id;
              return (
                <div
                  key={tab.id}
                  onClick={() => setActiveTabId(tab.id)}
                  className={`group flex h-9 max-w-[190px] shrink-0 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    isAct
                      ? "border-brand/30 bg-brand/10 text-brand"
                      : "border-transparent bg-surface2/55 text-sub hover:bg-surface2 hover:text-ink"
                  }`}
                >
                  <span className="truncate">{tab.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full opacity-60 hover:bg-surface hover:opacity-100 cursor-pointer"
                    title="Tutup Tab"
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}

            {/* + Quick New Layout Tab (1080×1350) */}
            <button
              type="button"
              onClick={() => createAndOpenProject("graphic", `Desain ${projects.length + 1}`)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface2/60 text-sub transition-colors hover:border-brand/40 hover:bg-brand/10 hover:text-brand cursor-pointer"
              title="Buat Desain Baru (1080×1350)"
            >
              <Plus size={15} />
            </button>
          </div>

          {/* Right Controls: Share/Comments (when active non-graphic tab) + Customize + Mode Switcher */}
          <div className="flex shrink-0 items-center gap-2.5 pl-2">
            {activeProject && (
              <>
                {effectivePresence.length > 0 && (
                  <div className="hidden items-center -space-x-1.5 sm:flex">
                    {effectivePresence.slice(0, 4).map((u) => {
                      const isSelf = collab.myClientId && u.client_id === collab.myClientId;
                      const roleTxt =
                        u.role === "owner"
                          ? "Pemilik"
                          : u.role === "editor"
                            ? "Editor"
                            : u.role === "commenter"
                              ? "Komentator"
                              : "Hanya Lihat";
                      return (
                        <StudioPresenceAvatar
                          key={u.client_id}
                          name={u.name}
                          avatarUrl={u.avatar_url}
                          color={u.color}
                          title={`${u.name}${isSelf ? " (Anda)" : ""} · ${roleTxt}`}
                        />
                      );
                    })}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setCommentsOpen((v) => !v)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                  title="Komentar"
                >
                  <MessageSquare size={14} />
                  {(activeProject.comments_count || 0) > 0 && (
                    <span className="font-mono text-[11px] tabular-nums">{activeProject.comments_count}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setShareModalTarget({ id: activeProject.id, name: activeProject.name })
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                >
                  <Share2 size={13} />
                  <span>Bagikan</span>
                </button>
              </>
            )}
            {activeTabId === null && (
              <button
                type="button"
                onClick={() => {
                  setConfigDraft(studioConfig);
                  setCustomizeModalOpen(true);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-sub transition-colors hover:bg-surface2 hover:text-ink cursor-pointer whitespace-nowrap shrink-0"
                title="Kustomisasi Banner & Logo aslistudio"
              >
                <Settings2 size={14} />
                <span className="hidden lg:inline">Kustomisasi</span>
              </button>
            )}
            {modeSwitcher}
          </div>
        </header>
      )}

      {/* =================================================================== */}
      {/* ACTIVE EDITOR TAB VIEW                                              */}
      {/* =================================================================== */}
      {activeProject ? (
        <div
          key={activeProject.id}
          className="animate-studio-fade-in min-h-0 flex-1 overflow-hidden"
        >
          {activeProject.module === "video" ? (
            <VideoEditor
              data={activeProject.data}
              onChange={handleProjectDataChange}
              assets={assets}
              onUploadAsset={handleUploadAsset}
              projectName={activeProject.name}
              onExportLogged={handleExportLogged}
              exportModalOpen={exportModalOpen}
              onCloseExportModal={() => setExportModalOpen(false)}
            />
          ) : activeProject.module === "presentation" ? (
            <PresentationBuilder
              data={activeProject.data}
              onChange={handleProjectDataChange}
              assets={assets}
              onUploadAsset={handleUploadAsset}
              projectName={activeProject.name}
              onExportLogged={handleExportLogged}
              exportModalOpen={exportModalOpen}
              onCloseExportModal={() => setExportModalOpen(false)}
              presenterMode={presenterMode}
              onPresenterModeChange={setPresenterMode}
            />
          ) : activeProject.module === "document" ? (
            <DocumentEditor
              data={activeProject.data}
              onChange={handleProjectDataChange}
              onUploadAsset={handleUploadAsset}
              projectName={activeProject.name}
              onExportLogged={handleExportLogged}
              exportModalOpen={exportModalOpen}
              onCloseExportModal={() => setExportModalOpen(false)}
            />
          ) : activeProject.module === "email" ? (
            <EmailBuilderEditor
              data={activeProject.data}
              onChange={handleProjectDataChange}
              brandKit={brandKit}
              assets={assets}
              onUploadAsset={handleUploadAsset}
              projectName={activeProject.name}
              onRenameProject={handleRenameActiveProject}
              savingState={saveState}
              onExportLogged={handleExportLogged}
              exportModalOpen={exportModalOpen}
              onOpenExportModal={() => setExportModalOpen(true)}
              onCloseExportModal={() => setExportModalOpen(false)}
              zoom={editorZoom}
              onZoomChange={setEditorZoom}
              onUndo={handleUndo}
              onRedo={handleRedo}
              canUndo={(undoMap[activeProject.id] || []).length > 0}
              canRedo={(redoMap[activeProject.id] || []).length > 0}
              onSaveNow={() => {
                persistProjectNow(activeProject);
                toast.success("Email tersimpan");
              }}
              onSaveSnapshot={handleSaveSnapshot}
              onSaveAsTemplate={() => {
                setTplNameDraft(activeProject.name);
                setSaveTplOpen(true);
              }}
              customTemplates={customTemplates.filter((t) => t.module === "email")}
              onDeleteTemplate={handleDeleteTemplate}
              onBackToConsole={() => setActiveTabId(null)}
              headerRightSlot={modeSwitcher}
            />
          ) : (
            <GraphicDesignEditor
              data={activeProject.data}
              onChange={handleProjectDataChange}
              brandKit={brandKit}
              assets={assets}
              onUploadAsset={handleUploadAsset}
              projectName={activeProject.name}
              onRenameProject={handleRenameActiveProject}
              savingState={saveState}
              onExportLogged={handleExportLogged}
              exportModalOpen={exportModalOpen}
              onOpenExportModal={() => setExportModalOpen(true)}
              onCloseExportModal={() => setExportModalOpen(false)}
              zoom={editorZoom}
              onZoomChange={setEditorZoom}
              aiStatus={aiStatus}
              initialRightTab={editorInitialTab}
              onUndo={handleUndo}
              onRedo={handleRedo}
              canUndo={(undoMap[activeProject.id] || []).length > 0}
              canRedo={(redoMap[activeProject.id] || []).length > 0}
              onSaveNow={() => {
                persistProjectNow(activeProject);
                toast.success("Project tersimpan");
              }}
              onSaveSnapshot={handleSaveSnapshot}
              onSaveAsTemplate={() => {
                setTplNameDraft(activeProject.name);
                setSaveTplOpen(true);
              }}
              onBackToConsole={() => setActiveTabId(null)}
              headerRightSlot={modeSwitcher}
              openProjectTabs={openTabs.map((t) => ({ id: t.id, name: t.name }))}
              activeProjectId={activeProject.id}
              onSwitchProjectTab={(id) => setActiveTabId(id)}
              onCloseProjectTab={(id) => closeTab(id)}
              onNewProjectTab={() => createAndOpenProject("graphic", `Desain ${projects.length + 1}`)}
              myRole={activeProjectRole}
              collabStatus={collab.status}
              presence={effectivePresence}
              remoteCursors={collab.remoteCursors}
              myClientId={collab.myClientId}
              onCursorMove={collab.sendCursor}
              onOpenShareModal={() =>
                setShareModalTarget({ id: activeProject.id, name: activeProject.name })
              }
              onOpenComments={() => setCommentsOpen((v) => !v)}
              commentsCount={
                Array.isArray(activeProject.comments)
                  ? activeProject.comments.filter((c) => !c.resolved).length
                  : activeProject.comments_count || 0
              }
              onSelectionChange={handleSelectionChange}
            />
          )}
        </div>
      ) : (
        /* =================================================================== */
        /* SIDEBAR-FREE ASLISPACE STUDIO HUB (LIGHT & DARK MODE NATIVE)        */
        /* =================================================================== */
        <div className="animate-studio-fade-in flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
          {/* Scrollable Hub Content */}
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-10">
            {loading ? (
              <div className="animate-studio-fade-in flex h-64 items-center justify-center">
                <Loader2 size={24} className="animate-spin text-brand" />
              </div>
            ) : (
              <div className="animate-studio-fade-in mx-auto max-w-6xl space-y-6">
                {/* Inline Section Tabs + Search + Folder Dropdown + CTA (NO extra sidebar or stacked header!) */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-border bg-surface2/60 p-1">
                    {(
                      [
                        { id: "projects" as const, label: "Project", icon: LayoutGrid, count: projects.filter((p) => !p.trashed).length },
                        { id: "templates" as const, label: "Template", icon: LayoutTemplate, count: allTemplates.length },
                        { id: "metadata" as const, label: "Hapus Metadata", icon: ShieldCheck, count: metaHistory.length || undefined },
                        { id: "brand_assets" as const, label: "Aset & Brand", icon: Palette, count: assets.length || undefined },
                        { id: "exports" as const, label: "Ekspor", icon: Clock, count: exportsLog.length || undefined },
                        { id: "trash" as const, label: "Sampah", icon: Trash2, count: trashedProjects.length || undefined },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      const act = hubSection === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setHubSection(item.id);
                            if (item.id === "projects") setActiveFolderId("all");
                          }}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            act
                              ? "bg-surface text-ink shadow-xs"
                              : "text-sub hover:text-ink"
                          }`}
                        >
                          <Icon size={14} className={act ? "text-brand shrink-0" : "shrink-0"} />
                          <span>{item.label}</span>
                          {item.count !== undefined && item.count > 0 && (
                            <span className="font-mono text-[11px] text-sub tabular-nums">· {item.count}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-56 sm:w-64">
                      <Search size={14} className="pointer-events-none absolute left-3.5 top-3 text-sub" />
                      <input
                        ref={searchInputRef}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari project atau template..."
                        className="h-10 w-full rounded-full border border-border bg-surface pl-9 pr-14 text-xs font-medium text-ink placeholder:text-sub outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                      />
                      <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md border border-border bg-surface2 px-1.5 py-0.5 font-mono text-[10px] text-sub">
                        Ctrl K
                      </span>
                    </div>

                    {hubSection === "projects" && (
                      <div className="flex items-center gap-1.5">
                        <AppSelect
                          value={activeFolderId}
                          onValueChange={(v: string) => setActiveFolderId(v || "all")}
                          options={folderOptions}
                          className="w-40"
                          aria-label="Filter folder project"
                        />
                        <button
                          type="button"
                          onClick={() => setCreatingFolder((v) => !v)}
                          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-sub transition-colors hover:bg-surface2 hover:text-ink cursor-pointer"
                          title="Buat Folder Project"
                        >
                          <FolderPlus size={15} />
                        </button>
                      </div>
                    )}

                    <div className="inline-flex h-10 items-center rounded-full border border-border bg-surface p-1">
                      <button
                        type="button"
                        onClick={() => setViewMode("grid")}
                        className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer transition-colors ${
                          viewMode === "grid" ? "bg-surface2 text-ink shadow-xs" : "text-sub hover:text-ink"
                        }`}
                        title="Tampilan Grid"
                      >
                        <Grid size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("list")}
                        className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer transition-colors ${
                          viewMode === "list" ? "bg-surface2 text-ink shadow-xs" : "text-sub hover:text-ink"
                        }`}
                        title="Tampilan Daftar"
                      >
                        <List size={14} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => createAndOpenProject("graphic", `Desain Baru ${projects.length + 1}`)}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand/90 cursor-pointer whitespace-nowrap"
                    >
                      <Plus size={15} />
                      <span>Desain Baru</span>
                    </button>
                  </div>
                </div>

                {/* Active Hub Section Container with smooth fade-in transition */}
                <div key={hubSection} className="animate-tab-in space-y-6">
                {/* Inline New Folder Input when toggled */}
                {creatingFolder && hubSection === "projects" && (
                  <div className="flex max-w-sm items-center gap-2 rounded-2xl border border-border bg-surface p-2.5 shadow-xs">
                    <Folder size={15} className="ml-1 shrink-0 text-brand" />
                    <input
                      autoFocus
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleCreateFolder();
                        if (e.key === "Escape") setCreatingFolder(false);
                      }}
                      placeholder="Nama folder baru..."
                      className="h-8 flex-1 rounded-lg border border-border bg-surface2 px-2.5 text-xs text-ink outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={handleCreateFolder}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-brand px-3 text-xs font-semibold text-white hover:bg-brand/90 cursor-pointer"
                    >
                      <Check size={13} /> Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatingFolder(false)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                {/* ======================================================= */}
                {/* SECTION: PROJECT SAYA (HOME)                             */}
                {/* ======================================================= */}
                {hubSection === "projects" && (
                  <>
                    {/* Platform-Controlled ASLI Studio Banner (managed by Superpower Admin in Platform Console) */}
                    <section
                      className="relative overflow-hidden rounded-2xl border border-border bg-surface p-6 shadow-xs"
                      style={
                        effectiveHeroBanner.url
                          ? {
                              backgroundImage: `linear-gradient(95deg, rgba(16,21,34,0.88) 0%, rgba(16,21,34,0.68) 58%, rgba(16,21,34,0.3) 100%), url(${fileUrl(effectiveHeroBanner.url)})`,
                              backgroundSize: "cover",
                              backgroundPosition: "center",
                            }
                          : {
                              backgroundImage:
                                "radial-gradient(circle at 90% 20%, rgba(255,83,100,0.14), transparent 45%), radial-gradient(circle at 72% 92%, rgba(108,140,255,0.12), transparent 44%)",
                            }
                      }
                    >
                      <div className="relative z-10 max-w-2xl space-y-3">
                        <span
                          className={`text-xs font-bold tracking-wide ${
                            effectiveHeroBanner.url ? "text-[#FF8A96]" : "text-brand"
                          }`}
                        >
                          {effectiveHeroBanner.eyebrow}
                        </span>
                        <h1
                          className={`text-2xl font-bold tracking-tight text-balance ${
                            effectiveHeroBanner.url ? "text-white" : "text-ink"
                          }`}
                        >
                          {effectiveHeroBanner.title}
                        </h1>
                        <p
                          className={`text-[13px] leading-relaxed ${
                            effectiveHeroBanner.url ? "text-white/80" : "text-sub"
                          }`}
                        >
                          {effectiveHeroBanner.subtitle}
                        </p>
                        <div className="flex flex-wrap items-center gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => createAndOpenProject("graphic", `Instagram Post ${projects.length + 1}`)}
                            className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-semibold text-white shadow-xs hover:bg-brand/90 cursor-pointer"
                          >
                            <Plus size={15} /> Buat Desain (1080×1350)
                          </button>
                          <button
                            type="button"
                            onClick={() => createAndOpenProject("photo", `Retouch Foto ${projects.length + 1}`)}
                            className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                          >
                            <Sliders size={15} className="text-brand" /> Retouch Foto
                          </button>
                          <button
                            type="button"
                            onClick={() => deviceImportRef.current?.click()}
                            className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                          >
                            <Upload size={15} /> Impor Foto
                          </button>
                        </div>
                      </div>
                    </section>

                    {/* Quick Action Presets + Instant Drop Remove Metadata Card */}
                    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      {[
                        {
                          title: "Instagram Post",
                          sub: "1080 × 1350",
                          icon: Frame,
                          onClick: () =>
                            createAndOpenProject("graphic", "Instagram Post", createBlankGraphicData(1080, 1350, "Slide 1")),
                        },
                        {
                          title: "Instagram Story",
                          sub: "1080 × 1920",
                          icon: Layers,
                          onClick: () =>
                            createAndOpenProject("graphic", "Instagram Story", createBlankGraphicData(1080, 1920, "Story 1")),
                        },
                        {
                          title: "Presentasi 16:9",
                          sub: "1920 × 1080",
                          icon: LayoutTemplate,
                          onClick: () =>
                            createAndOpenProject("graphic", "Deck 16:9", createBlankGraphicData(1920, 1080, "Slide 1")),
                        },
                        {
                          title: "Email Builder",
                          sub: "HTML · 600px",
                          icon: Mail,
                          onClick: () =>
                            createAndOpenProject("email", "Email Campaign", createBlankEmailData()),
                        },
                      ].map((card) => {
                        const Icon = card.icon;
                        return (
                          <button
                            key={card.title}
                            type="button"
                            onClick={card.onClick}
                            className="group flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/50 cursor-pointer"
                          >
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface2 text-ink transition-colors group-hover:bg-brand group-hover:text-white">
                              <Icon size={17} />
                            </div>
                            <div className="mt-4">
                              <div className="text-[13px] font-semibold text-ink">{card.title}</div>
                              <div className="mt-0.5 font-mono text-[11px] text-sub tabular-nums">{card.sub}</div>
                            </div>
                          </button>
                        );
                      })}

                      {/* Quick Drop Card: Hapus Metadata Gambar (EXIF/GPS) */}
                      <div
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (e.dataTransfer.files) void handleCleanMetadataFiles(e.dataTransfer.files);
                        }}
                        onClick={() => metaDropInputRef.current?.click()}
                        className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-dashed border-emerald-500/50 bg-surface p-4 text-left shadow-xs transition-colors hover:border-emerald-500 hover:bg-emerald-500/5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                            {strippingMeta ? <Loader2 size={17} className="animate-spin" /> : <ShieldCheck size={17} />}
                          </div>
                          <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            EXIF / GPS
                          </span>
                        </div>
                        <div className="mt-4">
                          <div className="text-[13px] font-semibold text-ink">
                            {strippingMeta ? "Membersihkan..." : "Hapus Metadata"}
                          </div>
                          <div className="mt-0.5 text-[11px] text-sub">Drop foto → unduh bersih</div>
                        </div>
                      </div>
                    </section>

                    {/* Recent Projects */}
                    <section className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <h2 className="text-sm font-bold text-ink">
                            {activeFolderId === "starred"
                              ? "Project Berbintang"
                              : activeFolderId !== "all"
                                ? folders.find((f) => f.id === activeFolderId)?.name || "Folder"
                                : "Desain Saya & Bersama"}
                          </h2>
                          {/* Ownership Filter Tabs: Semua / Milik Saya / Dibagikan */}
                          <div className="inline-flex items-center rounded-full border border-border bg-surface p-0.5 text-[11px] font-semibold">
                            {(
                              [
                                { id: "all", label: "Semua", count: ownershipCounts.all },
                                { id: "mine", label: "Milik Saya", count: ownershipCounts.mine },
                                { id: "shared", label: "Dibagikan", count: ownershipCounts.shared },
                              ] as const
                            ).map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setOwnershipFilter(t.id)}
                                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors cursor-pointer ${
                                  ownershipFilter === t.id
                                    ? "bg-brand text-white shadow-xs"
                                    : "text-sub hover:text-ink"
                                }`}
                              >
                                <span>{t.label}</span>
                                <span
                                  className={`font-mono text-[10px] tabular-nums ${
                                    ownershipFilter === t.id ? "text-white/80" : "text-sub/80"
                                  }`}
                                >
                                  {t.count}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                        <span className="font-mono text-xs text-sub tabular-nums">
                          {activeProjects.length} project
                        </span>
                      </div>

                      {activeProjects.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface py-14 text-center">
                          {ownershipFilter === "shared" ? (
                            <>
                              <Users size={28} className="mb-3 text-sub" />
                              <p className="text-sm font-semibold text-ink">
                                Belum ada desain yang dibagikan kepada Anda
                              </p>
                              <p className="mt-1 max-w-sm text-xs text-sub">
                                Semua desain di ASLI Studio bersifat privat. Saat rekan kerja membagikan desain ke akun Anda, desain tersebut akan tampil di tab ini.
                              </p>
                            </>
                          ) : (
                            <>
                              <Frame size={28} className="mb-3 text-sub" />
                              <p className="text-sm font-semibold text-ink">Belum ada project desain</p>
                              <p className="mt-1 text-xs text-sub">
                                Buat desain layout baru (1080×1350) atau unggah foto untuk langsung diedit.
                              </p>
                              <button
                                type="button"
                                onClick={() => createAndOpenProject("graphic", "Desain Pertama")}
                                className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-semibold text-white hover:bg-brand/90 cursor-pointer"
                              >
                                <Plus size={14} /> Buat Desain Baru
                              </button>
                            </>
                          )}
                        </div>
                      ) : viewMode === "grid" ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                          {activeProjects.map((proj) => (
                            <div
                              key={proj.id}
                              onClick={() => openExistingProject(proj.id)}
                              className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xs transition-all hover:border-brand/50 cursor-pointer"
                            >
                              <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-border/60 bg-surface2">
                                {proj.thumbnail_meta?.preview_url ? (
                                  <img
                                    src={proj.thumbnail_meta.preview_url}
                                    alt={proj.name}
                                    className="h-full w-full object-cover object-center transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                                  />
                                ) : proj.mini_preview?.artboard ? (
                                  (() => {
                                    const ab = proj.mini_preview.artboard;
                                    const boxW = 400;
                                    const boxH = 300;
                                    const scale = Math.max(boxW / Math.max(ab.width, 1), boxH / Math.max(ab.height, 1));
                                    const rw = Math.max(1, Math.round(ab.width * scale));
                                    const rh = Math.max(1, Math.round(ab.height * scale));
                                    const bg = ab.background;
                                    const bgStyle =
                                      bg?.type === "linear"
                                        ? `linear-gradient(${bg.gradientAngle ?? 135}deg, ${bg.gradientFrom || "#FFFFFF"}, ${bg.gradientTo || "#F1F5F9"})`
                                        : bg?.type === "radial"
                                          ? `radial-gradient(circle, ${bg.gradientFrom || "#FFFFFF"}, ${bg.gradientTo || "#F1F5F9"})`
                                          : bg?.color || "#FFFFFF";
                                    return (
                                      <div
                                        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                                        style={{ width: rw, height: rh, background: bgStyle }}
                                      >
                                        {(proj.mini_preview.nodes || []).map((nd: any) => {
                                          if (nd.isMask) return null;
                                          const nBg =
                                            nd.fill?.type === "linear"
                                              ? `linear-gradient(${nd.fill.gradientAngle ?? 135}deg, ${nd.fill.gradientFrom || "#0F172A"}, ${nd.fill.gradientTo || "#FF5364"})`
                                              : nd.fill?.type === "radial"
                                                ? `radial-gradient(circle, ${nd.fill.gradientFrom || "#0F172A"}, ${nd.fill.gradientTo || "#FF5364"})`
                                                : nd.fill?.color || "transparent";
                                          const xform =
                                            nd.rotation || nd.flipX || nd.flipY
                                              ? `rotate(${nd.rotation || 0}deg) scaleX(${nd.flipX ? -1 : 1}) scaleY(${nd.flipY ? -1 : 1})`
                                              : undefined;
                                          const baseStyle: React.CSSProperties = {
                                            position: "absolute",
                                            left: (nd.x || 0) * scale,
                                            top: (nd.y || 0) * scale,
                                            width: Math.max(1, (nd.width || 0) * scale),
                                            height: Math.max(1, (nd.height || 0) * scale),
                                            opacity: nd.opacity ?? 1,
                                            transform: xform,
                                          };
                                          if (nd.type === "image" && nd.src) {
                                            return (
                                              <div
                                                key={nd.id}
                                                style={{
                                                  ...baseStyle,
                                                  overflow: "hidden",
                                                  borderRadius: (nd.cornerRadius || 0) * scale,
                                                }}
                                              >
                                                <StudioSafeImage
                                                  src={nd.src}
                                                  alt=""
                                                  className="h-full w-full object-cover"
                                                />
                                              </div>
                                            );
                                          }
                                          if (nd.type === "text") {
                                            return (
                                              <div
                                                key={nd.id}
                                                className="flex flex-col justify-center overflow-hidden whitespace-pre-wrap break-words"
                                                style={{
                                                  ...baseStyle,
                                                  fontFamily: `"${nd.fontFamily || "DM Sans"}", sans-serif`,
                                                  fontSize: Math.max(4, (nd.fontSize || 48) * scale),
                                                  fontWeight: nd.fontWeight || 700,
                                                  fontStyle: nd.fontStyle || "normal",
                                                  textAlign: nd.textAlign || "left",
                                                  lineHeight: nd.lineHeight || 1.08,
                                                  color: nd.fill?.color || "#0F172A",
                                                  backgroundColor: nd.textBgColor || undefined,
                                                  textTransform: nd.textTransform || "none",
                                                }}
                                              >
                                                {nd.text || "Teks"}
                                              </div>
                                            );
                                          }
                                          if (nd.type === "icon" && nd.svgBody) {
                                            const isPat = /<pattern\b/i.test(nd.svgBody);
                                            const safeSvg = DOMPurify.sanitize(
                                              `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${nd.svgViewBox || "0 0 24 24"}"${isPat ? ' preserveAspectRatio="xMidYMid slice"' : ""} width="100%" height="100%" fill="${nd.fill?.color || "#0F172A"}" color="${nd.fill?.color || "#0F172A"}">${nd.svgBody}</svg>`,
                                              { USE_PROFILES: { svg: true } }
                                            );
                                            return (
                                              <div
                                                key={nd.id}
                                                style={baseStyle}
                                                dangerouslySetInnerHTML={{ __html: safeSvg }}
                                              />
                                            );
                                          }
                                          return (
                                            <div
                                              key={nd.id}
                                              style={{
                                                ...baseStyle,
                                                background: nd.type === "line" || nd.type === "arrow" ? nd.strokeColor || "#FF5364" : nBg,
                                                borderRadius:
                                                  nd.type === "circle" ? "9999px" : (nd.cornerRadius || 0) * scale,
                                                border:
                                                  nd.strokeWidth && nd.strokeColor && nd.type !== "line" && nd.type !== "arrow"
                                                    ? `${Math.max(1, nd.strokeWidth * scale)}px solid ${nd.strokeColor}`
                                                    : undefined,
                                              }}
                                            />
                                          );
                                        })}
                                      </div>
                                    );
                                  })()
                                ) : (
                                  <div
                                    className="flex h-full w-full items-center justify-center transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                                    style={{
                                      background: `linear-gradient(135deg, ${proj.thumbnail_meta?.accent || "#FF5364"}, #1E293B)`,
                                    }}
                                  >
                                    {proj.module === "email" ? (
                                      <Mail size={28} className="text-white/90" />
                                    ) : (
                                      <PenTool size={28} className="text-white/90" />
                                    )}
                                  </div>
                                )}
                                <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShareModalTarget({ id: proj.id, name: proj.name });
                                    }}
                                    className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface/90 text-sub shadow-sm backdrop-blur-sm hover:text-brand cursor-pointer"
                                    title="Bagikan"
                                  >
                                    <Share2 size={13} />
                                  </button>
                                  {isOwnedProject(proj) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleStarProject(proj);
                                      }}
                                      className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface/90 text-sub shadow-sm backdrop-blur-sm hover:text-amber-500 cursor-pointer"
                                      title="Bintang"
                                    >
                                      <Star size={13} className={proj.starred ? "fill-amber-400 text-amber-400" : ""} />
                                    </button>
                                  )}
                                  {(isOwnedProject(proj) || proj.my_role === "editor" || proj.my_role === "commenter") && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        duplicateProject(proj);
                                      }}
                                      className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface/90 text-sub shadow-sm backdrop-blur-sm hover:text-ink cursor-pointer"
                                      title="Duplikasi"
                                    >
                                      <Copy size={13} />
                                    </button>
                                  )}
                                  {isOwnedProject(proj) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        trashProject(proj.id);
                                      }}
                                      className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface/90 text-sub shadow-sm backdrop-blur-sm hover:text-rose-500 cursor-pointer"
                                      title="Pindahkan ke Sampah"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                                {/* Privacy / Shared role badge */}
                                <div className="absolute left-2.5 top-2.5 z-10">
                                  {!isOwnedProject(proj) ? (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-slate-900/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                                      <Users size={10} />
                                      {proj.my_role === "editor"
                                        ? "Editor"
                                        : proj.my_role === "commenter"
                                          ? "Komentator"
                                          : "Hanya Lihat"}
                                    </span>
                                  ) : (proj.collaborators?.length || 0) > 0 || proj.share_settings?.link_enabled ? (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-brand/85 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                                      <Users size={10} />
                                      Dibagikan
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-surface/85 px-2 py-0.5 text-[10px] font-semibold text-sub backdrop-blur-sm">
                                      <Lock size={10} />
                                      Privat
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="p-3.5">
                                <div className="truncate text-[13px] font-semibold text-ink">{proj.name}</div>
                                <div className="mt-1.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0 truncate text-[11px] text-sub">
                                    {!isOwnedProject(proj)
                                      ? `Dari ${proj.owner_name || proj.created_by_name || "Rekan"}`
                                      : `${formatDateShort(proj.updated_at)}${proj.thumbnail_meta?.dims ? ` · ${proj.thumbnail_meta.dims}` : ""}`}
                                  </div>
                                  {(proj.collaborators?.length || 0) > 0 && (
                                    <div className="flex shrink-0 -space-x-1.5">
                                      {(proj.collaborators || []).slice(0, 3).map((c) => {
                                        const liveUser = Array.isArray(workspaceUsers)
                                          ? workspaceUsers.find((u: any) => u?.user_id === c.user_id)
                                          : null;
                                        const avatarSrc =
                                          c.avatar_url ||
                                          liveUser?.avatar ||
                                          liveUser?.picture ||
                                          liveUser?.avatar_url ||
                                          null;
                                        return (
                                          <StudioPresenceAvatar
                                            key={c.user_id}
                                            name={c.name || liveUser?.name || "Kolaborator"}
                                            avatarUrl={avatarSrc}
                                            size={20}
                                            title={`${c.name || liveUser?.name || "Kolaborator"}`}
                                          />
                                        );
                                      })}
                                      {(proj.collaborators?.length || 0) > 3 && (
                                        <div className="flex h-5 w-5 items-center justify-center rounded-full border border-surface bg-surface2 text-[8.5px] font-bold text-sub">
                                          +{(proj.collaborators?.length || 0) - 3}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
                          {activeProjects.map((proj) => (
                            <div
                              key={proj.id}
                              onClick={() => openExistingProject(proj.id)}
                              className="flex items-center justify-between px-4 py-3 hover:bg-surface2/60 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-[13px] font-semibold text-ink">{proj.name}</span>
                                  {!isOwnedProject(proj) ? (
                                    <span className="shrink-0 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand">
                                      {proj.my_role === "editor"
                                        ? "Editor"
                                        : proj.my_role === "commenter"
                                          ? "Komentator"
                                          : "Hanya Lihat"}
                                    </span>
                                  ) : (proj.collaborators?.length || 0) > 0 ? (
                                    <span className="shrink-0 rounded-full bg-surface2 px-2 py-0.5 text-[10px] font-semibold text-sub">
                                      {proj.collaborators?.length} kolaborator
                                    </span>
                                  ) : (
                                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-surface2 px-2 py-0.5 text-[10px] font-medium text-sub">
                                      <Lock size={9} /> Privat
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-sub">
                                  {!isOwnedProject(proj)
                                    ? `Dari ${proj.owner_name || proj.created_by_name || "Rekan"} · `
                                    : ""}
                                  Diubah {formatDateShort(proj.updated_at)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShareModalTarget({ id: proj.id, name: proj.name });
                                  }}
                                  className="rounded-full px-3 py-1.5 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                                >
                                  Bagikan
                                </button>
                                {(isOwnedProject(proj) || proj.my_role === "editor" || proj.my_role === "commenter") && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      duplicateProject(proj);
                                    }}
                                    className="rounded-full px-3 py-1.5 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                                  >
                                    Duplikasi
                                  </button>
                                )}
                                {isOwnedProject(proj) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      trashProject(proj.id);
                                    }}
                                    className="rounded-full px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </>
                )}

                {/* ======================================================= */}
                {/* SECTION: TEMPLATE LAYOUT & UI/UX COMPONENT KIT          */}
                {/* ======================================================= */}
                {hubSection === "templates" && (
                  <div className="space-y-8">
                    <section className="space-y-4">
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div>
                          <h2 className="text-base font-bold text-ink">
                            UI/UX Kit Biometrik, Ticketing, Notifikasi &amp; Button ({hubUiUxTemplates.length})
                          </h2>
                          <p className="mt-1 text-xs text-sub">
                            Komponen UI/UX dari Simple hingga Advance. Gunakan kotak pencarian di atas untuk mencari secara instan, lalu klik untuk langsung mengedit di kanvas.
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          {UI_UX_COMPLEXITY_FILTERS.map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => setHubUiUxLvl(lvl)}
                              className={`h-8 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                hubUiUxLvl === lvl
                                  ? "border-brand bg-brand/10 text-brand"
                                  : "border-border bg-surface text-sub hover:text-ink"
                              }`}
                            >
                              {lvl === "Semua" ? "Semua Level" : lvl}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {UI_UX_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setHubUiUxCat(cat)}
                            className={`h-8 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              hubUiUxCat === cat
                                ? "bg-brand text-white"
                                : "border border-border bg-surface text-sub hover:text-ink"
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      {hubUiUxTemplates.length === 0 ? (
                        <div className="rounded-2xl border border-border bg-surface p-8 text-center">
                          <p className="text-sm font-semibold text-ink">Template UI/UX tidak ditemukan</p>
                          <p className="mt-1 text-xs text-sub">Coba kata kunci lain seperti "biometrik", "boarding", "kursi", "toast", atau "button".</p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {hubUiUxTemplates.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => openUiUxTemplateOnCanvas(tpl)}
                              className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface text-left shadow-xs transition-all hover:border-brand/60 cursor-pointer"
                            >
                              <UiUxTemplateThumb tpl={tpl} stageW={260} stageH={156} />
                              <div className="border-t border-border p-3.5">
                                <div className="truncate text-[13px] font-semibold text-ink group-hover:text-brand">
                                  {tpl.name}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-sub">
                                  <span>{tpl.level}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{tpl.category}</span>
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="space-y-4 border-t border-border pt-6">
                      <div>
                        <h2 className="text-base font-bold text-ink">Template Layout Artboard Penuh</h2>
                        <p className="mt-1 text-xs text-sub">
                          Pilih template Biometrik, Ticketing, sosial media, presentasi, atau poster untuk langsung disunting di kanvas.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {TEMPLATE_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setTemplateCategory(cat)}
                            className={`h-8 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              templateCategory === cat
                                ? "bg-brand text-white"
                                : "border border-border bg-surface text-sub hover:text-ink"
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {allTemplates.map((tpl) => (
                          <div
                            key={tpl.id}
                            onClick={() => createAndOpenProject("graphic", tpl.name, tpl.data)}
                            className="group overflow-hidden rounded-2xl border border-border bg-surface shadow-xs transition-all hover:border-brand/50 cursor-pointer"
                          >
                            <div
                              className="flex h-36 items-center justify-center p-4"
                              style={{ background: `linear-gradient(135deg, ${tpl.accent || "#FF5364"}18 0%, ${tpl.accent || "#FF5364"}40 100%)` }}
                            >
                              <span className="font-mono text-xs font-bold text-ink">
                                {tpl.dimensionsLabel || "1080 × 1350"}
                              </span>
                            </div>
                            <div className="p-4">
                              <div className="text-[13px] font-semibold text-ink">{tpl.name}</div>
                              <div className="mt-0.5 text-[11px] text-sub">{tpl.category}</div>
                              <p className="mt-1 line-clamp-2 text-xs text-sub">{tpl.description}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                )}

                {/* ======================================================= */}
                {/* SECTION: HAPUS METADATA GAMBAR (EXIF / GPS / KAMERA)    */}
                {/* ======================================================= */}
                {hubSection === "metadata" && (
                  <section className="space-y-6">
                    <div>
                      <h2 className="text-base font-bold text-ink">Hapus Metadata Gambar (EXIF / GPS / Kamera)</h2>
                      <p className="mt-1 text-xs text-sub">
                        Tarik satu atau banyak foto ke area di bawah ini. Seluruh data EXIF, lokasi GPS, info perangkat kamera, XMP, dan IPTC akan dihapus otomatis lalu file bersih langsung terunduh.
                      </p>
                    </div>

                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (e.dataTransfer.files) void handleCleanMetadataFiles(e.dataTransfer.files);
                      }}
                      onClick={() => metaDropInputRef.current?.click()}
                      className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-emerald-500/45 bg-surface px-6 py-14 text-center transition-colors hover:border-emerald-500 hover:bg-emerald-500/5"
                    >
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                        {strippingMeta ? <Loader2 size={28} className="animate-spin" /> : <ShieldCheck size={28} />}
                      </div>
                      <div className="text-sm font-semibold text-ink">
                        {strippingMeta ? "Sedang membersihkan metadata..." : "Drop Gambar di Sini atau Klik untuk Memilih"}
                      </div>
                      <div className="text-xs text-sub">
                        Mendukung JPG, PNG, &amp; WebP · Proses 100% lokal di browser · Output langsung diunduh
                      </div>
                    </div>

                    {metaHistory.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-xs font-semibold text-sub">
                          Hasil Pembersihan Sesi Ini ({metaHistory.length})
                        </h3>
                        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                          {metaHistory.map((item) => (
                            <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                              <div className="min-w-0">
                                <div className="truncate text-[13px] font-semibold text-ink">{item.cleanFilename}</div>
                                <div className="mt-0.5 font-mono text-[11px] text-sub tabular-nums">
                                  {item.width}×{item.height} · {formatBytesShort(item.originalSize)} → {formatBytesShort(item.cleanSize)}
                                </div>
                                <div className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                                  {item.removedTags.length > 0
                                    ? `Metadata dihapus: ${item.removedTags.join(" · ")}`
                                    : "Diverifikasi bersih tanpa metadata tersembunyi"}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => triggerDownload(item.cleanBlob, item.cleanFilename)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface2 px-4 text-xs font-semibold text-ink hover:border-brand/50 cursor-pointer"
                              >
                                <Download size={13} /> Unduh Lagi
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* ======================================================= */}
                {/* SECTION: ASET & BRAND KIT                               */}
                {/* ======================================================= */}
                {hubSection === "brand_assets" && (
                  <section className="space-y-6">
                    {/* Brand Colors */}
                    <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-bold text-ink">Palet Warna Brand ({brandKit.brand_name})</h2>
                          <p className="text-xs text-sub">Otomatis tersedia di inspector desain &amp; panel Brand Kit.</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={newColorHex}
                            onChange={(e) => setNewColorHex(e.target.value)}
                            className="h-9 w-9 shrink-0 cursor-pointer rounded-full border border-border bg-transparent"
                          />
                          <input
                            value={newColorName}
                            onChange={(e) => setNewColorName(e.target.value)}
                            placeholder="Nama warna..."
                            className="h-9 w-36 rounded-full border border-border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand"
                          />
                          <button
                            type="button"
                            onClick={handleAddBrandColor}
                            className="h-9 rounded-full bg-brand px-4 text-xs font-semibold text-white hover:bg-brand/90 cursor-pointer"
                          >
                            Tambah
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                        {brandKit.colors.map((c) => (
                          <div
                            key={c.id}
                            className="group relative flex flex-col items-center rounded-xl border border-border bg-surface2/50 p-3 text-center"
                          >
                            <div
                              className="h-12 w-12 rounded-full border border-border shadow-xs"
                              style={{ backgroundColor: c.hex }}
                            />
                            <div className="mt-2.5 w-full truncate text-xs font-semibold text-ink">{c.name}</div>
                            <div className="font-mono text-[10px] text-sub">{c.hex}</div>
                            <button
                              type="button"
                              onClick={() => handleRemoveBrandColor(c.id)}
                              className="absolute right-2 top-2 hidden h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white group-hover:flex cursor-pointer"
                            >
                              <X size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Brand Fonts & Multi-Source Font Library */}
                    <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-bold text-ink">Font Library &amp; Tipografi Brand</h2>
                          <p className="text-xs text-sub">
                            Koleksi Fontshare, Open Foundry, Google Fonts, font komputer Anda, dan unggah font kustom.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            ref={fontUploadInputRef}
                            type="file"
                            accept=".ttf,.otf,.woff,.woff2"
                            multiple
                            data-no-crop="1"
                            className="hidden"
                            onChange={(e) => {
                              void handleInstallBrandFontFiles(e.target.files);
                              e.target.value = "";
                            }}
                          />
                          <button
                            type="button"
                            disabled={installingBrandFont}
                            onClick={() => fontUploadInputRef.current?.click()}
                            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-50 cursor-pointer"
                          >
                            {installingBrandFont ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                            <span>Instal Font</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFontLibraryTargetId(null);
                              setFontLibraryOpen(true);
                            }}
                            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-brand px-4 text-xs font-semibold text-white hover:bg-brand/90 cursor-pointer"
                          >
                            <Library size={13} />
                            <span>Jelajahi Font Library</span>
                          </button>
                        </div>
                      </div>

                      {/* Brand Kit Fonts */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {(brandKit.fonts || []).map((bf) => (
                          <div
                            key={bf.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface2/45 p-3.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-sub">
                                {bf.role} · Weight {bf.weight}
                              </div>
                              <div
                                className="mt-1 truncate text-lg font-semibold text-ink"
                                style={{ fontFamily: `"${bf.family}", sans-serif` }}
                              >
                                {bf.family}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setFontLibraryTargetId(bf.id);
                                  setFontLibraryOpen(true);
                                }}
                                className="h-8 whitespace-nowrap rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-ink hover:border-brand/50 cursor-pointer"
                              >
                                Ganti
                              </button>
                              {(brandKit.fonts || []).length > 1 && (
                                <HoldToConfirmButton
                                  variant="icon"
                                  tone="danger"
                                  holdDurationMs={750}
                                  ringSize={28}
                                  title="Tahan untuk menghapus font brand"
                                  ariaLabel={`Hapus ${bf.family}`}
                                  onConfirm={() => handleRemoveBrandFont(bf.id)}
                                  className="text-sub hover:text-rose-500"
                                >
                                  <Trash2 size={13} />
                                </HoldToConfirmButton>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Curated Non-Google + Custom Fonts Quick Strip */}
                      <div className="space-y-2 border-t border-border/70 pt-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-ink">Pilihan Non-Google &amp; Font Kustom</span>
                          <span className="text-[11px] text-sub">
                            {STUDIO_FONT_LIBRARY.filter((f) => f.source !== "google").length} non-Google + {installedCustomFonts.length} kustom
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                          {installedCustomFonts.map((cf) => (
                            <div
                              key={cf.id}
                              className="group relative flex flex-col justify-between rounded-xl border border-border bg-surface2/45 p-3"
                            >
                              <div className="flex items-start justify-between gap-1">
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-ink">{cf.family}</div>
                                  <div className="text-[10px] text-sub">Custom Upload</div>
                                </div>
                                <HoldToConfirmButton
                                  variant="icon"
                                  tone="danger"
                                  holdDurationMs={750}
                                  ringSize={24}
                                  title="Tahan untuk menghapus font"
                                  ariaLabel={`Hapus font ${cf.family}`}
                                  onConfirm={() => handleDeleteCustomFontItem(cf)}
                                  className="text-sub hover:text-rose-500"
                                >
                                  <Trash2 size={11} />
                                </HoldToConfirmButton>
                              </div>
                              <div
                                className="mt-2 truncate text-base text-ink"
                                style={{ fontFamily: `"${cf.family}", sans-serif` }}
                              >
                                Aa Bb 123
                              </div>
                            </div>
                          ))}

                          {STUDIO_FONT_LIBRARY.filter((f) => f.source === "fontshare" || f.source === "open_foundry")
                            .slice(0, 6)
                            .map((entry) => (
                              <button
                                key={`${entry.source}:${entry.family}`}
                                type="button"
                                onMouseEnter={() => ensureStudioFontLoaded(entry.family)}
                                onClick={() => void handleApplyBrandFont(entry.family, null)}
                                title={`Klik untuk menambahkan ${entry.family} (${entry.sourceLabel}) ke Brand Kit`}
                                className="flex flex-col justify-between rounded-xl border border-border bg-surface2/45 p-3 text-left transition-colors hover:border-brand/50 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-ink">{entry.family}</div>
                                  <div className="text-[10px] text-sub">{entry.sourceLabel}</div>
                                </div>
                                <div
                                  className="mt-2 truncate text-base text-ink"
                                  style={{ fontFamily: `"${entry.family}", sans-serif` }}
                                >
                                  Aa Bb 123
                                </div>
                              </button>
                            ))}
                        </div>
                      </div>
                    </div>

                    {/* Brand Logos & Uploaded Assets */}
                    <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm font-bold text-ink">Pustaka Gambar &amp; Logo</h2>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => brandLogoUploadRef.current?.click()}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                          >
                            <Plus size={13} /> Logo Brand
                          </button>
                          <button
                            type="button"
                            onClick={() => assetUploadRef.current?.click()}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-semibold text-white hover:bg-brand/90 cursor-pointer"
                          >
                            <Upload size={13} /> Unggah Aset
                          </button>
                        </div>
                      </div>

                      {assets.length === 0 ? (
                        <p className="py-8 text-center text-xs text-sub">Belum ada aset gambar tersimpan.</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                          {assets.map((a) => (
                            <div
                              key={a.id}
                              className="group relative overflow-hidden rounded-xl border border-border bg-surface2/50"
                            >
                              <div className="flex h-28 items-center justify-center bg-surface2">
                                {a.type === "image" || a.type === "vector" ? (
                                  <StudioSafeImage
                                    src={a.url}
                                    alt={a.name}
                                    className="h-full w-full object-cover"
                                    fallbackLabel="Tidak tersedia"
                                  />
                                ) : (
                                  <FileImage size={24} className="text-sub" />
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAsset(a.id)}
                                className="absolute right-2 top-2 hidden h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-sub hover:text-rose-500 group-hover:flex cursor-pointer"
                                title="Hapus aset"
                              >
                                <Trash2 size={12} />
                              </button>
                              <div className="p-2.5">
                                <div className="truncate text-xs font-medium text-ink">{a.name}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* ======================================================= */}
                {/* SECTION: RIWAYAT EKSPOR                                 */}
                {/* ======================================================= */}
                {hubSection === "exports" && (
                  <section className="space-y-4">
                    <h2 className="text-base font-bold text-ink">Riwayat Ekspor</h2>
                    {exportsLog.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-border bg-surface py-14 text-center text-xs text-sub">
                        Belum ada riwayat ekspor desain.
                      </div>
                    ) : (
                      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                        {exportsLog.map((ex, idx) => (
                          <div key={ex.id || idx} className="flex items-center justify-between px-4 py-3 text-xs">
                            <div>
                              <div className="font-semibold text-ink">{ex.project_name || "Desain"}</div>
                              <div className="mt-0.5 text-sub">
                                {ex.format} · {ex.detail}
                              </div>
                            </div>
                            <span className="text-sub">{formatDateShort(ex.created_at)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* ======================================================= */}
                {/* SECTION: SAMPAH                                         */}
                {/* ======================================================= */}
                {hubSection === "trash" && (
                  <section className="space-y-4">
                    <h2 className="text-base font-bold text-ink">Sampah ({trashedProjects.length})</h2>
                    {trashedProjects.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-border bg-surface py-14 text-center text-xs text-sub">
                        Sampah kosong.
                      </div>
                    ) : (
                      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                        {trashedProjects.map((p) => (
                          <div key={p.id} className="flex items-center justify-between px-4 py-3 text-xs">
                            <div>
                              <div className="font-semibold text-ink">{p.name}</div>
                              <div className="text-sub">Dihapus {formatDateShort(p.updated_at)}</div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => restoreProject(p.id)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface2 px-3.5 font-semibold text-ink hover:border-brand/50 cursor-pointer"
                              >
                                <RotateCcw size={12} /> Pulihkan
                              </button>
                              <HoldToConfirmButton
                                tone="danger"
                                holdDurationMs={950}
                                holdLabel="Tahan..."
                                onConfirm={() => deleteProjectPermanently(p.id)}
                                className="h-9 rounded-full bg-rose-500/12 px-3.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500 hover:text-white"
                              >
                                Hapus Permanen
                              </HoldToConfirmButton>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STUDIO BANNER & LOGO CUSTOMIZER MODAL                               */}
      {/* =================================================================== */}
      <AnimatePresence>
        {customizeModalOpen && (
          <motion.div
            key="studio-customizer-backdrop"
            role="dialog"
            aria-modal="true"
            data-motion-dialog="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/48 p-4 backdrop-blur-[2px]"
            onClick={() => setCustomizeModalOpen(false)}
          >
            <motion.div
              key="studio-customizer-card"
              initial={{ opacity: 0, y: 8, scale: 0.972 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.21, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: 4, scale: 0.976, transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
              className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 text-ink shadow-2xl will-change-transform"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">Kustomisasi Banner &amp; Logo aslistudio</h3>
              <button
                type="button"
                onClick={() => setCustomizeModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="block font-medium text-sub">Logo Profil Studio</span>
                  <button
                    type="button"
                    onClick={() => studioLogoUploadRef.current?.click()}
                    className="flex h-20 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-surface2/60 hover:border-brand cursor-pointer"
                  >
                    {configDraft.studio_logo_url ? (
                      <StudioSafeImage
                        src={configDraft.studio_logo_url}
                        alt="Logo"
                        className="h-14 w-14 rounded-lg object-cover"
                      />
                    ) : (
                      <>
                        <Upload size={16} className="text-sub" />
                        <span className="text-[11px] text-sub">Unggah Logo</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="space-y-1.5">
                  <span className="block font-medium text-sub">Banner Utama ASLI Studio</span>
                  <div className="flex h-20 w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-border bg-surface2/60 p-2 text-center">
                    {effectiveHeroBanner.url ? (
                      <StudioSafeImage
                        src={effectiveHeroBanner.url}
                        alt="Banner"
                        className="h-full w-full rounded-lg object-cover"
                      />
                    ) : (
                      <span className="text-[11px] font-medium text-sub">
                        Gradien Default Platform
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface2/50 p-3 text-[11.5px] leading-relaxed text-sub">
                Banner utama (label atas, judul, deskripsi, dan gambar latar) dikelola secara terpusat oleh{" "}
                <strong className="text-ink">Superpower Admin</strong> melalui{" "}
                <strong className="text-ink">Platform Owner Console</strong>.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomizeModalOpen(false)}
                  className="h-9 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={handleSaveStudioConfig}
                  className="inline-flex h-9 items-center gap-2 rounded-full bg-brand px-5 text-xs font-semibold text-white hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
                >
                  {savingConfig && <Loader2 size={13} className="animate-spin" />}
                  Simpan Perubahan
                </button>
              </div>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =================================================================== */}
      {/* SAVE AS TEMPLATE MODAL                                              */}
      {/* =================================================================== */}
      <AnimatePresence>
        {saveTplOpen && (
          <motion.div
            key="studio-save-tpl-backdrop"
            role="dialog"
            aria-modal="true"
            data-motion-dialog="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/48 p-4 backdrop-blur-[2px]"
            onClick={() => setSaveTplOpen(false)}
          >
            <motion.div
              key="studio-save-tpl-card"
              initial={{ opacity: 0, y: 8, scale: 0.972 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.21, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: 4, scale: 0.976, transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
              className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 text-xs text-ink shadow-2xl will-change-transform"
              onClick={(e) => e.stopPropagation()}
            >
            <h3 className="mb-3 text-sm font-bold text-ink">
              {activeProject?.module === "email"
                ? "Simpan Sebagai Template Email"
                : "Simpan Sebagai Template Layout"}
            </h3>
            <input
              autoFocus
              value={tplNameDraft}
              onChange={(e) => setTplNameDraft(e.target.value)}
              placeholder="Nama template..."
              className="h-10 w-full rounded-xl border border-border bg-surface2/60 px-3 text-xs text-ink outline-none focus:border-brand"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveTplOpen(false)}
                className="h-9 rounded-full border border-border bg-surface px-4 font-semibold text-sub hover:text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveAsTemplate}
                className="h-9 rounded-full bg-brand px-5 font-semibold text-white hover:bg-brand/90 cursor-pointer"
              >
                Simpan Template
              </button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =================================================================== */}
      {/* SHARE & COLLABORATION MODAL                                         */}
      {/* =================================================================== */}
      <StudioShareModal
        open={Boolean(shareModalTarget)}
        projectId={shareModalTarget?.id || null}
        projectName={shareModalTarget?.name || ""}
        onClose={() => setShareModalTarget(null)}
        onUpdated={({ collaborators, share_settings }) => {
          const targetId = shareModalTarget?.id;
          if (!targetId) return;
          setProjects((prev) =>
            prev.map((p) => (p.id === targetId ? { ...p, collaborators, share_settings } : p))
          );
          setOpenTabs((prev) =>
            prev.map((t) => (t.id === targetId ? { ...t, collaborators, share_settings } : t))
          );
        }}
      />

      {/* =================================================================== */}
      {/* LIVE COMMENTS DRAWER                                                */}
      {/* =================================================================== */}
      {activeProject && (
        <StudioCommentsDrawer
          open={commentsOpen}
          projectId={activeProject.id}
          comments={Array.isArray(activeProject.comments) ? activeProject.comments : []}
          myRole={activeProjectRole}
          myUserId={me?.user_id}
          allowComments={activeProject.share_settings?.allow_comments !== false}
          shareToken={activeShareTokenMapRef.current.get(activeProject.id) || null}
          onCommentsChange={(nextComments) => {
            setOpenTabs((tabs) =>
              tabs.map((t) =>
                t.id === activeProject.id
                  ? { ...t, comments: nextComments, comments_count: nextComments.length }
                  : t
              )
            );
            setProjects((prev) =>
              prev.map((p) =>
                p.id === activeProject.id ? { ...p, comments_count: nextComments.length } : p
              )
            );
          }}
          onClose={() => setCommentsOpen(false)}
        />
      )}

      <FontLibraryModal
        open={fontLibraryOpen}
        onClose={() => {
          setFontLibraryOpen(false);
          setFontLibraryTargetId(null);
        }}
        selectedFont={
          fontLibraryTargetId
            ? (brandKit.fonts || []).find((f) => f.id === fontLibraryTargetId)?.family
            : (brandKit.fonts || [])[0]?.family
        }
        onSelectFont={(family) => void handleApplyBrandFont(family, fontLibraryTargetId)}
        actionLabel={fontLibraryTargetId ? "Pakai untuk Role Ini" : "Tambah ke Brand Kit"}
      />
    </div>
  );
}
