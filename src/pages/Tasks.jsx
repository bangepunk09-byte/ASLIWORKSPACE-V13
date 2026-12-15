import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckSquare, Plus, Search, Download, KanbanSquare, List, GanttChart, CalendarDays, SlidersHorizontal, X, Archive, ChevronDown, Users, Printer, Upload, FileSpreadsheet, Pencil, Check } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, downloadFrom } from "../lib/api";
import { playSound } from "../lib/sound";
import { useApp } from "../context/AppContext";
import { hasCompletedInitialHydrate, recordDeletedTaskIds } from "../lib/persistentMirror";
import { scheduleJsonStorageWrite } from "../lib/workspaceCaches";
import { roomStorageKey, getActiveRoomSlug, DEFAULT_ROOM_SLUG } from "../lib/roomContext";
import { DEFAULT_BOARDS, TASKS_CACHE_BOX, hydrateTasksWorkspaceCache } from "../lib/bootstrapCaches";
import { enforceTaskApprovalInvariant, mergeTasksArrayNonDestructive } from "../lib/snapshotMerge";
import { PageHeader, AccentButton, GhostButton, ExpandWidthButton, PRIORITY, fmtDate } from "../components/common";
import { readStoredWideLayout, runSmoothExpandTransition } from "../lib/useSmoothExpandWidth";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { AppSelect } from "../components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../components/ui/dialog";
import Board from "./tasks/Board";
import ListView, { ColumnMenu, COLS, DEFAULT_HIDDEN } from "./tasks/ListView";
import { DEFAULT_ITEM_TYPES } from "./tasks/fields";
import { getBoardAssigneeScope, isBoardCollaborative } from "./tasks/boardScope";
import { Timeline, Calendar } from "./tasks/TimelineCalendar";
import TaskCreate from "./tasks/TaskCreate";
import TaskDetail from "./tasks/TaskDetail";
import BoardDialog from "./tasks/BoardDialog";
import BoardMembersModal from "./tasks/BoardMembersModal";
import ArchiveView from "./tasks/ArchiveView";
import PrintPreviewDialog from "../components/PrintPreviewDialog";
import { tryNativePrint } from "../lib/printReport";

export const SAVED_VIEWS = [["all", "Semua Tugas"], ["active", "Aktif"], ["my", "Tugas Saya"], ["requested", "Request Saya"], ["assigned", "Ditugaskan ke Saya"], ["today", "Deadline Hari Ini"], ["upcoming", "Mendatang"], ["overdue", "Overdue"], ["issues", "Ada Kendala"], ["completed", "Selesai"], ["archived", "Arsip"]];
const VIEWS = [["board", "Board", KanbanSquare], ["list", "List", List], ["timeline", "Timeline", GanttChart], ["calendar", "Calendar", CalendarDays]];
const sel = "h-10 rounded-full border bg-surface text-sm font-medium text-ink shadow-sm transition-colors duration-120 hover:bg-surface2 focus:border-brand outline-none cursor-pointer";

const REPORT_MONTH_NAMES = {
  "01": "Januari", "02": "Februari", "03": "Maret", "04": "April",
  "05": "Mei", "06": "Juni", "07": "Juli", "08": "Agustus",
  "09": "September", "10": "Oktober", "11": "November", "12": "Desember"
};

function getCurrentWibPeriod() {
  const wib = new Date(Date.now() + 7 * 3600000);
  return {
    year: String(wib.getUTCFullYear()),
    month: String(wib.getUTCMonth() + 1).padStart(2, "0")
  };
}

function resolveTaskReportYearMonth(t) {
  if (!t) return null;
  const extractYM = (raw) => {
    if (!raw) return null;
    const s = String(raw).trim();
    if (!s) return null;
    const dateOnly = s.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
    if (dateOnly) return { year: dateOnly[1], month: dateOnly[2], ym: `${dateOnly[1]}-${dateOnly[2]}` };
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const wib = new Date(d.getTime() + 7 * 3600000);
      const y = String(wib.getUTCFullYear());
      const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
      return { year: y, month: m, ym: `${y}-${m}` };
    }
    const fallback = s.match(/^(\d{4})-(\d{2})/);
    if (fallback) return { year: fallback[1], month: fallback[2], ym: `${fallback[1]}-${fallback[2]}` };
    return null;
  };
  return (
    extractYM(t.deadline) ||
    extractYM(t.created_at) ||
    extractYM(t.archived_month) ||
    extractYM(t.archived_at) ||
    extractYM(t.completed_at) ||
    extractYM(t.updated_at) ||
    null
  );
}

import { INITIAL_TASKS } from "../data/initialTasks";

export { DEFAULT_BOARDS, hydrateTasksWorkspaceCache };

export const PRIMARY_SAVED_VIEWS = [
  ["all", "Semua Tugas"],
  ["active", "Aktif"],
  ["my", "Tugas Saya"],
  ["assigned", "Ditugaskan ke Saya"],
];

export const MORE_SAVED_VIEWS = [
  ["today", "Deadline Hari Ini"],
  ["upcoming", "Mendatang"],
  ["overdue", "Overdue"],
  ["requested", "Request Saya"],
  ["issues", "Ada Kendala"],
  ["completed", "Selesai"],
  ["archived", "Arsip"],
];

export function parseCSV(text) {
  const cleanText = String(text || "").replace(/^\uFEFF/, "");
  const firstLine = cleanText.split(/\r?\n/)[0] || "";
  let commaCount = 0;
  let semiCount = 0;
  let qOpen = false;
  for (let i = 0; i < firstLine.length; i++) {
    if (firstLine[i] === '"') qOpen = !qOpen;
    else if (!qOpen) {
      if (firstLine[i] === ",") commaCount++;
      else if (firstLine[i] === ";") semiCount++;
    }
  }
  const sep = semiCount > commaCount ? ";" : ",";

  const lines = [];
  let row = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const char = cleanText[i];
    const next = cleanText[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === sep && !inQuotes) {
      row.push(current.trim());
      current = "";
    } else if ((char === "\r" || char === "\n") && !inQuotes) {
      if (char === "\r" && next === "\n") i++;
      row.push(current.trim());
      if (row.some((cell) => cell.length > 0)) {
        lines.push(row);
      }
      row = [];
      current = "";
    } else {
      current += char;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current.trim());
    if (row.some((cell) => cell.length > 0)) {
      lines.push(row);
    }
  }

  if (lines.length < 2) return [];

  const headers = lines[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ""));
  const items = [];

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i];
    const item = {};
    headers.forEach((header, idx) => {
      const val = values[idx] || "";
      if (!val) return;
      if (["title", "nama", "tugas", "name", "judul"].includes(header)) item.title = val;
      else if (["description", "deskripsi", "desc", "catatan"].includes(header)) item.description = val;
      else if (["status", "statusprogres", "statusprogress", "status_progres", "status_progress", "taskstatus", "task_status", "progressstatus", "kolom", "stage", "state"].includes(header)) {
        item.status = val.trim().toLowerCase().replace(/[\s-]+/g, "_");
      }
      else if (["progress", "progres", "persentase", "percentage", "pct", "completion"].includes(header)) {
        const num = Number(String(val).replace(/%/g, "").trim());
        if (Number.isFinite(num)) item.progress = Math.max(0, Math.min(100, Math.round(num)));
      }
      else if (["approvedby", "approved_by", "approvers", "disetujuioleh", "diapproveoleh"].includes(header)) {
        item.approved_by = val.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
      }
      else if (["approvalstatus", "approval_status", "statusapproval"].includes(header)) {
        item.approval_status = val.trim().toLowerCase();
      }
      else if (["checkpoints", "checkpoint", "checklist"].includes(header)) {
        try {
          const parsedCps = JSON.parse(val);
          if (Array.isArray(parsedCps)) item.checkpoints = parsedCps;
        } catch {
          item.checkpoints = val.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
        }
      }
      else if (["startdate", "start_date", "tanggalmulai", "mulai"].includes(header)) item.start_date = val;
      else if (["completedat", "completed_at", "tanggalselesai", "selesai"].includes(header)) item.completed_at = val;
      else if (["submitdate", "submit_date"].includes(header)) item.submit_date = val;
      else if (["priority", "prioritas"].includes(header)) item.priority = val.toLowerCase();
      else if (["assignee", "assignee_id", "petugas", "assignees", "pic"].includes(header)) {
        const list = val.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
        item.assignee_id = list[0] || val;
        item.assignee_ids = list;
      }
      else if (["requestor", "requestor_id", "requestor_ids", "peminta"].includes(header)) {
        const list = val.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
        item.requestor_id = list[0] || val;
        item.requestor_ids = list;
      }
      else if (["brand", "label", "labels", "label_ids"].includes(header)) {
        item.brand = val;
        item.label_ids = val.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
      }
      else if (["item", "item_type", "tipe", "jenis"].includes(header)) item.item_type = val;
      else if (["link", "link_url", "linkfilefolder", "url"].includes(header)) item.link_url = val;
      else if (["deadline", "tenggat", "due_date"].includes(header)) item.deadline = val;
      else if (["department", "divisi", "division"].includes(header)) item.department = val;
      else if (["board", "board_id"].includes(header)) item.board = val;
      else if (["number", "number_str"].includes(header)) item.number_str = val;
    });

    if (!item.title && values.length >= 3) {
      if (headers[2] === "title" || headers[0] === "id") {
        item.title = values[2] || values[0];
      } else if (values[0]) {
        item.title = values[0];
      }
    }

    if (item.title) {
      items.push(item);
    }
  }

  return items;
}

let GLOBAL_TASKS_ROOM = getActiveRoomSlug();
let GLOBAL_TASKS_CACHE = TASKS_CACHE_BOX.tasks;
let GLOBAL_ARCHIVED_TASKS_CACHE = null;
let GLOBAL_BOARDS_CACHE = TASKS_CACHE_BOX.boards;
let GLOBAL_ALL_BOARDS_CACHE = TASKS_CACHE_BOX.allBoards;
let GLOBAL_PROJECTS_CACHE = TASKS_CACHE_BOX.projects;

function syncTasksCacheRoom() {
  const rid = getActiveRoomSlug();
  if (GLOBAL_TASKS_ROOM !== rid) {
    GLOBAL_TASKS_ROOM = rid;
    GLOBAL_TASKS_CACHE = TASKS_CACHE_BOX.tasks;
    GLOBAL_ARCHIVED_TASKS_CACHE = null;
    GLOBAL_BOARDS_CACHE = TASKS_CACHE_BOX.boards;
    GLOBAL_ALL_BOARDS_CACHE = TASKS_CACHE_BOX.allBoards;
    GLOBAL_PROJECTS_CACHE = TASKS_CACHE_BOX.projects;
  }
  return rid;
}

function readArchivedTasksCache() {
  syncTasksCacheRoom();
  if (Array.isArray(GLOBAL_ARCHIVED_TASKS_CACHE)) return GLOBAL_ARCHIVED_TASKS_CACHE;
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(roomStorageKey("circle_archived_tasks_cache"));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          GLOBAL_ARCHIVED_TASKS_CACHE = parsed.map((t) => enforceTaskApprovalInvariant(t));
          return GLOBAL_ARCHIVED_TASKS_CACHE;
        }
      }
    }
  } catch {}
  return [];
}

try {
  if (typeof localStorage !== "undefined") {
    const rid = getActiveRoomSlug();
    if (!GLOBAL_TASKS_CACHE) {
      const rawTasks =
        localStorage.getItem(roomStorageKey("circle_tasks_cache", rid)) ||
        localStorage.getItem(roomStorageKey("circle_cache_tasks", rid));
      if (rawTasks) {
        const parsedTasks = JSON.parse(rawTasks);
        if (Array.isArray(parsedTasks)) {
          GLOBAL_TASKS_CACHE = parsedTasks.map((t) => enforceTaskApprovalInvariant(t));
        }
      }
    }
    if (!GLOBAL_BOARDS_CACHE) {
      const rawBoards = localStorage.getItem(roomStorageKey("circle_boards_cache", rid));
      if (rawBoards) {
        const parsedBoards = JSON.parse(rawBoards);
        if (Array.isArray(parsedBoards)) {
          const clean = parsedBoards.filter((b) => b && b.id !== "brd_1").map((b) => ({ ...b, is_accessible: b.is_accessible ?? true }));
          GLOBAL_BOARDS_CACHE = clean;
        }
      }
    }
  }
} catch {}

function IsolatedExpandWidthButton({ containerRef, storageKey }) {
  const [wide, setWide] = useState(() => readStoredWideLayout(storageKey));
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleToggle = useCallback(() => {
    const nextWide = !wide;
    runSmoothExpandTransition({
      el: containerRef?.current,
      storageKey,
      nextWide,
      timerRef,
    });
    setWide(nextWide);
  }, [containerRef, storageKey, wide]);

  return <ExpandWidthButton wideLayout={wide} onToggle={handleToggle} />;
}

function isPrimaryOfficialBoard(b) {
  if (!b?.id) return false;
  return (
    String(b.id).startsWith("brd_div_") ||
    b.id === "board_sales_pipeline" ||
    b.system_key === "sales_pipeline"
  );
}

function findDepartmentBoard(boardList, department) {
  const deptLower = String(department || "").trim().toLowerCase();
  if (!deptLower || !Array.isArray(boardList)) return null;
  return (
    boardList.find(
      (b) =>
        b?.department &&
        String(b.department).trim().toLowerCase() === deptLower &&
        !isBoardCollaborative(b) &&
        isPrimaryOfficialBoard(b)
    ) ||
    boardList.find(
      (b) => b?.department && String(b.department).trim().toLowerCase() === deptLower && !isBoardCollaborative(b)
    ) ||
    boardList.find(
      (b) => b?.department && String(b.department).trim().toLowerCase() === deptLower
    ) ||
    null
  );
}

function pickDefaultBoardId(boardList, me, projectId) {
  const list = Array.isArray(boardList) ? boardList : [];
  if (list.length === 0) return "";
  if (projectId) {
    const projBoard =
      list.find((b) => b?.project_id === projectId) ||
      list.find((b) => isBoardCollaborative(b));
    return projBoard?.id || list[0]?.id || "";
  }
  const ownBoard = findDepartmentBoard(list, me?.department);
  if (ownBoard?.id) return ownBoard.id;
  const firstDivBoard = list.find((b) => !isBoardCollaborative(b));
  return firstDivBoard?.id || list[0]?.id || "";
}

export function TaskWorkspace({ projectId, compactHeader, expandContainerRef, expandStorageKey }) {
  const { me, isAdmin, isManager, users, userMap, labels, labelMap, statuses, getStatusesForDivision, subscribe, prefs, savePrefs, ws, t, tasks: ctxTasks, boards: ctxBoards, currentRoomSlug } = useApp();
  const activeRid = currentRoomSlug || syncTasksCacheRoom();
  const isDefaultRoom = activeRid === DEFAULT_ROOM_SLUG;
  const [params, setParams] = useSearchParams();
  const [boards, setBoards] = useState(() => {
    syncTasksCacheRoom();
    if (Array.isArray(ctxBoards) && (ctxBoards.length > 0 || !isDefaultRoom)) {
      GLOBAL_BOARDS_CACHE = ctxBoards;
      return ctxBoards;
    }
    if (Array.isArray(GLOBAL_BOARDS_CACHE) && (GLOBAL_BOARDS_CACHE.length > 0 || !isDefaultRoom)) {
      return GLOBAL_BOARDS_CACHE;
    }
    try {
      const cached = localStorage.getItem(roomStorageKey("circle_boards_cache", activeRid));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          const hasCanonicalSales = parsed.some(
            (b) => b && (b.id === "board_sales_pipeline" || b.system_key === "sales_pipeline")
          );
          const clean = parsed
            .filter((b) => b && b.id !== "brd_1" && !(hasCanonicalSales && b.id === "brd_div_sales"))
            .map((b) => ({ ...b, is_accessible: b.is_accessible ?? true }));
          if (clean.length > 0 || !isDefaultRoom) {
            GLOBAL_BOARDS_CACHE = clean;
            return clean;
          }
        }
      }
    } catch {}
    return isDefaultRoom ? DEFAULT_BOARDS : [];
  });
  const [boardId, setBoardId] = useState(() => {
    const fromUrl = params.get("board");
    if (fromUrl) return fromUrl === "brd_div_sales" ? "board_sales_pipeline" : fromUrl;
    if (params.get("assignee")) return "";
    if (projectId) {
      const projBoard = Array.isArray(boards) ? boards.find((b) => b?.project_id === projectId) : null;
      return projBoard?.id || "";
    }
    const ownBoard = findDepartmentBoard(boards, me?.department);
    if (ownBoard?.id) return ownBoard.id;
    if (!me?.department && Array.isArray(boards) && boards.length > 0) {
      return pickDefaultBoardId(boards, me, projectId);
    }
    return "";
  });
  const [editBoard, setEditBoard] = useState(null);
  const [boardMenuOpen, setBoardMenuOpen] = useState(false);
  const [managingMembersBoard, setManagingMembersBoard] = useState(null);

  const canEditBoardItem = useCallback((b) => {
    if (!b?.id) return false;
    const isOfficialDiv = isPrimaryOfficialBoard(b);
    const lvl = String(me?.org_level || "").trim().toLowerCase();
    const isDeptLeader =
      ["c level", "direktur", "manager", "lead"].includes(lvl) &&
      String(me?.department || "").trim().toLowerCase() === String(b.department || "").trim().toLowerCase();
    if (isOfficialDiv) {
      return Boolean(isAdmin || isManager || isDeptLeader);
    }
    return Boolean(isBoardCollaborative(b) || isAdmin || isManager || isDeptLeader || b.created_by === me?.user_id);
  }, [isAdmin, isManager, me?.org_level, me?.department, me?.user_id]);
  const [tasks, setTasks] = useState(() => {
    syncTasksCacheRoom();
    if (Array.isArray(ctxTasks) && (ctxTasks.length > 0 || !isDefaultRoom)) {
      GLOBAL_TASKS_CACHE = ctxTasks;
      return ctxTasks;
    }
    if (GLOBAL_TASKS_CACHE && Array.isArray(GLOBAL_TASKS_CACHE) && (GLOBAL_TASKS_CACHE.length > 0 || !isDefaultRoom)) {
      return GLOBAL_TASKS_CACHE;
    }
    try {
      const cached =
        localStorage.getItem(roomStorageKey("circle_tasks_cache", activeRid)) ||
        localStorage.getItem(roomStorageKey("circle_cache_tasks", activeRid));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && (parsed.length > 0 || !isDefaultRoom)) {
          const normalized = parsed.map((item) => enforceTaskApprovalInvariant(item));
          GLOBAL_TASKS_CACHE = normalized;
          return normalized;
        }
      }
    } catch {}
    return Array.isArray(ctxTasks) ? ctxTasks : (isDefaultRoom ? INITIAL_TASKS : []);
  });
  const [loading] = useState(false);
  const [importModal, setImportModal] = useState(null); // null | "csv" | "json"
  const [allImportBoards, setAllImportBoards] = useState(() => GLOBAL_ALL_BOARDS_CACHE || GLOBAL_BOARDS_CACHE || (isDefaultRoom ? DEFAULT_BOARDS : []));
  const [importTargetBoardId, setImportTargetBoardId] = useState("");
  const [overrideImportBoard, setOverrideImportBoard] = useState(true);
  const jsonInputRef = useRef(null);
  const csvInputRef = useRef(null);

  const isSuperAdmin = me?.role === "super_admin";
  const openImportModal = (type) => {
    if (!isSuperAdmin) return toast.error(t("tasks_import_only_admin", "Hanya Super Admin yang dapat mengimpor tugas."));
    setImportTargetBoardId(boardId || boards.find((b) => b.department?.toLowerCase() === me?.department?.toLowerCase())?.id || allImportBoards[0]?.id || "");
    setOverrideImportBoard(true);
    setImportModal(type);
  };

  const importCSVTasks = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsedItems = parseCSV(text);
      if (!parsedItems.length) {
        return toast.error(t("tasks_import_csv_empty", "File CSV tidak berisi data tugas yang valid. Pastikan header memiliki kolom Title/Judul."));
      }
      const targetBoard = allImportBoards.find((b) => b.id === importTargetBoardId) || boards.find((b) => b.id === importTargetBoardId);
      const { data } = await api.post("/tasks/import-csv", {
        items: parsedItems,
        board_id: importTargetBoardId || boardId || undefined,
        department: targetBoard?.department || undefined,
        override_board: Boolean(importTargetBoardId && overrideImportBoard)
      });
      setImportModal(null);
      toast.success(`Berhasil mengimpor ${data.count || parsedItems.length} kartu tugas ke ${targetBoard?.name || "Board tujuan"}!`);
      if (importTargetBoardId && boards.some((b) => b.id === importTargetBoardId) && importTargetBoardId !== boardId) {
        setBoardId(importTargetBoardId);
        params.set("board", importTargetBoardId);
        setParams(params);
      }
      loadBoards();
      load();
    } catch (err) {
      toast.error(errMsg(err, t("tasks_import_csv_err", "Gagal mengimpor file CSV")));
    } finally {
      e.target.value = "";
    }
  };

  const importJSONTasks = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const items = Array.isArray(parsed) ? parsed : (parsed.items || parsed.tasks || [parsed]);
      const targetBoard = allImportBoards.find((b) => b.id === importTargetBoardId) || boards.find((b) => b.id === importTargetBoardId);
      const { data } = await api.post("/tasks/import", {
        items,
        board_id: importTargetBoardId || boardId || undefined,
        department: targetBoard?.department || undefined,
        override_board: Boolean(importTargetBoardId && overrideImportBoard)
      });
      setImportModal(null);
      toast.success(`Berhasil mengimpor ${data.count || items.length} kartu tugas ke ${targetBoard?.name || "Board tujuan"}!`);
      if (importTargetBoardId && boards.some((b) => b.id === importTargetBoardId) && importTargetBoardId !== boardId) {
        setBoardId(importTargetBoardId);
        params.set("board", importTargetBoardId);
        setParams(params);
      }
      loadBoards();
      load();
    } catch (err) {
      toast.error(errMsg(err, t("tasks_import_json_err", "Gagal mengimpor file JSON")));
    } finally {
      e.target.value = "";
    }
  };

  const [projects, setProjects] = useState(() => {
    try {
      const uid = me?.user_id;
      const saved = uid ? localStorage.getItem(roomStorageKey(`circle_projects_cache_${uid}`)) : null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const map = Object.fromEntries(parsed.map((p) => [p.id, p]));
          GLOBAL_PROJECTS_CACHE = map;
          return map;
        }
      }
    } catch {}
    return {};
  });
  const [saved, setSaved] = useState(params.get("view") || "all");
  const [view, setView] = useState(params.get("timeline") ? "timeline" : params.get("kanban") ? "board" : prefs.task_view || "board");
  const [f, setF] = useState({ q: "", label: params.get("label") || "", assignee_id: params.get("assignee") || "", priority: "", department: "", item_type: "" });
  const [debouncedQ, setDebouncedQ] = useState("");
  const [groupBy, setGroupBy] = useState("none");
  const [selected, setSelected] = useState([]);
  const [create, setCreate] = useState(null);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    const clean = String(f.q || "").trim();
    if (!clean) {
      setDebouncedQ("");
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedQ(f.q), 140);
    return () => clearTimeout(timer);
  }, [f.q]);
  const [reportMode, setReportMode] = useState("checkpoint");
  const currentPeriod = useMemo(() => getCurrentWibPeriod(), []);
  const [reportYear, setReportYear] = useState(() => getCurrentWibPeriod().year);
  const [reportMonth, setReportMonth] = useState(() => getCurrentWibPeriod().month);
  const [archivedTasks, setArchivedTasks] = useState(() => (projectId ? [] : readArchivedTasksCache()));
  const [archivedLoading, setArchivedLoading] = useState(false);
  const archivedLoadSeqRef = useRef(0);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const handlePrint = () => {
    if (!tryNativePrint()) {
      setPrintPreviewOpen(true);
    }
  };
  const openId = params.get("task") || params.get("id");
  const isArchiveMode = view === "archive" || saved === "archived";
  const isListReportMode = view === "list" && !isArchiveMode;
  const query = useCallback(() => ({
    view: saved,
    ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)),
    ...(projectId ? { project_id: projectId } : {}),
    ...(boardId ? { board_id: boardId } : {}),
    ...(isListReportMode ? { include_archived: "true", report_year: reportYear, report_month: reportMonth } : {})
  }), [saved, f, projectId, boardId, isListReportMode, reportYear, reportMonth]);
  useEffect(() => {
    if (Array.isArray(ctxBoards) && (ctxBoards.length > 0 || !isDefaultRoom || hasCompletedInitialHydrate())) {
      GLOBAL_BOARDS_CACHE = ctxBoards;
      setBoards(ctxBoards);
    }
  }, [ctxBoards, isDefaultRoom]);
  const loadBoards = useCallback(() => {
    if (isSuperAdmin) {
      api.get("/boards", { params: { all: "1" } }).then((r) => {
        if (Array.isArray(r.data)) {
          GLOBAL_ALL_BOARDS_CACHE = r.data;
          setAllImportBoards(r.data);
        }
      }).catch(() => {});
    }
    return api.get("/boards").then((r) => {
      if (Array.isArray(r.data)) {
        GLOBAL_BOARDS_CACHE = r.data;
        setBoards(r.data);
        scheduleJsonStorageWrite(roomStorageKey("circle_boards_cache"), r.data);
      }
    }).catch(() => {});
  }, [isSuperAdmin]);
  useEffect(() => {
    if (!Array.isArray(ctxBoards) || (ctxBoards.length === 0 && isDefaultRoom) || (isSuperAdmin && !GLOBAL_ALL_BOARDS_CACHE)) {
      loadBoards();
    }
  }, [loadBoards, ctxBoards, isSuperAdmin, isDefaultRoom]);
  useEffect(() => subscribe((e) => {
    if (e.type === "boards:changed" || e.type === "groups:changed" || e.type === "workspace:updated" || e.type === "org:changed") {
      loadBoards();
    }
  }), [subscribe, loadBoards]);
  const didAutoSelectBoardRef = useRef(Boolean(boardId));
  const loadSeqRef = useRef(0);
  const urlAssigneeParam = params.get("assignee") || "";
  const urlBoardParam = params.get("board") || "";
  const urlKanbanParam = params.get("kanban") || "";
  const urlTimelineParam = params.get("timeline") || "";
  const urlBottleneckParam = params.get("bottleneck") || "";
  const urlViewParam = params.get("view") || "";

  useEffect(() => {
    setF((prev) => (prev.assignee_id === urlAssigneeParam ? prev : { ...prev, assignee_id: urlAssigneeParam }));
    if (urlAssigneeParam && !urlBoardParam) {
      didAutoSelectBoardRef.current = true;
      setBoardId("");
    }
    if (urlBoardParam) {
      didAutoSelectBoardRef.current = true;
      setBoardId(urlBoardParam);
    }
    if (urlTimelineParam) {
      setView("timeline");
    } else if (urlKanbanParam) {
      setView("board");
    }
    if (urlViewParam === "archive" || urlViewParam === "archived") {
      setView("archive");
      setSaved("archived");
    }
  }, [urlAssigneeParam, urlBoardParam, urlKanbanParam, urlTimelineParam, urlViewParam]);

  const isTaskAssignedToMe = useCallback((t, uid) => {
    if (!t || !uid) return false;
    if (t.assignee_id === uid) return true;
    if (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(uid)) return true;
    if (Array.isArray(t.collaborator_ids) && t.collaborator_ids.includes(uid)) return true;
    if (Array.isArray(t.checkpoints) && t.checkpoints.some((c) => c && c.assignee_id === uid)) return true;
    return false;
  }, []);

  const { boardById, boardByProjectId, accessibleBoardIdSet } = useMemo(() => {
    const byId = new Map();
    const byProject = new Map();
    const accSet = new Set();
    for (let i = 0; i < boards.length; i += 1) {
      const b = boards[i];
      if (!b?.id) continue;
      byId.set(b.id, b);
      if (b.project_id && !byProject.has(b.project_id)) byProject.set(b.project_id, b);
      if (b.is_accessible) accSet.add(b.id);
    }
    return { boardById: byId, boardByProjectId: byProject, accessibleBoardIdSet: accSet };
  }, [boards]);

  const shouldShowTask = useCallback((t) => {
    if (!t || !t.id) return false;
    const isArchive = view === "archive" || saved === "archived";
    const includeArchivedInList = view === "list" && !isArchive;
    if (isArchive) {
      if (!t.archived) return false;
    } else {
      if (!includeArchivedInList && t.archived) return false;
      if (saved === "active" && (t.archived || t.status === "done")) return false;
      if (saved === "completed" && t.status !== "done" && !t.archived) return false;
      if ((saved === "my" || saved === "assigned") && !isTaskAssignedToMe(t, me?.user_id)) return false;
      if (saved === "requested" && t.created_by !== me?.user_id && !(Array.isArray(t.requestor_ids) && t.requestor_ids.includes(me?.user_id))) return false;
      if (saved === "today") {
        const todayStr = new Date().toISOString().slice(0, 10);
        if (!t.deadline || String(t.deadline).slice(0, 10) !== todayStr) return false;
      }
      if (saved === "overdue") {
        if (t.archived || t.status === "done" || !t.deadline || new Date(t.deadline) >= new Date()) return false;
      }
    }
    if (projectId) {
      const linkedBoard = boardByProjectId.get(projectId);
      if (t.project_id !== projectId && (!linkedBoard || t.board_id !== linkedBoard.id)) return false;
    }
    if (boardId) {
      if (t.board_id !== boardId) {
        const selectedBoard = boardById.get(boardId);
        const matchesProjectBoardFallback = Boolean(
          projectId &&
          selectedBoard &&
          selectedBoard.project_id === projectId &&
          t.project_id === projectId &&
          !t.board_id
        );
        const isSelectedPrimaryOfficial = isPrimaryOfficialBoard(selectedBoard);
        const taskBoard = t.board_id ? boardById.get(t.board_id) : null;
        const belongsToSiblingSubBoard = Boolean(
          taskBoard &&
          !isBoardCollaborative(taskBoard) &&
          String(taskBoard.department || "").trim().toLowerCase() === String(selectedBoard?.department || "").trim().toLowerCase()
        );
        const userDept = String(me?.department || "").trim().toLowerCase();
        const boardDept = String(selectedBoard?.department || "").trim().toLowerCase();
        const isOwnDivBoard = Boolean(isSelectedPrimaryOfficial && userDept && boardDept && userDept === boardDept);
        const canSeeCrossBoard = !isAdmin && isOwnDivBoard && !belongsToSiblingSubBoard && me?.user_id && (
          isTaskAssignedToMe(t, me.user_id) ||
          t.created_by === me.user_id ||
          (Array.isArray(t.requestor_ids) && t.requestor_ids.includes(me.user_id))
        );
        if (!matchesProjectBoardFallback && !canSeeCrossBoard) return false;
      }
    }
    if (f.assignee_id && !isTaskAssignedToMe(t, f.assignee_id)) return false;
    if (f.priority && String(t.priority || "").toLowerCase() !== String(f.priority).toLowerCase()) return false;
    if (f.label && !(t.label_ids || []).includes(f.label)) return false;
    if (f.department && t.department !== f.department) return false;
    if (f.item_type && String(t.item_type || "").toLowerCase() !== String(f.item_type).toLowerCase()) return false;
    if (debouncedQ) {
      const qLower = String(debouncedQ).toLowerCase();
      const hit =
        (t.title || "").toLowerCase().includes(qLower) ||
        (t.description || "").toLowerCase().includes(qLower) ||
        (t.item_type || "").toLowerCase().includes(qLower) ||
        (t.number_str || "").toLowerCase().includes(qLower);
      if (!hit) return false;
    }
    if (!isAdmin && me?.user_id) {
      const involved =
        isTaskAssignedToMe(t, me.user_id) ||
        t.created_by === me.user_id ||
        (Array.isArray(t.requestor_ids) && t.requestor_ids.includes(me.user_id));
      const sameDept = Boolean(
        me.department && t.department &&
        String(me.department).trim().toLowerCase() === String(t.department).trim().toLowerCase()
      );
      const accessibleBoard = accessibleBoardIdSet.has(t.board_id);
      if (!involved && !sameDept && !accessibleBoard) return false;
    }
    return true;
  }, [
    view,
    saved,
    projectId,
    boardId,
    boardById,
    boardByProjectId,
    accessibleBoardIdSet,
    me?.user_id,
    me?.department,
    isAdmin,
    f.assignee_id,
    f.priority,
    f.label,
    f.department,
    f.item_type,
    debouncedQ,
    isTaskAssignedToMe,
  ]);

  useEffect(() => {
    if (didAutoSelectBoardRef.current) return;
    if (params.get("assignee") && !params.get("board")) {
      didAutoSelectBoardRef.current = true;
      return;
    }
    if (boardId || params.get("board")) {
      didAutoSelectBoardRef.current = true;
      return;
    }
    if (!Array.isArray(boards) || boards.length === 0) return;

    const myDivBoard = !projectId ? findDepartmentBoard(boards, me?.department) : null;
    if (myDivBoard?.id) {
      didAutoSelectBoardRef.current = true;
      setBoardId(myDivBoard.id);
      return;
    }
    if (!hasCompletedInitialHydrate() && isDefaultRoom && !projectId) {
      return;
    }
    const defaultId = pickDefaultBoardId(boards, me, projectId);
    if (defaultId) {
      didAutoSelectBoardRef.current = true;
      setBoardId(defaultId);
    }
  }, [boards, me, boardId, params, projectId, isDefaultRoom]);
  const pickBoard = (id) => {
    didAutoSelectBoardRef.current = true;
    setBoardId(id);
    setSelected([]);
    if (id) params.set("board", id);
    else params.delete("board");
    setParams(params);
  };
  const newTask = (extra = {}) => setCreate({ board_id: boardId || "", project_id: projectId || "", ...extra });

  useEffect(() => {
    if (isArchiveMode) return;
    if (Array.isArray(ctxTasks) && (ctxTasks.length > 0 || !isDefaultRoom || hasCompletedInitialHydrate())) {
      GLOBAL_TASKS_CACHE = ctxTasks;
      setTasks(ctxTasks);
    }
  }, [ctxTasks, isArchiveMode, isDefaultRoom]);

  const loadArchived = useCallback((opts = {}) => {
    const seq = ++archivedLoadSeqRef.current;
    if (!opts.silent && (!Array.isArray(GLOBAL_ARCHIVED_TASKS_CACHE) || GLOBAL_ARCHIVED_TASKS_CACHE.length === 0)) {
      setArchivedLoading(true);
    }
    const reqParams = { view: "archived", ...(projectId ? { project_id: projectId } : {}) };
    return api.get("/tasks", { params: reqParams }).then((r) => {
      if (seq !== archivedLoadSeqRef.current) return;
      if (Array.isArray(r.data)) {
        const normalized = r.data.map((t) => enforceTaskApprovalInvariant(t));
        setArchivedTasks(normalized);
        if (!projectId) {
          GLOBAL_ARCHIVED_TASKS_CACHE = normalized;
          scheduleJsonStorageWrite(roomStorageKey("circle_archived_tasks_cache"), normalized);
        }
      }
    }).catch(() => {}).finally(() => {
      if (seq === archivedLoadSeqRef.current) setArchivedLoading(false);
    });
  }, [projectId]);

  const load = useCallback((opts = {}) => {
    const seq = ++loadSeqRef.current;
    const reqParams = opts.archiveOnly
      ? { view: "archived", ...(projectId ? { project_id: projectId } : {}) }
      : (projectId ? { project_id: projectId } : {});
    if (isListReportMode && !opts.archiveOnly) {
      loadArchived();
    }
    return api.get("/tasks", { params: reqParams }).then((r) => {
      if (seq !== loadSeqRef.current) return;
      if (Array.isArray(r.data)) {
        if (r.data.length > 0 || !isDefaultRoom || hasCompletedInitialHydrate()) {
          const normalized = r.data.map((t) => enforceTaskApprovalInvariant(t));
          setTasks(normalized);
          if (!opts.archiveOnly && !projectId) {
            GLOBAL_TASKS_CACHE = normalized;
            scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), normalized);
            scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), normalized);
          }
        }
      }
    }).catch(() => {});
  }, [projectId, isListReportMode, loadArchived, isDefaultRoom]);

  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const archivedTasksRef = useRef(archivedTasks);
  archivedTasksRef.current = archivedTasks;

  const updateTaskLocally = useCallback((taskId, patch) => {
    const existingActive = tasksRef.current.find((t) => t.id === taskId);
    const existingArchived = archivedTasksRef.current.find((t) => t.id === taskId);
    const baseTask = existingActive || existingArchived || (patch?.id ? patch : null);
    const mergedTask = baseTask ? enforceTaskApprovalInvariant({ ...baseTask, ...patch }) : null;

    setTasks((prev) => {
      const exists = prev.some((t) => t.id === taskId);
      let next;
      if (patch && patch.archived === true && !isArchiveMode) {
        if (!exists) return prev;
        next = prev.filter((t) => t.id !== taskId);
      } else if (exists) {
        next = prev.map((t) =>
          t.id === taskId ? enforceTaskApprovalInvariant({ ...t, ...patch }) : t
        );
      } else if (patch && patch.archived === false && !isArchiveMode && mergedTask) {
        next = [mergedTask, ...prev];
      } else {
        return prev;
      }
      if (!isArchiveMode && !projectId) {
        GLOBAL_TASKS_CACHE = next;
        scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
        scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
      }
      return next;
    });

    setArchivedTasks((prev) => {
      const exists = prev.some((t) => t.id === taskId);
      let next;
      if (patch && patch.archived === false) {
        if (!exists) return prev;
        next = prev.filter((t) => t.id !== taskId);
      } else if (exists) {
        next = prev.map((t) =>
          t.id === taskId ? enforceTaskApprovalInvariant({ ...t, ...patch }) : t
        );
      } else if (patch && patch.archived === true && mergedTask) {
        next = [mergedTask, ...prev];
      } else {
        return prev;
      }
      if (!projectId) {
        GLOBAL_ARCHIVED_TASKS_CACHE = next;
        scheduleJsonStorageWrite(roomStorageKey("circle_archived_tasks_cache"), next);
      }
      return next;
    });
  }, [isArchiveMode, projectId]);

  const removeTaskLocally = useCallback((taskId) => {
    if (!taskId) return;
    recordDeletedTaskIds([taskId]);
    setSelected((prev) => prev.filter((id) => id !== taskId));
    setTasks((prev) => {
      const next = prev.filter((t) => t.id !== taskId);
      if (!isArchiveMode && !projectId) {
        GLOBAL_TASKS_CACHE = next;
        scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
        scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
      }
      return next;
    });
    setArchivedTasks((prev) => {
      const next = prev.filter((t) => t.id !== taskId);
      if (!projectId) {
        GLOBAL_ARCHIVED_TASKS_CACHE = next;
        scheduleJsonStorageWrite(roomStorageKey("circle_archived_tasks_cache"), next);
      }
      return next;
    });
  }, [isArchiveMode, projectId]);

  const handleDeleteTask = useCallback(async (taskObj) => {
    if (!taskObj?.id) return false;
    await api.delete(`/tasks/${taskObj.id}`);
    removeTaskLocally(taskObj.id);
    loadBoards();
    return true;
  }, [removeTaskLocally, loadBoards]);

  const upsertTaskImmediately = useCallback((taskObj) => {
    if (!taskObj?.id) return;
    if (taskObj.archived === true && !isArchiveMode) {
      setTasks((prev) => {
        const next = (Array.isArray(prev) ? prev : []).filter((x) => x.id !== taskObj.id);
        if (!projectId) {
          GLOBAL_TASKS_CACHE = next;
          scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
          scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
        }
        return next;
      });
      setArchivedTasks((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const existing = list.find((x) => x.id === taskObj.id);
        const mergedTask = existing
          ? (mergeTasksArrayNonDestructive([existing], [taskObj])[0] || enforceTaskApprovalInvariant(taskObj))
          : enforceTaskApprovalInvariant(taskObj);
        return existing
          ? list.map((x) => (x.id === mergedTask.id ? mergedTask : x))
          : [mergedTask, ...list];
      });
      return;
    }
    if (taskObj.archived === false) {
      setArchivedTasks((prev) => (Array.isArray(prev) ? prev.filter((x) => x.id !== taskObj.id) : prev));
    }
    setTasks((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const existing = list.find((x) => x.id === taskObj.id);
      const mergedTask = existing
        ? (mergeTasksArrayNonDestructive([existing], [taskObj])[0] || enforceTaskApprovalInvariant(taskObj))
        : enforceTaskApprovalInvariant(taskObj);
      const next = existing
        ? list.map((x) => (x.id === mergedTask.id ? mergedTask : x))
        : [mergedTask, ...list];
      if (!isArchiveMode && !projectId) {
        GLOBAL_TASKS_CACHE = next;
        scheduleJsonStorageWrite(roomStorageKey("circle_tasks_cache"), next);
        scheduleJsonStorageWrite(roomStorageKey("circle_cache_tasks"), next);
      }
      return next;
    });
  }, [isArchiveMode, projectId]);

  useEffect(() => {
    if (isArchiveMode) {
      load({ archiveOnly: true });
    } else if (!Array.isArray(ctxTasks) || ctxTasks.length === 0 || projectId) {
      load();
    }
  }, [isArchiveMode, projectId, load]);

  useEffect(() => {
    if (isListReportMode) {
      loadArchived({ silent: archivedTasks.length > 0 });
      return;
    }
    // Prefetch archived tasks silently in the background so switching to List view is instantaneous
    const timer = setTimeout(() => {
      loadArchived({ silent: true });
    }, 150);
    return () => clearTimeout(timer);
  }, [isListReportMode, loadArchived]); // eslint-disable-line

  useEffect(() => {
    if (!me?.user_id) return;
    api.get("/projects").then((r) => {
      if (Array.isArray(r.data)) {
        const map = Object.fromEntries(r.data.map((p) => [p.id, p]));
        GLOBAL_PROJECTS_CACHE = map;
        setProjects(map);
        scheduleJsonStorageWrite(roomStorageKey(`circle_projects_cache_${me.user_id}`), r.data);
      }
    }).catch(() => {});
  }, [me?.user_id]);

  useEffect(() => subscribe((e) => {
    if (e.type === "tasks:deleted" && (e.id || Array.isArray(e.ids))) {
      const delList = e.id ? [e.id] : e.ids;
      recordDeletedTaskIds(delList);
      const delSet = new Set(delList.map(String));
      setTasks((prev) => prev.filter((x) => !delSet.has(String(x.id))));
      setArchivedTasks((prev) => prev.filter((x) => !delSet.has(String(x.id))));
      loadBoards();
      return;
    }
    if (e.type !== "tasks:changed") return;
    if (e.deleted_id || (Array.isArray(e.deleted_ids) && e.deleted_ids.length > 0)) {
      const delList = e.deleted_id ? [e.deleted_id] : e.deleted_ids;
      recordDeletedTaskIds(delList);
      const delSet = new Set(delList.map(String));
      setTasks((prev) => prev.filter((x) => !delSet.has(String(x.id))));
      setArchivedTasks((prev) => prev.filter((x) => !delSet.has(String(x.id))));
      loadBoards();
      return;
    }
    if (e.task?.id) {
      upsertTaskImmediately(e.task);
      return;
    }
    load({ archiveOnly: isArchiveMode });
    if (isListReportMode) loadArchived();
    loadBoards();
  }), [subscribe, load, loadArchived, loadBoards, upsertTaskImmediately, isArchiveMode, isListReportMode]);
  const open = useCallback((id) => {
    if (!id) return;
    setParams((prev) => {
      if (prev.get("task") === id) return prev;
      const next = new URLSearchParams(prev);
      next.set("task", id);
      return next;
    });
  }, [setParams]);
  const close = useCallback(() => {
    setParams((prev) => {
      if (!prev.has("task") && !prev.has("id")) return prev;
      const next = new URLSearchParams(prev);
      next.delete("task");
      next.delete("id");
      return next;
    });
  }, [setParams]);
  const switchView = (v) => {
    if (v !== view) playSound("tab");
    setView(v);
    if (v === "archive") {
      setSaved("archived");
    } else if (saved === "archived") {
      setSaved("all");
    }
    savePrefs({ task_view: v }).catch(() => {});
  };
  const listPeriodLabel = useMemo(() => {
    if (!isListReportMode) return "";
    if (reportMonth === "all") return `${t("tasks_period_all_months", "Semua Bulan")} ${reportYear}`;
    return `${REPORT_MONTH_NAMES[reportMonth] || reportMonth} ${reportYear}`;
  }, [isListReportMode, reportMonth, reportYear, t]);

  const listPeriodSlug = useMemo(() => {
    if (!isListReportMode) return "";
    return reportMonth === "all" ? reportYear : `${reportYear}-${reportMonth}`;
  }, [isListReportMode, reportMonth, reportYear]);

  const exp = async (format, ids) => {
    if (!isSuperAdmin) return toast.error(t("tasks_export_only_admin", "Hanya Super Admin yang dapat mengekspor tugas."));
    try {
      const fileName = listPeriodSlug ? `asli-tasks-${listPeriodSlug}.${format}` : `asli-tasks.${format}`;
      const res = await downloadFrom("/tasks/export", { ...query(), format, ...(ids ? { ids: ids.join(",") } : {}) }, fileName);
      const count = res.headers["x-record-count"];
      toast.success(count ? `Berhasil mengekspor ${count} tugas` : "Ekspor tugas berhasil");
    } catch (e) { toast.error(errMsg(e, t("tasks_export_err", "Ekspor gagal"))); }
  };
  const bulk = async (patch) => { try { const { data } = await api.post("/tasks/bulk", { ids: selected, patch }); toast.success(`${data.updated} tugas diperbarui`); setSelected([]); load(); } catch (e) { toast.error(errMsg(e)); } };
  const depts = useMemo(() => {
    const wsDivs = Array.isArray(ws?.divisions)
      ? ws.divisions.map((d) => String(d || "").trim()).filter(Boolean)
      : [];
    if (wsDivs.length > 0) return Array.from(new Set(wsDivs));
    return [...new Set(users.map((u) => String(u.department || "").trim()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "id", { sensitivity: "base" })
    );
  }, [ws?.divisions, users]);

  const listCombinedTasks = useMemo(() => {
    if (!isListReportMode) return tasks;
    const byId = new Map();
    (Array.isArray(archivedTasks) ? archivedTasks : []).forEach((item) => {
      if (item?.id) byId.set(item.id, item);
    });
    (Array.isArray(tasks) ? tasks : []).forEach((item) => {
      if (item?.id) byId.set(item.id, item);
    });
    return Array.from(byId.values());
  }, [isListReportMode, tasks, archivedTasks]);

  const listBaseWithPeriod = useMemo(() => {
    if (!isListReportMode) return [];
    return listCombinedTasks
      .filter(shouldShowTask)
      .map((taskItem) => ({ task: taskItem, ym: resolveTaskReportYearMonth(taskItem) }));
  }, [isListReportMode, listCombinedTasks, shouldShowTask]);

  const { availableReportYears, yearCounts, monthCounts } = useMemo(() => {
    const yearsSet = new Set([currentPeriod.year, String(Number(currentPeriod.year) - 1)]);
    const yCounts = {};
    const mCounts = {};
    for (let i = 0; i < listBaseWithPeriod.length; i += 1) {
      const ym = listBaseWithPeriod[i].ym;
      if (!ym) continue;
      yearsSet.add(ym.year);
      yCounts[ym.year] = (yCounts[ym.year] || 0) + 1;
      if (ym.year === reportYear) {
        mCounts[ym.month] = (mCounts[ym.month] || 0) + 1;
      }
    }
    const sortedYears = Array.from(yearsSet).sort((a, b) => Number(b) - Number(a));
    return { availableReportYears: sortedYears, yearCounts: yCounts, monthCounts: mCounts };
  }, [listBaseWithPeriod, currentPeriod.year, reportYear]);

  const visibleTasks = useMemo(() => {
    if (!isListReportMode) return tasks.filter(shouldShowTask);
    const out = [];
    for (let i = 0; i < listBaseWithPeriod.length; i += 1) {
      const { task: taskItem, ym } = listBaseWithPeriod[i];
      if (!ym) continue;
      if (reportYear && reportYear !== "all" && ym.year !== reportYear) continue;
      if (reportMonth && reportMonth !== "all" && ym.month !== reportMonth) continue;
      out.push(taskItem);
    }
    return out;
  }, [isListReportMode, tasks, listBaseWithPeriod, shouldShowTask, reportYear, reportMonth]);

  const listColumnMenuCols = useMemo(() => {
    if (view !== "list") return [];
    const standardKeys = new Set(COLS.map((c) => c[0].toLowerCase()));
    const standardNames = new Set(COLS.map((c) => c[1].toLowerCase()));
    const customCols = (ws.task_fields || [])
      .filter((field) => {
        const k = (field.key || field.name || "").toLowerCase();
        const n = (field.name || "").toLowerCase();
        return n !== "estimate" && !standardKeys.has(k) && !standardNames.has(n);
      })
      .map((field) => [field.key || field.name, field.name, 10]);

    const rawCols = [...COLS, ...customCols];
    const seen = new Set();
    const allCols = rawCols.filter(([k]) => {
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    const targetPrefix = ["requestor_id", "assignee_id", "label_ids", "item_type", "title", "priority", "link_url", "status"];
    const order = prefs.task_sheet?.order;
    const isOutdatedOrder =
      !order ||
      order.includes("deadline_compliance") ||
      order.indexOf("link_url") > order.indexOf("status") ||
      order.indexOf("priority") > order.indexOf("link_url") ||
      order.filter((x) => x === "priority").length > 1;

    const effectiveOrder = isOutdatedOrder ? targetPrefix : order;
    return [
      ...(effectiveOrder || []).map((k) => allCols.find((c) => c[0] === k)).filter(Boolean),
      ...allCols.filter((c) => !(effectiveOrder || []).includes(c[0]))
    ];
  }, [view, ws?.task_fields, prefs.task_sheet?.order]);

  const handleReportMonthChange = useCallback((m) => {
    setReportMonth(m);
    setSelected([]);
  }, []);

  const handleReportYearChange = useCallback((y) => {
    setReportYear(y);
    setSelected([]);
  }, []);

  const handleResetToCurrentPeriod = useCallback(() => {
    setReportYear(currentPeriod.year);
    setReportMonth(currentPeriod.month);
    setSelected([]);
  }, [currentPeriod.year, currentPeriod.month]);

  const isCurrentPeriod = reportYear === currentPeriod.year && reportMonth === currentPeriod.month;

  const active = Object.values(f).filter(Boolean).length;
  const activeMoreView = MORE_SAVED_VIEWS.find(([k]) => k === saved);
  const filteredAssigneeUser = f.assignee_id ? userMap?.[f.assignee_id] : null;

  const activeBoardObj = useMemo(() => boards.find((b) => b.id === boardId), [boards, boardId]);
  const activeBoardName = activeBoardObj?.name || (projectId ? t("tasks_project_board", "Board Proyek") : t("tasks_board_fallback", "Board Tugas"));
  const activeDivisionName = activeBoardObj?.department || me?.department || "";
  const liveBoardTaskCounts = useMemo(() => {
    const source = isArchiveMode
      ? (Array.isArray(ctxTasks) ? ctxTasks : [])
      : (Array.isArray(tasks) && tasks.length > 0 ? tasks : Array.isArray(ctxTasks) ? ctxTasks : []);
    if (!Array.isArray(source) || !Array.isArray(boards)) return null;
    if (source.length === 0 && !hasCompletedInitialHydrate()) return null;

    const boardCounts = new Map();
    const fallbackDeptCounts = new Map();
    for (let i = 0; i < source.length; i += 1) {
      const item = source[i];
      if (!item || item.archived) continue;
      if (projectId && item.project_id !== projectId) continue;
      if (item.board_id) {
        boardCounts.set(item.board_id, (boardCounts.get(item.board_id) || 0) + 1);
      } else {
        const tDept = String(item.department || "").trim().toLowerCase();
        if (tDept) {
          fallbackDeptCounts.set(tDept, (fallbackDeptCounts.get(tDept) || 0) + 1);
        }
      }
    }

    const counts = new Map();
    for (let i = 0; i < boards.length; i += 1) {
      const b = boards[i];
      if (!b?.id) continue;
      let total = boardCounts.get(b.id) || 0;
      if (isPrimaryOfficialBoard(b) && !isBoardCollaborative(b)) {
        const bDept = String(b.department || "").trim().toLowerCase();
        if (bDept) total += fallbackDeptCounts.get(bDept) || 0;
      }
      counts.set(b.id, total);
    }
    return counts;
  }, [isArchiveMode, tasks, ctxTasks, boards, projectId]);

  const getBoardTaskCount = useCallback(
    (b) => {
      if (!b?.id) return 0;
      if (liveBoardTaskCounts && liveBoardTaskCounts.has(b.id)) {
        return liveBoardTaskCounts.get(b.id);
      }
      return b.task_count || 0;
    },
    [liveBoardTaskCounts]
  );

  const activeStatuses = useMemo(
    () => (getStatusesForDivision ? getStatusesForDivision(activeDivisionName) : statuses),
    [getStatusesForDivision, activeDivisionName, statuses]
  );
  const activeTaskObj = useMemo(() => {
    if (!openId) return null;
    const pool = isListReportMode ? listCombinedTasks : tasks;
    return pool.find((x) => x.id === openId) || null;
  }, [openId, isListReportMode, listCombinedTasks, tasks]);
  const handleInviteBoard = useCallback(() => {
    if (activeBoardObj) setManagingMembersBoard(activeBoardObj);
    else if (boards.length > 0) setManagingMembersBoard(boards[0]);
  }, [activeBoardObj, boards]);
  const handleNewFromBoard = useCallback((status) => {
    setCreate({ board_id: boardId || "", project_id: projectId || "", status });
  }, [boardId, projectId]);
  const handleDetailChanged = useCallback((updatedT) => {
    if (updatedT?.id) {
      upsertTaskImmediately(updatedT);
    } else {
      load();
    }
  }, [upsertTaskImmediately, load]);

  const setAssigneeFilter = (val) => {
    setF((prev) => ({ ...prev, assignee_id: val }));
    const nextParams = new URLSearchParams(params);
    if (val) nextParams.set("assignee", val);
    else nextParams.delete("assignee");
    setParams(nextParams, { replace: true });
    if (!val && !boardId) {
      const fallbackId = pickDefaultBoardId(boards, me, projectId);
      if (fallbackId) setBoardId(fallbackId);
    }
  };

  return (
    <div className="w-full min-w-0">
      {isSuperAdmin && (
        <>
          <input type="file" ref={jsonInputRef} onChange={importJSONTasks} accept=".json,application/json" hidden className="hidden" />
          <input type="file" ref={csvInputRef} onChange={importCSVTasks} accept=".csv,text/csv" hidden className="hidden" />
        </>
      )}

      {/* Print-only executive header */}
      <div className="hidden print:block border-b-2 border-slate-800 pb-3 mb-4">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
              {(ws?.brand_name || ws?.name) ? `${String(ws.brand_name || ws.name).toUpperCase()} · LAPORAN TUGAS` : t("tasks_print_report_eyebrow", "WORKSPACE · LAPORAN TUGAS")}
            </p>
            <h1 className="text-2xl font-extrabold text-slate-900">
              {t("tasks_print_report_title", "Laporan Tugas")} — {activeBoardName}{listPeriodLabel ? ` (${listPeriodLabel})` : ""}
            </h1>
          </div>
          <div className="text-right text-xs text-slate-600">
            {listPeriodLabel && (
              <p>{t("tasks_period_label", "Periode:")} <b>{listPeriodLabel}</b></p>
            )}
            <p>{t("tasks_print_view_label", "Tampilan:")} <b className="capitalize">{view}</b> · {t("tasks_print_total_label", "Total:")} <b>{visibleTasks.length} {t("tasks_tasks_unit", "tugas")}</b></p>
            <p>{t("tasks_print_printed_label", "Dicetak:")} {fmtDate(new Date().toISOString(), "d MMM yyyy HH:mm")}</p>
          </div>
        </div>
      </div>

      {/* 1. Header with Compact Action Group */}
      {!compactHeader && (
        <div className="print:hidden">
          <PageHeader
            icon={CheckSquare}
            title={t("tasks_page_title", "Tugas")}
            subtitle={t("tasks_page_subtitle", "Satu database tugas terpadu untuk tampilan Board, List, Timeline, dan Calendar.")}
            actions={
              <div className="flex w-full lg:w-auto flex-wrap lg:flex-nowrap items-center gap-2 whitespace-nowrap">
                <AccentButton onClick={() => newTask()} className="h-10 flex-1 lg:flex-initial justify-center shrink-0 whitespace-nowrap rounded-full px-4 text-xs sm:text-sm font-semibold shadow-xs" data-testid="new-task-btn">
                  <Plus size={14} />
                  <span>{t("tasks_new_btn", "Tugas Baru")}</span>
                </AccentButton>

                {isSuperAdmin && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="btn-ghost group inline-flex h-10 flex-1 lg:flex-initial justify-center shrink-0 whitespace-nowrap items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-xs transition-colors hover:bg-surface2 focus:outline-none focus:border-brand cursor-pointer"
                        data-testid="export-menu-btn"
                      >
                        <Download size={14} className="text-sub" />
                        <span>{t("tasks_export_import", "Ekspor / Impor")}</span>
                        <ChevronDown size={14} className="text-sub opacity-75 shrink-0 transition-transform duration-150 ease-out group-data-[state=open]:rotate-180" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="bg-surface min-w-[220px]" align="end">
                      <DropdownMenuItem onClick={() => exp("csv")} data-testid="export-csv-btn">
                        <Download size={13} className="mr-2" /> {t("tasks_export_csv", "Ekspor CSV")}
                      </DropdownMenuItem>
                      {selected.length > 0 && (
                        <DropdownMenuItem onClick={() => exp("csv", selected)} data-testid="export-selected-btn">
                          <Download size={13} className="mr-2" /> {t("tasks_export_selected_prefix", "Ekspor")} {selected.length} {t("tasks_selected_suffix", "terpilih")}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => exp("json")} data-testid="export-json-btn">
                        <Download size={13} className="mr-2" /> {t("tasks_export_json", "Ekspor JSON")}
                      </DropdownMenuItem>
                      <div className="my-1 border-t opacity-50" />
                      <DropdownMenuItem onClick={() => openImportModal("csv")} data-testid="import-csv-btn">
                        <FileSpreadsheet size={13} className="mr-2 text-emerald-600 dark:text-emerald-400" /> {t("tasks_import_csv", "Impor File CSV")}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openImportModal("json")} data-testid="import-json-btn">
                        <Upload size={13} className="mr-2 text-blue-600 dark:text-blue-400" /> {t("tasks_import_json", "Impor File JSON")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}

                <button
                  type="button"
                  onClick={handlePrint}
                  className="btn-ghost inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-sub shadow-xs transition-colors duration-120 hover:bg-surface2 hover:text-ink cursor-pointer"
                  title={t("tasks_print_title", "Cetak / Simpan PDF langsung tampilan ini")}
                  aria-label={t("tasks_print", "Cetak / PDF")}
                  data-testid="print-tasks-btn"
                >
                  <Printer size={16} className="shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => switchView("archive")}
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-xs transition-colors duration-120 cursor-pointer ${
                    view === "archive" || saved === "archived"
                      ? "btn-accent bg-brand text-white"
                      : "btn-ghost border border-border bg-surface text-sub hover:text-ink hover:bg-surface2"
                  }`}
                  title={t("tasks_archive", "Arsip")}
                  aria-label={t("tasks_archive", "Arsip")}
                  data-testid="archive-header-btn"
                >
                  <Archive size={15} />
                </button>

                {expandContainerRef && expandStorageKey && (
                  <IsolatedExpandWidthButton containerRef={expandContainerRef} storageKey={expandStorageKey} />
                )}
              </div>
            }
          />
        </div>
      )}

      <div className="w-full min-w-0 space-y-4">

      {compactHeader && (
        <div className="mb-2 flex flex-wrap lg:flex-nowrap items-center justify-end gap-2 print:hidden">
          <AccentButton onClick={() => newTask()} className="h-10 flex-1 lg:flex-initial justify-center shrink-0 whitespace-nowrap rounded-full px-4 text-xs sm:text-sm font-semibold" data-testid="new-task-btn">
            <Plus size={14} /> {t("tasks_new_btn", "Tugas Baru")}
          </AccentButton>
          {isSuperAdmin && (
            <>
              <GhostButton onClick={() => openImportModal("csv")} className="h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-xs sm:text-sm font-semibold" data-testid="import-csv-compact-btn">
                <Upload size={14} /> {t("tasks_import_short", "Impor")}
              </GhostButton>
              <GhostButton onClick={() => exp("csv")} className="h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-xs sm:text-sm font-semibold" data-testid="export-csv-btn">
                <Download size={14} /> {t("tasks_export_short", "Ekspor")}
              </GhostButton>
            </>
          )}
          <button
            type="button"
            onClick={handlePrint}
            className="btn-ghost inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-sub shadow-xs transition-colors duration-120 hover:bg-surface2 hover:text-ink cursor-pointer"
            title={t("tasks_print_title", "Cetak / Simpan PDF langsung tampilan ini")}
            aria-label={t("tasks_print", "Cetak / PDF")}
            data-testid="print-tasks-btn"
          >
            <Printer size={16} className="shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => switchView("archive")}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-xs transition-colors duration-120 cursor-pointer ${
              view === "archive" || saved === "archived"
                ? "btn-accent bg-brand text-white"
                : "btn-ghost border border-border bg-surface text-sub hover:text-ink hover:bg-surface2"
            }`}
            title={t("tasks_archive", "Arsip")}
            aria-label={t("tasks_archive", "Arsip")}
            data-testid="archive-header-btn"
          >
            <Archive size={15} />
          </button>
        </div>
      )}

      {editBoard && (
        <BoardDialog
          board={editBoard}
          onClose={() => setEditBoard(null)}
          onSaved={(b) => {
            loadBoards();
            load();
            api.get("/projects").then((r) => {
              if (Array.isArray(r.data)) {
                const map = Object.fromEntries(r.data.map((p) => [p.id, p]));
                GLOBAL_PROJECTS_CACHE = map;
                setProjects(map);
                if (me?.user_id) {
                  scheduleJsonStorageWrite(roomStorageKey(`circle_projects_cache_${me.user_id}`), r.data);
                }
              }
            }).catch(() => {});
            if (b?.id && !editBoard?.id) {
              pickBoard(b.id);
            } else if (!b && editBoard.id === boardId) {
              const remaining = boards.filter((x) => x.id !== editBoard.id);
              pickBoard(pickDefaultBoardId(remaining, me, projectId));
            }
          }}
        />
      )}

      {managingMembersBoard && (
        <BoardMembersModal
          board={managingMembersBoard}
          boards={boards}
          onSwitchBoard={(nextB) => setManagingMembersBoard(nextB)}
          onClose={() => setManagingMembersBoard(null)}
          onUpdated={() => {
            loadBoards();
            load();
          }}
        />
      )}

      {/* Unified Toolbar: Board Dropdown, Actions, Search, Filter, Columns (Left) + View Switcher (Right) */}
      <div className="flex w-full min-w-0 flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 print:hidden" data-testid="tasks-toolbar">
        {(() => {
          const displayedBoards = projectId
            ? boards.filter((b) => b.project_id === projectId || isBoardCollaborative(b))
            : boards;
          const currentBoard = displayedBoards.find((b) => b.id === boardId) || boards.find((b) => b.id === boardId);
          const divisionBoards = displayedBoards
            .filter((b) => !isBoardCollaborative(b))
            .sort((a, b) => {
              const deptA = String(a?.department || a?.name || "").trim().toLowerCase();
              const deptB = String(b?.department || b?.name || "").trim().toLowerCase();
              if (deptA !== deptB) return deptA.localeCompare(deptB, "id");
              const pA = isPrimaryOfficialBoard(a) ? 0 : 1;
              const pB = isPrimaryOfficialBoard(b) ? 0 : 1;
              if (pA !== pB) return pA - pB;
              return String(a?.name || "").localeCompare(String(b?.name || ""), "id");
            });
          const projectBoards = displayedBoards.filter((b) => isBoardCollaborative(b));
          const fallbackBoardLabel = projectId
            ? t("tasks_project_board", "Board Proyek")
            : filteredAssigneeUser
            ? `${t("tasks_assignee_prefix", "Tugas")} ${filteredAssigneeUser.name?.split(" ")[0] || ""}`.trim()
            : t("tasks_pick_board", "Pilih Board");
          const currentLabel = currentBoard ? `${currentBoard.name} · ${getBoardTaskCount(currentBoard)}` : fallbackBoardLabel;

          const renderBoardOption = (b, isProjectBoard = false) => {
            const selected = boardId === b.id;
            const editable = canEditBoardItem(b);
            const isSubDivBoard = !isProjectBoard && !isPrimaryOfficialBoard(b) && b.department;
            const showDeptTag =
              isSubDivBoard &&
              !String(b.name || "").toLowerCase().includes(String(b.department || "").toLowerCase());
            return (
              <div
                key={b.id}
                className={`group/row flex items-center gap-1 rounded-xl transition-colors duration-75 ${
                  selected
                    ? "bg-brand/10 text-brand font-semibold hover:bg-brand/15"
                    : "text-ink font-medium hover:bg-surface2"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    pickBoard(b.id);
                    setBoardMenuOpen(false);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-3 pr-1 text-left text-xs sm:text-sm outline-none cursor-pointer"
                  data-testid={`board-option-${b.id}`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {isSubDivBoard && <span className="mr-1 text-sub/70">↳</span>}
                    {b.name}
                    {showDeptTag ? ` · ${b.department}` : ""}
                    {isProjectBoard ? ` · ${t("board_project_tag", "Proyek")}` : ""} · {getBoardTaskCount(b)}
                  </span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-brand ml-auto" />}
                </button>
                {editable && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setBoardMenuOpen(false);
                      setEditBoard(b);
                    }}
                    className="mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sub hover:bg-surface hover:text-brand transition-colors cursor-pointer"
                    title={`Edit nama board "${b.name}"`}
                    aria-label={`Edit nama board ${b.name}`}
                    data-testid={`board-option-edit-${b.id}`}
                  >
                    <Pencil size={13} />
                  </button>
                )}
              </div>
            );
          };

          return (
            <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto sm:contents">
              <Popover open={boardMenuOpen} onOpenChange={setBoardMenuOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="btn-ghost group inline-flex h-10 flex-1 sm:flex-initial sm:w-44 xl:w-48 shrink-0 min-w-0 max-w-full overflow-hidden items-center justify-between gap-2 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-xs transition-colors duration-100 ease-out hover:bg-surface2 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 cursor-pointer"
                    data-testid="board-dropdown-select"
                  >
                    <span className="truncate">{currentLabel}</span>
                    <ChevronDown className="h-4 w-4 text-sub opacity-75 shrink-0 transition-transform duration-150 ease-out group-data-[state=open]:rotate-180" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  sideOffset={6}
                  className="z-[300] w-64 max-w-[85vw] overflow-hidden rounded-2xl border border-border bg-surface p-1.5 text-ink shadow-xl shadow-slate-900/12 dark:shadow-black/45"
                >
                  <div className="max-h-80 overflow-y-auto overflow-x-hidden overscroll-contain space-y-0.5">
                    {displayedBoards.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-sub">
                        {t("tasks_no_boards_empty", "Belum ada board tersedia")}
                      </p>
                    ) : (
                      <>
                        {divisionBoards.length > 0 && (
                          <>
                            <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-sub">
                              {t("board_group_divisi", "Board Divisi")}
                            </div>
                            {divisionBoards.map((b) => renderBoardOption(b, false))}
                          </>
                        )}

                        {projectBoards.length > 0 && (
                          <>
                            {divisionBoards.length > 0 && <div className="-mx-1 my-1 h-px bg-border/60" />}
                            <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-sub">
                              {t("board_group_proyek", "Proyek / Kolaborasi")}
                            </div>
                            {projectBoards.map((b) => renderBoardOption(b, true))}
                          </>
                        )}
                      </>
                    )}
                  </div>
                </PopoverContent>
              </Popover>

              <GhostButton
                type="button"
                onClick={() => {
                  if (projectId) {
                    setEditBoard({
                      is_collaborative: true,
                      board_type: "collaborative",
                      project_id: projectId,
                      department: "Semua Divisi",
                    });
                    return;
                  }
                  const activeDept =
                    currentBoard && !isBoardCollaborative(currentBoard) && currentBoard.department
                      ? currentBoard.department
                      : me?.department || "";
                  setEditBoard({
                    is_collaborative: activeDept ? false : true,
                    board_type: activeDept ? "department" : "collaborative",
                    project_id: "",
                    department: activeDept || "Semua Divisi",
                  });
                }}
                className="h-10 w-10 shrink-0 rounded-full p-0 text-brand shadow-xs hover:bg-brand/5"
                title={t("board_create_btn_title", "Buat Board Baru (Divisi / Kolaborasi)")}
                aria-label={t("board_create_btn_title", "Buat Board Baru (Divisi / Kolaborasi)")}
                data-testid="create-board-btn"
              >
                <Plus size={16} className="shrink-0" />
              </GhostButton>
            </div>
          );
        })()}

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 min-w-0 sm:flex-1 lg:contents">
          <div className="relative flex h-10 min-w-0 flex-1 lg:flex-initial lg:w-44 xl:w-48 shrink-0 items-center rounded-full border bg-surface px-3 shadow-xs transition-colors duration-120 focus-within:border-brand">
            <Search size={14} className="text-sub mr-1.5 shrink-0" />
            <input
              value={f.q}
              onChange={(e) => setF({ ...f, q: e.target.value })}
              placeholder={t("tasks_search_placeholder", "Cari tugas atau ID...")}
              className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-sub text-ink"
              data-testid="task-search-input"
            />
            {f.q && (
              <button onClick={() => setF({ ...f, q: "" })} className="text-sub hover:text-ink p-1 rounded-full shrink-0" aria-label={t("tasks_clear_search_label", "Hapus pencarian")}>
                <X size={13} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              playSound("click");
              setShowFilters(!showFilters);
            }}
            className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors duration-120 shadow-xs cursor-pointer ${
              showFilters || active > 0
                ? "btn-accent bg-brand text-white border-transparent"
                : "btn-ghost bg-surface text-sub hover:text-ink hover:bg-surface2"
            }`}
            title={t("tasks_filter", "Filter")}
            aria-label={t("tasks_filter", "Filter")}
            data-testid="mobile-filters-btn"
          >
            <SlidersHorizontal size={15} className="shrink-0" />
            {active > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-surface px-1 text-[10px] font-extrabold text-brand border border-brand/30 dark:border-brand/50 shadow-xs">
                {active}
              </span>
            )}
          </button>

          <GhostButton
            type="button"
            onClick={() => {
              const currentBoard = boards.find((b) => b.id === boardId);
              const displayedBoards = projectId
                ? boards.filter((b) => b.project_id === projectId || isBoardCollaborative(b))
                : boards;
              const target =
                currentBoard ||
                displayedBoards.find(
                  (b) =>
                    b.department &&
                    me?.department &&
                    b.department.toLowerCase() === me.department.toLowerCase()
                ) ||
                displayedBoards[0] ||
                boards[0];
              if (target) setManagingMembersBoard(target);
            }}
            className="h-10 shrink-0 whitespace-nowrap gap-1 sm:gap-1.5 rounded-full px-2.5 sm:px-3.5 text-xs font-semibold text-ink shadow-xs"
            title={t("board_members_btn_title", "Invite anggota ke Board atau Group Chat")}
            data-testid="board-manage-members-btn"
          >
            <Plus size={14} className="text-brand shrink-0" />
            <span>Invite</span>
          </GhostButton>

          {view === "list" && (
            <ColumnMenu cols={listColumnMenuCols} cfg={prefs.task_sheet || { hidden: DEFAULT_HIDDEN }} save={(c) => savePrefs({ task_sheet: c })} />
          )}
        </div>

        {/* Display Modes (Board, List, Timeline, Calendar) on Right */}
        <div className="grid grid-cols-4 lg:inline-flex h-10 w-full lg:w-auto items-center gap-0.5 rounded-full border bg-surface p-1 shadow-2xs shrink-0 lg:ml-auto whitespace-nowrap" data-testid="view-switcher">
          {VIEWS.map(([k, l, I]) => (
            <button
              key={k}
              onClick={() => switchView(k)}
              className={`inline-flex h-8 min-w-0 shrink-0 whitespace-nowrap items-center justify-center gap-1 sm:gap-1.5 rounded-full px-1.5 sm:px-2.5 xl:px-3 text-xs font-semibold transition-colors duration-120 cursor-pointer ${
                view === k
                  ? "bg-brand text-white shadow-xs"
                  : "text-sub hover:text-ink hover:bg-surface2"
              }`}
              data-testid={`view-${k}`}
            >
              <I size={13} className="shrink-0" />
              <span className="text-[11px] sm:text-xs truncate">{t(`tasks_tab_${k}`, l)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 4. Collapsible Clean Filter Bar (shown when toggled or when active filters exist) */}
      {(showFilters || active > 0) && (
        <div
          className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 rounded-2xl border bg-surface p-2.5 shadow-2xs animate-subpage-enter print:hidden"
          data-testid="filter-strip"
        >
          <span className="col-span-2 sm:col-span-1 text-[11px] font-bold uppercase tracking-wider text-sub px-1">{t("tasks_filter_prefix", "Filter:")}</span>
          <AppSelect
            value={saved}
            onChange={(e) => { setSaved(e.target.value); setSelected([]); }}
            className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-surface2"
            data-testid="filter-saved-view"
          >
            <optgroup label={t("tasks_saved_primary_group", "Tampilan Utama")}>
              {PRIMARY_SAVED_VIEWS.map(([k, l]) => <option key={k} value={k}>{t(`tasks_view_${k}`, l)}</option>)}
            </optgroup>
            <optgroup label={t("tasks_saved_more_group", "Tampilan Lainnya")}>
              {MORE_SAVED_VIEWS.map(([k, l]) => <option key={k} value={k}>{t(`tasks_view_${k}`, l)}</option>)}
            </optgroup>
          </AppSelect>
          <AppSelect
            value={f.label}
            onChange={(e) => setF({ ...f, label: e.target.value })}
            className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-surface2"
            data-testid="filter-label"
          >
            <option value="">{t("tasks_all_brands", "Semua Brand")}</option>
            {labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </AppSelect>
          <AppSelect
            value={f.assignee_id}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-surface2"
            data-testid="filter-assignee"
          >
            <option value="">{t("tasks_all_assignees", "Semua Assignee")}</option>
            {users.filter((u) => !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant").map((u) => <option key={u.user_id} value={u.user_id}>{u.name}</option>)}
          </AppSelect>
          <AppSelect
            value={f.priority}
            onChange={(e) => setF({ ...f, priority: e.target.value })}
            className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-surface2"
            data-testid="filter-priority"
          >
            <option value="">{t("tasks_all_priorities", "Semua Prioritas")}</option>
            {Object.entries(PRIORITY).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
          </AppSelect>
          <AppSelect
            value={f.department}
            onChange={(e) => setF({ ...f, department: e.target.value })}
            className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-surface2"
            data-testid="filter-task-department"
          >
            <option value="">{t("tasks_all_divisions", "Semua Divisi")}</option>
            {depts.map((d) => <option key={d} value={d}>{d}</option>)}
          </AppSelect>
          <AppSelect
            value={f.item_type}
            onChange={(e) => setF({ ...f, item_type: e.target.value })}
            className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-surface2"
            data-testid="filter-task-item-type"
          >
            <option value="">{t("tasks_all_item_types", "Semua Jenis Item")}</option>
            {(Array.isArray(ws?.item_types) && (ws.item_types.length > 0 || ws?.item_types_configured) ? ws.item_types : DEFAULT_ITEM_TYPES).map((it) => (
              <option key={it.name} value={it.name}>{it.name}</option>
            ))}
          </AppSelect>
          {view === "list" && (
            <AppSelect
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value)}
              className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-surface2"
              data-testid="group-by-select"
            >
              <option value="status">{t("tasks_group_status", "Grup: Status")}</option>
              <option value="assignee">{t("tasks_group_assignee", "Grup: Assignee")}</option>
              <option value="department">{t("tasks_group_department", "Grup: Divisi")}</option>
              <option value="label">{t("tasks_group_brand", "Grup: IP / Brand")}</option>
              <option value="item_type">{t("tasks_group_item_type", "Grup: Jenis Item")}</option>
              <option value="none">{t("tasks_group_none", "Tanpa Pengelompokan")}</option>
            </AppSelect>
          )}
          {active > 0 && (
            <GhostButton
              type="button"
              onClick={() => {
                setF({ q: "", label: "", assignee_id: "", priority: "", department: "", item_type: "" });
                if (params.get("assignee")) {
                  const nextParams = new URLSearchParams(params);
                  nextParams.delete("assignee");
                  setParams(nextParams, { replace: true });
                }
                if (!boardId) {
                  const fallbackId = pickDefaultBoardId(boards, me, projectId);
                  if (fallbackId) setBoardId(fallbackId);
                }
              }}
              className="col-span-2 sm:col-span-1 h-9 rounded-full border-[#FF5364]/35 px-3 text-xs font-semibold text-[#FF5364] hover:bg-[#FF5364]/10 sm:ml-auto whitespace-nowrap"
              data-testid="clear-filters-btn"
            >
              <X size={13} /> {t("tasks_reset_filter", "Reset Filter")}
            </GhostButton>
          )}
        </div>
      )}
      {f.assignee_id && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/25 bg-soft-red/50 px-3.5 py-2 text-xs print:hidden" data-testid="active-assignee-banner">
          <div className="flex items-center gap-2 font-semibold text-ink">
            <Users size={14} className="text-brand shrink-0" />
            <span>
              {t("tasks_assignee_banner_prefix", "Menampilkan khusus tugas milik:")} <b className="text-brand">{filteredAssigneeUser?.name || f.assignee_id}</b> · {visibleTasks.length} {t("tasks_tasks_unit", "tugas")}
            </span>
          </div>
          <GhostButton
            type="button"
            onClick={() => setAssigneeFilter("")}
            className="h-8 rounded-full px-3 text-[11px] font-bold text-sub hover:text-ink whitespace-nowrap"
            data-testid="clear-assignee-filter-btn"
          >
            <X size={12} /> {t("tasks_show_all_btn", "Tampilkan Semua")}
          </GhostButton>
        </div>
      )}
      {selected.length > 0 && (
        <div className="sticky top-1 md:top-2 z-30 mb-4 flex flex-wrap items-center gap-2 rounded-2xl border bg-surface p-2.5 shadow-lg print:hidden" data-testid="bulk-actions-bar">
          <span className="px-2 text-sm font-semibold tabular-nums">{selected.length} {t("tasks_bulk_selected_suffix", "dipilih")}</span>
          <AppSelect onChange={(e) => e.target.value && bulk({ status: e.target.value })} value="" className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold" data-testid="bulk-status"><option value="">{t("tasks_bulk_set_status", "Atur status…")}</option>{activeStatuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</AppSelect>
          <AppSelect onChange={(e) => e.target.value && bulk({ priority: e.target.value })} value="" className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold" data-testid="bulk-priority"><option value="">{t("tasks_bulk_set_priority", "Atur prioritas…")}</option>{Object.entries(PRIORITY).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}</AppSelect>
          <AppSelect onChange={(e) => e.target.value && bulk({ assignee_id: e.target.value, assignee_ids: [e.target.value] })} value="" className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold" data-testid={`bulk-assignee`}>
            <option value="">{t("tasks_bulk_assign_to", "Tugaskan ke…")}</option>
            {(() => {
              const scope = getBoardAssigneeScope({ boards, boardId, projectId, users, tr: t });
              return users
                .filter((u) => !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant" && scope.ids.includes(u.user_id))
                .map((u) => <option key={u.user_id} value={u.user_id}>{u.name}</option>);
            })()}
          </AppSelect>
          <GhostButton type="button" onClick={() => bulk({ archived: saved !== "archived" })} className="h-9 rounded-full px-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap" data-testid="bulk-archive">{saved === "archived" ? t("tasks_bulk_restore", "Pulihkan") : t("tasks_bulk_archive", "Arsipkan")}</GhostButton>
          {isSuperAdmin && (
            <GhostButton type="button" onClick={() => exp("csv", selected)} className="h-9 rounded-full px-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap" data-testid="bulk-export">{t("tasks_bulk_export", "Ekspor")}</GhostButton>
          )}
          <GhostButton type="button" onClick={() => setSelected([])} className="ml-auto h-9 w-9 rounded-full p-0 text-sub hover:text-ink" aria-label="Hapus pilihan"><X size={15} /></GhostButton>
        </div>
      )}
        <div
          key={view === "archive" || saved === "archived" ? "archive" : view}
          data-tab-panel
          className="min-h-[350px] animate-tab-in"
        >
          {(view === "archive" || saved === "archived") ? <ArchiveView tasks={visibleTasks} onOpen={open} reload={load} projects={projects} />
          : view === "board" ? (
            <Board
              tasks={visibleTasks}
              board={activeBoardObj}
              statuses={activeStatuses}
              onInvite={handleInviteBoard}
              onOpen={open}
              onNew={handleNewFromBoard}
              reload={load}
              onMoveTask={updateTaskLocally}
            />
          )
          : view === "list" ? (
            <ListView
              tasks={visibleTasks}
              projects={projects}
              boards={boards}
              statuses={activeStatuses}
              projectId={projectId}
              onOpen={open}
              selected={selected}
              setSelected={setSelected}
              reload={load}
              onPatchTask={updateTaskLocally}
              onDeleteTask={handleDeleteTask}
              groupBy={groupBy}
              boardId={boardId}
              reportMode={reportMode}
              onReportModeChange={setReportMode}
              reportMonth={reportMonth}
              reportYear={reportYear}
              onReportMonthChange={handleReportMonthChange}
              onReportYearChange={handleReportYearChange}
              availableReportYears={availableReportYears}
              monthCounts={monthCounts}
              yearCounts={yearCounts}
              periodLabel={listPeriodLabel}
              isCurrentPeriod={isCurrentPeriod}
              onResetToCurrentPeriod={handleResetToCurrentPeriod}
              archivedLoading={archivedLoading}
            />
          )
          : view === "timeline" ? <Timeline tasks={visibleTasks} onOpen={open} onPatchTask={updateTaskLocally} reload={load} initialFilterMode={urlBottleneckParam ? "bottleneck" : "all"} /> : <Calendar tasks={visibleTasks} onOpen={open} />}
        </div>

      {/* Import Target Division/Board Modal (Super Admin Only) */}
      <Dialog open={isSuperAdmin && !!importModal} onOpenChange={(v) => !v && setImportModal(null)}>
        <DialogContent className="bg-surface rounded-3xl max-w-md" data-testid="task-import-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              {importModal === "json" ? <Upload size={18} className="text-blue-600" /> : <FileSpreadsheet size={18} className="text-emerald-600" />}
              {t("tasks_import_modal_title", "Impor Tugas")} {importModal === "json" ? "JSON" : "CSV"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-sub">
                {t("tasks_import_target_label", "Divisi / Board Tujuan")}
              </label>
              <AppSelect
                value={importTargetBoardId}
                onChange={(e) => setImportTargetBoardId(e.target.value)}
                className="h-10 w-full rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink"
                data-testid="import-target-board-select"
              >
                <option value="">{t("tasks_import_auto_option", "Otomatis sesuai kolom di file")}</option>
                {allImportBoards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.department && b.department !== b.name ? `· ${b.department}` : ""}
                  </option>
                ))}
              </AppSelect>
            </div>
            {importTargetBoardId && (
              <label className="flex items-start gap-2 rounded-xl border bg-surface2/60 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideImportBoard}
                  onChange={(e) => setOverrideImportBoard(e.target.checked)}
                  className="mt-0.5 accent-[var(--c-accent)]"
                  data-testid="import-override-board-checkbox"
                />
                <span className="text-ink">
                  <b>{t("tasks_import_override_title", "Masukkan semua data impor ke board ini")}</b>
                  <span className="block text-sub mt-0.5">
                    {t("tasks_import_override_desc", "Centang agar semua baris masuk ke divisi terpilih meski file tidak memiliki kolom Board/Department atau nilainya berbeda.")}
                  </span>
                </span>
              </label>
            )}
            <div className="rounded-xl bg-surface2 p-3 text-xs text-sub space-y-1">
              <p className="font-semibold text-ink">{t("tasks_import_supported_cols", "Kolom yang didukung:")}</p>
              <p>Title, Requestor, Assignee, Brand, Item, Priority, Link, Deadline, Status, Progress, ApprovedBy, Checkpoints, Description, Department/Board</p>
              <p className="opacity-80">{t("tasks_import_supported_desc", "Mendukung pemisah koma dan titik koma dari Excel.")}</p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <GhostButton type="button" onClick={() => setImportModal(null)} className="h-10 rounded-full px-4 text-sm">
              {t("tasks_cancel_btn", "Batal")}
            </GhostButton>
            <AccentButton
              type="button"
              onClick={() => {
                if (importModal === "json") jsonInputRef.current?.click();
                else csvInputRef.current?.click();
              }}
              className="h-10 rounded-full px-5 text-sm font-semibold"
              data-testid="confirm-pick-import-file-btn"
            >
              {t("tasks_import_pick_btn", "Pilih File & Impor")}
            </AccentButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TaskCreate
        open={!!create}
        onOpenChange={(v) => !v && setCreate(null)}
        defaults={{ ...create, project_id: projectId }}
        onCreated={(newT) => {
          if (newT?.id) {
            upsertTaskImmediately(newT);
          } else {
            load();
          }
        }}
      />
      <TaskDetail
        id={openId}
        initialTask={activeTaskObj}
        boards={boards}
        onClose={close}
        onChanged={handleDetailChanged}
      />
      <PrintPreviewDialog
        open={printPreviewOpen}
        onOpenChange={setPrintPreviewOpen}
        mode="list"
        tasks={visibleTasks}
        boardName={activeBoardName}
        view={view}
        reportMode={reportMode}
        userMap={userMap}
        labelMap={labelMap}
        statuses={activeStatuses}
        periodLabel={listPeriodLabel}
        periodSlug={listPeriodSlug}
      />
      </div>
    </div>
  );
}

export default function Tasks() {
  const containerRef = useRef(null);
  const currentWide = readStoredWideLayout("circle_tasks_wide_layout");
  return (
    <div
      ref={containerRef}
      data-wide={currentWide ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 animate-crossfade print:max-w-none print:p-0"
      data-testid="tasks-page"
    >
      <TaskWorkspace expandContainerRef={containerRef} expandStorageKey="circle_tasks_wide_layout" />
    </div>
  );
}
