import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  Film,
  Folder,
  FolderPlus,
  Grid,
  History,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  List,
  MessageSquare,
  Moon,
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
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { AppSelect } from "../../components/ui/select";
import {
  type AiStatusInfo,
  type BrandKit,
  type StudioAsset,
  type StudioFolder,
  type StudioModuleId,
  type StudioProject,
  type StudioProjectSummary,
  type StudioTemplate,
} from "./studioTypes";
import { BUILTIN_STUDIO_TEMPLATES, createDefaultDataForModule } from "./studioTemplatesData";
import GraphicDesignEditor from "./modules/GraphicDesignEditor";
import PhotoEditor from "./modules/PhotoEditor";
import VideoEditor from "./modules/VideoEditor";
import PresentationBuilder from "./modules/PresentationBuilder";
import DocumentEditor from "./modules/DocumentEditor";

type HubSection = "projects" | "templates" | "brand" | "assets" | "trash" | "exports";

const MODULE_META: Record<
  StudioModuleId,
  { label: string; short: string; desc: string; icon: any; accent: string }
> = {
  graphic: {
    label: "Graphic Design",
    short: "Desain Grafis",
    desc: "Multi-artboard, vektor, tipografi presisi & ekspor SVG/PDF",
    icon: PenTool,
    accent: "#FF5364",
  },
  photo: {
    label: "Photo Editor",
    short: "Editor Foto",
    desc: "Retouching non-destruktif, Curves, Levels, HSL, Filter & Layer",
    icon: SlidersHorizontal,
    accent: "#0F172A",
  },
  video: {
    label: "Video Editor",
    short: "Editor Video",
    desc: "Timeline multitrack, keyframe, transisi & render WebM",
    icon: Film,
    accent: "#2563EB",
  },
  presentation: {
    label: "Presentation Builder",
    short: "Presentasi",
    desc: "Slide 16:9, grafik data, tabel, presenter mode & ekspor PPTX/PDF",
    icon: Presentation,
    accent: "#D97706",
  },
  document: {
    label: "Document Editor",
    short: "Dokumen",
    desc: "Dokumen A4/Letter berhalaman, outline otomatis & ekspor DOCX/PDF",
    icon: FileText,
    accent: "#16A34A",
  },
};

function formatDateShort(iso?: string): string {
  if (!iso) return "Baru saja";
  try {
    return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return iso;
  }
}

export default function AsliStudioConsole() {
  const { me, ws, currentRoomSlug } = useApp() as any;

  // Theme state (default Light Mode per ASLISPACE Creative Suite direction)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("asli_studio_theme") === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.title = "aslistudio — aslispace Creative Suite";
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
  const [exportsLog, setExportsLog] = useState<any[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatusInfo>({
    configured: false,
    provider: null,
    message: "Fitur AI Photo Tools memerlukan konfigurasi layanan AI eksternal.",
  });

  // Hub UI state
  const [hubSection, setHubSection] = useState<HubSection>("projects");
  const [activeFolderId, setActiveFolderId] = useState<string>("all");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"updated" | "name">("updated");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);

  // Active Project Editor state + Undo/Redo stack
  const [activeProject, setActiveProject] = useState<StudioProject | null>(null);
  const [undoStack, setUndoStack] = useState<any[]>([]);
  const [redoStack, setRedoStack] = useState<any[]>([]);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved">("saved");
  const [editorZoom, setEditorZoom] = useState(0.7);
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
  const assetUploadRef = useRef<HTMLInputElement>(null);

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
      setActiveProject((prev) => {
        if (!prev) return prev;
        setUndoStack((u) => [...u.slice(-29), prev.data]);
        setRedoStack([]);
        const updated = { ...prev, data: nextData, updated_at: new Date().toISOString() };
        setSaveState("unsaved");
        if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = setTimeout(() => {
          persistProjectNow(updated);
        }, 1100);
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

  // Global Undo/Redo keyboard shortcuts when editing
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

  // Create & Open Project (from Blank or Template)
  const createAndOpenProject = async (
    moduleId: StudioModuleId,
    name?: string,
    templateData?: any
  ) => {
    try {
      const payload = {
        module: moduleId,
        name: name || `${MODULE_META[moduleId].label} Baru`,
        folder_id: activeFolderId !== "all" && activeFolderId !== "starred" ? activeFolderId : null,
        data: templateData ? JSON.parse(JSON.stringify(templateData)) : createDefaultDataForModule(moduleId),
      };
      const { data } = await api.post("/asli-studio/projects", payload);
      setProjects((prev) => [data, ...prev]);
      setActiveProject(data);
      setUndoStack([]);
      setRedoStack([]);
      setSaveState("saved");
      setEditorZoom(moduleId === "photo" ? 1 : 0.65);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal membuat proyek baru.");
    }
  };

  const openExistingProject = async (id: string) => {
    try {
      const { data } = await api.get(`/asli-studio/projects/${id}`);
      setActiveProject(data);
      setUndoStack([]);
      setRedoStack([]);
      setSaveState("saved");
      setEditorZoom(data.module === "photo" ? 1 : 0.65);
    } catch {
      toast.error("Gagal membuka proyek.");
    }
  };

  // Shared Asset Uploader across all 5 modules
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

  const allTemplates = useMemo(
    () => [...customTemplates, ...BUILTIN_STUDIO_TEMPLATES],
    [customTemplates]
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects
      .filter((p) => (hubSection === "trash" ? Boolean(p.trashed) : !p.trashed))
      .filter((p) => (moduleFilter === "all" ? true : p.module === moduleFilter))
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
      .filter((t) => (moduleFilter === "all" ? true : t.module === moduleFilter))
      .filter((t) =>
        !q
          ? true
          : t.name.toLowerCase().includes(q) ||
            t.category.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q)
      );
  }, [allTemplates, moduleFilter, searchQuery]);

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
            Platform ASLISPACE Creative Suite hanya dapat diakses oleh anggota yang memiliki izin Studio dari Super Admin.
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
      {/* ====================================================== */}
      {/* ACTIVE EDITOR MODE                                     */}
      {/* ====================================================== */}
      {activeProject ? (
        <>
          {/* UNIFIED CREATIVE SUITE TOP NAVIGATION BAR */}
          <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  persistProjectNow(activeProject);
                  setActiveProject(null);
                  setPresenterMode(false);
                  setExportModalOpen(false);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span className="hidden sm:inline">Console</span>
              </button>

              <div className="flex items-center gap-2 border-l border-slate-200 pl-2.5 dark:border-slate-700">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#0F172A] text-[10px] font-extrabold text-[#FF5364]">
                  AS
                </span>
                <input
                  value={activeProject.name}
                  onChange={(e) => {
                    const next = { ...activeProject, name: e.target.value };
                    setActiveProject(next);
                    setSaveState("unsaved");
                  }}
                  onBlur={() => persistProjectNow(activeProject)}
                  className="h-8 w-44 sm:w-56 truncate rounded-lg border border-transparent bg-transparent px-2 text-xs font-bold text-slate-900 hover:border-slate-200 focus:border-[#FF5364] focus:bg-slate-50 focus:outline-none dark:text-white dark:hover:border-slate-700 dark:focus:bg-slate-900"
                />
                <span className="hidden md:inline text-[11px] font-semibold text-slate-400">
                  / {MODULE_META[activeProject.module].label}
                </span>
              </div>
            </div>

            {/* Center Undo/Redo & Save Status */}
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
                className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                title="Simpan Manual (Ctrl+S)"
              >
                {saveState === "saving" ? (
                  <span>Menyimpan...</span>
                ) : saveState === "saved" ? (
                  <>
                    <Check size={13} className="text-emerald-600" />
                    <span>Tersimpan</span>
                  </>
                ) : (
                  <>
                    <Save size={13} className="text-amber-500" />
                    <span>Simpan</span>
                  </>
                )}
              </button>
            </div>

            {/* Right Actions: Template, History, Share, Export, Theme, Profile */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTplNameDraft(`${activeProject.name} Template`);
                  setSaveTplModalOpen(true);
                }}
                className="hidden lg:inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                title="Simpan proyek ini sebagai Template"
              >
                <BookmarkPlus size={13} />
                <span>Jadikan Template</span>
              </button>
              <button
                type="button"
                onClick={() => setVersionsModalOpen(true)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                title="Riwayat Versi"
              >
                <History size={14} />
              </button>
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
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
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                title={darkMode ? "Switch ke Light Mode" : "Switch ke Dark Mode"}
              >
                {darkMode ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            </div>
          </header>

          {/* ACTIVE MODULE WORKSPACE */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {activeProject.module === "graphic" && (
              <GraphicDesignEditor
                data={activeProject.data}
                onChange={handleProjectDataChange}
                brandKit={brandKit}
                assets={assets}
                onUploadAsset={handleUploadAsset}
                projectName={activeProject.name}
                onExportLogged={handleLogExport}
                exportModalOpen={exportModalOpen}
                onCloseExportModal={() => setExportModalOpen(false)}
                zoom={editorZoom}
                onZoomChange={setEditorZoom}
              />
            )}
            {activeProject.module === "photo" && (
              <PhotoEditor
                data={activeProject.data}
                onChange={handleProjectDataChange}
                onUploadAsset={handleUploadAsset}
                projectName={activeProject.name}
                aiStatus={aiStatus}
                onExportLogged={handleLogExport}
                exportModalOpen={exportModalOpen}
                onCloseExportModal={() => setExportModalOpen(false)}
                zoom={editorZoom}
                onZoomChange={setEditorZoom}
              />
            )}
            {activeProject.module === "video" && (
              <VideoEditor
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

                {/* Comment Thread */}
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
        /* PLATFORM CONSOLE HUB MODE                              */
        /* ====================================================== */
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* LEFT CONSOLE SIDEBAR (240px) */}
          <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
            {/* Brand Header */}
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F172A] text-xs font-extrabold text-[#FF5364]">
                  AS
                </div>
                <div>
                  <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">aslistudio</div>
                  <div className="text-[10px] font-medium text-slate-400">Creative Suite</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title={darkMode ? "Light Mode" : "Dark Mode"}
              >
                {darkMode ? <Sun size={13} /> : <Moon size={13} />}
              </button>
            </div>

            {/* Primary Navigation */}
            <div className="flex-1 overflow-y-auto p-3 space-y-5 text-xs">
              <div className="space-y-1">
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
                      onClick={() => {
                        setHubSection(nav.id as HubSection);
                        if (nav.id === "projects") setActiveFolderId("all");
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 font-semibold transition-colors cursor-pointer ${
                        active
                          ? "bg-[#0F172A] text-white dark:bg-[#FF5364]"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon size={14} />
                        <span>{nav.label}</span>
                      </span>
                      {nav.count !== undefined && nav.count > 0 && (
                        <span className="font-mono text-[10px] opacity-75 tabular-nums">{nav.count}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Project Folders */}
              <div className="space-y-1.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between px-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Folder Proyek</span>
                  <button
                    type="button"
                    onClick={() => setCreatingFolder((v) => !v)}
                    className="text-slate-400 hover:text-[#FF5364] cursor-pointer"
                    title="Buat Folder"
                  >
                    <FolderPlus size={13} />
                  </button>
                </div>
                {creatingFolder && (
                  <div className="flex gap-1 px-1">
                    <input
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Nama folder..."
                      className="h-7 flex-1 rounded border border-slate-200 bg-slate-50 px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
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
                      className="h-7 rounded bg-[#FF5364] px-2 text-[11px] font-bold text-white cursor-pointer"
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
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                    hubSection === "projects" && activeFolderId === "starred"
                      ? "bg-[#FF5364]/12 text-[#FF5364] font-semibold"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  }`}
                >
                  <Star size={13} />
                  <span>Berbintang</span>
                </button>
                {folders
                  .filter((f) => f.scope === "projects")
                  .map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setHubSection("projects");
                        setActiveFolderId(f.id);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                        hubSection === "projects" && activeFolderId === f.id
                          ? "bg-[#FF5364]/12 text-[#FF5364] font-semibold"
                          : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                      }`}
                    >
                      <Folder size={13} />
                      <span className="truncate">{f.name}</span>
                    </button>
                  ))}
              </div>
            </div>

            {/* Footer User Info */}
            <div className="flex items-center justify-between border-t border-slate-200 px-3 py-2.5 text-xs dark:border-slate-800">
              <div className="min-w-0">
                <div className="truncate font-bold text-slate-800 dark:text-white">{me?.name || "Kreator"}</div>
                <div className="truncate text-[10px] text-slate-400">{ws?.name || "ASLISPACE Workspace"}</div>
              </div>
              <a
                href={
                  currentRoomSlug && currentRoomSlug !== "asli-workspace"
                    ? `/w/${currentRoomSlug}/mini-studio`
                    : "/mini-studio"
                }
                className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                Mini Studio
              </a>
            </div>
          </aside>

          {/* MAIN CONSOLE VIEWPORT */}
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Console Top Bar */}
            <div className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-[#151C2C]">
              <div className="relative w-full max-w-md">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari proyek, template, atau aset kreatif..."
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none focus:border-[#FF5364] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(hubSection === "projects" || hubSection === "templates" || hubSection === "trash") && (
                  <AppSelect
                    value={moduleFilter}
                    onValueChange={setModuleFilter}
                    options={[
                      { value: "all", label: "Semua Modul" },
                      { value: "graphic", label: "Graphic Design" },
                      { value: "photo", label: "Photo Editor" },
                      { value: "video", label: "Video Editor" },
                      { value: "presentation", label: "Presentation Builder" },
                      { value: "document", label: "Document Editor" },
                    ]}
                    className="h-9 w-44 text-xs"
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
                      className="h-9 w-40 text-xs"
                    />
                    <div className="flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setViewMode("grid")}
                        className={`flex h-7 w-7 items-center justify-center rounded-md cursor-pointer ${
                          viewMode === "grid" ? "bg-[#0F172A] text-white dark:bg-[#FF5364]" : "text-slate-500"
                        }`}
                      >
                        <Grid size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("list")}
                        className={`flex h-7 w-7 items-center justify-center rounded-md cursor-pointer ${
                          viewMode === "list" ? "bg-[#0F172A] text-white dark:bg-[#FF5364]" : "text-slate-500"
                        }`}
                      >
                        <List size={13} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Scrollable Console Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* SECTION 1: PROJECTS HUB + 5-MODULE QUICK LAUNCHER */}
              {hubSection === "projects" && (
                <>
                  {/* Compact 5-Module Studio Launcher */}
                  <section>
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">Mulai Proyek Baru</h2>
                      <span className="text-xs text-slate-400">5 modul kreatif terintegrasi dalam satu workspace</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      {(Object.keys(MODULE_META) as StudioModuleId[]).map((mId) => {
                        const meta = MODULE_META[mId];
                        const Icon = meta.icon;
                        return (
                          <button
                            key={mId}
                            type="button"
                            onClick={() => createAndOpenProject(mId)}
                            className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-all hover:border-[#FF5364] hover:shadow-sm dark:border-slate-800 dark:bg-[#151C2C] cursor-pointer"
                          >
                            <div className="flex items-center justify-between">
                              <span
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-white"
                                style={{ backgroundColor: meta.accent }}
                              >
                                <Icon size={17} />
                              </span>
                              <Plus size={15} className="text-slate-300 group-hover:text-[#FF5364]" />
                            </div>
                            <div className="mt-3">
                              <div className="text-xs font-bold text-slate-900 dark:text-white">{meta.label}</div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                {meta.desc}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Projects Grid / List */}
                  <section>
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        {activeFolderId === "starred"
                          ? "Proyek Berbintang"
                          : activeFolderId === "all"
                            ? "Semua Proyek"
                            : folders.find((f) => f.id === activeFolderId)?.name || "Folder"}
                      </h2>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {filteredProjects.length} proyek
                      </span>
                    </div>

                    {filteredProjects.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#151C2C]">
                        <p className="text-sm font-bold text-slate-800 dark:text-white">Belum ada proyek di tampilan ini</p>
                        <p className="mt-1 text-xs text-slate-500">
                          Pilih salah satu modul di atas atau gunakan template siap pakai dari Template Center.
                        </p>
                        <button
                          type="button"
                          onClick={() => setHubSection("templates")}
                          className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 text-xs font-bold text-white dark:bg-[#FF5364] cursor-pointer"
                        >
                          <LayoutTemplate size={14} /> Jelajahi Template Center
                        </button>
                      </div>
                    ) : viewMode === "grid" ? (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {filteredProjects.map((p) => {
                          const meta = MODULE_META[p.module] || MODULE_META.graphic;
                          const Icon = meta.icon;
                          return (
                            <div
                              key={p.id}
                              onClick={() => openExistingProject(p.id)}
                              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all hover:border-[#FF5364] hover:shadow-md dark:border-slate-800 dark:bg-[#151C2C] cursor-pointer"
                            >
                              <div className="relative flex h-32 items-center justify-center bg-slate-100 dark:bg-[#0D121D]">
                                <div
                                  className="flex h-12 w-12 items-center justify-center rounded-xl text-white shadow-sm"
                                  style={{ backgroundColor: meta.accent }}
                                >
                                  <Icon size={22} />
                                </div>
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const next = !p.starred;
                                    await api.patch(`/asli-studio/projects/${p.id}`, { starred: next });
                                    setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, starred: next } : x)));
                                  }}
                                  className={`absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 shadow-xs dark:bg-slate-800 cursor-pointer ${
                                    p.starred ? "text-amber-500" : "text-slate-400 opacity-0 group-hover:opacity-100"
                                  }`}
                                >
                                  <Star size={13} fill={p.starred ? "currentColor" : "none"} />
                                </button>
                              </div>
                              <div className="flex items-center justify-between gap-2 p-3">
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-bold text-slate-900 dark:text-white">{p.name}</div>
                                  <div className="mt-0.5 text-[11px] text-slate-400">
                                    {meta.short} · {formatDateShort(p.updated_at)}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
                                  <button
                                    type="button"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      const { data } = await api.post(`/asli-studio/projects/${p.id}/duplicate`);
                                      setProjects((prev) => [data, ...prev]);
                                      toast.success("Proyek diduplikasi.");
                                    }}
                                    className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    title="Duplikat"
                                  >
                                    <Copy size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      await api.delete(`/asli-studio/projects/${p.id}`);
                                      setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, trashed: true } : x)));
                                      toast.success("Proyek dipindahkan ke Sampah.");
                                    }}
                                    className="flex h-7 w-7 items-center justify-center rounded-md text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                    title="Pindah ke Sampah"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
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

              {/* SECTION 2: TEMPLATE CENTER (ALL 5 MODULES) */}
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
                      Identitas warna, logo, dan tipografi bersama yang otomatis tersedia di semua editor ASLI Studio.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#151C2C]">
                    <div className="flex items-center justify-between">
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
        </div>
      )}
    </div>
  );
}
