import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { api, invalidateApiGetCache } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { useSmoothExpandWidth } from "../../lib/useSmoothExpandWidth";
import { ExpandWidthButton, PageHeader } from "../../components/common";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import {
  clearCachedMarketingSocial,
  readCachedMarketingSocial,
  writeCachedMarketingSocial,
} from "../../lib/marketingCache";
import SocialTrendChart from "./SocialTrendChart";
import SocialPostDetailModal from "./SocialPostDetailModal";
import SocialBrandManagerModal from "./SocialBrandManagerModal";
import SocialQuickImportModal from "./SocialQuickImportModal";
import {
  FORMAT_NAMES,
  GOALS,
  MIN_REACH_OPTIONS,
  TREND_METRICS,
  buildDatePresets,
  buildTrendBuckets,
  enrichPost,
  exportPostsToExcel,
  fmtDec,
  fmtInt,
  fmtJakartaTimestamp,
  fmtLongDate,
  fmtRangeLabel,
  fmtRate,
  followersSourceLabel,
  formatRate,
  getPostTitle,
  medianReach,
  summarizePosts,
} from "./socialAnalyticsUtils";

const PAGE_SIZE = 10;

function SocialDashboardSkeleton() {
  return (
    <div className="space-y-5 animate-skeleton-fade">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="h-28 rounded-2xl border border-border bg-surface animate-pulse" />
        ))}
      </div>
      <div className="h-32 rounded-2xl border border-border bg-surface animate-pulse" />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-24 rounded-2xl border border-border bg-surface animate-pulse" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 h-[360px] rounded-2xl border border-border bg-surface animate-pulse" />
        <div className="lg:col-span-4 h-[360px] rounded-2xl border border-border bg-surface animate-pulse" />
      </div>
    </div>
  );
}

export default function MarketingHub() {
  const { me, ws, canAccessMarketing, currentRoomSlug } = useApp();
  const navigate = useNavigate();
  const hasMarketingAccess = Boolean(canAccessMarketing);
  const currentUserId = me?.user_id || null;
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth(
    "circle_marketing_wide_layout"
  );

  const initialCachedRef = useRef(undefined);
  if (initialCachedRef.current === undefined) {
    initialCachedRef.current = readCachedMarketingSocial(currentUserId);
  }
  const [payload, setPayload] = useState(() => initialCachedRef.current);
  const [loading, setLoading] = useState(() => !initialCachedRef.current);
  const [syncingAll, setSyncingAll] = useState(false);
  const [refreshingFollowersId, setRefreshingFollowersId] = useState(null); // "all" | brandId | null

  // Interactive Dashboard Filters
  const currentCalendarYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(() => String(currentCalendarYear));
  const [selectedBrandId, setSelectedBrandId] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [activePreset, setActivePreset] = useState("all");
  const [formatFilter, setFormatFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [trendMetric, setTrendMetric] = useState("er");
  const [goal, setGoal] = useState("er");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [minReach, setMinReach] = useState("0");
  const [sortBy, setSortBy] = useState("er");
  const [sortDir, setSortDir] = useState(-1);
  const [page, setPage] = useState(0);
  const [showMethodology, setShowMethodology] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearchQuery(searchQuery), 140);
    return () => clearTimeout(id);
  }, [searchQuery]);

  // Modals
  const [selectedPost, setSelectedPost] = useState(null);
  const [showBrandManager, setShowBrandManager] = useState(false);
  const [showQuickImport, setShowQuickImport] = useState(false);

  const rankingSectionRef = useRef(null);

  const loadDashboard = useCallback(
    async (silent = false, bypassCache = false) => {
      if (!hasMarketingAccess) {
        setLoading(false);
        return;
      }
      const cached = readCachedMarketingSocial(currentUserId);
      if (cached && !silent) {
        setPayload(cached);
        setLoading(false);
      } else if (!silent && !cached) {
        setLoading(true);
      }
      if (bypassCache) {
        invalidateApiGetCache("/marketing");
      }
      try {
        const res = await api.get("/marketing/social-dashboard");
        if (res.data) {
          writeCachedMarketingSocial(res.data, currentUserId);
          setPayload((prev) => {
            if (
              prev &&
              !bypassCache &&
              prev.last_synced_at === res.data.last_synced_at &&
              prev.seeded_at === res.data.seeded_at &&
              Array.isArray(prev.brands) &&
              Array.isArray(res.data.brands) &&
              prev.brands.length === res.data.brands.length &&
              Array.isArray(prev.posts) &&
              Array.isArray(res.data.posts) &&
              prev.posts.length === res.data.posts.length &&
              prev.posts[0]?.id === res.data.posts[0]?.id &&
              prev.posts[0]?.updated_at === res.data.posts[0]?.updated_at
            ) {
              return prev;
            }
            return res.data;
          });
        }
      } catch (err) {
        if (!silent && !cached && err?.response?.status !== 403) {
          toast.error("Gagal memuat dashboard Social Performance");
        }
      } finally {
        setLoading(false);
      }
    },
    [hasMarketingAccess, currentUserId]
  );

  useEffect(() => {
    const cached = readCachedMarketingSocial(currentUserId);
    if (cached) {
      setPayload((prev) => prev || cached);
      setLoading(false);
    }
    loadDashboard(Boolean(cached), false);
  }, [loadDashboard, currentUserId]);

  useEffect(() => {
    if (!hasMarketingAccess) return undefined;
    const onWs = (e) => {
      if (e?.detail?.type === "marketing:changed") {
        clearCachedMarketingSocial(currentUserId);
        loadDashboard(true, true);
      }
    };
    window.addEventListener("circle:ws", onWs);
    return () => window.removeEventListener("circle:ws", onWs);
  }, [loadDashboard, hasMarketingAccess, currentUserId]);

  const brands = useMemo(() => (Array.isArray(payload?.brands) ? payload.brands : []), [payload]);
  const brandById = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);
  const brandByName = useMemo(
    () => new Map(brands.map((b) => [b.name.toLowerCase(), b])),
    [brands]
  );

  const allPosts = useMemo(() => {
    const raw = Array.isArray(payload?.posts) ? payload.posts : [];
    return raw.map(enrichPost);
  }, [payload]);

  // Dynamic list of report years: always includes current calendar year, next year (auto new report for 2027+), and any year present in posts
  const availableYears = useMemo(() => {
    const set = new Set([currentCalendarYear, currentCalendarYear + 1]);
    for (const p of allPosts) {
      const y = Number(String(p.date || "").slice(0, 4));
      if (Number.isFinite(y) && y >= 2020 && y <= 2100) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [allPosts, currentCalendarYear]);

  const yearPosts = useMemo(
    () => allPosts.filter((p) => String(p.date || "").startsWith(`${selectedYear}-`)),
    [allPosts, selectedYear]
  );

  const dateBounds = useMemo(() => {
    const yearFirst = `${selectedYear}-01-01`;
    const yearLast = `${selectedYear}-12-31`;
    if (!yearPosts.length) {
      return { first: yearFirst, last: yearLast };
    }
    let first = yearPosts[0].date;
    let last = yearPosts[0].date;
    for (const p of yearPosts) {
      if (p.date && p.date < first) first = p.date;
      if (p.date && p.date > last) last = p.date;
    }
    return { first, last };
  }, [yearPosts, selectedYear]);

  // Keep date range aligned when selectedYear or dataset bounds change
  useEffect(() => {
    setStartDate(dateBounds.first);
    setEndDate(dateBounds.last);
    setActivePreset("all");
    setPage(0);
  }, [selectedYear, dateBounds.first, dateBounds.last]);

  // Reset selectedBrandId if brand was removed
  useEffect(() => {
    if (selectedBrandId !== "all" && !brandById.has(selectedBrandId)) {
      setSelectedBrandId("all");
    }
  }, [selectedBrandId, brandById]);

  const presets = useMemo(
    () => buildDatePresets(dateBounds.first, dateBounds.last, selectedYear),
    [dateBounds.first, dateBounds.last, selectedYear]
  );

  const effectiveStart = startDate || dateBounds.first;
  const effectiveEnd = endDate || dateBounds.last;

  // Dynamic account options scoped to selected year + brand
  const accountOptions = useMemo(() => {
    const set = new Set();
    for (const p of yearPosts) {
      if (
        selectedBrandId !== "all" &&
        p.brand_id !== selectedBrandId &&
        p.brand !== brandById.get(selectedBrandId)?.name
      ) {
        continue;
      }
      if (p.account) set.add(p.account);
    }
    return [
      { value: "all", label: "Semua akun" },
      ...Array.from(set)
        .sort()
        .map((acc) => ({ value: acc, label: `@${acc}` })),
    ];
  }, [yearPosts, selectedBrandId, brandById]);

  // Scope for format comparison (year + date + brand + account, NOT format filter)
  const formatScopePosts = useMemo(() => {
    const targetBrand = selectedBrandId !== "all" ? brandById.get(selectedBrandId) : null;
    return yearPosts.filter((p) => {
      if (effectiveStart && p.date < effectiveStart) return false;
      if (effectiveEnd && p.date > effectiveEnd) return false;
      if (targetBrand && p.brand_id !== targetBrand.id && p.brand !== targetBrand.name) {
        return false;
      }
      if (accountFilter !== "all" && p.account !== accountFilter) return false;
      return true;
    });
  }, [yearPosts, effectiveStart, effectiveEnd, selectedBrandId, brandById, accountFilter]);

  // Visible posts for KPIs, Trend, Brand Comparison, Ranking
  const visiblePosts = useMemo(() => {
    if (formatFilter === "all") return formatScopePosts;
    return formatScopePosts.filter((p) => p.format === formatFilter);
  }, [formatScopePosts, formatFilter]);

  const postCountByBrandId = useMemo(() => {
    const map = new Map();
    for (const p of yearPosts) {
      if (effectiveStart && p.date < effectiveStart) continue;
      if (effectiveEnd && p.date > effectiveEnd) continue;
      const b = brandById.get(p.brand_id) || brandByName.get(p.brand.toLowerCase());
      if (b) map.set(b.id, (map.get(b.id) || 0) + 1);
    }
    return map;
  }, [yearPosts, effectiveStart, effectiveEnd, brandById, brandByName]);

  const summary = useMemo(() => summarizePosts(visiblePosts), [visiblePosts]);
  const overallMedianReach = useMemo(() => medianReach(visiblePosts), [visiblePosts]);

  const formatCounts = useMemo(() => {
    const counts = { Carousel: 0, Reel: 0, Foto: 0 };
    for (const p of visiblePosts) {
      if (counts[p.format] !== undefined) counts[p.format] += 1;
    }
    return counts;
  }, [visiblePosts]);

  const activeBrandsList = useMemo(() => {
    if (selectedBrandId === "all") return brands;
    const found = brandById.get(selectedBrandId);
    return found ? [found] : brands;
  }, [brands, selectedBrandId, brandById]);

  const trendData = useMemo(
    () => buildTrendBuckets(visiblePosts, effectiveStart, effectiveEnd),
    [visiblePosts, effectiveStart, effectiveEnd]
  );

  // Per-brand comparison rows (single-pass Map bucketing)
  const brandComparison = useMemo(() => {
    const brandIdByName = new Map();
    const postsByBrandId = new Map();
    for (const b of activeBrandsList) {
      postsByBrandId.set(b.id, []);
      if (b.name) brandIdByName.set(b.name, b.id);
    }
    for (const p of visiblePosts) {
      const bid =
        p.brand_id && postsByBrandId.has(p.brand_id)
          ? p.brand_id
          : (p.brand ? brandIdByName.get(p.brand) : undefined);
      if (bid) postsByBrandId.get(bid).push(p);
    }
    const list = activeBrandsList.map((b) => {
      const rows = postsByBrandId.get(b.id) || [];
      const total = summarizePosts(rows);
      let top = null;
      for (const p of rows) {
        if (p.er === null || p.er === undefined) continue;
        if (
          !top ||
          p.er > (top.er ?? -1) ||
          (p.er === top.er &&
            ((p.reach ?? 0) > (top.reach ?? 0) ||
              ((p.reach ?? 0) === (top.reach ?? 0) && p.date.localeCompare(top.date) > 0)))
        ) {
          top = p;
        }
      }
      return { brand: b, total, top };
    });
    const maxEr = Math.max(0.001, ...list.map((item) => item.total.er ?? 0));
    return { list, maxEr };
  }, [activeBrandsList, visiblePosts]);

  // Format comparison matrix per brand (single-pass Map bucketing)
  const formatMatrix = useMemo(() => {
    const goalKeys = [goal, ...Object.keys(GOALS).filter((k) => k !== goal)];
    const brandIdSet = new Set(activeBrandsList.map((b) => b.id));
    const brandIdByName = new Map();
    for (const b of activeBrandsList) {
      if (b.name) brandIdByName.set(b.name, b.id);
    }
    const buckets = new Map();
    for (const p of formatScopePosts) {
      const bid =
        p.brand_id && brandIdSet.has(p.brand_id)
          ? p.brand_id
          : (p.brand ? brandIdByName.get(p.brand) : undefined);
      if (!bid || !p.format) continue;
      const key = `${bid}::${p.format}`;
      let arr = buckets.get(key);
      if (!arr) {
        arr = [];
        buckets.set(key, arr);
      }
      arr.push(p);
    }

    const groups = activeBrandsList.map((b) => {
      const rows = FORMAT_NAMES.map((fmt) => {
        const subset = buckets.get(`${b.id}::${fmt}`) || [];
        const total = summarizePosts(subset);
        let measured = 0;
        for (const post of subset) {
          if (post[goal] !== null && post[goal] !== undefined) measured += 1;
        }
        return {
          format: fmt,
          total,
          measured,
          values: {
            er: total.er,
            reach: medianReach(subset),
            sharesRate: formatRate(subset, "shares"),
            savesRate: formatRate(subset, "saves"),
            followsRate: formatRate(subset, "follows"),
          },
        };
      });

      const candidates = rows
        .filter((r) => r.measured >= 5 && r.values[goal] !== null)
        .sort((aRow, bRow) => bRow.values[goal] - aRow.values[goal]);
      const [first, second] = candidates;
      const priorityFormat =
        second && first.values[goal] > 0 && first.values[goal] > second.values[goal]
          ? first.format
          : null;

      return { brand: b, rows, priorityFormat };
    });

    return { goalKeys, groups };
  }, [activeBrandsList, formatScopePosts, goal]);

  // Ranking table filtered + sorted + paginated
  const rankedPosts = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase();
    const minReachNum = Number(minReach || 0);
    const filtered = visiblePosts.filter((p) => {
      if (minReachNum > 0 && (p.reach === null || p.reach < minReachNum)) return false;
      if (q) {
        const hay = `${p.caption || ""} ${p.account || ""} ${p.brand || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (sortBy === "date") return sortDir * a.date.localeCompare(b.date);
      const av = a[sortBy];
      const bv = b[sortBy];
      const aNull = av === null || av === undefined;
      const bNull = bv === null || bv === undefined;
      if (aNull && bNull) return b.date.localeCompare(a.date);
      if (aNull) return 1;
      if (bNull) return -1;
      if (av === bv) return (b.reach ?? 0) - (a.reach ?? 0);
      return sortDir * (av - bv);
    });
  }, [visiblePosts, debouncedSearchQuery, minReach, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(rankedPosts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedPosts = useMemo(
    () => rankedPosts.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [rankedPosts, safePage]
  );

  // Handlers
  const handleSelectPreset = (preset) => {
    setStartDate(preset.start);
    setEndDate(preset.end);
    setActivePreset(preset.id);
    setPage(0);
  };

  const handleSelectGoal = (nextGoal) => {
    setGoal(nextGoal);
    setSortBy(nextGoal);
    setSortDir(-1);
    setPage(0);
  };

  const handleResetFilters = () => {
    setSelectedBrandId("all");
    setStartDate(dateBounds.first);
    setEndDate(dateBounds.last);
    setActivePreset("all");
    setFormatFilter("all");
    setAccountFilter("all");
    setSearchQuery("");
    setMinReach("0");
    setPage(0);
  };

  const handleSortHeader = (colKey) => {
    if (sortBy === colKey) {
      setSortDir((d) => -d);
    } else {
      setSortBy(colKey);
      setSortDir(-1);
    }
    setPage(0);
  };

  const handleDrilldownFormat = (brandId, fmt) => {
    setSelectedBrandId(brandId);
    setFormatFilter(fmt);
    setPage(0);
    rankingSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleRefreshFollowers = async (brandId = null) => {
    setRefreshingFollowersId(brandId || "all");
    try {
      const res = await api.post(
        "/marketing/followers/refresh",
        brandId ? { brand_id: brandId } : {}
      );
      const results = res.data?.results || [];
      const okCount = results.filter((r) => r.mode !== "error").length;
      const errCount = results.length - okCount;
      if (okCount > 0) {
        toast.success(
          `Followers diperbarui (${okCount} akun${errCount ? `, ${errCount} tidak tersedia saat ini` : ""})`
        );
      } else {
        toast.warning(
          results[0]?.error ||
            "Cek publik Instagram sedang dibatasi. Hubungkan Meta Graph API di Kelola Brand untuk live sync otomatis."
        );
      }
      await loadDashboard(true, true);
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal memeriksa followers Instagram");
    } finally {
      setRefreshingFollowersId(null);
    }
  };

  const handleSyncAllLive = async () => {
    setSyncingAll(true);
    try {
      const res = await api.post("/marketing/sync", {});
      const results = res.data?.results || [];
      const metaSynced = results.filter((r) => r.mode === "meta_api");
      const pubSynced = results.filter((r) => r.mode === "public");
      const totalInserted = metaSynced.reduce((s, r) => s + (r.inserted || 0), 0);
      const totalUpdated = metaSynced.reduce((s, r) => s + (r.updated || 0), 0);

      if (metaSynced.length > 0) {
        toast.success(
          `Sinkronisasi Meta API selesai: ${metaSynced.length} brand (${totalInserted} post baru, ${totalUpdated} diperbarui)`
        );
      } else if (pubSynced.length > 0) {
        toast.success(
          `${pubSynced.length} akun diperbarui via cek publik. Hubungkan Meta Graph API untuk tarik insight post otomatis.`
        );
      } else {
        toast.info(
          "Belum ada brand yang terhubung ke Meta Graph API. Klik 'Kelola Brand & API' untuk menghubungkan."
        );
      }
      await loadDashboard(true, true);
    } catch (err) {
      toast.error(err?.response?.data?.error || "Gagal menyinkronkan data live");
    } finally {
      setSyncingAll(false);
    }
  };

  const handleExportExcel = async () => {
    if (!rankedPosts.length) {
      toast.error("Tidak ada data pada filter aktif untuk diunduh");
      return;
    }
    const brandSlug =
      selectedBrandId === "all"
        ? "semua-brand"
        : (brandById.get(selectedBrandId)?.name || "brand")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-");
    try {
      await exportPostsToExcel(
        rankedPosts,
        `instagram-social-performance-${brandSlug}-${effectiveStart}-sd-${effectiveEnd}.xlsx`
      );
      toast.success(`${rankedPosts.length} baris laporan Excel berhasil diunduh`);
    } catch {
      toast.error("Gagal mengekspor laporan ke Excel");
    }
  };

  // Permission Gate (preserved from existing Marketing Hub)
  if (!hasMarketingAccess) {
    const dashPath = currentRoomSlug ? `/w/${currentRoomSlug}` : "/";
    const prefix = currentRoomSlug ? `/w/${currentRoomSlug}` : "";
    const moduleDisabled = ws?.marketing_enabled === false;
    const isAdminUser = me?.role === "super_admin" || me?.role === "workspace_admin";
    return (
      <div className="flex min-h-[65vh] items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Megaphone size={20} />
          </div>
          <h2 className="text-base font-bold text-ink">
            {moduleDisabled
              ? "Modul Marketing Hub Sedang Dinonaktifkan"
              : "Akses Khusus Marketing Hub"}
          </h2>
          <p className="mt-1.5 text-sm text-sub">
            {moduleDisabled
              ? "Modul Marketing Hub belum diaktifkan di workspace ini. Super Admin dapat mengaktifkannya kapan saja melalui Pengaturan Workspace."
              : "Fitur Marketing Hub hanya dapat diakses oleh anggota tim yang telah diberikan izin di Pengaturan → Akses Fitur Khusus."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => navigate(dashPath, { replace: true })}
              className="btn-accent h-9 rounded-full px-5 text-xs font-bold cursor-pointer"
            >
              Kembali ke Dashboard
            </button>
            {(moduleDisabled ? me?.role === "super_admin" : isAdminUser) && (
              <button
                type="button"
                onClick={() => navigate(`${prefix}/settings?tab=features`)}
                className="btn-ghost h-9 rounded-full border border-border px-4 text-xs font-bold text-ink cursor-pointer"
              >
                Kelola Akses di Pengaturan
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const metaConnectedCount = brands.filter((b) => b.has_meta_token).length;
  const hasActiveFilter =
    selectedBrandId !== "all" ||
    formatFilter !== "all" ||
    accountFilter !== "all" ||
    searchQuery.trim() !== "" ||
    minReach !== "0" ||
    effectiveStart !== dateBounds.first ||
    effectiveEnd !== dateBounds.last;

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 space-y-5 animate-crossfade"
      data-testid="marketing-hub-page"
    >
      <PageHeader
        icon={Megaphone}
        title="Marketing Hub"
        subtitle={`Laporan Tahun ${selectedYear} · ${fmtRangeLabel(effectiveStart, effectiveEnd)} · ${brands.length} brand · ${
          metaConnectedCount > 0
            ? `${metaConnectedCount} terhubung Meta API`
            : "Mode Hybrid (Siap hubungkan Meta API)"
        }`}
        wideActions
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
            <AppSelect
              value={selectedYear}
              onValueChange={(yr) => {
                setSelectedYear(yr);
                setAccountFilter("all");
                setPage(0);
              }}
              className="w-36 h-10 text-xs sm:text-sm font-bold"
              options={availableYears.map((yr) => ({
                value: String(yr),
                label:
                  yr > currentCalendarYear
                    ? `Tahun ${yr} (Baru)`
                    : `Tahun ${yr}`,
              }))}
            />
            <button
              type="button"
              onClick={() => setShowBrandManager(true)}
              className="btn-ghost h-10 px-3.5 rounded-full border border-border bg-surface shadow-xs text-xs sm:text-sm font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              data-testid="marketing-brand-manager-btn"
            >
              <Settings2 size={15} />
              Kelola Brand &amp; API
            </button>
            <button
              type="button"
              onClick={() => setShowQuickImport(true)}
              title="Impor Cepat"
              aria-label="Impor Cepat"
              className="btn-ghost h-10 w-10 rounded-full border border-border bg-surface shadow-xs text-ink inline-flex items-center justify-center shrink-0 cursor-pointer hover:border-brand/40 hover:text-brand transition-colors"
              data-testid="marketing-quick-import-btn"
            >
              <Upload size={16} />
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              title="Unduh Excel (.xlsx)"
              aria-label="Unduh Excel (.xlsx)"
              data-testid="marketing-export-excel-btn"
              className="btn-ghost h-10 w-10 rounded-full border border-border bg-surface shadow-xs text-emerald-600 inline-flex items-center justify-center shrink-0 cursor-pointer hover:border-emerald-500/40 hover:bg-surface2 transition-colors"
            >
              <FileSpreadsheet size={16} />
            </button>
            <ExpandWidthButton
              wideLayout={wideLayout}
              onToggle={toggleWideLayout}
              testid="marketing-expand-width-btn"
            />
            <button
              type="button"
              disabled={syncingAll}
              onClick={handleSyncAllLive}
              className="btn-accent h-10 px-4 rounded-full text-xs sm:text-sm font-bold shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              data-testid="marketing-sync-live-btn"
            >
              <RefreshCw size={14} className={syncingAll ? "animate-spin" : ""} />
              {syncingAll ? "Menyinkronkan..." : "Sinkronkan Data"}
            </button>
          </div>
        }
      />

      {loading && !payload ? (
        <SocialDashboardSkeleton />
      ) : (
        <>
          {/* 1. Followers Instagram Strip */}
          <section
            aria-labelledby="followers-heading"
            className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="followers-heading" className="text-sm sm:text-base font-extrabold text-ink">
                  Followers Instagram
                </h2>
                <p className="text-xs text-sub mt-0.5">
                  Total pengikut per brand dari Meta Graph API atau profil publik Instagram.
                </p>
              </div>
              <button
                type="button"
                disabled={refreshingFollowersId !== null || brands.length === 0}
                onClick={() => handleRefreshFollowers(null)}
                className="btn-ghost h-8 px-3 rounded-full border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  size={12}
                  className={refreshingFollowersId === "all" ? "animate-spin" : ""}
                />
                {refreshingFollowersId === "all" ? "Memeriksa..." : "Cek ulang"}
              </button>
            </div>

            {brands.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-sub">
                Belum ada brand Instagram di workspace ini.{" "}
                <button
                  type="button"
                  onClick={() => setShowBrandManager(true)}
                  className="font-bold text-brand hover:underline cursor-pointer"
                >
                  Tambah brand pertama
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
                {brands.map((b) => {
                  const isActive = selectedBrandId === b.id;
                  const delta =
                    b.current_followers !== null && b.baseline_followers !== null
                      ? b.current_followers - b.baseline_followers
                      : null;
                  return (
                    <div
                      key={b.id}
                      onClick={() => {
                        setSelectedBrandId((prev) => (prev === b.id ? "all" : b.id));
                        setPage(0);
                      }}
                      className={`group rounded-xl border p-3.5 transition-colors cursor-pointer ${
                        isActive
                          ? "border-brand bg-surface2/80"
                          : "border-border bg-surface2/30 hover:bg-surface2/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: b.color }}
                            />
                            <span className="text-xs font-extrabold text-ink truncate">
                              {b.name}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-sub truncate">
                            {b.handle ? `@${b.handle}` : "Belum ada handle"}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRefreshFollowers(b.id);
                          }}
                          disabled={refreshingFollowersId !== null}
                          className="h-6 w-6 rounded-full inline-flex items-center justify-center text-sub hover:text-ink hover:bg-surface transition-colors shrink-0 cursor-pointer"
                          title={`Cek ulang followers ${b.name}`}
                          aria-label={`Cek ulang followers ${b.name}`}
                        >
                          <RefreshCw
                            size={11}
                            className={refreshingFollowersId === b.id ? "animate-spin" : ""}
                          />
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-baseline gap-1.5">
                        <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-ink tabular-nums">
                          {fmtInt(b.current_followers)}
                        </span>
                        <span className="text-[11px] text-sub">followers</span>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-1 text-[11px] tabular-nums">
                        <span
                          className={
                            delta === null || delta === 0
                              ? "text-sub"
                              : delta > 0
                              ? "font-semibold text-emerald-600 dark:text-emerald-400"
                              : "font-semibold text-rose-600 dark:text-rose-400"
                          }
                        >
                          {delta === null
                            ? "Baseline belum diatur"
                            : delta === 0
                            ? "Sama dgn baseline"
                            : `${delta > 0 ? "+" : ""}${fmtInt(delta)} vs baseline`}
                        </span>
                      </div>

                      <div className="mt-1.5 text-[10px] text-sub truncate tabular-nums">
                        {followersSourceLabel(b.followers_source)} ·{" "}
                        {fmtJakartaTimestamp(b.followers_checked_at)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2. Filter Laporan */}
          <section
            aria-label="Filter laporan"
            className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3.5"
          >
            {/* Brand Segmented Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setSelectedBrandId("all");
                  setAccountFilter("all");
                  setPage(0);
                }}
                className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedBrandId === "all"
                    ? "bg-brand text-white"
                    : "bg-surface2 text-sub hover:text-ink"
                }`}
              >
                <span>Semua brand</span>
                <span className="opacity-80 tabular-nums">({yearPosts.length})</span>
              </button>
              {brands.map((b) => {
                const active = selectedBrandId === b.id;
                const count = postCountByBrandId.get(b.id) || 0;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setSelectedBrandId(b.id);
                      setAccountFilter("all");
                      setPage(0);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-ink text-surface"
                        : "bg-surface2 text-sub hover:text-ink"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: b.color }}
                    />
                    <span>{b.name}</span>
                    <span className="opacity-70 tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Date Range, Format, Account & Reset */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.15fr)_auto] gap-2.5 items-end">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-sub mb-1">
                  Dari tanggal
                </label>
                <DatePicker
                  value={effectiveStart}
                  onChange={(v) => {
                    if (!v) return;
                    setStartDate(v);
                    if (effectiveEnd && v > effectiveEnd) setEndDate(v);
                    setActivePreset(null);
                    setPage(0);
                  }}
                  clearable={false}
                  showQuickPresets={false}
                  className="w-full h-9 text-xs"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-sub mb-1">
                  Sampai tanggal
                </label>
                <DatePicker
                  value={effectiveEnd}
                  onChange={(v) => {
                    if (!v) return;
                    setEndDate(v);
                    if (effectiveStart && v < effectiveStart) setStartDate(v);
                    setActivePreset(null);
                    setPage(0);
                  }}
                  clearable={false}
                  showQuickPresets={false}
                  className="w-full h-9 text-xs"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-sub mb-1">Format</label>
                <AppSelect
                  value={formatFilter}
                  onValueChange={(v) => {
                    setFormatFilter(v);
                    setPage(0);
                  }}
                  className="w-full h-9 text-xs"
                  options={[
                    { value: "all", label: "Semua format" },
                    ...FORMAT_NAMES.map((f) => ({ value: f, label: f })),
                  ]}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-sub mb-1">Akun asal</label>
                <AppSelect
                  value={accountFilter}
                  onValueChange={(v) => {
                    setAccountFilter(v);
                    setPage(0);
                  }}
                  className="w-full h-9 text-xs"
                  options={accountOptions}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-1">
                <button
                  type="button"
                  disabled={!hasActiveFilter}
                  onClick={handleResetFilters}
                  className="btn-ghost h-9 w-full lg:w-auto px-3.5 rounded-xl border border-border text-xs font-semibold text-sub hover:text-ink inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                  title="Reset semua filter"
                >
                  <RotateCcw size={12} />
                  Reset
                </button>
              </div>
            </div>

            {/* Quick Date Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {presets.map((preset) => {
                const active = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-brand/15 text-brand"
                        : "bg-surface2/70 text-sub hover:text-ink hover:bg-surface2"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. 5 KPI Summary Cards — Standardized scale matching SalesPipeline & BookingHub */}
          <section
            aria-label="Ringkasan performa"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4"
          >
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-sub truncate">Engagement rate</div>
              <div className="mt-2 sm:mt-2.5 text-lg sm:text-2xl xl:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                {fmtRate(summary.er)}
              </div>
              <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub truncate">Interaksi ÷ total reach</div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-sub truncate">Postingan</div>
              <div className="mt-2 sm:mt-2.5 text-lg sm:text-2xl xl:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                {fmtInt(summary.count)}
              </div>
              <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums truncate">
                {formatCounts.Carousel} Carousel · {formatCounts.Reel} Reel · {formatCounts.Foto} Foto
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-sub truncate">Total views</div>
              <div className="mt-2 sm:mt-2.5 text-lg sm:text-2xl xl:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                {fmtInt(summary.views)}
              </div>
              <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums truncate">
                {summary.count > 0
                  ? `Rata-rata ${fmtInt(summary.views / summary.count)} / post`
                  : "Tayangan konten"}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-sub truncate">Total reach</div>
              <div className="mt-2 sm:mt-2.5 text-lg sm:text-2xl xl:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                {fmtInt(summary.reach)}
              </div>
              <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums truncate">
                {summary.reachCount < summary.count
                  ? `Tersedia ${fmtInt(summary.reachCount)} dari ${fmtInt(summary.count)} post`
                  : `Median ${fmtInt(overallMedianReach)} / post`}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 col-span-2 sm:col-span-1 min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-sub truncate">Total interaksi</div>
              <div className="mt-2 sm:mt-2.5 text-lg sm:text-2xl xl:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                {fmtInt(summary.engagement)}
              </div>
              <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums truncate">
                {fmtInt(summary.likes)} likes · {fmtInt(summary.shares)} shares · {fmtInt(summary.saves)} saves
              </div>
            </div>
          </section>

          {/* 4. Tren Performa & Performa per Brand */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Trend Chart Card */}
            <div className="lg:col-span-8 rounded-2xl border border-border bg-surface p-4 sm:p-5 flex flex-col gap-4 min-h-0">
              <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-ink">Tren Performa</h2>
                  <p className="text-xs text-sub mt-0.5">
                    {trendData.interval} berdasarkan tanggal publikasi · klik legenda untuk fokus brand
                  </p>
                </div>
                <AppSelect
                  value={trendMetric}
                  onValueChange={setTrendMetric}
                  className="w-44 h-8 text-xs"
                  options={TREND_METRICS}
                />
              </div>
              <SocialTrendChart
                buckets={trendData.buckets}
                brands={activeBrandsList}
                metric={trendMetric}
                interval={trendData.interval}
                emptyMessage={`Belum ada data postingan di tahun ${selectedYear}. Laporan baru akan terisi otomatis saat sinkronisasi live atau impor data ${selectedYear}.`}
              />
            </div>

            {/* Brand Performance Comparison */}
            <div className="lg:col-span-4 rounded-2xl border border-border bg-surface p-4 sm:p-5 flex flex-col">
              <div className="mb-3">
                <h2 className="text-sm sm:text-base font-extrabold text-ink">Performa per Brand</h2>
                <p className="text-xs text-sub mt-0.5">
                  Perbandingan Engagement Rate dan konten teratas tiap brand
                </p>
              </div>

              <div className="flex-1 divide-y divide-border/80">
                {brandComparison.list.length === 0 ? (
                  <div className="py-8 text-center text-xs text-sub">
                    Belum ada brand yang terdaftar.
                  </div>
                ) : (
                  brandComparison.list.map(({ brand: b, total, top }) => {
                    const barPct = Math.min(
                      100,
                      Math.max(0, ((total.er ?? 0) / brandComparison.maxEr) * 100)
                    );
                    return (
                      <div key={b.id} className="py-3 first:pt-1 last:pb-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBrandId((prev) => (prev === b.id ? "all" : b.id));
                              setPage(0);
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ink hover:text-brand transition-colors cursor-pointer truncate"
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: b.color }}
                            />
                            <span className="truncate">{b.name}</span>
                          </button>
                          <span className="text-xs font-extrabold text-ink tabular-nums shrink-0">
                            {fmtRate(total.er)}
                          </span>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-surface2 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: b.color,
                            }}
                          />
                        </div>

                        <div className="flex items-center gap-2 text-[11px] text-sub tabular-nums">
                          <span>{fmtInt(total.count)} post</span>
                          <span aria-hidden="true">·</span>
                          <span>{fmtInt(total.reach)} reach</span>
                          <span aria-hidden="true">·</span>
                          <span>{fmtInt(total.engagement)} interaksi</span>
                        </div>

                        {top ? (
                          <button
                            type="button"
                            onClick={() => setSelectedPost(top)}
                            className="block w-full text-left text-[11px] text-sub hover:text-brand truncate transition-colors cursor-pointer"
                            title={getPostTitle(top)}
                          >
                            Teratas · {fmtRate(top.er)} · {getPostTitle(top)}
                          </button>
                        ) : (
                          <div className="text-[11px] text-sub/70">
                            Belum ada konten pada periode ini
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>

          {/* 5. Perbandingan Format per Brand */}
          <section
            aria-labelledby="format-matrix-heading"
            className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h2 id="format-matrix-heading" className="text-sm sm:text-base font-extrabold text-ink">
                  Perbandingan Format per Brand
                </h2>
                <p className="text-xs text-sub mt-0.5">{GOALS[goal].help}</p>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto p-1 rounded-xl bg-surface2 shrink-0 no-scrollbar">
                {Object.values(GOALS).map((g) => {
                  const active = goal === g.key;
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => handleSelectGoal(g.key)}
                      className={`h-7 px-3 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? "bg-surface text-ink shadow-xs"
                          : "text-sub hover:text-ink"
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface2/60 text-sub border-b border-border">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Format</th>
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">Post</th>
                    {formatMatrix.goalKeys.map((k) => (
                      <th
                        key={k}
                        className={`px-3 py-2.5 font-semibold text-right whitespace-nowrap ${
                          k === goal ? "text-ink bg-brand/5" : ""
                        }`}
                      >
                        {GOALS[k].column}
                      </th>
                    ))}
                  </tr>
                </thead>
                {formatMatrix.groups.map(({ brand: b, rows, priorityFormat }) => (
                  <tbody key={b.id} className="divide-y divide-border/70">
                    <tr className="bg-surface2/35">
                      <th colSpan={7} scope="rowgroup" className="px-4 py-2 text-left">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ink">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: b.color }}
                            />
                            {b.name}
                          </span>
                          {priorityFormat ? (
                            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              Prioritas uji · {priorityFormat}
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-sub">
                              Minimal 5 post di ≥ 2 format untuk rekomendasi
                            </span>
                          )}
                        </div>
                      </th>
                    </tr>
                    {rows.map((r) => (
                      <tr
                        key={`${b.id}-${r.format}`}
                        className="hover:bg-surface2/40 transition-colors"
                      >
                        <th scope="row" className="px-4 py-2.5 font-semibold text-ink whitespace-nowrap">
                          {r.total.count > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleDrilldownFormat(b.id, r.format)}
                              className="inline-flex items-center gap-1 font-bold text-ink hover:text-brand transition-colors cursor-pointer"
                            >
                              <span>{r.format}</span>
                              <span aria-hidden="true" className="text-sub">›</span>
                            </button>
                          ) : (
                            <span className="text-sub font-normal">{r.format}</span>
                          )}
                        </th>
                        <td className="px-3 py-2.5 text-right tabular-nums text-ink font-semibold">
                          {fmtInt(r.total.count)}
                        </td>
                        {formatMatrix.goalKeys.map((k) => {
                          const countKey = GOALS[k].count;
                          const volume = k === "reach" ? r.total.reach : countKey ? r.total[countKey] : null;
                          const displayVal =
                            k === "er" ? fmtRate(r.values[k]) : fmtDec(r.values[k]);
                          return (
                            <td
                              key={k}
                              className={`px-3 py-2.5 text-right tabular-nums whitespace-nowrap ${
                                k === goal ? "bg-brand/5 font-extrabold text-ink" : "text-ink"
                              }`}
                            >
                              <div>{displayVal}</div>
                              {volume !== null && volume !== undefined && r.total.count > 0 && (
                                <div className="text-[10px] font-normal text-sub">
                                  {fmtInt(volume)} total
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          </section>

          {/* 6. Ranking Konten */}
          <section
            ref={rankingSectionRef}
            aria-labelledby="ranking-heading"
            className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-4 scroll-mt-6"
          >
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h2 id="ranking-heading" className="text-sm sm:text-base font-extrabold text-ink">
                  Ranking Konten
                </h2>
                <p className="text-xs text-sub mt-0.5 tabular-nums">
                  Menampilkan {fmtInt(rankedPosts.length)} postingan · klik baris untuk detail caption &amp; 9 metrik
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-none sm:w-56">
                  <Search
                    size={13}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Cari caption atau @akun..."
                    className="h-9 w-full rounded-xl border border-border bg-surface2 pl-8 pr-3 text-xs text-ink"
                  />
                </div>
                <AppSelect
                  value={minReach}
                  onValueChange={(v) => {
                    setMinReach(v);
                    setPage(0);
                  }}
                  className="w-36 h-9 text-xs"
                  options={MIN_REACH_OPTIONS}
                />
                <AppSelect
                  value={sortBy}
                  onValueChange={(v) => {
                    setSortBy(v);
                    setSortDir(-1);
                    setPage(0);
                  }}
                  className="w-44 h-9 text-xs"
                  options={[
                    { value: "er", label: "Engagement rate" },
                    { value: "reach", label: "Reach" },
                    { value: "views", label: "Views" },
                    { value: "engagement", label: "Interaksi" },
                    { value: "sharesRate", label: "Shares / 1.000" },
                    { value: "savesRate", label: "Saves / 1.000" },
                    { value: "followsRate", label: "Follows / 1.000" },
                    { value: "date", label: "Tanggal" },
                  ]}
                />
              </div>
            </div>

            {pagedPosts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-10 text-center space-y-2">
                <div className="text-sm font-bold text-ink">
                  Tidak ada postingan yang cocok dengan filter ini
                </div>
                <p className="text-xs text-sub">
                  Coba perluas rentang tanggal, reset filter, atau sinkronkan / impor data postingan baru.
                </p>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="btn-ghost h-8 px-4 rounded-full border border-border text-xs font-bold text-ink mt-2 cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface2/60 text-sub border-b border-border">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleSortHeader("date")}
                            className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                          >
                            Tanggal
                            <SortIcon active={sortBy === "date"} dir={sortDir} />
                          </button>
                        </th>
                        <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Brand &amp; Akun</th>
                        <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Format</th>
                        <th className="px-3 py-2.5 font-semibold min-w-[220px]">Caption</th>
                        {[
                          { key: "er", label: "ER" },
                          { key: "reach", label: "Reach" },
                          { key: "views", label: "Views" },
                          { key: "engagement", label: "Interaksi" },
                          { key: "sharesRate", label: "Shares/1rb" },
                          { key: "savesRate", label: "Saves/1rb" },
                        ].map((col) => (
                          <th
                            key={col.key}
                            className="px-3 py-2.5 font-semibold text-right whitespace-nowrap"
                          >
                            <button
                              type="button"
                              onClick={() => handleSortHeader(col.key)}
                              className={`inline-flex items-center gap-1 hover:text-ink cursor-pointer ${
                                sortBy === col.key ? "text-ink font-bold" : ""
                              }`}
                            >
                              {col.label}
                              <SortIcon active={sortBy === col.key} dir={sortDir} />
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {pagedPosts.map((p) => {
                        const bObj =
                          brandById.get(p.brand_id) || brandByName.get(p.brand.toLowerCase());
                        return (
                          <tr
                            key={p.id}
                            onClick={() => setSelectedPost(p)}
                            className="hover:bg-surface2/50 transition-colors cursor-pointer"
                          >
                            <td className="px-3.5 py-2.5 whitespace-nowrap tabular-nums text-sub">
                              {fmtLongDate(p.date)}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 font-bold text-ink">
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: bObj?.color || "#6747c7" }}
                                />
                                <span>{p.brand}</span>
                              </div>
                              <div className="text-[11px] text-sub">
                                @{p.account || bObj?.handle || "instagram"}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-ink font-medium">
                              {p.format}
                            </td>
                            <td className="px-3 py-2.5 max-w-[300px]">
                              <div className="truncate font-medium text-ink">
                                {getPostTitle(p)}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums font-extrabold text-ink whitespace-nowrap">
                              {fmtRate(p.er)}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-ink whitespace-nowrap">
                              {fmtInt(p.reach)}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-sub whitespace-nowrap">
                              {fmtInt(p.views)}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-ink whitespace-nowrap">
                              {fmtInt(p.engagement)}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-sub whitespace-nowrap">
                              {fmtDec(p.sharesRate)}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-sub whitespace-nowrap">
                              {fmtDec(p.savesRate)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sub tabular-nums">
                  <span>
                    Baris {safePage * PAGE_SIZE + 1}–
                    {Math.min((safePage + 1) * PAGE_SIZE, rankedPosts.length)} dari{" "}
                    {fmtInt(rankedPosts.length)} postingan
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 0}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      className="btn-ghost h-8 px-3 rounded-lg border border-border text-xs font-semibold text-ink inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <ChevronLeft size={13} />
                      Sebelumnya
                    </button>
                    <span className="px-2 font-semibold text-ink">
                      {safePage + 1} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages - 1}
                      onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      className="btn-ghost h-8 px-3 rounded-lg border border-border text-xs font-semibold text-ink inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      Berikutnya
                      <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* 7. Metodologi & Sumber Data (Collapsible) */}
          <section className="rounded-2xl border border-border bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMethodology((v) => !v)}
              className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-surface2/40 transition-colors cursor-pointer"
            >
              <div>
                <div className="text-sm font-extrabold text-ink">
                  Metodologi &amp; Sumber Data Hybrid
                </div>
                <div className="text-xs text-sub mt-0.5">
                  Rumus Engagement Rate, prioritas format, dan cara kerja sinkronisasi Meta Graph API + fallback
                </div>
              </div>
              <ChevronDown
                size={15}
                className={`text-sub transition-transform shrink-0 ${
                  showMethodology ? "rotate-180" : ""
                }`}
              />
            </button>
            {showMethodology && (
              <div className="border-t border-border px-5 py-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-sub leading-relaxed">
                <div>
                  <div className="font-bold text-ink mb-1">Rumus Metrik Utama</div>
                  <p>
                    Total interaksi = Likes + Komentar + Shares + Saves. Engagement Rate (ER) = Total interaksi ÷ Total reach hanya pada postingan yang memiliki data reach. Shares, Saves, dan Follows per 1.000 dihitung relatif terhadap reach untuk perbandingan yang adil antar ukuran akun.
                  </p>
                </div>
                <div>
                  <div className="font-bold text-ink mb-1">Prioritas Uji Format</div>
                  <p>
                    Label <span className="font-semibold text-ink">Prioritas uji</span> hanya muncul jika sebuah brand memiliki minimal 5 postingan terukur di sedikitnya 2 format berbeda pada periode aktif, agar rekomendasi tidak bias oleh 1–2 konten viral.
                  </p>
                </div>
                <div>
                  <div className="font-bold text-ink mb-1">Sinkronisasi Live Hybrid</div>
                  <p>
                    Brand yang terhubung ke <span className="font-semibold text-ink">Meta Graph API</span> disinkronkan otomatis setiap 12 jam dan kapan saja lewat tombol Sinkronkan Data (tanpa duplikasi). Untuk konten kolaborasi dari akun eksternal, gunakan <span className="font-semibold text-ink">Impor Cepat</span> CSV/Excel atau input manual.
                  </p>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* Detail Konten Dialog */}
      {selectedPost && (
        <SocialPostDetailModal
          post={selectedPost}
          brandColor={
            brandById.get(selectedPost.brand_id)?.color ||
            brandByName.get(selectedPost.brand.toLowerCase())?.color
          }
          onClose={() => setSelectedPost(null)}
          onUpdated={() => loadDashboard(true, true)}
        />
      )}

      {/* Brand & Meta API Connection Manager */}
      <SocialBrandManagerModal
        open={showBrandManager}
        brands={brands}
        metaOAuthConfigured={Boolean(payload?.meta_oauth_configured)}
        metaRedirectUri={payload?.meta_redirect_uri || ""}
        onClose={() => setShowBrandManager(false)}
        onChanged={() => loadDashboard(true, true)}
      />

      {/* Quick Import & Manual Post Modal */}
      <SocialQuickImportModal
        open={showQuickImport}
        brands={brands}
        onClose={() => setShowQuickImport(false)}
        onImported={() => loadDashboard(true, true)}
      />
    </div>
  );
}

function SortIcon({ active, dir }) {
  if (!active) return <ArrowUpDown size={11} className="opacity-45" />;
  return dir < 0 ? <ArrowDown size={11} /> : <ArrowUp size={11} />;
}
