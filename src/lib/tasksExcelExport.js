import ExcelJS from "exceljs";

const COLORS = {
  navy: "FF0F172A",
  slateDark: "FF1E293B",
  slateMuted: "FF64748B",
  slateBody: "FF334155",
  border: "FFE2E8F0",
  borderStrong: "FFCBD5E1",
  zebra: "FFF8FAFC",
  white: "FFFFFFFF",
  brandRose: "FFE11D48",
  indigo: "FF4F46E5",
  emerald: "FF059669",
  amber: "FFD97706",
  kpiTotalBg: "FFF1F5F9",
  kpiDoneBg: "FFECFDF5",
  kpiPctBg: "FFEEF2FF",
  kpiOverBg: "FFFFF1F2",
  overdueBg: "FFFEE2E2",
  overdueFg: "FFB91C1C",
  totalRowBg: "FFE2E8F0",
};

const FONT_FAMILY = "Calibri";

const DEFAULT_STATUS_STYLES = {
  todo: { label: "To Do", bg: "FFFEE2E2", fg: "FFB91C1C" },
  to_do: { label: "To Do", bg: "FFFEE2E2", fg: "FFB91C1C" },
  backlog: { label: "Backlog", bg: "FFF1F5F9", fg: "FF475569" },
  in_progress: { label: "In Progress", bg: "FFE0E7FF", fg: "FF3730A3" },
  in_review: { label: "In Review", bg: "FFFEF3C7", fg: "FFB45309" },
  review: { label: "In Review", bg: "FFFEF3C7", fg: "FFB45309" },
  done: { label: "Done", bg: "FFD1FAE5", fg: "FF047857" },
  completed: { label: "Done", bg: "FFD1FAE5", fg: "FF047857" },
  blocked: { label: "Kendala", bg: "FFFCE7F3", fg: "FFBE185D" },
};

const PRIORITY_STYLES = {
  urgent: { label: "Urgent", bg: "FFFEE2E2", fg: "FF991B1B" },
  high: { label: "Tinggi", bg: "FFFFEDD5", fg: "FF9A3412" },
  medium: { label: "Sedang", bg: "FFFEF9C3", fg: "FF854D0E" },
  low: { label: "Rendah", bg: "FFECFDF5", fg: "FF065F46" },
};

function thinBorder(color = COLORS.border) {
  const side = { style: "thin", color: { argb: color } };
  return { top: side, left: side, bottom: side, right: side };
}

function formatWibDateTime(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date) + " WIB";
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

function parseDateValue(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const dateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function isTaskOverdue(task, todayDate) {
  if (!task || task.archived || task.status === "done" || task.status === "completed") return false;
  const dl = parseDateValue(task.deadline);
  if (!dl) return false;
  return dl.getTime() < todayDate.getTime();
}

function resolveStatusInfo(statusKey, statuses = []) {
  const raw = String(statusKey || "todo").trim();
  const key = raw.toLowerCase();
  const found = (Array.isArray(statuses) ? statuses : []).find(
    (s) => String(s?.key || "").toLowerCase() === key
  );
  const preset = DEFAULT_STATUS_STYLES[key];
  if (preset) {
    return {
      key,
      label: found?.name || preset.label,
      bg: preset.bg,
      fg: preset.fg,
    };
  }
  return {
    key,
    label: found?.name || raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    bg: "FFF1F5F9",
    fg: "FF334155",
  };
}

function resolvePriorityInfo(priorityKey) {
  const key = String(priorityKey || "medium").trim().toLowerCase();
  return PRIORITY_STYLES[key] || { label: priorityKey || "Sedang", bg: "FFF1F5F9", fg: "FF334155" };
}

function getEffectiveProgress(task) {
  if (!task) return 0;
  if (task.status === "done" || task.status === "completed") return 1;
  const raw = Number(task.progress);
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.max(0, Math.min(100, raw));
  return clamped / 100;
}

function stripHtmlOrClean(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function estimateRowHeight(texts, widths, minHeight = 24, maxHeight = 120) {
  let maxLines = 1;
  for (let i = 0; i < texts.length; i += 1) {
    const t = String(texts[i] || "");
    if (!t) continue;
    const charsPerLine = Math.max(10, Math.floor((widths[i] || 20) * 1.15));
    const lines = t.split("\n").reduce((acc, part) => acc + Math.max(1, Math.ceil(part.length / charsPerLine)), 0);
    if (lines > maxLines) maxLines = lines;
  }
  return Math.min(maxHeight, Math.max(minHeight, maxLines * 15 + 10));
}

function sanitizeWorksheetName(name, fallback) {
  const cleaned = String(name || fallback || "Sheet")
    .replace(/[\\/*?:[\]]/g, " ")
    .trim();
  return (cleaned || fallback || "Sheet").slice(0, 31);
}

export async function exportTasksToStyledExcel({
  tasks = [],
  users = [],
  boards = [],
  labels = [],
  statuses = [],
  workspaceName = "Workspace",
  boardName = "Semua Board",
  periodLabel = "",
  fileName = "asli-tasks.xlsx",
}) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const wb = new ExcelJS.Workbook();
  wb.creator = workspaceName || "ASLISPACE";
  wb.created = new Date();
  wb.modified = new Date();

  const userById = new Map();
  (Array.isArray(users) ? users : []).forEach((u) => {
    if (u?.user_id) userById.set(u.user_id, u);
  });
  const boardById = new Map();
  (Array.isArray(boards) ? boards : []).forEach((b) => {
    if (b?.id) boardById.set(b.id, b);
  });
  const labelById = new Map();
  (Array.isArray(labels) ? labels : []).forEach((l) => {
    if (l?.id) labelById.set(l.id, l);
  });

  const now = new Date();
  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const exportedAt = formatWibDateTime(now);
  const titleText = `LAPORAN TUGAS — ${String(boardName || workspaceName || "WORKSPACE").toUpperCase()}`;
  const subtitleParts = [
    workspaceName ? `Workspace: ${workspaceName}` : "",
    periodLabel ? `Periode: ${periodLabel}` : "Periode: Semua Data",
    `Diekspor: ${exportedAt}`,
    `Total: ${safeTasks.length} tugas`,
  ].filter(Boolean);
  const subtitleText = subtitleParts.join("  •  ");

  const getAssigneeList = (t) => {
    const ids = Array.isArray(t?.assignee_ids) && t.assignee_ids.length
      ? t.assignee_ids
      : t?.assignee_id
        ? [t.assignee_id]
        : [];
    return ids.map((id) => userById.get(id)?.name || id).filter(Boolean);
  };

  // Pre-compute stats for Ringkasan sheet
  const totalCount = safeTasks.length;
  let doneCount = 0;
  let overdueCount = 0;
  const statusBuckets = new Map();
  const priorityOrder = ["urgent", "high", "medium", "low"];
  const priorityCounts = { urgent: 0, high: 0, medium: 0, low: 0 };
  const picStats = new Map();

  // Seed default statuses so Summary stays structured even when empty
  const orderedStatusInfos = [];
  const seenStatusLabels = new Set();
  const seedStatuses = (Array.isArray(statuses) && statuses.length > 0)
    ? statuses.map((s) => resolveStatusInfo(s.key, statuses))
    : ["todo", "in_progress", "in_review", "done"].map((k) => resolveStatusInfo(k, statuses));

  seedStatuses.forEach((info) => {
    if (!seenStatusLabels.has(info.label)) {
      seenStatusLabels.add(info.label);
      orderedStatusInfos.push(info);
      statusBuckets.set(info.label, { ...info, count: 0 });
    }
  });

  safeTasks.forEach((t) => {
    const stInfo = resolveStatusInfo(t.status, statuses);
    if (!statusBuckets.has(stInfo.label)) {
      statusBuckets.set(stInfo.label, { ...stInfo, count: 0 });
      orderedStatusInfos.push(stInfo);
    }
    statusBuckets.get(stInfo.label).count += 1;

    const isDone = stInfo.key === "done" || stInfo.key === "completed";
    if (isDone) doneCount += 1;
    const isOver = isTaskOverdue(t, todayDate);
    if (isOver) overdueCount += 1;

    const prKey = String(t.priority || "medium").toLowerCase();
    if (priorityCounts[prKey] !== undefined) priorityCounts[prKey] += 1;
    else priorityCounts.medium += 1;

    const assignees = getAssigneeList(t);
    const effectivePics = assignees.length > 0 ? assignees : ["Belum Ditugaskan"];
    effectivePics.forEach((name) => {
      if (!picStats.has(name)) {
        picStats.set(name, { name, total: 0, done: 0, inProgress: 0, overdue: 0 });
      }
      const entry = picStats.get(name);
      entry.total += 1;
      if (isDone) entry.done += 1;
      else entry.inProgress += 1;
      if (isOver) entry.overdue += 1;
    });
  });

  const completionPct = totalCount > 0 ? doneCount / totalCount : 0;

  // =========================================================================
  // SHEET 1: RINGKASAN (Executive Dashboard)
  // =========================================================================
  const summarySheet = wb.addWorksheet(sanitizeWorksheetName("Ringkasan", "Ringkasan"), {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: "landscape",
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  summarySheet.columns = [
    { width: 24 }, // A
    { width: 14 }, // B
    { width: 15 }, // C
    { width: 4 },  // D spacer
    { width: 24 }, // E
    { width: 14 }, // F
    { width: 15 }, // G
  ];

  // Title banner A1:G2
  summarySheet.mergeCells("A1:G1");
  summarySheet.mergeCells("A2:G2");
  const sTitle = summarySheet.getCell("A1");
  sTitle.value = titleText;
  sTitle.font = { name: FONT_FAMILY, size: 16, bold: true, color: { argb: COLORS.white } };
  sTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
  sTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  summarySheet.getRow(1).height = 30;

  const sSub = summarySheet.getCell("A2");
  sSub.value = subtitleText;
  sSub.font = { name: FONT_FAMILY, size: 10, color: { argb: "FFCBD5E1" } };
  sSub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
  sSub.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  summarySheet.getRow(2).height = 20;

  // Thin rose accent stripe under banner
  for (let c = 1; c <= 7; c += 1) {
    const cell = summarySheet.getCell(2, c);
    cell.border = { bottom: { style: "medium", color: { argb: COLORS.brandRose } } };
  }
  summarySheet.getRow(3).height = 14;

  // KPI Cards (Rows 4-6)
  const kpiDefs = [
    { rangeLabel: "A4:A4", rangeVal: "A5:A6", label: "TOTAL TUGAS", value: totalCount, fmt: "#,##0", bg: COLORS.kpiTotalBg, accent: COLORS.navy, fg: COLORS.navy },
    { rangeLabel: "B4:C4", rangeVal: "B5:C6", label: "SELESAI (DONE)", value: doneCount, fmt: "#,##0", bg: COLORS.kpiDoneBg, accent: COLORS.emerald, fg: COLORS.emerald },
    { rangeLabel: "E4:E4", rangeVal: "E5:E6", label: "PENYELESAIAN", value: completionPct, fmt: "0.0%", bg: COLORS.kpiPctBg, accent: COLORS.indigo, fg: COLORS.indigo },
    { rangeLabel: "F4:G4", rangeVal: "F5:G6", label: "TERLAMBAT (OVERDUE)", value: overdueCount, fmt: "#,##0", bg: COLORS.kpiOverBg, accent: COLORS.brandRose, fg: COLORS.overdueFg },
  ];

  summarySheet.getRow(4).height = 20;
  summarySheet.getRow(5).height = 20;
  summarySheet.getRow(6).height = 20;

  kpiDefs.forEach((k) => {
    if (k.rangeLabel.split(":")[0] !== k.rangeLabel.split(":")[1]) {
      summarySheet.mergeCells(k.rangeLabel);
      summarySheet.mergeCells(k.rangeVal);
    } else {
      summarySheet.mergeCells(k.rangeVal);
    }
    const labelCell = summarySheet.getCell(k.rangeLabel.split(":")[0]);
    labelCell.value = k.label;
    labelCell.font = { name: FONT_FAMILY, size: 9, bold: true, color: { argb: COLORS.slateMuted } };
    labelCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: k.bg } };
    labelCell.alignment = { vertical: "bottom", horizontal: "center" };
    labelCell.border = {
      top: { style: "medium", color: { argb: k.accent } },
      left: { style: "thin", color: { argb: COLORS.border } },
      right: { style: "thin", color: { argb: COLORS.border } },
    };

    const valCell = summarySheet.getCell(k.rangeVal.split(":")[0]);
    valCell.value = k.value;
    valCell.numFmt = k.fmt;
    valCell.font = { name: FONT_FAMILY, size: 22, bold: true, color: { argb: k.fg } };
    valCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: k.bg } };
    valCell.alignment = { vertical: "middle", horizontal: "center" };

    // Apply borders to merged KPI value cells
    const [startRef, endRef] = k.rangeVal.split(":");
    const startCol = summarySheet.getCell(startRef).col;
    const endCol = summarySheet.getCell(endRef).col;
    for (let r = 5; r <= 6; r += 1) {
      for (let c = startCol; c <= endCol; c += 1) {
        const mc = summarySheet.getCell(r, c);
        mc.border = {
          left: c === startCol ? { style: "thin", color: { argb: COLORS.border } } : undefined,
          right: c === endCol ? { style: "thin", color: { argb: COLORS.border } } : undefined,
          bottom: r === 6 ? { style: "thin", color: { argb: COLORS.border } } : undefined,
        };
      }
    }
  });

  // Live formula link from KPI cards to Daftar Tugas sheet (row 5..lastDataRow)
  const taskSheetName = "Daftar Tugas";
  const lastDataRow = Math.max(5, 4 + safeTasks.length);
  if (safeTasks.length > 0) {
    summarySheet.getCell("A5").value = {
      formula: `COUNTA('${taskSheetName}'!B5:B${lastDataRow})`,
      result: totalCount,
    };
    summarySheet.getCell("B5").value = {
      formula: `COUNTIF('${taskSheetName}'!D5:D${lastDataRow},"Done")+COUNTIF('${taskSheetName}'!D5:D${lastDataRow},"Selesai")`,
      result: doneCount,
    };
    summarySheet.getCell("E5").value = {
      formula: `IF(A5=0,0,B5/A5)`,
      result: completionPct,
    };
  }

  summarySheet.getRow(7).height = 16;

  // Section Titles (Row 8)
  summarySheet.mergeCells("A8:C8");
  const stSec = summarySheet.getCell("A8");
  stSec.value = "RINGKASAN STATUS";
  stSec.font = { name: FONT_FAMILY, size: 11, bold: true, color: { argb: COLORS.navy } };
  stSec.alignment = { vertical: "middle", horizontal: "left" };

  summarySheet.mergeCells("E8:G8");
  const prSec = summarySheet.getCell("E8");
  prSec.value = "RINGKASAN PRIORITAS";
  prSec.font = { name: FONT_FAMILY, size: 11, bold: true, color: { argb: COLORS.navy } };
  prSec.alignment = { vertical: "middle", horizontal: "left" };
  summarySheet.getRow(8).height = 22;

  // Table headers (Row 9)
  const styleMiniHeader = (row, startCol, headers) => {
    headers.forEach((text, i) => {
      const cell = summarySheet.getCell(row, startCol + i);
      cell.value = text;
      cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.white } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.slateDark } };
      cell.alignment = { vertical: "middle", horizontal: i === 0 ? "left" : "center", indent: i === 0 ? 1 : 0 };
      cell.border = thinBorder(COLORS.slateDark);
    });
  };
  styleMiniHeader(9, 1, ["Status", "Jumlah", "Persentase"]);
  styleMiniHeader(9, 5, ["Prioritas", "Jumlah", "Persentase"]);
  summarySheet.getRow(9).height = 24;

  // Status rows
  const statusList = Array.from(statusBuckets.values());
  const statusStartRow = 10;
  statusList.forEach((st, idx) => {
    const r = statusStartRow + idx;
    const cLabel = summarySheet.getCell(r, 1);
    const cCount = summarySheet.getCell(r, 2);
    const cPct = summarySheet.getCell(r, 3);

    cLabel.value = st.label;
    cLabel.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: st.fg } };
    cLabel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: st.bg } };
    cLabel.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    cLabel.border = thinBorder();

    cCount.value = safeTasks.length > 0
      ? { formula: `COUNTIF('${taskSheetName}'!D5:D${lastDataRow},A${r})`, result: st.count }
      : st.count;
    cCount.numFmt = "#,##0";
    cCount.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.navy } };
    cCount.fill = { type: "pattern", pattern: "solid", fgColor: { argb: idx % 2 === 0 ? COLORS.white : COLORS.zebra } };
    cCount.alignment = { vertical: "middle", horizontal: "center" };
    cCount.border = thinBorder();

    cPct.value = { formula: `IF(A5=0,0,B${r}/A5)`, result: totalCount > 0 ? st.count / totalCount : 0 };
    cPct.numFmt = "0.0%";
    cPct.font = { name: FONT_FAMILY, size: 10, color: { argb: COLORS.slateBody } };
    cPct.fill = { type: "pattern", pattern: "solid", fgColor: { argb: idx % 2 === 0 ? COLORS.white : COLORS.zebra } };
    cPct.alignment = { vertical: "middle", horizontal: "center" };
    cPct.border = thinBorder();
    summarySheet.getRow(r).height = 22;
  });

  const statusTotalRow = statusStartRow + statusList.length;
  const stTotalLabel = summarySheet.getCell(statusTotalRow, 1);
  const stTotalCount = summarySheet.getCell(statusTotalRow, 2);
  const stTotalPct = summarySheet.getCell(statusTotalRow, 3);
  stTotalLabel.value = "Total";
  stTotalCount.value = { formula: `SUM(B${statusStartRow}:B${Math.max(statusStartRow, statusTotalRow - 1)})`, result: totalCount };
  stTotalPct.value = { formula: `SUM(C${statusStartRow}:C${Math.max(statusStartRow, statusTotalRow - 1)})`, result: totalCount > 0 ? 1 : 0 };
  [stTotalLabel, stTotalCount, stTotalPct].forEach((cell, i) => {
    cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.navy } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.totalRowBg } };
    cell.alignment = { vertical: "middle", horizontal: i === 0 ? "left" : "center", indent: i === 0 ? 1 : 0 };
    cell.border = thinBorder(COLORS.borderStrong);
  });
  stTotalCount.numFmt = "#,##0";
  stTotalPct.numFmt = "0.0%";
  summarySheet.getRow(statusTotalRow).height = 23;

  // Priority rows (E10:G14)
  priorityOrder.forEach((pk, idx) => {
    const r = 10 + idx;
    const pStyle = PRIORITY_STYLES[pk];
    const pCount = priorityCounts[pk] || 0;

    const cLabel = summarySheet.getCell(r, 5);
    const cCount = summarySheet.getCell(r, 6);
    const cPct = summarySheet.getCell(r, 7);

    cLabel.value = pStyle.label;
    cLabel.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: pStyle.fg } };
    cLabel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: pStyle.bg } };
    cLabel.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    cLabel.border = thinBorder();

    cCount.value = safeTasks.length > 0
      ? { formula: `COUNTIF('${taskSheetName}'!E5:E${lastDataRow},E${r})`, result: pCount }
      : pCount;
    cCount.numFmt = "#,##0";
    cCount.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.navy } };
    cCount.fill = { type: "pattern", pattern: "solid", fgColor: { argb: idx % 2 === 0 ? COLORS.white : COLORS.zebra } };
    cCount.alignment = { vertical: "middle", horizontal: "center" };
    cCount.border = thinBorder();

    cPct.value = { formula: `IF(A5=0,0,F${r}/A5)`, result: totalCount > 0 ? pCount / totalCount : 0 };
    cPct.numFmt = "0.0%";
    cPct.font = { name: FONT_FAMILY, size: 10, color: { argb: COLORS.slateBody } };
    cPct.fill = { type: "pattern", pattern: "solid", fgColor: { argb: idx % 2 === 0 ? COLORS.white : COLORS.zebra } };
    cPct.alignment = { vertical: "middle", horizontal: "center" };
    cPct.border = thinBorder();
  });

  const prTotalRow = 10 + priorityOrder.length;
  const prTotalLabel = summarySheet.getCell(prTotalRow, 5);
  const prTotalCount = summarySheet.getCell(prTotalRow, 6);
  const prTotalPct = summarySheet.getCell(prTotalRow, 7);
  prTotalLabel.value = "Total";
  prTotalCount.value = { formula: `SUM(F10:F${prTotalRow - 1})`, result: totalCount };
  prTotalPct.value = { formula: `SUM(G10:G${prTotalRow - 1})`, result: totalCount > 0 ? 1 : 0 };
  [prTotalLabel, prTotalCount, prTotalPct].forEach((cell, i) => {
    cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.navy } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.totalRowBg } };
    cell.alignment = { vertical: "middle", horizontal: i === 0 ? "left" : "center", indent: i === 0 ? 1 : 0 };
    cell.border = thinBorder(COLORS.borderStrong);
  });
  prTotalCount.numFmt = "#,##0";
  prTotalPct.numFmt = "0.0%";

  // PIC / Assignee Distribution Table
  const picHeaderTitleRow = Math.max(statusTotalRow, prTotalRow) + 2;
  summarySheet.mergeCells(`A${picHeaderTitleRow}:G${picHeaderTitleRow}`);
  const picSec = summarySheet.getCell(picHeaderTitleRow, 1);
  picSec.value = "DISTRIBUSI BEBAN KERJA PIC / ASSIGNEE";
  picSec.font = { name: FONT_FAMILY, size: 11, bold: true, color: { argb: COLORS.navy } };
  picSec.alignment = { vertical: "middle", horizontal: "left" };
  summarySheet.getRow(picHeaderTitleRow).height = 22;

  const picHeaderRow = picHeaderTitleRow + 1;
  const picCols = [
    { start: 1, end: 1, label: "Nama PIC / Assignee", align: "left" },
    { start: 2, end: 2, label: "Total Tugas", align: "center" },
    { start: 3, end: 3, label: "Selesai", align: "center" },
    { start: 4, end: 5, label: "Sedang Berjalan", align: "center" },
    { start: 6, end: 6, label: "Terlambat", align: "center" },
    { start: 7, end: 7, label: "Penyelesaian", align: "center" },
  ];
  picCols.forEach((pc) => {
    if (pc.start !== pc.end) {
      summarySheet.mergeCells(picHeaderRow, pc.start, picHeaderRow, pc.end);
    }
    const cell = summarySheet.getCell(picHeaderRow, pc.start);
    cell.value = pc.label;
    cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.slateDark } };
    cell.alignment = { vertical: "middle", horizontal: pc.align, indent: pc.align === "left" ? 1 : 0 };
    for (let c = pc.start; c <= pc.end; c += 1) {
      summarySheet.getCell(picHeaderRow, c).border = thinBorder(COLORS.slateDark);
    }
  });
  summarySheet.getRow(picHeaderRow).height = 24;

  const sortedPics = Array.from(picStats.values())
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "id"))
    .slice(0, 20);

  if (sortedPics.length === 0) {
    const emptyRow = picHeaderRow + 1;
    summarySheet.mergeCells(emptyRow, 1, emptyRow, 7);
    const ec = summarySheet.getCell(emptyRow, 1);
    ec.value = "Belum ada data tugas pada filter yang dipilih.";
    ec.font = { name: FONT_FAMILY, size: 10, italic: true, color: { argb: COLORS.slateMuted } };
    ec.alignment = { vertical: "middle", horizontal: "center" };
    for (let c = 1; c <= 7; c += 1) summarySheet.getCell(emptyRow, c).border = thinBorder();
    summarySheet.getRow(emptyRow).height = 24;
  } else {
    sortedPics.forEach((p, idx) => {
      const r = picHeaderRow + 1 + idx;
      const bg = idx % 2 === 0 ? COLORS.white : COLORS.zebra;
      summarySheet.mergeCells(r, 4, r, 5);

      const vals = [
        { col: 1, val: p.name, align: "left", fmt: null, bold: true, fg: COLORS.navy },
        { col: 2, val: p.total, align: "center", fmt: "#,##0", bold: true, fg: COLORS.navy },
        { col: 3, val: p.done, align: "center", fmt: "#,##0", bold: false, fg: COLORS.emerald },
        { col: 4, val: p.inProgress, align: "center", fmt: "#,##0", bold: false, fg: COLORS.indigo },
        { col: 6, val: p.overdue, align: "center", fmt: "#,##0", bold: p.overdue > 0, fg: p.overdue > 0 ? COLORS.overdueFg : COLORS.slateMuted },
        { col: 7, val: p.total > 0 ? p.done / p.total : 0, align: "center", fmt: "0.0%", bold: true, fg: COLORS.slateBody },
      ];

      for (let c = 1; c <= 7; c += 1) {
        const cell = summarySheet.getCell(r, c);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        cell.border = thinBorder();
      }
      vals.forEach((v) => {
        const cell = summarySheet.getCell(r, v.col);
        cell.value = v.val;
        if (v.fmt) cell.numFmt = v.fmt;
        cell.font = { name: FONT_FAMILY, size: 10, bold: v.bold, color: { argb: v.fg } };
        cell.alignment = { vertical: "middle", horizontal: v.align, indent: v.align === "left" ? 1 : 0 };
      });
      summarySheet.getRow(r).height = 22;
    });
  }

  // Footnote
  const footRow = picHeaderRow + Math.max(1, sortedPics.length) + 2;
  summarySheet.mergeCells(footRow, 1, footRow, 7);
  const footCell = summarySheet.getCell(footRow, 1);
  footCell.value = "Catatan: Angka KPI dan ringkasan terhubung otomatis dengan sheet 'Daftar Tugas'. Anda dapat memfilter atau mengurutkan tugas langsung dari AutoFilter pada sheet tersebut.";
  footCell.font = { name: FONT_FAMILY, size: 9, italic: true, color: { argb: COLORS.slateMuted } };
  footCell.alignment = { vertical: "middle", horizontal: "left" };

  // =========================================================================
  // SHEET 2: DAFTAR TUGAS (Detailed Actionable Table)
  // =========================================================================
  const dataSheet = wb.addWorksheet(taskSheetName, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: true }],
    pageSetup: {
      orientation: "landscape",
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "4:4",
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  const colDefs = [
    { header: "No", width: 6, align: "center" },
    { header: "ID Tugas", width: 15, align: "center" },
    { header: "Judul Tugas", width: 42, align: "left" },
    { header: "Status", width: 16, align: "center" },
    { header: "Prioritas", width: 13, align: "center" },
    { header: "Progress", width: 12, align: "center" },
    { header: "PIC / Assignee", width: 24, align: "left" },
    { header: "Board / Divisi", width: 20, align: "left" },
    { header: "Brand / Label", width: 20, align: "left" },
    { header: "Mulai", width: 14, align: "center" },
    { header: "Deadline", width: 15, align: "center" },
    { header: "Deskripsi / Catatan", width: 44, align: "left" },
  ];
  dataSheet.columns = colDefs.map((c) => ({ width: c.width }));

  // Banner across A1:L2
  dataSheet.mergeCells("A1:L1");
  dataSheet.mergeCells("A2:L2");
  const dTitle = dataSheet.getCell("A1");
  dTitle.value = titleText;
  dTitle.font = { name: FONT_FAMILY, size: 15, bold: true, color: { argb: COLORS.white } };
  dTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
  dTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  dataSheet.getRow(1).height = 28;

  const dSub = dataSheet.getCell("A2");
  dSub.value = subtitleText;
  dSub.font = { name: FONT_FAMILY, size: 9.5, color: { argb: "FFCBD5E1" } };
  dSub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
  dSub.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  dataSheet.getRow(2).height = 19;
  for (let c = 1; c <= 12; c += 1) {
    dataSheet.getCell(2, c).border = { bottom: { style: "medium", color: { argb: COLORS.brandRose } } };
  }
  dataSheet.getRow(3).height = 8;

  // Table header row 4
  const headerRow = dataSheet.getRow(4);
  headerRow.height = 28;
  colDefs.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.slateDark } };
    cell.alignment = { vertical: "middle", horizontal: col.align, wrapText: true };
    cell.border = thinBorder(COLORS.slateDark);
  });

  // Enable AutoFilter on header row
  dataSheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4 + Math.max(1, safeTasks.length), column: 12 },
  };

  // Data rows
  safeTasks.forEach((task, idx) => {
    const rowNum = 5 + idx;
    const row = dataSheet.getRow(rowNum);
    const zebraFill = idx % 2 === 0 ? COLORS.white : COLORS.zebra;

    const stInfo = resolveStatusInfo(task.status, statuses);
    const prInfo = resolvePriorityInfo(task.priority);
    const progressRatio = getEffectiveProgress(task);
    const assigneeNames = getAssigneeList(task).join(", ") || "-";
    const boardObj = boardById.get(task.board_id);
    const boardText = boardObj?.name || task.department || "-";
    const labelText = (Array.isArray(task.label_ids) ? task.label_ids : [])
      .map((lid) => labelById.get(lid)?.name || lid)
      .filter(Boolean)
      .join(", ") || "-";
    const startDt = parseDateValue(task.start_date || task.created_at);
    const deadlineDt = parseDateValue(task.deadline);
    const overdue = isTaskOverdue(task, todayDate);
    const descText = stripHtmlOrClean(task.description) || "-";
    const titleStr = String(task.title || "(Tanpa judul)").trim();

    const rowValues = [
      idx + 1,
      task.number_str || task.id || "-",
      titleStr,
      stInfo.label,
      prInfo.label,
      progressRatio,
      assigneeNames,
      boardText,
      labelText,
      startDt || "-",
      deadlineDt || "-",
      descText,
    ];

    rowValues.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: FONT_FAMILY, size: 10, color: { argb: COLORS.slateBody } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: zebraFill } };
      cell.alignment = {
        vertical: "middle",
        horizontal: colDefs[cIdx].align,
        wrapText: cIdx === 2 || cIdx === 6 || cIdx === 7 || cIdx === 8 || cIdx === 11,
      };
      cell.border = thinBorder();
    });

    // Special column styling
    row.getCell(1).font = { name: FONT_FAMILY, size: 9.5, color: { argb: COLORS.slateMuted } };
    row.getCell(2).font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: COLORS.slateMuted } };
    row.getCell(3).font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.navy } };

    // Status pill cell
    const statusCell = row.getCell(4);
    statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: stInfo.bg } };
    statusCell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: stInfo.fg } };

    // Priority pill cell
    const prCell = row.getCell(5);
    prCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: prInfo.bg } };
    prCell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: prInfo.fg } };

    // Progress %
    const progCell = row.getCell(6);
    progCell.numFmt = "0%";
    progCell.font = {
      name: FONT_FAMILY,
      size: 10,
      bold: true,
      color: { argb: progressRatio >= 1 ? COLORS.emerald : progressRatio >= 0.5 ? COLORS.indigo : COLORS.slateBody },
    };

    // Dates
    if (startDt) {
      row.getCell(10).numFmt = "dd mmm yyyy";
      row.getCell(10).font = { name: FONT_FAMILY, size: 9.5, color: { argb: COLORS.slateBody } };
    }
    if (deadlineDt) {
      const dlCell = row.getCell(11);
      dlCell.numFmt = "dd mmm yyyy";
      if (overdue) {
        dlCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.overdueBg } };
        dlCell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: COLORS.overdueFg } };
      } else {
        dlCell.font = { name: FONT_FAMILY, size: 9.5, color: { argb: COLORS.slateBody } };
      }
    }

    // Dynamic height so wrapped text stays readable
    row.height = estimateRowHeight(
      [titleStr, assigneeNames, boardText, labelText, descText],
      [42, 24, 20, 20, 44],
      26,
      115
    );
  });

  // Footer summary row
  if (safeTasks.length > 0) {
    const fRowIdx = 5 + safeTasks.length;
    const fRow = dataSheet.getRow(fRowIdx);
    fRow.height = 26;
    for (let c = 1; c <= 12; c += 1) {
      const cell = fRow.getCell(c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.totalRowBg } };
      cell.border = {
        top: { style: "medium", color: { argb: COLORS.navy } },
        bottom: { style: "thin", color: { argb: COLORS.borderStrong } },
        left: { style: "thin", color: { argb: COLORS.borderStrong } },
        right: { style: "thin", color: { argb: COLORS.borderStrong } },
      };
      cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: COLORS.navy } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
    }
    dataSheet.mergeCells(fRowIdx, 1, fRowIdx, 2);
    fRow.getCell(1).value = "TOTAL";
    fRow.getCell(3).value = {
      formula: `COUNTA(B5:B${fRowIdx - 1})&" tugas"`,
      result: `${safeTasks.length} tugas`,
    };
    fRow.getCell(3).alignment = { vertical: "middle", horizontal: "left" };
    fRow.getCell(5).value = "Rata-rata:";
    const avgProg = safeTasks.reduce((sum, t) => sum + getEffectiveProgress(t), 0) / safeTasks.length;
    fRow.getCell(6).value = {
      formula: `AVERAGE(F5:F${fRowIdx - 1})`,
      result: avgProg,
    };
    fRow.getCell(6).numFmt = "0.0%";
  }

  // Write buffer and trigger browser download
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
