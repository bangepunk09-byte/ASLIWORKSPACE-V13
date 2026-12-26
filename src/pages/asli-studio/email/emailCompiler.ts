import type {
  EmailBlock,
  EmailBuilderData,
  EmailButtonRadius,
  EmailFontStack,
  EmailTheme,
} from "../studioTypes";

export const EMAIL_FONT_STACKS: Record<EmailFontStack, { label: string; css: string; googleFont?: string }> = {
  jakarta: {
    label: "Plus Jakarta Sans",
    css: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif",
    googleFont: "Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400",
  },
  roboto: {
    label: "Roboto",
    css: "'Roboto', 'Helvetica Neue', Helvetica, Arial, sans-serif",
    googleFont: "Roboto:ital,wght@0,400;0,500;0,700;1,400",
  },
  helvetica: {
    label: "Helvetica / Arial",
    css: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  },
  "dm-sans": {
    label: "DM Sans",
    css: "'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif",
    googleFont: "DM+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400",
  },
  inter: {
    label: "Inter",
    css: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif",
    googleFont: "Inter:wght@400;500;600;700;800",
  },
  poppins: {
    label: "Poppins",
    css: "'Poppins', 'Helvetica Neue', Arial, sans-serif",
    googleFont: "Poppins:ital,wght@0,400;0,600;0,700;1,400",
  },
  montserrat: {
    label: "Montserrat",
    css: "'Montserrat', 'Helvetica Neue', Arial, sans-serif",
    googleFont: "Montserrat:wght@400;500;600;700;800",
  },
  "open-sans": {
    label: "Open Sans",
    css: "'Open Sans', 'Helvetica Neue', Arial, sans-serif",
    googleFont: "Open+Sans:ital,wght@0,400;0,600;0,700;1,400",
  },
  lato: {
    label: "Lato",
    css: "'Lato', 'Helvetica Neue', Arial, sans-serif",
    googleFont: "Lato:ital,wght@0,400;0,700;1,400",
  },
  sans: {
    label: "System Sans (Apple / Segoe)",
    css: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif",
  },
  modern: {
    label: "Modern UI (Jakarta / Roboto)",
    css: "'Plus Jakarta Sans', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    googleFont: "Plus+Jakarta+Sans:wght@400;500;600;700;800",
  },
  serif: {
    label: "Georgia (Editorial Serif)",
    css: "Georgia, 'Times New Roman', Times, serif",
  },
  playfair: {
    label: "Playfair Display (Serif)",
    css: "'Playfair Display', Georgia, 'Times New Roman', serif",
    googleFont: "Playfair+Display:ital,wght@0,600;0,700;1,400",
  },
  mono: {
    label: "JetBrains Mono / Courier",
    css: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    googleFont: "JetBrains+Mono:wght@400;600;700",
  },
};

export interface ParsedYouTubeInfo {
  videoId: string;
  watchUrl: string;
  thumbnailMax: string;
  thumbnailHq: string;
}

/**
 * Extracts a YouTube 11-character video ID from standard watch, youtu.be,
 * embed, shorts, or live URLs without calling any external API.
 */
export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeInfo | null {
  const input = (rawUrl || "").trim();
  if (!input) return null;

  let videoId = "";
  const directIdMatch = /^[a-zA-Z0-9_-]{11}$/.exec(input);
  if (directIdMatch) {
    videoId = directIdMatch[0];
  } else {
    try {
      const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;
      const u = new URL(normalized);
      const host = u.hostname.replace(/^www\./i, "").toLowerCase();

      if (host === "youtu.be") {
        videoId = u.pathname.replace(/^\//, "").split("/")[0] || "";
      } else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
        const vParam = u.searchParams.get("v");
        if (vParam) {
          videoId = vParam;
        } else {
          const parts = u.pathname.split("/").filter(Boolean);
          const idx = parts.findIndex((p) => p === "embed" || p === "shorts" || p === "live" || p === "v");
          if (idx >= 0 && parts[idx + 1]) {
            videoId = parts[idx + 1];
          }
        }
      }
    } catch {
      const regex = /(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([a-zA-Z0-9_-]{11})/;
      const m = regex.exec(input);
      if (m) videoId = m[1];
    }
  }

  videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 11);
  if (videoId.length !== 11) return null;

  return {
    videoId,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailMax: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
    thumbnailHq: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
  };
}

export function isValidEmailLink(raw: string): boolean {
  const s = (raw || "").trim();
  if (!s) return false;
  return /^(https?:\/\/|mailto:|tel:|#|\{\{.*\}\}|\*\|.*\|\*)/i.test(s);
}

export function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeHtmlWithBreaks(raw: string): string {
  return escapeHtml(raw).replace(/\r?\n/g, "<br/>");
}

function sanitizeHref(raw?: string): string {
  const s = (raw || "").trim();
  if (!s) return "#";
  if (/^(https?:\/\/|mailto:|tel:|#|\{\{.*\}\}|\*\|.*\|\*)/i.test(s)) {
    return escapeHtml(s);
  }
  return "#";
}

function sanitizeImgSrc(raw?: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  if (/^(https?:\/\/|data:image\/|\/)/i.test(s)) {
    return escapeHtml(s);
  }
  return "";
}

function buttonRadiusPx(radius: EmailButtonRadius): number {
  if (radius === "pill") return 999;
  if (radius === "square") return 4;
  return 10;
}

export interface EmailValidationIssue {
  blockId: string;
  blockLabel: string;
  message: string;
  severity: "warning" | "info";
}

export function validateEmailDocument(data: EmailBuilderData): EmailValidationIssue[] {
  const issues: EmailValidationIssue[] = [];
  if (!data.subject.trim()) {
    issues.push({
      blockId: "settings",
      blockLabel: "Pengaturan Email",
      message: "Subject email masih kosong.",
      severity: "warning",
    });
  }
  data.blocks.forEach((b, idx) => {
    const label = `Blok ${idx + 1} (${b.type})`;
    if (b.type === "button") {
      if (!isValidEmailLink(b.url)) {
        issues.push({
          blockId: b.id,
          blockLabel: label,
          message: `Tombol "${b.label || "CTA"}" belum memiliki URL valid (https://, mailto:, atau tel:).`,
          severity: "warning",
        });
      }
    } else if (b.type === "hero") {
      if (b.ctaLabel?.trim() && !isValidEmailLink(b.ctaUrl || "")) {
        issues.push({
          blockId: b.id,
          blockLabel: label,
          message: `Tombol hero "${b.ctaLabel}" belum memiliki URL valid.`,
          severity: "warning",
        });
      }
      if (b.imageUrl?.startsWith("data:")) {
        issues.push({
          blockId: b.id,
          blockLabel: label,
          message: "Gambar hero memakai data lokal; gunakan URL https:// publik agar tampil di semua inbox.",
          severity: "info",
        });
      }
    } else if (b.type === "image") {
      if (!b.src.trim()) {
        issues.push({
          blockId: b.id,
          blockLabel: label,
          message: "Gambar belum memiliki sumber URL.",
          severity: "warning",
        });
      } else if (b.src.startsWith("data:")) {
        issues.push({
          blockId: b.id,
          blockLabel: label,
          message: "Gambar memakai data lokal; untuk Mailchimp/Brevo disarankan URL https:// publik.",
          severity: "info",
        });
      }
      if (b.linkUrl?.trim() && !isValidEmailLink(b.linkUrl)) {
        issues.push({
          blockId: b.id,
          blockLabel: label,
          message: "Tautan gambar belum menggunakan format URL valid.",
          severity: "warning",
        });
      }
    } else if (b.type === "youtube") {
      if (!b.videoId) {
        issues.push({
          blockId: b.id,
          blockLabel: label,
          message: "Link YouTube belum valid atau belum diisi.",
          severity: "warning",
        });
      }
    } else if (b.type === "social") {
      const bad = b.links.filter((l) => !isValidEmailLink(l.url));
      if (bad.length > 0) {
        issues.push({
          blockId: b.id,
          blockLabel: label,
          message: `${bad.length} tautan sosial belum memiliki URL valid.`,
          severity: "warning",
        });
      }
    }
  });
  return issues;
}

function renderButtonTable(opts: {
  label: string;
  url: string;
  bgColor: string;
  textColor: string;
  radiusPx: number;
  align: "left" | "center" | "right";
  fullWidth: boolean;
  borderColor?: string;
  fontCss: string;
  openInNewTab?: boolean;
}): string {
  const href = sanitizeHref(opts.url);
  const label = escapeHtml(opts.label || "Buka Tautan");
  const border = opts.borderColor ? `1.5px solid ${opts.borderColor}` : `1px solid ${opts.bgColor}`;
  const target = opts.openInNewTab === false ? "" : ` target="_blank" rel="noopener noreferrer"`;
  const widthAttr = opts.fullWidth ? ` width="100%"` : "";
  const vmlWidth = opts.fullWidth ? "520px" : "220px";
  const arc = Math.min(50, Math.round((opts.radiusPx / 46) * 100));

  return `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0"${widthAttr} style="${opts.fullWidth ? "width:100%;" : ""}margin:${opts.align === "center" ? "0 auto" : opts.align === "right" ? "0 0 0 auto" : "0"};">
    <tr>
      <td align="center" bgcolor="${escapeHtml(opts.bgColor)}" style="border-radius:${opts.radiusPx}px;background-color:${escapeHtml(opts.bgColor)};border:${border};">
        <!--[if mso]>
        <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:46px;v-text-anchor:middle;width:${vmlWidth};" arcsize="${arc}%" strokecolor="${escapeHtml(opts.borderColor || opts.bgColor)}" fillcolor="${escapeHtml(opts.bgColor)}">
          <w:anchorlock/>
          <center style="color:${escapeHtml(opts.textColor)};font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${label}</center>
        </v:roundrect>
        <![endif]-->
        <!--[if !mso]><!-->
        <a href="${href}"${target} style="display:block;padding:13px 28px;font-family:${opts.fontCss};font-size:15px;font-weight:700;line-height:20px;color:${escapeHtml(opts.textColor)};text-decoration:none;border-radius:${opts.radiusPx}px;text-align:center;">${label}</a>
        <!--<![endif]-->
      </td>
    </tr>
  </table>`;
}

function renderBlockHtml(block: EmailBlock, theme: EmailTheme, fontCss: string): string {
  const pt = block.paddingTop ?? 20;
  const pb = block.paddingBottom ?? 20;
  const px = block.paddingX ?? 32;
  const bg = block.bgColor ? `background-color:${escapeHtml(block.bgColor)};` : "";
  const tdStyle = `${bg}padding:${pt}px ${px}px ${pb}px ${px}px;font-family:${fontCss};`;

  switch (block.type) {
    case "header": {
      const logoSrc = sanitizeImgSrc(block.logoUrl);
      const borderBottom = block.showBorderBottom
        ? `border-bottom:1px solid ${escapeHtml(theme.borderColor)};`
        : "";
      const brandColor = escapeHtml(block.textColor || theme.textColor);
      const brandHtml = logoSrc
        ? `<img src="${logoSrc}" alt="${escapeHtml(block.brandName)}" height="${block.logoHeight ?? 32}" style="height:${block.logoHeight ?? 32}px;width:auto;max-width:100%;display:inline-block;border:0;outline:none;text-decoration:none;" />`
        : `<span style="font-family:${fontCss};font-size:18px;font-weight:800;letter-spacing:-0.02em;color:${brandColor};">${escapeHtml(block.brandName)}</span>`;
      const linkedBrand = block.linkUrl
        ? `<a href="${sanitizeHref(block.linkUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:${brandColor};">${brandHtml}</a>`
        : brandHtml;
      return `
      <tr>
        <td align="${block.align}" class="px-mobile" style="${tdStyle}${borderBottom}">
          ${linkedBrand}
          ${block.tagline ? `<div style="margin-top:4px;font-size:12px;color:${escapeHtml(theme.mutedColor)};line-height:1.4;">${escapeHtml(block.tagline)}</div>` : ""}
        </td>
      </tr>`;
    }

    case "hero": {
      const imgSrc = sanitizeImgSrc(block.imageUrl);
      const titleColor = escapeHtml(block.titleColor || theme.textColor);
      const subColor = escapeHtml(block.subtitleColor || theme.mutedColor);
      const imgRow = imgSrc
        ? `<div style="margin-bottom:20px;"><img src="${imgSrc}" alt="${escapeHtml(block.imageAlt || block.title)}" width="${theme.contentWidth - px * 2}" style="width:100%;max-width:100%;height:auto;display:block;border:0;border-radius:12px;" /></div>`
        : "";
      const ctaRow = block.ctaLabel?.trim()
        ? `<div style="margin-top:22px;">${renderButtonTable({
            label: block.ctaLabel,
            url: block.ctaUrl || "#",
            bgColor: block.ctaBgColor || theme.accentColor,
            textColor: block.ctaTextColor || "#FFFFFF",
            radiusPx: 10,
            align: block.align,
            fullWidth: false,
            fontCss,
          })}</div>`
        : "";
      return `
      <tr>
        <td align="${block.align}" class="px-mobile" style="${tdStyle}">
          ${imgRow}
          ${block.eyebrow ? `<div style="margin-bottom:8px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${escapeHtml(theme.accentColor)};">${escapeHtml(block.eyebrow)}</div>` : ""}
          <h1 style="margin:0 0 10px 0;font-family:${fontCss};font-size:28px;line-height:1.22;font-weight:800;letter-spacing:-0.02em;color:${titleColor};">${escapeHtmlWithBreaks(block.title)}</h1>
          <p style="margin:0;font-family:${fontCss};font-size:15px;line-height:1.6;color:${subColor};">${escapeHtmlWithBreaks(block.subtitle)}</p>
          ${ctaRow}
        </td>
      </tr>`;
    }

    case "heading":
      return `
      <tr>
        <td align="${block.align}" class="px-mobile" style="${tdStyle}">
          <h2 style="margin:0;font-family:${fontCss};font-size:${block.size}px;line-height:1.28;font-weight:${block.fontWeight || 700};font-style:${block.italic ? "italic" : "normal"};color:${escapeHtml(block.color || theme.textColor)};">${escapeHtmlWithBreaks(block.text)}</h2>
        </td>
      </tr>`;

    case "text":
      return `
      <tr>
        <td align="${block.align}" class="px-mobile" style="${tdStyle}">
          <p style="margin:0;font-family:${fontCss};font-size:${block.size}px;line-height:${block.lineHeight};font-weight:${block.fontWeight || 400};font-style:${block.italic ? "italic" : "normal"};color:${escapeHtml(block.color || theme.textColor)};">${escapeHtmlWithBreaks(block.text)}</p>
        </td>
      </tr>`;

    case "image": {
      const src = sanitizeImgSrc(block.src);
      if (!src) return "";
      const imgTag = `<img src="${src}" alt="${escapeHtml(block.alt)}"${block.fullWidth ? ` width="${theme.contentWidth - px * 2}"` : ""} style="${block.fullWidth ? "width:100%;" : "max-width:100%;"}height:auto;display:block;border:0;border-radius:${block.radius}px;margin:${block.align === "center" ? "0 auto" : block.align === "right" ? "0 0 0 auto" : "0"};" />`;
      const wrapped = block.linkUrl?.trim()
        ? `<a href="${sanitizeHref(block.linkUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:block;">${imgTag}</a>`
        : imgTag;
      return `
      <tr>
        <td align="${block.align}" class="px-mobile" style="${tdStyle}">
          ${wrapped}
          ${block.caption ? `<div style="margin-top:8px;font-size:12px;line-height:1.45;color:${escapeHtml(theme.mutedColor)};">${escapeHtml(block.caption)}</div>` : ""}
        </td>
      </tr>`;
    }

    case "youtube": {
      const parsed = parseYouTubeUrl(block.youtubeUrl || block.videoId);
      const vid = parsed?.videoId || block.videoId;
      const watchUrl = parsed?.watchUrl || sanitizeHref(block.youtubeUrl);
      const thumbUrl = sanitizeImgSrc(block.customThumbnailUrl) || parsed?.thumbnailHq || "";
      const innerW = Math.max(260, theme.contentWidth - px * 2);
      const innerH = Math.round((innerW * 9) / 16);

      const playBg =
        block.playStyle === "dark-solid"
          ? "background-color:rgba(15,23,42,0.88);border:2px solid rgba(255,255,255,0.92);"
          : block.playStyle === "minimal-ring"
            ? "background-color:rgba(15,23,42,0.38);border:2.5px solid #FFFFFF;"
            : "background-color:#FF0000;border:2px solid rgba(255,255,255,0.92);";
      const playRadius = block.playStyle === "youtube-red" ? "16px" : "999px";
      const playW = block.playStyle === "youtube-red" ? 72 : 66;
      const playH = block.playStyle === "youtube-red" ? 50 : 66;

      const browserChrome =
        block.frameStyle === "browser"
          ? `<tr>
              <td bgcolor="#0F172A" style="background-color:#0F172A;padding:10px 14px;border-radius:12px 12px 0 0;font-family:${fontCss};">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td width="54" style="white-space:nowrap;">
                      <span style="display:inline-block;width:9px;height:9px;border-radius:9px;background-color:#EF4444;margin-right:4px;"></span>
                      <span style="display:inline-block;width:9px;height:9px;border-radius:9px;background-color:#F59E0B;margin-right:4px;"></span>
                      <span style="display:inline-block;width:9px;height:9px;border-radius:9px;background-color:#10B981;"></span>
                    </td>
                    <td style="font-size:11px;color:#94A3B8;font-family:monospace;overflow:hidden;">youtube.com/watch?v=${escapeHtml(vid || "video")}</td>
                  </tr>
                </table>
              </td>
            </tr>`
          : "";

      const frameRadius =
        block.frameStyle === "browser"
          ? "0 0 12px 12px"
          : block.frameStyle === "card"
            ? "12px 12px 0 0"
            : "12px";

      const durationBadge = block.duration?.trim()
        ? `<div style="margin-top:12px;text-align:center;"><span style="display:inline-block;padding:3px 9px;border-radius:999px;background-color:rgba(15,23,42,0.82);color:#FFFFFF;font-size:11px;font-weight:700;font-family:monospace;letter-spacing:0.03em;">${escapeHtml(block.duration)}</span></div>`
        : "";

      const cardFooter =
        block.frameStyle === "card"
          ? `<tr>
              <td bgcolor="#F8FAFC" style="background-color:#F8FAFC;border:1px solid ${escapeHtml(theme.borderColor)};border-top:0;border-radius:0 0 12px 12px;padding:14px 16px;font-family:${fontCss};">
                <div style="font-size:14px;font-weight:700;color:${escapeHtml(theme.textColor)};line-height:1.35;">${escapeHtml(block.title || "Tonton Video")}</div>
                ${block.caption ? `<div style="margin-top:4px;font-size:12px;color:${escapeHtml(theme.mutedColor)};line-height:1.45;">${escapeHtml(block.caption)}</div>` : ""}
              </td>
            </tr>`
          : "";

      const outerCaption =
        block.frameStyle !== "card" && (block.title || block.caption)
          ? `<div style="margin-top:10px;text-align:left;font-family:${fontCss};">
              ${block.title ? `<div style="font-size:14px;font-weight:700;color:${escapeHtml(theme.textColor)};line-height:1.35;">${escapeHtml(block.title)}</div>` : ""}
              ${block.caption ? `<div style="margin-top:3px;font-size:12px;color:${escapeHtml(theme.mutedColor)};line-height:1.45;">${escapeHtml(block.caption)}</div>` : ""}
            </div>`
          : "";

      const watchLink = block.showWatchLink
        ? `<div style="margin-top:8px;text-align:left;"><a href="${escapeHtml(watchUrl)}" target="_blank" rel="noopener noreferrer" style="font-family:${fontCss};font-size:13px;font-weight:700;color:${escapeHtml(theme.accentColor)};text-decoration:none;">${escapeHtml(block.watchLinkLabel || "Tonton Video di YouTube →")}</a></div>`
        : "";

      if (block.showPlayOverlay === false && thumbUrl) {
        return `
      <tr>
        <td align="center" class="px-mobile" style="${tdStyle}">
          <a href="${escapeHtml(watchUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;">
            <img src="${thumbUrl}" alt="${escapeHtml(block.title || "Tonton Video")}" width="${innerW}" style="width:100%;max-width:${innerW}px;height:auto;display:block;border:0;border-radius:${block.frameStyle === "clean" ? 0 : 12}px;" />
          </a>
          ${outerCaption}
          ${watchLink}
        </td>
      </tr>`;
      }

      return `
      <tr>
        <td align="center" class="px-mobile" style="${tdStyle}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
            ${browserChrome}
            <tr>
              <td align="center" valign="middle" background="${thumbUrl}" bgcolor="#0F172A" style="border-radius:${frameRadius};background-color:#0F172A;background-image:url('${thumbUrl}');background-size:cover;background-position:center center;height:${innerH}px;overflow:hidden;">
                <!--[if gte mso 9]>
                <v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:${innerW}px;height:${innerH}px;">
                  <v:fill type="frame" src="${thumbUrl}" color="#0F172A" />
                  <v:textbox inset="0,0,0,0">
                <![endif]-->
                <a href="${escapeHtml(watchUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;width:100%;text-decoration:none;padding:${Math.max(40, Math.round((innerH - playH) / 2) - 10)}px 0;">
                  <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
                    <tr>
                      <td align="center" valign="middle" width="${playW}" height="${playH}" style="width:${playW}px;height:${playH}px;border-radius:${playRadius};${playBg}color:#FFFFFF;font-size:22px;line-height:${playH}px;text-align:center;font-family:Arial,sans-serif;">&#9658;</td>
                    </tr>
                  </table>
                  ${durationBadge}
                </a>
                <!--[if gte mso 9]>
                  </v:textbox>
                </v:rect>
                <![endif]-->
              </td>
            </tr>
            ${cardFooter}
          </table>
          ${outerCaption}
          ${watchLink}
        </td>
      </tr>`;
    }

    case "button":
      return `
      <tr>
        <td align="${block.align}" class="px-mobile" style="${tdStyle}">
          ${renderButtonTable({
            label: block.label,
            url: block.url,
            bgColor: block.buttonColor,
            textColor: block.textColor,
            radiusPx: buttonRadiusPx(block.radius),
            align: block.align,
            fullWidth: block.fullWidth,
            borderColor: block.borderColor,
            fontCss,
            openInNewTab: block.openInNewTab,
          })}
        </td>
      </tr>`;

    case "columns": {
      const cardBg = escapeHtml(block.cardBg || "#F8FAFC");
      const bColor = escapeHtml(block.borderColor || theme.borderColor);
      const colCells = block.items
        .map((item, i) => {
          const img = sanitizeImgSrc(item.imageUrl);
          return `
          <td width="48%" valign="top" class="stack-col${i === 0 ? " stack-gap" : ""}" style="width:48%;background-color:${cardBg};border:1px solid ${bColor};border-radius:12px;padding:18px;font-family:${fontCss};vertical-align:top;">
            ${img ? `<img src="${img}" alt="${escapeHtml(item.title)}" style="width:100%;height:auto;display:block;border:0;border-radius:8px;margin-bottom:12px;" />` : ""}
            ${item.eyebrow ? `<div style="margin-bottom:4px;font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${escapeHtml(theme.accentColor)};">${escapeHtml(item.eyebrow)}</div>` : ""}
            <div style="font-size:15px;font-weight:700;color:${escapeHtml(theme.textColor)};line-height:1.35;margin-bottom:6px;">${escapeHtml(item.title)}</div>
            <div style="font-size:13px;color:${escapeHtml(theme.mutedColor)};line-height:1.55;">${escapeHtmlWithBreaks(item.body)}</div>
            ${item.linkLabel ? `<div style="margin-top:10px;"><a href="${sanitizeHref(item.linkUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:12px;font-weight:700;color:${escapeHtml(theme.accentColor)};text-decoration:none;">${escapeHtml(item.linkLabel)} &rarr;</a></div>` : ""}
          </td>`;
        })
        .join(`<td width="4%" class="stack-hide" style="width:4%;font-size:0;line-height:0;">&nbsp;</td>`);
      return `
      <tr>
        <td class="px-mobile" style="${tdStyle}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;">
            <tr>${colCells}</tr>
          </table>
        </td>
      </tr>`;
    }

    case "callout":
      return `
      <tr>
        <td class="px-mobile" style="${tdStyle}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:${escapeHtml(block.calloutBg)};border:1px solid ${escapeHtml(block.borderColor)};border-radius:12px;">
            <tr>
              <td align="${block.align}" style="padding:20px 22px;font-family:${fontCss};">
                ${block.eyebrow ? `<div style="margin-bottom:6px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${escapeHtml(block.accentColor)};">${escapeHtml(block.eyebrow)}</div>` : ""}
                <div style="font-size:16px;font-weight:700;color:${escapeHtml(theme.textColor)};line-height:1.35;margin-bottom:6px;">${escapeHtml(block.title)}</div>
                ${block.highlightCode ? `<div style="margin:12px 0;padding:12px 18px;border-radius:8px;background-color:#FFFFFF;border:1px dashed ${escapeHtml(block.accentColor)};font-family:Consolas,'Courier New',monospace;font-size:26px;font-weight:800;letter-spacing:0.22em;color:${escapeHtml(theme.textColor)};display:inline-block;">${escapeHtml(block.highlightCode)}</div>` : ""}
                <div style="font-size:13px;color:${escapeHtml(theme.mutedColor)};line-height:1.55;">${escapeHtmlWithBreaks(block.body)}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>`;

    case "divider":
      return `
      <tr>
        <td class="px-mobile" style="${tdStyle}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="border-top:${block.thickness}px ${block.style} ${escapeHtml(block.color)};font-size:0;line-height:0;">&nbsp;</td>
            </tr>
          </table>
        </td>
      </tr>`;

    case "spacer":
      return `
      <tr>
        <td height="${block.height}" style="height:${block.height}px;line-height:${block.height}px;font-size:0;${bg}">&nbsp;</td>
      </tr>`;

    case "social": {
      const linkColor = escapeHtml(block.linkColor || theme.accentColor);
      const linksHtml = block.links
        .map(
          (l) =>
            `<a href="${sanitizeHref(l.url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:0 8px 6px 8px;font-family:${fontCss};font-size:12px;font-weight:700;color:${linkColor};text-decoration:none;">${escapeHtml(l.label)}</a>`
        )
        .join(`<span style="color:${escapeHtml(theme.borderColor)};">&middot;</span>`);
      return `
      <tr>
        <td align="${block.align}" class="px-mobile" style="${tdStyle}">
          ${block.heading ? `<div style="margin-bottom:10px;font-size:12px;font-weight:600;color:${escapeHtml(theme.mutedColor)};">${escapeHtml(block.heading)}</div>` : ""}
          <div>${linksHtml}</div>
        </td>
      </tr>`;
    }

    case "footer": {
      const color = escapeHtml(block.textColor || theme.mutedColor);
      const pref = block.preferencesLabel
        ? ` &middot; <a href="${sanitizeHref(block.preferencesUrl)}" style="color:${color};text-decoration:underline;">${escapeHtml(block.preferencesLabel)}</a>`
        : "";
      const topBorder =
        block.showBorderTop === false ? "" : `border-top:1px solid ${escapeHtml(theme.borderColor)};`;
      return `
      <tr>
        <td align="${block.align}" class="px-mobile" style="${tdStyle}${topBorder}">
          <div style="font-size:12px;font-weight:700;color:${escapeHtml(block.textColor || theme.textColor)};line-height:1.5;">${escapeHtml(block.companyName)}</div>
          <div style="margin-top:4px;font-size:11px;color:${color};line-height:1.55;">${escapeHtmlWithBreaks(block.address)}</div>
          ${block.note ? `<div style="margin-top:8px;font-size:11px;color:${color};line-height:1.5;">${escapeHtmlWithBreaks(block.note)}</div>` : ""}
          <div style="margin-top:10px;font-size:11px;color:${color};line-height:1.5;">
            <a href="${sanitizeHref(block.unsubscribeUrl)}" style="color:${color};text-decoration:underline;">${escapeHtml(block.unsubscribeLabel)}</a>${pref}
          </div>
          <div style="margin-top:6px;font-size:11px;color:${color};opacity:0.85;">${escapeHtml(block.copyright)}</div>
        </td>
      </tr>`;
    }
  }
}

export function compileEmailToHtml(data: EmailBuilderData): string {
  const { theme } = data;
  const fontDef = EMAIL_FONT_STACKS[theme.fontStack] || EMAIL_FONT_STACKS.jakarta;
  const fontCss = fontDef.css;
  const googleFontLink = fontDef.googleFont
    ? `<link href="https://fonts.googleapis.com/css2?family=${fontDef.googleFont}&display=swap" rel="stylesheet" />`
    : "";
  const width = Math.max(480, Math.min(720, Number(theme.contentWidth) || 600));
  const radius = Math.max(0, Math.min(32, Number(theme.cardRadius) || 0));
  const title = escapeHtml(data.subject || "Email Newsletter");
  const preheader = escapeHtml(data.preheader || "");
  const bodyRows = data.blocks.map((b) => renderBlockHtml(b, { ...theme, contentWidth: width }, fontCss)).join("\n");

  return `<!DOCTYPE html>
<html lang="id" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${title}</title>
  ${googleFontLink}
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: ${escapeHtml(theme.outerBg)}; }
    @media only screen and (max-width: 620px) {
      .email-container { width: 100% !important; max-width: 100% !important; border-radius: 0 !important; }
      .px-mobile { padding-left: 20px !important; padding-right: 20px !important; }
      .stack-col { display: block !important; width: 100% !important; box-sizing: border-box !important; }
      .stack-gap { margin-bottom: 12px !important; }
      .stack-hide { display: none !important; width: 0 !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${escapeHtml(theme.outerBg)};font-family:${fontCss};">
  <!-- Preheader Text -->
  <div style="display:none;font-size:1px;color:${escapeHtml(theme.outerBg)};line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">
    ${preheader}&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${escapeHtml(theme.outerBg)}" style="width:100%;background-color:${escapeHtml(theme.outerBg)};">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" class="email-container" width="${width}" cellpadding="0" cellspacing="0" border="0" bgcolor="${escapeHtml(theme.paperBg)}" style="width:${width}px;max-width:${width}px;background-color:${escapeHtml(theme.paperBg)};border-radius:${radius}px;overflow:hidden;border:1px solid ${escapeHtml(theme.borderColor)};">
          ${bodyRows}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
