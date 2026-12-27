import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  UserCheck,
  Users,
  Briefcase,
  Plus,
  Download,
  FileSpreadsheet,
  AlertTriangle,
  CheckSquare,
  ExternalLink,
  MapPin,
  Pencil,
  CalendarDays,
  Calculator,
  FileText,
  UserPlus,
  Lock,
  Loader2,
  Star,
  Paperclip,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  KeyRound,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, fileUrl, invalidateApiGetCache } from "../../lib/api";
import { openDocumentPreview } from "../../lib/docPreview";
import { Avatar, ExpandWidthButton, PageHeader, SearchBar } from "../../components/common";
import { SortableTh, compareSortValues } from "../../components/SortableTh";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../../components/ui/dialog";
import { DEFAULT_ORG_LEVELS, inferUserOrgLevel } from "../../lib/orgLevels";
import {
  EMPLOYMENT_OPTIONS,
  EMPLOYMENT_LABELS,
  RECRUITMENT_STAGES,
  getLocalizedEmploymentOptions,
  getLocalizedEmploymentLabel,
  getLocalizedRecruitmentStages,
  getHrRoleLabel,
  isContractOrProbation,
  getContractPeriodLabel,
  validateContractDatesClient,
  formatRupiah,
  formatShortDateId,
  computeContractDaysRemaining,
  formatContractCountdown,
  exportEmployeesToExcel,
} from "../../lib/hrUtils";
import { ROLE_OPTIONS } from "../../components/common";
import { upsertAccountInVault } from "../../lib/persistentMirror";
import { useSmoothExpandWidth } from "../../lib/useSmoothExpandWidth";
import { lazyWithRetry } from "../../lib/lazyWithRetry";

const EmployeeHrDrawer = lazyWithRetry(() => import("./EmployeeHrDrawer"), "hr_employee");
const CandidateMomDrawer = lazyWithRetry(() => import("./CandidateMomDrawer"), "hr_candidate");
const OfferingBuilderDrawer = lazyWithRetry(() => import("./OfferingBuilderDrawer"), "hr_offering");
const LiveLocationMapDialog = lazyWithRetry(
  () => import("../../components/LiveLocationMapDialog").then((m) => ({ default: m.LiveLocationMapDialog })),
  "hr_map"
);

const hrOverviewCache = new Map();

function buildInstantOverviewFromContext(ctxUsers = [], ws = null, ctxBoards = [], year = new Date().getFullYear()) {
  const humanUsers = (Array.isArray(ctxUsers) ? ctxUsers : []).filter(
    (u) => u && !u.is_bot && u.role !== "assistant" && u.status !== "deleted"
  );
  const contractAlerts = [];
  const employees = humanUsers.map((u) => {
    const resolvedDept = u.department || u.division || "Umum";
    const quotaRaw = Number(u.annual_leave_quota);
    const quota = Number.isFinite(quotaRaw) && quotaRaw >= 0 ? Math.min(60, Math.round(quotaRaw)) : 12;
    const currentCalendarYear = new Date().getFullYear();
    const byYear = u.annual_leave_adjustments_by_year && typeof u.annual_leave_adjustments_by_year === "object"
      ? u.annual_leave_adjustments_by_year
      : null;
    let adjRaw = 0;
    if (byYear && Object.prototype.hasOwnProperty.call(byYear, String(year))) {
      adjRaw = Number(byYear[String(year)]);
    } else if (
      (!byYear || Object.keys(byYear).length === 0) &&
      Number(u.annual_leave_adjustment_year || currentCalendarYear) === year
    ) {
      adjRaw = Number(u.annual_leave_adjustment || 0);
    }
    const adj = Number.isFinite(adjRaw) ? Math.max(-30, Math.min(30, Math.round(adjRaw))) : 0;
    const eff = Math.max(0, quota + adj);
    const isContract = isContractOrProbation(u.employment_status);
    const daysRemaining = isContract && u.contract_end ? computeContractDaysRemaining(u.contract_end) : null;
    if (isContract && daysRemaining !== null && daysRemaining <= 30) {
      contractAlerts.push({
        user_id: u.user_id,
        name: u.name,
        avatar: u.avatar || u.picture || "",
        department: resolvedDept,
        job_title: u.job_title || "",
        employment_status: u.employment_status,
        contract_start: u.contract_start || null,
        contract_end: String(u.contract_end).slice(0, 10),
        days_remaining: daysRemaining,
        task_id: null,
        task_key: null,
      });
    }
    return {
      ...u,
      role: u.role || "employee",
      department: resolvedDept,
      division: u.division || resolvedDept,
      team: u.team || "",
      work_mode: u.work_mode || "",
      office: u.office || "",
      city: u.city || "",
      custom_location: u.custom_location || "",
      phone: u.phone || "",
      manager_id: u.manager_id || null,
      employee_id: u.employee_id || "",
      employment_status: u.employment_status || "",
      join_date: u.join_date || "",
      contract_start: u.contract_start || null,
      contract_end: u.contract_end || null,
      contract_days_remaining: daysRemaining,
      annual_leave_quota: quota,
      annual_leave_adjustment: adj,
      hr_notes: u.hr_notes || "",
      leave_stats: {
        year,
        annual_leave_quota: quota,
        annual_leave_adjustment: adj,
        annual_leave_effective_quota: eff,
        annual_leave_used: 0,
        annual_leave_count: 0,
        annual_leave_remaining: eff,
        yearly_permission_count: 0,
        yearly_permission_days: 0,
        total_absences_count: 0,
        breakdown: { sick_count: 0, urgent_count: 0, special_leave_count: 0, wfh_count: 0, other_count: 0 },
        records: [],
      },
    };
  }).sort((a, b) =>
    String(a?.name || a?.email || "")
      .trim()
      .localeCompare(String(b?.name || b?.email || "").trim(), "id", { sensitivity: "base" })
  );
  contractAlerts.sort((a, b) => (a.days_remaining ?? 999) - (b.days_remaining ?? 999));
  const wsDivs = Array.isArray(ws?.divisions)
    ? ws.divisions.map((d) => String(d || "").trim()).filter(Boolean)
    : [];
  const divisions = Array.from(
    new Set(
      wsDivs.length > 0
        ? wsDivs
        : employees
            .map((e) => String(e.department || "").trim())
            .filter((d) => Boolean(d) && d.toLowerCase() !== "umum")
    )
  ).sort((a, b) => a.localeCompare(b, "id", { sensitivity: "base" }));
  const boards = (Array.isArray(ctxBoards) ? ctxBoards : []).map((b) => ({
    id: b.id,
    name: b.name,
    department: b.department || "",
    color: b.color || "#FF5364",
  }));
  return {
    employees,
    candidates: [],
    contract_alerts: contractAlerts,
    divisions,
    boards,
  };
}

const STAGE_LABEL_MAP = Object.fromEntries(RECRUITMENT_STAGES.map((s) => [s.id, s.label]));

const OFFER_STATUS_LABELS = {
  draft: "Draft",
  sent: "Terkirim",
  accepted: "Diterima",
  negotiating: "Negosiasi",
  declined: "Ditolak",
};

const hrRoomInviteCodeCache = new Map();
const HR_INVITE_CODE_STORAGE_PREFIX = "asli_hr_room_invite_code_v1:";

function readCachedRoomInviteCode(roomKey) {
  if (!roomKey) return "";
  const mem = hrRoomInviteCodeCache.get(roomKey);
  if (mem) return mem;
  try {
    const saved = sessionStorage.getItem(`${HR_INVITE_CODE_STORAGE_PREFIX}${roomKey}`) || "";
    if (saved) {
      hrRoomInviteCodeCache.set(roomKey, saved);
      return saved;
    }
  } catch {}
  return "";
}

function writeCachedRoomInviteCode(roomKey, code) {
  if (!roomKey) return;
  if (code) {
    hrRoomInviteCodeCache.set(roomKey, code);
    try {
      sessionStorage.setItem(`${HR_INVITE_CODE_STORAGE_PREFIX}${roomKey}`, code);
    } catch {}
  } else {
    hrRoomInviteCodeCache.delete(roomKey);
    try {
      sessionStorage.removeItem(`${HR_INVITE_CODE_STORAGE_PREFIX}${roomKey}`);
    } catch {}
  }
}

export default function HRHub() {
  const { me, ws, users: ctxUsers, boards: ctxBoards, canAccessHr, subscribe, currentRoomSlug, reloadUsers, setSession, t } = useApp();
  const localizedEmploymentOptions = useMemo(() => getLocalizedEmploymentOptions(t), [t]);
  const localizedRecruitmentStages = useMemo(() => getLocalizedRecruitmentStages(t), [t]);
  const stageLabelMap = useMemo(
    () => Object.fromEntries(localizedRecruitmentStages.map((s) => [s.id, s.label])),
    [localizedRecruitmentStages]
  );
  const offerStatusLabels = useMemo(
    () => ({
      draft: t("hr_offer_status_draft", "Draft"),
      sent: t("hr_offer_status_sent", "Terkirim"),
      accepted: t("hr_offer_status_accepted", "Diterima"),
      negotiating: t("hr_offer_status_negotiating", "Negosiasi"),
      declined: t("hr_offer_status_declined", "Ditolak"),
    }),
    [t]
  );
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const roomKey = currentRoomSlug || "asli-workspace";
  const roomPrefix = `/w/${roomKey}`;
  const withRoom = (p) => `${roomPrefix}${p.startsWith("/") ? p : `/${p}`}`;

  const [activeTab, setActiveTab] = useState(() =>
    searchParams.get("tab") === "recruitment" ? "recruitment" : "employees"
  );
  const [activeYear, setActiveYear] = useState(() => new Date().getFullYear());
  const cacheKey = `${roomKey}:${activeYear}`;

  const initialOverview = useMemo(() => {
    const cached = hrOverviewCache.get(cacheKey);
    if (cached) return cached;
    if (Array.isArray(ctxUsers) && ctxUsers.length > 0) {
      return buildInstantOverviewFromContext(ctxUsers, ws, ctxBoards, activeYear);
    }
    return {
      employees: [],
      candidates: [],
      contract_alerts: [],
      divisions: [],
      boards: [],
    };
  }, [cacheKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const [overview, setOverview] = useState(initialOverview);
  const hasVisibleDataRef = useRef(initialOverview.employees.length > 0);
  const [loading, setLoading] = useState(() => initialOverview.employees.length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_hr_wide_layout");

  // Kode Room HR (instant cache + otomatis berubah setiap selesai disalin)
  const [roomInviteCode, setRoomInviteCode] = useState(() => readCachedRoomInviteCode(roomKey));
  const [roomInviteAllowed, setRoomInviteAllowed] = useState(() =>
    Boolean(readCachedRoomInviteCode(roomKey)) || null
  );
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [busyCopyRoomCode, setBusyCopyRoomCode] = useState(false);
  const [codeFlashKey, setCodeFlashKey] = useState(0);

  useEffect(() => {
    if (!canAccessHr) {
      setRoomInviteAllowed(false);
      return undefined;
    }
    const cached = readCachedRoomInviteCode(roomKey);
    if (cached) {
      setRoomInviteCode(cached);
      setRoomInviteAllowed(true);
    }
    let active = true;
    api
      .get("/admin/room-invite-code", { noCache: true })
      .then((r) => {
        if (!active) return;
        const next = r.data?.invite_code || "";
        if (next) {
          setRoomInviteCode((prev) => {
            if (prev && prev !== next) setCodeFlashKey((k) => k + 1);
            return next;
          });
          setRoomInviteAllowed(true);
          writeCachedRoomInviteCode(roomKey, next);
        } else {
          setRoomInviteAllowed(false);
          writeCachedRoomInviteCode(roomKey, "");
        }
      })
      .catch((err) => {
        if (!active) return;
        const status = err?.response?.status;
        if (status === 401 || status === 403 || !readCachedRoomInviteCode(roomKey)) {
          setRoomInviteAllowed(false);
        }
      });
    const unsub = subscribe?.((e) => {
      if (e.type === "room_invite_code:changed" && e.invite_code && (!e.slug || e.slug === roomKey)) {
        setRoomInviteCode((prev) => {
          if (prev !== e.invite_code) setCodeFlashKey((k) => k + 1);
          return e.invite_code;
        });
        setRoomInviteAllowed(true);
        writeCachedRoomInviteCode(roomKey, e.invite_code);
      }
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, [canAccessHr, roomKey, subscribe]);

  const handleCopyRoomInviteCode = async () => {
    if (!roomInviteCode || busyCopyRoomCode) return;
    const codeToCopy = roomInviteCode;
    setBusyCopyRoomCode(true);
    try {
      try {
        await navigator.clipboard.writeText(codeToCopy);
      } catch {
        const ta = document.createElement("textarea");
        ta.value = codeToCopy;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedRoomCode(true);
      setTimeout(() => setCopiedRoomCode(false), 1800);
      const r = await api.post("/admin/room-invite-code/copy-rotate", { copied_code: codeToCopy });
      if (r.data?.invite_code) {
        setRoomInviteCode(r.data.invite_code);
        setCodeFlashKey((k) => k + 1);
        writeCachedRoomInviteCode(roomKey, r.data.invite_code);
        invalidateApiGetCache("/billing/overview");
        toast.success(`Kode ${codeToCopy} disalin! Kode room langsung berubah ke ${r.data.invite_code}.`);
      } else {
        toast.success(`Kode ${codeToCopy} berhasil disalin!`);
      }
    } catch (err) {
      toast.error(errMsg(err, "Kode disalin, namun gagal memperbarui kode otomatis."));
    } finally {
      setBusyCopyRoomCode(false);
    }
  };

  // Employee sheet filters & pagination
  const [empSearch, setEmpSearch] = useState("");
  const deferredEmpSearch = useDeferredValue(empSearch);
  const [empDiv, setEmpDiv] = useState("all");
  const [empStatus, setEmpStatus] = useState("all");
  const [empRole, setEmpRole] = useState("all");
  const [onlyExpiring, setOnlyExpiring] = useState(false);
  const [empPage, setEmpPage] = useState(1);
  const [empPageSize, setEmpPageSize] = useState(50);
  const [empSort, setEmpSort] = useState({ key: "karyawan", dir: "asc" });

  // Recruitment filters & pagination
  const [candSearch, setCandSearch] = useState("");
  const deferredCandSearch = useDeferredValue(candSearch);
  const [candStage, setCandStage] = useState("all");
  const [candDiv, setCandDiv] = useState("all");
  const [candPage, setCandPage] = useState(1);
  const [candPageSize, setCandPageSize] = useState(50);
  const [candSort, setCandSort] = useState({ key: "kandidat", dir: "asc" });

  // Adjustable / Resizable table column widths (in px)
  const DEFAULT_EMP_COLS = useMemo(
    () => ({
      karyawan: 195,
      jabatan: 185,
      status: 120,
      kantor: 185,
      cuti: 84,
      izin: 88,
      aksi: 108,
    }),
    []
  );
  const DEFAULT_CAND_COLS = useMemo(
    () => ({
      kandidat: 180,
      posisi: 175,
      tahap: 135,
      gaji: 140,
      skor: 85,
      offering: 130,
      aksi: 195,
    }),
    []
  );

  const [empColWidths, setEmpColWidths] = useState(() => {
    try {
      const saved = localStorage.getItem("hr_emp_col_widths_v2");
      return saved ? { ...DEFAULT_EMP_COLS, ...JSON.parse(saved) } : DEFAULT_EMP_COLS;
    } catch {
      return DEFAULT_EMP_COLS;
    }
  });
  const [candColWidths, setCandColWidths] = useState(() => {
    try {
      const saved = localStorage.getItem("hr_cand_col_widths_v2");
      return saved ? { ...DEFAULT_CAND_COLS, ...JSON.parse(saved) } : DEFAULT_CAND_COLS;
    } catch {
      return DEFAULT_CAND_COLS;
    }
  });
  const [resizingCol, setResizingCol] = useState(null);

  const startColResize = useCallback(
    (tableKey, colKey, minWidth, e) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const currentMap = tableKey === "emp" ? empColWidths : candColWidths;
      const startWidth = Number(currentMap[colKey] || minWidth || 100);
      setResizingCol(`${tableKey}:${colKey}`);

      const onMouseMove = (moveEvt) => {
        const delta = moveEvt.clientX - startX;
        const nextWidth = Math.max(minWidth || 75, Math.min(640, startWidth + delta));
        if (tableKey === "emp") {
          setEmpColWidths((prev) => {
            const updated = { ...prev, [colKey]: nextWidth };
            try {
              localStorage.setItem("hr_emp_col_widths_v2", JSON.stringify(updated));
            } catch {}
            return updated;
          });
        } else {
          setCandColWidths((prev) => {
            const updated = { ...prev, [colKey]: nextWidth };
            try {
              localStorage.setItem("hr_cand_col_widths_v2", JSON.stringify(updated));
            } catch {}
            return updated;
          });
        }
      };

      const onMouseUp = () => {
        setResizingCol(null);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [empColWidths, candColWidths]
  );

  const resetColWidths = useCallback(
    (tableKey) => {
      if (tableKey === "emp") {
        setEmpColWidths(DEFAULT_EMP_COLS);
        try {
          localStorage.removeItem("hr_emp_col_widths_v2");
        } catch {}
      } else {
        setCandColWidths(DEFAULT_CAND_COLS);
        try {
          localStorage.removeItem("hr_cand_col_widths_v2");
        } catch {}
      }
    },
    [DEFAULT_EMP_COLS, DEFAULT_CAND_COLS]
  );

  // Drawers & Modals
  const [empDrawer, setEmpDrawer] = useState({ open: false, mode: "add", employee: null });
  const [candDrawer, setCandDrawer] = useState({ open: false, candidate: null });
  const [offeringDrawer, setOfferingDrawer] = useState({ open: false, candidate: null });
  const [mapUser, setMapUser] = useState(null);

  // Quick Action: Create Task Card for Expiring Contract
  const [taskModalAlert, setTaskModalAlert] = useState(null);
  const [selectedBoardId, setSelectedBoardId] = useState("");
  const [creatingTask, setCreatingTask] = useState(false);

  // 1-Click Candidate -> Employee Conversion Modal
  const [convertCand, setConvertCand] = useState(null);
  const [convertForm, setConvertForm] = useState({
    email: "",
    employee_id: "",
    employment_status: "Probation",
    contract_start: new Date().toISOString().slice(0, 10),
    contract_end: "",
    join_date: new Date().toISOString().slice(0, 10),
    org_level: "Staff",
    annual_leave_quota: 12,
  });
  const [converting, setConverting] = useState(false);

  const highlightUid = searchParams.get("highlight") || "";

  const loadOverview = useCallback(
    async ({ silent = false, forceFresh = false } = {}) => {
      if (!canAccessHr) return;
      const shouldShowSpinner = !silent && !hasVisibleDataRef.current;
      if (shouldShowSpinner) setLoading(true);
      else setRefreshing(true);
      try {
        if (forceFresh) {
          invalidateApiGetCache("/hr/overview");
        }
        const { data } = await api.get("/hr/overview", {
          params: { year: activeYear },
          noCache: forceFresh,
        });
        const nextOverview = {
          employees: Array.isArray(data?.employees) ? data.employees : [],
          candidates: Array.isArray(data?.candidates) ? data.candidates : [],
          contract_alerts: Array.isArray(data?.contract_alerts) ? data.contract_alerts : [],
          divisions: Array.isArray(data?.divisions) ? data.divisions : [],
          boards: Array.isArray(data?.boards) ? data.boards : [],
        };
        hrOverviewCache.set(`${roomKey}:${activeYear}`, nextOverview);
        hasVisibleDataRef.current = nextOverview.employees.length > 0;
        setOverview(nextOverview);
        setError("");
      } catch (err) {
        if (!hasVisibleDataRef.current) {
          setError(errMsg(err, t("hr_err_load_overview", "Gagal memuat data HR Hub.")));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [canAccessHr, activeYear, roomKey]
  );

  useEffect(() => {
    const cached = hrOverviewCache.get(cacheKey);
    if (cached) {
      hasVisibleDataRef.current = cached.employees.length > 0;
      setOverview(cached);
      setLoading(false);
      loadOverview({ silent: true });
    } else {
      loadOverview({ silent: hasVisibleDataRef.current });
    }
  }, [cacheKey, loadOverview]);

  useEffect(() => {
    if (!canAccessHr) return undefined;
    return subscribe((evt) => {
      if (
        evt?.type === "hr:changed" ||
        evt?.type === "users:changed" ||
        evt?.type === "org:changed" ||
        evt?.type === "employee_archives:changed" ||
        (evt?.type === "message:update" && evt?.data?.form_approval?.form_type === "leave")
      ) {
        loadOverview({ silent: true, forceFresh: true });
      }
    });
  }, [canAccessHr, subscribe, loadOverview]);

  // Keep drawer employee/candidate objects fresh after reload
  const freshDrawerEmployee = useMemo(() => {
    if (!empDrawer.employee?.user_id) return null;
    return (
      overview.employees.find((e) => e.user_id === empDrawer.employee.user_id) ||
      empDrawer.employee
    );
  }, [empDrawer.employee, overview.employees]);

  const freshOfferingCandidate = useMemo(() => {
    if (!offeringDrawer.candidate?.id) return null;
    return (
      overview.candidates.find((c) => c.id === offeringDrawer.candidate.id) ||
      offeringDrawer.candidate
    );
  }, [offeringDrawer.candidate, overview.candidates]);

  const freshCandDrawerCandidate = useMemo(() => {
    if (!candDrawer.candidate?.id) return null;
    return (
      overview.candidates.find((c) => c.id === candDrawer.candidate.id) ||
      candDrawer.candidate
    );
  }, [candDrawer.candidate, overview.candidates]);

  const filteredEmployees = useMemo(() => {
    const q = deferredEmpSearch.trim().toLowerCase();
    return overview.employees.filter((e) => {
      if (empDiv !== "all" && (e.department || "") !== empDiv) return false;
      if (empStatus !== "all") {
        if (empStatus === "__unset__") {
          if (e.employment_status) return false;
        } else if ((e.employment_status || "") !== empStatus) {
          return false;
        }
      }
      if (empRole !== "all") {
        const normalizedRole =
          e.role === "super_admin" ? "super_admin" : e.role === "hr" ? "hr" : "employee";
        if (normalizedRole !== empRole) return false;
      }
      if (onlyExpiring) {
        if (!isContractOrProbation(e.employment_status)) return false;
        if (e.contract_days_remaining === null || e.contract_days_remaining > 30) return false;
      }
      if (q) {
        const roleLabel = getHrRoleLabel(e.role, t);
        const hay = `${e.name || ""} ${e.email || ""} ${e.employee_id || ""} ${e.job_title || ""} ${e.department || ""} ${e.team || ""} ${roleLabel} ${e.work_mode || ""} ${e.city || ""} ${e.office || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      const { key, dir } = empSort;
      if (key === "jabatan") {
        return compareSortValues(
          `${a.job_title || ""} ${a.department || ""}`.trim(),
          `${b.job_title || ""} ${b.department || ""}`.trim(),
          dir
        );
      }
      if (key === "status") {
        return compareSortValues(
          a.employment_status ? getLocalizedEmploymentLabel(a.employment_status, t) : "",
          b.employment_status ? getLocalizedEmploymentLabel(b.employment_status, t) : "",
          dir
        );
      }
      if (key === "kantor") {
        return compareSortValues(
          [a.office, a.city, a.custom_location, a.work_mode].filter(Boolean).join(" "),
          [b.office, b.city, b.custom_location, b.work_mode].filter(Boolean).join(" "),
          dir
        );
      }
      if (key === "cuti") {
        const qa = Math.max(1, Number(a.leave_stats?.annual_leave_effective_quota ?? a.annual_leave_quota ?? 12));
        const qb = Math.max(1, Number(b.leave_stats?.annual_leave_effective_quota ?? b.annual_leave_quota ?? 12));
        return compareSortValues(
          Number(a.leave_stats?.annual_leave_remaining ?? qa),
          Number(b.leave_stats?.annual_leave_remaining ?? qb),
          dir,
          "number"
        );
      }
      if (key === "izin") {
        return compareSortValues(
          Number(a.leave_stats?.yearly_permission_count ?? 0),
          Number(b.leave_stats?.yearly_permission_count ?? 0),
          dir,
          "number"
        );
      }
      return compareSortValues(
        String(a?.name || a?.email || "").trim(),
        String(b?.name || b?.email || "").trim(),
        dir
      );
    });
  }, [overview.employees, deferredEmpSearch, empDiv, empStatus, empRole, onlyExpiring, empSort, t]);

  useEffect(() => {
    setEmpPage(1);
  }, [deferredEmpSearch, empDiv, empStatus, empRole, onlyExpiring, empPageSize, empSort]);

  const empTotalPages = Math.max(1, Math.ceil(filteredEmployees.length / empPageSize));
  const safeEmpPage = Math.min(empPage, empTotalPages);
  const pagedEmployees = useMemo(() => {
    const start = (safeEmpPage - 1) * empPageSize;
    return filteredEmployees.slice(start, start + empPageSize);
  }, [filteredEmployees, safeEmpPage, empPageSize]);

  const filteredCandidates = useMemo(() => {
    const q = deferredCandSearch.trim().toLowerCase();
    const stageOrder = new Map(RECRUITMENT_STAGES.map((s, idx) => [s.id, idx]));
    return overview.candidates.filter((c) => {
      if (candStage !== "all" && c.stage !== candStage) return false;
      if (candDiv !== "all" && (c.department || "") !== candDiv) return false;
      if (q) {
        const hay = `${c.name || ""} ${c.email || ""} ${c.position || ""} ${c.department || ""} ${(c.skills || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      const { key, dir } = candSort;
      if (key === "posisi") {
        return compareSortValues(
          `${a.position || ""} ${a.department || ""}`.trim(),
          `${b.position || ""} ${b.department || ""}`.trim(),
          dir
        );
      }
      if (key === "tahap") {
        return compareSortValues(
          stageOrder.has(a.stage) ? stageOrder.get(a.stage) : 999,
          stageOrder.has(b.stage) ? stageOrder.get(b.stage) : 999,
          dir,
          "number"
        );
      }
      if (key === "gaji") {
        return compareSortValues(
          a.expected_salary ? Number(a.expected_salary) : null,
          b.expected_salary ? Number(b.expected_salary) : null,
          dir,
          "number"
        );
      }
      if (key === "skor") {
        return compareSortValues(
          Number(a.scores?.average || 0) || null,
          Number(b.scores?.average || 0) || null,
          dir,
          "number"
        );
      }
      if (key === "offering") {
        const va = Number(a.latest_offering?.total_monthly_salary || a.latest_offering?.offered_total_salary || a.latest_offering?.offered_base_salary || 0);
        const vb = Number(b.latest_offering?.total_monthly_salary || b.latest_offering?.offered_total_salary || b.latest_offering?.offered_base_salary || 0);
        return compareSortValues(va || null, vb || null, dir, "number");
      }
      return compareSortValues(
        String(a?.name || a?.email || "").trim(),
        String(b?.name || b?.email || "").trim(),
        dir
      );
    });
  }, [overview.candidates, deferredCandSearch, candStage, candDiv, candSort]);

  useEffect(() => {
    setCandPage(1);
  }, [deferredCandSearch, candStage, candDiv, candPageSize, candSort]);

  const candTotalPages = Math.max(1, Math.ceil(filteredCandidates.length / candPageSize));
  const safeCandPage = Math.min(candPage, candTotalPages);
  const pagedCandidates = useMemo(() => {
    const start = (safeCandPage - 1) * candPageSize;
    return filteredCandidates.slice(start, start + candPageSize);
  }, [filteredCandidates, safeCandPage, candPageSize]);

  const stageCounts = useMemo(() => {
    const map = { all: overview.candidates.length };
    for (const s of RECRUITMENT_STAGES) map[s.id] = 0;
    for (const c of overview.candidates) {
      if (map[c.stage] !== undefined) map[c.stage] += 1;
    }
    return map;
  }, [overview.candidates]);

  const kpi = useMemo(() => {
    const totalEmp = overview.employees.length;
    const divisionCount = overview.divisions.length;
    const permanentCount = overview.employees.filter(
      (e) => String(e.employment_status || "").toLowerCase() === "full-time"
    ).length;
    const contractOnlyCount = overview.employees.filter((e) => {
      const s = String(e.employment_status || "").toLowerCase();
      return s === "contract" || s === "kontrak";
    }).length;
    const probationCount = overview.employees.filter(
      (e) => String(e.employment_status || "").toLowerCase() === "probation"
    ).length;
    const contractCount = contractOnlyCount + probationCount;
    const expiringCount = overview.contract_alerts.length;
    const urgentExpiringCount = overview.contract_alerts.filter(
      (a) => typeof a.days_remaining === "number" && a.days_remaining <= 14
    ).length;
    const activeCandidates = overview.candidates.filter((c) => !["hired", "rejected"].includes(c.stage)).length;
    const totalCandidates = overview.candidates.length;
    const hiredCandidates = overview.candidates.filter((c) => c.stage === "hired").length;
    return {
      totalEmp,
      divisionCount,
      permanentCount,
      contractCount,
      contractOnlyCount,
      probationCount,
      expiringCount,
      urgentExpiringCount,
      activeCandidates,
      totalCandidates,
      hiredCandidates,
    };
  }, [overview]);

  const openCreateContractTask = (alertOrEmp) => {
    const existingTaskId = alertOrEmp.task_id || alertOrEmp.contract_task_id;
    if (existingTaskId) {
      navigate(withRoom(`/tasks?task=${existingTaskId}`));
      return;
    }
    setSelectedBoardId(overview.boards[0]?.id || "");
    setTaskModalAlert({
      user_id: alertOrEmp.user_id,
      name: alertOrEmp.name,
      department: alertOrEmp.department,
      employment_status: alertOrEmp.employment_status,
      contract_end: alertOrEmp.contract_end,
      days_remaining: alertOrEmp.days_remaining ?? alertOrEmp.contract_days_remaining,
    });
  };

  const handleConfirmCreateTask = async () => {
    if (!taskModalAlert?.user_id || creatingTask) return;
    setCreatingTask(true);
    try {
      const { data } = await api.post(`/hr/contracts/${taskModalAlert.user_id}/create-task`, {
        board_id: selectedBoardId || undefined,
      });
      toast.success(
        data?.already_exists
          ? `${t("hr_toast_task_exists", "Card Task sudah ada")} (${data.task?.key || "Task"})`
          : `${t("hr_toast_task_created", "Card Task evaluasi dibuat")} (${data.task?.key || "Task"})`
      );
      setTaskModalAlert(null);
      loadOverview({ silent: true });
      if (data?.task?.id) {
        navigate(withRoom(`/tasks?task=${data.task.id}`));
      }
    } catch (err) {
      toast.error(errMsg(err, t("hr_err_create_task", "Gagal membuat Card Task.")));
    } finally {
      setCreatingTask(false);
    }
  };

  const handleStageQuickChange = async (candId, nextStage) => {
    try {
      await api.patch(`/hr/candidates/${candId}`, { stage: nextStage });
      toast.success(`${t("hr_toast_stage_changed", "Tahap kandidat diubah ke")} ${stageLabelMap[nextStage] || nextStage}`);
      loadOverview({ silent: true });
    } catch (err) {
      toast.error(errMsg(err, t("hr_err_change_stage", "Gagal mengubah tahap kandidat.")));
    }
  };

  const handleDeleteCandidate = async (cand) => {
    if (!cand?.id) return;
    try {
      await api.delete(`/hr/candidates/${cand.id}`);
      toast.success(`${t("hr_toast_cand_deleted_prefix", "Kandidat")} ${cand.name} ${t("hr_toast_cand_deleted_suffix", "dihapus.")}`);
      loadOverview({ silent: true });
    } catch (err) {
      toast.error(errMsg(err, t("hr_err_delete_cand", "Gagal menghapus kandidat.")));
    }
  };

  const openConvertModal = (cand) => {
    const latestOff = cand.latest_offering;
    const defaultStatus = latestOff?.employment_status || "Probation";
    const today = new Date().toISOString().slice(0, 10);
    const threeMonths = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
    setConvertCand(cand);
    setConvertForm({
      email: cand.email || "",
      employee_id: "",
      employment_status: defaultStatus,
      contract_start: latestOff?.contract_start || latestOff?.start_date || today,
      contract_end:
        latestOff?.contract_end || (isContractOrProbation(defaultStatus) ? threeMonths : ""),
      join_date: latestOff?.start_date || latestOff?.contract_start || today,
      org_level: "Staff",
      annual_leave_quota: 12,
    });
  };

  const handleConfirmConvert = async (e) => {
    e.preventDefault();
    if (!convertCand?.id || converting) return;
    if (!convertForm.email.trim() || !convertForm.email.includes("@")) {
      return toast.error(t("hr_err_valid_work_email", "Email kerja yang valid wajib diisi."));
    }
    const contractErr = validateContractDatesClient(
      convertForm.employment_status,
      convertForm.contract_start,
      convertForm.contract_end,
      t
    );
    if (contractErr) return toast.error(contractErr);

    setConverting(true);
    try {
      await api.post(`/hr/candidates/${convertCand.id}/convert`, {
        ...convertForm,
        email: convertForm.email.trim().toLowerCase(),
        contract_start: isContractOrProbation(convertForm.employment_status) ? convertForm.contract_start : null,
        contract_end: isContractOrProbation(convertForm.employment_status) ? convertForm.contract_end : null,
      });
      toast.success(`${convertCand.name} ${t("hr_toast_cand_converted", "berhasil dikonversi menjadi karyawan aktif!")}`);
      setConvertCand(null);
      setCandDrawer({ open: false, candidate: null });
      reloadUsers?.();
      loadOverview({ silent: true });
      setActiveTab("employees");
    } catch (err) {
      toast.error(errMsg(err, t("hr_err_convert_cand", "Gagal mengonversi kandidat menjadi karyawan.")));
    } finally {
      setConverting(false);
    }
  };

  if (!canAccessHr) {
    const moduleDisabled = ws?.hr_enabled === false;
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center p-6 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/10 text-brand">
          <Lock size={26} />
        </div>
        <h1 className="text-xl font-extrabold text-ink">
          {moduleDisabled
            ? t("hr_disabled_title", "Modul HR Hub Sedang Dinonaktifkan")
            : t("hr_restricted_title", "Akses HR & List Karyawan Terbatas")}
        </h1>
        <p className="mt-2 text-sm text-sub leading-relaxed">
          {moduleDisabled
            ? t("hr_disabled_desc", "Modul HR & Karyawan belum diaktifkan di workspace ini. Super Admin dapat mengaktifkannya kapan saja melalui Pengaturan Workspace.")
            : t("hr_restricted_desc", "Modul HR & Karyawan hanya tersedia untuk pengguna yang ditetapkan Admin dengan role khusus Human Resource (HR).")}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate(withRoom("/"))}
            className="btn-accent h-10 px-5 text-xs font-bold"
          >
            {t("common_back_to_dashboard", "Kembali ke Dashboard")}
          </button>
          {moduleDisabled && me?.role === "super_admin" && (
            <button
              type="button"
              onClick={() => navigate(withRoom("/settings?tab=features"))}
              className="btn-ghost h-10 border px-5 text-xs font-bold"
            >
              {t("hr_manage_module_btn", "Kelola Modul di Pengaturan")}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 space-y-5 animate-crossfade"
      data-testid="hr-hub-page"
    >
      <PageHeader
        icon={UserCheck}
        title={t("hr_page_title", "HR & List Karyawan")}
        subtitle={t("hr_page_subtitle", "Database karyawan aktif, sisa cuti tahunan, statistik izin, pengingat kontrak, serta pipeline rekrutmen & offering gaji.")}
        actions={
          <div className="flex w-full lg:w-auto flex-wrap lg:flex-nowrap items-center gap-2 sm:gap-3 whitespace-nowrap">
            <AppSelect
              value={String(activeYear)}
              onChange={(e) => setActiveYear(Number(e.target.value))}
              className="h-10 w-24 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink tabular-nums"
              aria-label={t("hr_aria_select_year", "Pilih Tahun")}
            >
              {[new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1].map((y) => (
                <option key={y} value={String(y)}>{y}</option>
              ))}
            </AppSelect>
            <ExpandWidthButton
              wideLayout={wideLayout}
              onToggle={toggleWideLayout}
              testid="hr-expand-width-btn"
            />
            <button
              type="button"
              onClick={() => loadOverview({ silent: true, forceFresh: true })}
              disabled={refreshing}
              title={t("hr_sync_tooltip", "Sinkronkan data HR")}
              aria-label={t("hr_sync_tooltip", "Sinkronkan data HR")}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-sub shadow-xs hover:bg-surface2 hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
              data-testid="hr-sync-btn"
            >
              <RefreshCw size={15} className={refreshing ? "animate-spin text-brand" : ""} />
            </button>
            {activeTab === "employees" ? (
              <button
                type="button"
                onClick={() => setEmpDrawer({ open: true, mode: "add", employee: null })}
                className="btn-accent inline-flex h-10 flex-1 lg:flex-initial justify-center items-center gap-1.5 px-4 text-xs sm:text-sm font-bold whitespace-nowrap"
                data-testid="hr-add-employee-btn"
              >
                <Plus size={15} />
                <span>{t("hr_btn_add_employee", "Tambah Karyawan")}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCandDrawer({ open: true, candidate: null })}
                className="btn-accent inline-flex h-10 flex-1 lg:flex-initial justify-center items-center gap-1.5 px-4 text-xs sm:text-sm font-bold whitespace-nowrap"
                data-testid="hr-add-candidate-btn"
              >
                <Plus size={15} />
                <span>{t("hr_btn_add_candidate", "Tambah Kandidat / MOM")}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Top 4 KPI Cards (Uniform with Platform Dashboard Style) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-sub leading-snug">{t("hr_kpi_active_employees", "Total Karyawan Aktif")}</p>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-rose-50 text-brand dark:bg-rose-950/40">
              <Users size={14} />
            </span>
          </div>
          <p className="mt-2 sm:mt-3 text-xl sm:text-2xl font-extrabold text-ink font-sans tabular-nums">
            {kpi.totalEmp}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-sub font-sans tabular-nums">
            <span className="font-bold text-emerald-600">{kpi.permanentCount} {t("hr_kpi_fulltime_unit", "penuh waktu")}</span> ·{" "}
            {kpi.divisionCount} {t("hr_kpi_division_unit", "divisi")}
          </p>
        </div>

        <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-sub leading-snug">{t("hr_kpi_contract_probation", "Kontrak & Probation")}</p>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/40">
              <UserCheck size={14} />
            </span>
          </div>
          <p className="mt-2 sm:mt-3 text-xl sm:text-2xl font-extrabold text-ink font-sans tabular-nums">
            {kpi.contractCount}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-sub font-sans tabular-nums">
            {kpi.contractOnlyCount} {t("hr_kpi_contract_unit", "kontrak")} · {kpi.probationCount} {t("hr_kpi_probation_unit", "probation")}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab("employees");
            setOnlyExpiring((v) => !v);
          }}
          className={`rounded-2xl sm:rounded-3xl border bg-surface p-3.5 sm:p-5 text-left shadow-2xs transition-colors cursor-pointer hover:bg-surface2/40 ${
            onlyExpiring
              ? "border-amber-400 dark:border-amber-700"
              : "border-slate-200/80 dark:border-slate-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-sub leading-snug">{t("hr_kpi_expiring_contract", "Akhir Kontrak ≤ 30 Hari")}</p>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/40">
              <AlertTriangle size={14} />
            </span>
          </div>
          <p
            className={`mt-2 sm:mt-3 text-xl sm:text-2xl font-extrabold font-sans tabular-nums ${
              kpi.expiringCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-ink"
            }`}
          >
            {kpi.expiringCount}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-sub font-sans tabular-nums">
            {kpi.urgentExpiringCount} H-14/H-7 · {t("hr_kpi_auto_reminder", "reminder otomatis")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("recruitment")}
          className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 text-left shadow-2xs transition-colors cursor-pointer hover:bg-surface2/40"
        >
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-sub leading-snug">{t("hr_kpi_active_recruitment", "Proses Rekrutmen Aktif")}</p>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40">
              <Briefcase size={14} />
            </span>
          </div>
          <p className="mt-2 sm:mt-3 text-xl sm:text-2xl font-extrabold text-brand font-sans tabular-nums">
            {kpi.activeCandidates}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-sub font-sans tabular-nums">
            {kpi.hiredCandidates} {t("hr_kpi_hired_unit", "hired")} · {kpi.totalCandidates} {t("hr_kpi_total_cand_unit", "total kandidat")}
          </p>
        </button>
      </div>

      {/* Kode Room Undangan HR (Auto-Rotate setiap disalin — reserved space + smooth fade) */}
      {canAccessHr && roomInviteAllowed !== false && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-surface px-4 py-3 shadow-2xs transition-all duration-300 ease-out"
          data-testid="hr-room-invite-code-bar"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <KeyRound size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-ink">Kode Room Masuk Karyawan (Sekali Pakai)</p>
              <p className="text-[11px] text-sub leading-snug">
                Bagikan ke email yang sudah diundang di HR ini. Setiap selesai disalin, kode room otomatis diperbarui.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {roomInviteCode ? (
              <span
                key={codeFlashKey}
                className="rounded-xl border border-border bg-surface2/70 px-3 py-1.5 font-sans text-sm font-extrabold tracking-wide text-brand tabular-nums select-all transition-opacity duration-300 ease-out"
                data-testid="hr-room-invite-code-value"
              >
                {roomInviteCode}
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="h-8 w-[124px] animate-pulse rounded-xl border border-border bg-surface2/80"
              />
            )}
            <button
              type="button"
              disabled={!roomInviteCode || busyCopyRoomCode}
              onClick={handleCopyRoomInviteCode}
              data-testid="hr-copy-room-invite-code-btn"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white shadow-xs hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {copiedRoomCode ? <Check size={13} /> : <Copy size={13} />}
              <span>
                {busyCopyRoomCode
                  ? "Memperbarui..."
                  : copiedRoomCode
                  ? "Disalin & Diperbarui"
                  : "Salin Kode Room"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Contract & Probation Expiry Alert Banner (H-30, H-14, H-7, Expired) */}
      {overview.contract_alerts.length > 0 && (
        <section
          className="rounded-2xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3"
          data-testid="hr-contract-alerts-banner"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                {t("hr_alert_contract_title", "Pengingat Akhir Kontrak & Probation")} ({overview.contract_alerts.length} {t("hr_alert_contract_suffix", "karyawan memasuki bulan terakhir")})
              </span>
            </div>
            <span className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
              {t("hr_alert_contract_schedule_hint", "Reminder otomatis H-30 · H-14 · H-7")}
            </span>
          </div>

          <div className="divide-y divide-amber-200/70 dark:divide-amber-900/50 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-surface">
            {overview.contract_alerts.map((al) => {
              const cd = formatContractCountdown(al.days_remaining, t);
              return (
                <div
                  key={al.user_id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-bold text-ink">{al.name}</span>
                      <span className="text-sub">·</span>
                      <span className="text-sub">
                        {al.job_title || t("hr_default_employee_title", "Karyawan")} · {al.department}
                      </span>
                      <span className="text-sub">·</span>
                      <span
                        className={`font-bold tabular-nums ${
                          cd.tone === "danger"
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {al.employment_status === "Probation" ? t("hr_period_probation", "Probation") : t("hr_period_contract", "Kontrak")} · {cd.label}
                      </span>
                      <span className="text-[11px] text-sub tabular-nums">
                        ({t("hr_until_short", "s/d")} {formatShortDateId(al.contract_end)})
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openCreateContractTask(al)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        al.task_id
                          ? "border border-border bg-surface2 text-ink hover:bg-surface"
                          : "bg-brand text-white hover:opacity-90"
                      }`}
                      data-testid={`alert-create-task-${al.user_id}`}
                    >
                      {al.task_id ? <ExternalLink size={12} /> : <CheckSquare size={12} />}
                      <span>{al.task_id ? `${t("hr_btn_view_task_prefix", "Lihat")} ${al.task_key || "Task"}` : t("hr_btn_make_contract_task", "Jadikan Card Task")}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Primary Section Tabs */}
      <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-2.5 sm:gap-3 border-b border-border pb-2.5 sm:pb-2">
        <div className="flex w-full lg:w-auto items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab("employees");
              setSearchParams({ tab: "employees" });
            }}
            className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "employees"
                ? "bg-brand text-white"
                : "text-sub hover:bg-surface2 hover:text-ink"
            }`}
            data-testid="hr-tab-employees"
          >
            <Users size={14} />
            <span>{t("hr_tab_employees", "List Karyawan")} ({overview.employees.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("recruitment");
              setSearchParams({ tab: "recruitment" });
            }}
            className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "recruitment"
                ? "bg-brand text-white"
                : "text-sub hover:bg-surface2 hover:text-ink"
            }`}
            data-testid="hr-tab-recruitment"
          >
            <Briefcase size={14} />
            <span>{t("hr_tab_recruitment", "Rekrutmen & MOM")} ({overview.candidates.length})</span>
          </button>
        </div>

        {activeTab === "employees" && (
          <div className="flex w-full lg:w-auto items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  await exportEmployeesToExcel(filteredEmployees, activeYear);
                  toast.success(t("hr_toast_export_xlsx", "Data karyawan diekspor ke Excel (.xlsx)."));
                } catch {
                  toast.error(t("hr_err_export_xlsx", "Gagal mengekspor data ke Excel."));
                }
              }}
              className="inline-flex h-9 w-full lg:w-auto items-center justify-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs hover:bg-surface2 cursor-pointer whitespace-nowrap"
              data-testid="hr-export-xlsx-btn"
            >
              <FileSpreadsheet size={13} className="text-emerald-600" />
              <span>{t("hr_btn_export_excel", "Export Excel")}</span>
            </button>
          </div>
        )}
      </div>

      {/* Loading / Error State */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-border bg-surface py-16 text-xs font-semibold text-sub gap-2">
          <Loader2 size={16} className="animate-spin text-brand" />
          <span>{t("hr_loading_text", "Memuat data HR & karyawan...")}</span>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 p-6 text-center space-y-2">
          <p className="text-sm font-bold text-rose-700 dark:text-rose-300">{error}</p>
          <button
            type="button"
            onClick={() => loadOverview()}
            className="btn-accent h-9 px-4 text-xs font-bold"
          >
            {t("common_retry", "Coba Lagi")}
          </button>
        </div>
      ) : activeTab === "employees" ? (
        /* ======================== TAB 1: ACTIVE EMPLOYEE SHEET ======================== */
        <div key="hr-tab-employees" data-tab-panel className="space-y-3 animate-tab-in">
          {/* Compact Filter Bar */}
          <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:items-center">
            <SearchBar
              value={empSearch}
              onChange={setEmpSearch}
              placeholder={t("hr_emp_search_placeholder", "Cari nama, ID, email, jabatan, atau lokasi...")}
              className="col-span-2 lg:col-span-1 lg:flex-1 lg:min-w-[220px]"
              data-testid="hr-emp-search-input"
            />
            <AppSelect
              value={empDiv}
              onChange={(e) => setEmpDiv(e.target.value)}
              className="h-9 w-full lg:w-40 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink"
            >
              <option value="all">{t("hr_filter_all_divisions", "Semua Divisi")}</option>
              {overview.divisions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </AppSelect>
            <AppSelect
              value={empStatus}
              onChange={(e) => setEmpStatus(e.target.value)}
              className="h-9 w-full lg:w-40 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink"
            >
              <option value="all">{t("hr_filter_all_statuses", "Semua Status")}</option>
              {localizedEmploymentOptions.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
              <option value="__unset__">{t("hr_status_unset", "Belum diatur")}</option>
            </AppSelect>
            <AppSelect
              value={empRole}
              onChange={(e) => setEmpRole(e.target.value)}
              className="h-9 w-full lg:w-40 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink"
            >
              <option value="all">{t("hr_filter_all_roles", "Semua Role")}</option>
              {ROLE_OPTIONS.map(([k, l]) => (
                <option key={k} value={k}>{getHrRoleLabel(k, t) || l}</option>
              ))}
            </AppSelect>
            <button
              type="button"
              onClick={() => setOnlyExpiring((v) => !v)}
              className={`h-9 w-full lg:w-auto rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                onlyExpiring
                  ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200"
                  : "border-border bg-surface text-sub hover:text-ink"
              }`}
            >
              {t("hr_filter_expiring_chip", "Kontrak ≤ 30 Hari")}
            </button>
          </div>

          {/* High-Density Spreadsheet Table with Adjustable / Resizable Columns */}
          <div className="hidden lg:flex items-center justify-between gap-2 px-1 text-[11px] text-sub">
            <span>{t("hr_table_resize_hint", "Geser garis batas judul kolom untuk menyesuaikan lebar kolom.")}</span>
            <button
              type="button"
              onClick={() => resetColWidths("emp")}
              className="font-semibold text-sub hover:text-brand transition-colors cursor-pointer"
              title={t("hr_table_reset_col_tooltip", "Kembalikan lebar kolom ke ukuran standar")}
            >
              {t("hr_table_reset_col_btn", "Reset Lebar Kolom")}
            </button>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
            <table
              className="w-full table-fixed border-collapse text-left text-xs"
              style={{
                minWidth: `${Object.values(empColWidths).reduce((sum, w) => sum + Number(w || 0), 0)}px`,
              }}
            >
              <colgroup>
                <col style={{ width: `${empColWidths.karyawan}px` }} />
                <col style={{ width: `${empColWidths.jabatan}px` }} />
                <col style={{ width: `${empColWidths.status}px` }} />
                <col style={{ width: `${empColWidths.kantor}px` }} />
                <col style={{ width: `${empColWidths.cuti}px` }} />
                <col style={{ width: `${empColWidths.izin}px` }} />
                <col style={{ width: `${empColWidths.aksi}px` }} />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-surface2/60 text-[11px] font-bold uppercase tracking-wider text-sub select-none">
                  {[
                    { key: "karyawan", label: t("hr_col_emp", "Karyawan"), align: "text-left", pad: "px-3.5", minW: 150 },
                    { key: "jabatan", label: t("hr_col_role", "Jabatan · Divisi · Role"), align: "text-left", pad: "px-3", minW: 150 },
                    { key: "status", label: t("hr_col_status", "Status & Kontrak"), align: "text-left", pad: "px-3", minW: 115 },
                    { key: "kantor", label: t("hr_col_office", "Kantor & Mode Kerja"), align: "text-left", pad: "px-3", minW: 150 },
                    {
                      key: "cuti",
                      label: t("hr_col_leave", "Sisa Cuti"),
                      align: "text-right",
                      pad: "px-3",
                      minW: 85,
                      title: t("hr_col_leave_tooltip", "Reset otomatis ke jatah awal tiap 1 Januari"),
                    },
                    { key: "izin", label: t("hr_col_permission", "Izin"), align: "text-right", pad: "px-3", minW: 85 },
                    { key: "aksi", label: t("hr_col_actions", "Aksi"), align: "text-right", pad: "px-3.5", minW: 110 },
                  ].map((col, idx, arr) => {
                    const resizeHandle =
                      idx < arr.length - 1 ? (
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          onMouseDown={(e) => startColResize("emp", col.key, col.minW, e)}
                          onDoubleClick={() => resetColWidths("emp")}
                          title={t("hr_col_resize_dbl_tooltip", "Geser untuk atur lebar kolom (klik 2x untuk reset)")}
                          className="group/resizer absolute right-0 top-0 bottom-0 z-10 w-2.5 cursor-col-resize flex items-center justify-center"
                        >
                          <span
                            className={`h-4 w-[2px] rounded-full transition-colors ${
                              resizingCol === `emp:${col.key}`
                                ? "bg-brand"
                                : "bg-border/80 group-hover/resizer:bg-brand"
                            }`}
                          />
                        </div>
                      ) : null;
                    if (col.key === "aksi") {
                      return (
                        <th
                          key={col.key}
                          title={col.title || t("hr_col_resize_tooltip", "Geser batas kanan untuk mengatur lebar kolom")}
                          className={`relative py-2.5 ${col.pad} ${col.align} whitespace-nowrap`}
                        >
                          <span className="block truncate">{col.label}</span>
                          {resizeHandle}
                        </th>
                      );
                    }
                    return (
                      <SortableTh
                        key={col.key}
                        label={col.label}
                        sortKey={col.key}
                        sort={empSort}
                        onSort={setEmpSort}
                        defaultDir={col.key === "cuti" || col.key === "izin" ? "desc" : "asc"}
                        align={col.align === "text-right" ? "right" : col.align === "text-center" ? "center" : "left"}
                        title={col.title || t("hr_col_sort_tooltip", "Klik untuk mengurutkan kolom")}
                        className={`py-2.5 ${col.pad} whitespace-nowrap`}
                      >
                        {resizeHandle}
                      </SortableTh>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-xs text-sub">
                      {t("hr_empty_employees", "Tidak ada karyawan yang sesuai filter saat ini.")}
                    </td>
                  </tr>
                ) : (
                  pagedEmployees.map((emp) => {
                    const ls = emp.leave_stats || {};
                    const isContract = isContractOrProbation(emp.employment_status);
                    const cd = isContract ? formatContractCountdown(emp.contract_days_remaining, t) : null;
                    const quota = Math.max(1, Number(ls.annual_leave_effective_quota ?? emp.annual_leave_quota ?? 12));
                    const rem = Number(ls.annual_leave_remaining ?? quota);
                    const pctRem = Math.min(100, Math.max(0, Math.round((rem / quota) * 100)));
                    const officeCityLabel = [emp.office, emp.city].filter(Boolean).join(" · ");
                    const modeLabel = emp.work_mode || "";
                    const primaryLocLabel = officeCityLabel || emp.custom_location || emp.live_location?.label || t("hr_status_unset", "Belum diatur");
                    const hasGps = Boolean(emp.live_location?.lat && emp.live_location?.lng);
                    const isHighlighted = highlightUid && emp.user_id === highlightUid;
                    const roleLabel = getHrRoleLabel(emp.role, t);
                    const levelLabel = emp.org_level || inferUserOrgLevel(emp, DEFAULT_ORG_LEVELS);
                    const izinParts = [];
                    if (ls.breakdown?.sick_count) izinParts.push(`${t("hr_perm_sick", "Sakit")} ${ls.breakdown.sick_count}`);
                    if (ls.breakdown?.urgent_count) izinParts.push(`${t("hr_perm_urgent", "Mendesak")} ${ls.breakdown.urgent_count}`);
                    if (ls.breakdown?.wfh_count) izinParts.push(`${t("hr_perm_wfh", "WFH")} ${ls.breakdown.wfh_count}`);
                    if (ls.breakdown?.special_leave_count) izinParts.push(`${t("hr_perm_special", "Khusus")} ${ls.breakdown.special_leave_count}`);

                    return (
                      <tr
                        key={emp.user_id}
                        className={`hover:bg-surface2/45 transition-colors ${
                          isHighlighted ? "bg-amber-50/60 dark:bg-amber-950/20" : ""
                        }`}
                        data-testid={`hr-emp-row-${emp.user_id}`}
                      >
                        <td className="px-3.5 py-2.5 align-middle overflow-hidden">
                          <button
                            type="button"
                            onClick={() => navigate(withRoom(`/people/${emp.user_id}`))}
                            className="flex w-full items-center gap-2.5 min-w-0 text-left group cursor-pointer"
                            title={`${emp.name}${emp.employee_id ? ` · ${emp.employee_id}` : ""} (${emp.email || "-"})`}
                          >
                            <Avatar user={emp} size={30} showStatus={false} />
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-ink group-hover:text-brand transition-colors truncate leading-snug">
                                {emp.name}
                              </p>
                              <p
                                className={`text-[10.5px] font-bold truncate leading-snug tabular-nums ${
                                  emp.employee_id ? "text-brand" : "text-sub/60"
                                }`}
                              >
                                {emp.employee_id || "—"}
                              </p>
                              <p className="text-[11px] text-sub truncate leading-snug mt-0.5">
                                {emp.email || "—"}
                              </p>
                            </div>
                          </button>
                        </td>
                        <td
                          className="px-3 py-2.5 align-middle overflow-hidden"
                          title={`${emp.job_title || "—"} · ${roleLabel} · ${emp.department || "Umum"}${emp.team ? ` (${emp.team})` : ""} · ${levelLabel}`}
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-ink truncate leading-snug">
                              {emp.job_title || "—"}
                            </p>
                            <p
                              className={`text-[10.5px] font-bold truncate leading-snug ${
                                emp.role === "super_admin"
                                  ? "text-brand"
                                  : emp.role === "hr"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-sub"
                              }`}
                            >
                              {roleLabel}
                            </p>
                            <p className="text-[11px] text-sub truncate leading-snug mt-0.5">
                              {emp.department || "Umum"}
                              {emp.team ? ` (${emp.team})` : ""} · {levelLabel}
                            </p>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 align-middle overflow-hidden">
                          <p className={`font-semibold leading-snug ${emp.employment_status ? "text-ink" : "text-sub font-normal"}`}>
                            {emp.employment_status ? getLocalizedEmploymentLabel(emp.employment_status, t) : t("hr_status_unset", "Belum diatur")}
                          </p>
                          {isContract && (emp.contract_start || emp.contract_end) ? (
                            <p className="text-[11px] text-sub tabular-nums leading-snug mt-0.5">
                              {formatShortDateId(emp.contract_start)} – {formatShortDateId(emp.contract_end)}
                              {cd && (
                                <span
                                  className={`ml-1 font-bold ${
                                    cd.tone === "danger"
                                      ? "text-rose-600 dark:text-rose-400"
                                      : cd.tone === "warn"
                                      ? "text-amber-600 dark:text-amber-400"
                                      : "text-sub"
                                  }`}
                                >
                                  ({cd.label})
                                </span>
                              )}
                            </p>
                          ) : (
                            <p className="text-[11px] text-sub tabular-nums leading-snug mt-0.5">
                              {emp.join_date ? `${t("hr_join_prefix", "Gabung")} ${formatShortDateId(emp.join_date)}` : "—"}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 align-middle overflow-hidden">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span
                              className={`break-words leading-snug ${
                                officeCityLabel || emp.custom_location || emp.live_location?.label
                                  ? "font-medium text-ink"
                                  : "text-sub"
                              }`}
                            >
                              {primaryLocLabel}
                            </span>
                            {hasGps && (
                              <button
                                type="button"
                                onClick={() => setMapUser(emp)}
                                className="shrink-0 text-brand hover:underline inline-flex items-center gap-0.5 text-[11px] font-semibold cursor-pointer"
                                title={t("hr_gps_map_tooltip", "Lihat titik lokasi GPS di peta")}
                              >
                                <MapPin size={12} />
                                <span>{t("hr_gps_map_btn", "Peta")}</span>
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-sub break-words leading-snug mt-0.5">
                            {modeLabel || (emp.live_location?.label && officeCityLabel ? `GPS: ${emp.live_location.label}` : "—")}
                            {modeLabel && emp.live_location?.label && officeCityLabel ? ` · GPS: ${emp.live_location.label}` : ""}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 align-middle text-right tabular-nums overflow-hidden">
                          <p className="font-bold text-ink whitespace-nowrap">
                            {rem} <span className="font-normal text-sub">/ {ls.annual_leave_effective_quota ?? 12} {t("hr_days_short", "hr")}</span>
                          </p>
                          <div className="mt-1 ml-auto h-1 w-full max-w-[76px] rounded-full bg-surface2 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                rem <= 2 ? "bg-rose-500" : rem <= 5 ? "bg-amber-500" : "bg-emerald-500"
                              }`}
                              style={{ width: `${pctRem}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-2.5 align-middle text-right tabular-nums overflow-hidden">
                          <p className="font-bold text-ink whitespace-nowrap">{ls.yearly_permission_count || 0} {t("hr_times_unit", "kali")}</p>
                          <p className="text-[10.5px] text-sub break-words leading-snug ml-auto">
                            {izinParts.length > 0 ? izinParts.join(" · ") : t("hr_no_permission_yet", "Belum ada izin")}
                          </p>
                        </td>
                        <td className="px-3.5 py-2.5 align-middle text-right overflow-hidden">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {isContract && emp.contract_days_remaining !== null && emp.contract_days_remaining <= 30 && (
                              <button
                                type="button"
                                onClick={() => openCreateContractTask(emp)}
                                className="inline-flex h-7 items-center gap-1 rounded-lg bg-brand/10 px-2 text-[11px] font-bold text-brand hover:bg-brand hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                title={t("hr_tooltip_contract_eval_task", "Jadikan Card Task Evaluasi Kontrak")}
                              >
                                <CheckSquare size={12} />
                                <span>{emp.contract_task_key || "Task"}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEmpDrawer({ open: true, mode: "detail", employee: emp })}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
                              title={t("hr_tooltip_leave_history", "Cuti & Riwayat Izin")}
                            >
                              <CalendarDays size={12} />
                              <span>{t("hr_btn_leave", "Cuti")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEmpDrawer({ open: true, mode: "edit", employee: emp })}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                              title={t("hr_tooltip_edit_hr", "Edit Data HR")}
                              data-testid={`hr-emp-edit-${emp.user_id}`}
                            >
                              <Pencil size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {filteredEmployees.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-sub" data-testid="hr-emp-pagination">
              <span className="tabular-nums">
                Menampilkan {(safeEmpPage - 1) * empPageSize + 1}–{Math.min(safeEmpPage * empPageSize, filteredEmployees.length)} dari {filteredEmployees.length} karyawan
              </span>
              <div className="flex items-center gap-2">
                <AppSelect
                  value={String(empPageSize)}
                  onChange={(e) => setEmpPageSize(Number(e.target.value))}
                  aria-label="Baris per halaman"
                  className="h-8 w-28 text-xs"
                >
                  {[25, 50, 100, 200].map((n) => (
                    <option key={n} value={String(n)}>{n} / hal</option>
                  ))}
                </AppSelect>
                {empTotalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeEmpPage <= 1}
                      onClick={() => setEmpPage((p) => Math.max(1, p - 1))}
                      className="h-8 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-40 cursor-pointer"
                    >
                      Sebelumnya
                    </button>
                    <span className="px-2 font-semibold text-ink tabular-nums">
                      {safeEmpPage} / {empTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeEmpPage >= empTotalPages}
                      onClick={() => setEmpPage((p) => Math.min(empTotalPages, p + 1))}
                      className="h-8 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-40 cursor-pointer"
                    >
                      Berikutnya
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ======================== TAB 2: RECRUITMENT & MOM ======================== */
        <div key="hr-tab-recruitment" data-tab-panel className="space-y-3 animate-tab-in">
          {/* Pipeline Stage Filter Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => setCandStage("all")}
              className={`h-8 shrink-0 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                candStage === "all"
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-surface text-sub hover:text-ink"
              }`}
            >
              {t("hr_filter_all", "Semua")} ({stageCounts.all || 0})
            </button>
            {localizedRecruitmentStages.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setCandStage(st.id)}
                className={`h-8 shrink-0 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  candStage === st.id
                    ? "border-brand bg-brand text-white"
                    : "border-border bg-surface text-sub hover:text-ink"
                }`}
              >
                {st.label} ({stageCounts[st.id] || 0})
              </button>
            ))}
          </div>

          {/* Search & Division Filter */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <SearchBar
              value={candSearch}
              onChange={setCandSearch}
              placeholder={t("hr_cand_search_placeholder", "Cari nama kandidat, posisi, skill, atau email...")}
              className="flex-1 sm:min-w-[220px]"
              data-testid="hr-cand-search-input"
            />
            <AppSelect
              value={candDiv}
              onChange={(e) => setCandDiv(e.target.value)}
              className="h-9 w-full sm:w-40 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink"
            >
              <option value="all">{t("hr_filter_all_divisions", "Semua Divisi")}</option>
              {overview.divisions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </AppSelect>
          </div>

          {/* Recruitment Table with Adjustable / Resizable Columns */}
          <div className="hidden md:flex items-center justify-between gap-2 px-1 text-[11px] text-sub">
            <span>{t("hr_table_resize_hint", "Geser garis batas judul kolom untuk menyesuaikan lebar kolom.")}</span>
            <button
              type="button"
              onClick={() => resetColWidths("cand")}
              className="font-semibold text-sub hover:text-brand transition-colors cursor-pointer"
              title={t("hr_table_reset_col_tooltip", "Kembalikan lebar kolom ke ukuran standar")}
            >
              {t("hr_table_reset_col_btn", "Reset Lebar Kolom")}
            </button>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
            <table
              className="w-full table-fixed border-collapse text-left text-xs"
              style={{
                minWidth: `${Object.values(candColWidths).reduce((sum, w) => sum + Number(w || 0), 0)}px`,
              }}
            >
              <colgroup>
                <col style={{ width: `${candColWidths.kandidat}px` }} />
                <col style={{ width: `${candColWidths.posisi}px` }} />
                <col style={{ width: `${candColWidths.tahap}px` }} />
                <col style={{ width: `${candColWidths.gaji}px` }} />
                <col style={{ width: `${candColWidths.skor}px` }} />
                <col style={{ width: `${candColWidths.offering}px` }} />
                <col style={{ width: `${candColWidths.aksi}px` }} />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-surface2/60 text-[11px] font-bold uppercase tracking-wider text-sub select-none">
                  {[
                    { key: "kandidat", label: t("hr_col_candidate", "Kandidat"), align: "text-left", pad: "px-3.5", minW: 150 },
                    { key: "posisi", label: t("hr_col_position_skill", "Posisi · Skill"), align: "text-left", pad: "px-3", minW: 150 },
                    { key: "tahap", label: t("hr_col_pipeline_stage", "Tahap Pipeline"), align: "text-left", pad: "px-3", minW: 130 },
                    { key: "gaji", label: t("hr_col_salary_expectation", "Gaji Lama / Ekspektasi"), align: "text-right", pad: "px-3", minW: 130 },
                    { key: "skor", label: t("hr_col_mom_score", "Skor MOM"), align: "text-center", pad: "px-3", minW: 85 },
                    { key: "offering", label: t("hr_col_offering", "Offering"), align: "text-left", pad: "px-3", minW: 120 },
                    { key: "aksi", label: t("hr_col_actions", "Aksi"), align: "text-right", pad: "px-3.5", minW: 190 },
                  ].map((col, idx, arr) => {
                    const resizeHandle =
                      idx < arr.length - 1 ? (
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          onMouseDown={(e) => startColResize("cand", col.key, col.minW, e)}
                          onDoubleClick={() => resetColWidths("cand")}
                          title={t("hr_col_resize_dbl_tooltip", "Geser untuk atur lebar kolom (klik 2x untuk reset)")}
                          className="group/resizer absolute right-0 top-0 bottom-0 z-10 w-2.5 cursor-col-resize flex items-center justify-center"
                        >
                          <span
                            className={`h-4 w-[2px] rounded-full transition-colors ${
                              resizingCol === `cand:${col.key}`
                                ? "bg-brand"
                                : "bg-border/80 group-hover/resizer:bg-brand"
                            }`}
                          />
                        </div>
                      ) : null;
                    if (col.key === "aksi") {
                      return (
                        <th
                          key={col.key}
                          title={t("hr_col_resize_tooltip", "Geser batas kanan untuk mengatur lebar kolom")}
                          className={`relative py-2.5 ${col.pad} ${col.align} whitespace-nowrap`}
                        >
                          <span className="block truncate">{col.label}</span>
                          {resizeHandle}
                        </th>
                      );
                    }
                    return (
                      <SortableTh
                        key={col.key}
                        label={col.label}
                        sortKey={col.key}
                        sort={candSort}
                        onSort={setCandSort}
                        defaultDir={col.key === "gaji" || col.key === "skor" || col.key === "offering" ? "desc" : "asc"}
                        align={col.align === "text-right" ? "right" : col.align === "text-center" ? "center" : "left"}
                        title={t("hr_col_sort_tooltip", "Klik untuk mengurutkan kolom")}
                        className={`py-2.5 ${col.pad} whitespace-nowrap`}
                      >
                        {resizeHandle}
                      </SortableTh>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-xs text-sub">
                      {t("hr_empty_candidates", "Belum ada kandidat rekrutmen. Klik Tambah Kandidat / MOM untuk mulai mencatat interview & offering.")}
                    </td>
                  </tr>
                ) : (
                  pagedCandidates.map((cand) => {
                    const latestOff = cand.latest_offering;
                    const avg = Number(cand.scores?.average || 0);
                    return (
                      <tr key={cand.id} className="hover:bg-surface2/45 transition-colors" data-testid={`hr-cand-row-${cand.id}`}>
                        <td className="px-3.5 py-2.5 align-middle overflow-hidden">
                          <p className="font-semibold text-ink break-words leading-snug">{cand.name}</p>
                          <p className="text-[11px] text-sub break-words leading-snug">
                            {cand.email || t("hr_email_unset", "Email belum diisi")}
                            {cand.phone ? ` · ${cand.phone}` : ""}
                          </p>
                          {cand.cv_attachment?.id && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDocumentPreview(cand.cv_attachment);
                              }}
                              className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-brand hover:underline cursor-pointer"
                            >
                              <Paperclip size={10} />
                              <span className="break-all">{cand.cv_attachment.name || "CV"}</span>
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-2.5 align-middle overflow-hidden">
                          <p className="font-medium text-ink break-words leading-snug">
                            {cand.position} · <span className="text-sub">{cand.department}</span>
                          </p>
                          <p className="text-[11px] text-sub break-words leading-snug mt-0.5">
                            {Array.isArray(cand.skills) && cand.skills.length > 0
                              ? cand.skills.slice(0, 4).join(" · ")
                              : t("hr_skills_unset", "Belum ada skill dicatat")}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 align-middle overflow-hidden">
                          <AppSelect
                            value={cand.stage}
                            onChange={(e) => handleStageQuickChange(cand.id, e.target.value)}
                            className="h-8 w-full max-w-[140px] rounded-lg border border-border bg-surface2/70 px-2.5 text-xs font-semibold text-ink"
                          >
                            {localizedRecruitmentStages.map((s) => (
                              <option key={s.id} value={s.id}>{s.label}</option>
                            ))}
                          </AppSelect>
                        </td>
                        <td className="px-3 py-2.5 align-middle text-right tabular-nums overflow-hidden">
                          <p className="font-semibold text-ink">
                            {cand.expected_salary ? formatRupiah(cand.expected_salary) : "—"}
                          </p>
                          <p className="text-[10.5px] text-sub">
                            {t("hr_prev_salary_prefix", "Lama:")} {cand.previous_salary ? formatRupiah(cand.previous_salary) : "—"}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 align-middle text-center tabular-nums overflow-hidden">
                          {avg > 0 ? (
                            <span className="inline-flex items-center gap-1 font-bold text-ink">
                              <Star size={12} className="text-amber-500 fill-amber-500" />
                              {avg}
                            </span>
                          ) : (
                            <span className="text-sub">—</span>
                          )}
                          {cand.mom?.recommendation && (
                            <p className="text-[10px] font-semibold text-sub break-words">{cand.mom.recommendation}</p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 align-middle overflow-hidden">
                          {latestOff ? (
                            <div className="tabular-nums">
                              <p className="font-bold text-ink">
                                {formatRupiah(
                                  latestOff.total_monthly_salary ||
                                    latestOff.offered_total_salary ||
                                    latestOff.offered_base_salary
                                )}
                              </p>
                              <p
                                className={`text-[10.5px] font-semibold break-words ${
                                  latestOff.status === "accepted"
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : latestOff.status === "negotiating"
                                    ? "text-amber-600 dark:text-amber-400"
                                    : latestOff.status === "declined"
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-sub"
                                }`}
                              >
                                {offerStatusLabels[latestOff.status] || latestOff.status}
                                {latestOff.status === "negotiating" &&
                                (latestOff.counter_offer_salary || latestOff.counter_offer_amount)
                                  ? ` (${formatRupiah(
                                      latestOff.counter_offer_salary || latestOff.counter_offer_amount
                                    )})`
                                  : ""}
                              </p>
                            </div>
                          ) : (
                            <span className="text-sub">{t("hr_offering_none", "Belum ada")}</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 align-middle text-right overflow-hidden">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setCandDrawer({ open: true, candidate: cand })}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
                              data-testid={`hr-cand-mom-${cand.id}`}
                            >
                              <FileText size={12} />
                              <span>{t("hr_btn_mom", "MOM")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setOfferingDrawer({ open: true, candidate: cand })}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-brand/40 bg-brand/[0.06] px-2 text-[11px] font-bold text-brand hover:bg-brand hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                              data-testid={`hr-cand-offer-${cand.id}`}
                            >
                              <Calculator size={12} />
                              <span>{t("hr_btn_offering", "Offering")}</span>
                            </button>
                            {!cand.converted_user_id ? (
                              <button
                                type="button"
                                onClick={() => openConvertModal(cand)}
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                title={t("hr_tooltip_convert_hire", "Konversi 1-Klik Menjadi Karyawan Aktif")}
                                data-testid={`hr-cand-convert-${cand.id}`}
                              >
                                <UserPlus size={12} />
                                <span>{t("hr_btn_hire", "Hire")}</span>
                              </button>
                            ) : (
                              <span className="px-1.5 text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                {t("hr_cand_active_badge", "Aktif")}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteCandidate(cand)}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border text-sub hover:text-rose-600 cursor-pointer"
                              title={t("hr_tooltip_delete_cand", "Hapus kandidat")}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {filteredCandidates.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-sub" data-testid="hr-cand-pagination">
              <span className="tabular-nums">
                Menampilkan {(safeCandPage - 1) * candPageSize + 1}–{Math.min(safeCandPage * candPageSize, filteredCandidates.length)} dari {filteredCandidates.length} kandidat
              </span>
              <div className="flex items-center gap-2">
                <AppSelect
                  value={String(candPageSize)}
                  onChange={(e) => setCandPageSize(Number(e.target.value))}
                  aria-label="Kandidat per halaman"
                  className="h-8 w-28 text-xs"
                >
                  {[25, 50, 100, 200].map((n) => (
                    <option key={n} value={String(n)}>{n} / hal</option>
                  ))}
                </AppSelect>
                {candTotalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeCandPage <= 1}
                      onClick={() => setCandPage((p) => Math.max(1, p - 1))}
                      className="h-8 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-40 cursor-pointer"
                    >
                      Sebelumnya
                    </button>
                    <span className="px-2 font-semibold text-ink tabular-nums">
                      {safeCandPage} / {candTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeCandPage >= candTotalPages}
                      onClick={() => setCandPage((p) => Math.min(candTotalPages, p + 1))}
                      className="h-8 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-40 cursor-pointer"
                    >
                      Berikutnya
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Drawers (lazy-mounted on demand so HRHub mounts instantaneously) */}
      {empDrawer.open && (
        <Suspense fallback={null}>
          <EmployeeHrDrawer
            open={empDrawer.open}
            onOpenChange={(v) => setEmpDrawer((p) => ({ ...p, open: v }))}
            mode={empDrawer.mode}
            employee={freshDrawerEmployee}
            divisions={overview.divisions}
            managers={overview.employees}
            activeYear={activeYear}
            onViewProfile={(userId) => navigate(withRoom(`/people/${userId}`))}
            onSaved={(savedUser) => {
              if (savedUser?.user_id) {
                upsertAccountInVault(savedUser);
                if (savedUser.user_id === me?.user_id && setSession) {
                  setSession((s) => (s ? { ...s, user: { ...s.user, ...savedUser } } : s));
                }
              }
              reloadUsers?.();
              loadOverview({ silent: true, forceFresh: true });
            }}
          />
        </Suspense>
      )}

      {candDrawer.open && (
        <Suspense fallback={null}>
          <CandidateMomDrawer
            open={candDrawer.open}
            onOpenChange={(v) => setCandDrawer((p) => ({ ...p, open: v }))}
            candidate={freshCandDrawerCandidate}
            divisions={overview.divisions}
            onSaved={() => loadOverview({ silent: true, forceFresh: true })}
            onOpenOffering={(cand) => {
              setCandDrawer({ open: false, candidate: null });
              setOfferingDrawer({ open: true, candidate: cand });
            }}
            onOpenConvert={(cand) => openConvertModal(cand)}
          />
        </Suspense>
      )}

      {offeringDrawer.open && (
        <Suspense fallback={null}>
          <OfferingBuilderDrawer
            open={offeringDrawer.open}
            onOpenChange={(v) => setOfferingDrawer((p) => ({ ...p, open: v }))}
            candidate={freshOfferingCandidate}
            divisions={overview.divisions}
            existingOfferings={freshOfferingCandidate?.offerings || []}
            onOfferingUpdated={() => loadOverview({ silent: true, forceFresh: true })}
          />
        </Suspense>
      )}

      {/* Live Location Map Preview Dialog */}
      {Boolean(mapUser) && (
        <Suspense fallback={null}>
          <LiveLocationMapDialog
            open={Boolean(mapUser)}
            onOpenChange={(v) => {
              if (!v) setMapUser(null);
            }}
            user={mapUser}
            liveLocation={mapUser?.live_location || null}
          />
        </Suspense>
      )}

      {/* Quick Action Modal: Create Contract Evaluation Task Card */}
      <Dialog open={Boolean(taskModalAlert)} onOpenChange={(v) => !v && setTaskModalAlert(null)}>
        <DialogContent className="bg-surface rounded-2xl max-w-md p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-ink flex items-center gap-2">
              <CheckSquare size={17} className="text-brand" />
              <span>{t("hr_modal_contract_task_title", "Buat Card Task Evaluasi Kontrak")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-sub">
              {t("hr_modal_contract_task_desc", "Otomatis membuat Card Task dengan checklist evaluasi performa, persetujuan pimpinan, dan dokumen addendum/PKWT.")}
            </DialogDescription>
          </DialogHeader>

          {taskModalAlert && (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-border bg-surface2/50 p-3.5 space-y-1.5">
                <p className="font-bold text-ink">{taskModalAlert.name}</p>
                <p className="text-sub">
                  {taskModalAlert.department || "Umum"} ·{" "}
                  {taskModalAlert.employment_status === "Probation" ? t("hr_period_probation", "Probation") : t("hr_period_contract", "Kontrak")} · {t("hr_contract_ends_prefix", "Berakhir")}{" "}
                  <strong className="text-ink tabular-nums">{formatShortDateId(taskModalAlert.contract_end)}</strong>
                </p>
              </div>

              {overview.boards.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_modal_select_board", "Pilih Board Tugas")}</label>
                  <AppSelect
                    value={selectedBoardId}
                    onChange={(e) => setSelectedBoardId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs text-ink"
                  >
                    {overview.boards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.department ? `(${b.department})` : ""}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              )}
            </div>
          )}

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={creatingTask}
              onClick={() => setTaskModalAlert(null)}
              className="h-9 rounded-xl border border-border px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
            >
              {t("common_cancel", "Batal")}
            </button>
            <button
              type="button"
              disabled={creatingTask}
              onClick={handleConfirmCreateTask}
              className="btn-accent inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap"
              data-testid="confirm-create-contract-task-btn"
            >
              {creatingTask ? <Loader2 size={13} className="animate-spin" /> : <CheckSquare size={13} />}
              <span>{t("hr_modal_create_task_now", "Buat Card Task Sekarang")}</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 1-Click Candidate -> Active Employee Conversion Modal */}
      <Dialog open={Boolean(convertCand)} onOpenChange={(v) => !v && setConvertCand(null)}>
        <DialogContent className="bg-surface rounded-2xl max-w-lg p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-ink flex items-center gap-2">
              <UserPlus size={17} className="text-emerald-600" />
              <span>{t("hr_modal_convert_title", "Konversi Kandidat ke Karyawan Aktif")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-sub">
              {convertCand?.name} ({convertCand?.position} · {convertCand?.department}) {t("hr_modal_convert_desc_suffix", "akan langsung masuk ke List Karyawan Aktif.")}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmConvert} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-sub">{t("hr_field_work_email", "Email Kerja *")}</label>
                <input
                  type="email"
                  value={convertForm.email}
                  onChange={(e) => setConvertForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder={t("hr_placeholder_work_email", "nama@perusahaan.id")}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-sub">{t("hr_field_employee_id", "ID Karyawan")}</label>
                <input
                  value={convertForm.employee_id}
                  onChange={(e) => setConvertForm((p) => ({ ...p, employee_id: e.target.value }))}
                  placeholder={t("hr_placeholder_employee_id", "mis. EMP-045")}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-sub">{t("hr_field_employment_status", "Status Kepegawaian")}</label>
                <AppSelect
                  value={convertForm.employment_status}
                  onChange={(e) => setConvertForm((p) => ({ ...p, employment_status: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs text-ink"
                >
                  {localizedEmploymentOptions.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-sub">{t("hr_field_org_level", "Level")}</label>
                <AppSelect
                  value={convertForm.org_level}
                  onChange={(e) => setConvertForm((p) => ({ ...p, org_level: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs text-ink"
                >
                  {DEFAULT_ORG_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>{lvl}</option>
                  ))}
                </AppSelect>
              </div>

              {isContractOrProbation(convertForm.employment_status) && (
                <>
                  <div>
                    <label className="mb-1 block font-semibold text-sub">
                      {t("hr_field_period_start", "Mulai")} {getContractPeriodLabel(convertForm.employment_status, t)} *
                    </label>
                    <DatePicker
                      showQuickPresets={false}
                      value={convertForm.contract_start}
                      onChange={(val) => setConvertForm((p) => ({ ...p, contract_start: val }))}
                      className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-sub">
                      {t("hr_field_period_end", "Akhir")} {getContractPeriodLabel(convertForm.employment_status, t)} *
                    </label>
                    <DatePicker
                      showQuickPresets={false}
                      value={convertForm.contract_end}
                      onChange={(val) => setConvertForm((p) => ({ ...p, contract_end: val }))}
                      className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block font-semibold text-sub">{t("hr_field_join_date", "Tanggal Bergabung")}</label>
                <DatePicker
                  showQuickPresets={false}
                  value={convertForm.join_date}
                  onChange={(val) => setConvertForm((p) => ({ ...p, join_date: val }))}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-sub">{t("hr_field_leave_quota", "Kuota Cuti Tahunan (Hari)")}</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={convertForm.annual_leave_quota}
                  onChange={(e) => setConvertForm((p) => ({ ...p, annual_leave_quota: Number(e.target.value) }))}
                  className="h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-xs font-semibold tabular-nums text-ink outline-none focus:border-brand"
                />
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={converting}
                onClick={() => setConvertCand(null)}
                className="h-10 rounded-xl border border-border px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
              >
                {t("common_cancel", "Batal")}
              </button>
              <button
                type="submit"
                disabled={converting}
                className="btn-accent inline-flex h-10 items-center gap-1.5 px-5 text-xs font-bold whitespace-nowrap"
                data-testid="confirm-convert-candidate-btn"
              >
                {converting ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                <span>{t("hr_modal_convert_submit", "Konversi Menjadi Karyawan")}</span>
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
