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
    // calendar / globe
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
  const contentW = pageW - margin * 2;
  const footerH = 19;

  const branding = invoice.branding || {};
  const billTo = invoice.bill_to || {};
  const accentRgb = hexToRgb(branding.accent_color || "#DC2626");
  const darkInk = [39, 39, 42];
  const mutedInk = [90, 96, 108];
  const borderGray = [212, 212, 216];
  const rowFill = [250, 250, 251];
  const stripFill = [212, 212, 216];

  const drawTopBar = () => {
    doc.setFillColor(...accentRgb);
    doc.rect(0, 0, pageW, 5.5, "F");
  };

  const drawBottomFooter = () => {
    const fY = pageH - footerH;
    doc.setFillColor(...accentRgb);
    doc.rect(0, fY, pageW, footerH, "F");

    const textY = fY + 8.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);

    // Left: Address
    drawFooterIcon(doc, "pin", margin + 2, textY + 0.3);
    const addrLines = doc.splitTextToSize(branding.address || "-", 58).slice(0, 2);
    doc.text(addrLines, margin + 6.5, textY);

    // Center: Phone
    const centerIconX = pageW / 2 - 20;
    drawFooterIcon(doc, "phone", centerIconX, textY + 0.3);
    doc.text(`P: ${branding.phone || "-"}`, centerIconX + 4.5, textY + 1);

    // Right: Email / Website
    const rightText = branding.email || branding.website || "-";
    const rightTextW = doc.getTextWidth(rightText);
    const rightIconX = Math.max(pageW / 2 + 24, pageW - margin - rightTextW - 5);
    drawFooterIcon(doc, "mail", rightIconX, textY + 0.3);
    doc.text(rightText, pageW - margin, textY + 1, { align: "right" });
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
      cursorY += boxH + 3;
      hasLogo = true;
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(hasLogo ? 12 : 17);
  doc.setTextColor(...darkInk);
  doc.text(String(branding.company_name || "BEEZY COFFEE SPACE").toUpperCase(), pageW / 2, cursorY + 2, {
    align: "center",
  });
  cursorY += 13;

  // 2-Column Header: Left = BILL TO + 4 icon rows, Right = Invoice/Date/Due + Large INVOICE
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
  const clientHeaderLines = doc.splitTextToSize(clientHeader, 90).slice(0, 2);
  doc.text(clientHeaderLines, margin, bY);
  bY += clientHeaderLines.length * 4.2 + 2;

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
    const wrapped = doc.splitTextToSize(String(row.text), 84).slice(0, 2);
    doc.text(wrapped, margin + 6.2, bY);
    bY += wrapped.length * 3.8 + 1.4;
  }

  // Right Column: Metadata + Giant INVOICE
  const metaLabelX = pageW - margin - 62;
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
    doc.text(String(v), pageW - margin, mY, { align: "right" });
    mY += 4.8;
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

  cursorY = Math.max(bY, mY + 8) + 4;

  // Crimson Horizontal Rule
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.5);
  doc.line(margin, cursorY, pageW - margin, cursorY);
  cursorY += 5.5;

  // Column x positions (total = 174mm on A4 with 18mm margins)
  const colNoCenter = margin + 7;
  const colDescX = margin + 18;
  const colDescW = 76;
  const colQtyCenter = margin + 104;
  const colUnitRight = margin + 138;
  const colAmtRight = pageW - margin - 4;

  const drawItemsHeader = (yPos) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.setTextColor(...accentRgb);
    doc.text("NO", colNoCenter, yPos, { align: "center" });
    doc.text("Description", colDescX, yPos);
    doc.text("QTY", colQtyCenter, yPos, { align: "center" });
    doc.text("Unit Price", colUnitRight, yPos, { align: "right" });
    doc.text("Amount", colAmtRight, yPos, { align: "right" });
    return yPos + 3.5;
  };

  cursorY = drawItemsHeader(cursorY);

  // Individual Rectangular Item Cards (Matching reference template)
  const itemsList =
    Array.isArray(invoice.items) && invoice.items.length > 0
      ? invoice.items
      : [{ description: "Event Space Package", details: "", qty: 1, unit_price: 0, amount: 0 }];

  for (let idx = 0; idx < itemsList.length; idx++) {
    const it = itemsList[idx];
    const titleLines = doc.splitTextToSize(String(it.description || "-"), colDescW);
    const detailLines = it.details ? doc.splitTextToSize(String(it.details), colDescW) : [];
    const totalLines = titleLines.length + detailLines.length;
    const rowH = Math.max(8.5, 4.4 + totalLines * 3.8);

    if (cursorY + rowH > pageH - footerH - 18) {
      drawBottomFooter();
      doc.addPage();
      drawTopBar();
      cursorY = drawItemsHeader(16);
    }

    doc.setFillColor(...rowFill);
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.28);
    doc.rect(margin, cursorY, contentW, rowH, "FD");

    const textBaseY = cursorY + 5.2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...darkInk);
    doc.text(String(idx + 1), colNoCenter, textBaseY, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.text(titleLines, colDescX, textBaseY);
    if (detailLines.length > 0) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.4);
      doc.setTextColor(...mutedInk);
      doc.text(detailLines, colDescX, textBaseY + titleLines.length * 3.8);
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...darkInk);
    doc.text(String(it.qty ?? 1), colQtyCenter, textBaseY, { align: "center" });
    doc.text(formatRupiah(it.unit_price), colUnitRight, textBaseY, { align: "right" });

    doc.setFont("helvetica", "bold");
    doc.text(
      formatRupiah(it.amount ?? Math.round((Number(it.qty) || 1) * (Number(it.unit_price) || 0))),
      colAmtRight,
      textBaseY,
      { align: "right" }
    );

    cursorY += rowH + 1.8;
  }

  cursorY += 5;

  // Ensure space for bottom Terms + Totals + Bank Strip + Thank You + Footer
  if (cursorY > pageH - footerH - 72) {
    drawBottomFooter();
    doc.addPage();
    drawTopBar();
    cursorY = 18;
  }

  // Middle-Bottom 2-Column Split: Terms & Conditions (Left) + Totals & Red TOTAL Bar (Right)
  const blockStartY = cursorY;

  // Left: Terms & Conditions
  const termsW = contentW * 0.52;
  let tLeftY = blockStartY + 2;
  doc.setFont("helvetica", "bolditalic");
  doc.setFontSize(11);
  doc.setTextColor(...darkInk);
  doc.text("Terms & Conditions", margin, tLeftY);
  tLeftY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(...mutedInk);
  const termsText = invoice.terms || "Payment is due within 3 days before event date.";
  const termsLines = doc.splitTextToSize(termsText, termsW).slice(0, 5);
  doc.text(termsLines, margin, tLeftY);
  tLeftY += termsLines.length * 3.8 + 2.5;

  if (invoice.notes) {
    const noteLines = doc.splitTextToSize(invoice.notes, termsW).slice(0, 3);
    doc.setFontSize(7.8);
    doc.text(noteLines, margin, tLeftY);
    tLeftY += noteLines.length * 3.6;
  }

  // Right: Sub Total, Discount, Taxes, DP Paid + Solid Red TOTAL Bar + Dark Underline
  const rLabelX = margin + contentW * 0.6;
  const rBarX = rLabelX - 4;
  const rBarW = pageW - margin - rBarX;
  let tRightY = blockStartY;

  const summaryRows = [["Sub Total", formatRupiah(invoice.subtotal)]];
  if (Number(invoice.discount_amount) > 0) {
    summaryRows.push(["Discount", `- ${formatRupiah(invoice.discount_amount)}`]);
  }
  const taxAndSvcAmt = (Number(invoice.tax_amount) || 0) + (Number(invoice.service_amount) || 0);
  summaryRows.push(["Taxes", formatRupiah(taxAndSvcAmt)]);
  if (invoice.invoice_type === "settlement" && Number(invoice.dp_deduction) > 0) {
    summaryRows.push(["DP Paid", `- ${formatRupiah(invoice.dp_deduction)}`]);
  }

  for (const [label, val] of summaryRows) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(...mutedInk);
    doc.text(label, rLabelX, tRightY);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkInk);
    doc.text(val, pageW - margin - 2, tRightY, { align: "right" });
    tRightY += 5.5;
  }

  tRightY += 1.5;
  doc.setFillColor(...accentRgb);
  doc.rect(rBarX, tRightY - 4.2, rBarW, 9.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text("TOTAL", rBarX + 4, tRightY + 1.8);
  doc.text(formatRupiah(invoice.amount_due), pageW - margin - 3, tRightY + 1.8, { align: "right" });

  // Signature dark underline right beneath the red TOTAL bar
  doc.setDrawColor(...darkInk);
  doc.setLineWidth(0.65);
  doc.line(rBarX, tRightY + 6.5, pageW - margin, tRightY + 6.5);
  tRightY += 10;

  cursorY = Math.max(tLeftY, tRightY) + 8;

  // Full-Width Light Gray Bank Transfer Strip
  doc.setFillColor(...stripFill);
  doc.rect(margin, cursorY, contentW, 10, "F");
  const bankLine = [
    branding.bank_name || "BCA",
    branding.account_number || "-",
    branding.account_holder ? `a.n. ${branding.account_holder}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(...darkInk);
  doc.text("Bank Transfer : ", margin + 5, cursorY + 6.3);
  const btPrefixW = doc.getTextWidth("Bank Transfer : ");
  doc.setFont("helvetica", "normal");
  doc.text(bankLine, margin + 5 + btPrefixW, cursorY + 6.3);

  const infoLabel = branding.qris_note ? "QRIS / Info : " : "Email : ";
  const infoValue = branding.qris_note || branding.email || "-";
  const infoFullW = doc.getTextWidth(infoLabel + infoValue);
  const infoStartX = Math.max(pageW / 2 + 6, pageW - margin - 5 - infoFullW);
  doc.setFont("helvetica", "bold");
  doc.text(infoLabel, infoStartX, cursorY + 6.3);
  doc.setFont("helvetica", "normal");
  doc.text(infoValue, pageW - margin - 5, cursorY + 6.3, { align: "right" });

  cursorY += 17;

  // Centered "Thanks for your Business!" Between Horizontal Rules
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.3);
  doc.line(margin, cursorY, pageW - margin, cursorY);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(13.5);
  doc.setTextColor(...darkInk);
  doc.text(invoice.thank_you_note || "Thanks for your Business!", pageW / 2, cursorY + 8, {
    align: "center",
  });
  doc.line(margin, cursorY + 12.5, pageW - margin, cursorY + 12.5);

  // Full-Bleed Solid Accent Footer Bar
  drawBottomFooter();

  const safeFilename = String(invoice.invoice_number || "invoice-booking")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);
  doc.save(`${safeFilename}.pdf`);
}
