import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Image as ImageIcon,
  Layers,
  Palette,
  Play,
  Plus,
  Square,
  Table2,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import { AppSelect } from "../../../components/ui/select";
import {
  PRESENTATION_THEMES,
  uid,
  type PresentationProjectData,
  type PresentationSlide,
  type SlideElement,
  type StudioAsset,
} from "../studioTypes";
import FontPickerDropdown from "../components/FontPickerDropdown";
import { ensureStudioFontLoaded } from "../fontLibrary";
import { exportPresentationToPdf, exportPresentationToPptx } from "../studioExporters";

export interface PresentationBuilderProps {
  data: PresentationProjectData;
  onChange: (next: PresentationProjectData) => void;
  assets: StudioAsset[];
  onUploadAsset: (file: File) => Promise<StudioAsset | null>;
  projectName: string;
  onExportLogged: (format: string, detail: string) => void;
  exportModalOpen: boolean;
  onCloseExportModal: () => void;
  presenterMode: boolean;
  onPresenterModeChange: (open: boolean) => void;
}

function renderChartSvg(el: SlideElement) {
  const rows = el.chartData || [];
  if (rows.length === 0) return null;
  const maxVal = Math.max(...rows.map((r) => r.value), 1);

  if (el.chartType === "pie") {
    const total = Math.max(1, rows.reduce((s, r) => s + Math.max(0, r.value), 0));
    let acc = 0;
    const cx = 140;
    const cy = 110;
    const rad = 85;
    return (
      <svg viewBox="0 0 360 220" className="h-full w-full">
        {rows.map((d, i) => {
          const startA = (acc / total) * Math.PI * 2 - Math.PI / 2;
          acc += Math.max(0, d.value);
          const endA = (acc / total) * Math.PI * 2 - Math.PI / 2;
          const x1 = cx + rad * Math.cos(startA);
          const y1 = cy + rad * Math.sin(startA);
          const x2 = cx + rad * Math.cos(endA);
          const y2 = cy + rad * Math.sin(endA);
          const large = endA - startA > Math.PI ? 1 : 0;
          const path = `M ${cx} ${cy} L ${x1} ${y1} A ${rad} ${rad} 0 ${large} 1 ${x2} ${y2} Z`;
          return (
            <g key={i}>
              <path d={path} fill={d.color || (i % 2 === 0 ? "#0F172A" : "#FF5364")} />
              <rect x={252} y={36 + i * 26} width={12} height={12} rx={3} fill={d.color || "#FF5364"} />
              <text x={270} y={46 + i * 26} fontSize={12} fill="#64748B" fontWeight={600}>
                {d.label} ({d.value})
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  if (el.chartType === "line") {
    const stepX = 360 / Math.max(1, rows.length - 1);
    const pts = rows.map((d, i) => `${30 + i * stepX},${185 - (d.value / maxVal) * 145}`).join(" ");
    return (
      <svg viewBox="0 0 420 220" className="h-full w-full">
        <line x1={25} y1={185} x2={400} y2={185} stroke="#CBD5E1" strokeWidth={1.5} />
        <polyline fill="none" stroke="#FF5364" strokeWidth={3.5} strokeLinejoin="round" points={pts} />
        {rows.map((d, i) => {
          const px = 30 + i * stepX;
          const py = 185 - (d.value / maxVal) * 145;
          return (
            <g key={i}>
              <circle cx={px} cy={py} r={6} fill="#FFFFFF" stroke="#FF5364" strokeWidth={3} />
              <text x={px} y={206} textAnchor="middle" fontSize={12} fill="#64748B" fontWeight={600}>
                {d.label}
              </text>
              <text x={px} y={py - 12} textAnchor="middle" fontSize={11} fill="#94A3B8" fontWeight={700}>
                {d.value}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  const bw = 360 / rows.length;
  return (
    <svg viewBox="0 0 420 220" className="h-full w-full">
      <line x1={25} y1={185} x2={400} y2={185} stroke="#CBD5E1" strokeWidth={1.5} />
      {rows.map((d, i) => {
        const bh = (d.value / maxVal) * 145;
        const x = 35 + i * bw;
        return (
          <g key={i}>
            <rect
              x={x + 8}
              y={185 - bh}
              width={Math.max(18, bw - 16)}
              height={bh}
              rx={6}
              fill={d.color || "#0F172A"}
            />
            <text x={x + bw / 2} y={205} textAnchor="middle" fontSize={12} fill="#64748B" fontWeight={600}>
              {d.label}
            </text>
            <text x={x + bw / 2} y={178 - bh} textAnchor="middle" fontSize={11} fill="#64748B" fontWeight={700}>
              {d.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function PresentationBuilder({
  data,
  onChange,
  onUploadAsset,
  projectName,
  onExportLogged,
  exportModalOpen,
  onCloseExportModal,
  presenterMode,
  onPresenterModeChange,
}: PresentationBuilderProps) {
  const [activeSlideId, setActiveSlideId] = useState<string>(data.slides[0]?.id || "");
  const [selectedElId, setSelectedElId] = useState<string>("");
  const [editingElId, setEditingElId] = useState<string | null>(null);
  const [layoutToAdd, setLayoutToAdd] = useState<PresentationSlide["layout"]>("content");
  const [presenterIdx, setPresenterIdx] = useState(0);
  const [presenterSeconds, setPresenterSeconds] = useState(0);
  const [showPresenterNotes, setShowPresenterNotes] = useState(true);
  const [exporting, setExporting] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const uploadImgRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<any>(null);
  const [stageScale, setStageScale] = useState(0.62);

  useEffect(() => {
    if (!data.slides.some((s) => s.id === activeSlideId) && data.slides[0]) {
      setActiveSlideId(data.slides[0].id);
    }
  }, [data.slides, activeSlideId]);

  useEffect(() => {
    const fams = new Set<string>();
    for (const s of data.slides || []) {
      for (const el of s.elements || []) {
        if (el.fontFamily) fams.add(el.fontFamily);
      }
    }
    fams.forEach((f) => ensureStudioFontLoaded(f));
  }, [data.slides]);

  // Keep 1280x720 stage responsive
  useEffect(() => {
    const updateScale = () => {
      const el = stageRef.current;
      if (!el) return;
      const s = Math.min((el.clientWidth - 48) / 1280, (el.clientHeight - 36) / 720, 1);
      setStageScale(Math.max(0.25, s));
    };
    updateScale();
    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, []);

  // Presenter timer + keyboard navigation
  useEffect(() => {
    if (!presenterMode) {
      setPresenterSeconds(0);
      return;
    }
    const idx = Math.max(0, data.slides.findIndex((s) => s.id === activeSlideId));
    setPresenterIdx(idx);
    const timer = setInterval(() => setPresenterSeconds((s) => s + 1), 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onPresenterModeChange(false);
      else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setPresenterIdx((i) => Math.min(data.slides.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPresenterIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [presenterMode, activeSlideId, data.slides, onPresenterModeChange]);

  const activeSlide = useMemo(
    () => data.slides.find((s) => s.id === activeSlideId) || data.slides[0] || null,
    [data.slides, activeSlideId]
  );

  const selectedEl = useMemo(
    () => activeSlide?.elements.find((e) => e.id === selectedElId) || null,
    [activeSlide, selectedElId]
  );

  const activeTheme = useMemo(
    () => PRESENTATION_THEMES.find((t) => t.id === data.themeId) || PRESENTATION_THEMES[0],
    [data.themeId]
  );

  const updateSlide = (slideId: string, updater: (s: PresentationSlide) => PresentationSlide) => {
    onChange({
      ...data,
      slides: data.slides.map((s) => (s.id === slideId ? updater(s) : s)),
    });
  };

  const updateSelectedEl = (patch: Partial<SlideElement>) => {
    if (!activeSlide || !selectedElId) return;
    updateSlide(activeSlide.id, (s) => ({
      ...s,
      elements: s.elements.map((e) => (e.id === selectedElId ? { ...e, ...patch } : e)),
    }));
  };

  // Pointer drag/resize on slide canvas
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || !activeSlide) return;
      const dx = (e.clientX - d.startX) / stageScale;
      const dy = (e.clientY - d.startY) / stageScale;
      updateSlide(activeSlide.id, (s) => ({
        ...s,
        elements: s.elements.map((el) => {
          if (el.id !== d.elId) return el;
          if (d.mode === "move") return { ...el, x: Math.round(d.origX + dx), y: Math.round(d.origY + dy) };
          return { ...el, width: Math.max(80, Math.round(d.origW + dx)), height: Math.max(40, Math.round(d.origH + dy)) };
        }),
      }));
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  });

  const handleAddSlide = (layout: PresentationSlide["layout"]) => {
    const t = activeTheme;
    const baseElements: SlideElement[] =
      layout === "title"
        ? [
            { id: uid("el"), type: "shape", shapeKind: "rounded", x: 88, y: 180, width: 96, height: 8, fill: t.accent },
            { id: uid("el"), type: "text", x: 88, y: 215, width: 1000, height: 140, text: "Judul Bab Baru", fontFamily: t.font, fontSize: 64, fontWeight: 700, color: t.primary, align: "left" },
            { id: uid("el"), type: "text", x: 88, y: 375, width: 780, height: 70, text: "Subjudul ringkas mengenai topik slide ini.", fontFamily: t.font, fontSize: 24, fontWeight: 400, color: t.muted, align: "left" },
          ]
        : layout === "two-col"
          ? [
              { id: uid("el"), type: "text", x: 72, y: 56, width: 900, height: 60, text: "Perbandingan Dua Kolom", fontFamily: t.font, fontSize: 38, fontWeight: 700, color: t.primary, align: "left" },
              { id: uid("el"), type: "text", x: 72, y: 155, width: 540, height: 420, text: "Poin Kolom Kiri\n\n• Fokus operasional utama\n• Dampak terukur bagi tim\n• Sumber daya yang dibutuhkan", fontFamily: t.font, fontSize: 24, fontWeight: 500, color: t.text, align: "left" },
              { id: uid("el"), type: "text", x: 660, y: 155, width: 540, height: 420, text: "Poin Kolom Kanan\n\n• Target pertumbuhan kuartal\n• Jadwal implementasi\n• Indikator keberhasilan", fontFamily: t.font, fontSize: 24, fontWeight: 500, color: t.text, align: "left" },
            ]
          : layout === "kpi"
            ? [
                { id: uid("el"), type: "text", x: 72, y: 56, width: 900, height: 60, text: "Analisis Data & Grafik", fontFamily: t.font, fontSize: 38, fontWeight: 700, color: t.primary, align: "left" },
                { id: uid("el"), type: "chart", chartType: "bar", x: 72, y: 145, width: 1120, height: 480, chartData: [{ label: "A", value: 35, color: t.primary }, { label: "B", value: 62, color: t.primary }, { label: "C", value: 88, color: t.accent }] },
              ]
            : layout === "quote"
              ? [
                  { id: uid("el"), type: "text", x: 140, y: 210, width: 1000, height: 220, text: "“Desain yang baik membuat gagasan kompleks terasa jelas dan mudah dijalankan.”", fontFamily: t.font, fontSize: 44, fontWeight: 700, color: t.primary, align: "center" },
                  { id: uid("el"), type: "text", x: 140, y: 450, width: 1000, height: 44, text: "— Creative Director, ASLISPACE", fontFamily: t.font, fontSize: 22, fontWeight: 500, color: t.accent, align: "center" },
                ]
              : layout === "blank"
                ? []
                : [
                    { id: uid("el"), type: "text", x: 72, y: 56, width: 900, height: 60, text: "Judul Slide Konten", fontFamily: t.font, fontSize: 38, fontWeight: 700, color: t.primary, align: "left" },
                    { id: uid("el"), type: "text", x: 72, y: 150, width: 1100, height: 420, text: "• Poin pembahasan pertama dengan ringkasan padat.\n• Poin pembahasan kedua yang mendukung argumen utama.\n• Langkah tindak lanjut dan penanggung jawab.", fontFamily: t.font, fontSize: 26, fontWeight: 400, color: t.text, align: "left" },
                  ];

    const slide: PresentationSlide = {
      id: uid("sld"),
      title: `Slide ${data.slides.length + 1}`,
      layout,
      background: t.bg,
      transition: "fade",
      notes: "",
      elements: baseElements,
    };
    onChange({ ...data, slides: [...data.slides, slide] });
    setActiveSlideId(slide.id);
    setSelectedElId("");
  };

  const applyThemeToAll = (themeId: string) => {
    const t = PRESENTATION_THEMES.find((x) => x.id === themeId);
    if (!t) return;
    onChange({
      themeId,
      slides: data.slides.map((s) => ({
        ...s,
        background: t.bg,
        elements: s.elements.map((el) =>
          el.type === "text" ? { ...el, color: t.text, fontFamily: t.font } : el
        ),
      })),
    });
  };

  const addElement = (el: Partial<SlideElement> & { type: SlideElement["type"] }) => {
    if (!activeSlide) return;
    const item: SlideElement = {
      id: uid("el"),
      x: 160,
      y: 160,
      width: 420,
      height: 180,
      opacity: 1,
      animation: "fade",
      ...el,
    };
    updateSlide(activeSlide.id, (s) => ({ ...s, elements: [...s.elements, item] }));
    setSelectedElId(item.id);
  };

  const reorderSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= data.slides.length) return;
    const next = [...data.slides];
    const [m] = next.splice(idx, 1);
    next.splice(target, 0, m);
    onChange({ ...data, slides: next });
  };

  const renderSlideElements = (slide: PresentationSlide, interactive: boolean) => (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ backgroundColor: slide.background || "#FFFFFF" }}
      onPointerDown={() => {
        if (interactive) {
          setSelectedElId("");
          setEditingElId(null);
        }
      }}
    >
      {slide.elements.map((el) => {
        const isSel = interactive && el.id === selectedElId;
        const isEdit = interactive && el.id === editingElId;
        return (
          <div
            key={el.id}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              setSelectedElId(el.id);
              if (editingElId === el.id) return;
              dragRef.current = {
                mode: "move",
                elId: el.id,
                startX: e.clientX,
                startY: e.clientY,
                origX: el.x,
                origY: el.y,
              };
            }}
            onDoubleClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              if (el.type === "text") setEditingElId(el.id);
            }}
            style={{
              position: "absolute",
              left: el.x,
              top: el.y,
              width: el.width,
              height: el.height,
              opacity: el.opacity ?? 1,
              cursor: interactive ? "move" : "default",
            }}
            className={isSel ? "outline outline-2 outline-[#FF5364] outline-offset-2" : ""}
          >
            {el.type === "shape" && (
              <div
                className="h-full w-full"
                style={{
                  backgroundColor: el.fill || "#FF5364",
                  borderRadius: el.shapeKind === "circle" ? "9999px" : el.shapeKind === "rounded" ? 16 : 0,
                }}
              />
            )}
            {el.type === "text" &&
              (isEdit ? (
                <textarea
                  autoFocus
                  value={el.text || ""}
                  onChange={(e) => updateSelectedEl({ text: e.target.value })}
                  onBlur={() => setEditingElId(null)}
                  className="h-full w-full resize-none bg-transparent outline-none"
                  style={{
                    fontFamily: `"${el.fontFamily || "DM Sans"}", sans-serif`,
                    fontSize: el.fontSize || 28,
                    fontWeight: el.fontWeight || 600,
                    color: el.color || "#0F172A",
                    textAlign: el.align || "left",
                    lineHeight: 1.25,
                  }}
                />
              ) : (
                <div
                  className="h-full w-full whitespace-pre-wrap break-words"
                  style={{
                    fontFamily: `"${el.fontFamily || "DM Sans"}", sans-serif`,
                    fontSize: el.fontSize || 28,
                    fontWeight: el.fontWeight || 600,
                    color: el.color || "#0F172A",
                    textAlign: el.align || "left",
                    lineHeight: 1.25,
                  }}
                >
                  {el.text}
                </div>
              ))}
            {el.type === "image" && el.src && (
              <img src={el.src} alt="" draggable={false} className="h-full w-full rounded-lg object-cover pointer-events-none" />
            )}
            {el.type === "chart" && <div className="h-full w-full">{renderChartSvg(el)}</div>}
            {el.type === "table" && el.tableRows && (
              <table className="h-full w-full border-collapse text-left text-base">
                <tbody>
                  {el.tableRows.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx === 0 ? "bg-[#0F172A] text-white font-bold" : rIdx % 2 === 0 ? "bg-slate-50 text-slate-800" : "bg-white text-slate-800"}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="border border-slate-300 px-3 py-2">
                          {interactive && isSel ? (
                            <input
                              value={cell}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                const nextRows = el.tableRows!.map((r, ri) =>
                                  ri === rIdx ? r.map((c, ci) => (ci === cIdx ? e.target.value : c)) : r
                                );
                                updateSelectedEl({ tableRows: nextRows });
                              }}
                              className="w-full bg-transparent outline-none"
                            />
                          ) : (
                            cell
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* SE Resize Handle */}
            {isSel && !isEdit && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragRef.current = {
                    mode: "resize",
                    elId: el.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origW: el.width,
                    origH: el.height,
                  };
                }}
                className="absolute -bottom-2 -right-2 h-4 w-4 rounded-sm border-2 border-[#FF5364] bg-white cursor-nwse-resize"
              />
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-[#F5F7FB] dark:bg-[#0D121D]">
      {/* 1. LEFT SLIDE NAVIGATOR */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
        <div className="space-y-2 border-b border-slate-200 p-2.5 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <AppSelect
              value={layoutToAdd}
              onValueChange={(v) => setLayoutToAdd(v as any)}
              options={[
                { value: "title", label: "Cover / Title" },
                { value: "content", label: "Judul + Konten" },
                { value: "two-col", label: "Dua Kolom" },
                { value: "kpi", label: "KPI + Grafik" },
                { value: "quote", label: "Kutipan" },
                { value: "blank", label: "Kosong" },
              ]}
              className="h-8 flex-1 text-xs"
            />
            <button
              type="button"
              onClick={() => handleAddSlide(layoutToAdd)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F172A] text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
              title="Tambah Slide"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
          {data.slides.map((slide, idx) => {
            const isActive = slide.id === activeSlide?.id;
            return (
              <div
                key={slide.id}
                onClick={() => {
                  setActiveSlideId(slide.id);
                  setSelectedElId("");
                }}
                className={`group rounded-xl border p-1.5 transition-all cursor-pointer ${
                  isActive
                    ? "border-[#FF5364] bg-[#FF5364]/8"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-800"
                }`}
              >
                <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-semibold text-slate-500">
                  <span className="font-mono">
                    {idx + 1}. {slide.title}
                  </span>
                  <div className="hidden items-center gap-1 group-hover:flex">
                    <button type="button" onClick={(e) => { e.stopPropagation(); reorderSlide(idx, -1); }} className="hover:text-slate-900 cursor-pointer"><ArrowUp size={11} /></button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); reorderSlide(idx, 1); }} className="hover:text-slate-900 cursor-pointer"><ArrowDown size={11} /></button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const copy: PresentationSlide = { ...JSON.parse(JSON.stringify(slide)), id: uid("sld"), title: `${slide.title} Copy` };
                        const next = [...data.slides];
                        next.splice(idx + 1, 0, copy);
                        onChange({ ...data, slides: next });
                        setActiveSlideId(copy.id);
                      }}
                      className="hover:text-slate-900 cursor-pointer"
                    >
                      <Copy size={11} />
                    </button>
                    {data.slides.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onChange({ ...data, slides: data.slides.filter((s) => s.id !== slide.id) });
                        }}
                        className="text-rose-500 cursor-pointer"
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>
                {/* Mini Preview */}
                <div
                  className="relative aspect-video w-full overflow-hidden rounded-lg border border-black/10"
                  style={{ backgroundColor: slide.background }}
                >
                  <div className="origin-top-left pointer-events-none" style={{ width: 1280, height: 720, transform: "scale(0.16)" }}>
                    {renderSlideElements(slide, false)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* 2. CENTER SLIDE CANVAS + INSERT TOOLBAR + SPEAKER NOTES */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Insert Elements Bar */}
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-[#151C2C]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                addElement({
                  type: "text",
                  text: "Klik ganda untuk mengedit teks",
                  fontFamily: activeTheme.font,
                  fontSize: 32,
                  fontWeight: 600,
                  color: activeTheme.text,
                  align: "left",
                })
              }
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[11px] font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
            >
              <Type size={12} /> Teks
            </button>
            <button
              type="button"
              onClick={() =>
                addElement({ type: "shape", shapeKind: "rounded", width: 220, height: 140, fill: activeTheme.accent })
              }
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[11px] font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
            >
              <Square size={12} /> Bentuk
            </button>
            <button
              type="button"
              onClick={() =>
                addElement({
                  type: "table",
                  width: 480,
                  height: 240,
                  tableRows: [
                    ["Kategori", "Nilai", "Status"],
                    ["Item 1", "100", "Aktif"],
                    ["Item 2", "240", "Selesai"],
                  ],
                })
              }
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[11px] font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
            >
              <Table2 size={12} /> Tabel
            </button>
            <button
              type="button"
              onClick={() =>
                addElement({
                  type: "chart",
                  chartType: "bar",
                  width: 560,
                  height: 320,
                  chartData: [
                    { label: "Q1", value: 45, color: "#0F172A" },
                    { label: "Q2", value: 70, color: "#334155" },
                    { label: "Q3", value: 92, color: "#FF5364" },
                  ],
                })
              }
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[11px] font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
            >
              <BarChart3 size={12} /> Grafik
            </button>
            <button
              type="button"
              onClick={() => uploadImgRef.current?.click()}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[11px] font-semibold hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
            >
              <ImageIcon size={12} /> Gambar
            </button>
            <input
              ref={uploadImgRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const up = await onUploadAsset(f);
                if (up?.url) addElement({ type: "image", src: up.url, width: 420, height: 280 });
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => onPresenterModeChange(true)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-[#FF5364] cursor-pointer"
          >
            <Play size={12} /> Presenter Mode
          </button>
        </div>

        {/* 16:9 Stage */}
        <div ref={stageRef} className="flex flex-1 items-center justify-center overflow-hidden bg-[#ECEFF5] p-6 dark:bg-[#0A0F1A]">
          {activeSlide && (
            <div
              className="relative overflow-hidden rounded-lg shadow-2xl ring-1 ring-slate-300 dark:ring-slate-700"
              style={{ width: 1280 * stageScale, height: 720 * stageScale }}
            >
              <div
                className="origin-top-left"
                style={{ width: 1280, height: 720, transform: `scale(${stageScale})` }}
              >
                {renderSlideElements(activeSlide, true)}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Speaker Notes Drawer */}
        {activeSlide && (
          <div className="flex h-24 shrink-0 flex-col border-t border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
              <span>SPEAKER NOTES — {activeSlide.title}</span>
              <span className="font-mono">
                Slide {data.slides.findIndex((s) => s.id === activeSlide.id) + 1} / {data.slides.length}
              </span>
            </div>
            <textarea
              value={activeSlide.notes || ""}
              onChange={(e) => updateSlide(activeSlide.id, (s) => ({ ...s, notes: e.target.value }))}
              placeholder="Tulis catatan pembicara untuk slide ini (akan tampil di Presenter Mode)..."
              className="flex-1 resize-none bg-transparent text-xs text-slate-700 outline-none dark:text-slate-200"
            />
          </div>
        )}
      </div>

      {/* 3. RIGHT SLIDE & ELEMENT INSPECTOR */}
      <aside className="flex w-72 shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151C2C]">
        <div className="flex h-9 items-center justify-between border-b border-slate-200 px-3 dark:border-slate-800">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {selectedEl ? `Elemen · ${selectedEl.type}` : "Tema & Slide"}
          </span>
          {selectedEl && activeSlide && (
            <button
              type="button"
              onClick={() => {
                updateSlide(activeSlide.id, (s) => ({
                  ...s,
                  elements: s.elements.filter((e) => e.id !== selectedEl.id),
                }));
                setSelectedElId("");
              }}
              className="text-rose-500 cursor-pointer"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          {selectedEl ? (
            <>
              {selectedEl.type === "text" && (
                <div className="space-y-2.5">
                  <textarea
                    rows={3}
                    value={selectedEl.text || ""}
                    onChange={(e) => updateSelectedEl({ text: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <FontPickerDropdown
                    value={selectedEl.fontFamily || "DM Sans"}
                    onChange={(v) => {
                      ensureStudioFontLoaded(v);
                      updateSelectedEl({ fontFamily: v });
                    }}
                    className="h-8 text-xs"
                    ariaLabel="Font Presentasi"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400">Size</span>
                      <input type="number" value={selectedEl.fontSize || 28} onChange={(e) => updateSelectedEl({ fontSize: Number(e.target.value) || 14 })} className="w-full bg-transparent text-right font-mono text-xs outline-none" />
                    </label>
                    <label className="flex items-center gap-1.5 rounded border border-slate-200 px-2 py-1 dark:border-slate-700">
                      <input type="color" value={selectedEl.color || "#0F172A"} onChange={(e) => updateSelectedEl({ color: e.target.value })} className="h-5 w-6" />
                      <span className="font-mono text-[10px]">{selectedEl.color}</span>
                    </label>
                  </div>
                  <div className="flex gap-1">
                    {(["left", "center", "right"] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        onClick={() => updateSelectedEl({ align: al })}
                        className={`flex h-7 flex-1 items-center justify-center rounded border cursor-pointer ${
                          selectedEl.align === al ? "border-[#FF5364] text-[#FF5364]" : "border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {al === "left" ? <AlignLeft size={12} /> : al === "center" ? <AlignCenter size={12} /> : <AlignRight size={12} />}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedEl.type === "shape" && (
                <div className="space-y-2">
                  <label className="flex items-center gap-2">
                    <input type="color" value={selectedEl.fill || "#FF5364"} onChange={(e) => updateSelectedEl({ fill: e.target.value })} className="h-8 w-10 rounded" />
                    <span className="font-mono">{selectedEl.fill}</span>
                  </label>
                  <AppSelect
                    value={selectedEl.shapeKind || "rounded"}
                    onValueChange={(v) => updateSelectedEl({ shapeKind: v as any })}
                    options={[
                      { value: "rect", label: "Persegi" },
                      { value: "rounded", label: "Rounded" },
                      { value: "circle", label: "Lingkaran" },
                    ]}
                    className="h-8 w-full text-xs"
                  />
                </div>
              )}

              {selectedEl.type === "chart" && (
                <div className="space-y-2.5">
                  <AppSelect
                    value={selectedEl.chartType || "bar"}
                    onValueChange={(v) => updateSelectedEl({ chartType: v as any })}
                    options={[
                      { value: "bar", label: "Bar Chart" },
                      { value: "line", label: "Line Chart" },
                      { value: "pie", label: "Pie Chart" },
                    ]}
                    className="h-8 w-full text-xs"
                  />
                  <div className="space-y-1.5">
                    {(selectedEl.chartData || []).map((row, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          value={row.label}
                          onChange={(e) => {
                            const next = (selectedEl.chartData || []).map((r, i) => (i === idx ? { ...r, label: e.target.value } : r));
                            updateSelectedEl({ chartData: next });
                          }}
                          className="h-7 w-20 rounded border border-slate-200 px-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          value={row.value}
                          onChange={(e) => {
                            const next = (selectedEl.chartData || []).map((r, i) => (i === idx ? { ...r, value: Number(e.target.value) || 0 } : r));
                            updateSelectedEl({ chartData: next });
                          }}
                          className="h-7 flex-1 rounded border border-slate-200 px-1.5 text-right font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="color"
                          value={row.color || "#FF5364"}
                          onChange={(e) => {
                            const next = (selectedEl.chartData || []).map((r, i) => (i === idx ? { ...r, color: e.target.value } : r));
                            updateSelectedEl({ chartData: next });
                          }}
                          className="h-6 w-6 rounded"
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedEl({
                          chartData: [...(selectedEl.chartData || []), { label: `Data ${(selectedEl.chartData?.length || 0) + 1}`, value: 50, color: "#FF5364" }],
                        })
                      }
                      className="w-full rounded-lg border border-dashed border-slate-300 py-1.5 text-[11px] font-semibold text-slate-500 hover:border-[#FF5364] hover:text-[#FF5364] cursor-pointer"
                    >
                      + Tambah Data Grafik
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Animasi Masuk</label>
                <AppSelect
                  value={selectedEl.animation || "none"}
                  onValueChange={(v) => updateSelectedEl({ animation: v as any })}
                  options={[
                    { value: "none", label: "Tidak Ada" },
                    { value: "fade", label: "Fade In" },
                    { value: "slide-up", label: "Slide Up" },
                    { value: "zoom", label: "Zoom In" },
                  ]}
                  className="h-8 w-full text-xs"
                />
              </div>
            </>
          ) : (
            activeSlide && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Judul Slide</label>
                  <input
                    value={activeSlide.title}
                    onChange={(e) => updateSlide(activeSlide.id, (s) => ({ ...s, title: e.target.value }))}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Warna Latar Slide</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={activeSlide.background}
                      onChange={(e) => updateSlide(activeSlide.id, (s) => ({ ...s, background: e.target.value }))}
                      className="h-8 w-10 rounded"
                    />
                    <span className="font-mono">{activeSlide.background}</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Transisi Slide</label>
                  <AppSelect
                    value={activeSlide.transition}
                    onValueChange={(v) => updateSlide(activeSlide.id, (s) => ({ ...s, transition: v as any }))}
                    options={[
                      { value: "none", label: "None" },
                      { value: "fade", label: "Fade" },
                      { value: "slide", label: "Slide" },
                      { value: "zoom", label: "Zoom" },
                    ]}
                    className="h-8 w-full text-xs"
                  />
                </div>
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tema Presentasi</p>
                  {PRESENTATION_THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => applyThemeToAll(th.id)}
                      className={`flex w-full items-center justify-between rounded-xl border p-2.5 text-left cursor-pointer ${
                        data.themeId === th.id ? "border-[#FF5364] bg-[#FF5364]/8" : "border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <div>
                        <div className="font-bold text-slate-800 dark:text-white">{th.name}</div>
                        <div className="text-[10px] text-slate-400">{th.font}</div>
                      </div>
                      <div className="flex gap-1">
                        <span className="h-4 w-4 rounded-full border border-black/15" style={{ backgroundColor: th.bg }} />
                        <span className="h-4 w-4 rounded-full border border-black/15" style={{ backgroundColor: th.primary }} />
                        <span className="h-4 w-4 rounded-full border border-black/15" style={{ backgroundColor: th.accent }} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      </aside>

      {/* FULL-SCREEN PRESENTER MODE */}
      {presenterMode && data.slides[presenterIdx] && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#080C15] text-white">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800 px-5 text-xs">
            <div className="flex items-center gap-4">
              <span className="font-bold tracking-tight">PRESENTER MODE · {projectName}</span>
              <span className="font-mono text-slate-400">
                Slide {presenterIdx + 1} / {data.slides.length}
              </span>
              <span className="font-mono text-[#FF5364] tabular-nums">
                {String(Math.floor(presenterSeconds / 60)).padStart(2, "0")}:
                {String(presenterSeconds % 60).padStart(2, "0")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPresenterNotes((v) => !v)}
                className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                {showPresenterNotes ? "Sembunyikan Notes" : "Tampilkan Notes"}
              </button>
              <button
                type="button"
                onClick={() => onPresenterModeChange(false)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#FF5364] px-3 py-1 text-xs font-bold text-white cursor-pointer"
              >
                <X size={13} /> Keluar (Esc)
              </button>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center p-6 overflow-hidden">
            <PresenterScaledStage slide={data.slides[presenterIdx]} renderSlideElements={renderSlideElements} />
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 bg-[#101624] px-6 py-3">
            <div className="max-w-3xl text-xs text-slate-300">
              {showPresenterNotes && (
                <>
                  <span className="mr-2 font-bold text-[#FF5364]">NOTES:</span>
                  {data.slides[presenterIdx].notes || "Tidak ada catatan pembicara untuk slide ini."}
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={presenterIdx <= 0}
                onClick={() => setPresenterIdx((i) => Math.max(0, i - 1))}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                disabled={presenterIdx >= data.slides.length - 1}
                onClick={() => setPresenterIdx((i) => Math.min(data.slides.length - 1, i + 1))}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FF5364] text-white disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXPORT PRESENTATION MODAL */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#151C2C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Ekspor Presentasi</h3>
              <button type="button" onClick={onCloseExportModal} className="text-xs text-slate-400 cursor-pointer">
                Tutup
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              <button
                type="button"
                disabled={exporting}
                onClick={async () => {
                  setExporting(true);
                  try {
                    await exportPresentationToPdf(data.slides, projectName);
                    onExportLogged("PDF", `${data.slides.length} slide 16:9`);
                    onCloseExportModal();
                  } finally {
                    setExporting(false);
                  }
                }}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">PDF Presentasi (16:9)</div>
                  <div className="text-[11px] text-slate-400">Semua elemen, grafik, dan tabel siap cetak</div>
                </div>
                <Download size={15} className="text-[#FF5364]" />
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={async () => {
                  setExporting(true);
                  try {
                    await exportPresentationToPptx(data.slides, projectName);
                    onExportLogged("PPTX", `${data.slides.length} slide PowerPoint`);
                    onCloseExportModal();
                  } finally {
                    setExporting(false);
                  }
                }}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left hover:border-[#FF5364] dark:border-slate-700 cursor-pointer"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">PowerPoint (.pptx)</div>
                  <div className="text-[11px] text-slate-400">Format OpenXML kompatibel PowerPoint &amp; Google Slides</div>
                </div>
                <Download size={15} className="text-[#FF5364]" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PresenterScaledStage({
  slide,
  renderSlideElements,
}: {
  slide: PresentationSlide;
  renderSlideElements: (slide: PresentationSlide, interactive: boolean) => React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.75);

  useEffect(() => {
    const update = () => {
      const el = containerRef.current;
      if (!el) return;
      const s = Math.min(el.clientWidth / 1280, el.clientHeight / 720);
      setScale(Math.max(0.25, s));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return (
    <div ref={containerRef} className="flex h-full w-full items-center justify-center">
      <div
        key={slide.id}
        className="relative overflow-hidden rounded-xl shadow-2xl animate-crossfade"
        style={{ width: 1280 * scale, height: 720 * scale }}
      >
        <div className="origin-top-left" style={{ width: 1280, height: 720, transform: `scale(${scale})` }}>
          {renderSlideElements(slide, false)}
        </div>
      </div>
    </div>
  );
}

