import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutTemplate,
  Type,
  Upload,
  SlidersHorizontal,
  Layers,
  Plus,
  Trash2,
  Copy,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  FlipHorizontal2,
  Sparkles,
  Download,
  Save,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Star,
  Check,
  Loader2,
  MessageSquareText,
  Send,
  PanelLeftClose,
  PanelLeftOpen,
  ImagePlus,
  CaseUpper,
  MoveHorizontal,
  Users,
  Camera,
  X,
  Rows3,
  LayoutGrid,
  Move,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import {
  CANVAS_W,
  CANVAS_H,
  BUILT_IN_FONTS,
  STUDIO_TEMPLATE_CATEGORIES,
  DYNAMIC_TOKENS,
  distributeSlides,
  ensureStudioGoogleFontsLoaded,
  loadCustomFontsIntoDocument,
  renderTemplateToCanvas,
  renderTemplateToBlob,
  resolveDynamicText,
} from "./studioCanvasEngine";

const BG_SWATCHES = [
  "#4A0E1B",
  "#0F172A",
  "#18181B",
  "#1E1B4B",
  "#064E3B",
  "#0C4A6E",
  "#FFF1F2",
  "#F8FAFC",
];

const ACCENT_SWATCHES = [
  { hex: "#FF5364", label: "Coral ASLI" },
  { hex: "#F8F3E6", label: "Krem" },
  { hex: "#FFFFFF", label: "Putih" },
  { hex: "#FBBF24", label: "Emas" },
  { hex: "#38BDF8", label: "Biru" },
  { hex: "#34D399", label: "Hijau" },
];

function cloneTemplate(tpl) {
  return JSON.parse(JSON.stringify(tpl));
}

function makeNewBlankTemplate(category = "custom", layoutMode = "single") {
  const isCollage = layoutMode === "collage" || category === "anniversary";
  return {
    id: null,
    name:
      category === "birthday"
        ? "Template Birthday Baru"
        : category === "anniversary"
        ? "Work Anniversary Editorial"
        : "Template Baru",
    category,
    layout_mode: isCollage ? "collage" : "single",
    is_default: false,
    width: CANVAS_W,
    height: CANVAS_H,
    backgroundColor: isCollage ? "#4A0E1B" : "#0F172A",
    dummy_photo_url: "",
    dummy_collage_photos: [],
    photo_adjust: { x: 0, y: 0, zoom: 1 },
    scrim: {
      topEnabled: !isCollage,
      topOpacity: 0.36,
      topHeight: 0.22,
      topColor: "#090D16",
      bottomEnabled: !isCollage,
      bottomOpacity: 0.8,
      bottomHeight: 0.44,
      bottomColor: "#090D16",
    },
    collage_config: {
      style: "editorial_strips",
      padding: 46,
      gap: 22,
      borderRadius: 24,
      topOffset: 235,
      bottomOffset: 124,
      showSlotLabel: true,
      slotLabelColor: "#F8F3E6",
      slotSubColor: "#FF5364",
      accentColor: "#FF5364",
      slotLabelBg: "#4A0E1B",
      showTenureBadge: true,
      showSlideBadge: true,
      nameFontFamily: "Plus Jakarta Sans",
      subFontFamily: "Plus Jakarta Sans",
      nameFontScale: 1,
      subFontScale: 1,
      slotOffsets: [],
    },
    caption_template:
      category === "birthday"
        ? "Selamat Ulang Tahun {{mention}}! 🎉🎂\nSemoga sehat selalu dan semakin sukses bersama {{perusahaan}}! ✨\n#UlangTahun"
        : category === "anniversary"
        ? "Selamat Work Anniversary bulan {{bulan}} {{tahun}} untuk {{mentions}}! 🎉✨\nTerima kasih atas dedikasi luar biasa bersama {{perusahaan}}.\n#WorkAnniversary"
        : "Kabar terbaru dari {{perusahaan}}! ✨",
    layers: isCollage
      ? [
          {
            id: `lyr_${Date.now()}_1`,
            type: "text",
            name: "Headline Editorial",
            content: "WORK ANNIVERSARY",
            x: 450,
            y: 576,
            width: 460,
            fontFamily: "Bebas Neue",
            fontSize: 58,
            autoFit: true,
            fontWeight: 700,
            fontStyle: "normal",
            letterSpacing: 2.5,
            lineHeight: 1.0,
            align: "center",
            textTransform: "uppercase",
            color: "#F8F3E6",
            strokeColor: "#2A060E",
            strokeWidth: 0,
            shadowBlur: 24,
            shadowColor: "rgba(18,2,7,0.72)",
            opacity: 1,
            rotation: 0,
            locked: false,
            hidden: false,
          },
          {
            id: `lyr_${Date.now()}_2`,
            type: "text",
            name: "Bulan & Tahun",
            content: "{{bulan}} {{tahun}}",
            x: 450,
            y: 628,
            width: 420,
            fontFamily: "Bebas Neue",
            fontSize: 34,
            autoFit: true,
            fontWeight: 700,
            fontStyle: "normal",
            letterSpacing: 3.5,
            lineHeight: 1.0,
            align: "center",
            textTransform: "uppercase",
            color: "#FF5364",
            strokeColor: "#2A060E",
            strokeWidth: 0,
            shadowBlur: 20,
            shadowColor: "rgba(18,2,7,0.72)",
            opacity: 1,
            rotation: 0,
            locked: false,
            hidden: false,
          },
        ]
      : [
          {
            id: `lyr_${Date.now()}_1`,
            type: "text",
            name: "Judul Utama",
            content: category === "birthday" ? "{{nama}}" : "JUDUL TEMPLATE",
            x: 450,
            y: 955,
            width: 760,
            fontFamily: "Plus Jakarta Sans",
            fontSize: 60,
            autoFit: true,
            fontWeight: 800,
            fontStyle: "normal",
            letterSpacing: 0,
            lineHeight: 1.15,
            align: "center",
            textTransform: "none",
            color: "#FFFFFF",
            strokeColor: "#000000",
            strokeWidth: 0,
            shadowBlur: 16,
            shadowColor: "rgba(0,0,0,0.5)",
            opacity: 1,
            rotation: 0,
            locked: false,
            hidden: false,
          },
        ],
  };
}

export default function CanvaStudioEditor({
  templates = [],
  fonts = [],
  assets = [],
  employees = [],
  workspaceName = "ASLI",
  initialTemplateId = null,
  onOverviewChanged,
  onPublishCustom,
}) {
  const [activeRail, setActiveRail] = useState("templates"); // "templates" | "text" | "uploads" | "background" | "layers"
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [tplCatFilter, setTplCatFilter] = useState("all");

  const CANVA_DRAFT_KEY = "ministudio_canva_draft_v1";

  const initialTpl = useMemo(() => {
    try {
      const savedRaw = localStorage.getItem(CANVA_DRAFT_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        if (parsed?.draft && (!initialTemplateId || parsed.draft.id === initialTemplateId)) {
          return cloneTemplate(parsed.draft);
        }
      }
    } catch {}
    if (initialTemplateId) {
      const found = templates.find((t) => t.id === initialTemplateId);
      if (found) return cloneTemplate(found);
    }
    return templates[0] ? cloneTemplate(templates[0]) : makeNewBlankTemplate("birthday", "single");
  }, [templates, initialTemplateId]);

  const [draft, setDraft] = useState(initialTpl);
  const [dirty, setDirty] = useState(() => {
    try {
      const savedRaw = localStorage.getItem(CANVA_DRAFT_KEY);
      if (!savedRaw) return false;
      const parsed = JSON.parse(savedRaw);
      return Boolean(parsed?.dirty && parsed?.draft && (!initialTemplateId || parsed.draft.id === initialTemplateId));
    } catch {
      return false;
    }
  });
  const [selectedLayerId, setSelectedLayerId] = useState(null);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState(null); // null | "single" | 0..3
  const [inlineEditId, setInlineEditId] = useState(null);
  const [layerBoxes, setLayerBoxes] = useState({});
  const [slotBoxes, setSlotBoxes] = useState([]);
  const [snapGuides, setSnapGuides] = useState({ v: false, h: false });

  // History for Undo / Redo
  const [history, setHistory] = useState(() => [cloneTemplate(initialTpl)]);
  const [historyIdx, setHistoryIdx] = useState(0);

  // Canvas zoom & preview data
  const [zoom, setZoom] = useState(0.46);
  const [previewEmpId, setPreviewEmpId] = useState(() => {
    const withPhoto = employees.find((e) => e.portrait_photo_url);
    return withPhoto?.user_id || employees[0]?.user_id || "__dummy__";
  });
  const [previewCollageCount, setPreviewCollageCount] = useState(4);
  const [simSlideIdx, setSimSlideIdx] = useState(0);
  const [simSplitMode, setSimSplitMode] = useState("balanced"); // "balanced" | "sequential"

  // Popovers & busy states
  const [openPopover, setOpenPopover] = useState(null); // "spacing" | "effects" | "caption" | null
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [uploadingFont, setUploadingFont] = useState(false);
  const [uploadingPng, setUploadingPng] = useState(false);
  const [uploadingDummy, setUploadingDummy] = useState(false);
  const [dummySlotTarget, setDummySlotTarget] = useState(0);
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);

  const canvasRef = useRef(null);
  const stageContainerRef = useRef(null);
  const fontInputRef = useRef(null);
  const pngInputRef = useRef(null);
  const dummySingleInputRef = useRef(null);
  const dummyCollageSlotInputRef = useRef(null);
  const dummyCollageBatchInputRef = useRef(null);
  const dragStateRef = useRef(null);

  useEffect(() => {
    ensureStudioGoogleFontsLoaded();
  }, []);

  useEffect(() => {
    let active = true;
    loadCustomFontsIntoDocument(fonts).then(() => {
      if (active) setFontsLoadedTick((x) => x + 1);
    });
    return () => {
      active = false;
    };
  }, [fonts]);

  // Keep preview employee valid when employees list arrives (unless explicitly in dummy mode)
  useEffect(() => {
    if (!previewEmpId) {
      const withPhoto = employees.find((e) => e.portrait_photo_url);
      setPreviewEmpId(withPhoto?.user_id || employees[0]?.user_id || "__dummy__");
    }
  }, [employees, previewEmpId]);

  // Auto-sync when initialTemplateId changes explicitly
  useEffect(() => {
    if (!initialTemplateId) return;
    const found = templates.find((t) => t.id === initialTemplateId);
    if (found && found.id !== draft?.id) {
      const cloned = cloneTemplate(found);
      setDraft(cloned);
      setHistory([cloned]);
      setHistoryIdx(0);
      setSelectedLayerId(null);
      setSelectedSlotIdx(null);
      setInlineEditId(null);
      setDirty(false);
    }
  }, [initialTemplateId]);

  const commitDraft = useCallback(
    (updater, { recordHistory = true } = {}) => {
      setDraft((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        try {
          localStorage.setItem(CANVA_DRAFT_KEY, JSON.stringify({ draft: next, dirty: true, savedAt: Date.now() }));
        } catch {}
        if (recordHistory) {
          setHistory((h) => {
            const sliced = h.slice(0, historyIdx + 1);
            const appended = [...sliced, cloneTemplate(next)].slice(-40);
            setHistoryIdx(appended.length - 1);
            return appended;
          });
        }
        return next;
      });
      setDirty(true);
    },
    [historyIdx]
  );

  const handleUndo = useCallback(() => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setDraft(cloneTemplate(history[nextIdx]));
    setDirty(true);
  }, [history, historyIdx]);

  const handleRedo = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setDraft(cloneTemplate(history[nextIdx]));
    setDirty(true);
  }, [history, historyIdx]);

  const selectedLayer = useMemo(
    () => (draft?.layers || []).find((l) => l.id === selectedLayerId) || null,
    [draft, selectedLayerId]
  );

  const updateSelectedLayer = useCallback(
    (patch, opts) => {
      if (!selectedLayerId) return;
      commitDraft(
        (prev) => ({
          ...prev,
          layers: (prev.layers || []).map((l) =>
            l.id === selectedLayerId ? { ...l, ...(typeof patch === "function" ? patch(l) : patch) } : l
          ),
        }),
        opts
      );
    },
    [selectedLayerId, commitDraft]
  );

  const getSlotAdjust = useCallback(
    (slotKey) => {
      if (slotKey === "single") {
        const a = draft?.photo_adjust || {};
        return {
          x: Number(a.x || 0),
          y: Number(a.y || 0),
          zoom: Math.max(1, Math.min(3, Number(a.zoom || 1) || 1)),
        };
      }
      const arr = Array.isArray(draft?.collage_config?.slotOffsets) ? draft.collage_config.slotOffsets : [];
      const a = arr[slotKey] || {};
      return {
        x: Number(a.x || 0),
        y: Number(a.y || 0),
        zoom: Math.max(1, Math.min(3, Number(a.zoom || 1) || 1)),
      };
    },
    [draft?.photo_adjust, draft?.collage_config?.slotOffsets]
  );

  const updateSlotAdjust = useCallback(
    (slotKey, patch, opts = { recordHistory: true }) => {
      commitDraft((prev) => {
        if (slotKey === "single") {
          const curr = prev.photo_adjust || { x: 0, y: 0, zoom: 1 };
          const merged = { ...curr, ...(typeof patch === "function" ? patch(curr) : patch) };
          return {
            ...prev,
            photo_adjust: {
              x: Math.max(-1, Math.min(1, Number(merged.x || 0))),
              y: Math.max(-1, Math.min(1, Number(merged.y || 0))),
              zoom: Math.max(1, Math.min(3, Number(merged.zoom || 1) || 1)),
            },
          };
        }
        const idx = Math.max(0, Math.min(3, Number(slotKey) || 0));
        const prevOffsets = Array.isArray(prev.collage_config?.slotOffsets)
          ? [...prev.collage_config.slotOffsets]
          : [];
        while (prevOffsets.length <= idx) prevOffsets.push({ x: 0, y: 0, zoom: 1 });
        const curr = prevOffsets[idx] || { x: 0, y: 0, zoom: 1 };
        const merged = { ...curr, ...(typeof patch === "function" ? patch(curr) : patch) };
        prevOffsets[idx] = {
          x: Math.max(-1, Math.min(1, Number(merged.x || 0))),
          y: Math.max(-1, Math.min(1, Number(merged.y || 0))),
          zoom: Math.max(1, Math.min(3, Number(merged.zoom || 1) || 1)),
        };
        return {
          ...prev,
          collage_config: {
            ...(prev.collage_config || {}),
            slotOffsets: prevOffsets,
          },
        };
      }, opts);
    },
    [commitDraft]
  );

  const simSlides = useMemo(() => {
    const withPhotos = employees.filter((e) => e.portrait_photo_url);
    const pool = [...withPhotos, ...employees.filter((e) => !e.portrait_photo_url)];
    const sampleFallback = [
      { name: "Alya Prameswari", job_title: "Product Designer", department: "Product", years_of_service: 3 },
      { name: "Bima Pratama", job_title: "Backend Engineer", department: "Engineering", years_of_service: 2 },
      { name: "Citra Kusuma", job_title: "Brand Specialist", department: "Marketing", years_of_service: 4 },
      { name: "Dimas Nugroho", job_title: "Account Executive", department: "Sales", years_of_service: 1 },
      { name: "Eka Rahmawati", job_title: "People Partner", department: "People & HR", years_of_service: 5 },
      { name: "Fajar Hidayat", job_title: "Finance Analyst", department: "Finance", years_of_service: 2 },
      { name: "Gita Savitri", job_title: "Ops Coordinator", department: "Operations", years_of_service: 3 },
      { name: "Hendra Wijaya", job_title: "DevOps Engineer", department: "Tech Ops", years_of_service: 4 },
      { name: "Intan Permata", job_title: "UI/UX Designer", department: "Design", years_of_service: 1 },
    ];
    const collagePool = [];
    for (let i = 0; i < previewCollageCount; i += 1) {
      const real = pool[i];
      if (real) {
        collagePool.push({ ...real, years_of_service: real.years_of_service || (i % 4) + 1 });
      } else {
        collagePool.push(sampleFallback[i % sampleFallback.length]);
      }
    }
    return distributeSlides(collagePool, 4, simSplitMode);
  }, [employees, previewCollageCount, simSplitMode]);

  const safeSimSlideIdx = Math.min(simSlideIdx, Math.max(0, simSlides.length - 1));

  useEffect(() => {
    if (simSlideIdx > Math.max(0, simSlides.length - 1)) {
      setSimSlideIdx(0);
    }
  }, [simSlideIdx, simSlides.length]);

  const previewContext = useMemo(() => {
    const sampleEmp = {
      name: "Alya Prameswari",
      nickname: "Alya",
      job_title: "Product Designer",
      department: "Product & Design",
      turning_age: 27,
      years_of_service: 2,
    };
    const emp =
      previewEmpId === "__dummy__"
        ? sampleEmp
        : employees.find((e) => e.user_id === previewEmpId) || employees[0] || sampleEmp;

    const currentSlideEmps = simSlides[safeSimSlideIdx] || simSlides[0] || [];
    const allSimEmps = simSlides.flat();

    const useSingleDummy =
      previewEmpId === "__dummy__"
        ? draft?.dummy_photo_url || ""
        : !emp.portrait_photo_url
        ? draft?.dummy_photo_url || ""
        : "";

    return {
      employee: emp,
      employees: draft?.layout_mode === "collage" ? allSimEmps : [emp],
      slideEmployees: currentSlideEmps,
      slideIndex: safeSimSlideIdx,
      totalSlides: simSlides.length,
      workspaceName,
      showPlaceholder: true,
      allowTemplateDummy: true,
      dummyPhotoUrl: useSingleDummy,
      dummyCollagePhotos: Array.isArray(draft?.dummy_collage_photos) ? draft.dummy_collage_photos : [],
      photoAdjust: draft?.photo_adjust || null,
      slotOffsets: Array.isArray(draft?.collage_config?.slotOffsets) ? draft.collage_config.slotOffsets : [],
    };
  }, [
    employees,
    previewEmpId,
    simSlides,
    safeSimSlideIdx,
    draft?.layout_mode,
    draft?.dummy_photo_url,
    draft?.dummy_collage_photos,
    draft?.photo_adjust,
    draft?.collage_config?.slotOffsets,
    workspaceName,
  ]);

  // Render live canvas
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas || !draft) return;
    renderTemplateToCanvas(canvas, draft, previewContext).then((res) => {
      if (!cancelled && res) {
        if (res.layerBoxes) setLayerBoxes(res.layerBoxes);
        if (Array.isArray(res.slotBoxes)) setSlotBoxes(res.slotBoxes);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [draft, previewContext, fontsLoadedTick]);

  // Fit canvas nicely on mount
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    const availH = Math.max(420, el.clientHeight - 48);
    const availW = Math.max(320, el.clientWidth - 48);
    const fit = Math.min(availH / CANVAS_H, availW / CANVAS_W, 0.56);
    setZoom(Math.max(0.32, Number(fit.toFixed(2))));
  }, []);

  const handleFitZoom = () => {
    const el = stageContainerRef.current;
    if (!el) return setZoom(0.46);
    const availH = Math.max(420, el.clientHeight - 48);
    const availW = Math.max(320, el.clientWidth - 48);
    const fit = Math.min(availH / CANVAS_H, availW / CANVAS_W, 0.65);
    setZoom(Math.max(0.32, Number(fit.toFixed(2))));
  };

  // Add text layer
  const addTextLayer = (preset = "heading", contentOverride = null) => {
    const presets = {
      heading: { name: "Judul", content: "JUDUL UTAMA", fontSize: 60, fontWeight: 800, fontFamily: "Plus Jakarta Sans", y: 520 },
      subheading: { name: "Subjudul", content: "Tambahkan subjudul", fontSize: 32, fontWeight: 600, fontFamily: "Plus Jakarta Sans", y: 610 },
      body: { name: "Teks", content: "Tulis keterangan singkat", fontSize: 24, fontWeight: 500, fontFamily: "Plus Jakarta Sans", y: 680 },
      token: { name: "Variabel", content: contentOverride || "{{nama}}", fontSize: 56, fontWeight: 800, fontFamily: "Plus Jakarta Sans", y: 600, autoFit: true },
    };
    const cfg = presets[preset] || presets.heading;
    const newLayer = {
      id: `lyr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: "text",
      name: cfg.name,
      content: contentOverride || cfg.content,
      x: 450,
      y: cfg.y,
      width: 760,
      fontFamily: cfg.fontFamily,
      fontSize: cfg.fontSize,
      autoFit: Boolean(cfg.autoFit),
      fontWeight: cfg.fontWeight,
      fontStyle: "normal",
      letterSpacing: 0,
      lineHeight: 1.2,
      align: "center",
      textTransform: "none",
      color: "#FFFFFF",
      strokeColor: "#000000",
      strokeWidth: 0,
      shadowBlur: 12,
      shadowColor: "rgba(0,0,0,0.45)",
      opacity: 1,
      rotation: 0,
      locked: false,
      hidden: false,
    };
    commitDraft((prev) => ({ ...prev, layers: [...(prev.layers || []), newLayer] }));
    setSelectedLayerId(newLayer.id);
    setOpenPopover(null);
  };

  const insertTokenOrCreate = (token, label) => {
    if (selectedLayer && selectedLayer.type === "text" && !selectedLayer.locked) {
      updateSelectedLayer((l) => ({
        content: l.content ? `${l.content} ${token}` : token,
      }));
      toast.success(`Variabel ${label} disisipkan`);
    } else {
      addTextLayer("token", token);
      toast.success(`Layer ${label} ditambahkan`);
    }
  };

  const addPngLayer = (asset) => {
    if (!asset?.url) return;
    const ratio = (asset.width || 300) / Math.max(1, asset.height || 300);
    const baseW = Math.min(360, Math.max(180, asset.width || 280));
    const baseH = Math.round(baseW / ratio);
    const newLayer = {
      id: `lyr_img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: "image",
      name: asset.name || "Objek PNG",
      url: asset.url,
      x: 450,
      y: 600,
      width: baseW,
      height: Math.max(40, Math.min(800, baseH)),
      opacity: 1,
      rotation: 0,
      flipX: false,
      locked: false,
      hidden: false,
    };
    commitDraft((prev) => ({ ...prev, layers: [...(prev.layers || []), newLayer] }));
    setSelectedLayerId(newLayer.id);
    setOpenPopover(null);
  };

  const duplicateSelectedLayer = useCallback(() => {
    if (!selectedLayer) return;
    const copy = {
      ...JSON.parse(JSON.stringify(selectedLayer)),
      id: `lyr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${selectedLayer.name || "Layer"} (Salinan)`,
      x: Math.min(CANVAS_W - 40, (selectedLayer.x || 450) + 28),
      y: Math.min(CANVAS_H - 40, (selectedLayer.y || 600) + 28),
      locked: false,
    };
    commitDraft((prev) => ({ ...prev, layers: [...(prev.layers || []), copy] }));
    setSelectedLayerId(copy.id);
  }, [selectedLayer, commitDraft]);

  const deleteLayerById = useCallback(
    (id) => {
      if (!id) return;
      commitDraft((prev) => ({
        ...prev,
        layers: (prev.layers || []).filter((l) => l.id !== id),
      }));
      if (selectedLayerId === id) {
        setSelectedLayerId(null);
        setInlineEditId(null);
      }
    },
    [selectedLayerId, commitDraft]
  );

  const reorderLayer = (id, dir) => {
    commitDraft((prev) => {
      const arr = [...(prev.layers || [])];
      const idx = arr.findIndex((l) => l.id === id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= arr.length) return prev;
      const [item] = arr.splice(idx, 1);
      arr.splice(target, 0, item);
      return { ...prev, layers: arr };
    });
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = String(e.target?.tagName || "").toLowerCase();
      const isEditingInput = tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;
      if (isEditingInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d" && selectedLayerId) {
        e.preventDefault();
        duplicateSelectedLayer();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedLayer && !selectedLayer.locked) {
        e.preventDefault();
        deleteLayerById(selectedLayer.id);
        return;
      }
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) &&
        selectedLayer &&
        !selectedLayer.locked
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 2;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        updateSelectedLayer((l) => ({ x: Math.round((l.x || 450) + dx), y: Math.round((l.y || 600) + dy) }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedLayerId, selectedLayer, handleUndo, handleRedo, duplicateSelectedLayer, deleteLayerById, updateSelectedLayer]);

  // Direct canvas pointer manipulation (drag / resize / rotate)
  const startLayerInteraction = (e, layer, mode) => {
    e.stopPropagation();
    setSelectedSlotIdx(null);
    setSelectedLayerId(layer.id);
    setOpenPopover(null);
    if (layer.locked) return;
    if (inlineEditId === layer.id) return;

    e.preventDefault();
    const box = layerBoxes[layer.id];
    const startX = e.clientX;
    const startY = e.clientY;
    dragStateRef.current = {
      mode,
      layerId: layer.id,
      startX,
      startY,
      origX: Number(layer.x ?? 450),
      origY: Number(layer.y ?? 600),
      origW: Number(layer.width ?? (box?.w || 300)),
      origH: Number(layer.height ?? (box?.h || 200)),
      origRot: Number(layer.rotation ?? 0),
      aspect: Number(layer.width || 240) / Math.max(1, Number(layer.height || 240)),
      moved: false,
    };

    const onMove = (ev) => {
      const st = dragStateRef.current;
      if (!st) return;
      const dxCanvas = (ev.clientX - st.startX) / zoom;
      const dyCanvas = (ev.clientY - st.startY) / zoom;
      if (Math.abs(dxCanvas) > 1 || Math.abs(dyCanvas) > 1) st.moved = true;

      if (st.mode === "move") {
        let nx = Math.round(st.origX + dxCanvas);
        let ny = Math.round(st.origY + dyCanvas);
        const snapV = Math.abs(nx - CANVAS_W / 2) <= 12;
        const snapH = Math.abs(ny - CANVAS_H / 2) <= 12;
        if (snapV) nx = CANVAS_W / 2;
        if (snapH) ny = CANVAS_H / 2;
        setSnapGuides({ v: snapV, h: snapH });
        setDraft((prev) => ({
          ...prev,
          layers: (prev.layers || []).map((l) => (l.id === st.layerId ? { ...l, x: nx, y: ny } : l)),
        }));
      } else if (st.mode === "resize-r") {
        const nw = Math.max(100, Math.min(880, Math.round(st.origW + dxCanvas * 2)));
        setDraft((prev) => ({
          ...prev,
          layers: (prev.layers || []).map((l) =>
            l.id === st.layerId
              ? l.type === "image"
                ? { ...l, width: nw, height: Math.max(32, Math.round(nw / st.aspect)) }
                : { ...l, width: nw }
              : l
          ),
        }));
      } else if (st.mode === "rotate") {
        const angleDelta = Math.round(dxCanvas * 0.45);
        let nextRot = (st.origRot + angleDelta) % 360;
        if (Math.abs(nextRot) <= 4) nextRot = 0;
        setDraft((prev) => ({
          ...prev,
          layers: (prev.layers || []).map((l) => (l.id === st.layerId ? { ...l, rotation: nextRot } : l)),
        }));
      }
    };

    const onUp = () => {
      const st = dragStateRef.current;
      dragStateRef.current = null;
      setSnapGuides({ v: false, h: false });
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (st?.moved) {
        setDraft((curr) => {
          setHistory((h) => {
            const sliced = h.slice(0, historyIdx + 1);
            const appended = [...sliced, cloneTemplate(curr)].slice(-40);
            setHistoryIdx(appended.length - 1);
            return appended;
          });
          return curr;
        });
        setDirty(true);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Direct canvas photo pan interaction (single portrait OR collage strip/grid slot)
  const startPhotoPanInteraction = (e, slotBox) => {
    e.stopPropagation();
    e.preventDefault();
    const slotKey = draft?.layout_mode === "collage" ? slotBox.idx : "single";
    setSelectedLayerId(null);
    setInlineEditId(null);
    setOpenPopover(null);
    setSelectedSlotIdx(slotKey);

    const orig = getSlotAdjust(slotKey);
    const state = {
      slotKey,
      startX: e.clientX,
      startY: e.clientY,
      origX: orig.x,
      origY: orig.y,
      origZoom: orig.zoom,
      photoW: Math.max(120, Number(slotBox.photoW || slotBox.w || 400)),
      photoH: Math.max(120, Number(slotBox.photoH || slotBox.h || 300)),
      moved: false,
    };

    const onMove = (ev) => {
      const dxCanvas = (ev.clientX - state.startX) / zoom;
      const dyCanvas = (ev.clientY - state.startY) / zoom;
      if (Math.abs(dxCanvas) > 2 || Math.abs(dyCanvas) > 2) state.moved = true;
      if (!state.moved) return;

      const deltaPanX = dxCanvas / Math.max(110, state.photoW * 0.45);
      const deltaPanY = dyCanvas / Math.max(110, state.photoH * 0.45);
      const nextX = Math.max(-1, Math.min(1, Number((state.origX + deltaPanX).toFixed(3))));
      const nextY = Math.max(-1, Math.min(1, Number((state.origY + deltaPanY).toFixed(3))));
      // If single 3:4 portrait is at 1.0x zoom, gently bump to 1.15x on first drag so panning is visibly responsive
      const nextZoom = state.slotKey === "single" && state.origZoom <= 1.01 ? 1.15 : state.origZoom;

      updateSlotAdjust(state.slotKey, { x: nextX, y: nextY, zoom: nextZoom }, { recordHistory: false });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (state.moved) {
        setDraft((curr) => {
          setHistory((h) => {
            const sliced = h.slice(0, historyIdx + 1);
            const appended = [...sliced, cloneTemplate(curr)].slice(-40);
            setHistoryIdx(appended.length - 1);
            return appended;
          });
          return curr;
        });
        setDirty(true);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Upload Custom Font (.ttf, .otf, .woff, .woff2)
  const handleFontFileSelected = async (file) => {
    if (!file) return;
    const ext = String(file.name || "").split(".").pop()?.toLowerCase() || "";
    if (!["ttf", "otf", "woff", "woff2"].includes(ext)) {
      toast.error("Format font harus .ttf, .otf, .woff, atau .woff2");
      return;
    }
    const cleanName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 60) || "Custom Font";
    setUploadingFont(true);
    try {
      const up = await uploadFile(file, { skipCompress: true });
      const { data: savedFont } = await api.post("/mini-studio/fonts", {
        name: cleanName,
        file_id: up.id,
        url: up.url,
        format: ext === "ttf" ? "truetype" : ext === "otf" ? "opentype" : ext,
      });
      await loadCustomFontsIntoDocument([savedFont]);
      setFontsLoadedTick((x) => x + 1);
      if (selectedLayer?.type === "text" && !selectedLayer.locked) {
        updateSelectedLayer({ fontFamily: savedFont.family });
      }
      toast.success(`Font "${savedFont.name}" berhasil diinstal dan siap dipakai.`);
      onOverviewChanged?.();
    } catch (err) {
      toast.error(errMsg(err, "Gagal menginstal font kustom."));
    } finally {
      setUploadingFont(false);
    }
  };

  // Upload Transparent PNG Overlay
  const handlePngFileSelected = async (file) => {
    if (!file) return;
    if (!String(file.type || "").startsWith("image/")) {
      toast.error("Pilih berkas gambar PNG atau WebP.");
      return;
    }
    setUploadingPng(true);
    try {
      // Measure natural dimensions before upload
      const dims = await new Promise((resolve) => {
        const tmpUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(tmpUrl);
          resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 400 });
        };
        img.onerror = () => {
          URL.revokeObjectURL(tmpUrl);
          resolve({ width: 400, height: 400 });
        };
        img.src = tmpUrl;
      });
      const up = await uploadFile(file, { skipCompress: true });
      const cleanName = file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Objek PNG";
      const { data: savedAsset } = await api.post("/mini-studio/assets", {
        name: cleanName,
        file_id: up.id,
        url: up.url,
        width: dims.width,
        height: dims.height,
      });
      addPngLayer(savedAsset);
      toast.success(`Objek "${savedAsset.name}" ditambahkan ke galeri & kanvas.`);
      onOverviewChanged?.();
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah objek PNG."));
    } finally {
      setUploadingPng(false);
    }
  };

  // Upload Dummy Preview Photo (Single 3:4 OR Collage Slot 1–4)
  const handleDummySingleSelected = useCallback(
    async (file) => {
      if (!file) return;
      if (!String(file.type || "").startsWith("image/")) {
        toast.error("Pilih berkas gambar (JPG, PNG, atau WebP).");
        return;
      }
      setUploadingDummy(true);
      try {
        const up = await uploadFile(file, { skipCompress: true });
        commitDraft((prev) => ({ ...prev, dummy_photo_url: up.url || `/api/files/${up.id}` }));
        setPreviewEmpId("__dummy__");
        toast.success("Foto dummy pratinjau ditempel ke template.");
      } catch (err) {
        toast.error(errMsg(err, "Gagal menempelkan foto dummy."));
      } finally {
        setUploadingDummy(false);
      }
    },
    [commitDraft]
  );

  const handleDummyCollageSelected = useCallback(
    async (files, startSlot = 0) => {
      const validFiles = Array.from(files || [])
        .filter((f) => String(f.type || "").startsWith("image/"))
        .slice(0, 4);
      if (validFiles.length === 0) {
        toast.error("Pilih berkas gambar (JPG, PNG, atau WebP).");
        return;
      }
      setUploadingDummy(true);
      try {
        const uploadedUrls = [];
        for (const f of validFiles) {
          const up = await uploadFile(f, { skipCompress: true });
          uploadedUrls.push(up.url || `/api/files/${up.id}`);
        }
        commitDraft((prev) => {
          const next = Array.isArray(prev.dummy_collage_photos) ? [...prev.dummy_collage_photos] : [];
          while (next.length < 4) next.push("");
          uploadedUrls.forEach((url, offset) => {
            const idx = (startSlot + offset) % 4;
            next[idx] = url;
          });
          // Trim trailing empty slots
          while (next.length > 0 && !next[next.length - 1]) next.pop();
          return { ...prev, dummy_collage_photos: next };
        });
        toast.success(
          uploadedUrls.length > 1
            ? `${uploadedUrls.length} foto dummy kolase ditempel ke template.`
            : `Foto dummy Slot ${startSlot + 1} ditempel ke template.`
        );
      } catch (err) {
        toast.error(errMsg(err, "Gagal menempelkan foto dummy kolase."));
      } finally {
        setUploadingDummy(false);
      }
    },
    [commitDraft]
  );

  // Support Ctrl+V / Cmd+V pasting an image directly onto the template as a dummy preview photo
  useEffect(() => {
    const onPaste = (e) => {
      const tag = String(e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => String(it.type || "").startsWith("image/"));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (!file) return;
      e.preventDefault();
      if (draft?.layout_mode === "collage") {
        const existing = Array.isArray(draft.dummy_collage_photos) ? draft.dummy_collage_photos : [];
        let targetIdx = existing.findIndex((u) => !u);
        if (targetIdx === -1) targetIdx = existing.length < 4 ? existing.length : 0;
        void handleDummyCollageSelected([file], targetIdx);
      } else {
        void handleDummySingleSelected(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [draft?.layout_mode, draft?.dummy_collage_photos, handleDummySingleSelected, handleDummyCollageSelected]);

  const handleSaveTemplate = async () => {
    if (!draft?.name?.trim()) {
      toast.error("Nama template wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      let saved;
      if (draft.id) {
        const { data } = await api.patch(`/mini-studio/templates/${draft.id}`, draft);
        saved = data;
      } else {
        const { data } = await api.post("/mini-studio/templates", draft);
        saved = data;
      }
      setDraft(cloneTemplate(saved));
      setDirty(false);
      try {
        localStorage.removeItem(CANVA_DRAFT_KEY);
      } catch {}
      toast.success(`Template "${saved.name}" tersimpan.`);
      onOverviewChanged?.();
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan template."));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async (tpl) => {
    if (!tpl?.id) return;
    try {
      await api.delete(`/mini-studio/templates/${tpl.id}`);
      toast.success(`Template "${tpl.name}" dihapus.`);
      if (draft?.id === tpl.id) {
        const nextTpl = templates.find((t) => t.id !== tpl.id);
        const target = nextTpl ? cloneTemplate(nextTpl) : makeNewBlankTemplate("custom", "single");
        setDraft(target);
        setHistory([target]);
        setHistoryIdx(0);
        setSelectedLayerId(null);
        setDirty(false);
      }
      onOverviewChanged?.();
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus template."));
    }
  };

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const blob = await renderTemplateToBlob(draft, previewContext, "image/png", 0.95);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const slug = String(draft.name || "mini-studio")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      a.download = `${slug || "mini-studio"}-3x4.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Gambar 900×1200 PNG berhasil diunduh.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengekspor PNG."));
    } finally {
      setDownloading(false);
    }
  };

  const handleSelectExistingTemplate = (tpl) => {
    const cloned = cloneTemplate(tpl);
    setDraft(cloned);
    setHistory([cloned]);
    setHistoryIdx(0);
    setSelectedLayerId(null);
    setSelectedSlotIdx(null);
    setInlineEditId(null);
    setDirty(false);
    setOpenPopover(null);
  };

  const filteredTemplates = useMemo(() => {
    if (tplCatFilter === "all") return templates;
    if (tplCatFilter === "other") {
      return templates.filter((t) => t.category !== "birthday" && t.category !== "anniversary");
    }
    return templates.filter((t) => t.category === tplCatFilter);
  }, [templates, tplCatFilter]);

  const railItems = [
    { id: "templates", label: "Template", icon: LayoutTemplate },
    { id: "text", label: "Teks", icon: Type },
    { id: "uploads", label: "Unggahan", icon: Upload },
    { id: "background", label: "Latar", icon: SlidersHorizontal },
    { id: "layers", label: "Layer", icon: Layers },
  ];

  const allFontOptions = useMemo(() => {
    const custom = (fonts || []).map((f) => ({ family: f.family, label: f.name, custom: true }));
    const builtIn = BUILT_IN_FONTS.map((f) => ({ family: f.family, label: f.label, custom: false }));
    return { custom, builtIn };
  }, [fonts]);

  const fontSelectGroups = useMemo(() => {
    const groups = [];
    if (allFontOptions.custom.length > 0) {
      groups.push({
        label: "Font Kustom Terinstal",
        options: allFontOptions.custom.map((f) => ({ value: f.family, label: f.label })),
      });
    }
    groups.push({
      label: "Font Bawaan",
      options: allFontOptions.builtIn.map((f) => ({ value: f.family, label: f.label })),
    });
    return groups;
  }, [allFontOptions]);

  const previewEmployeeOptions = useMemo(() => {
    const opts = [
      {
        value: "__dummy__",
        label: draft?.dummy_photo_url ? "Foto Dummy Template" : "Contoh Dummy (Alya)",
      },
    ];
    (employees || []).forEach((emp) => {
      opts.push({
        value: emp.user_id,
        label: `${emp.name}${emp.portrait_photo_url ? " · Foto 3:4" : ""}`,
      });
    });
    return opts;
  }, [employees, draft?.dummy_photo_url]);

  const collageStyle = draft?.collage_config?.style === "grid_cards" ? "grid_cards" : "editorial_strips";

  return (
    <div
      className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xs min-h-[720px] h-[calc(100vh-220px)]"
      data-testid="canva-studio-editor"
    >
      {/* Hidden upload inputs */}
      <input
        ref={fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFontFileSelected(f);
          e.target.value = "";
        }}
      />
      <input
        ref={pngInputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handlePngFileSelected(f);
          e.target.value = "";
        }}
      />
      <input
        ref={dummySingleInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleDummySingleSelected(f);
          e.target.value = "";
        }}
      />
      <input
        ref={dummyCollageSlotInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleDummyCollageSelected(e.target.files, dummySlotTarget);
          e.target.value = "";
        }}
      />
      <input
        ref={dummyCollageBatchInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleDummyCollageSelected(e.target.files, 0);
          e.target.value = "";
        }}
      />

      {/* CONTEXTUAL TOP FORMATTING TOOLBAR (Canva-style) */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3.5 border-b border-border bg-surface px-5 py-3.5 min-h-[66px]">
        {selectedLayer?.type === "text" ? (
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            {/* Font Picker + Quick Install Font */}
            <div className="flex items-center gap-1.5">
              <AppSelect
                value={selectedLayer.fontFamily || "Plus Jakarta Sans"}
                onValueChange={(val) => updateSelectedLayer({ fontFamily: val })}
                disabled={selectedLayer.locked}
                groups={fontSelectGroups}
                className="h-9 w-44 text-xs font-semibold"
                title="Pilih Font"
              />
              <button
                type="button"
                disabled={uploadingFont}
                onClick={() => fontInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
                title="Instal font tambahan (.ttf, .otf, .woff, .woff2)"
              >
                {uploadingFont ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                <span className="hidden sm:inline">Font</span>
              </button>
            </div>

            <div className="h-5 w-px bg-border mx-0.5" />

            {/* Font Size Stepper */}
            <div className="inline-flex items-center rounded-full border border-border bg-surface2/50 h-9 overflow-hidden">
              <button
                type="button"
                disabled={selectedLayer.locked}
                onClick={() => updateSelectedLayer((l) => ({ fontSize: Math.max(10, Number(l.fontSize || 44) - 2) }))}
                className="h-full px-2.5 text-xs font-bold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                −
              </button>
              <input
                type="number"
                min={10}
                max={220}
                disabled={selectedLayer.locked}
                value={Math.round(selectedLayer.fontSize || 44)}
                onChange={(e) => updateSelectedLayer({ fontSize: Math.max(10, Math.min(220, Number(e.target.value) || 24)) })}
                className="w-11 bg-transparent text-center text-xs font-bold text-ink tabular-nums outline-none"
              />
              <button
                type="button"
                disabled={selectedLayer.locked}
                onClick={() => updateSelectedLayer((l) => ({ fontSize: Math.min(220, Number(l.fontSize || 44) + 2) }))}
                className="h-full px-2.5 text-xs font-bold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                +
              </button>
            </div>

            {/* Auto-Fit Toggle */}
            <button
              type="button"
              disabled={selectedLayer.locked}
              onClick={() => updateSelectedLayer((l) => ({ autoFit: !l.autoFit }))}
              title="Auto-Fit: otomatis mengecilkan font agar nama karyawan panjang tetap muat"
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                selectedLayer.autoFit
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border bg-surface text-sub hover:text-ink"
              }`}
            >
              <MoveHorizontal size={13} />
              <span>Auto-Fit</span>
            </button>

            <div className="h-5 w-px bg-border mx-0.5" />

            {/* Color Picker */}
            <label
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface hover:bg-surface2 cursor-pointer"
              title="Warna Teks"
            >
              <span
                className="h-4.5 w-4.5 rounded-full border border-black/20"
                style={{ backgroundColor: selectedLayer.color || "#FFFFFF" }}
              />
              <input
                type="color"
                disabled={selectedLayer.locked}
                value={selectedLayer.color || "#FFFFFF"}
                onChange={(e) => updateSelectedLayer({ color: e.target.value })}
                className="sr-only"
              />
            </label>

            {/* Bold / Italic / Uppercase */}
            <button
              type="button"
              disabled={selectedLayer.locked}
              onClick={() => updateSelectedLayer((l) => ({ fontWeight: Number(l.fontWeight || 400) >= 700 ? 400 : 800 }))}
              title="Tebal (Bold)"
              className={`flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer ${
                Number(selectedLayer.fontWeight || 400) >= 700 ? "bg-surface2 text-brand" : "text-sub hover:bg-surface2 hover:text-ink"
              }`}
            >
              <Bold size={15} />
            </button>
            <button
              type="button"
              disabled={selectedLayer.locked}
              onClick={() => updateSelectedLayer((l) => ({ fontStyle: l.fontStyle === "italic" ? "normal" : "italic" }))}
              title="Miring (Italic)"
              className={`flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer ${
                selectedLayer.fontStyle === "italic" ? "bg-surface2 text-brand" : "text-sub hover:bg-surface2 hover:text-ink"
              }`}
            >
              <Italic size={15} />
            </button>
            <button
              type="button"
              disabled={selectedLayer.locked}
              onClick={() =>
                updateSelectedLayer((l) => ({
                  textTransform: l.textTransform === "uppercase" ? "none" : "uppercase",
                }))
              }
              title="Huruf Kapital (Uppercase)"
              className={`flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer ${
                selectedLayer.textTransform === "uppercase" ? "bg-surface2 text-brand" : "text-sub hover:bg-surface2 hover:text-ink"
              }`}
            >
              <CaseUpper size={16} />
            </button>

            {/* Align */}
            <button
              type="button"
              disabled={selectedLayer.locked}
              onClick={() => {
                const order = ["left", "center", "right"];
                const next = order[(order.indexOf(selectedLayer.align || "center") + 1) % 3];
                updateSelectedLayer({ align: next });
              }}
              title="Perataan Teks"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              {selectedLayer.align === "left" ? (
                <AlignLeft size={15} />
              ) : selectedLayer.align === "right" ? (
                <AlignRight size={15} />
              ) : (
                <AlignCenter size={15} />
              )}
            </button>

            {/* Spacing Popover (Kerning & Line Height) — wide & roomy */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPopover((p) => (p === "spacing" ? null : "spacing"))}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  openPopover === "spacing"
                    ? "border-brand bg-brand/10 text-brand"
                    : "border-border bg-surface text-ink hover:bg-surface2"
                }`}
              >
                <span>Spasi & Kerning</span>
              </button>
              {openPopover === "spacing" && (
                <div className="absolute left-0 top-12 z-40 w-[348px] sm:w-[376px] rounded-2xl border border-border bg-surface p-5 shadow-xl space-y-5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-bold text-ink">Kerning (Jarak Huruf)</span>
                      <span className="rounded-md bg-surface2 px-2 py-0.5 font-bold text-ink tabular-nums">
                        {Number(selectedLayer.letterSpacing || 0)} px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-4}
                      max={24}
                      step={0.5}
                      value={Number(selectedLayer.letterSpacing || 0)}
                      onChange={(e) => updateSelectedLayer({ letterSpacing: Number(e.target.value) })}
                      className="w-full accent-brand cursor-pointer"
                    />
                    <div className="flex items-center gap-2 pt-0.5">
                      {[
                        { v: -1, l: "Rapat (-1)" },
                        { v: 0, l: "Normal (0)" },
                        { v: 3, l: "Lebar (3)" },
                        { v: 7, l: "Ekstra (7)" },
                      ].map((preset) => (
                        <button
                          key={preset.v}
                          type="button"
                          onClick={() => updateSelectedLayer({ letterSpacing: preset.v })}
                          className={`inline-flex h-8 flex-1 items-center justify-center rounded-lg border px-2 text-[11px] font-semibold cursor-pointer ${
                            Number(selectedLayer.letterSpacing || 0) === preset.v
                              ? "border-brand bg-brand/10 text-brand"
                              : "border-border bg-surface2/45 text-sub hover:text-ink"
                          }`}
                        >
                          {preset.l}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-border pt-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-bold text-ink">Jarak Baris (Line Height)</span>
                      <span className="rounded-md bg-surface2 px-2 py-0.5 font-bold text-ink tabular-nums">
                        {Number(selectedLayer.lineHeight || 1.2).toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.85}
                      max={2.2}
                      step={0.05}
                      value={Number(selectedLayer.lineHeight || 1.2)}
                      onChange={(e) => updateSelectedLayer({ lineHeight: Number(e.target.value) })}
                      className="w-full accent-brand cursor-pointer"
                    />
                    <div className="flex items-center gap-2 pt-0.5">
                      {[
                        { v: 0.95, l: "0.95×" },
                        { v: 1.15, l: "1.15×" },
                        { v: 1.35, l: "1.35×" },
                        { v: 1.6, l: "1.60×" },
                      ].map((preset) => (
                        <button
                          key={preset.v}
                          type="button"
                          onClick={() => updateSelectedLayer({ lineHeight: preset.v })}
                          className={`inline-flex h-8 flex-1 items-center justify-center rounded-lg border px-2 text-[11px] font-semibold tabular-nums cursor-pointer ${
                            Math.abs(Number(selectedLayer.lineHeight || 1.2) - preset.v) < 0.03
                              ? "border-brand bg-brand/10 text-brand"
                              : "border-border bg-surface2/45 text-sub hover:text-ink"
                          }`}
                        >
                          {preset.l}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Effects Popover (Stroke, Shadow, Opacity) — wide & roomy */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPopover((p) => (p === "effects" ? null : "effects"))}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  openPopover === "effects"
                    ? "border-brand bg-brand/10 text-brand"
                    : "border-border bg-surface text-ink hover:bg-surface2"
                }`}
              >
                <Sparkles size={13} />
                <span>Efek</span>
              </button>
              {openPopover === "effects" && (
                <div className="absolute left-0 top-12 z-40 w-[340px] sm:w-[368px] rounded-2xl border border-border bg-surface p-5 shadow-xl space-y-5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-bold text-ink">Outline / Stroke</span>
                      <span className="rounded-md bg-surface2 px-2 py-0.5 font-bold text-ink tabular-nums">
                        {Number(selectedLayer.strokeWidth || 0)} px
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={0.5}
                        value={Number(selectedLayer.strokeWidth || 0)}
                        onChange={(e) => updateSelectedLayer({ strokeWidth: Number(e.target.value) })}
                        className="flex-1 accent-brand cursor-pointer"
                      />
                      <input
                        type="color"
                        value={selectedLayer.strokeColor || "#000000"}
                        onChange={(e) => updateSelectedLayer({ strokeColor: e.target.value })}
                        className="h-8 w-8 rounded-lg border border-border cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="space-y-2 border-t border-border pt-4">
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-bold text-ink">Drop Shadow</span>
                      <span className="rounded-md bg-surface2 px-2 py-0.5 font-bold text-ink tabular-nums">
                        {Number(selectedLayer.shadowBlur || 0)} px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      step={1}
                      value={Number(selectedLayer.shadowBlur || 0)}
                      onChange={(e) => updateSelectedLayer({ shadowBlur: Number(e.target.value) })}
                      className="w-full accent-brand cursor-pointer"
                    />
                  </div>
                  <div className="space-y-2 border-t border-border pt-4">
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-bold text-ink">Opasitas</span>
                      <span className="rounded-md bg-surface2 px-2 py-0.5 font-bold text-ink tabular-nums">
                        {Math.round((selectedLayer.opacity ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={Number(selectedLayer.opacity ?? 1)}
                      onChange={(e) => updateSelectedLayer({ opacity: Number(e.target.value) })}
                      className="w-full accent-brand cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : selectedLayer?.type === "image" ? (
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="text-xs font-bold text-ink truncate max-w-[160px]">
              PNG · {selectedLayer.name}
            </span>
            <div className="h-5 w-px bg-border" />
            <button
              type="button"
              disabled={selectedLayer.locked}
              onClick={() => updateSelectedLayer((l) => ({ flipX: !l.flipX }))}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                selectedLayer.flipX ? "border-brand bg-brand/10 text-brand" : "border-border text-ink hover:bg-surface2"
              }`}
            >
              <FlipHorizontal2 size={13} />
              <span>Flip</span>
            </button>
            <div className="flex items-center gap-2.5 rounded-full border border-border bg-surface2/40 px-3.5 h-9">
              <span className="text-xs font-semibold text-sub">Opasitas</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                disabled={selectedLayer.locked}
                value={Number(selectedLayer.opacity ?? 1)}
                onChange={(e) => updateSelectedLayer({ opacity: Number(e.target.value) })}
                className="w-24 accent-brand cursor-pointer"
              />
              <span className="text-xs font-bold text-ink tabular-nums w-9 text-right">
                {Math.round((selectedLayer.opacity ?? 1) * 100)}%
              </span>
            </div>
            {Number(selectedLayer.rotation || 0) !== 0 && (
              <button
                type="button"
                disabled={selectedLayer.locked}
                onClick={() => updateSelectedLayer({ rotation: 0 })}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
              >
                <RotateCw size={12} />
                <span>Reset 0°</span>
              </button>
            )}
          </div>
        ) : selectedSlotIdx !== null ? (
          /* Photo Slot Framing & Quick Strip Typography Toolbar */
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand/10 px-3.5 text-xs font-bold text-brand whitespace-nowrap">
              <Move size={13} />
              <span>
                {selectedSlotIdx === "single" ? "Atur Foto Potret 3:4" : `Atur Foto Slot ${Number(selectedSlotIdx) + 1}`}
              </span>
            </span>

            <div className="flex items-center gap-2.5 rounded-full border border-border bg-surface2/45 px-3.5 h-9">
              <span className="text-xs font-semibold text-sub">Zoom</span>
              <input
                type="range"
                min={1}
                max={2.6}
                step={0.05}
                value={getSlotAdjust(selectedSlotIdx).zoom}
                onChange={(e) => updateSlotAdjust(selectedSlotIdx, { zoom: Number(e.target.value) })}
                className="w-24 accent-brand cursor-pointer"
              />
              <span className="w-10 text-right text-xs font-bold text-ink tabular-nums">
                {Math.round(getSlotAdjust(selectedSlotIdx).zoom * 100)}%
              </span>
            </div>

            <button
              type="button"
              onClick={() => updateSlotAdjust(selectedSlotIdx, { x: 0, y: 0, zoom: 1 })}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
              title="Kembalikan posisi & zoom foto ke awal"
            >
              <RotateCcw size={13} />
              <span>Reset Posisi</span>
            </button>

            <button
              type="button"
              disabled={uploadingDummy}
              onClick={() => {
                if (selectedSlotIdx === "single") {
                  dummySingleInputRef.current?.click();
                } else {
                  setDummySlotTarget(Number(selectedSlotIdx));
                  dummyCollageSlotInputRef.current?.click();
                }
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
            >
              <Camera size={13} className="text-brand" />
              <span>Ganti Foto Dummy</span>
            </button>

            {draft.layout_mode === "collage" && (
              <>
                <div className="h-5 w-px bg-border" />
                <AppSelect
                  value={draft.collage_config?.nameFontFamily || "Plus Jakarta Sans"}
                  onValueChange={(val) =>
                    commitDraft((p) => ({
                      ...p,
                      collage_config: { ...p.collage_config, nameFontFamily: val },
                    }))
                  }
                  groups={fontSelectGroups}
                  className="h-9 w-40 text-xs font-semibold"
                  title="Font Nama Karyawan di Strip"
                />
                <label
                  className="relative flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                  title="Warna Nama Karyawan"
                >
                  <span
                    className="h-4 w-4 rounded-full border border-black/20"
                    style={{ backgroundColor: draft.collage_config?.slotLabelColor || "#F8F3E6" }}
                  />
                  <span>Nama</span>
                  <input
                    type="color"
                    value={draft.collage_config?.slotLabelColor || "#F8F3E6"}
                    onChange={(e) =>
                      commitDraft((p) => ({
                        ...p,
                        collage_config: { ...p.collage_config, slotLabelColor: e.target.value },
                      }))
                    }
                    className="sr-only"
                  />
                </label>
                <label
                  className="relative flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                  title="Warna Divisi & Aksen Strip"
                >
                  <span
                    className="h-4 w-4 rounded-full border border-black/20"
                    style={{ backgroundColor: draft.collage_config?.slotSubColor || "#FF5364" }}
                  />
                  <span>Aksen</span>
                  <input
                    type="color"
                    value={draft.collage_config?.slotSubColor || "#FF5364"}
                    onChange={(e) =>
                      commitDraft((p) => ({
                        ...p,
                        collage_config: {
                          ...p.collage_config,
                          slotSubColor: e.target.value,
                          accentColor: e.target.value,
                        },
                      }))
                    }
                    className="sr-only"
                  />
                </label>
              </>
            )}
          </div>
        ) : (
          /* Canvas / Template-level toolbar */
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <input
              value={draft.name || ""}
              onChange={(e) => commitDraft((p) => ({ ...p, name: e.target.value }), { recordHistory: false })}
              placeholder="Nama Template..."
              className="h-9 w-48 sm:w-56 rounded-full border border-border bg-surface2/55 px-4 text-xs font-bold text-ink outline-none focus:border-brand"
            />
            <AppSelect
              value={draft.category || "custom"}
              onValueChange={(nextCat) => {
                commitDraft((p) => ({
                  ...p,
                  category: nextCat,
                  layout_mode: nextCat === "anniversary" ? "collage" : p.layout_mode,
                  collage_config:
                    nextCat === "anniversary"
                      ? { style: "editorial_strips", ...p.collage_config }
                      : p.collage_config,
                }));
              }}
              options={STUDIO_TEMPLATE_CATEGORIES}
              className="h-9 w-40 text-xs font-semibold"
              title="Kategori Template"
            />
            <div className="inline-flex h-9 items-center rounded-full border border-border bg-surface2/50 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => commitDraft((p) => ({ ...p, layout_mode: "single" }))}
                className={`h-7 rounded-full px-3 whitespace-nowrap cursor-pointer transition-colors ${
                  draft.layout_mode !== "collage" ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                }`}
              >
                Potret 3:4
              </button>
              <button
                type="button"
                onClick={() =>
                  commitDraft((p) => ({
                    ...p,
                    layout_mode: "collage",
                    collage_config: { style: "editorial_strips", ...p.collage_config },
                  }))
                }
                className={`h-7 rounded-full px-3 whitespace-nowrap cursor-pointer transition-colors ${
                  draft.layout_mode === "collage" ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                }`}
              >
                Kolase 1–4
              </button>
            </div>

            {/* Caption Editor Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPopover((p) => (p === "caption" ? null : "caption"))}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  openPopover === "caption"
                    ? "border-brand bg-brand/10 text-brand"
                    : "border-border bg-surface text-ink hover:bg-surface2"
                }`}
              >
                <MessageSquareText size={13} />
                <span>Caption</span>
              </button>
              {openPopover === "caption" && (
                <div className="absolute left-0 top-11 z-40 w-80 sm:w-96 rounded-2xl border border-border bg-surface p-4 shadow-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-ink">Template Caption Beranda (ASLI Assistant)</p>
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="text-xs font-semibold text-brand hover:underline cursor-pointer"
                    >
                      Selesai
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={draft.caption_template || ""}
                    onChange={(e) =>
                      commitDraft((p) => ({ ...p, caption_template: e.target.value }), { recordHistory: false })
                    }
                    placeholder="Tulis ucapan otomatis di sini..."
                    className="w-full rounded-xl border border-border bg-surface2/60 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {["{{mention}}", "{{mentions}}", "{{nama}}", "{{divisi}}", "{{bulan}}", "{{tahun}}", "{{perusahaan}}"].map(
                      (tok) => (
                        <button
                          key={tok}
                          type="button"
                          onClick={() =>
                            commitDraft(
                              (p) => ({
                                ...p,
                                caption_template: `${p.caption_template || ""}${p.caption_template ? " " : ""}${tok}`,
                              }),
                              { recordHistory: false }
                            )
                          }
                          className="rounded-lg border border-border bg-surface2 px-2 py-1 text-[11px] font-semibold text-ink hover:border-brand/50 cursor-pointer"
                        >
                          {tok}
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => commitDraft((p) => ({ ...p, is_default: !p.is_default }))}
              title="Jadikan template utama untuk kategori ini"
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                draft.is_default
                  ? "border-amber-400/70 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                  : "border-border bg-surface text-sub hover:text-ink"
              }`}
            >
              <Star size={13} className={draft.is_default ? "fill-current" : ""} />
              <span>Utama</span>
            </button>
          </div>
        )}

        {/* Right side toolbar actions: Layer quick actions OR Save/Download/Publish */}
        <div className="flex items-center gap-2 shrink-0">
          {selectedLayer ? (
            <>
              <button
                type="button"
                onClick={() => reorderLayer(selectedLayer.id, 1)}
                title="Naikkan Layer"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                onClick={() => reorderLayer(selectedLayer.id, -1)}
                title="Turunkan Layer"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                <ArrowDown size={15} />
              </button>
              <button
                type="button"
                onClick={duplicateSelectedLayer}
                title="Duplikat (Ctrl+D)"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                <Copy size={15} />
              </button>
              <button
                type="button"
                onClick={() => updateSelectedLayer((l) => ({ locked: !l.locked }))}
                title={selectedLayer.locked ? "Buka Kunci" : "Kunci Layer"}
                className={`flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer ${
                  selectedLayer.locked ? "bg-amber-500/15 text-amber-600" : "text-sub hover:bg-surface2 hover:text-ink"
                }`}
              >
                {selectedLayer.locked ? <Lock size={15} /> : <Unlock size={15} />}
              </button>
              <button
                type="button"
                disabled={selectedLayer.locked}
                onClick={() => deleteLayerById(selectedLayer.id)}
                title="Hapus Layer"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-40"
              >
                <Trash2 size={15} />
              </button>
              <div className="h-5 w-px bg-border mx-0.5" />
              <button
                type="button"
                onClick={() => {
                  setSelectedLayerId(null);
                  setInlineEditId(null);
                  setOpenPopover(null);
                }}
                className="inline-flex h-9 items-center rounded-full border border-border px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
              >
                Selesai
              </button>
            </>
          ) : selectedSlotIdx !== null ? (
            <button
              type="button"
              onClick={() => setSelectedSlotIdx(null)}
              className="btn-accent inline-flex h-9 items-center rounded-full px-4 text-xs font-bold cursor-pointer"
            >
              Selesai Atur Foto
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPng}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                <span className="hidden sm:inline">Unduh PNG</span>
              </button>
              {onPublishCustom && (
                <button
                  type="button"
                  onClick={() => onPublishCustom(draft, previewContext)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-brand/40 bg-brand/8 px-3.5 text-xs font-semibold text-brand hover:bg-brand/15 whitespace-nowrap cursor-pointer"
                  title="Terbitkan hasil desain ini ke Beranda via ASLI Assistant"
                >
                  <Send size={14} />
                  <span className="hidden md:inline">Posting</span>
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveTemplate}
                className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                data-testid="studio-save-template-btn"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{saving ? "Menyimpan..." : dirty ? "Simpan*" : "Simpan"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* MAIN STUDIO BODY: Left Rail + Collapsible Drawer + Direct Canvas */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Thin Canva-style Left Icon Rail — roomy & breathable */}
        <aside className="flex w-[78px] shrink-0 flex-col items-center gap-2 border-r border-border bg-surface2/35 py-4 px-2">
          {railItems.map((item) => {
            const Icon = item.icon;
            const active = drawerOpen && activeRail === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (activeRail === item.id && drawerOpen) {
                    setDrawerOpen(false);
                  } else {
                    setActiveRail(item.id);
                    setDrawerOpen(true);
                  }
                }}
                className={`flex w-[62px] flex-col items-center justify-center gap-1.5 rounded-xl py-2.5 px-1.5 text-[10.5px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-surface text-brand shadow-xs border border-border"
                    : "text-sub hover:bg-surface/70 hover:text-ink"
                }`}
              >
                <Icon size={18} />
                <span className="leading-tight">{item.label}</span>
              </button>
            );
          })}
          <div className="mt-auto pt-2">
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              title={drawerOpen ? "Tutup panel kiri" : "Buka panel kiri"}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-sub hover:bg-surface hover:text-ink cursor-pointer"
            >
              {drawerOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
            </button>
          </div>
        </aside>

        {/* Collapsible Asset Drawer — generous padding & width */}
        {drawerOpen && (
          <aside className="w-[332px] shrink-0 overflow-y-auto border-r border-border bg-surface p-5 space-y-6">
            {activeRail === "templates" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-bold text-ink">Daftar Template</p>
                  <button
                    type="button"
                    onClick={() => {
                      const nextCat = tplCatFilter === "birthday" || tplCatFilter === "anniversary" ? tplCatFilter : "custom";
                      const fresh = makeNewBlankTemplate(nextCat, nextCat === "anniversary" ? "collage" : "single");
                      setDraft(fresh);
                      setHistory([fresh]);
                      setHistoryIdx(0);
                      setSelectedLayerId(null);
                      setSelectedSlotIdx(null);
                      setDirty(true);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand/10 px-3.5 text-xs font-bold text-brand hover:bg-brand/15 cursor-pointer whitespace-nowrap"
                  >
                    <Plus size={14} />
                    <span>Template Baru</span>
                  </button>
                </div>

                {/* Category Filter Tabs — spacious 2x2 grid so nothing crowds */}
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface2/60 p-1.5 text-xs font-semibold">
                  {[
                    { k: "all", l: "Semua" },
                    { k: "birthday", l: "Birthday" },
                    { k: "anniversary", l: "Anniversary" },
                    { k: "other", l: "Lainnya" },
                  ].map((f) => (
                    <button
                      key={f.k}
                      type="button"
                      onClick={() => setTplCatFilter(f.k)}
                      className={`inline-flex h-9 items-center justify-center rounded-lg px-2.5 cursor-pointer transition-colors ${
                        tplCatFilter === f.k ? "bg-surface text-ink shadow-xs font-bold" : "text-sub hover:text-ink"
                      }`}
                    >
                      {f.l}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5">
                  {filteredTemplates.map((tpl) => {
                    const isCurrent = draft?.id === tpl.id;
                    const catLabel =
                      STUDIO_TEMPLATE_CATEGORIES.find((c) => c.value === tpl.category)?.label || tpl.category;
                    return (
                      <div
                        key={tpl.id}
                        onClick={() => handleSelectExistingTemplate(tpl)}
                        className={`group rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                          isCurrent
                            ? "border-brand bg-brand/6 shadow-xs"
                            : "border-border bg-surface2/30 hover:border-brand/40 hover:bg-surface2/60"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className="mt-0.5 h-8 w-6 shrink-0 rounded-md border border-black/15"
                              style={{ backgroundColor: tpl.backgroundColor || "#0F172A" }}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-ink truncate flex items-center gap-1.5">
                                {tpl.is_default && <Star size={12} className="text-amber-500 fill-amber-500 shrink-0" />}
                                <span className="truncate">{tpl.name}</span>
                              </p>
                              <p className="text-[11px] text-sub mt-1">
                                {catLabel} · {tpl.layout_mode === "collage" ? "Kolase 1–4" : "Potret 3:4"}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteTemplate(tpl);
                            }}
                            title="Hapus template"
                            className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-sub hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-opacity cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {filteredTemplates.length === 0 && (
                    <p className="py-8 text-center text-xs text-sub">
                      Belum ada template di kategori ini. Klik <strong>+ Template Baru</strong> untuk membuat.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeRail === "text" && (
              <div className="space-y-5">
                {/* Dedicated Anniversary / Collage Strip Typography & Color Controls */}
                {draft.layout_mode === "collage" && (
                  <div className="rounded-2xl border border-brand/25 bg-brand/[0.03] p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-ink">Teks Strip Karyawan</p>
                        <p className="text-[11px] text-sub mt-0.5">Nama, jabatan, divisi & warna aksen kolase</p>
                      </div>
                      {(draft.layers || []).some((l) => l.type === "text") && (
                        <button
                          type="button"
                          onClick={() => {
                            const firstText = (draft.layers || []).find((l) => l.type === "text" && !l.hidden);
                            if (firstText) {
                              setSelectedSlotIdx(null);
                              setSelectedLayerId(firstText.id);
                            }
                          }}
                          className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-ink hover:border-brand hover:text-brand cursor-pointer whitespace-nowrap"
                          title="Pilih teks judul tengah untuk ubah font & warna di toolbar atas"
                        >
                          Edit Judul Tengah
                        </button>
                      )}
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold text-sub">Font Nama Karyawan</label>
                        <AppSelect
                          value={draft.collage_config?.nameFontFamily || "Plus Jakarta Sans"}
                          onValueChange={(val) =>
                            commitDraft((p) => ({
                              ...p,
                              collage_config: { ...p.collage_config, nameFontFamily: val },
                            }))
                          }
                          groups={fontSelectGroups}
                          className="h-9 w-full text-xs font-semibold"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold text-sub">Font Jabatan & Divisi</label>
                        <AppSelect
                          value={draft.collage_config?.subFontFamily || "Plus Jakarta Sans"}
                          onValueChange={(val) =>
                            commitDraft((p) => ({
                              ...p,
                              collage_config: { ...p.collage_config, subFontFamily: val },
                            }))
                          }
                          groups={fontSelectGroups}
                          className="h-9 w-full text-xs font-semibold"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-sub">Ukuran Nama</span>
                          <span className="font-bold text-ink tabular-nums">
                            {Math.round(Number(draft.collage_config?.nameFontScale ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.7}
                          max={1.4}
                          step={0.05}
                          value={Number(draft.collage_config?.nameFontScale ?? 1)}
                          onChange={(e) =>
                            commitDraft((p) => ({
                              ...p,
                              collage_config: { ...p.collage_config, nameFontScale: Number(e.target.value) },
                            }))
                          }
                          className="w-full accent-brand cursor-pointer"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-sub">Warna Nama</span>
                          <label className="flex h-9 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 cursor-pointer hover:border-brand/50">
                            <span
                              className="h-5 w-5 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: draft.collage_config?.slotLabelColor || "#F8F3E6" }}
                            />
                            <span className="text-[11px] font-mono font-semibold text-ink uppercase truncate">
                              {draft.collage_config?.slotLabelColor || "#F8F3E6"}
                            </span>
                            <input
                              type="color"
                              value={draft.collage_config?.slotLabelColor || "#F8F3E6"}
                              onChange={(e) =>
                                commitDraft((p) => ({
                                  ...p,
                                  collage_config: { ...p.collage_config, slotLabelColor: e.target.value },
                                }))
                              }
                              className="sr-only"
                            />
                          </label>
                        </div>

                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-sub">Warna Jabatan, Divisi & Aksen</span>
                          <label className="flex h-9 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 cursor-pointer hover:border-brand/50">
                            <span
                              className="h-5 w-5 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: draft.collage_config?.slotSubColor || "#FF5364" }}
                            />
                            <span className="text-[11px] font-mono font-semibold text-ink uppercase truncate">
                              {draft.collage_config?.slotSubColor || "#FF5364"}
                            </span>
                            <input
                              type="color"
                              value={draft.collage_config?.slotSubColor || "#FF5364"}
                              onChange={(e) =>
                                commitDraft((p) => ({
                                  ...p,
                                  collage_config: {
                                    ...p.collage_config,
                                    slotSubColor: e.target.value,
                                    accentColor: e.target.value,
                                  },
                                }))
                              }
                              className="sr-only"
                            />
                          </label>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        <span className="block text-[11px] font-semibold text-sub">Preset Warna Aksen Cepat</span>
                        <div className="flex flex-wrap items-center gap-2">
                          {ACCENT_SWATCHES.map((sw) => (
                            <button
                              key={sw.hex}
                              type="button"
                              title={sw.label}
                              onClick={() =>
                                commitDraft((p) => ({
                                  ...p,
                                  collage_config: {
                                    ...p.collage_config,
                                    slotSubColor: sw.hex,
                                    accentColor: sw.hex,
                                  },
                                }))
                              }
                              className={`h-7 w-7 rounded-full border cursor-pointer transition-transform hover:scale-105 ${
                                (draft.collage_config?.slotSubColor || "#FF5364").toUpperCase() === sw.hex.toUpperCase()
                                  ? "ring-2 ring-brand ring-offset-2 border-transparent"
                                  : "border-border"
                              }`}
                              style={{ backgroundColor: sw.hex }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-ink">Tambah Blok Teks</p>
                  <button
                    type="button"
                    onClick={() => addTextLayer("heading")}
                    className="w-full rounded-xl border border-border bg-surface2/45 px-3.5 py-3 text-left hover:border-brand/50 hover:bg-surface2 cursor-pointer"
                  >
                    <span className="block text-base font-extrabold text-ink leading-tight">Tambahkan Judul</span>
                    <span className="text-[11px] text-sub">Ukuran besar · Display</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addTextLayer("subheading")}
                    className="w-full rounded-xl border border-border bg-surface2/45 px-3.5 py-2.5 text-left hover:border-brand/50 hover:bg-surface2 cursor-pointer"
                  >
                    <span className="block text-xs font-bold text-ink">Tambahkan Subjudul</span>
                    <span className="text-[11px] text-sub">Cocok untuk divisi atau jabatan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addTextLayer("body")}
                    className="w-full rounded-xl border border-border bg-surface2/45 px-3.5 py-2.5 text-left hover:border-brand/50 hover:bg-surface2 cursor-pointer"
                  >
                    <span className="block text-xs font-medium text-ink">Tambahkan Teks Kecil</span>
                    <span className="text-[11px] text-sub">Catatan, tanggal, atau footer</span>
                  </button>
                </div>

                <div className="space-y-2.5 border-t border-border pt-4">
                  <p className="text-xs font-bold text-ink">Variabel Otomatis (Auto-Rename)</p>
                  <p className="text-[11px] leading-relaxed text-sub">
                    Klik untuk menyisipkan. Saat dipakai untuk karyawan lain, teks ini otomatis berganti nama/divisi sendiri.
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {DYNAMIC_TOKENS.map((item) => (
                      <button
                        key={item.token}
                        type="button"
                        onClick={() => insertTokenOrCreate(item.token, item.label)}
                        className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2 text-left hover:border-brand/50 hover:bg-surface2/60 cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-ink">{item.label}</span>
                        <code className="text-[10.5px] font-mono text-brand">{item.token}</code>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeRail === "uploads" && (
              <div className="space-y-5">
                {/* Transparent PNG Overlays */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-ink">Objek PNG Transparan</p>
                    <span className="text-[10.5px] text-sub tabular-nums">{assets.length}</span>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingPng}
                    onClick={() => pngInputRef.current?.click()}
                    className="btn-accent flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {uploadingPng ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
                    <span>{uploadingPng ? "Mengunggah..." : "Unggah Objek PNG"}</span>
                  </button>
                  {assets.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2">
                      {assets.map((asset) => (
                        <div
                          key={asset.id}
                          onClick={() => addPngLayer(asset)}
                          className="group relative aspect-square overflow-hidden rounded-xl border border-border bg-[repeating-conic-gradient(#cbd5e1_0%_25%,#f8fafc_0%_50%)] dark:bg-[repeating-conic-gradient(#334155_0%_25%,#1e293b_0%_50%)] [background-size:14px_14px] p-2 hover:border-brand cursor-pointer"
                          title={`Klik untuk tempel "${asset.name}" ke kanvas`}
                        >
                          <img
                            src={fileUrl(asset.url)}
                            alt={asset.name}
                            className="h-full w-full object-contain"
                          />
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              try {
                                await api.delete(`/mini-studio/assets/${asset.id}`);
                                toast.success("Objek PNG dihapus.");
                                onOverviewChanged?.();
                              } catch (err) {
                                toast.error(errMsg(err, "Gagal menghapus objek."));
                              }
                            }}
                            className="absolute right-1 top-1 hidden group-hover:flex h-6 w-6 items-center justify-center rounded-md bg-black/70 text-white hover:bg-rose-600 cursor-pointer"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-border p-3 text-center text-[11px] text-sub">
                      Unggah logo, bingkai, stiker, atau dekorasi PNG transparan untuk ditempel di template mana pun.
                    </p>
                  )}
                </div>

                {/* Custom Fonts */}
                <div className="space-y-2.5 border-t border-border pt-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-ink">Font Kustom</p>
                    <span className="text-[10.5px] text-sub tabular-nums">{fonts.length}</span>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingFont}
                    onClick={() => fontInputRef.current?.click()}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface2/60 text-xs font-bold text-ink hover:border-brand/50 hover:bg-surface2 cursor-pointer disabled:opacity-60"
                  >
                    {uploadingFont ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                    <span>{uploadingFont ? "Menginstal..." : "Instal Font (.ttf / .otf / .woff2)"}</span>
                  </button>
                  {fonts.length > 0 ? (
                    <div className="space-y-1.5">
                      {fonts.map((f) => (
                        <div
                          key={f.id}
                          onClick={() => {
                            if (selectedLayer?.type === "text" && !selectedLayer.locked) {
                              updateSelectedLayer({ fontFamily: f.family });
                              toast.success(`Font "${f.name}" diterapkan.`);
                            } else {
                              toast.info("Klik layer teks terlebih dahulu untuk menerapkan font ini.");
                            }
                          }}
                          className="group flex items-center justify-between gap-2 rounded-lg border border-border bg-surface2/35 px-2.5 py-2 hover:border-brand/50 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p
                              className="text-xs font-bold text-ink truncate"
                              style={{ fontFamily: `"${f.family}", sans-serif` }}
                            >
                              {f.name}
                            </p>
                            <p className="text-[10px] text-sub uppercase">{f.format}</p>
                          </div>
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              try {
                                await api.delete(`/mini-studio/fonts/${f.id}`);
                                toast.success(`Font "${f.name}" dihapus.`);
                                onOverviewChanged?.();
                              } catch (err) {
                                toast.error(errMsg(err, "Gagal menghapus font."));
                              }
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 text-sub hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-sub leading-relaxed">
                      Belum ada font tambahan. Instal berkas font perusahaan Anda untuk dipakai di seluruh template.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeRail === "background" && (
              <div className="space-y-5">
                {/* Foto Dummy Preview (Single 3:4 OR Collage 1–4) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-ink">Foto Dummy Pratinjau</p>
                    <span className="text-[10.5px] text-sub">Khusus editor</span>
                  </div>

                  {draft.layout_mode === "collage" ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        {[0, 1, 2, 3].map((slotIdx) => {
                          const slotUrl = (draft.dummy_collage_photos || [])[slotIdx] || "";
                          return (
                            <div
                              key={`dummy_slot_${slotIdx}`}
                              onClick={() => {
                                setDummySlotTarget(slotIdx);
                                dummyCollageSlotInputRef.current?.click();
                              }}
                              className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-dashed border-border bg-surface2/45 hover:border-brand cursor-pointer flex flex-col items-center justify-center"
                              title={`Klik untuk tempel foto dummy Slot ${slotIdx + 1}`}
                            >
                              {slotUrl ? (
                                <>
                                  <img
                                    src={fileUrl(slotUrl)}
                                    alt={`Dummy ${slotIdx + 1}`}
                                    className="h-full w-full object-cover object-top"
                                  />
                                  <span className="absolute left-1.5 bottom-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                                    Slot {slotIdx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      commitDraft((p) => {
                                        const arr = [...(p.dummy_collage_photos || [])];
                                        arr[slotIdx] = "";
                                        while (arr.length > 0 && !arr[arr.length - 1]) arr.pop();
                                        return { ...p, dummy_collage_photos: arr };
                                      });
                                    }}
                                    className="absolute right-1.5 top-1.5 hidden group-hover:flex h-6 w-6 items-center justify-center rounded-md bg-black/75 text-white hover:bg-rose-600 cursor-pointer"
                                    title="Hapus foto dummy slot ini"
                                  >
                                    <X size={12} />
                                  </button>
                                </>
                              ) : (
                                <div className="flex flex-col items-center gap-1 text-sub group-hover:text-brand">
                                  <Camera size={16} />
                                  <span className="text-[10.5px] font-semibold">Slot {slotIdx + 1}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={uploadingDummy}
                          onClick={() => dummyCollageBatchInputRef.current?.click()}
                          className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface2/55 px-3 text-xs font-semibold text-ink hover:border-brand/50 hover:bg-surface2 cursor-pointer disabled:opacity-50"
                        >
                          {uploadingDummy ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={13} />}
                          <span>{uploadingDummy ? "Menempel..." : "Pilih 1–4 Foto"}</span>
                        </button>
                        {(draft.dummy_collage_photos || []).some(Boolean) && (
                          <button
                            type="button"
                            onClick={() => commitDraft((p) => ({ ...p, dummy_collage_photos: [] }))}
                            className="flex h-9 items-center justify-center rounded-xl border border-border px-3 text-xs font-semibold text-sub hover:text-rose-600 cursor-pointer"
                            title="Bersihkan semua foto dummy"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {draft.dummy_photo_url ? (
                        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface2/35 p-2.5">
                          <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-slate-900">
                            <img
                              src={fileUrl(draft.dummy_photo_url)}
                              alt="Foto Dummy"
                              className="h-full w-full object-cover object-top"
                            />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <p className="text-xs font-bold text-ink truncate">Foto Dummy Aktif</p>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={uploadingDummy}
                                onClick={() => dummySingleInputRef.current?.click()}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-3 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer"
                              >
                                Ganti
                              </button>
                              <button
                                type="button"
                                onClick={() => commitDraft((p) => ({ ...p, dummy_photo_url: "" }))}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-3 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                              >
                                Hapus
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={uploadingDummy}
                          onClick={() => dummySingleInputRef.current?.click()}
                          className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface2/45 px-3 text-xs font-semibold text-ink hover:border-brand hover:text-brand cursor-pointer disabled:opacity-50"
                        >
                          {uploadingDummy ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                          <span>{uploadingDummy ? "Menempel foto..." : "Tempel Foto Dummy (3:4)"}</span>
                        </button>
                      )}
                    </div>
                  )}
                  <p className="text-[11px] leading-relaxed text-sub">
                    Tip: Anda juga bisa langsung menekan <strong>Ctrl+V</strong> untuk menempel gambar dari clipboard. Foto dummy hanya tampil di editor.
                  </p>
                </div>

                {/* Canvas Background Swatches */}
                <div className="space-y-2.5 border-t border-border pt-4">
                  <p className="text-xs font-bold text-ink">Warna Latar Kanvas</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {BG_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          commitDraft((p) => ({
                            ...p,
                            backgroundColor: hex,
                            collage_config:
                              p.layout_mode === "collage"
                                ? { ...p.collage_config, slotLabelBg: hex }
                                : p.collage_config,
                          }))
                        }
                        className={`h-8 w-8 rounded-full border cursor-pointer transition-transform hover:scale-105 ${
                          draft.backgroundColor === hex ? "ring-2 ring-brand ring-offset-2 border-transparent" : "border-border"
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={draft.backgroundColor || "#0F172A"}
                      onChange={(e) =>
                        commitDraft((p) => ({
                          ...p,
                          backgroundColor: e.target.value,
                          collage_config:
                            p.layout_mode === "collage"
                              ? { ...p.collage_config, slotLabelBg: e.target.value }
                              : p.collage_config,
                        }))
                      }
                      className="h-8 w-8 rounded-full border border-border cursor-pointer"
                      title="Warna kustom"
                    />
                  </div>
                </div>

                {/* Scrim Overlays */}
                <div className="space-y-3 border-t border-border pt-4">
                  <p className="text-xs font-bold text-ink">Gradasi Scrim (Agar Teks Kontras)</p>
                  <div className="space-y-2.5 rounded-xl border border-border bg-surface2/35 p-3.5">
                    <label className="flex items-center justify-between text-xs font-semibold text-ink cursor-pointer">
                      <span>Scrim Atas</span>
                      <input
                        type="checkbox"
                        checked={Boolean(draft.scrim?.topEnabled)}
                        onChange={(e) =>
                          commitDraft((p) => ({ ...p, scrim: { ...p.scrim, topEnabled: e.target.checked } }))
                        }
                        className="accent-brand"
                      />
                    </label>
                    {draft.scrim?.topEnabled && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-sub">
                          <span>Kepekatan</span>
                          <span className="tabular-nums">{Math.round((draft.scrim.topOpacity ?? 0.4) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={Number(draft.scrim.topOpacity ?? 0.4)}
                          onChange={(e) =>
                            commitDraft((p) => ({ ...p, scrim: { ...p.scrim, topOpacity: Number(e.target.value) } }))
                          }
                          className="w-full accent-brand"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-border bg-surface2/35 p-3.5">
                    <label className="flex items-center justify-between text-xs font-semibold text-ink cursor-pointer">
                      <span>Scrim Bawah</span>
                      <input
                        type="checkbox"
                        checked={Boolean(draft.scrim?.bottomEnabled)}
                        onChange={(e) =>
                          commitDraft((p) => ({ ...p, scrim: { ...p.scrim, bottomEnabled: e.target.checked } }))
                        }
                        className="accent-brand"
                      />
                    </label>
                    {draft.scrim?.bottomEnabled && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-sub">
                          <span>Kepekatan</span>
                          <span className="tabular-nums">{Math.round((draft.scrim.bottomOpacity ?? 0.8) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={Number(draft.scrim.bottomOpacity ?? 0.8)}
                          onChange={(e) =>
                            commitDraft((p) => ({
                              ...p,
                              scrim: { ...p.scrim, bottomOpacity: Number(e.target.value) },
                            }))
                          }
                          className="w-full accent-brand"
                        />
                        <div className="flex items-center justify-between text-[11px] text-sub">
                          <span>Tinggi Area</span>
                          <span className="tabular-nums">{Math.round((draft.scrim.bottomHeight ?? 0.45) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={0.75}
                          step={0.02}
                          value={Number(draft.scrim.bottomHeight ?? 0.45)}
                          onChange={(e) =>
                            commitDraft((p) => ({
                              ...p,
                              scrim: { ...p.scrim, bottomHeight: Number(e.target.value) },
                            }))
                          }
                          className="w-full accent-brand"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Collage Layout Settings */}
                {draft.layout_mode === "collage" && (
                  <div className="space-y-3 border-t border-border pt-4">
                    <p className="text-xs font-bold text-ink">Gaya & Tata Letak Kolase</p>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          commitDraft((p) => ({
                            ...p,
                            collage_config: { ...p.collage_config, style: "editorial_strips" },
                          }))
                        }
                        className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-[11px] font-bold cursor-pointer transition-colors ${
                          collageStyle === "editorial_strips"
                            ? "border-brand bg-brand/8 text-brand"
                            : "border-border bg-surface2/35 text-sub hover:text-ink"
                        }`}
                      >
                        <Rows3 size={16} />
                        <span>Strip Editorial</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          commitDraft((p) => ({
                            ...p,
                            collage_config: { ...p.collage_config, style: "grid_cards" },
                          }))
                        }
                        className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-[11px] font-bold cursor-pointer transition-colors ${
                          collageStyle === "grid_cards"
                            ? "border-brand bg-brand/8 text-brand"
                            : "border-border bg-surface2/35 text-sub hover:text-ink"
                        }`}
                      >
                        <LayoutGrid size={16} />
                        <span>Kartu Grid</span>
                      </button>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      {collageStyle === "grid_cards" && (
                        <>
                          <div>
                            <div className="flex justify-between text-[11px] text-sub mb-1">
                              <span>Jarak Antar Foto</span>
                              <span className="tabular-nums">{draft.collage_config?.gap ?? 22}px</span>
                            </div>
                            <input
                              type="range"
                              min={8}
                              max={48}
                              value={Number(draft.collage_config?.gap ?? 22)}
                              onChange={(e) =>
                                commitDraft((p) => ({
                                  ...p,
                                  collage_config: { ...p.collage_config, gap: Number(e.target.value) },
                                }))
                              }
                              className="w-full accent-brand"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[11px] text-sub mb-1">
                              <span>Radius Sudut Foto</span>
                              <span className="tabular-nums">{draft.collage_config?.borderRadius ?? 24}px</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={48}
                              value={Number(draft.collage_config?.borderRadius ?? 24)}
                              onChange={(e) =>
                                commitDraft((p) => ({
                                  ...p,
                                  collage_config: { ...p.collage_config, borderRadius: Number(e.target.value) },
                                }))
                              }
                              className="w-full accent-brand"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[11px] text-sub mb-1">
                              <span>Batas Atas (Area Judul)</span>
                              <span className="tabular-nums">{draft.collage_config?.topOffset ?? 235}px</span>
                            </div>
                            <input
                              type="range"
                              min={80}
                              max={380}
                              value={Number(draft.collage_config?.topOffset ?? 235)}
                              onChange={(e) =>
                                commitDraft((p) => ({
                                  ...p,
                                  collage_config: { ...p.collage_config, topOffset: Number(e.target.value) },
                                }))
                              }
                              className="w-full accent-brand"
                            />
                          </div>
                        </>
                      )}

                      <label className="flex items-center justify-between pt-1 text-xs font-semibold text-ink cursor-pointer">
                        <span>Tampilkan Nama, Jabatan & Divisi</span>
                        <input
                          type="checkbox"
                          checked={draft.collage_config?.showSlotLabel !== false}
                          onChange={(e) =>
                            commitDraft((p) => ({
                              ...p,
                              collage_config: { ...p.collage_config, showSlotLabel: e.target.checked },
                            }))
                          }
                          className="accent-brand"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs font-semibold text-ink cursor-pointer">
                        <span>Tampilkan Medali Masa Kerja</span>
                        <input
                          type="checkbox"
                          checked={draft.collage_config?.showTenureBadge !== false}
                          onChange={(e) =>
                            commitDraft((p) => ({
                              ...p,
                              collage_config: { ...p.collage_config, showTenureBadge: e.target.checked },
                            }))
                          }
                          className="accent-brand"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs font-semibold text-ink cursor-pointer">
                        <span>Indikator Slide (mis. 1 / 3)</span>
                        <input
                          type="checkbox"
                          checked={draft.collage_config?.showSlideBadge !== false}
                          onChange={(e) =>
                            commitDraft((p) => ({
                              ...p,
                              collage_config: { ...p.collage_config, showSlideBadge: e.target.checked },
                            }))
                          }
                          className="accent-brand"
                        />
                      </label>

                      {(draft.collage_config?.slotOffsets || []).some(
                        (o) => o && (Number(o.x) !== 0 || Number(o.y) !== 0 || Number(o.zoom || 1) !== 1)
                      ) && (
                        <button
                          type="button"
                          onClick={() =>
                            commitDraft((p) => ({
                              ...p,
                              collage_config: { ...p.collage_config, slotOffsets: [] },
                            }))
                          }
                          className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          <span>Reset Semua Posisi Foto</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeRail === "layers" && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-ink">Urutan Layer</p>
                  <span className="text-[10.5px] text-sub tabular-nums">{(draft.layers || []).length} objek</span>
                </div>
                <div className="space-y-1.5">
                  {[...(draft.layers || [])].reverse().map((layer) => {
                    const isSel = selectedLayerId === layer.id;
                    return (
                      <div
                        key={layer.id}
                        onClick={() => setSelectedLayerId(layer.id)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs cursor-pointer ${
                          isSel ? "border-brand bg-brand/8" : "border-border bg-surface2/35 hover:bg-surface2/60"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-ink truncate">
                            {layer.type === "text" ? layer.content || layer.name : layer.name || "Objek PNG"}
                          </p>
                          <p className="text-[10px] text-sub">{layer.type === "text" ? "Teks" : "PNG"}</p>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitDraft((prev) => ({
                                ...prev,
                                layers: (prev.layers || []).map((l) =>
                                  l.id === layer.id ? { ...l, hidden: !l.hidden } : l
                                ),
                              }));
                            }}
                            className="p-1 text-sub hover:text-ink cursor-pointer"
                            title={layer.hidden ? "Tampilkan" : "Sembunyikan"}
                          >
                            {layer.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitDraft((prev) => ({
                                ...prev,
                                layers: (prev.layers || []).map((l) =>
                                  l.id === layer.id ? { ...l, locked: !l.locked } : l
                                ),
                              }));
                            }}
                            className="p-1 text-sub hover:text-ink cursor-pointer"
                            title={layer.locked ? "Buka Kunci" : "Kunci"}
                          >
                            {layer.locked ? <Lock size={13} className="text-amber-500" /> : <Unlock size={13} />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteLayerById(layer.id);
                            }}
                            className="p-1 text-sub hover:text-rose-600 cursor-pointer"
                            title="Hapus"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {(draft.layers || []).length === 0 && (
                    <p className="py-6 text-center text-[11px] text-sub">Belum ada layer teks atau objek PNG.</p>
                  )}
                </div>
              </div>
            )}
          </aside>
        )}

        {/* CENTER CANVAS STAGE + MINIMAL BOTTOM BAR */}
        <div className="flex flex-1 flex-col min-w-0 bg-surface2/55 dark:bg-slate-950/60">
          <div
            ref={stageContainerRef}
            onPointerDown={() => {
              setSelectedLayerId(null);
              setSelectedSlotIdx(null);
              setInlineEditId(null);
              setOpenPopover(null);
            }}
            className="relative flex flex-1 items-center justify-center overflow-auto p-10"
          >
            {/* Scaled 3:4 Artboard */}
            <div
              className="relative shrink-0 rounded-xl shadow-[0_18px_48px_-14px_rgba(15,23,42,0.45)] ring-1 ring-black/10 dark:ring-white/10 overflow-visible select-none"
              style={{ width: CANVAS_W * zoom, height: CANVAS_H * zoom }}
            >
              <canvas
                ref={canvasRef}
                width={CANVAS_W}
                height={CANVAS_H}
                className="block h-full w-full rounded-xl"
              />

              {/* Direct Photo Pan Hitboxes (underneath text/PNG layers so text stays easy to click) */}
              {slotBoxes.map((sb) => {
                const slotKey = draft.layout_mode === "collage" ? sb.idx : "single";
                const isSlotSel = selectedSlotIdx === slotKey;
                return (
                  <div
                    key={`slot_pan_${slotKey}`}
                    onPointerDown={(e) => startPhotoPanInteraction(e, sb)}
                    title={
                      draft.layout_mode === "collage"
                        ? `Klik & seret untuk geser posisi foto Slot ${sb.idx + 1}`
                        : "Klik & seret untuk geser posisi foto 3:4"
                    }
                    className={`absolute z-[5] rounded-lg transition-[box-shadow] cursor-grab active:cursor-grabbing ${
                      isSlotSel
                        ? "ring-2 ring-brand ring-inset bg-brand/[0.04]"
                        : "hover:ring-1 hover:ring-white/55 hover:ring-inset"
                    }`}
                    style={{
                      left: (sb.photoX ?? sb.x) * zoom,
                      top: (sb.photoY ?? sb.y) * zoom,
                      width: Math.max(24, (sb.photoW ?? sb.w) * zoom),
                      height: Math.max(24, (sb.photoH ?? sb.h) * zoom),
                    }}
                  >
                    {isSlotSel && (
                      <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                        <Move size={10} />
                        <span>
                          {draft.layout_mode === "collage" ? `Geser Foto ${sb.idx + 1}` : "Geser Foto"}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Snap-to-center Guides */}
              {snapGuides.v && (
                <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-brand/90 z-30" />
              )}
              {snapGuides.h && (
                <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-brand/90 z-30" />
              )}

              {/* Direct Manipulation Hitboxes */}
              {(draft.layers || []).map((layer) => {
                if (layer.hidden) return null;
                const box = layerBoxes[layer.id];
                if (!box) return null;
                const isSel = selectedLayerId === layer.id;
                const isInline = inlineEditId === layer.id;
                return (
                  <div
                    key={`hit_${layer.id}`}
                    onPointerDown={(e) => startLayerInteraction(e, layer, "move")}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (layer.type === "text" && !layer.locked) {
                        setSelectedLayerId(layer.id);
                        setInlineEditId(layer.id);
                      }
                    }}
                    className={`absolute rounded-md transition-[box-shadow] ${
                      isSel
                        ? "ring-2 ring-brand z-20"
                        : "hover:ring-1 hover:ring-brand/60 z-10"
                    } ${layer.locked ? "cursor-not-allowed" : "cursor-move"}`}
                    style={{
                      left: box.x * zoom,
                      top: box.y * zoom,
                      width: Math.max(24, box.w * zoom),
                      height: Math.max(22, box.h * zoom),
                      transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
                      transformOrigin: "center center",
                    }}
                  >
                    {isInline && layer.type === "text" && (
                      <textarea
                        autoFocus
                        value={layer.content || ""}
                        onChange={(e) => updateSelectedLayer({ content: e.target.value }, { recordHistory: false })}
                        onBlur={() => setInlineEditId(null)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setInlineEditId(null);
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        className="h-full w-full resize-none rounded bg-black/75 px-2 py-1 text-center text-xs font-semibold text-white outline-none ring-2 ring-brand"
                      />
                    )}

                    {/* Resize & Rotate Handles on Selected Unlocked Layer */}
                    {isSel && !layer.locked && !isInline && (
                      <>
                        {/* Right edge resize handle */}
                        <div
                          onPointerDown={(e) => startLayerInteraction(e, layer, "resize-r")}
                          title="Seret untuk ubah lebar / ukuran"
                          className="absolute -right-2 top-1/2 -translate-y-1/2 h-5 w-3 rounded-full border-2 border-brand bg-white shadow-sm cursor-ew-resize"
                        />
                        {/* Top rotate handle */}
                        <div
                          onPointerDown={(e) => startLayerInteraction(e, layer, "rotate")}
                          title="Seret horizontal untuk memutar"
                          className="absolute -top-7 left-1/2 -translate-x-1/2 flex h-5 w-5 items-center justify-center rounded-full border border-brand bg-white text-brand shadow-sm cursor-grab"
                        >
                          <RotateCw size={10} />
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Minimalist Canva-style Bottom Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3.5 border-t border-border bg-surface px-5 py-3.5 text-xs">
            {/* Undo / Redo + Tip */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={historyIdx <= 0}
                onClick={handleUndo}
                title="Undo (Ctrl+Z)"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink disabled:opacity-35 cursor-pointer"
              >
                <Undo2 size={15} />
              </button>
              <button
                type="button"
                disabled={historyIdx >= history.length - 1}
                onClick={handleRedo}
                title="Redo (Ctrl+Shift+Z)"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink disabled:opacity-35 cursor-pointer"
              >
                <Redo2 size={15} />
              </button>
              <span className="hidden 2xl:inline ml-2 text-xs text-sub">
                Seret foto untuk atur framing · Klik ganda teks untuk edit · Ctrl+V tempel foto dummy
              </span>
            </div>

            {/* Quick Dummy Photo + Live Preview Selector & Zoom */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={uploadingDummy}
                onClick={() =>
                  draft.layout_mode === "collage"
                    ? dummyCollageBatchInputRef.current?.click()
                    : dummySingleInputRef.current?.click()
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:border-brand/50 hover:bg-surface2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                title="Tempel foto dummy untuk menguji tampilan template (juga mendukung Ctrl+V)"
                data-testid="studio-attach-dummy-btn"
              >
                {uploadingDummy ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} className="text-brand" />}
                <span>
                  {draft.layout_mode === "collage"
                    ? `Foto Dummy (${(draft.dummy_collage_photos || []).filter(Boolean).length}/4)`
                    : draft.dummy_photo_url
                    ? "Ganti Foto Dummy"
                    : "Foto Dummy"}
                </span>
              </button>

              {draft.layout_mode === "collage" ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-surface2/50 px-3 text-xs">
                    <Users size={13} className="text-brand mr-0.5 shrink-0" />
                    <span className="text-sub font-semibold mr-0.5">Simulasi:</span>
                    {[1, 2, 3, 4, 5, 9].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => {
                          setPreviewCollageCount(cnt);
                          setSimSlideIdx(0);
                        }}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold tabular-nums cursor-pointer transition-colors ${
                          previewCollageCount === cnt ? "bg-brand text-white" : "text-sub hover:bg-surface hover:text-ink"
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                    <span className="text-sub ml-0.5">org</span>
                  </div>

                  {simSlides.length > 1 && (
                    <div className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-surface2/50 px-2 text-xs">
                      <button
                        type="button"
                        disabled={safeSimSlideIdx <= 0}
                        onClick={() => setSimSlideIdx((s) => Math.max(0, s - 1))}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sub hover:bg-surface hover:text-ink disabled:opacity-35 cursor-pointer"
                        title="Slide sebelumnya"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <span className="px-1 font-bold text-ink tabular-nums whitespace-nowrap">
                        Slide {safeSimSlideIdx + 1}/{simSlides.length}
                      </span>
                      <button
                        type="button"
                        disabled={safeSimSlideIdx >= simSlides.length - 1}
                        onClick={() => setSimSlideIdx((s) => Math.min(simSlides.length - 1, s + 1))}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sub hover:bg-surface hover:text-ink disabled:opacity-35 cursor-pointer"
                        title="Slide berikutnya"
                      >
                        <ChevronRight size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimSplitMode((m) => (m === "balanced" ? "sequential" : "balanced"))}
                        className="ml-0.5 inline-flex h-7 items-center rounded-full bg-surface px-2.5 text-[11px] font-bold text-brand border border-border cursor-pointer whitespace-nowrap"
                        title="Ubah pola pembagian slide (maks. 4 orang/slide)"
                      >
                        {simSplitMode === "balanced"
                          ? `Rata (${simSlides.map((s) => s.length).join("+")})`
                          : `Urut (${simSlides.map((s) => s.length).join("+")})`}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <AppSelect
                  value={previewEmpId || "__dummy__"}
                  onValueChange={(val) => setPreviewEmpId(val)}
                  options={previewEmployeeOptions}
                  className="h-9 w-48 text-xs font-semibold"
                  title="Uji auto-rename dengan data karyawan asli atau foto dummy"
                />
              )}

              <div className="inline-flex h-9 items-center gap-0.5 rounded-full border border-border bg-surface2/50 px-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.28, Number((z - 0.06).toFixed(2))))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sub hover:bg-surface hover:text-ink cursor-pointer"
                >
                  <ZoomOut size={14} />
                </button>
                <button
                  type="button"
                  onClick={handleFitZoom}
                  className="inline-flex h-7 items-center rounded-full px-2 text-xs font-bold text-ink tabular-nums hover:bg-surface cursor-pointer"
                  title="Klik untuk Pas Layar"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(0.95, Number((z + 0.06).toFixed(2))))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sub hover:bg-surface hover:text-ink cursor-pointer"
                >
                  <ZoomIn size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
