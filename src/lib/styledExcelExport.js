import ExcelJS from "exceljs";

export const EXCEL_COLORS = {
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
  sky: "FF0284C7",
  totalRowBg: "FFE2E8F0",
  kpiSlateBg: "FFF1F5F9",
  kpiEmeraldBg: "FFECFDF5",
  kpiIndigoBg: "FFEEF2FF",
  kpiRoseBg: "FFFFF1F2",
  kpiAmberBg: "FFFFFBEB",
};

const FONT_FAMILY = "Calibri";

function thinBorder(color = EXCEL_COLORS.border) {
  const side = { style: "thin", color: { argb: color } };
  return { top: side, left: side, bottom: side, right: side };
}

function formatWibDateTime(date = new Date()) {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date) + " WIB"
    );
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

function parseExcelDate(raw) {
  if (!raw) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return new Date(raw.getFullYear(), raw.getMonth(), raw.getDate());
  }
  const s = String(raw).trim();
  if (!s || s === "-" || s === "—") return null;
  const dateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    const dt = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function sanitizeSheetName(name, fallback = "Data") {
  const cleaned = String(name || fallback)
    .replace(/[\\/*?:[\]]/g, " ")
    .trim();
  return (cleaned || fallback).slice(0, 31);
}

function estimateRowHeight(texts, widths, minHeight = 24, maxHeight = 96) {
  let maxLines = 1;
  for (let i = 0; i < texts.length; i += 1) {
    const t = String(texts[i] ?? "");
    if (!t) continue;
    const charsPerLine = Math.max(10, Math.floor((widths[i] || 18) * 1.15));
    const lines = t
      .split("\n")
      .reduce((acc, part) => acc + Math.max(1, Math.ceil(part.length / charsPerLine)), 0);
    if (lines > maxLines) maxLines = lines;
  }
  return Math.min(maxHeight, Math.max(minHeight, maxLines * 14 + 10));
}

function toColLetter(colNum) {
  let num = colNum;
  let letters = "";
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters;
}

/**
 * Shared styled Excel (.xlsx) generator matching the Tasks executive report design.
 * @param {object} config
 * @param {string} config.fileName
 * @param {string} [config.creator]
 * @param {Array<object>} config.sheets
 *   Each sheet: {
 *     name, title, subtitle?, metaParts?: string[],
 *     columns: [{ header, key, width?, align?, type?: "text"|"number"|"currency"|"percent"|"date"|"index", wrap?, bold?, pillMap?, sum?, avg? }],
 *     rows: object[],
 *     kpis?: [{ label, value, fmt?, bg?, accent?, fg? }],
 *     showIndex?: boolean,
 *     totalLabel?: string,
 *   }
 */
export async function exportStyledExcelWorkbook({
  fileName = "laporan.xlsx",
  creator = "ASLISPACE",
  sheets = [],
}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = creator;
  wb.created = new Date();
  wb.modified = new Date();

  const exportedAt = formatWibDateTime(new Date());

  for (const sheetCfg of sheets) {
    const rows = Array.isArray(sheetCfg.rows) ? sheetCfg.rows : [];
    const baseCols = Array.isArray(sheetCfg.columns) ? sheetCfg.columns : [];
    const columns = sheetCfg.showIndex
      ? [{ header: "No", key: "__idx__", width: 6, align: "center", type: "index" }, ...baseCols]
      : baseCols;

    if (!columns.length) continue;

    const totalCols = columns.length;
    const hasKpis = Array.isArray(sheetCfg.kpis) && sheetCfg.kpis.length > 0;
    const headerRowNum = hasKpis ? 8 : 4;
    const dataStartRow = headerRowNum + 1;

    const ws = wb.addWorksheet(sanitizeSheetName(sheetCfg.name, "Data"), {
      views: [{ state: "frozen", ySplit: headerRowNum, showGridLines: true }],
      pageSetup: {
        orientation: "landscape",
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: `${headerRowNum}:${headerRowNum}`,
        margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
      },
    });

    ws.columns = columns.map((c) => ({
      width:
        c.width ||
        Math.min(40, Math.max(12, String(c.header || "").length + 6)),
    }));

    // Banner Row 1 & 2
    ws.mergeCells(1, 1, 1, totalCols);
    ws.mergeCells(2, 1, 2, totalCols);

    const titleCell = ws.getCell(1, 1);
    titleCell.value = String(sheetCfg.title || sheetCfg.name || "LAPORAN DATA").toUpperCase();
    titleCell.font = { name: FONT_FAMILY, size: 15, bold: true, color: { argb: EXCEL_COLORS.white } };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: EXCEL_COLORS.navy } };
    titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(1).height = 30;

    const metaParts = [
      ...(Array.isArray(sheetCfg.metaParts) ? sheetCfg.metaParts.filter(Boolean) : []),
      `Diekspor: ${exportedAt}`,
      `Total: ${rows.length} baris`,
    ];
    const subCell = ws.getCell(2, 1);
    subCell.value = sheetCfg.subtitle || metaParts.join("  •  ");
    subCell.font = { name: FONT_FAMILY, size: 9.5, color: { argb: "FFCBD5E1" } };
    subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: EXCEL_COLORS.navy } };
    subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(2).height = 20;

    for (let c = 1; c <= totalCols; c += 1) {
      ws.getCell(2, c).border = {
        bottom: { style: "medium", color: { argb: EXCEL_COLORS.brandRose } },
      };
    }

    ws.getRow(3).height = hasKpis ? 10 : 8;

    // Optional KPI Cards (rows 4–6)
    if (hasKpis) {
      const kpis = sheetCfg.kpis.slice(0, totalCols);
      const span = Math.max(1, Math.floor(totalCols / kpis.length));
      ws.getRow(4).height = 18;
      ws.getRow(5).height = 20;
      ws.getRow(6).height = 16;
      ws.getRow(7).height = 10;

      kpis.forEach((k, idx) => {
        const startCol = idx * span + 1;
        const endCol = idx === kpis.length - 1 ? totalCols : Math.min(totalCols, startCol + span - 1);
        const bg = k.bg || EXCEL_COLORS.kpiSlateBg;
        const accent = k.accent || EXCEL_COLORS.navy;
        const fg = k.fg || EXCEL_COLORS.navy;

        if (endCol > startCol) {
          ws.mergeCells(4, startCol, 4, endCol);
        }
        ws.mergeCells(5, startCol, 6, endCol);

        const lc = ws.getCell(4, startCol);
        lc.value = String(k.label || "").toUpperCase();
        lc.font = { name: FONT_FAMILY, size: 8.5, bold: true, color: { argb: EXCEL_COLORS.slateMuted } };
        lc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        lc.alignment = { vertical: "bottom", horizontal: "center" };

        const vc = ws.getCell(5, startCol);
        vc.value = k.value ?? 0;
        if (k.fmt) vc.numFmt = k.fmt;
        vc.font = { name: FONT_FAMILY, size: 17, bold: true, color: { argb: fg } };
        vc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        vc.alignment = { vertical: "middle", horizontal: "center" };

        for (let r = 4; r <= 6; r += 1) {
          for (let c = startCol; c <= endCol; c += 1) {
            ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
            ws.getCell(r, c).border = {
              top: r === 4 ? { style: "medium", color: { argb: accent } } : undefined,
              bottom: r === 6 ? { style: "thin", color: { argb: EXCEL_COLORS.border } } : undefined,
              left: c === startCol ? { style: "thin", color: { argb: EXCEL_COLORS.border } } : undefined,
              right: c === endCol ? { style: "thin", color: { argb: EXCEL_COLORS.border } } : undefined,
            };
          }
        }
      });
    }

    // Header Row
    const hRow = ws.getRow(headerRowNum);
    hRow.height = 28;
    columns.forEach((col, i) => {
      const cell = hRow.getCell(i + 1);
      cell.value = col.header;
      cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: EXCEL_COLORS.white } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: EXCEL_COLORS.slateDark } };
      cell.alignment = {
        vertical: "middle",
        horizontal:
          col.align ||
          (col.type === "currency" || col.type === "number"
            ? "right"
            : col.type === "index" || col.type === "date" || col.type === "percent"
            ? "center"
            : "left"),
        wrapText: true,
      };
      cell.border = thinBorder(EXCEL_COLORS.slateDark);
    });

    ws.autoFilter = {
      from: { row: headerRowNum, column: 1 },
      to: { row: headerRowNum + Math.max(1, rows.length), column: totalCols },
    };

    // Data Rows
    const widths = columns.map((c) => c.width || 18);
    rows.forEach((record, rIdx) => {
      const rowNum = dataStartRow + rIdx;
      const row = ws.getRow(rowNum);
      const zebraFill = rIdx % 2 === 0 ? EXCEL_COLORS.white : EXCEL_COLORS.zebra;
      const wrappedTexts = [];
      const wrappedWidths = [];

      columns.forEach((col, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        const rawVal = col.type === "index" ? rIdx + 1 : record?.[col.key];
        const align =
          col.align ||
          (col.type === "currency" || col.type === "number"
            ? "right"
            : col.type === "index" || col.type === "date" || col.type === "percent"
            ? "center"
            : "left");

        let finalVal = rawVal ?? "";
        let numFmt = null;
        if (col.type === "currency") {
          const n = Number(rawVal);
          finalVal = Number.isFinite(n) ? n : 0;
          numFmt = '"Rp "#,##0';
        } else if (col.type === "number") {
          const n = Number(rawVal);
          finalVal = rawVal === "" || rawVal === null || rawVal === undefined || !Number.isFinite(n) ? "" : n;
          if (typeof finalVal === "number") numFmt = "#,##0";
        } else if (col.type === "percent") {
          const n = Number(rawVal);
          if (rawVal === "" || rawVal === null || rawVal === undefined || !Number.isFinite(n)) {
            finalVal = "";
          } else {
            finalVal = n > 1 ? n / 100 : n;
            numFmt = "0.0%";
          }
        } else if (col.type === "date") {
          const dt = parseExcelDate(rawVal);
          finalVal = dt || (rawVal ? String(rawVal) : "-");
          if (dt) numFmt = "dd mmm yyyy";
        } else if (col.type === "index") {
          finalVal = rIdx + 1;
          numFmt = "#,##0";
        } else {
          finalVal = rawVal === null || rawVal === undefined ? "" : String(rawVal);
        }

        cell.value = finalVal;
        if (numFmt) cell.numFmt = numFmt;

        let fg = col.bold ? EXCEL_COLORS.navy : EXCEL_COLORS.slateBody;
        let bg = zebraFill;
        let bold = Boolean(col.bold);
        if (col.type === "index") {
          fg = EXCEL_COLORS.slateMuted;
        }
        if (col.pillMap && typeof rawVal === "string") {
          const key = rawVal.trim().toLowerCase();
          const pill = col.pillMap[rawVal] || col.pillMap[key];
          if (pill) {
            bg = pill.bg;
            fg = pill.fg;
            bold = true;
          }
        }

        cell.font = { name: FONT_FAMILY, size: 9.5, bold, color: { argb: fg } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        cell.alignment = {
          vertical: "middle",
          horizontal: align,
          wrapText: Boolean(col.wrap),
        };
        cell.border = thinBorder();

        if (col.wrap) {
          wrappedTexts.push(finalVal);
          wrappedWidths.push(widths[cIdx]);
        }
      });

      row.height = wrappedTexts.length
        ? estimateRowHeight(wrappedTexts, wrappedWidths, 24, 96)
        : 22;
    });

    // Optional Summary / Total Row
    const hasAgg = rows.length > 0 && columns.some((c) => c.sum || c.avg);
    if (rows.length > 0 && (hasAgg || sheetCfg.showTotalRow !== false)) {
      const fRowIdx = dataStartRow + rows.length;
      const fRow = ws.getRow(fRowIdx);
      fRow.height = 25;
      for (let c = 1; c <= totalCols; c += 1) {
        const cell = fRow.getCell(c);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: EXCEL_COLORS.totalRowBg } };
        cell.border = {
          top: { style: "medium", color: { argb: EXCEL_COLORS.navy } },
          bottom: { style: "thin", color: { argb: EXCEL_COLORS.borderStrong } },
          left: { style: "thin", color: { argb: EXCEL_COLORS.borderStrong } },
          right: { style: "thin", color: { argb: EXCEL_COLORS.borderStrong } },
        };
        cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: EXCEL_COLORS.navy } };
        cell.alignment = { vertical: "middle", horizontal: "left" };
      }

      const firstLabelCol = sheetCfg.showIndex ? 2 : 1;
      if (sheetCfg.showIndex) {
        fRow.getCell(1).value = "TOTAL";
        fRow.getCell(1).alignment = { vertical: "middle", horizontal: "center" };
        fRow.getCell(firstLabelCol).value = sheetCfg.totalLabel || `${rows.length} baris data`;
      } else {
        fRow.getCell(1).value = sheetCfg.totalLabel || `TOTAL (${rows.length} baris)`;
      }

      columns.forEach((col, cIdx) => {
        if (!col.sum && !col.avg) return;
        const colNum = cIdx + 1;
        const letter = toColLetter(colNum);
        const nums = rows
          .map((r) => Number(r?.[col.key]))
          .filter((n) => Number.isFinite(n));
        const val = col.sum
          ? nums.reduce((a, b) => a + b, 0)
          : nums.length
          ? nums.reduce((a, b) => a + b, 0) / nums.length
          : 0;
        const adjVal = col.type === "percent" && val > 1 ? val / 100 : val;
        const cell = fRow.getCell(colNum);
        cell.value = {
          formula: `${col.sum ? "SUM" : "AVERAGE"}(${letter}${dataStartRow}:${letter}${fRowIdx - 1})`,
          result: adjVal,
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: col.type === "percent" ? "center" : "right",
        };
        cell.numFmt =
          col.type === "currency"
            ? '"Rp "#,##0'
            : col.type === "percent"
            ? "0.0%"
            : "#,##0";
      });
    }
  }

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
  return true;
}
