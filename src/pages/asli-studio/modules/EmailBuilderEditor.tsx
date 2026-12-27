import React, { useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  GripVertical,
  Heading,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Link2,
  Mail,
  Menu,
  Minus,
  Monitor,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Share2,
  Smartphone,
  Space,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
  Youtube,
  AlertTriangle,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { fileUrl } from "../../../lib/api";
import { AppSelect } from "../../../components/ui/select";
import StudioColorPicker from "../components/StudioColorPicker";

function resolveEmailImgSrc(raw?: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  if (/^(https?:\/\/|data:image\/|blob:)/i.test(s)) return s;
  return fileUrl(s);
}

function EmailImg({
  src,
  alt,
  className,
  style,
}: {
  src?: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const resolved = resolveEmailImgSrc(src);
  const [failed, setFailed] = useState(false);
  const prevSrcRef = useRef(resolved);
  if (prevSrcRef.current !== resolved) {
    prevSrcRef.current = resolved;
    if (failed) setFailed(false);
  }
  if (!resolved || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center text-[11px] text-slate-500 ${className || ""}`}
        style={style}
      >
        <ImageIcon size={16} className="opacity-55" />
        <span>{alt || "Gambar tidak dapat dimuat"}</span>
      </div>
    );
  }
  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      style={style}
    />
  );
}
import type {
  BrandKit,
  EmailAlign,
  EmailBlock,
  EmailBlockType,
  EmailBuilderData,
  EmailButtonRadius,
  EmailFontStack,
  EmailYouTubeFrame,
  EmailYouTubePlayStyle,
  StudioAsset,
  StudioTemplate,
} from "../studioTypes";
import {
  compileEmailToHtml,
  EMAIL_FONT_STACKS,
  isValidEmailLink,
  parseYouTubeUrl,
  validateEmailDocument,
} from "../email/emailCompiler";
import {
  cloneEmailData,
  createBlankEmailData,
  createEmailBlock,
  DEFAULT_EMAIL_THEME,
  EMAIL_BLOCK_CATALOG,
  EMAIL_TEMPLATE_CATEGORIES,
  EMAIL_TEMPLATE_PRESETS,
  EMAIL_VIDEO_THUMB_DEMO,
  makeEmailBlockId,
  type EmailTemplateCategory,
  type EmailTemplatePreset,
} from "../email/emailTemplates";

export interface EmailBuilderEditorProps {
  data: EmailBuilderData;
  onChange: (next: EmailBuilderData) => void;
  brandKit?: BrandKit | null;
  assets: StudioAsset[];
  onUploadAsset: (file: File, category?: string) => Promise<StudioAsset | null>;
  projectName: string;
  onRenameProject?: (name: string) => void;
  savingState?: "saved" | "saving" | "dirty";
  onExportLogged?: (format: string, detail: string) => void;
  exportModalOpen: boolean;
  onOpenExportModal: () => void;
  onCloseExportModal: () => void;
  zoom?: number;
  onZoomChange?: (z: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSaveNow?: () => void;
  onSaveSnapshot?: () => void;
  onSaveAsTemplate?: () => void;
  customTemplates?: StudioTemplate[];
  onDeleteTemplate?: (id: string) => void;
  onBackToConsole?: () => void;
  headerRightSlot?: React.ReactNode;
}

const INPUT_CLS =
  "h-8 w-full rounded-lg border border-border bg-surface2 px-2.5 text-xs font-medium text-ink outline-none transition-colors focus:border-brand tabular-nums placeholder:text-sub/70";
const TEXTAREA_CLS =
  "w-full rounded-lg border border-border bg-surface2 px-2.5 py-2 text-xs font-medium text-ink outline-none transition-colors focus:border-brand placeholder:text-sub/70 resize-y leading-relaxed";
const LABEL_CLS = "mb-1 block text-[11px] font-semibold text-sub";

const BLOCK_ICONS: Record<EmailBlockType, React.ComponentType<{ size?: number; className?: string }>> = {
  header: Mail,
  hero: LayoutTemplate,
  heading: Heading,
  text: Type,
  image: ImageIcon,
  youtube: Youtube,
  button: MousePointerClick,
  columns: Columns2,
  callout: Sparkles,
  divider: Minus,
  spacer: Space,
  social: Share2,
  footer: Layers,
};

function normalizeEmailData(raw: any): EmailBuilderData {
  if (raw && typeof raw === "object" && Array.isArray(raw.blocks) && raw.theme) {
    return {
      subject: typeof raw.subject === "string" ? raw.subject : "",
      preheader: typeof raw.preheader === "string" ? raw.preheader : "",
      theme: { ...DEFAULT_EMAIL_THEME, ...raw.theme },
      blocks: raw.blocks,
    };
  }
  return createBlankEmailData();
}

function ColorRow({
  label,
  value,
  onChange,
  brandColors,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  brandColors: string[];
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface2 px-2.5 py-1.5">
      <span className="truncate text-xs font-medium text-ink">{label}</span>
      <div className="flex items-center gap-2 shrink-0">
        <span className="font-mono text-[10px] text-sub uppercase tabular-nums">{value}</span>
        <StudioColorPicker
          value={value}
          onChange={onChange}
          brandColors={brandColors}
          size="sm"
          title={label}
        />
      </div>
    </div>
  );
}

function AlignToggle({ value, onChange }: { value: EmailAlign; onChange: (a: EmailAlign) => void }) {
  const opts: Array<{ id: EmailAlign; icon: React.ComponentType<{ size?: number }>; label: string }> = [
    { id: "left", icon: AlignLeft, label: "Kiri" },
    { id: "center", icon: AlignCenter, label: "Tengah" },
    { id: "right", icon: AlignRight, label: "Kanan" },
  ];
  return (
    <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface2 p-0.5">
      {opts.map((o) => {
        const Icon = o.icon;
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            title={o.label}
            className={`flex h-7 items-center justify-center rounded-md text-xs transition-colors cursor-pointer ${
              active ? "bg-surface text-brand shadow-xs" : "text-sub hover:text-ink"
            }`}
          >
            <Icon size={13} />
          </button>
        );
      })}
    </div>
  );
}

function NumberSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "px",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (n: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold text-sub">{label}</span>
        <span className="rounded-md border border-border bg-surface2 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink tabular-nums">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-border accent-[#FF5364]"
      />
    </div>
  );
}

function YouTubeThumbPreview({
  videoId,
  customThumbnailUrl,
  title,
  duration,
  playStyle,
  frameStyle,
  caption,
  showPlayOverlay = true,
  showWatchLink,
  watchLinkLabel,
  accentColor,
  textColor,
  mutedColor,
  borderColor,
}: {
  videoId: string;
  customThumbnailUrl?: string;
  title: string;
  duration?: string;
  playStyle: EmailYouTubePlayStyle;
  frameStyle: EmailYouTubeFrame;
  caption?: string;
  showPlayOverlay?: boolean;
  showWatchLink: boolean;
  watchLinkLabel: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
}) {
  const [thumbStage, setThumbStage] = useState<"max" | "hq" | "fallback">("max");
  const prevIdRef = useRef(videoId);
  if (prevIdRef.current !== videoId) {
    prevIdRef.current = videoId;
    if (thumbStage !== "max") setThumbStage("max");
  }

  const resolvedSrc = customThumbnailUrl
    ? resolveEmailImgSrc(customThumbnailUrl)
    : videoId
      ? thumbStage === "max"
        ? `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`
        : thumbStage === "hq"
          ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
          : EMAIL_VIDEO_THUMB_DEMO
      : EMAIL_VIDEO_THUMB_DEMO;

  const playBoxClass =
    playStyle === "dark-solid"
      ? "h-14 w-14 rounded-full bg-slate-900/85 border-2 border-white/95"
      : playStyle === "minimal-ring"
        ? "h-14 w-14 rounded-full bg-slate-950/35 border-[2.5px] border-white"
        : "h-[46px] w-[66px] rounded-[14px] bg-[#FF0000] border-2 border-white/90";

  if (!showPlayOverlay) {
    return (
      <div className="w-full">
        <div
          className={`overflow-hidden ${
            frameStyle === "clean" ? "" : "rounded-xl border"
          }`}
          style={frameStyle === "card" ? { borderColor } : undefined}
        >
          <img
            src={resolvedSrc}
            alt={title || "YouTube Thumbnail"}
            referrerPolicy="no-referrer"
            onError={() => {
              if (!customThumbnailUrl && videoId) {
                if (thumbStage === "max") setThumbStage("hq");
                else if (thumbStage === "hq") setThumbStage("fallback");
              }
            }}
            className="block h-auto w-full object-cover"
          />
        </div>
        {showWatchLink && watchLinkLabel && (
          <div className="mt-2 text-left text-[13px] font-bold" style={{ color: accentColor }}>
            {watchLinkLabel}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full">
      <div
        className={`overflow-hidden ${
          frameStyle === "clean"
            ? "rounded-xl"
            : frameStyle === "browser"
              ? "rounded-xl border border-slate-800/80"
              : "rounded-xl border"
        }`}
        style={frameStyle === "card" ? { borderColor } : undefined}
      >
        {frameStyle === "browser" && (
          <div className="flex items-center gap-2 bg-slate-900 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </div>
            <span className="truncate font-mono text-[10px] text-slate-400">
              youtube.com/watch?v={videoId || "demo-video"}
            </span>
          </div>
        )}
        <div className="relative aspect-video w-full bg-slate-900">
          <img
            src={resolvedSrc}
            alt={title || "YouTube Thumbnail"}
            referrerPolicy="no-referrer"
            onError={() => {
              if (!customThumbnailUrl && videoId) {
                if (thumbStage === "max") setThumbStage("hq");
                else if (thumbStage === "hq") setThumbStage("fallback");
              }
            }}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5">
            <div className={`flex items-center justify-center shadow-lg transition-transform duration-150 ${playBoxClass}`}>
              <Play size={22} className="translate-x-0.5 fill-white text-white" />
            </div>
            {duration?.trim() && (
              <span className="rounded-full bg-slate-950/80 px-2.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                {duration}
              </span>
            )}
          </div>
        </div>
        {frameStyle === "card" && (
          <div className="bg-slate-50 px-4 py-3 text-left">
            <div className="text-[13px] font-bold leading-snug" style={{ color: textColor }}>
              {title || "Tonton Video"}
            </div>
            {caption && (
              <div className="mt-1 text-[11px] leading-relaxed" style={{ color: mutedColor }}>
                {caption}
              </div>
            )}
          </div>
        )}
      </div>
      {frameStyle !== "card" && (title || caption) && (
        <div className="mt-2.5 text-left">
          {title && (
            <div className="text-[13px] font-bold leading-snug" style={{ color: textColor }}>
              {title}
            </div>
          )}
          {caption && (
            <div className="mt-0.5 text-[11px] leading-relaxed" style={{ color: mutedColor }}>
              {caption}
            </div>
          )}
        </div>
      )}
      {showWatchLink && (
        <div className="mt-2 text-left text-[12px] font-bold" style={{ color: accentColor }}>
          {watchLinkLabel || "Tonton Video di YouTube →"}
        </div>
      )}
    </div>
  );
}

export default function EmailBuilderEditor({
  data: rawData,
  onChange,
  brandKit,
  assets,
  onUploadAsset,
  projectName,
  onRenameProject,
  savingState = "saved",
  onExportLogged,
  exportModalOpen,
  onOpenExportModal,
  onCloseExportModal,
  zoom = 1,
  onZoomChange,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  onSaveNow,
  onSaveSnapshot,
  onSaveAsTemplate,
  customTemplates = [],
  onDeleteTemplate,
  onBackToConsole,
  headerRightSlot,
}: EmailBuilderEditorProps) {
  const email = useMemo(() => normalizeEmailData(rawData), [rawData]);
  const [titleDraft, setTitleDraft] = useState(projectName);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewportMode, setViewportMode] = useState<"desktop" | "mobile">("desktop");
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<"blocks" | "templates" | "assets">("blocks");
  const [rightTab, setRightTab] = useState<"block" | "theme" | "settings">("block");
  const [searchQuery, setSearchQuery] = useState("");
  const [tplCategory, setTplCategory] = useState<"Semua" | EmailTemplateCategory>("Semua");
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(email.blocks[0]?.id ?? null);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [draggedBlockType, setDraggedBlockType] = useState<EmailBlockType | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const [pendingTemplate, setPendingTemplate] = useState<EmailTemplatePreset | null>(null);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [ytInputDraft, setYtInputDraft] = useState<string>("");
  const lastTitlePropRef = useRef(projectName);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  if (lastTitlePropRef.current !== projectName) {
    lastTitlePropRef.current = projectName;
    setTitleDraft(projectName);
  }

  const brandColors = useMemo(() => {
    const base = (brandKit?.colors || []).map((c) => c.hex).filter(Boolean);
    return base.length > 0 ? base : ["#FF5364", "#2563EB", "#0F172A", "#10B981", "#F59E0B", "#FFFFFF"];
  }, [brandKit]);

  const selectedBlock = useMemo(
    () => email.blocks.find((b) => b.id === selectedBlockId) || null,
    [email.blocks, selectedBlockId]
  );

  // Sync YouTube input draft when switching selected block
  const lastSelectedIdRef = useRef<string | null>(null);
  if (lastSelectedIdRef.current !== selectedBlockId) {
    lastSelectedIdRef.current = selectedBlockId;
    if (selectedBlock?.type === "youtube") {
      setYtInputDraft(selectedBlock.youtubeUrl || "");
    } else {
      setYtInputDraft("");
    }
  }

  const compiledHtml = useMemo(() => compileEmailToHtml(email), [email]);
  const htmlSizeKb = useMemo(() => (new Blob([compiledHtml]).size / 1024).toFixed(1), [compiledHtml]);
  const validationIssues = useMemo(() => validateEmailDocument(email), [email]);

  const imageAssets = useMemo(
    () => assets.filter((a) => a.type === "image" || a.type === "vector"),
    [assets]
  );

  const filteredBlocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return EMAIL_BLOCK_CATALOG;
    return EMAIL_BLOCK_CATALOG.filter(
      (b) =>
        b.label.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.group.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const allAvailableTemplates = useMemo<Array<EmailTemplatePreset & { isCustom?: boolean }>>(() => {
    const mappedCustom = customTemplates
      .filter((t) => t.data && typeof t.data === "object" && Array.isArray(t.data.blocks))
      .map((t) => ({
        id: t.id,
        name: t.name,
        category: (EMAIL_TEMPLATE_CATEGORIES.includes(t.category as EmailTemplateCategory)
          ? t.category
          : "Newsletter") as EmailTemplateCategory,
        description: t.description || "Template email kustom tersimpan",
        accent: t.accent || "#FF5364",
        data: normalizeEmailData(t.data),
        isCustom: true,
      }));
    return [...mappedCustom, ...EMAIL_TEMPLATE_PRESETS];
  }, [customTemplates]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAvailableTemplates.filter((t) => {
      if (tplCategory !== "Semua" && t.category !== tplCategory) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [allAvailableTemplates, searchQuery, tplCategory]);

  const updateBlock = (id: string, patch: Partial<EmailBlock>) => {
    onChange({
      ...email,
      blocks: email.blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as EmailBlock) : b)),
    });
  };

  const insertBlock = (type: EmailBlockType, atIndex?: number) => {
    const next = createEmailBlock(type, email.theme);
    const list = [...email.blocks];
    const target =
      typeof atIndex === "number"
        ? Math.max(0, Math.min(list.length, atIndex))
        : selectedBlockId
          ? Math.max(0, list.findIndex((b) => b.id === selectedBlockId) + 1)
          : list.length;
    list.splice(target, 0, next);
    onChange({ ...email, blocks: list });
    setSelectedBlockId(next.id);
    setRightTab("block");
    setRightPanelOpen(true);
  };

  const moveBlock = (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= email.blocks.length) return;
    const list = [...email.blocks];
    const [item] = list.splice(index, 1);
    list.splice(nextIdx, 0, item);
    onChange({ ...email, blocks: list });
  };

  const duplicateBlock = (index: number) => {
    const orig = email.blocks[index];
    if (!orig) return;
    const copy: EmailBlock = { ...JSON.parse(JSON.stringify(orig)), id: makeEmailBlockId(orig.type) };
    const list = [...email.blocks];
    list.splice(index + 1, 0, copy);
    onChange({ ...email, blocks: list });
    setSelectedBlockId(copy.id);
  };

  const deleteBlock = (index: number) => {
    const target = email.blocks[index];
    if (!target) return;
    const list = email.blocks.filter((_, i) => i !== index);
    onChange({ ...email, blocks: list });
    if (selectedBlockId === target.id) {
      setSelectedBlockId(list[Math.min(index, list.length - 1)]?.id ?? null);
    }
  };

  const applyTemplate = (tpl: EmailTemplatePreset, force = false) => {
    if (!force && email.blocks.length > 0) {
      setPendingTemplate(tpl);
      return;
    }
    const cloned = cloneEmailData(tpl.data);
    onChange(cloned);
    setSelectedBlockId(cloned.blocks[0]?.id ?? null);
    setRightTab("block");
    setPendingTemplate(null);
    toast.success(`Template "${tpl.name}" dimuat`);
  };

  const handleCopyHtml = async () => {
    try {
      await navigator.clipboard.writeText(compiledHtml);
      setCopiedHtml(true);
      onExportLogged?.("HTML_COPY", `${(compiledHtml.length / 1024).toFixed(1)} KB disalin ke clipboard`);
      toast.success("Kode HTML email disalin ke clipboard");
      setTimeout(() => setCopiedHtml(false), 2000);
    } catch {
      toast.error("Gagal menyalin otomatis. Pilih teks kode lalu salin manual.");
    }
  };

  const handleDownloadHtml = () => {
    const safeName =
      (projectName || "email-campaign")
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .replace(/^-|-$/g, "") || "email-campaign";
    const blob = new Blob([compiledHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onExportLogged?.("HTML", `${safeName}.html (${(compiledHtml.length / 1024).toFixed(1)} KB)`);
    toast.success(`File ${safeName}.html diunduh`);
  };

  const handleUploadImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setUploadingAsset(true);
    try {
      const asset = await onUploadAsset(f, "email");
      if (asset?.url) {
        applyAssetToSelection(asset.url, asset.name);
      }
    } finally {
      setUploadingAsset(false);
    }
  };

  const applyAssetToSelection = (url: string, alt = "Gambar email") => {
    if (selectedBlock?.type === "image") {
      updateBlock(selectedBlock.id, { src: url, alt: selectedBlock.alt || alt });
      toast.success("Gambar diterapkan ke blok terpilih");
    } else if (selectedBlock?.type === "hero") {
      updateBlock(selectedBlock.id, { imageUrl: url, imageAlt: selectedBlock.imageAlt || alt });
      toast.success("Gambar hero diperbarui");
    } else if (selectedBlock?.type === "header") {
      updateBlock(selectedBlock.id, { logoUrl: url });
      toast.success("Logo header diperbarui");
    } else if (selectedBlock?.type === "youtube") {
      updateBlock(selectedBlock.id, { customThumbnailUrl: url });
      toast.success("Thumbnail kustom YouTube diperbarui");
    } else {
      const next: EmailBlock = {
        ...createEmailBlock("image", email.theme),
        src: url,
        alt,
      } as EmailBlock;
      onChange({ ...email, blocks: [...email.blocks, next] });
      setSelectedBlockId(next.id);
      setRightTab("block");
      toast.success("Blok gambar ditambahkan");
    }
  };

  const handleYouTubeUrlChange = (blockId: string, raw: string) => {
    setYtInputDraft(raw);
    const parsed = parseYouTubeUrl(raw);
    if (parsed) {
      updateBlock(blockId, {
        youtubeUrl: parsed.watchUrl,
        videoId: parsed.videoId,
        customThumbnailUrl: "",
      });
    } else {
      updateBlock(blockId, {
        youtubeUrl: raw,
        videoId: "",
      });
    }
  };

  const handleSetZoom = (next: number) => {
    const clamped = Math.max(0.5, Math.min(1.5, Math.round(next * 100) / 100));
    onZoomChange?.(clamped);
  };

  const paperWidth = viewportMode === "mobile" ? 375 : email.theme.contentWidth;
  const fontCss = EMAIL_FONT_STACKS[email.theme.fontStack]?.css || EMAIL_FONT_STACKS.sans.css;

  const leftPadClass = leftDrawerOpen ? "lg:pl-[308px]" : "lg:pl-6";
  const rightPadClass = rightPanelOpen ? "lg:pr-[328px]" : "lg:pr-6";

  const ytParsedDraft =
    selectedBlock?.type === "youtube" ? parseYouTubeUrl(ytInputDraft || selectedBlock.youtubeUrl) : null;

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden bg-background text-ink select-none"
      onClick={() => {
        if (menuOpen) setMenuOpen(false);
      }}
    >
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUploadImageFile}
      />

      {/* =================================================================== */}
      {/* DOCKED FULL-WIDTH TOP BAR (Consistent with aslistudio Hub)          */}
      {/* =================================================================== */}
      <header className="relative z-40 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4">
        {/* Left Zone: Back, Menu, Title, Save State */}
        <div className="flex min-w-0 items-center gap-2">
          {onBackToConsole && (
            <button
              type="button"
              onClick={onBackToConsole}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface2 px-3 text-xs font-semibold text-ink transition-colors hover:border-brand/50 hover:text-brand cursor-pointer whitespace-nowrap"
              title="Kembali ke Beranda aslistudio"
            >
              <Home size={14} />
              <span className="hidden sm:inline">Beranda</span>
            </button>
          )}

          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                menuOpen ? "bg-surface2 text-ink" : "text-sub hover:bg-surface2 hover:text-ink"
              }`}
              title="Menu File & Email"
            >
              <Menu size={16} />
            </button>
            {menuOpen && (
              <div className="absolute left-0 top-11 z-50 w-56 rounded-xl border border-border bg-surface p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    onSaveNow?.();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Save size={13} className="text-sub" /> Simpan Sekarang
                  </span>
                  <span className="font-mono text-[10px] text-sub">Ctrl+S</span>
                </button>
                {onSaveSnapshot && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveSnapshot();
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <Layers size={13} className="text-sub" /> Simpan Versi Snapshot
                  </button>
                )}
                {onSaveAsTemplate && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveAsTemplate();
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <LayoutTemplate size={13} className="text-sub" /> Simpan Sebagai Template
                  </button>
                )}
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  onClick={() => {
                    setLeftDrawerOpen((v) => !v);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                >
                  <span>Panel Blok & Template</span>
                  {leftDrawerOpen && <Check size={13} className="text-[#FF5364]" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRightPanelOpen((v) => !v);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                >
                  <span>Panel Inspector</span>
                  {rightPanelOpen && <Check size={13} className="text-[#FF5364]" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSetZoom(1);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface2 cursor-pointer"
                >
                  <span>Reset Zoom Kanvas</span>
                  <RotateCcw size={13} className="text-sub" />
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
            className="h-8 min-w-[100px] max-w-[200px] rounded-lg bg-transparent px-2 text-xs font-semibold text-ink outline-none transition-colors hover:bg-surface2 focus:bg-surface2 focus:ring-1 focus:ring-brand truncate"
            title="Ubah nama project email"
          />

          <span className="hidden md:inline-block shrink-0 text-[11px] font-medium text-sub whitespace-nowrap">
            {savingState === "saving"
              ? "Menyimpan..."
              : savingState === "dirty"
                ? "Belum tersimpan"
                : "Tersimpan"}
          </span>
        </div>

        {/* Center Zone: Viewport Switcher (Desktop 600px / Mobile 375px) */}
        <div className="hidden sm:flex items-center gap-1 rounded-xl border border-border bg-surface2 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewportMode("desktop")}
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewportMode === "desktop" ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
            }`}
          >
            <Monitor size={13} />
            Desktop
            <span className="font-mono text-[10px] text-sub tabular-nums">{email.theme.contentWidth}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewportMode("mobile")}
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewportMode === "mobile" ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
            }`}
          >
            <Smartphone size={13} />
            Mobile
            <span className="font-mono text-[10px] text-sub tabular-nums">375</span>
          </button>
        </div>

        {/* Right Zone: Undo/Redo, Switcher, Export HTML */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-sub transition-colors hover:bg-surface2 hover:text-ink disabled:opacity-35 cursor-pointer"
              title="Undo"
            >
              <Undo2 size={15} />
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-sub transition-colors hover:bg-surface2 hover:text-ink disabled:opacity-35 cursor-pointer"
              title="Redo"
            >
              <Redo2 size={15} />
            </button>
          )}
          {headerRightSlot}
          <button
            type="button"
            onClick={onOpenExportModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#FF5364] px-3.5 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Code2 size={14} />
            Export HTML
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {/* =================================================================== */}
      {/* FLOATING LEFT DRAWER (Blok · Template · Aset Studio)                */}
      {/* =================================================================== */}
      {leftDrawerOpen && (
        <aside className="absolute bottom-4 left-4 top-4 z-30 flex w-[280px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <div className="text-xs font-bold text-ink">Blok & Template</div>
              <div className="text-[10px] text-sub">Email Builder · {email.blocks.length} blok</div>
            </div>
            <button
              type="button"
              onClick={() => setLeftDrawerOpen(false)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              title="Tutup panel kiri"
            >
              <PanelLeftClose size={14} />
            </button>
          </div>

          {/* Segmented Tabs */}
          <div className="px-3 pt-3">
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface2 p-1">
              {(
                [
                  { id: "blocks", label: "Blok" },
                  { id: "templates", label: "Template" },
                  { id: "assets", label: "Aset" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLeftTab(t.id)}
                  className={`h-7 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    leftTab === t.id ? "bg-[#FF5364] text-white shadow-xs" : "text-sub hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Search input for Blok & Template */}
          {leftTab !== "assets" && (
            <div className="px-3 pt-2.5">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={leftTab === "blocks" ? "Cari blok email..." : "Cari template email..."}
                  className="h-9 w-full rounded-xl border border-border bg-surface2 pl-9 pr-8 text-xs text-ink outline-none focus:border-brand placeholder:text-sub/70"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sub hover:text-ink cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto px-3 pb-8 pt-3">
            {leftTab === "blocks" && (
              <div className="space-y-4">
                {(["Struktur", "Konten", "Media & Aksi"] as const).map((group) => {
                  const items = filteredBlocks.filter((b) => b.group === group);
                  if (items.length === 0) return null;
                  return (
                    <div key={group}>
                      <div className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-sub">
                        {group}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {items.map((item) => {
                          const Icon = BLOCK_ICONS[item.type];
                          return (
                            <button
                              key={item.type}
                              type="button"
                              draggable
                              onDragStart={(e) => {
                                setDraggedBlockType(item.type);
                                setDraggedIdx(null);
                                e.dataTransfer.effectAllowed = "copy";
                              }}
                              onDragEnd={() => {
                                setDraggedBlockType(null);
                                setDropTargetIdx(null);
                              }}
                              onClick={() => insertBlock(item.type)}
                              className="group flex flex-col items-start gap-1.5 rounded-xl border border-border bg-surface2/60 p-2.5 text-left transition-colors hover:border-[#FF5364]/60 hover:bg-surface2 cursor-pointer"
                            >
                              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface text-ink transition-colors group-hover:bg-[#FF5364] group-hover:text-white">
                                <Icon size={14} />
                              </div>
                              <div>
                                <div className="text-[11px] font-bold leading-tight text-ink">
                                  {item.label}
                                </div>
                                <div className="mt-0.5 text-[10px] leading-tight text-sub">
                                  {item.description}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {filteredBlocks.length === 0 && (
                  <div className="py-8 text-center text-xs text-sub">Blok tidak ditemukan.</div>
                )}
              </div>
            )}

            {leftTab === "templates" && (
              <div className="space-y-3">
                {onSaveAsTemplate && (
                  <button
                    type="button"
                    onClick={onSaveAsTemplate}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand/60 bg-surface2 text-xs font-semibold text-ink transition-colors hover:bg-brand/10 cursor-pointer"
                  >
                    <Plus size={14} className="text-brand" />
                    Simpan Desain Ini Jadi Template
                  </button>
                )}

                {allAvailableTemplates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(["Semua", ...EMAIL_TEMPLATE_CATEGORIES] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setTplCategory(cat)}
                        className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          tplCategory === cat
                            ? "bg-[#FF5364] text-white"
                            : "border border-border bg-surface2 text-sub hover:text-ink"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5 pb-2">
                  {filteredTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      onClick={() => applyTemplate(tpl)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          applyTemplate(tpl);
                        }
                      }}
                      className="group relative w-full overflow-hidden rounded-xl border border-border bg-surface2/50 text-left transition-colors hover:border-[#FF5364]/60 cursor-pointer"
                    >
                      <div className="flex h-16 items-end justify-between px-3 py-2.5" style={{ backgroundColor: tpl.accent }}>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-white/85">
                          {tpl.isCustom ? "Kustom" : tpl.category}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-white/90 tabular-nums">
                          {tpl.data.blocks.length} blok
                        </span>
                      </div>
                      {tpl.isCustom && onDeleteTemplate && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteTemplate(tpl.id);
                          }}
                          title="Hapus template"
                          className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-white/90 opacity-0 backdrop-blur-sm transition-opacity hover:bg-red-500 group-hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                      <div className="px-3 py-2.5">
                        <div className="text-xs font-bold text-ink leading-tight">{tpl.name}</div>
                        <div className="mt-1 text-[10px] leading-snug text-sub">{tpl.description}</div>
                      </div>
                    </div>
                  ))}
                  {filteredTemplates.length === 0 && (
                    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-surface2/40 px-4 py-8 text-center">
                      <LayoutTemplate size={22} className="text-sub/60" />
                      <div className="text-xs font-semibold text-ink">
                        {allAvailableTemplates.length === 0
                          ? "Belum ada template tersimpan"
                          : "Template tidak ditemukan"}
                      </div>
                      <div className="text-[11px] leading-relaxed text-sub">
                        {allAvailableTemplates.length === 0
                          ? "Susun blok email kamu lalu klik tombol di atas untuk menyimpannya sebagai template."
                          : "Coba ubah kata kunci pencarian atau pilih kategori lain."}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {leftTab === "assets" && (
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={uploadingAsset}
                  onClick={() => uploadInputRef.current?.click()}
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand/60 bg-surface2 text-xs font-semibold text-ink transition-colors hover:bg-brand/10 cursor-pointer disabled:opacity-50"
                >
                  <Upload size={14} className="text-brand" />
                  {uploadingAsset ? "Mengunggah..." : "Unggah Gambar Baru"}
                </button>
                <div className="rounded-lg border border-border bg-surface2/60 px-2.5 py-2 text-[10px] leading-relaxed text-sub">
                  Pilih gambar untuk diterapkan ke blok Gambar, Hero, Header, atau Thumbnail YouTube. Untuk pengiriman ke Mailchimp/Brevo, gunakan URL <span className="font-mono">https://</span> publik.
                </div>
                {imageAssets.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-8 text-center text-xs text-sub">
                    <FolderOpen size={20} className="opacity-50" />
                    Belum ada aset gambar di Studio.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {imageAssets.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => applyAssetToSelection(a.url, a.name)}
                        className="group overflow-hidden rounded-xl border border-border bg-surface2 text-left transition-colors hover:border-[#FF5364]/60 cursor-pointer"
                      >
                        <div className="aspect-video w-full overflow-hidden bg-surface">
                          <EmailImg
                            src={a.url}
                            alt={a.name}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="truncate px-2 py-1.5 text-[10px] font-medium text-ink">
                          {a.name}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* =================================================================== */}
      {/* FULL-BLEED EMAIL CANVAS (Centered 600px / 375px Sheet)              */}
      {/* =================================================================== */}
      <main
        className={`flex-1 overflow-auto pb-28 pt-4 transition-all duration-150 ${leftPadClass} ${rightPadClass}`}
        style={{
          backgroundImage:
            "radial-gradient(color-mix(in srgb, var(--ink) 10%, transparent) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSelectedBlockId(null);
        }}
      >
        <div className="mx-auto flex min-h-full w-full flex-col items-center justify-start px-4 py-4">
          {/* Email Inbox Preview Header Strip */}
          <div
            className="mb-3 flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2 shadow-sm transition-all duration-150"
            style={{ maxWidth: `${Math.round(paperWidth * zoom)}px` }}
          >
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold text-ink">
                {email.subject || "Subject email belum diisi"}
              </div>
              <div className="truncate text-[10px] text-sub">
                {email.preheader || "Preheader akan tampil sebagai cuplikan di kotak masuk"}
              </div>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-sub tabular-nums">
              {viewportMode === "mobile" ? "375px" : `${email.theme.contentWidth}px`}
            </span>
          </div>

          {/* Scaled Email Paper Wrapper */}
          <div
            className="origin-top transition-transform duration-150"
            style={{
              width: `${paperWidth}px`,
              transform: `scale(${zoom})`,
              marginBottom: zoom > 1 ? `${Math.round((zoom - 1) * 600)}px` : undefined,
            }}
          >
            <div
              className="rounded-2xl p-5 transition-colors duration-150"
              style={{ backgroundColor: email.theme.outerBg }}
            >
              <div
                className="mx-auto overflow-hidden border shadow-md"
                style={{
                  backgroundColor: email.theme.paperBg,
                  borderColor: email.theme.borderColor,
                  borderRadius: `${email.theme.cardRadius}px`,
                  fontFamily: fontCss,
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedBlockType && email.blocks.length === 0) {
                    insertBlock(draggedBlockType, 0);
                    setDraggedBlockType(null);
                    setDropTargetIdx(null);
                  }
                }}
              >
                {email.blocks.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                    <Mail size={28} className="text-slate-400" />
                    <div className="text-sm font-bold text-slate-800">Kanvas email masih kosong</div>
                    <div className="max-w-xs text-xs text-slate-500">
                      Tambahkan blok dari panel kiri atau pilih salah satu template siap pakai.
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => insertBlock("hero", 0)}
                        className="rounded-xl bg-[#FF5364] px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                      >
                        Tambah Hero Banner
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLeftDrawerOpen(true);
                          setLeftTab("templates");
                        }}
                        className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Pilih Template
                      </button>
                    </div>
                  </div>
                ) : (
                  email.blocks.map((block, index) => {
                    const isSelected = block.id === selectedBlockId;
                    const showDropBefore = dropTargetIdx === index;
                    const isFirst = index === 0;
                    const isLast = index === email.blocks.length - 1;
                    const innerRadius = Math.max(0, (Number(email.theme.cardRadius) || 0) - 1);
                    const blockRadiusStyle: React.CSSProperties = {
                      borderTopLeftRadius: isFirst ? `${innerRadius}px` : 0,
                      borderTopRightRadius: isFirst ? `${innerRadius}px` : 0,
                      borderBottomLeftRadius: isLast ? `${innerRadius}px` : 0,
                      borderBottomRightRadius: isLast ? `${innerRadius}px` : 0,
                    };

                    return (
                      <div
                        key={block.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedIdx(index);
                          setDraggedBlockType(null);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => {
                          setDraggedIdx(null);
                          setDraggedBlockType(null);
                          setDropTargetIdx(null);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const before = e.clientY - rect.top < rect.height / 2;
                          setDropTargetIdx(before ? index : index + 1);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const before = e.clientY - rect.top < rect.height / 2;
                          const targetPos = before ? index : index + 1;
                          if (draggedBlockType) {
                            insertBlock(draggedBlockType, targetPos);
                          } else if (draggedIdx !== null && draggedIdx !== index) {
                            const list = [...email.blocks];
                            const [moved] = list.splice(draggedIdx, 1);
                            const insertAt = draggedIdx < targetPos ? targetPos - 1 : targetPos;
                            list.splice(insertAt, 0, moved);
                            onChange({ ...email, blocks: list });
                          }
                          setDraggedIdx(null);
                          setDraggedBlockType(null);
                          setDropTargetIdx(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedBlockId(block.id);
                          setRightTab("block");
                          setRightPanelOpen(true);
                        }}
                        style={blockRadiusStyle}
                        className="group relative cursor-pointer"
                      >
                        <div
                          aria-hidden="true"
                          style={blockRadiusStyle}
                          className={`pointer-events-none absolute inset-0 z-20 transition-colors ${
                            isSelected
                              ? "border-2 border-[#FF5364]"
                              : "border border-transparent group-hover:border-[#FF5364]/45"
                          }`}
                        />
                        {showDropBefore && (
                          <div className="pointer-events-none absolute left-0 right-0 top-0 z-20 h-0.5 bg-[#FF5364]" />
                        )}

                        {/* External Top-Right Block Action Bar (only visible on active/hover) */}
                        {isSelected && (
                          <div
                            className="absolute right-2 top-2 z-30 flex items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5 shadow-lg"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span
                              className="flex h-6 w-6 cursor-grab items-center justify-center text-sub active:cursor-grabbing"
                              title="Seret untuk mengurutkan"
                            >
                              <GripVertical size={12} />
                            </span>
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => moveBlock(index, -1)}
                              className="flex h-6 w-6 items-center justify-center rounded text-sub hover:bg-surface2 hover:text-ink disabled:opacity-30 cursor-pointer"
                              title="Geser naik"
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={index === email.blocks.length - 1}
                              onClick={() => moveBlock(index, 1)}
                              className="flex h-6 w-6 items-center justify-center rounded text-sub hover:bg-surface2 hover:text-ink disabled:opacity-30 cursor-pointer"
                              title="Geser turun"
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateBlock(index)}
                              className="flex h-6 w-6 items-center justify-center rounded text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                              title="Duplikat blok"
                            >
                              <Copy size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteBlock(index)}
                              className="flex h-6 w-6 items-center justify-center rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                              title="Hapus blok"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}

                        <div
                          style={{
                            backgroundColor: block.bgColor || "transparent",
                            paddingTop: `${block.paddingTop ?? 20}px`,
                            paddingBottom: `${block.paddingBottom ?? 20}px`,
                            paddingLeft: `${viewportMode === "mobile" ? Math.min(20, block.paddingX ?? 20) : (block.paddingX ?? 32)}px`,
                            paddingRight: `${viewportMode === "mobile" ? Math.min(20, block.paddingX ?? 20) : (block.paddingX ?? 32)}px`,
                          }}
                        >
                          {block.type === "header" && (
                            <div
                              style={{
                                textAlign: block.align,
                                borderBottom: block.showBorderBottom ? `1px solid ${email.theme.borderColor}` : "none",
                                paddingBottom: block.showBorderBottom ? 12 : 0,
                              }}
                            >
                              {block.logoUrl ? (
                                <EmailImg
                                  src={block.logoUrl}
                                  alt={block.brandName}
                                  style={{ height: `${block.logoHeight ?? 32}px`, width: "auto", display: "inline-block" }}
                                />
                              ) : (
                                <div
                                  className="text-lg font-extrabold tracking-tight"
                                  style={{ color: block.textColor || email.theme.textColor }}
                                >
                                  {block.brandName}
                                </div>
                              )}
                              {block.tagline && (
                                <div className="mt-1 text-xs" style={{ color: email.theme.mutedColor }}>
                                  {block.tagline}
                                </div>
                              )}
                            </div>
                          )}

                          {block.type === "hero" && (
                            <div style={{ textAlign: block.align }}>
                              {block.imageUrl && (
                                <EmailImg
                                  src={block.imageUrl}
                                  alt={block.imageAlt || block.title}
                                  className="mb-5 w-full rounded-xl object-cover"
                                />
                              )}
                              {block.eyebrow && (
                                <div
                                  className="mb-2 text-[11px] font-bold uppercase tracking-wider"
                                  style={{ color: email.theme.accentColor }}
                                >
                                  {block.eyebrow}
                                </div>
                              )}
                              <h1
                                className={`font-extrabold leading-tight tracking-tight ${
                                  viewportMode === "mobile" ? "text-xl" : "text-[26px]"
                                }`}
                                style={{ color: block.titleColor || email.theme.textColor }}
                              >
                                {block.title}
                              </h1>
                              <p
                                className="mt-2.5 text-[14px] leading-relaxed whitespace-pre-line"
                                style={{ color: block.subtitleColor || email.theme.mutedColor }}
                              >
                                {block.subtitle}
                              </p>
                              {block.ctaLabel && (
                                <div className="mt-5">
                                  <span
                                    className="inline-block rounded-[10px] px-6 py-3 text-sm font-bold"
                                    style={{
                                      backgroundColor: block.ctaBgColor || email.theme.accentColor,
                                      color: block.ctaTextColor || "#FFFFFF",
                                    }}
                                  >
                                    {block.ctaLabel}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}

                          {block.type === "heading" && (
                            <h2
                              className="leading-snug whitespace-pre-line"
                              style={{
                                fontSize: `${block.size}px`,
                                fontWeight: block.fontWeight || 700,
                                fontStyle: block.italic ? "italic" : "normal",
                                textAlign: block.align,
                                color: block.color || email.theme.textColor,
                              }}
                            >
                              {block.text}
                            </h2>
                          )}

                          {block.type === "text" && (
                            <p
                              className="whitespace-pre-line"
                              style={{
                                fontSize: `${block.size}px`,
                                fontWeight: block.fontWeight || 400,
                                fontStyle: block.italic ? "italic" : "normal",
                                lineHeight: block.lineHeight,
                                textAlign: block.align,
                                color: block.color || email.theme.textColor,
                              }}
                            >
                              {block.text}
                            </p>
                          )}

                          {block.type === "image" && (
                            <div style={{ textAlign: block.align }}>
                              {block.src ? (
                                <EmailImg
                                  src={block.src}
                                  alt={block.alt}
                                  className={block.fullWidth ? "w-full" : "inline-block max-w-full"}
                                  style={{ borderRadius: `${block.radius}px` }}
                                />
                              ) : (
                                <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                                  Tempel URL gambar atau pilih dari Aset Studio
                                </div>
                              )}
                              {block.caption && (
                                <div className="mt-2 text-xs" style={{ color: email.theme.mutedColor }}>
                                  {block.caption}
                                </div>
                              )}
                            </div>
                          )}

                          {block.type === "youtube" && (
                            <YouTubeThumbPreview
                              videoId={block.videoId}
                              customThumbnailUrl={block.customThumbnailUrl}
                              title={block.title}
                              duration={block.duration}
                              playStyle={block.playStyle}
                              frameStyle={block.frameStyle}
                              caption={block.caption}
                              showPlayOverlay={block.showPlayOverlay ?? true}
                              showWatchLink={block.showWatchLink}
                              watchLinkLabel={block.watchLinkLabel}
                              accentColor={email.theme.accentColor}
                              textColor={email.theme.textColor}
                              mutedColor={email.theme.mutedColor}
                              borderColor={email.theme.borderColor}
                            />
                          )}

                          {block.type === "button" && (
                            <div style={{ textAlign: block.align }}>
                              <span
                                className={`${block.fullWidth ? "block w-full text-center" : "inline-block"} px-7 py-3 text-[15px] font-bold`}
                                style={{
                                  backgroundColor: block.buttonColor,
                                  color: block.textColor,
                                  borderRadius:
                                    block.radius === "pill" ? 999 : block.radius === "square" ? 4 : 10,
                                  border: block.borderColor ? `1.5px solid ${block.borderColor}` : undefined,
                                }}
                              >
                                {block.label || "Buka Tautan"}
                              </span>
                            </div>
                          )}

                          {block.type === "columns" && (
                            <div
                              className={`grid gap-3 ${viewportMode === "mobile" ? "grid-cols-1" : "grid-cols-2"}`}
                            >
                              {block.items.map((item) => (
                                <div
                                  key={item.id}
                                  className="rounded-xl border p-4 text-left"
                                  style={{
                                    backgroundColor: block.cardBg || "#F8FAFC",
                                    borderColor: block.borderColor || email.theme.borderColor,
                                  }}
                                >
                                  {item.imageUrl && (
                                    <EmailImg
                                      src={item.imageUrl}
                                      alt={item.title}
                                      className="mb-3 w-full rounded-lg object-cover"
                                    />
                                  )}
                                  {item.eyebrow && (
                                    <div
                                      className="mb-1 text-[10px] font-bold uppercase tracking-wider"
                                      style={{ color: email.theme.accentColor }}
                                    >
                                      {item.eyebrow}
                                    </div>
                                  )}
                                  <div
                                    className="text-[14px] font-bold leading-snug"
                                    style={{ color: email.theme.textColor }}
                                  >
                                    {item.title}
                                  </div>
                                  <div
                                    className="mt-1.5 text-[12px] leading-relaxed"
                                    style={{ color: email.theme.mutedColor }}
                                  >
                                    {item.body}
                                  </div>
                                  {item.linkLabel && (
                                    <div
                                      className="mt-2.5 text-[12px] font-bold"
                                      style={{ color: email.theme.accentColor }}
                                    >
                                      {item.linkLabel} →
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {block.type === "callout" && (
                            <div
                              className="rounded-xl border p-5"
                              style={{
                                backgroundColor: block.calloutBg,
                                borderColor: block.borderColor,
                                textAlign: block.align,
                              }}
                            >
                              {block.eyebrow && (
                                <div
                                  className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
                                  style={{ color: block.accentColor }}
                                >
                                  {block.eyebrow}
                                </div>
                              )}
                              <div className="text-[15px] font-bold" style={{ color: email.theme.textColor }}>
                                {block.title}
                              </div>
                              {block.highlightCode && (
                                <div
                                  className="my-3 inline-block rounded-lg border border-dashed bg-white px-5 py-2.5 font-mono text-2xl font-extrabold tracking-[0.2em] tabular-nums"
                                  style={{
                                    borderColor: block.accentColor,
                                    color: email.theme.textColor,
                                  }}
                                >
                                  {block.highlightCode}
                                </div>
                              )}
                              <div
                                className="mt-1 text-[13px] leading-relaxed whitespace-pre-line"
                                style={{ color: email.theme.mutedColor }}
                              >
                                {block.body}
                              </div>
                            </div>
                          )}

                          {block.type === "divider" && (
                            <div
                              style={{
                                borderTop: `${block.thickness}px ${block.style} ${block.color}`,
                              }}
                            />
                          )}

                          {block.type === "spacer" && (
                            <div
                              className="flex items-center justify-center font-mono text-[10px] text-transparent group-hover:text-slate-400"
                              style={{ height: `${block.height}px` }}
                            >
                              {block.height}px
                            </div>
                          )}

                          {block.type === "social" && (
                            <div style={{ textAlign: block.align }}>
                              {block.heading && (
                                <div className="mb-2 text-xs font-semibold" style={{ color: email.theme.mutedColor }}>
                                  {block.heading}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-2" style={{ justifyContent: block.align === "center" ? "center" : block.align === "right" ? "flex-end" : "flex-start" }}>
                                {block.links.map((l, i) => (
                                  <React.Fragment key={l.id}>
                                    <span
                                      className="text-xs font-bold"
                                      style={{ color: block.linkColor || email.theme.accentColor }}
                                    >
                                      {l.label}
                                    </span>
                                    {i < block.links.length - 1 && (
                                      <span style={{ color: email.theme.borderColor }}>·</span>
                                    )}
                                  </React.Fragment>
                                ))}
                              </div>
                            </div>
                          )}

                          {block.type === "footer" && (
                            <div
                              className={`${block.showBorderTop === false ? "" : "border-t"} pt-4 text-[11px] leading-relaxed`}
                              style={{
                                borderColor: email.theme.borderColor,
                                color: block.textColor || email.theme.mutedColor,
                                textAlign: block.align,
                              }}
                            >
                              <div className="font-bold" style={{ color: block.textColor || email.theme.textColor }}>
                                {block.companyName}
                              </div>
                              <div className="mt-1 whitespace-pre-line">{block.address}</div>
                              {block.note && <div className="mt-1.5 whitespace-pre-line">{block.note}</div>}
                              <div className="mt-2.5 underline">
                                {block.unsubscribeLabel}
                                {block.preferencesLabel ? ` · ${block.preferencesLabel}` : ""}
                              </div>
                              <div className="mt-1.5 opacity-80">{block.copyright}</div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                {dropTargetIdx === email.blocks.length && email.blocks.length > 0 && (
                  <div className="h-0.5 w-full bg-[#FF5364]" />
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* =================================================================== */}
      {/* FLOATING BOTTOM CONTROL PILL (Native ASLI Studio Zoom + Reset Bar)  */}
      {/* =================================================================== */}
      <div className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1.5 shadow-xl">
        <button
          type="button"
          onClick={() => setLeftDrawerOpen((v) => !v)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-sub transition-colors hover:bg-surface2 hover:text-ink cursor-pointer"
          title={leftDrawerOpen ? "Sembunyikan panel kiri" : "Tampilkan panel kiri"}
        >
          {leftDrawerOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
        </button>
        <div className="mx-1 h-4 w-px bg-border" />
        <button
          type="button"
          onClick={() => handleSetZoom(zoom - 0.1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-sub transition-colors hover:bg-surface2 hover:text-ink cursor-pointer"
          title="Perkecil"
        >
          −
        </button>
        <span className="min-w-[46px] text-center font-mono text-xs font-semibold text-ink tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => handleSetZoom(zoom + 0.1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-sub transition-colors hover:bg-surface2 hover:text-ink cursor-pointer"
          title="Perbesar"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => handleSetZoom(1)}
          className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-sub transition-colors hover:bg-surface2 hover:text-ink cursor-pointer whitespace-nowrap"
          title="Reset zoom ke 100%"
        >
          <RotateCcw size={12} />
          Reset
        </button>
        <div className="mx-1 h-4 w-px bg-border" />
        <button
          type="button"
          onClick={() => setRightPanelOpen((v) => !v)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-sub transition-colors hover:bg-surface2 hover:text-ink cursor-pointer"
          title={rightPanelOpen ? "Sembunyikan inspector" : "Tampilkan inspector"}
        >
          {rightPanelOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
        </button>
      </div>

      {/* =================================================================== */}
      {/* FLOATING RIGHT INSPECTOR (Blok · Tema · Email + StudioColorPicker)  */}
      {/* =================================================================== */}
      {rightPanelOpen && (
        <aside className="absolute bottom-4 right-4 top-4 z-30 flex w-[300px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
          <div className="border-b border-border px-3 py-3">
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface2 p-1">
              {(
                [
                  { id: "block", label: "Blok" },
                  { id: "theme", label: "Tema" },
                  { id: "settings", label: "Email" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRightTab(t.id)}
                  className={`h-7 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    rightTab === t.id ? "bg-[#FF5364] text-white shadow-xs" : "text-sub hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 pb-8 pt-3.5 space-y-4">
            {/* TAB: BLOK */}
            {rightTab === "block" && (
              <>
                {!selectedBlock ? (
                  <div className="py-10 text-center text-xs text-sub">
                    Klik salah satu blok di kanvas email untuk mengatur konten, tautan, warna, dan jaraknya.
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between border-b border-border pb-2.5">
                      <div>
                        <div className="text-xs font-bold text-ink">
                          {EMAIL_BLOCK_CATALOG.find((c) => c.type === selectedBlock.type)?.label || selectedBlock.type}
                        </div>
                        <div className="text-[10px] text-sub">Pengaturan konten & gaya</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteBlock(email.blocks.findIndex((b) => b.id === selectedBlock.id))}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        title="Hapus blok ini"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    {/* HEADER */}
                    {selectedBlock.type === "header" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Nama Brand</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.brandName}
                            onChange={(e) => updateBlock(selectedBlock.id, { brandName: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Tagline (opsional)</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.tagline || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { tagline: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>URL Logo (opsional)</label>
                          <input
                            className={INPUT_CLS}
                            placeholder="https://..."
                            value={selectedBlock.logoUrl || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { logoUrl: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Tautan Logo</label>
                          <input
                            className={INPUT_CLS}
                            placeholder="https://..."
                            value={selectedBlock.linkUrl || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { linkUrl: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Perataan</label>
                          <AlignToggle
                            value={selectedBlock.align}
                            onChange={(align) => updateBlock(selectedBlock.id, { align })}
                          />
                        </div>
                        <ColorRow
                          label="Warna Teks"
                          value={selectedBlock.textColor || email.theme.textColor}
                          onChange={(textColor) => updateBlock(selectedBlock.id, { textColor })}
                          brandColors={brandColors}
                        />
                        <label className="flex items-center justify-between text-xs text-ink cursor-pointer">
                          <span>Garis bawah pemisah</span>
                          <input
                            type="checkbox"
                            checked={Boolean(selectedBlock.showBorderBottom)}
                            onChange={(e) => updateBlock(selectedBlock.id, { showBorderBottom: e.target.checked })}
                            className="accent-[#FF5364]"
                          />
                        </label>
                      </div>
                    )}

                    {/* HERO */}
                    {selectedBlock.type === "hero" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>URL Banner Hero</label>
                          <input
                            className={INPUT_CLS}
                            placeholder="https://..."
                            value={selectedBlock.imageUrl || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { imageUrl: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Eyebrow / Kicker</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.eyebrow || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { eyebrow: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Judul Utama</label>
                          <textarea
                            rows={2}
                            className={TEXTAREA_CLS}
                            value={selectedBlock.title}
                            onChange={(e) => updateBlock(selectedBlock.id, { title: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Subjudul</label>
                          <textarea
                            rows={3}
                            className={TEXTAREA_CLS}
                            value={selectedBlock.subtitle}
                            onChange={(e) => updateBlock(selectedBlock.id, { subtitle: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Teks Tombol CTA</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.ctaLabel || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { ctaLabel: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Link Hyperlink Tombol</label>
                          <input
                            className={INPUT_CLS}
                            placeholder="https://..."
                            value={selectedBlock.ctaUrl || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { ctaUrl: e.target.value })}
                          />
                        </div>
                        <ColorRow
                          label="Warna Tombol"
                          value={selectedBlock.ctaBgColor || email.theme.accentColor}
                          onChange={(ctaBgColor) => updateBlock(selectedBlock.id, { ctaBgColor })}
                          brandColors={brandColors}
                        />
                        <div>
                          <label className={LABEL_CLS}>Perataan</label>
                          <AlignToggle
                            value={selectedBlock.align}
                            onChange={(align) => updateBlock(selectedBlock.id, { align })}
                          />
                        </div>
                      </div>
                    )}

                    {/* HEADING */}
                    {selectedBlock.type === "heading" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Teks Judul</label>
                          <textarea
                            rows={2}
                            className={TEXTAREA_CLS}
                            value={selectedBlock.text}
                            onChange={(e) => updateBlock(selectedBlock.id, { text: e.target.value })}
                          />
                        </div>
                        <NumberSlider
                          label="Ukuran Font"
                          value={selectedBlock.size}
                          min={16}
                          max={36}
                          onChange={(size) => updateBlock(selectedBlock.id, { size })}
                        />
                        <div>
                          <label className={LABEL_CLS}>Perataan</label>
                          <AlignToggle
                            value={selectedBlock.align}
                            onChange={(align) => updateBlock(selectedBlock.id, { align })}
                          />
                        </div>
                        <ColorRow
                          label="Warna Teks"
                          value={selectedBlock.color || email.theme.textColor}
                          onChange={(color) => updateBlock(selectedBlock.id, { color })}
                          brandColors={brandColors}
                        />
                      </div>
                    )}

                    {/* TEXT */}
                    {selectedBlock.type === "text" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Isi Paragraf</label>
                          <textarea
                            rows={5}
                            className={TEXTAREA_CLS}
                            value={selectedBlock.text}
                            onChange={(e) => updateBlock(selectedBlock.id, { text: e.target.value })}
                          />
                        </div>
                        <NumberSlider
                          label="Ukuran Font"
                          value={selectedBlock.size}
                          min={12}
                          max={20}
                          onChange={(size) => updateBlock(selectedBlock.id, { size })}
                        />
                        <div>
                          <label className={LABEL_CLS}>Perataan</label>
                          <AlignToggle
                            value={selectedBlock.align}
                            onChange={(align) => updateBlock(selectedBlock.id, { align })}
                          />
                        </div>
                        <ColorRow
                          label="Warna Teks"
                          value={selectedBlock.color || email.theme.textColor}
                          onChange={(color) => updateBlock(selectedBlock.id, { color })}
                          brandColors={brandColors}
                        />
                        <div className="flex items-center gap-2">
                          <label className="flex flex-1 items-center justify-between rounded-lg border border-border bg-surface2/60 px-2.5 py-1.5 text-xs text-ink cursor-pointer">
                            <span>Italic</span>
                            <input
                              type="checkbox"
                              checked={Boolean(selectedBlock.italic)}
                              onChange={(e) => updateBlock(selectedBlock.id, { italic: e.target.checked })}
                            />
                          </label>
                          <AppSelect
                            className="h-8 w-28 shrink-0 text-xs font-medium"
                            value={String(selectedBlock.fontWeight || 400)}
                            onValueChange={(val) => updateBlock(selectedBlock.id, { fontWeight: Number(val) })}
                          >
                            <option value="400">Regular</option>
                            <option value="500">Medium</option>
                            <option value="600">Semibold</option>
                            <option value="700">Bold</option>
                          </AppSelect>
                        </div>
                      </div>
                    )}

                    {/* IMAGE */}
                    {selectedBlock.type === "image" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>URL Gambar</label>
                          <input
                            className={INPUT_CLS}
                            placeholder="https://..."
                            value={selectedBlock.src}
                            onChange={(e) => updateBlock(selectedBlock.id, { src: e.target.value })}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setLeftDrawerOpen(true);
                            setLeftTab("assets");
                          }}
                          className="h-8 w-full rounded-lg border border-border bg-surface2 text-xs font-semibold text-ink hover:border-brand/50 cursor-pointer"
                        >
                          Pilih dari Aset Studio
                        </button>
                        <div>
                          <label className={LABEL_CLS}>Alt Text</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.alt}
                            onChange={(e) => updateBlock(selectedBlock.id, { alt: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Tautan Saat Diklik (opsional)</label>
                          <input
                            className={INPUT_CLS}
                            placeholder="https://..."
                            value={selectedBlock.linkUrl || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { linkUrl: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Caption</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.caption || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { caption: e.target.value })}
                          />
                        </div>
                        <NumberSlider
                          label="Radius Sudut"
                          value={selectedBlock.radius}
                          min={0}
                          max={28}
                          onChange={(radius) => updateBlock(selectedBlock.id, { radius })}
                        />
                        <label className="flex items-center justify-between text-xs text-ink cursor-pointer">
                          <span>Lebar Penuh (Full Width)</span>
                          <input
                            type="checkbox"
                            checked={selectedBlock.fullWidth}
                            onChange={(e) => updateBlock(selectedBlock.id, { fullWidth: e.target.checked })}
                            className="accent-[#FF5364]"
                          />
                        </label>
                      </div>
                    )}

                    {/* YOUTUBE MOCKUP */}
                    {selectedBlock.type === "youtube" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Link Video YouTube</label>
                          <input
                            className={INPUT_CLS}
                            placeholder="https://youtu.be/... atau youtube.com/watch?v=..."
                            value={ytInputDraft}
                            onChange={(e) => handleYouTubeUrlChange(selectedBlock.id, e.target.value)}
                          />
                          {ytParsedDraft ? (
                            <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              <Check size={12} /> ID Video: <span className="font-mono">{ytParsedDraft.videoId}</span>
                            </div>
                          ) : ytInputDraft.trim() ? (
                            <div className="mt-1.5 text-[10px] font-medium text-rose-500">
                              Link YouTube tidak dikenali. Gunakan format watch?v= atau youtu.be/.
                            </div>
                          ) : (
                            <div className="mt-1.5 text-[10px] text-sub">
                              Tempel link YouTube untuk menarik thumbnail HD otomatis + tombol Play.
                            </div>
                          )}
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Judul Video</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.title}
                            onChange={(e) => updateBlock(selectedBlock.id, { title: e.target.value })}
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={LABEL_CLS}>Durasi</label>
                            <input
                              className={INPUT_CLS}
                              placeholder="02:18"
                              value={selectedBlock.duration || ""}
                              onChange={(e) => updateBlock(selectedBlock.id, { duration: e.target.value })}
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Bingkai</label>
                            <AppSelect
                              className="h-8 w-full text-xs font-medium"
                              value={selectedBlock.frameStyle}
                              onValueChange={(val) =>
                                updateBlock(selectedBlock.id, {
                                  frameStyle: val as EmailYouTubeFrame,
                                })
                              }
                            >
                              <option value="browser">Browser</option>
                              <option value="card">Kartu Video</option>
                              <option value="clean">Polos</option>
                            </AppSelect>
                          </div>
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Gaya Tombol Play</label>
                          <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface2 p-0.5">
                            {(
                              [
                                { id: "youtube-red", label: "Merah" },
                                { id: "dark-solid", label: "Gelap" },
                                { id: "minimal-ring", label: "Ring" },
                              ] as const
                            ).map((ps) => (
                              <button
                                key={ps.id}
                                type="button"
                                onClick={() => updateBlock(selectedBlock.id, { playStyle: ps.id })}
                                className={`h-7 rounded-md text-[11px] font-semibold cursor-pointer ${
                                  selectedBlock.playStyle === ps.id
                                    ? "bg-surface text-ink shadow-xs"
                                    : "text-sub hover:text-ink"
                                }`}
                              >
                                {ps.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Caption Singkat</label>
                          <textarea
                            rows={2}
                            className={TEXTAREA_CLS}
                            value={selectedBlock.caption || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { caption: e.target.value })}
                          />
                        </div>
                        <label className="flex items-center justify-between text-xs text-ink cursor-pointer">
                          <span>Tampilkan overlay tombol play</span>
                          <input
                            type="checkbox"
                            checked={selectedBlock.showPlayOverlay ?? true}
                            onChange={(e) => updateBlock(selectedBlock.id, { showPlayOverlay: e.target.checked })}
                          />
                        </label>
                        <label className="flex items-center justify-between text-xs text-ink cursor-pointer">
                          <span>Tampilkan tautan teks di bawah</span>
                          <input
                            type="checkbox"
                            checked={selectedBlock.showWatchLink}
                            onChange={(e) => updateBlock(selectedBlock.id, { showWatchLink: e.target.checked })}
                          />
                        </label>
                        {selectedBlock.showWatchLink && (
                          <div>
                            <label className={LABEL_CLS}>Label Tautan Video</label>
                            <input
                              className={INPUT_CLS}
                              value={selectedBlock.watchLinkLabel}
                              onChange={(e) => updateBlock(selectedBlock.id, { watchLinkLabel: e.target.value })}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* BUTTON HYPERLINK */}
                    {selectedBlock.type === "button" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Teks Tombol</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.label}
                            onChange={(e) => updateBlock(selectedBlock.id, { label: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>URL Hyperlink</label>
                          <div className="relative">
                            <Link2 size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sub" />
                            <input
                              className={`${INPUT_CLS} pl-8`}
                              placeholder="https://... atau mailto:..."
                              value={selectedBlock.url}
                              onChange={(e) => updateBlock(selectedBlock.id, { url: e.target.value })}
                            />
                          </div>
                          {!isValidEmailLink(selectedBlock.url) && (
                            <div className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">
                              Awali dengan https://, mailto:, atau tel:
                            </div>
                          )}
                        </div>
                        <ColorRow
                          label="Warna Tombol"
                          value={selectedBlock.buttonColor}
                          onChange={(buttonColor) => updateBlock(selectedBlock.id, { buttonColor })}
                          brandColors={brandColors}
                        />
                        <ColorRow
                          label="Warna Teks"
                          value={selectedBlock.textColor}
                          onChange={(textColor) => updateBlock(selectedBlock.id, { textColor })}
                          brandColors={brandColors}
                        />
                        <div>
                          <label className={LABEL_CLS}>Bentuk Tombol</label>
                          <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface2 p-0.5">
                            {(
                              [
                                { id: "rounded", label: "Rounded" },
                                { id: "pill", label: "Pill" },
                                { id: "square", label: "Kotak" },
                              ] as Array<{ id: EmailButtonRadius; label: string }>
                            ).map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => updateBlock(selectedBlock.id, { radius: r.id })}
                                className={`h-7 rounded-md text-[11px] font-semibold cursor-pointer ${
                                  selectedBlock.radius === r.id ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                                }`}
                              >
                                {r.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Perataan</label>
                          <AlignToggle
                            value={selectedBlock.align}
                            onChange={(align) => updateBlock(selectedBlock.id, { align })}
                          />
                        </div>
                        <label className="flex items-center justify-between text-xs text-ink cursor-pointer">
                          <span>Lebar Penuh (Full Width)</span>
                          <input
                            type="checkbox"
                            checked={selectedBlock.fullWidth}
                            onChange={(e) => updateBlock(selectedBlock.id, { fullWidth: e.target.checked })}
                            className="accent-[#FF5364]"
                          />
                        </label>
                        <label className="flex items-center justify-between text-xs text-ink cursor-pointer">
                          <span>Buka di Tab Baru</span>
                          <input
                            type="checkbox"
                            checked={selectedBlock.openInNewTab}
                            onChange={(e) => updateBlock(selectedBlock.id, { openInNewTab: e.target.checked })}
                            className="accent-[#FF5364]"
                          />
                        </label>
                      </div>
                    )}

                    {/* COLUMNS */}
                    {selectedBlock.type === "columns" && (
                      <div className="space-y-3">
                        <ColorRow
                          label="Latar Kartu"
                          value={selectedBlock.cardBg || "#F8FAFC"}
                          onChange={(cardBg) => updateBlock(selectedBlock.id, { cardBg })}
                          brandColors={brandColors}
                        />
                        {selectedBlock.items.map((item, idx) => (
                          <div key={item.id} className="space-y-2 rounded-xl border border-border bg-surface2/50 p-2.5">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-sub">
                              Kolom {idx + 1}
                            </div>
                            <input
                              className={INPUT_CLS}
                              placeholder="Eyebrow"
                              value={item.eyebrow || ""}
                              onChange={(e) => {
                                const nextItems = [...selectedBlock.items] as [typeof item, typeof item];
                                nextItems[idx] = { ...item, eyebrow: e.target.value };
                                updateBlock(selectedBlock.id, { items: nextItems });
                              }}
                            />
                            <input
                              className={INPUT_CLS}
                              placeholder="Judul"
                              value={item.title}
                              onChange={(e) => {
                                const nextItems = [...selectedBlock.items] as [typeof item, typeof item];
                                nextItems[idx] = { ...item, title: e.target.value };
                                updateBlock(selectedBlock.id, { items: nextItems });
                              }}
                            />
                            <textarea
                              rows={2}
                              className={TEXTAREA_CLS}
                              placeholder="Deskripsi"
                              value={item.body}
                              onChange={(e) => {
                                const nextItems = [...selectedBlock.items] as [typeof item, typeof item];
                                nextItems[idx] = { ...item, body: e.target.value };
                                updateBlock(selectedBlock.id, { items: nextItems });
                              }}
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                className={INPUT_CLS}
                                placeholder="Label link"
                                value={item.linkLabel || ""}
                                onChange={(e) => {
                                  const nextItems = [...selectedBlock.items] as [typeof item, typeof item];
                                  nextItems[idx] = { ...item, linkLabel: e.target.value };
                                  updateBlock(selectedBlock.id, { items: nextItems });
                                }}
                              />
                              <input
                                className={INPUT_CLS}
                                placeholder="https://..."
                                value={item.linkUrl || ""}
                                onChange={(e) => {
                                  const nextItems = [...selectedBlock.items] as [typeof item, typeof item];
                                  nextItems[idx] = { ...item, linkUrl: e.target.value };
                                  updateBlock(selectedBlock.id, { items: nextItems });
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* CALLOUT / OTP */}
                    {selectedBlock.type === "callout" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Eyebrow</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.eyebrow || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { eyebrow: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Judul</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.title}
                            onChange={(e) => updateBlock(selectedBlock.id, { title: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Kode Sorotan / Nominal (opsional)</label>
                          <input
                            className={`${INPUT_CLS} font-mono`}
                            placeholder="482 910 / ASLI30"
                            value={selectedBlock.highlightCode || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { highlightCode: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Isi Keterangan</label>
                          <textarea
                            rows={3}
                            className={TEXTAREA_CLS}
                            value={selectedBlock.body}
                            onChange={(e) => updateBlock(selectedBlock.id, { body: e.target.value })}
                          />
                        </div>
                        <ColorRow
                          label="Latar Kartu"
                          value={selectedBlock.calloutBg}
                          onChange={(calloutBg) => updateBlock(selectedBlock.id, { calloutBg })}
                          brandColors={brandColors}
                        />
                        <ColorRow
                          label="Warna Aksen"
                          value={selectedBlock.accentColor}
                          onChange={(accentColor) => updateBlock(selectedBlock.id, { accentColor })}
                          brandColors={brandColors}
                        />
                        <AlignToggle
                          value={selectedBlock.align}
                          onChange={(align) => updateBlock(selectedBlock.id, { align })}
                        />
                      </div>
                    )}

                    {/* DIVIDER */}
                    {selectedBlock.type === "divider" && (
                      <div className="space-y-3">
                        <ColorRow
                          label="Warna Garis"
                          value={selectedBlock.color}
                          onChange={(color) => updateBlock(selectedBlock.id, { color })}
                          brandColors={brandColors}
                        />
                        <NumberSlider
                          label="Ketebalan"
                          value={selectedBlock.thickness}
                          min={1}
                          max={6}
                          onChange={(thickness) => updateBlock(selectedBlock.id, { thickness })}
                        />
                        <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface2 p-0.5">
                          {(["solid", "dashed"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => updateBlock(selectedBlock.id, { style: st })}
                              className={`h-7 rounded-md text-[11px] font-semibold capitalize cursor-pointer ${
                                selectedBlock.style === st ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* SPACER */}
                    {selectedBlock.type === "spacer" && (
                      <NumberSlider
                        label="Tinggi Jarak"
                        value={selectedBlock.height}
                        min={8}
                        max={96}
                        step={4}
                        onChange={(height) => updateBlock(selectedBlock.id, { height })}
                      />
                    )}

                    {/* SOCIAL */}
                    {selectedBlock.type === "social" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Heading</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.heading || ""}
                            onChange={(e) => updateBlock(selectedBlock.id, { heading: e.target.value })}
                          />
                        </div>
                        <AlignToggle
                          value={selectedBlock.align}
                          onChange={(align) => updateBlock(selectedBlock.id, { align })}
                        />
                        <ColorRow
                          label="Warna Tautan"
                          value={selectedBlock.linkColor || email.theme.accentColor}
                          onChange={(linkColor) => updateBlock(selectedBlock.id, { linkColor })}
                          brandColors={brandColors}
                        />
                        <div className="space-y-2">
                          {selectedBlock.links.map((lnk, idx) => (
                            <div key={lnk.id} className="flex items-center gap-1.5">
                              <input
                                className={`${INPUT_CLS} w-24 shrink-0`}
                                value={lnk.label}
                                onChange={(e) => {
                                  const next = [...selectedBlock.links];
                                  next[idx] = { ...lnk, label: e.target.value };
                                  updateBlock(selectedBlock.id, { links: next });
                                }}
                              />
                              <input
                                className={INPUT_CLS}
                                placeholder="https://..."
                                value={lnk.url}
                                onChange={(e) => {
                                  const next = [...selectedBlock.links];
                                  next[idx] = { ...lnk, url: e.target.value };
                                  updateBlock(selectedBlock.id, { links: next });
                                }}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateBlock(selectedBlock.id, {
                                    links: selectedBlock.links.filter((_, i) => i !== idx),
                                  })
                                }
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sub hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(selectedBlock.id, {
                                links: [
                                  ...selectedBlock.links,
                                  { id: makeEmailBlockId("soc"), label: "Link Baru", url: "https://" },
                                ],
                              })
                            }
                            className="flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-border text-xs font-semibold text-sub hover:border-brand/50 hover:text-ink cursor-pointer"
                          >
                            <Plus size={12} /> Tambah Tautan
                          </button>
                        </div>
                      </div>
                    )}

                    {/* FOOTER */}
                    {selectedBlock.type === "footer" && (
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Nama Perusahaan</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.companyName}
                            onChange={(e) => updateBlock(selectedBlock.id, { companyName: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Alamat</label>
                          <textarea
                            rows={2}
                            className={TEXTAREA_CLS}
                            value={selectedBlock.address}
                            onChange={(e) => updateBlock(selectedBlock.id, { address: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Label Unsubscribe</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.unsubscribeLabel}
                            onChange={(e) => updateBlock(selectedBlock.id, { unsubscribeLabel: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>URL Unsubscribe / Merge Tag</label>
                          <input
                            className={INPUT_CLS}
                            placeholder="*|UNSUB|* atau https://..."
                            value={selectedBlock.unsubscribeUrl}
                            onChange={(e) => updateBlock(selectedBlock.id, { unsubscribeUrl: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Hak Cipta</label>
                          <input
                            className={INPUT_CLS}
                            value={selectedBlock.copyright}
                            onChange={(e) => updateBlock(selectedBlock.id, { copyright: e.target.value })}
                          />
                        </div>
                        <label className="flex items-center justify-between text-xs text-ink cursor-pointer">
                          <span>Garis pembatas atas footer</span>
                          <input
                            type="checkbox"
                            checked={selectedBlock.showBorderTop !== false}
                            onChange={(e) => updateBlock(selectedBlock.id, { showBorderTop: e.target.checked })}
                          />
                        </label>
                        <AlignToggle
                          value={selectedBlock.align}
                          onChange={(align) => updateBlock(selectedBlock.id, { align })}
                        />
                      </div>
                    )}

                    {/* SPACING & BACKGROUND (SHARED) */}
                    {selectedBlock.type !== "spacer" && (
                      <div className="space-y-3 border-t border-border pt-3.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-sub">
                          Ruang & Latar Blok
                        </div>
                        <ColorRow
                          label="Latar Belakang"
                          value={selectedBlock.bgColor || email.theme.paperBg}
                          onChange={(bgColor) => updateBlock(selectedBlock.id, { bgColor })}
                          brandColors={brandColors}
                        />
                        <NumberSlider
                          label="Padding Atas"
                          value={selectedBlock.paddingTop ?? 20}
                          min={0}
                          max={64}
                          step={2}
                          onChange={(paddingTop) => updateBlock(selectedBlock.id, { paddingTop })}
                        />
                        <NumberSlider
                          label="Padding Bawah"
                          value={selectedBlock.paddingBottom ?? 20}
                          min={0}
                          max={64}
                          step={2}
                          onChange={(paddingBottom) => updateBlock(selectedBlock.id, { paddingBottom })}
                        />
                        <NumberSlider
                          label="Padding Samping"
                          value={selectedBlock.paddingX ?? 32}
                          min={8}
                          max={64}
                          step={2}
                          onChange={(paddingX) => updateBlock(selectedBlock.id, { paddingX })}
                        />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* TAB: TEMA GLOBAL */}
            {rightTab === "theme" && (
              <div className="space-y-3">
                <div className="text-xs font-bold text-ink">Tema Global Email</div>
                <ColorRow
                  label="Latar Luar"
                  value={email.theme.outerBg}
                  onChange={(outerBg) => onChange({ ...email, theme: { ...email.theme, outerBg } })}
                  brandColors={brandColors}
                />
                <ColorRow
                  label="Kertas Email"
                  value={email.theme.paperBg}
                  onChange={(paperBg) => onChange({ ...email, theme: { ...email.theme, paperBg } })}
                  brandColors={brandColors}
                />
                <ColorRow
                  label="Warna Aksen"
                  value={email.theme.accentColor}
                  onChange={(accentColor) => onChange({ ...email, theme: { ...email.theme, accentColor } })}
                  brandColors={brandColors}
                />
                <ColorRow
                  label="Teks Utama"
                  value={email.theme.textColor}
                  onChange={(textColor) => onChange({ ...email, theme: { ...email.theme, textColor } })}
                  brandColors={brandColors}
                />
                <ColorRow
                  label="Teks Sekunder"
                  value={email.theme.mutedColor}
                  onChange={(mutedColor) => onChange({ ...email, theme: { ...email.theme, mutedColor } })}
                  brandColors={brandColors}
                />
                <ColorRow
                  label="Garis Border"
                  value={email.theme.borderColor}
                  onChange={(borderColor) => onChange({ ...email, theme: { ...email.theme, borderColor } })}
                  brandColors={brandColors}
                />
                <div className="space-y-3 border-t border-border pt-3">
                  <NumberSlider
                    label="Lebar Konten Desktop"
                    value={email.theme.contentWidth}
                    min={520}
                    max={680}
                    step={10}
                    onChange={(contentWidth) => onChange({ ...email, theme: { ...email.theme, contentWidth } })}
                  />
                  <NumberSlider
                    label="Radius Sudut Kartu"
                    value={email.theme.cardRadius}
                    min={0}
                    max={28}
                    onChange={(cardRadius) => onChange({ ...email, theme: { ...email.theme, cardRadius } })}
                  />
                  <div>
                    <label className={LABEL_CLS}>Font Family Email</label>
                    <AppSelect
                      className="h-9 w-full text-xs font-medium"
                      value={email.theme.fontStack}
                      onValueChange={(val) =>
                        onChange({
                          ...email,
                          theme: { ...email.theme, fontStack: val as EmailFontStack },
                        })
                      }
                    >
                      {(Object.keys(EMAIL_FONT_STACKS) as EmailFontStack[]).map((k) => (
                        <option key={k} value={k}>
                          {EMAIL_FONT_STACKS[k].label}
                        </option>
                      ))}
                    </AppSelect>
                    <div
                      className="mt-2 rounded-lg border border-border bg-surface2/70 px-3 py-2 text-xs text-ink"
                      style={{ fontFamily: EMAIL_FONT_STACKS[email.theme.fontStack]?.css }}
                    >
                      <div className="font-bold">Aa Bb Cc · 123456</div>
                      <div className="mt-0.5 text-[11px] text-sub">
                        Contoh tampilan {EMAIL_FONT_STACKS[email.theme.fontStack]?.label}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: PENGATURAN EMAIL */}
            {rightTab === "settings" && (
              <div className="space-y-3.5">
                <div className="text-xs font-bold text-ink">Informasi Kotak Masuk</div>
                <div>
                  <label className={LABEL_CLS}>Subject Line</label>
                  <input
                    className={INPUT_CLS}
                    placeholder="Contoh: Update Terbaru Produk Q4"
                    value={email.subject}
                    onChange={(e) => onChange({ ...email, subject: e.target.value })}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Preheader Text</label>
                  <textarea
                    rows={3}
                    className={TEXTAREA_CLS}
                    placeholder="Cuplikan singkat di samping subject pada Gmail/Outlook..."
                    value={email.preheader}
                    onChange={(e) => onChange({ ...email, preheader: e.target.value })}
                  />
                </div>

                {/* Live Inbox Row Preview */}
                <div className="rounded-xl border border-border bg-surface2 p-3">
                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-sub">
                    Simulasi Kotak Masuk
                  </div>
                  <div className="truncate text-xs font-bold text-ink">
                    {email.subject || "Subject email"}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-sub">
                    {email.preheader || "Preheader akan tampil di sini..."}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
                  <div className="rounded-xl border border-border bg-surface2 px-3 py-2.5">
                    <div className="text-[10px] text-sub">Jumlah Blok</div>
                    <div className="font-mono text-base font-bold text-ink tabular-nums">
                      {email.blocks.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-surface2 px-3 py-2.5">
                    <div className="text-[10px] text-sub">Ukuran HTML</div>
                    <div className="font-mono text-base font-bold text-ink tabular-nums">
                      {htmlSizeKb} KB
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      )}
      </div>

      {/* =================================================================== */}
      {/* CONFIRM REPLACE TEMPLATE MODAL (In-App, zero window.confirm)        */}
      {/* =================================================================== */}
      {pendingTemplate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setPendingTemplate(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-bold text-ink">Ganti isi email saat ini?</div>
            <p className="mt-2 text-xs leading-relaxed text-sub">
              Template <span className="font-semibold text-ink">{pendingTemplate.name}</span> akan menggantikan {email.blocks.length} blok yang ada di kanvas.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingTemplate(null)}
                className="h-9 rounded-xl border border-border bg-surface2 px-4 text-xs font-semibold text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => applyTemplate(pendingTemplate, true)}
                className="h-9 rounded-xl bg-[#FF5364] px-4 text-xs font-bold text-white cursor-pointer"
              >
                Pakai Template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* EXPORT HTML MODAL (Native ASLI Studio Modal)                        */}
      {/* =================================================================== */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={onCloseExportModal}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-ink">Export HTML Email</h3>
                <p className="mt-0.5 text-[11px] text-sub">
                  Table layout + inline CSS · {email.blocks.length} blok ·{" "}
                  <span className="font-mono tabular-nums">{htmlSizeKb} KB</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseExportModal}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* Validation Checklist */}
              {validationIssues.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-border bg-surface2 p-3">
                  <div className="text-[11px] font-bold text-ink">Catatan Sebelum Kirim</div>
                  {validationIssues.map((issue, idx) => (
                    <button
                      key={`${issue.blockId}-${idx}`}
                      type="button"
                      onClick={() => {
                        if (issue.blockId === "settings") {
                          setRightTab("settings");
                        } else {
                          setSelectedBlockId(issue.blockId);
                          setRightTab("block");
                        }
                        setRightPanelOpen(true);
                        onCloseExportModal();
                      }}
                      className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors hover:bg-surface cursor-pointer"
                    >
                      {issue.severity === "warning" ? (
                        <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-500" />
                      ) : (
                        <Info size={13} className="mt-0.5 shrink-0 text-sky-500" />
                      )}
                      <span className="text-sub">
                        <span className="font-semibold text-ink">{issue.blockLabel}:</span>{" "}
                        {issue.message}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Ready HTML Code */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-sub">
                    Siap tempel ke Mailchimp, Brevo, atau kampanye HTML lainnya
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-sub">
                    <ExternalLink size={11} /> Responsif 600px / Mobile
                  </span>
                </div>
                <textarea
                  readOnly
                  value={compiledHtml}
                  className="h-72 w-full rounded-xl border border-border bg-surface2 p-3 font-mono text-[11px] leading-relaxed text-ink outline-none select-text"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3.5">
              <span className="text-[11px] text-sub">
                Merge tag Mailchimp (<span className="font-mono">*|UNSUB|*</span>) & Brevo (<span className="font-mono">{"{{unsubscribe}}"}</span>) didukung.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyHtml}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface2 px-4 text-xs font-semibold text-ink transition-colors hover:border-brand/50 cursor-pointer whitespace-nowrap"
                >
                  {copiedHtml ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                  {copiedHtml ? "Tersalin" : "Salin Kode"}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadHtml}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#FF5364] px-4 text-xs font-bold text-white transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  <Download size={14} />
                  Download .html
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
