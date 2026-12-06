import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Image as ImageIcon } from "lucide-react";
import defaultAdMockupImg from "../assets/images/sidebar_ad_mockup_vertical_1796487664896.jpg";
import { api } from "../lib/api";

export const DEFAULT_AD_MOCKUP_IMAGE = defaultAdMockupImg;

export function resolveAdImageSrc(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || s === "__default_mockup__") return defaultAdMockupImg;
  if (s.startsWith("/api/platform-ads/file/")) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {}
  return defaultAdMockupImg;
}

export function resolveSafeAdHref(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {}
  return "";
}

/**
 * 4:5 vertical ad placement widget rendered directly beneath "Topik & Diskusi Hangat".
 * Also reused in Platform Owner Console (previewMode=true) for 1:1 live mockup preview.
 */
export function SidebarAdCard({ ad, index = 0, total = 1, onPrev, onNext, previewMode = false }) {
  const [imgError, setImgError] = useState(false);
  const src = useMemo(() => resolveAdImageSrc(ad?.image_url), [ad?.image_url]);
  const href = useMemo(() => resolveSafeAdHref(ad?.cta_url), [ad?.cta_url]);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  if (!ad) return null;

  const sponsorLabel = String(ad.sponsor_label || "Sorotan").trim() || "Sorotan";
  const title = String(ad.title || "").trim();
  const caption = String(ad.caption || "").trim();
  const ctaLabel = String(ad.cta_label || "").trim() || "Selengkapnya";

  const handleTrackClick = () => {
    if (previewMode || !ad.id) return;
    api.post(`/platform-ads/${encodeURIComponent(ad.id)}/click`).catch(() => {});
  };

  const mediaContent = (
    <div className="relative w-full aspect-[4/5] overflow-hidden rounded-2xl bg-surface2 ring-1 ring-black/[0.04] dark:ring-white/[0.06]">
      {!imgError ? (
        <img
          src={src}
          alt={title || caption || "Sorotan 4:5"}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover/ad:scale-[1.025]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 p-5 text-center">
          <ImageIcon size={24} className="text-sub" />
          <p className="text-xs font-semibold text-ink">{title || "Sorotan"}</p>
          <p className="text-[11px] text-sub">Gambar tidak dapat dimuat</p>
        </div>
      )}
    </div>
  );

  return (
    <article
      className="card group/ad p-3.5"
      data-testid={previewMode ? "owner-ad-preview-card" : "beranda-sidebar-ad"}
    >
      {/* Quiet natural metadata header — unboxed typography */}
      <div className="flex items-center justify-between gap-2 px-0.5 pb-2.5">
        <div className="flex items-center gap-1.5 min-w-0 text-[11px] font-medium text-sub">
          <span className="truncate">{sponsorLabel}</span>
          {total > 1 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums shrink-0">
                {index + 1}/{total}
              </span>
            </>
          )}
        </div>
        {total > 1 && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onPrev}
              aria-label="Sebelumnya"
              className="flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Berikutnya"
              className="flex h-6 w-6 items-center justify-center rounded-md text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>

      {/* 4:5 Vertical Visual with inset margin and curved corners */}
      {href && !previewMode ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleTrackClick}
          className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {mediaContent}
        </a>
      ) : (
        mediaContent
      )}

      {/* Caption & Red CTA Button below 4:5 image */}
      {(title || caption || href || (previewMode && ctaLabel)) && (
        <div className="px-0.5 pt-3 pb-0.5 space-y-2">
          {title && (
            <h4 className="text-[13px] font-bold leading-snug text-ink text-balance">
              {title}
            </h4>
          )}
          {caption && (
            <p className="text-xs leading-relaxed text-sub whitespace-pre-line break-words">
              {caption}
            </p>
          )}
          {(href || (previewMode && ad.cta_label?.trim())) && (
            previewMode ? (
              <div className="pt-1.5">
                <span className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#FF5364] px-4 text-xs font-semibold text-white shadow-xs whitespace-nowrap">
                  <span className="truncate">{ctaLabel}</span>
                  <ExternalLink size={12} className="shrink-0" />
                </span>
              </div>
            ) : (
              <div className="pt-1.5">
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleTrackClick}
                  data-testid="beranda-sidebar-ad-cta"
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#FF5364] hover:bg-[#E64152] active:scale-[0.99] px-4 text-xs font-semibold text-white shadow-xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5364] focus-visible:ring-offset-2 whitespace-nowrap"
                >
                  <span className="truncate">{ctaLabel}</span>
                  <ExternalLink size={12} className="shrink-0" />
                </a>
              </div>
            )
          )}
        </div>
      )}
    </article>
  );
}

export default function SidebarAdPlacement({ ads = [] }) {
  const activeAds = Array.isArray(ads) ? ads.filter(Boolean) : [];
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (activeIdx >= activeAds.length) {
      setActiveIdx(0);
    }
  }, [activeAds.length, activeIdx]);

  useEffect(() => {
    if (activeAds.length <= 1 || paused) return;
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % activeAds.length);
    }, 9000);
    return () => clearInterval(timer);
  }, [activeAds.length, paused]);

  if (activeAds.length === 0) return null;

  const current = activeAds[activeIdx] || activeAds[0];
  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <SidebarAdCard
        ad={current}
        index={activeIdx}
        total={activeAds.length}
        onPrev={() => setActiveIdx((prev) => (prev - 1 + activeAds.length) % activeAds.length)}
        onNext={() => setActiveIdx((prev) => (prev + 1) % activeAds.length)}
      />
    </div>
  );
}
