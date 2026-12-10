import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import DOMPurify from "dompurify";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  Presentation,
  RotateCcw,
  StickyNote,
  WrapText,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api, fileUrl } from "../lib/api";
import { formatDocSize, getDocBadgeMeta, getDocumentKind } from "../lib/docPreview";

function hasZipMagic(bytes) {
  return bytes && bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function hasOleMagic(bytes) {
  return (
    bytes &&
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  );
}

function normalizeZipPath(baseDir, target) {
  const cleanTarget = String(target || "").replace(/\\/g, "/");
  if (cleanTarget.startsWith("/")) return cleanTarget.replace(/^\/+/, "");
  const stack = baseDir ? baseDir.split("/").filter(Boolean) : [];
  for (const part of cleanTarget.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack.join("/");
}

function getElementsByLocalName(root, localName) {
  if (!root) return [];
  const all = root.getElementsByTagName("*");
  const out = [];
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === localName) out.push(all[i]);
  }
  return out;
}

function getDirectChildrenByLocalName(parent, localName) {
  if (!parent || !parent.childNodes) return [];
  const out = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1 && node.localName === localName) out.push(node);
  }
  return out;
}

function readSrgbColor(node) {
  if (!node) return null;
  const srgb = getElementsByLocalName(node, "srgbClr")[0];
  const val = srgb?.getAttribute("val");
  if (val && /^[0-9a-fA-F]{6}$/.test(val)) return `#${val}`;
  return null;
}

function parseSlideParagraphs(txBody) {
  if (!txBody) return [];
  const pNodes = getDirectChildrenByLocalName(txBody, "p");
  const paragraphs = [];

  for (const pNode of pNodes) {
    const pPr = getDirectChildrenByLocalName(pNode, "pPr")[0];
    const lvl = Number(pPr?.getAttribute("lvl") || 0);
    const algn = pPr?.getAttribute("algn") || "l";
    const hasBuNone = getDirectChildrenByLocalName(pPr, "buNone").length > 0;
    const hasBullet =
      !hasBuNone &&
      (getDirectChildrenByLocalName(pPr, "buChar").length > 0 ||
        getDirectChildrenByLocalName(pPr, "buAutoNum").length > 0 ||
        lvl > 0);
    const buCharNode = getDirectChildrenByLocalName(pPr, "buChar")[0];
    const bulletChar = buCharNode?.getAttribute("char") || "•";

    const runs = [];
    for (let i = 0; i < pNode.childNodes.length; i++) {
      const ch = pNode.childNodes[i];
      if (ch.nodeType !== 1) continue;
      if (ch.localName === "r" || ch.localName === "fld") {
        const rPr = getDirectChildrenByLocalName(ch, "rPr")[0];
        const tNode = getDirectChildrenByLocalName(ch, "t")[0];
        const text = tNode?.textContent || "";
        if (!text) continue;
        const szAttr = rPr?.getAttribute("sz");
        const fontSizePt = szAttr ? Number(szAttr) / 100 : null;
        const bold = rPr?.getAttribute("b") === "1";
        const italic = rPr?.getAttribute("i") === "1";
        const underline = rPr?.getAttribute("u") && rPr.getAttribute("u") !== "none";
        const solidFill = rPr ? getDirectChildrenByLocalName(rPr, "solidFill")[0] : null;
        const color = readSrgbColor(solidFill);
        runs.push({ text, fontSizePt, bold, italic, underline, color });
      } else if (ch.localName === "br") {
        runs.push({ text: "\n", isBreak: true });
      }
    }

    if (runs.length > 0) {
      paragraphs.push({
        lvl,
        align: algn === "ctr" ? "center" : algn === "r" ? "right" : algn === "just" ? "justify" : "left",
        hasBullet,
        bulletChar,
        runs,
      });
    }
  }
  return paragraphs;
}

async function parsePptxBuffer(arrayBuffer, objectUrlsBucket) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(arrayBuffer.slice(0));
  const parser = new DOMParser();

  // Read slide size (EMU)
  let slideWidthEmu = 12192000; // default 16:9 (13.333 in)
  let slideHeightEmu = 6858000; // default 16:9 (7.5 in)
  const presFile = zip.file("ppt/presentation.xml");
  if (presFile) {
    const presXml = await presFile.async("string");
    const presDoc = parser.parseFromString(presXml, "application/xml");
    const sldSz = getElementsByLocalName(presDoc, "sldSz")[0];
    const cx = Number(sldSz?.getAttribute("cx") || 0);
    const cy = Number(sldSz?.getAttribute("cy") || 0);
    if (cx > 0 && cy > 0) {
      slideWidthEmu = cx;
      slideHeightEmu = cy;
    }
  }

  // Locate and sort slide XML files
  const slideEntries = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  // Cache extracted media object URLs so repeated media on multiple slides shares one blob URL
  const mediaUrlCache = new Map();
  const resolveMediaUrl = async (zipPath) => {
    if (!zipPath) return null;
    if (mediaUrlCache.has(zipPath)) return mediaUrlCache.get(zipPath);
    const fileEntry = zip.file(zipPath);
    if (!fileEntry) return null;
    const ext = zipPath.split(".").pop()?.toLowerCase() || "";
    const mimeMap = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      svg: "image/svg+xml",
      bmp: "image/bmp",
    };
    const mime = mimeMap[ext];
    if (!mime) return null;
    const blobData = await fileEntry.async("blob");
    const typedBlob = new Blob([blobData], { type: mime });
    const url = URL.createObjectURL(typedBlob);
    mediaUrlCache.set(zipPath, url);
    objectUrlsBucket.push(url);
    return url;
  };

  const slides = [];
  for (let idx = 0; idx < slideEntries.length; idx++) {
    const slidePath = slideEntries[idx];
    const slideXml = await zip.file(slidePath).async("string");
    const slideDoc = parser.parseFromString(slideXml, "application/xml");

    // Load slide relationships
    const slideFilename = slidePath.split("/").pop();
    const relsPath = `ppt/slides/_rels/${slideFilename}.rels`;
    const relMap = {};
    let notesPath = null;
    const relsFile = zip.file(relsPath);
    if (relsFile) {
      const relsXml = await relsFile.async("string");
      const relsDoc = parser.parseFromString(relsXml, "application/xml");
      for (const rel of getElementsByLocalName(relsDoc, "Relationship")) {
        const rId = rel.getAttribute("Id");
        const target = rel.getAttribute("Target");
        const type = rel.getAttribute("Type") || "";
        if (rId && target) {
          const resolved = normalizeZipPath("ppt/slides", target);
          relMap[rId] = resolved;
          if (type.includes("notesSlide")) {
            notesPath = resolved;
          }
        }
      }
    }

    // Slide background color
    let bgColor = "#ffffff";
    const bgNode = getElementsByLocalName(slideDoc, "bg")[0];
    if (bgNode) {
      const parsedBg = readSrgbColor(bgNode);
      if (parsedBg) bgColor = parsedBg;
    }

    // Extract shapes & images in tree order inside spTree
    const spTree = getElementsByLocalName(slideDoc, "spTree")[0];
    const items = [];
    if (spTree) {
      for (let i = 0; i < spTree.childNodes.length; i++) {
        const node = spTree.childNodes[i];
        if (node.nodeType !== 1) continue;

        if (node.localName === "sp") {
          const spPr = getDirectChildrenByLocalName(node, "spPr")[0];
          const xfrm = spPr ? getDirectChildrenByLocalName(spPr, "xfrm")[0] : null;
          const off = xfrm ? getDirectChildrenByLocalName(xfrm, "off")[0] : null;
          const ext = xfrm ? getDirectChildrenByLocalName(xfrm, "ext")[0] : null;
          const x = Number(off?.getAttribute("x") ?? NaN);
          const y = Number(off?.getAttribute("y") ?? NaN);
          const cx = Number(ext?.getAttribute("cx") ?? NaN);
          const cy = Number(ext?.getAttribute("cy") ?? NaN);
          const hasBox = !Number.isNaN(x) && !Number.isNaN(y) && cx > 0 && cy > 0;

          const nvSpPr = getDirectChildrenByLocalName(node, "nvSpPr")[0];
          const nvPr = nvSpPr ? getDirectChildrenByLocalName(nvSpPr, "nvPr")[0] : null;
          const ph = nvPr ? getDirectChildrenByLocalName(nvPr, "ph")[0] : null;
          const phType = ph?.getAttribute("type") || "";
          const isTitle = phType === "title" || phType === "ctrTitle" || phType === "subTitle";

          const shapeFill = spPr ? getDirectChildrenByLocalName(spPr, "solidFill")[0] : null;
          const fillColor = readSrgbColor(shapeFill);

          const txBody = getDirectChildrenByLocalName(node, "txBody")[0];
          const paragraphs = parseSlideParagraphs(txBody);
          if (paragraphs.length === 0 && !fillColor) continue;

          items.push({
            kind: "shape",
            isTitle,
            phType,
            fillColor,
            paragraphs,
            box: hasBox
              ? {
                  left: Math.max(0, Math.min(98, (x / slideWidthEmu) * 100)),
                  top: Math.max(0, Math.min(98, (y / slideHeightEmu) * 100)),
                  width: Math.max(4, Math.min(100, (cx / slideWidthEmu) * 100)),
                  height: Math.max(4, Math.min(100, (cy / slideHeightEmu) * 100)),
                }
              : null,
          });
        } else if (node.localName === "pic") {
          const spPr = getDirectChildrenByLocalName(node, "spPr")[0];
          const xfrm = spPr ? getDirectChildrenByLocalName(spPr, "xfrm")[0] : null;
          const off = xfrm ? getDirectChildrenByLocalName(xfrm, "off")[0] : null;
          const ext = xfrm ? getDirectChildrenByLocalName(xfrm, "ext")[0] : null;
          const x = Number(off?.getAttribute("x") ?? 0);
          const y = Number(off?.getAttribute("y") ?? 0);
          const cx = Number(ext?.getAttribute("cx") ?? slideWidthEmu * 0.4);
          const cy = Number(ext?.getAttribute("cy") ?? slideHeightEmu * 0.4);

          const blipFill = getDirectChildrenByLocalName(node, "blipFill")[0];
          const blip = blipFill ? getDirectChildrenByLocalName(blipFill, "blip")[0] : null;
          const embedId =
            blip?.getAttribute("r:embed") ||
            blip?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed");
          const mediaPath = embedId ? relMap[embedId] : null;
          const mediaUrl = await resolveMediaUrl(mediaPath);
          if (mediaUrl) {
            items.push({
              kind: "image",
              url: mediaUrl,
              box: {
                left: Math.max(0, Math.min(98, (x / slideWidthEmu) * 100)),
                top: Math.max(0, Math.min(98, (y / slideHeightEmu) * 100)),
                width: Math.max(4, Math.min(100, (cx / slideWidthEmu) * 100)),
                height: Math.max(4, Math.min(100, (cy / slideHeightEmu) * 100)),
              },
            });
          }
        } else if (node.localName === "graphicFrame") {
          // Extract any table or chart text inside graphicFrame
          const tNodes = getElementsByLocalName(node, "t");
          const texts = tNodes.map((n) => n.textContent).filter(Boolean);
          if (texts.length > 0) {
            items.push({
              kind: "shape",
              isTitle: false,
              paragraphs: [
                {
                  lvl: 0,
                  align: "left",
                  hasBullet: false,
                  runs: [{ text: texts.join(" · "), fontSizePt: 13 }],
                },
              ],
              box: null,
            });
          }
        }
      }
    }

    // Speaker notes
    let notes = "";
    if (notesPath && zip.file(notesPath)) {
      try {
        const notesXml = await zip.file(notesPath).async("string");
        const notesDoc = parser.parseFromString(notesXml, "application/xml");
        const noteText = getElementsByLocalName(notesDoc, "t")
          .map((n) => n.textContent || "")
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        notes = noteText;
      } catch {}
    }

    slides.push({
      index: idx + 1,
      bgColor,
      items,
      notes,
    });
  }

  return {
    aspectRatio: slideWidthEmu / slideHeightEmu,
    slides,
  };
}

function extractReadableStringsFromLegacyBinary(bytes) {
  // Best-effort extraction of readable paragraphs from legacy binary .doc/.ppt if needed
  const decoderUtf16 = new TextDecoder("utf-16le", { fatal: false });
  const raw = decoderUtf16.decode(bytes);
  const chunks = raw
    .split(/[\x00-\x08\x0b\x0c\x0e-\x1f]+/)
    .map((s) => s.replace(/[^\p{L}\p{N}\p{P}\p{Zs}\n]/gu, "").trim())
    .filter((s) => s.length >= 16 && /[a-zA-Z0-9]{4,}/.test(s));
  return Array.from(new Set(chunks)).slice(0, 60);
}

function PdfPageCanvas({ pdfDoc, pageNumber, zoom }) {
  const canvasRef = useRef(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function draw() {
      if (!pdfDoc || !canvasRef.current) return;
      setRendering(true);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseScale = typeof window !== "undefined" && window.innerWidth < 640 ? 0.95 : 1.25;
        const viewport = page.getViewport({ scale: baseScale * zoom });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch (err) {
        if (err?.name !== "RenderingCancelledException") {
          // ignore cancelled render on rapid zoom/close
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    draw();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {}
    };
  }, [pdfDoc, pageNumber, zoom]);

  return (
    <div className="relative mx-auto flex justify-center">
      <div className="relative overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10">
        {rendering && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-100/70">
            <Loader2 size={20} className="animate-spin text-brand" />
          </div>
        )}
        <canvas ref={canvasRef} className="block max-w-full" />
      </div>
      <span className="sr-only">Halaman {pageNumber}</span>
    </div>
  );
}

function SlideCanvas({ slide, aspectRatio, zoom, compact = false }) {
  const hasPositionedBoxes = slide.items.some((it) => Boolean(it.box));
  const bg = slide.bgColor || "#ffffff";
  const isDarkBg = (() => {
    const hex = bg.replace("#", "");
    if (hex.length !== 6) return false;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 < 128;
  })();
  const defaultInk = isDarkBg ? "#f8fafc" : "#0f172a";

  const renderParagraphs = (paragraphs, isTitle, baseScale = 1) =>
    paragraphs.map((p, pIdx) => (
      <div
        key={pIdx}
        style={{
          textAlign: p.align,
          paddingLeft: p.lvl > 0 ? `${p.lvl * 14 * baseScale}px` : undefined,
        }}
        className="leading-snug"
      >
        {p.hasBullet && <span className="mr-1.5 opacity-80">{p.bulletChar || "•"}</span>}
        {p.runs.map((r, rIdx) => {
          if (r.isBreak) return <br key={rIdx} />;
          const pt = r.fontSizePt || (isTitle ? 26 : 15);
          const px = Math.max(compact ? 5 : 10, Math.round(pt * (compact ? 0.34 : 1.05 * baseScale)));
          return (
            <span
              key={rIdx}
              style={{
                fontSize: `${px}px`,
                fontWeight: r.bold || isTitle ? 700 : 400,
                fontStyle: r.italic ? "italic" : "normal",
                textDecoration: r.underline ? "underline" : "none",
                color: r.color || defaultInk,
              }}
            >
              {r.text}
            </span>
          );
        })}
      </div>
    ));

  return (
    <div
      style={{
        aspectRatio: `${aspectRatio || 16 / 9}`,
        backgroundColor: bg,
        color: defaultInk,
        width: compact ? "100%" : `${Math.round(860 * zoom)}px`,
        maxWidth: compact ? "100%" : "none",
      }}
      className={`relative overflow-hidden shadow-2xl ring-1 ring-black/15 ${
        compact ? "rounded-lg" : "mx-auto rounded-2xl"
      }`}
    >
      {slide.items.length === 0 ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-4 text-center opacity-50">
          <Presentation size={compact ? 16 : 32} />
          {!compact && <p className="text-xs font-medium">Slide {slide.index} kosong atau berisi elemen grafis</p>}
        </div>
      ) : hasPositionedBoxes ? (
        slide.items.map((item, idx) => {
          if (item.kind === "image") {
            const box = item.box || { left: 10, top: 15, width: 40, height: 40 };
            return (
              <img
                key={idx}
                src={item.url}
                alt={`Slide ${slide.index} media ${idx + 1}`}
                style={{
                  left: `${box.left}%`,
                  top: `${box.top}%`,
                  width: `${box.width}%`,
                  height: `${box.height}%`,
                }}
                className="absolute object-contain select-none"
              />
            );
          }
          const box = item.box || { left: 6, top: 8 + idx * 14, width: 88, height: 22 };
          return (
            <div
              key={idx}
              style={{
                left: `${box.left}%`,
                top: `${box.top}%`,
                width: `${box.width}%`,
                minHeight: `${box.height}%`,
                backgroundColor: item.fillColor || "transparent",
              }}
              className="absolute overflow-hidden px-1 py-0.5 space-y-1"
            >
              {renderParagraphs(item.paragraphs, item.isTitle, zoom)}
            </div>
          );
        })
      ) : (
        <div className="flex h-full w-full flex-col justify-center gap-3 p-6 sm:p-10">
          {slide.items.map((item, idx) =>
            item.kind === "image" ? (
              <img key={idx} src={item.url} alt="" className="max-h-48 object-contain" />
            ) : (
              <div key={idx} className="space-y-1">
                {renderParagraphs(item.paragraphs, item.isTitle, zoom)}
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

export default function DocumentPreviewModal({ file, onClose }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [rawBuffer, setRawBuffer] = useState(null);

  // PDF state
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pdfNumPages, setPdfNumPages] = useState(0);
  const [pdfBlobUrl, setPdfBlobUrl] = useState(null);
  const [pdfFallbackIframe, setPdfFallbackIframe] = useState(false);

  // DOCX / DOC state
  const [docHtml, setDocHtml] = useState("");
  const [legacyWarning, setLegacyWarning] = useState("");
  const [legacyParagraphs, setLegacyParagraphs] = useState([]);

  // PPTX / PPT state
  const [pptData, setPptData] = useState(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [showNotes, setShowNotes] = useState(false);

  // XLSX / CSV state
  const [sheets, setSheets] = useState([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  // TXT / JSON / MD state
  const [textContent, setTextContent] = useState("");
  const [wrapText, setWrapText] = useState(true);

  const objectUrlsRef = useRef([]);
  const modalRef = useRef(null);
  const kind = useMemo(() => getDocumentKind(file), [file]);
  const badgeMeta = useMemo(() => getDocBadgeMeta(file), [file]);
  const fileName = file?.name || file?.filename || "Dokumen";
  const fileSizeLabel = formatDocSize(file?.size);

  const cleanupResources = useCallback(() => {
    for (const u of objectUrlsRef.current) {
      try {
        URL.revokeObjectURL(u);
      } catch {}
    }
    objectUrlsRef.current = [];
  }, []);

  useEffect(() => {
    if (!file) return;
    requestAnimationFrame(() => modalRef.current?.focus?.());
    const onKeyDown = (e) => {
      if (e.key === "Escape" || e.key === "Esc") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        onClose?.();
      } else if (kind === "pptx" && pptData?.slides?.length > 1) {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          setActiveSlideIdx((i) => Math.min(pptData.slides.length - 1, i + 1));
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          setActiveSlideIdx((i) => Math.max(0, i - 1));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [file, kind, pptData, onClose]);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let loadedPdfDoc = null;

    setLoading(true);
    setError("");
    setZoom(1);
    setRawBuffer(null);
    setPdfDoc(null);
    setPdfNumPages(0);
    setPdfBlobUrl(null);
    setPdfFallbackIframe(false);
    setDocHtml("");
    setLegacyWarning("");
    setLegacyParagraphs([]);
    setPptData(null);
    setActiveSlideIdx(0);
    setShowNotes(false);
    setSheets([]);
    setActiveSheetIdx(0);
    setTextContent("");
    cleanupResources();

    async function loadAndParse() {
      try {
        let arrayBuffer;
        if (file.id) {
          const resp = await api.get(`/files/${file.id}`, {
            responseType: "arraybuffer",
            noCache: true,
          });
          arrayBuffer = resp.data;
        } else if (file.url) {
          const resp = await fetch(file.url, { credentials: "include" });
          if (!resp.ok) throw new Error(`Gagal memuat file (${resp.status})`);
          arrayBuffer = await resp.arrayBuffer();
        } else {
          throw new Error("Sumber file tidak tersedia.");
        }

        if (cancelled) return;
        setRawBuffer(arrayBuffer);
        const bytes = new Uint8Array(arrayBuffer);

        if (kind === "pdf") {
          const blob = new Blob([arrayBuffer], { type: "application/pdf" });
          const url = URL.createObjectURL(blob);
          objectUrlsRef.current.push(url);
          setPdfBlobUrl(url);

          try {
            const [pdfjsLib, workerMod] = await Promise.all([
              import("pdfjs-dist"),
              import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
            ]);
            if (cancelled) return;
            pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
            const task = pdfjsLib.getDocument({ data: arrayBuffer.slice(0) });
            const doc = await task.promise;
            if (cancelled) {
              try {
                await doc.destroy();
              } catch {}
              return;
            }
            loadedPdfDoc = doc;
            setPdfDoc(doc);
            setPdfNumPages(doc.numPages || 1);
          } catch {
            // Fallback to iframe blob preview if worker fails
            if (!cancelled) setPdfFallbackIframe(true);
          }
        } else if (kind === "docx" || kind === "doc") {
          if (hasZipMagic(bytes)) {
            const mammoth = await import("mammoth");
            const result = await mammoth.convertToHtml({ arrayBuffer: arrayBuffer.slice(0) });
            if (cancelled) return;
            const sanitized = DOMPurify.sanitize(result?.value || "", {
              USE_PROFILES: { html: true },
              FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input"],
            });
            setDocHtml(
              sanitized ||
                "<p class='text-slate-500 italic'>Dokumen ini tidak memiliki teks yang dapat ditampilkan.</p>"
            );
          } else {
            const extracted = hasOleMagic(bytes) ? extractReadableStringsFromLegacyBinary(bytes) : [];
            setLegacyWarning(
              "File .doc menggunakan format Word lama (biner). Pratinjau penuh tersedia untuk format .docx dan .pdf."
            );
            setLegacyParagraphs(extracted);
          }
        } else if (kind === "pptx" || kind === "ppt") {
          if (hasZipMagic(bytes)) {
            const parsedPpt = await parsePptxBuffer(arrayBuffer, objectUrlsRef.current);
            if (cancelled) return;
            if (!parsedPpt.slides.length) {
              setLegacyWarning("Presentasi ini tidak memiliki slide yang dapat dibaca.");
            } else {
              setPptData(parsedPpt);
            }
          } else {
            const extracted = hasOleMagic(bytes) ? extractReadableStringsFromLegacyBinary(bytes) : [];
            setLegacyWarning(
              "File .ppt menggunakan format PowerPoint lama (biner). Simpan ulang ke .pptx atau .pdf untuk pratinjau slide penuh."
            );
            setLegacyParagraphs(extracted);
          }
        } else if (kind === "xlsx" || kind === "csv") {
          if (bytes.byteLength > 15 * 1024 * 1024) {
            throw new Error("Ukuran spreadsheet terlalu besar untuk pratinjau langsung (maks. 15 MB). Silakan unduh file.");
          }
          const XLSX = await import("xlsx");
          if (cancelled) return;
          const wb =
            kind === "csv"
              ? XLSX.read(new TextDecoder("utf-8").decode(bytes), { type: "string" })
              : XLSX.read(arrayBuffer.slice(0), { type: "array" });
          const parsedSheets = (wb.SheetNames || []).map((name) => {
            const ws = wb.Sheets[name];
            const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
            return {
              name,
              rows: rows.slice(0, 400),
              totalRows: rows.length,
            };
          });
          setSheets(parsedSheets);
        } else if (kind === "text") {
          let decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
          if (fileName.toLowerCase().endsWith(".json")) {
            try {
              decoded = JSON.stringify(JSON.parse(decoded), null, 2);
            } catch {}
          }
          setTextContent(decoded);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.response?.data?.message || err?.message || "Gagal memuat pratinjau dokumen.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAndParse();

    return () => {
      cancelled = true;
      cleanupResources();
      if (loadedPdfDoc) {
        try {
          loadedPdfDoc.destroy();
        } catch {}
      }
    };
  }, [file, kind, fileName, cleanupResources]);

  if (!file) return null;

  const handleDownload = async (e) => {
    e?.stopPropagation?.();
    try {
      let blob;
      if (rawBuffer) {
        blob = new Blob([rawBuffer], {
          type: file.content_type || "application/octet-stream",
        });
      } else if (file.id) {
        const resp = await api.get(`/files/${file.id}`, {
          params: { download: 1 },
          responseType: "blob",
          noCache: true,
        });
        blob = resp.data;
      } else {
        const resp = await fetch(file.url || fileUrl(file.id), { credentials: "include" });
        blob = await resp.blob();
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch {
      const a = document.createElement("a");
      a.href = file.id ? `${fileUrl(file.id)}?download=1` : file.url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const canZoom =
    kind === "pdf" || kind === "docx" || (kind === "pptx" && Boolean(pptData?.slides?.length));

  const currentSlide = pptData?.slides?.[activeSlideIdx] || null;
  const activeSheet = sheets[activeSheetIdx] || null;

  const modal = (
    <div
      ref={modalRef}
      tabIndex={-1}
      className="fixed inset-0 z-[9999] flex flex-col bg-black/85 backdrop-blur-sm animate-fadeIn outline-none"
      onClick={() => onClose?.()}
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau ${fileName}`}
      data-testid="doc-preview-modal"
    >
      {/* Top Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/60 px-3 py-2.5 sm:px-5 text-white shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-extrabold tracking-wide uppercase bg-white/10 text-white border-white/20`}
          >
            {kind === "pptx" || kind === "ppt" ? (
              <Presentation size={12} />
            ) : kind === "xlsx" || kind === "csv" ? (
              <FileSpreadsheet size={12} />
            ) : (
              <FileText size={12} />
            )}
            <span>{badgeMeta.label}</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-white">{fileName}</p>
            <p className="hidden sm:block text-[11px] text-white/65">
              {fileSizeLabel ? `${fileSizeLabel} · ` : ""}
              {kind === "pdf" && pdfNumPages > 0
                ? `${pdfNumPages} halaman · `
                : kind === "pptx" && pptData?.slides?.length
                ? `Slide ${activeSlideIdx + 1} dari ${pptData.slides.length} · `
                : ""}
              Tekan ESC atau klik area luar untuk menutup
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Slide navigation controls */}
          {kind === "pptx" && pptData?.slides?.length > 1 && (
            <div className="flex items-center gap-1 rounded-xl bg-white/10 px-1.5 py-1 mr-1">
              <button
                type="button"
                disabled={activeSlideIdx === 0}
                onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15 disabled:opacity-35 cursor-pointer"
                title="Slide sebelumnya"
                data-testid="doc-preview-prev-slide"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="min-w-[54px] text-center text-xs font-bold tabular-nums">
                {activeSlideIdx + 1} / {pptData.slides.length}
              </span>
              <button
                type="button"
                disabled={activeSlideIdx >= pptData.slides.length - 1}
                onClick={() => setActiveSlideIdx((i) => Math.min(pptData.slides.length - 1, i + 1))}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15 disabled:opacity-35 cursor-pointer"
                title="Slide berikutnya"
                data-testid="doc-preview-next-slide"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          {/* Zoom controls */}
          {canZoom && !loading && !error && (
            <div className="hidden sm:flex items-center gap-1 rounded-xl bg-white/10 px-1.5 py-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15 cursor-pointer"
                title="Perkecil"
                data-testid="doc-preview-zoom-out"
              >
                <ZoomOut size={14} />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="min-w-[44px] text-center text-xs font-bold tabular-nums hover:text-brand cursor-pointer"
                title="Reset zoom 100%"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15 cursor-pointer"
                title="Perbesar"
                data-testid="doc-preview-zoom-in"
              >
                <ZoomIn size={14} />
              </button>
            </div>
          )}

          {kind === "text" && !loading && !error && (
            <button
              type="button"
              onClick={() => setWrapText((w) => !w)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                wrapText ? "bg-white/25 text-white" : "bg-white/10 text-white/80 hover:bg-white/20"
              }`}
              title="Bungkus baris teks"
            >
              <WrapText size={14} />
              <span className="hidden md:inline">Wrap</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand hover:opacity-95 px-3 sm:px-3.5 text-xs font-bold text-white shadow-md transition-all cursor-pointer"
            data-testid="doc-preview-download-btn"
          >
            <Download size={15} />
            <span>Unduh</span>
          </button>

          <button
            type="button"
            onClick={() => onClose?.()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 hover:bg-rose-500 text-white transition-colors cursor-pointer"
            aria-label="Tutup pratinjau"
            title="Tutup"
            data-testid="doc-preview-close-btn"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {loading ? (
          <div
            className="flex flex-1 flex-col items-center justify-center gap-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <Loader2 size={30} className="animate-spin text-brand" />
            <p className="text-sm font-semibold">Memuat pratinjau {badgeMeta.label}…</p>
          </div>
        ) : error ? (
          <div className="flex flex-1 items-center justify-center p-4">
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-md w-full rounded-2xl border border-white/15 bg-slate-900/95 p-6 text-center text-white shadow-2xl space-y-4"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400">
                <AlertCircle size={24} />
              </div>
              <div>
                <p className="text-base font-bold">Pratinjau tidak dapat dimuat</p>
                <p className="mt-1 text-xs text-white/70">{error}</p>
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-xs font-bold text-white hover:opacity-95 cursor-pointer"
              >
                <Download size={15} /> Unduh File
              </button>
            </div>
          </div>
        ) : kind === "pdf" ? (
          pdfFallbackIframe && pdfBlobUrl ? (
            <div className="flex-1 p-3 sm:p-6 overflow-hidden" onClick={(e) => e.stopPropagation()}>
              <iframe
                src={pdfBlobUrl}
                title={fileName}
                className="h-full w-full rounded-2xl bg-white shadow-2xl border border-white/10"
              />
            </div>
          ) : (
            <div
              className="flex-1 overflow-auto p-3 sm:p-6 space-y-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) onClose?.();
              }}
            >
              {Array.from({ length: pdfNumPages }, (_, idx) => (
                <PdfPageCanvas
                  key={idx + 1}
                  pdfDoc={pdfDoc}
                  pageNumber={idx + 1}
                  zoom={zoom}
                />
              ))}
            </div>
          )
        ) : (kind === "docx" || kind === "doc") && docHtml ? (
          <div
            className="flex-1 overflow-auto p-3 sm:p-8"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose?.();
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ width: `${Math.round(820 * zoom)}px` }}
              className="mx-auto max-w-full rounded-2xl bg-white p-6 sm:p-12 text-slate-900 shadow-2xl ring-1 ring-black/10"
            >
              <div
                className="
                  text-[15px] leading-relaxed text-slate-800 break-words
                  [&_h1]:text-2xl [&_h1]:font-extrabold [&_h1]:text-slate-900 [&_h1]:mt-5 [&_h1]:mb-3
                  [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900 [&_h2]:mt-4 [&_h2]:mb-2
                  [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-slate-800 [&_h3]:mt-3 [&_h3]:mb-1.5
                  [&_p]:my-2.5
                  [&_ul]:my-2.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1
                  [&_ol]:my-2.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-1
                  [&_table]:my-4 [&_table]:w-full [&_table]:border-collapse [&_table]:text-sm
                  [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-bold
                  [&_td]:border [&_td]:border-slate-300 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top
                  [&_a]:text-blue-600 [&_a]:underline
                  [&_img]:my-3 [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg
                  [&_blockquote]:border-l-4 [&_blockquote]:border-slate-300 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-slate-600
                "
                dangerouslySetInnerHTML={{ __html: docHtml }}
              />
            </div>
          </div>
        ) : kind === "pptx" && pptData?.slides?.length ? (
          <div
            className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose?.();
            }}
          >
            {/* Slide Thumbnails Rail */}
            {pptData.slides.length > 1 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="order-2 lg:order-1 shrink-0 border-t lg:border-t-0 lg:border-r border-white/10 bg-black/45 p-2.5 lg:w-52 overflow-x-auto lg:overflow-y-auto flex lg:flex-col gap-2.5"
              >
                {pptData.slides.map((sl, i) => (
                  <button
                    key={sl.index}
                    type="button"
                    onClick={() => setActiveSlideIdx(i)}
                    className={`group shrink-0 w-32 lg:w-full text-left rounded-xl p-1.5 transition-all cursor-pointer ${
                      i === activeSlideIdx
                        ? "bg-brand/25 ring-2 ring-brand"
                        : "bg-white/5 hover:bg-white/10 opacity-75 hover:opacity-100"
                    }`}
                  >
                    <div className="pointer-events-none">
                      <SlideCanvas slide={sl} aspectRatio={pptData.aspectRatio} zoom={1} compact />
                    </div>
                    <p className="mt-1 text-center text-[10px] font-bold text-white/80">
                      Slide {sl.index}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {/* Active Slide Stage */}
            <div
              className="order-1 lg:order-2 flex-1 min-w-0 overflow-auto p-3 sm:p-8 flex flex-col items-center justify-center gap-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) onClose?.();
              }}
            >
              {currentSlide && (
                <div onClick={(e) => e.stopPropagation()} className="max-w-full">
                  <SlideCanvas
                    slide={currentSlide}
                    aspectRatio={pptData.aspectRatio}
                    zoom={zoom}
                  />
                </div>
              )}

              {currentSlide?.notes && (
                <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[860px]">
                  <button
                    type="button"
                    onClick={() => setShowNotes((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <StickyNote size={13} />
                    <span>{showNotes ? "Sembunyikan Catatan Presenter" : "Lihat Catatan Presenter"}</span>
                  </button>
                  {showNotes && (
                    <div className="mt-2 rounded-xl border border-white/15 bg-slate-900/90 p-3.5 text-xs leading-relaxed text-white/85">
                      {currentSlide.notes}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (kind === "xlsx" || kind === "csv") && activeSheet ? (
          <div
            className="flex-1 min-h-0 flex flex-col p-3 sm:p-6 gap-3"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose?.();
            }}
          >
            {sheets.length > 1 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mx-auto flex max-w-6xl w-full items-center gap-1.5 overflow-x-auto pb-1"
              >
                {sheets.map((s, idx) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setActiveSheetIdx(idx)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      idx === activeSheetIdx
                        ? "bg-brand text-white"
                        : "bg-white/15 text-white/80 hover:bg-white/25"
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
            <div
              onClick={(e) => e.stopPropagation()}
              className="mx-auto flex-1 min-h-0 w-full max-w-6xl overflow-auto rounded-2xl bg-white text-slate-900 shadow-2xl"
            >
              {activeSheet.rows.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">Sheet ini kosong.</p>
              ) : (
                <table className="w-full border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-100">
                    <tr>
                      <th className="border border-slate-200 px-2.5 py-2 text-center font-bold text-slate-400 w-10">
                        #
                      </th>
                      {(activeSheet.rows[0] || []).map((cell, cIdx) => (
                        <th
                          key={cIdx}
                          className="border border-slate-200 px-3 py-2 text-left font-bold text-slate-800 whitespace-nowrap"
                        >
                          {String(cell ?? "") || `Col ${cIdx + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeSheet.rows.slice(1).map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50">
                        <td className="border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-center text-[11px] font-mono text-slate-400">
                          {rIdx + 2}
                        </td>
                        {(activeSheet.rows[0] || []).map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className="border border-slate-200 px-3 py-1.5 text-slate-700 whitespace-pre-wrap max-w-[280px]"
                          >
                            {String(row?.[cIdx] ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {activeSheet.totalRows > activeSheet.rows.length && (
                <p className="border-t bg-slate-50 px-4 py-2 text-center text-xs text-slate-500">
                  Menampilkan {activeSheet.rows.length} dari {activeSheet.totalRows} baris. Unduh file untuk melihat seluruh data.
                </p>
              )}
            </div>
          </div>
        ) : kind === "text" ? (
          <div
            className="flex-1 overflow-auto p-3 sm:p-8"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose?.();
            }}
          >
            <pre
              onClick={(e) => e.stopPropagation()}
              className={`mx-auto max-w-4xl rounded-2xl bg-white p-6 sm:p-8 font-mono text-xs sm:text-[13px] leading-relaxed text-slate-800 shadow-2xl ${
                wrapText ? "whitespace-pre-wrap break-words" : "whitespace-pre overflow-x-auto"
              }`}
            >
              {textContent || "(File teks kosong)"}
            </pre>
          </div>
        ) : legacyWarning ? (
          <div
            className="flex-1 overflow-auto p-4 sm:p-8 flex flex-col items-center justify-center gap-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose?.();
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-2xl w-full rounded-2xl bg-white p-6 sm:p-8 text-slate-900 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900">
                <AlertCircle size={18} className="shrink-0 mt-0.5 text-amber-600" />
                <div className="text-xs leading-relaxed">
                  <p className="font-bold">{fileName}</p>
                  <p className="mt-0.5">{legacyWarning}</p>
                </div>
              </div>

              {legacyParagraphs.length > 0 && (
                <div className="max-h-[45vh] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    Ekstrak Teks Terbaca
                  </p>
                  {legacyParagraphs.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-5 text-xs font-bold text-white hover:opacity-95 cursor-pointer"
                >
                  <Download size={15} /> Unduh Dokumen
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-4">
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-md w-full rounded-2xl border border-white/15 bg-slate-900/95 p-6 text-center text-white shadow-2xl space-y-4"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-white">
                <FileText size={26} />
              </div>
              <div>
                <p className="truncate text-base font-bold">{fileName}</p>
                <p className="mt-1 text-xs text-white/70">
                  {fileSizeLabel ? `${fileSizeLabel} · ` : ""}Format {badgeMeta.label} belum mendukung pratinjau langsung.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-xs font-bold text-white hover:opacity-95 cursor-pointer"
              >
                <Download size={15} /> Unduh File
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : null;
}
