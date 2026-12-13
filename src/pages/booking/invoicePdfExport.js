import { jsPDF } from "jspdf";
import { formatDateLongId, formatRupiah, resolveBookingMediaUrl } from "./bookingAssets";

function hexToRgb(hex = "#DC2626") {
  const clean = String(hex || "#DC2626").replace("#", "");
  if (clean.length !== 6) return [220, 38, 38];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [220, 38, 38];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

async function loadImageAsPngDataUrl(url) {
  if (!url) return null;
  try {
    const resp = await fetch(url, { credentials: "include" });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objUrl;
      });
      const maxDim = 480;
      const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round((img.width || 100) * ratio));
      const h = Math.max(1, Math.round((img.height || 100) * ratio));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, w, h);
      return { dataUrl: canvas.toDataURL("image/png"), width: w, height: h };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

function fitTextSingleLine(doc, text, maxWidth, baseFontSize, minFontSize = 6.5) {
  const str = String(text ?? "");
  let size = baseFontSize;
  doc.setFontSize(size);
  while (size > minFontSize && doc.getTextWidth(str) > maxWidth) {
    size = Math.max(minFontSize, +(size - 0.4).toFixed(1));
    doc.setFontSize(size);
  }
  let output = str;
  if (doc.getTextWidth(output) > maxWidth) {
    while (output.length > 1 && doc.getTextWidth(`${output}...`) > maxWidth) {
      output = output.slice(0, -1);
    }
    output = `${output}...`;
  }
  return { text: output, fontSize: size, width: doc.getTextWidth(output) };
}

function splitParagraphLines(doc, rawText, maxWidth) {
  const normalized = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const paragraphs = normalized.split("\n");
  const lines = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    const wrapped = doc.splitTextToSize(para.trim(), maxWidth);
    for (const w of wrapped) lines.push(w);
  }
  return lines;
}

// Clean vector glyph badges for BILL TO and Footer icons (zero missing-glyph boxes in jsPDF)
function drawBillToBadge(doc, kind, cx, cy, darkRgb) {
  doc.setFillColor(...darkRgb);
  doc.circle(cx, cy, 2.0, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.32);

  if (kind === "phone") {
    doc.line(cx - 0.65, cy - 0.85, cx - 0.25, cy - 0.45);
    doc.line(cx - 0.65, cy - 0.85, cx - 0.65, cy + 0.35);
    doc.line(cx - 0.65, cy + 0.35, cx + 0.55, cy + 0.85);
    doc.line(cx + 0.15, cy + 0.45, cx + 0.55, cy + 0.85);
  } else if (kind === "mail") {
    doc.rect(cx - 1.0, cy - 0.7, 2.0, 1.4, "S");
    doc.line(cx - 1.0, cy - 0.7, cx, cy + 0.15);
    doc.line(cx + 1.0, cy - 0.7, cx, cy + 0.15);
  } else if (kind === "pin") {
    doc.circle(cx, cy - 0.3, 0.7, "S");
    doc.line(cx - 0.6, cy + 0.1, cx, cy + 1.05);
    doc.line(cx + 0.6, cy + 0.1, cx, cy + 1.05);
  } else {
    doc.circle(cx, cy, 0.95, "S");
    doc.line(cx - 0.95, cy, cx + 0.95, cy);
    doc.line(cx, cy - 0.95, cx, cy + 0.95);
  }
}

function drawFooterIcon(doc, kind, cx, cy) {
  doc.setDrawColor(255, 255, 255);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.38);

  if (kind === "pin") {
    doc.circle(cx, cy - 0.6, 1.15, "S");
    doc.line(cx - 0.95, cy - 0.05, cx, cy + 1.65);
    doc.line(cx + 0.95, cy - 0.05, cx, cy + 1.65);
  } else if (kind === "phone") {
    doc.roundedRect(cx - 1.05, cy - 1.5, 2.1, 3.0, 0.35, 0.35, "S");
    doc.line(cx - 0.35, cy + 1.05, cx + 0.35, cy + 1.05);
  } else {
    doc.circle(cx, cy, 1.55, "S");
    doc.line(cx - 1.55, cy, cx + 1.55, cy);
    doc.line(cx, cy - 1.55, cx, cy + 1.55);
  }
}

export async function exportBookingInvoicePdf(invoice, roomSlug = "") {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 18;
  const contentW = pageW - margin * 2; // 174mm
  const footerH = 19;

  const branding = invoice.branding || {};
  const billTo = invoice.bill_to || {};
  const accentRgb = hexToRgb(branding.accent_color || "#DC2626");
  const darkInk = [39, 39, 42];
  const mutedInk = [90, 96, 108];
  const borderGray = [212, 212, 216];
  const rowFill = [250, 250, 251];
  const stripFill = [228, 228, 231];

  const drawTopBar = () => {
    doc.setFillColor(...accentRgb);
    doc.rect(0, 0, pageW, 5.5, "F");
  };

  const drawBottomFooter = () => {
    const fY = pageH - footerH;
    doc.setFillColor(...accentRgb);
    doc.rect(0, fY, pageW, footerH, "F");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);

    // Divide 174mm into 3 strict non-overlapping zones with 6mm gutters:
    // Left (Address):   [18..76]  (58mm)
    // Center (Phone):   [82..130] (48mm)
    // Right (Email):    [136..192](56mm)
    const addrRaw = String(branding.address || "-").trim() || "-";
    const addrLines = doc.splitTextToSize(addrRaw, 50).slice(0, 2);
    const leftBaseY = addrLines.length > 1 ? fY + 7.8 : fY + 10.2;
    drawFooterIcon(doc, "pin", margin + 2, leftBaseY - 0.8);
    doc.text(addrLines, margin + 6.5, leftBaseY, { lineHeightFactor: 1.25 });

    // Center: Phone (bounded within 82..130)
    const centerZoneX = margin + 64; // 82mm
    const centerZoneW = 48;
    const phoneStr = `P: ${String(branding.phone || "-").trim() || "-"}`;
    const fittedPhone = fitTextSingleLine(doc, phoneStr, centerZoneW - 6, 8, 6.5);
    const phoneBlockW = 4.5 + fittedPhone.width;
    const phoneIconX = centerZoneX + Math.max(0, (centerZoneW - phoneBlockW) / 2);
    const centerBaseY = fY + 10.2;
    doc.setFontSize(fittedPhone.fontSize);
    drawFooterIcon(doc, "phone", phoneIconX, centerBaseY - 0.9);
    doc.text(fittedPhone.text, phoneIconX + 4.2, centerBaseY);

    // Right: Email / Website (bounded within 136..192)
    doc.setFontSize(8);
    const rightRaw = String(branding.email || branding.website || "-").trim() || "-";
    const fittedRight = fitTextSingleLine(doc, rightRaw, 49, 8, 6.5);
    const rightIconX = pageW - margin - fittedRight.width - 4.2;
    doc.setFontSize(fittedRight.fontSize);
    drawFooterIcon(doc, branding.email ? "mail" : "globe", rightIconX, centerBaseY - 0.9);
    doc.text(fittedRight.text, pageW - margin, centerBaseY, { align: "right" });
  };

  drawTopBar();

  // Centered Logo & Brand Wordmark
  let cursorY = 16;
  const logoSrc = resolveBookingMediaUrl(branding.logo_url, roomSlug);
  let hasLogo = false;
  if (logoSrc) {
    const loadedLogo = await loadImageAsPngDataUrl(logoSrc);
    if (loadedLogo?.dataUrl) {
      const boxH = 12;
      const boxW = Math.min(34, (loadedLogo.width / loadedLogo.height) * boxH);
      doc.addImage(loadedLogo.dataUrl, "PNG", (pageW - boxW) / 2, cursorY - 2, boxW, boxH);
      cursorY += boxH + 3.5;
      hasLogo = true;
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(hasLogo ? 12 : 17);
  doc.setTextColor(...darkInk);
  const brandTitle = String(branding.company_name || "BEEZY COFFEE SPACE").toUpperCase();
  const brandLines = doc.splitTextToSize(brandTitle, contentW - 16).slice(0, 2);
  doc.text(brandLines, pageW / 2, cursorY + 2, { align: "center" });
  cursorY += brandLines.length * (hasLogo ? 5 : 6.8) + 6;

  // 2-Column Header:
  // Left = BILL TO [margin..margin+92] (18..110)
  // Right = Invoice Meta + Giant INVOICE [margin+102..pageW-margin] (120..192)
  const leftStartY = cursorY;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...darkInk);
  doc.text("BILL TO", margin, cursorY);
  let bY = cursorY + 5.5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...darkInk);
  const clientHeader = billTo.organization
    ? `${billTo.name || "-"} — ${billTo.organization}`
    : billTo.name || "-";
  const clientHeaderLines = doc.splitTextToSize(clientHeader, 90).slice(0, 3);
  doc.text(clientHeaderLines, margin, bY);
  bY += clientHeaderLines.length * 4.3 + 2;

  const billRows = [
    { kind: "phone", text: billTo.phone || "-" },
    { kind: "mail", text: billTo.email || "-" },
    { kind: "pin", text: billTo.address || "-" },
    { kind: "globe", text: billTo.event_summary || "-" },
  ];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(...mutedInk);
  for (const row of billRows) {
    drawBillToBadge(doc, row.kind, margin + 2, bY - 0.9, darkInk);
    const wrapped = doc.splitTextToSize(String(row.text), 83).slice(0, 3);
    doc.text(wrapped, margin + 6.2, bY);
    bY += wrapped.length * 3.8 + 1.4;
  }

  // Right Column: Metadata + Giant INVOICE (bounded inside 120..192)
  const metaZoneLeft = margin + 102; // 120mm (10mm clear gutter after 110mm)
  const metaLabelX = metaZoneLeft;
  const metaValueMaxW = pageW - margin - (metaLabelX + 22); // 50mm for values
  let mY = leftStartY - 1;
  const metaRows = [
    ["Invoice", invoice.invoice_number ? `#${invoice.invoice_number}` : "#AUTO"],
    ["Invoice Date", formatDateLongId(invoice.issue_date)],
    ["Due Date", formatDateLongId(invoice.due_date)],
  ];
  for (const [k, v] of metaRows) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...darkInk);
    doc.text(k, metaLabelX, mY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...mutedInk);
    const fittedMeta = fitTextSingleLine(doc, String(v), metaValueMaxW, 8.5, 6.8);
    doc.setFontSize(fittedMeta.fontSize);
    doc.text(fittedMeta.text, pageW - margin, mY, { align: "right" });
    mY += 4.9;
  }

  mY += 9;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(28);
  doc.setTextColor(...darkInk);
  doc.text("INVOICE", pageW - margin, mY, { align: "right" });

  const statusText =
    invoice.status === "paid"
      ? "PAID"
      : invoice.status === "dp_paid"
        ? "DP PAID"
        : invoice.status === "void"
          ? "VOID"
          : "UNPAID";
  const typeShort =
    invoice.invoice_type === "dp"
      ? "BOOKING FEE (DP)"
      : invoice.invoice_type === "settlement"
        ? "PELUNASAN"
        : "FULL PAYMENT";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...accentRgb);
  doc.text(`${typeShort}  ·  ${statusText}`, pageW - margin, mY + 5, { align: "right" });

  cursorY = Math.max(bY, mY + 8.5) + 4;

  // Crimson Horizontal Rule
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.5);
  doc.line(margin, cursorY, pageW - margin, cursorY);
  cursorY += 5.5;

  // Non-overlapping Table Columns (total = 174mm on A4 with 18mm margins):
  // NO:         center margin+6.5   (24.5) [18..31]
  // Description:left  margin+14.5   (32.5), w=72  [32.5..104.5]
  // QTY:        center margin+93    (111)  [106..116]
  // Unit Price: right  margin+133.5 (151.5), maxW=31 [120.5..151.5]
  // Amount:     right  pageW-margin-3.5 (188.5), maxW=33 [155.5..188.5]
  const colNoCenter = margin + 6.5;
  const colDescX = margin + 14.5;
  const colDescW = 72;
  const colQtyCenter = margin + 93;
  const colUnitRight = margin + 133.5;
  const colUnitMaxW = 31;
  const colAmtRight = pageW - margin - 3.5;
  const colAmtMaxW = 33;

  const drawItemsHeader = (yPos) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.setTextColor(...accentRgb);
    doc.text("NO", colNoCenter, yPos, { align: "center" });
    doc.text("Description", colDescX, yPos);
    doc.text("QTY", colQtyCenter, yPos, { align: "center" });
    doc.text("Unit Price", colUnitRight, yPos, { align: "right" });
    doc.text("Amount", colAmtRight, yPos, { align: "right" });
    return yPos + 3.8;
  };

  cursorY = drawItemsHeader(cursorY);

  const itemsList =
    Array.isArray(invoice.items) && invoice.items.length > 0
      ? invoice.items
      : [{ description: "-", details: "", qty: 1, unit_price: 0, amount: 0 }];

  for (let idx = 0; idx < itemsList.length; idx++) {
    const it = itemsList[idx];
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    const titleLines = doc.splitTextToSize(String(it.description || "-"), colDescW);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.4);
    const detailLines = it.details ? doc.splitTextToSize(String(it.details), colDescW) : [];

    const titleBlockH = titleLines.length * 4.0;
    const detailGap = detailLines.length > 0 ? 0.6 : 0;
    const detailBlockH = detailLines.length * 3.5;
    const rowH = Math.max(10.5, 4.0 + titleBlockH + detailGap + detailBlockH + 2.4);

    if (cursorY + rowH > pageH - footerH - 16) {
      drawBottomFooter();
      doc.addPage();
      drawTopBar();
      cursorY = drawItemsHeader(16);
    }

    doc.setFillColor(...rowFill);
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.28);
    doc.rect(margin, cursorY, contentW, rowH, "FD");

    const textBaseY = cursorY + 5.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...darkInk);
    doc.text(String(idx + 1), colNoCenter, textBaseY, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(titleLines, colDescX, textBaseY, { lineHeightFactor: 1.15 });
    if (detailLines.length > 0) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.4);
      doc.setTextColor(...mutedInk);
      doc.text(detailLines, colDescX, textBaseY + titleBlockH + detailGap, { lineHeightFactor: 1.15 });
    }

    doc.setFont("helvetica", "normal");
    doc.setTextColor(...darkInk);
    const fittedQty = fitTextSingleLine(doc, String(it.qty ?? 1), 12, 8.5, 6.8);
    doc.setFontSize(fittedQty.fontSize);
    doc.text(fittedQty.text, colQtyCenter, textBaseY, { align: "center" });

    const fittedUnit = fitTextSingleLine(doc, formatRupiah(it.unit_price), colUnitMaxW, 8.5, 6.5);
    doc.setFontSize(fittedUnit.fontSize);
    doc.text(fittedUnit.text, colUnitRight, textBaseY, { align: "right" });

    doc.setFont("helvetica", "bold");
    const rowAmt = it.amount ?? Math.round((Number(it.qty) || 0) * (Number(it.unit_price) || 0));
    const fittedAmt = fitTextSingleLine(doc, formatRupiah(rowAmt), colAmtMaxW, 8.5, 6.5);
    doc.setFontSize(fittedAmt.fontSize);
    doc.text(fittedAmt.text, colAmtRight, textBaseY, { align: "right" });

    cursorY += rowH + 2.0;
  }

  cursorY += 5;

  // --- Pre-measure bottom sections so they NEVER overlap the footer or clip mid-sentence ---
  const termsW = 88; // [18..106]
  const rawTerms = String(invoice.terms || "").trim();
  const rawNotes = String(invoice.notes || "").trim();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.1);
  const termsLines = rawTerms ? splitParagraphLines(doc, rawTerms, termsW) : [];
  doc.setFontSize(7.8);
  const noteLines = rawNotes ? splitParagraphLines(doc, rawNotes, termsW) : [];

  let estLeftH = 0;
  if (termsLines.length > 0) {
    estLeftH += 6.5 + termsLines.length * 3.8 + 2.5;
  }
  if (noteLines.length > 0) {
    estLeftH += noteLines.length * 3.6 + 2;
  }

  const taxAndSvcAmt = (Number(invoice.tax_amount) || 0) + (Number(invoice.service_amount) || 0);
  const taxBreakdownParts = [];
  if (Number(invoice.service_percent) > 0) taxBreakdownParts.push(`Svc ${Number(invoice.service_percent)}%`);
  if (Number(invoice.tax_percent) > 0) taxBreakdownParts.push(`PPN ${Number(invoice.tax_percent)}%`);
  const taxLabel = taxBreakdownParts.length > 0 ? `Taxes (${taxBreakdownParts.join(" + ")})` : "Taxes";

  const summaryRows = [["Sub Total", formatRupiah(invoice.subtotal)]];
  if (Number(invoice.discount_amount) > 0) {
    summaryRows.push(["Discount", `- ${formatRupiah(invoice.discount_amount)}`]);
  }
  summaryRows.push([taxLabel, formatRupiah(taxAndSvcAmt)]);
  if (invoice.invoice_type === "settlement" && Number(invoice.dp_deduction) > 0) {
    summaryRows.push(["DP Paid", `- ${formatRupiah(invoice.dp_deduction)}`]);
  }
  const estRightH = summaryRows.length * 5.6 + 13;
  const termsTotalsH = Math.max(estLeftH, estRightH);

  // Measure Bank Transfer Strip
  const bankParts = [
    String(branding.bank_name || "").trim(),
    String(branding.account_number || "").trim(),
    String(branding.account_holder || "").trim() ? `a.n. ${String(branding.account_holder).trim()}` : "",
  ].filter(Boolean);
  const bankLine = bankParts.join(" · ");

  const qrisTrimmed = String(branding.qris_note || "").trim();
  const emailTrimmed = String(branding.email || "").trim();
  const infoLabel = qrisTrimmed ? "QRIS / Info :" : emailTrimmed ? "Email :" : "";
  const infoValue = qrisTrimmed || emailTrimmed || "";
  const hasBankLeft = bankLine.length > 0;
  const hasBankRight = infoValue.length > 0;
  const hasBankStrip = hasBankLeft || hasBankRight;

  const stripPadX = 4.5;
  const stripGutter = 9;
  const twoColW = (contentW - stripPadX * 2 - stripGutter) / 2; // 78mm each
  const fullColW = contentW - stripPadX * 2; // 165mm

  const measureStripColumn = (label, value, maxW) => {
    if (!value) return { inline: true, lines: [], height: 0 };
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.1);
    const labelW = doc.getTextWidth(label + " ");
    doc.setFont("helvetica", "normal");
    const valW = doc.getTextWidth(value);
    if (labelW + valW <= maxW) {
      return { inline: true, label, value, lines: [], height: 10.5 };
    }
    const wrapped = doc.splitTextToSize(value, maxW);
    return {
      inline: false,
      label,
      value,
      lines: wrapped,
      height: 4.5 + 3.8 + wrapped.length * 3.7 + 2.8,
    };
  };

  const leftBox = hasBankLeft
    ? measureStripColumn("Bank Transfer :", bankLine, hasBankRight ? twoColW : fullColW)
    : { inline: true, lines: [], height: 0 };
  const rightBox = hasBankRight
    ? measureStripColumn(infoLabel, infoValue, hasBankLeft ? twoColW : fullColW)
    : { inline: true, lines: [], height: 0 };
  const bankStripH = hasBankStrip ? Math.max(10.5, leftBox.height, rightBox.height) : 0;

  // Measure Thank You Block
  const rawThankYou = String(invoice.thank_you_note || "").trim();
  doc.setFont("helvetica", "italic");
  doc.setFontSize(13.5);
  const thankYouLines = rawThankYou ? doc.splitTextToSize(rawThankYou, contentW - 16) : [];
  const thankYouH = thankYouLines.length > 0 ? 5.5 + thankYouLines.length * 5.8 + 4.5 : 0;

  const totalBottomH =
    termsTotalsH +
    (hasBankStrip ? 7 + bankStripH : 0) +
    (thankYouH > 0 ? 7 + thankYouH : 0);

  if (cursorY + totalBottomH > pageH - footerH - 8) {
    drawBottomFooter();
    doc.addPage();
    drawTopBar();
    cursorY = 18;
  }

  // --- Draw Middle-Bottom 2-Column Split: Terms & Notes (Left) + Totals (Right) ---
  const blockStartY = cursorY;
  let tLeftY = blockStartY + 1.5;

  if (termsLines.length > 0) {
    doc.setFont("helvetica", "bolditalic");
    doc.setFontSize(11);
    doc.setTextColor(...darkInk);
    doc.text("Terms & Conditions", margin, tLeftY);
    tLeftY += 5.2;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.1);
    doc.setTextColor(...mutedInk);
    for (const line of termsLines) {
      if (tLeftY > pageH - footerH - 12) {
        drawBottomFooter();
        doc.addPage();
        drawTopBar();
        tLeftY = 18;
      }
      if (line === "") {
        tLeftY += 2.2;
      } else {
        doc.text(line, margin, tLeftY);
        tLeftY += 3.8;
      }
    }
    tLeftY += 2.5;
  }

  if (noteLines.length > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(...mutedInk);
    for (const line of noteLines) {
      if (tLeftY > pageH - footerH - 12) {
        drawBottomFooter();
        doc.addPage();
        drawTopBar();
        tLeftY = 18;
      }
      if (line === "") {
        tLeftY += 2.0;
      } else {
        doc.text(line, margin, tLeftY);
        tLeftY += 3.6;
      }
    }
  }

  // Right Column: Summary + Red TOTAL Bar ([margin+98..pageW-margin] = [116..192])
  const rBarX = margin + 98; // 116mm (10mm gutter after 106mm)
  const rBarW = pageW - margin - rBarX; // 76mm
  const rLabelX = rBarX + 2;
  const rValRight = pageW - margin - 2;
  let tRightY = blockStartY;

  for (const [label, val] of summaryRows) {
    doc.setFont("helvetica", "bold");
    const fittedVal = fitTextSingleLine(doc, val, 30, 8.8, 6.8);
    const maxLabelW = rBarW - 4 - fittedVal.width - 3;

    doc.setFont("helvetica", "normal");
    const fittedLabel = fitTextSingleLine(doc, label, Math.max(20, maxLabelW), 8.8, 6.8);
    doc.setFontSize(fittedLabel.fontSize);
    doc.setTextColor(...mutedInk);
    doc.text(fittedLabel.text, rLabelX, tRightY);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(fittedVal.fontSize);
    doc.setTextColor(...darkInk);
    doc.text(fittedVal.text, rValRight, tRightY, { align: "right" });
    tRightY += 5.6;
  }

  tRightY += 1.5;
  doc.setFillColor(...accentRgb);
  doc.rect(rBarX, tRightY - 4.2, rBarW, 9.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10.5);
  doc.text("TOTAL", rBarX + 4, tRightY + 1.8);
  const fittedTotal = fitTextSingleLine(doc, formatRupiah(invoice.amount_due), rBarW - 24, 10.5, 7.5);
  doc.setFontSize(fittedTotal.fontSize);
  doc.text(fittedTotal.text, pageW - margin - 3, tRightY + 1.8, { align: "right" });

  doc.setDrawColor(...darkInk);
  doc.setLineWidth(0.65);
  doc.line(rBarX, tRightY + 6.5, pageW - margin, tRightY + 6.5);
  tRightY += 10;

  cursorY = Math.max(tLeftY, tRightY) + 7;

  // --- Draw Bank Transfer Strip (Strict non-overlapping 2 columns, auto-expands height) ---
  if (hasBankStrip) {
    if (cursorY + bankStripH > pageH - footerH - 8) {
      drawBottomFooter();
      doc.addPage();
      drawTopBar();
      cursorY = 18;
    }

    doc.setFillColor(...stripFill);
    doc.rect(margin, cursorY, contentW, bankStripH, "F");

    const drawStripCol = (box, x, alignRightIfInline = false, rightEdgeX = 0) => {
      if (!box || box.height === 0) return;
      doc.setFontSize(8.1);
      doc.setTextColor(...darkInk);
      if (box.inline) {
        const y = cursorY + bankStripH / 2 + 1.1;
        if (alignRightIfInline) {
          doc.setFont("helvetica", "normal");
          const valW = doc.getTextWidth(box.value);
          doc.setFont("helvetica", "bold");
          const lblW = doc.getTextWidth(box.label + " ");
          const startX = Math.max(x, rightEdgeX - lblW - valW);
          doc.text(box.label, startX, y);
          doc.setFont("helvetica", "normal");
          doc.text(box.value, rightEdgeX, y, { align: "right" });
        } else {
          doc.setFont("helvetica", "bold");
          const lblW = doc.getTextWidth(box.label + " ");
          doc.text(box.label, x, y);
          doc.setFont("helvetica", "normal");
          doc.text(box.value, x + lblW, y);
        }
      } else {
        let y = cursorY + 5.0;
        doc.setFont("helvetica", "bold");
        doc.text(box.label, x, y);
        y += 3.9;
        doc.setFont("helvetica", "normal");
        doc.text(box.lines, x, y, { lineHeightFactor: 1.2 });
      }
    };

    if (hasBankLeft) {
      drawStripCol(leftBox, margin + stripPadX, false);
    }
    if (hasBankRight) {
      const rightStartX = hasBankLeft ? margin + stripPadX + twoColW + stripGutter : margin + stripPadX;
      drawStripCol(rightBox, rightStartX, true, pageW - margin - stripPadX);
    }

    cursorY += bankStripH + 7;
  }

  // --- Draw Centered Thank You Note ---
  if (thankYouLines.length > 0) {
    if (cursorY + thankYouH > pageH - footerH - 6) {
      drawBottomFooter();
      doc.addPage();
      drawTopBar();
      cursorY = 18;
    }
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.3);
    doc.line(margin, cursorY, pageW - margin, cursorY);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(13.5);
    doc.setTextColor(...darkInk);
    doc.text(thankYouLines, pageW / 2, cursorY + 7.5, {
      align: "center",
      lineHeightFactor: 1.2,
    });
    const ruleBottomY = cursorY + 7.5 + thankYouLines.length * 5.2 + 1.5;
    doc.line(margin, ruleBottomY, pageW - margin, ruleBottomY);
  }

  // Full-Bleed Solid Accent Footer Bar
  drawBottomFooter();

  const safeFilename = String(invoice.invoice_number || "invoice-booking")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);
  doc.save(`${safeFilename}.pdf`);
}
