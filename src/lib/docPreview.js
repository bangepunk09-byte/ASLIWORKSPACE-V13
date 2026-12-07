// Lightweight helpers for detecting document types and opening the in-app DocumentPreviewModal.
// Heavy parsers (pdfjs-dist, mammoth, jszip, xlsx) are lazy-loaded only when the modal opens.

export const DOC_PREVIEW_EVENT = "circle:open-doc-preview";

function getFileExtension(name = "") {
  const clean = String(name || "").split("?")[0].split("#")[0].trim().toLowerCase();
  const idx = clean.lastIndexOf(".");
  return idx >= 0 ? clean.slice(idx + 1) : "";
}

export function getDocumentKind(file) {
  if (!file) return "other";
  const ct = String(file.content_type || file.mimetype || file.type || "").toLowerCase();
  const ext = getFileExtension(file.name || file.filename || file.original_name || "");

  if (ct === "application/pdf" || ct.endsWith("/pdf") || ext === "pdf") return "pdf";

  if (
    ct === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    ext === "docx"
  ) {
    return "docx";
  }
  if (ct === "application/msword" || ext === "doc") return "doc";

  if (
    ct === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
    ct === "application/vnd.openxmlformats-officedocument.presentationml.slideshow" ||
    ext === "pptx" ||
    ext === "ppsx"
  ) {
    return "pptx";
  }
  if (ct === "application/vnd.ms-powerpoint" || ext === "ppt" || ext === "pps") return "ppt";

  if (
    ct === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    ct === "application/vnd.ms-excel" ||
    ext === "xlsx" ||
    ext === "xls"
  ) {
    return "xlsx";
  }

  if (ct === "text/csv" || ext === "csv") return "csv";

  if (
    ct.startsWith("text/") ||
    ct === "application/json" ||
    ct === "application/xml" ||
    ["txt", "md", "markdown", "json", "log", "xml", "yaml", "yml"].includes(ext)
  ) {
    return "text";
  }

  return "other";
}

export function isImageFile(file) {
  if (!file) return false;
  const ct = String(file.content_type || file.mimetype || file.type || "").toLowerCase();
  if (ct.startsWith("image/")) return true;
  const ext = getFileExtension(file.name || file.filename || "");
  return ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "heic", "heif"].includes(ext);
}

export function isPreviewableDocument(file) {
  if (!file || isImageFile(file)) return false;
  const kind = getDocumentKind(file);
  return ["pdf", "docx", "doc", "pptx", "ppt", "xlsx", "csv", "text"].includes(kind);
}

export function getDocBadgeMeta(file) {
  const kind = getDocumentKind(file);
  switch (kind) {
    case "pdf":
      return {
        kind,
        label: "PDF",
        badgeClass: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/20",
        iconColor: "text-rose-600 dark:text-rose-400",
      };
    case "docx":
    case "doc":
      return {
        kind,
        label: kind === "docx" ? "DOCX" : "DOC",
        badgeClass: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/20",
        iconColor: "text-sky-600 dark:text-sky-400",
      };
    case "pptx":
    case "ppt":
      return {
        kind,
        label: kind === "pptx" ? "PPTX" : "PPT",
        badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/20",
        iconColor: "text-amber-600 dark:text-amber-400",
      };
    case "xlsx":
    case "csv":
      return {
        kind,
        label: kind === "csv" ? "CSV" : "XLSX",
        badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
        iconColor: "text-emerald-600 dark:text-emerald-400",
      };
    case "text":
      return {
        kind,
        label: "TXT",
        badgeClass: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/20",
        iconColor: "text-slate-600 dark:text-slate-300",
      };
    default:
      return {
        kind,
        label: (getFileExtension(file?.name) || "FILE").toUpperCase().slice(0, 5),
        badgeClass: "bg-brand/10 text-brand border-brand/20",
        iconColor: "text-brand",
      };
  }
}

export function formatDocSize(bytes) {
  const n = Number(bytes || 0);
  if (!n || Number.isNaN(n)) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function openDocumentPreview(file) {
  if (!file || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(DOC_PREVIEW_EVENT, { detail: file }));
}
