export interface MetadataStripResult {
  id: string;
  originalName: string;
  cleanFilename: string;
  width: number;
  height: number;
  originalSize: number;
  cleanSize: number;
  removedTags: string[];
  cleanBlob: Blob;
  previewUrl?: string;
  cleanedAt: string;
}

export function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function scanImageMetadataMarkers(bytes: Uint8Array, mime: string): string[] {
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
        if (hdr.startsWith("Exif")) found.add("EXIF / Info Kamera");
        if (hdr.includes("ns.adobe.com/xap")) found.add("Adobe XMP");
      } else if (marker === 0xe2) {
        const hdr = asciiSlice(i + 4, 20);
        if (hdr.includes("ICC_PROFILE")) found.add("ICC Profile");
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
      if (tag === "tEXt" || tag === "iTXt" || tag === "zTXt") found.add("PNG Text / Author");
      if (tag === "iCCP") found.add("ICC Profile");
      if (tag === "IEND" || len < 0) break;
      i += 12 + len;
    }
  } else if (mime.includes("webp")) {
    const hdr = asciiSlice(0, Math.min(bytes.length, 1024));
    if (hdr.includes("EXIF")) found.add("WebP EXIF");
    if (hdr.includes("XMP")) found.add("WebP XMP");
    if (hdr.includes("ICCP")) found.add("ICC Profile");
  }

  return Array.from(found);
}

export async function stripImageMetadataAndBuildBlob(file: File): Promise<MetadataStripResult> {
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
      id: `meta_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      originalName: file.name,
      cleanFilename: `${baseName}-clean.${ext}`,
      width: w,
      height: h,
      originalSize: file.size,
      cleanSize: cleanBlob.size,
      removedTags,
      cleanBlob,
      cleanedAt: new Date().toISOString(),
    };
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}
