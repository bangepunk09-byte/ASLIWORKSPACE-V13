import { PRIORITY, fmtDate, getTaskCompliance } from "../components/common";

let pdfDepsPromise = null;
async function loadPdfDeps() {
  if (!pdfDepsPromise) {
    pdfDepsPromise = Promise.all([import("jspdf"), import("jspdf-autotable")]).then(
      ([jspdfMod, autoTableMod]) => ({
        jsPDF: jspdfMod.jsPDF || jspdfMod.default,
        autoTable: autoTableMod.default || autoTableMod,
      })
    );
  }
  return pdfDepsPromise;
}

export function tryNativePrint() {
  let fired = false;
  const onBeforePrint = () => {
    fired = true;
  };
  window.addEventListener("beforeprint", onBeforePrint);
  try {
    window.print();
  } catch {
    fired = false;
  }
  window.removeEventListener("beforeprint", onBeforePrint);
  return fired;
}

function getReqIds(t) {
  if (!t) return [];
  if (Array.isArray(t.requestor_ids) && t.requestor_ids.length) return t.requestor_ids.filter(Boolean);
  if (t.requestor_id) return [t.requestor_id];
  if (t.created_by) return [t.created_by];
  return [];
}

function getAssigneeIds(t) {
  if (!t) return [];
  if (Array.isArray(t.assignee_ids) && t.assignee_ids.length) return t.assignee_ids.filter(Boolean);
  if (t.assignee_id) return [t.assignee_id];
  return [];
}

function getCheckpointCompliance(cp, taskItem) {
  if (!cp) return getTaskCompliance(taskItem);
  const effectiveDeadline = cp.deadline || taskItem?.deadline || null;
  if (cp.done) {
    if (!effectiveDeadline) return "On time";
    const finishedAt = new Date(cp.done_at || taskItem?.completed_at || taskItem?.updated_at || Date.now());
    const dl = new Date(effectiveDeadline);
    if (cp.deadline && /^\d{4}-\d{2}-\d{2}$/.test(String(cp.deadline))) {
      dl.setHours(23, 59, 59, 999);
    }
    return finishedAt > dl ? "Overdue" : "On time";
  }
  if (!effectiveDeadline) return "In Progress";
  const now = new Date();
  const dl = new Date(effectiveDeadline);
  if (cp.deadline && /^\d{4}-\d{2}-\d{2}$/.test(String(cp.deadline))) {
    dl.setHours(23, 59, 59, 999);
  }
  return now > dl ? "Overdue" : "In Progress";
}

function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildTaskReportRows(tasks, { userMap = {}, labelMap = {}, reportMode = "checkpoint" } = {}) {
  const rows = [];
  let seq = 1;

  (tasks || []).forEach((t) => {
    const reqNames = getReqIds(t)
      .map((id) => userMap[id]?.name || id)
      .filter(Boolean)
      .join(", ") || "—";
    const brandNames = (t.label_ids || [])
      .map((id) => labelMap[id]?.name)
      .filter(Boolean)
      .join(", ") || "—";
    const itemType = t.item_type || "—";
    const priorityName = (PRIORITY[t.priority] || PRIORITY.medium)?.name || t.priority || "Medium";
    const linkStr = t.link_url ? String(t.link_url).replace(/^https?:\/\//i, "") : "—";

    const cps = Array.isArray(t.checkpoints) ? t.checkpoints : [];
    if (reportMode === "checkpoint" && cps.length > 0) {
      cps.forEach((cp, idx) => {
        const picName = cp.assignee_id ? (userMap[cp.assignee_id]?.name || cp.assignee_id) : "Belum Ditugaskan";
        const stageLabel = `${idx + 1}/${cps.length} · ${cp.title || "Tahap"}${cp.deadline ? ` (${fmtDate(cp.deadline, "d MMM")})` : ""}`;
        const statusVal = getCheckpointCompliance(cp, t);
        const deadlineStr = cp.deadline
          ? fmtDate(cp.deadline, "d MMM yyyy")
          : (t.deadline ? fmtDate(t.deadline, "d MMM yyyy") : "—");
        rows.push({
          no: seq++,
          requestor: reqNames,
          assignee: picName,
          brand: brandNames,
          item: itemType,
          title: t.title || "",
          stage: stageLabel,
          priority: priorityName,
          link: linkStr,
          deadline: deadlineStr,
          status: statusVal,
          taskId: t.id,
          numberStr: t.number_str || ""
        });
      });
    } else {
      const assNames = getAssigneeIds(t)
        .map((id) => userMap[id]?.name || id)
        .filter(Boolean)
        .join(", ") || "Belum Ditugaskan";
      const statusVal = getTaskCompliance(t);
      rows.push({
        no: seq++,
        requestor: reqNames,
        assignee: assNames,
        brand: brandNames,
        item: itemType,
        title: t.title || "",
        stage: cps.length > 0 ? `${cps.filter((c) => c.done).length}/${cps.length} tahap` : "",
        priority: priorityName,
        link: linkStr,
        deadline: t.deadline ? fmtDate(t.deadline, "d MMM yyyy") : "—",
        status: statusVal,
        taskId: t.id,
        numberStr: t.number_str || ""
      });
    }
  });

  return rows;
}

export async function downloadTaskReportPDF({
  tasks = [],
  boardName = "Board Tugas",
  view = "list",
  reportMode = "checkpoint",
  userMap = {},
  labelMap = {},
  periodLabel = "",
  periodSlug = ""
}) {
  const { jsPDF, autoTable } = await loadPdfDeps();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const rows = buildTaskReportRows(tasks, { userMap, labelMap, reportMode });
  const nowStr = fmtDate(new Date().toISOString(), "d MMM yyyy HH:mm");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("aslispace · LAPORAN TUGAS", 14, 13);

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(periodLabel ? `Laporan Tugas — ${boardName} (${periodLabel})` : `Laporan Tugas — ${boardName}`, 14, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const periodMeta = periodLabel ? `Periode: ${periodLabel}  |  ` : "";
  doc.text(
    `${periodMeta}Mode: ${reportMode === "checkpoint" ? "Per Tahap PIC" : "Per Kartu Tugas"}  |  Tampilan: ${view}  |  Total: ${rows.length} baris · ${tasks.length} kartu  |  Dicetak: ${nowStr}`,
    14,
    26
  );

  const body = rows.map((r) => [
    String(r.no),
    r.requestor,
    r.assignee,
    r.brand,
    r.item,
    r.stage ? `${r.title}  [${r.stage}]` : r.title,
    r.priority,
    r.deadline,
    r.status
  ]);

  autoTable(doc, {
    startY: 31,
    head: [["#", "Requestor", "Assignee / PIC", "Brand", "Jenis Item", "Judul Tugas & Tahap", "Prioritas", "Deadline", "Status"]],
    body,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [32, 40, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: "middle"
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 8
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    columnStyles: {
      0: { cellWidth: 9, halign: "center" },
      1: { cellWidth: 26 },
      2: { cellWidth: 28 },
      3: { cellWidth: 24 },
      4: { cellWidth: 30 },
      5: { cellWidth: 74 },
      6: { cellWidth: 20 },
      7: { cellWidth: 26 },
      8: { cellWidth: 26, fontStyle: "bold" }
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index === 8) {
        const v = String(data.cell.raw || "");
        if (v === "On time") {
          data.cell.styles.fillColor = [209, 250, 229];
          data.cell.styles.textColor = [6, 95, 70];
        } else if (v === "Overdue") {
          data.cell.styles.fillColor = [255, 228, 230];
          data.cell.styles.textColor = [159, 18, 57];
        } else {
          data.cell.styles.fillColor = [254, 243, 199];
          data.cell.styles.textColor = [146, 64, 14];
        }
      }
    },
    didDrawPage(data) {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Halaman ${data.pageNumber} dari ${pageCount}`,
        doc.internal.pageSize.getWidth() - 38,
        doc.internal.pageSize.getHeight() - 7
      );
    }
  });

  const slug = String(boardName || "board-tugas").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const datePart = periodSlug || new Date().toISOString().slice(0, 10);
  doc.save(`asli-tasks-${slug}-${datePart}.pdf`);
}

export function downloadTaskReportHTML({
  tasks = [],
  boardName = "Board Tugas",
  reportMode = "checkpoint",
  userMap = {},
  labelMap = {},
  periodLabel = "",
  periodSlug = ""
}) {
  const rows = buildTaskReportRows(tasks, { userMap, labelMap, reportMode });
  const nowStr = fmtDate(new Date().toISOString(), "d MMM yyyy HH:mm");
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const statusBadge = (st) => {
    const cls =
      st === "On time"
        ? "background:#d1fae5;color:#065f46"
        : st === "Overdue"
        ? "background:#ffe4e6;color:#9f1239"
        : "background:#fef3c7;color:#92400e";
    return `<span style="display:inline-block;padding:3px 9px;border-radius:999px;font-weight:700;font-size:11px;${cls}">${esc(st)}</span>`;
  };

  const trs = rows
    .map(
      (r) => `<tr>
        <td style="text-align:center;color:#64748b">${r.no}</td>
        <td>${esc(r.requestor)}</td>
        <td>${esc(r.assignee)}</td>
        <td>${esc(r.brand)}</td>
        <td>${esc(r.item)}</td>
        <td><b>${esc(r.title)}</b>${r.stage ? ` <span style="display:inline-block;background:#FFF2F4;color:#FF5364;border-radius:999px;padding:2px 7px;font-size:10px;font-weight:600;margin-left:4px">${esc(r.stage)}</span>` : ""}</td>
        <td>${esc(r.priority)}</td>
        <td>${esc(r.deadline)}</td>
        <td>${statusBadge(r.status)}</td>
      </tr>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Tugas — ${esc(boardName)}</title>
<style>
  @page { size: landscape; margin: 10mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 20px; color: #1e293b; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 14px; }
  .btn { background: #ff5364; color: #fff; border: none; padding: 9px 18px; border-radius: 999px; font-weight: 700; cursor: pointer; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-weight: 700; }
  tr:nth-child(even) { background: #f8fafc; }
  @media print { .no-print { display: none !important; } body { margin: 0; } }
</style>
</head>
<body>
  <div class="top">
    <div>
      <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#64748b">aslispace · LAPORAN TUGAS</div>
      <h1 style="margin:4px 0 0;font-size:20px">Laporan Tugas — ${esc(boardName)}${periodLabel ? ` (${esc(periodLabel)})` : ""}</h1>
    </div>
    <div style="text-align:right;font-size:12px;color:#475569">
      ${periodLabel ? `<div>Periode: <b>${esc(periodLabel)}</b></div>` : ""}
      <div>Total: <b>${rows.length} baris</b> (${tasks.length} kartu)</div>
      <div>Dicetak: ${esc(nowStr)}</div>
      <button class="btn no-print" style="margin-top:8px" onclick="window.print()">Cetak Sekarang</button>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:32px;text-align:center">#</th>
        <th>Requestor</th>
        <th>Assignee / PIC</th>
        <th>Brand</th>
        <th>Jenis Item</th>
        <th>Judul Tugas &amp; Tahap</th>
        <th>Prioritas</th>
        <th>Deadline</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>${trs}</tbody>
  </table>
</body>
</html>`;

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const slug = String(boardName || "semua-board").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  a.download = `asli-tasks-${slug}-${periodSlug || new Date().toISOString().slice(0, 10)}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadTaskDetailPDF({ task, userMap = {}, labelMap = {}, statuses = [], boardName = "" }) {
  if (!task) return;
  const { jsPDF, autoTable } = await loadPdfDeps();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const reqNames = getReqIds(task).map((id) => userMap[id]?.name || id).join(", ") || "—";
  const assNames = getAssigneeIds(task).map((id) => userMap[id]?.name || id).join(", ") || "Belum Ditugaskan";
  const brandNames = (task.label_ids || []).map((id) => labelMap[id]?.name).filter(Boolean).join(", ") || "—";
  const statusName = statuses.find((s) => s.key === task.status)?.name || task.status || "—";
  const priorityName = (PRIORITY[task.priority] || PRIORITY.medium)?.name || task.priority || "Sedang";

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`aslispace · ${task.number_str || "DETAIL TUGAS"}`, 14, 15);

  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(task.title || "Detail Tugas", 180);
  doc.text(titleLines, 14, 23);

  let y = 23 + titleLines.length * 7 + 3;

  autoTable(doc, {
    startY: y,
    head: [["Atribut", "Nilai"]],
    body: [
      ["Board / Divisi", boardName || task.department || "—"],
      ["Status", `${statusName} (${getTaskCompliance(task)})`],
      ["Prioritas", priorityName],
      ["Requestor", reqNames],
      ["Assignee", assNames],
      ["Brand", brandNames],
      ["Jenis Item", task.item_type || "—"],
      ["Deadline", task.deadline ? fmtDate(task.deadline, "d MMM yyyy HH:mm") : "—"],
      ["Preview", task.link_url || "—"]
    ],
    theme: "grid",
    styles: { font: "helvetica", fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 45, fontStyle: "bold", textColor: [71, 85, 105] }, 1: { cellWidth: 135 } }
  });

  y = (doc.lastAutoTable?.finalY || y + 50) + 8;

  const cps = Array.isArray(task.checkpoints) ? task.checkpoints : [];
  if (cps.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("Tahapan Checkpoint", 14, y);

    autoTable(doc, {
      startY: y + 3,
      head: [["#", "Nama Tahap", "PIC", "Deadline", "Status"]],
      body: cps.map((cp, idx) => [
        String(idx + 1),
        cp.title || `Tahap ${idx + 1}`,
        cp.assignee_id ? (userMap[cp.assignee_id]?.name || cp.assignee_id) : "Belum Ditugaskan",
        cp.deadline ? fmtDate(cp.deadline, "d MMM yyyy") : "—",
        getCheckpointCompliance(cp, task)
      ]),
      theme: "grid",
      styles: { font: "helvetica", fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" }
    });
    y = (doc.lastAutoTable?.finalY || y + 25) + 8;
  }

  const desc = stripHtml(task.description);
  if (desc) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("Deskripsi", 14, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(desc, 180);
    doc.text(lines, 14, y + 5);
  }

  const numSlug = String(task.number_str || task.id || "task").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  doc.save(`asli-${numSlug}.pdf`);
}

export async function downloadSalesDailyTaskReportPDF(
  summary,
  { workspaceName = "aslispace" } = {}
) {
  if (!summary) return;
  const { jsPDF, autoTable } = await loadPdfDeps();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const items = Array.isArray(summary.items) ? summary.items : [];
  const total = summary.stats?.total ?? items.length;
  const contacted = summary.stats?.contacted ?? items.filter((i) => i.contacted).length;
  const respondedYes =
    summary.stats?.responded_yes ?? items.filter((i) => i.responded === "yes").length;
  const respondedNo =
    summary.stats?.responded_no ?? items.filter((i) => i.responded === "no").length;
  const uncontacted = summary.stats?.uncontacted ?? Math.max(0, total - contacted);
  const progressPercent =
    summary.stats?.progress_percent ?? (total > 0 ? Math.round((contacted / total) * 100) : 0);

  const brandLabel = String(workspaceName || "aslispace").trim() || "aslispace";
  const dispatchLabel =
    summary.dispatch_mode === "auto_1700" ? "Otomatis 17:00 WIB" : "Laporan Langsung";
  const salesName = String(summary.sales_name || "Sales").trim();
  const salesRole = String(summary.sales_role || "").trim();
  const dateLabel = String(summary.date_label || summary.task_date || "").trim();
  const sentTime = String(summary.sent_time_wib || "").trim();
  const nowStr = fmtDate(new Date().toISOString(), "d MMM yyyy HH:mm");

  // Header eyebrow
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(255, 83, 100);
  doc.text(`${brandLabel.toUpperCase()} · RINGKASAN DAILY TASK · ${dispatchLabel.toUpperCase()}`, marginX, 14);

  // Main title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(salesRole ? `${salesName} — ${salesRole}` : salesName, marginX, 21);

  // Subtitle metadata
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const metaParts = [dateLabel, sentTime ? `Dikirim ${sentTime}` : ""].filter(Boolean);
  if (Array.isArray(summary.recipient_names) && summary.recipient_names.length > 0) {
    metaParts.push(`Penerima: ${summary.recipient_names.join(", ")}`);
  }
  doc.text(metaParts.join(" · "), marginX, 26.5);

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(marginX, 29.5, pageWidth - marginX, 29.5);

  let y = 34.5;

  // Executive narrative
  if (summary.narrative) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.2);
    doc.setTextColor(30, 41, 59);
    const narrativeLines = doc.splitTextToSize(String(summary.narrative), contentWidth);
    doc.text(narrativeLines, marginX, y);
    y += narrativeLines.length * 4.5 + 2;
  }

  if (summary.priority_highlight) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const hlText = `Sorotan Respon: ${String(summary.priority_highlight)}`;
    const hlLines = doc.splitTextToSize(hlText, contentWidth);
    doc.text(hlLines, marginX, y);
    y += hlLines.length * 4.2 + 2;
  }

  // 5-Card KPI Strip
  const kpiCards = [
    { label: "TOTAL KLIEN", value: String(total), color: [15, 23, 42] },
    {
      label: "SUDAH DIKONTAK",
      value: `${contacted} (${progressPercent}%)`,
      color: [255, 83, 100],
    },
    { label: "MERESPON", value: String(respondedYes), color: [5, 150, 105] },
    { label: "TIDAK MERESPON", value: String(respondedNo), color: [225, 29, 72] },
    { label: "BELUM DIKONTAK", value: String(uncontacted), color: [71, 85, 105] },
  ];

  const cardGap = 3;
  const cardWidth = (contentWidth - cardGap * (kpiCards.length - 1)) / kpiCards.length;
  const cardHeight = 14.5;

  kpiCards.forEach((card, idx) => {
    const cx = marginX + idx * (cardWidth + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, y, cardWidth, cardHeight, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, cx + 3, y + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5);
    doc.setTextColor(card.color[0], card.color[1], card.color[2]);
    doc.text(card.value, cx + 3, y + 11.5);
  });

  y += cardHeight + 5;

  const getStatusLabel = (it) => {
    if (!it.contacted) return "Belum Dikontak";
    if (it.responded === "yes") return "Merespon";
    if (it.responded === "no") return "Tidak Merespon";
    return "Menunggu Respon";
  };

  const getChannelLabel = (it) => {
    const ch =
      it.contact_channel === "whatsapp"
        ? "WhatsApp"
        : it.contact_channel === "email"
        ? "Email"
        : it.contact_channel === "pipeline_followup"
        ? "Sales Pipeline"
        : "";
    if (!ch && !it.contacted_time_wib) return "—";
    return [ch, it.contacted_time_wib].filter(Boolean).join(" · ");
  };

  const tableRows = items.map((it, idx) => {
    const taskLabel = it.linked_task_number
      ? `${it.linked_task_number}${
          typeof it.linked_task_progress === "number" ? ` (${it.linked_task_progress}%)` : ""
        }`
      : "—";
    return [
      String(idx + 1),
      String(it.company_name || "—"),
      String(it.client_pic_name || "PIC belum diisi"),
      String(it.stage_label || it.stage || "—"),
      getStatusLabel(it),
      getChannelLabel(it),
      taskLabel,
      String(it.notes || "—"),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [
      [
        "#",
        "Perusahaan / Klien",
        "PIC",
        "Stage",
        "Status",
        "Channel & Waktu",
        "Task",
        "Catatan",
      ],
    ],
    body:
      tableRows.length > 0
        ? tableRows
        : [["—", "Belum ada data klien dalam laporan ini.", "", "", "", "", "", ""]],
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [250, 251, 253],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: "center", textColor: [100, 116, 139] },
      1: { cellWidth: 44, fontStyle: "bold" },
      2: { cellWidth: 30 },
      3: { cellWidth: 32 },
      4: { cellWidth: 28, halign: "center", fontStyle: "bold" },
      5: { cellWidth: 32 },
      6: { cellWidth: 26 },
      7: { cellWidth: "auto" },
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index === 4) {
        const val = String(data.cell.raw || "");
        if (val === "Merespon") {
          data.cell.styles.fillColor = [209, 250, 229];
          data.cell.styles.textColor = [6, 95, 70];
        } else if (val === "Tidak Merespon") {
          data.cell.styles.fillColor = [255, 228, 230];
          data.cell.styles.textColor = [159, 18, 57];
        } else if (val === "Menunggu Respon") {
          data.cell.styles.fillColor = [254, 243, 199];
          data.cell.styles.textColor = [146, 64, 14];
        } else {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.textColor = [71, 85, 105];
        }
      }
    },
    didDrawPage(data) {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`Dicetak ${nowStr}`, marginX, pageHeight - 7);
      doc.text(
        `Halaman ${data.pageNumber} dari ${pageCount}`,
        pageWidth - marginX,
        pageHeight - 7,
        { align: "right" }
      );
    },
  });

  const salesSlug =
    salesName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "sales";
  const datePart =
    String(summary.task_date || "").replace(/[^0-9-]/g, "") ||
    new Date().toISOString().slice(0, 10);
  doc.save(`daily-report-${salesSlug}-${datePart}.pdf`);
}

