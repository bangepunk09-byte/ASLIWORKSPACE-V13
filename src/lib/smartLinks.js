import { api } from "./api";

const CLIENT_LINK_CACHE = new Map();
const INFLIGHT_RESOLVES = new Map();

export const SMART_LINK_MARKDOWN_RX = /\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)<>]+)\)/gi;
export const BARE_URL_RX_SRC = "(?:https?:\\/\\/|www\\.)[^\\s<>]+";
export const SMART_LINK_OR_URL_RX_SRC = `\\[[^\\]\\n]{1,160}\\]\\(https?:\\/\\/[^\\s)<>]+\\)|${BARE_URL_RX_SRC}`;

export function normalizeSafeHttpUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const candidate = /^https?:\/\//i.test(s) ? s : /^www\./i.test(s) ? `https://${s}` : s;
  try {
    const u = new URL(candidate);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {}
  return "";
}

export function normalizeExplicitLinkInput(raw) {
  const s = String(raw || "").trim();
  if (!s || /\s/.test(s)) return "";
  if (/^https?:\/\//i.test(s)) return normalizeSafeHttpUrl(s);
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(s)) {
    return normalizeSafeHttpUrl(`https://${s}`);
  }
  return "";
}

export function sanitizeChipLabel(raw, fallback = "Link") {
  const cleaned = String(raw || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return String(fallback || "Link");
  return cleaned.length > 120 ? `${cleaned.slice(0, 118)}…` : cleaned;
}

export function detectSmartLinkMeta(rawUrl) {
  const href = normalizeSafeHttpUrl(rawUrl) || String(rawUrl || "").trim();
  try {
    const u = new URL(href);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const pathLower = (u.pathname || "").toLowerCase();

    if (host === "docs.google.com") {
      if (pathLower.includes("/presentation")) {
        return { href, provider: "google_slides", providerLabel: "Google Slides", displayTitle: "Google Slides", title: "", isPrivateFallback: true };
      }
      if (pathLower.includes("/spreadsheets")) {
        return { href, provider: "google_sheets", providerLabel: "Google Sheets", displayTitle: "Google Sheets", title: "", isPrivateFallback: true };
      }
      if (pathLower.includes("/document")) {
        return { href, provider: "google_docs", providerLabel: "Google Docs", displayTitle: "Google Docs", title: "", isPrivateFallback: true };
      }
      if (pathLower.includes("/forms")) {
        return { href, provider: "google_forms", providerLabel: "Google Forms", displayTitle: "Google Forms", title: "", isPrivateFallback: true };
      }
      return { href, provider: "google_docs", providerLabel: "Google Docs", displayTitle: "Google Docs", title: "", isPrivateFallback: true };
    }
    if (host === "drive.google.com") {
      const label = pathLower.includes("/folders/") ? "Folder Google Drive" : "Google Drive";
      return { href, provider: "google_drive", providerLabel: label, displayTitle: label, title: "", isPrivateFallback: true };
    }
    if (host.endsWith("figma.com")) {
      return { href, provider: "figma", providerLabel: "Figma", displayTitle: "Figma", title: "", isPrivateFallback: false };
    }
    if (host.endsWith("notion.so") || host.endsWith("notion.site")) {
      return { href, provider: "notion", providerLabel: "Notion", displayTitle: "Notion", title: "", isPrivateFallback: false };
    }
    if (host.endsWith("github.com")) {
      return { href, provider: "github", providerLabel: "GitHub", displayTitle: "GitHub", title: "", isPrivateFallback: false };
    }
    if (host.endsWith("youtube.com") || host === "youtu.be") {
      return { href, provider: "youtube", providerLabel: "YouTube", displayTitle: "YouTube", title: "", isPrivateFallback: false };
    }
    if (host.endsWith("loom.com")) {
      return { href, provider: "loom", providerLabel: "Loom", displayTitle: "Loom", title: "", isPrivateFallback: false };
    }
    if (host.endsWith("canva.com")) {
      return { href, provider: "canva", providerLabel: "Canva", displayTitle: "Canva", title: "", isPrivateFallback: false };
    }
    if (host.endsWith("miro.com")) {
      return { href, provider: "miro", providerLabel: "Miro", displayTitle: "Miro", title: "", isPrivateFallback: false };
    }
    if (host.endsWith("trello.com")) {
      return { href, provider: "trello", providerLabel: "Trello", displayTitle: "Trello", title: "", isPrivateFallback: false };
    }

    const lastSeg = (u.pathname || "").split("/").filter(Boolean).pop() || "";
    let decodedSeg = lastSeg;
    try { decodedSeg = decodeURIComponent(lastSeg); } catch {}
    decodedSeg = decodedSeg.trim();
    if (/\.(pdf|docx?|xlsx?|pptx?|csv|zip|rar|png|jpe?g|webp|svg|mp4)$/i.test(decodedSeg)) {
      const isPdf = /\.pdf$/i.test(decodedSeg);
      return {
        href,
        provider: isPdf ? "pdf" : "file",
        providerLabel: decodedSeg,
        displayTitle: decodedSeg,
        title: decodedSeg,
        isPrivateFallback: false,
      };
    }

    return {
      href,
      provider: "web",
      providerLabel: host || "Link",
      displayTitle: host || "Link",
      title: "",
      isPrivateFallback: false,
    };
  } catch {
    return {
      href,
      provider: "web",
      providerLabel: "Link",
      displayTitle: "Link",
      title: "",
      isPrivateFallback: false,
    };
  }
}

export async function resolveSmartLinkMeta(rawUrl) {
  const href = normalizeSafeHttpUrl(rawUrl);
  const fallback = detectSmartLinkMeta(rawUrl);
  if (!href) return fallback;

  if (CLIENT_LINK_CACHE.has(href)) {
    return CLIENT_LINK_CACHE.get(href);
  }
  if (INFLIGHT_RESOLVES.has(href)) {
    return INFLIGHT_RESOLVES.get(href);
  }

  const req = api
    .post("/links/resolve", { url: href })
    .then(({ data }) => {
      const merged = {
        ...fallback,
        ...(data || {}),
        href: data?.url || href,
        displayTitle: sanitizeChipLabel(
          data?.title || data?.displayTitle || fallback.displayTitle,
          fallback.providerLabel
        ),
      };
      if (CLIENT_LINK_CACHE.size > 300) {
        const firstKey = CLIENT_LINK_CACHE.keys().next().value;
        if (firstKey) CLIENT_LINK_CACHE.delete(firstKey);
      }
      CLIENT_LINK_CACHE.set(href, merged);
      return merged;
    })
    .catch(() => fallback)
    .finally(() => {
      INFLIGHT_RESOLVES.delete(href);
    });

  INFLIGHT_RESOLVES.set(href, req);
  return req;
}

export function formatSmartLinkMarkdown(label, rawUrl) {
  const href = normalizeSafeHttpUrl(rawUrl) || String(rawUrl || "").trim();
  const fallback = detectSmartLinkMeta(href).displayTitle;
  const cleanLabel = sanitizeChipLabel(label, fallback);
  return `[${cleanLabel}](${href})`;
}

export function parseSmartLinkToken(token) {
  const m = String(token || "").match(/^\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)<>]+)\)$/i);
  if (!m) return null;
  const href = normalizeSafeHttpUrl(m[2]);
  if (!href) return null;
  const meta = detectSmartLinkMeta(href);
  return {
    label: m[1].trim(),
    href,
    provider: meta.provider,
    raw: token,
  };
}

export function parseLinkEntry(entry) {
  if (!entry) return null;
  if (typeof entry === "object" && entry.url) {
    const href = normalizeSafeHttpUrl(entry.url);
    if (!href) return null;
    const meta = detectSmartLinkMeta(href);
    return {
      href,
      label: entry.label || meta.displayTitle,
      provider: entry.provider || meta.provider,
      isCustomLabel: Boolean(entry.label),
      raw: entry,
    };
  }
  const str = String(entry).trim();
  const parsedMd = parseSmartLinkToken(str);
  if (parsedMd) {
    return {
      href: parsedMd.href,
      label: parsedMd.label,
      provider: parsedMd.provider,
      isCustomLabel: true,
      raw: str,
    };
  }
  const href = normalizeSafeHttpUrl(str);
  if (!href) return null;
  const meta = detectSmartLinkMeta(href);
  return {
    href,
    label: str,
    provider: meta.provider,
    isCustomLabel: false,
    raw: str,
  };
}

export function extractSmartLinksFromText(text) {
  const str = String(text || "");
  if (!str.includes("](")) return [];
  const results = [];
  const rx = /\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)<>]+)\)/gi;
  let match;
  while ((match = rx.exec(str)) !== null) {
    const href = normalizeSafeHttpUrl(match[2]);
    if (!href) continue;
    const meta = detectSmartLinkMeta(href);
    results.push({
      raw: match[0],
      label: match[1],
      href,
      provider: meta.provider,
      index: match.index,
    });
  }
  return results;
}

export function extractPlainUrlInfo(text) {
  const str = String(text || "");
  if (!str) return null;
  // Strip already-converted [label](url) tokens so we only pick bare URLs
  const stripped = str.replace(/\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)<>]+)\)/gi, " ");
  const matches = stripped.match(/https?:\/\/[^\s<>]+/gi);
  if (!matches || matches.length === 0) return null;
  const rawMatch = matches[matches.length - 1].replace(/[.,;:!?)\]]+$/, "");
  const href = normalizeSafeHttpUrl(rawMatch);
  if (!href) return null;
  return { raw: rawMatch, href };
}

export function extractFirstPlainUrlFromText(text) {
  return extractPlainUrlInfo(text)?.href || "";
}

export function replaceLastRawUrlWithChip(text, targetUrlOrRaw, chipLabel, rawMatchHint = "") {
  const str = String(text || "");
  const href = normalizeSafeHttpUrl(targetUrlOrRaw) || String(targetUrlOrRaw || "").trim();
  if (!str || !href) return str;

  const mdToken = formatSmartLinkMarkdown(chipLabel, href);
  const candidates = Array.from(
    new Set([rawMatchHint, targetUrlOrRaw, href].map((s) => String(s || "").trim()).filter(Boolean))
  );

  for (const cand of candidates) {
    const esc = cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(`(?<!\\]\\()${esc}`, "gi");
    let lastMatch = null;
    let m;
    while ((m = rx.exec(str)) !== null) {
      lastMatch = m;
    }
    if (lastMatch) {
      return str.slice(0, lastMatch.index) + mdToken + str.slice(lastMatch.index + lastMatch[0].length);
    }
  }
  return str;
}

export function renameSmartLinkInText(text, rawToken, newLabel) {
  const str = String(text || "");
  const parsed = parseSmartLinkToken(rawToken);
  if (!parsed) return str;
  const nextToken = formatSmartLinkMarkdown(newLabel, parsed.href);
  return str.replace(rawToken, nextToken);
}

export function revertSmartLinkInText(text, rawToken) {
  const str = String(text || "");
  const parsed = parseSmartLinkToken(rawToken);
  if (!parsed) return str;
  return str.replace(rawToken, parsed.href);
}
