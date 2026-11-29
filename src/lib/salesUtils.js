export const SALES_STAGES = [
  {
    key: "lead",
    label: "Lead Masuk",
    shortLabel: "Lead",
    order: 1,
    progressPct: 10,
    columnColor: "#F0F4FA",
    defaultMaxDays: 5,
    exitCriteria: "Klien sudah merespons dan jadwal meeting awal sudah disepakati",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    dotClass: "bg-slate-500",
  },
  {
    key: "initial_meeting",
    label: "Meeting Awal",
    shortLabel: "Meeting",
    order: 2,
    progressPct: 20,
    columnColor: "#E0F2FE",
    defaultMaxDays: 7,
    exitCriteria: "Meeting terlaksana dan kebutuhan bisnis utama klien sudah tercatat",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60",
    dotClass: "bg-sky-500",
  },
  {
    key: "qualification",
    label: "Kualifikasi",
    shortLabel: "Kualifikasi",
    order: 3,
    progressPct: 30,
    columnColor: "#ECFEFF",
    defaultMaxDays: 7,
    exitCriteria: "Skala kebutuhan, estimasi anggaran, dan pengambil keputusan sudah jelas",
    badgeClass: "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-800/60",
    dotClass: "bg-cyan-500",
  },
  {
    key: "nda",
    label: "NDA (Legal)",
    shortLabel: "NDA",
    order: 4,
    progressPct: 40,
    columnColor: "#EEF2FF",
    defaultMaxDays: 10,
    exitCriteria: "Draf NDA sudah ditandatangani (boleh berjalan paralel dengan proposal awal)",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60",
    dotClass: "bg-indigo-500",
  },
  {
    key: "poc",
    label: "POC / Uji Coba",
    shortLabel: "POC",
    order: 5,
    progressPct: 55,
    columnColor: "#F5F3FF",
    defaultMaxDays: 14,
    exitCriteria: "Hasil uji coba teknis disetujui oleh tim klien",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60",
    dotClass: "bg-violet-500",
  },
  {
    key: "proposal_negotiation",
    label: "Proposal & Nego",
    shortLabel: "Proposal",
    order: 6,
    progressPct: 70,
    columnColor: "#FEF3C7",
    defaultMaxDays: 10,
    exitCriteria: "Harga akhir dan ruang lingkup kerja sama disepakati kedua pihak",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
    dotClass: "bg-amber-500",
  },
  {
    key: "pks",
    label: "PKS (Kontrak)",
    shortLabel: "PKS",
    order: 7,
    progressPct: 80,
    columnColor: "#F3E8FF",
    defaultMaxDays: 14,
    exitCriteria: "Perjanjian Kerja Sama (PKS) sudah final dan ditandatangani",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60",
    dotClass: "bg-purple-500",
  },
  {
    key: "po_invoice",
    label: "PO & Invoice",
    shortLabel: "PO / Invoice",
    order: 8,
    progressPct: 90,
    columnColor: "#FFEDD5",
    defaultMaxDays: 14,
    exitCriteria: "PO diterima dan tagihan invoice sudah diterbitkan ke klien",
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60",
    dotClass: "bg-orange-500",
  },
  {
    key: "closed_won",
    label: "Closed Won",
    shortLabel: "Closed Won",
    order: 9,
    progressPct: 100,
    columnColor: "#DCFCE7",
    defaultMaxDays: 365,
    exitCriteria: "Deal selesai dan masuk siklus pendampingan klien aktif",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
    dotClass: "bg-emerald-500",
  },
  {
    key: "closed_lost",
    label: "Closed Lost",
    shortLabel: "Closed Lost",
    order: 10,
    progressPct: 0,
    columnColor: "#FFE4E6",
    defaultMaxDays: 90,
    exitCriteria: "Wajib mencatat alasan batal dan otomatis masuk jadwal sapa ulang 90 hari",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
    dotClass: "bg-rose-500",
  },
];

export const STAGE_MAP = Object.fromEntries(SALES_STAGES.map((s) => [s.key, s]));

export const BOTTLENECK_OPTIONS = [
  { key: "none", label: "Lancar (Tanpa Hambatan)", tone: "emerald" },
  { key: "no_response", label: "Klien Belum Membalas", tone: "amber" },
  { key: "no_reply", label: "Klien Belum Membalas", tone: "amber" },
  { key: "client_slow_response", label: "Respons Klien Lambat (Nurture)", tone: "amber" },
  { key: "waiting_legal", label: "Menunggu Review Legal (NDA / PKS)", tone: "indigo" },
  { key: "waiting_poc", label: "Menunggu Uji Coba Teknis (POC)", tone: "violet" },
  { key: "price_negotiation", label: "Negosiasi Harga & Kuota", tone: "amber" },
  { key: "budget_approval", label: "Menunggu Persetujuan Anggaran Klien", tone: "amber" },
  { key: "waiting_po_finance", label: "Menunggu PO / Pembayaran Tagihan", tone: "rose" },
  { key: "invoice_overdue", label: "Tagihan Invoice Lewat Jatuh Tempo", tone: "rose" },
  { key: "client_internal_approval", label: "Menunggu Persetujuan Direksi Klien", tone: "sky" },
];

export const BOTTLENECK_MAP = Object.fromEntries(BOTTLENECK_OPTIONS.map((b) => [b.key, b]));

export const LEGAL_STATUS_OPTIONS = [
  { key: "not_started", label: "Belum Mulai", badgeClass: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300" },
  { key: "drafting", label: "Penyusunan Draf", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
  { key: "review", label: "Proses Review", badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300" },
  { key: "signed", label: "Sudah Tanda Tangan", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300" },
];

export const LEGAL_STATUS_MAP = Object.fromEntries(LEGAL_STATUS_OPTIONS.map((s) => [s.key, s]));

export const LEGAL_POSITION_OPTIONS = [
  { key: "us", label: "Di Internal", badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300" },
  { key: "client", label: "Di Klien", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300" },
];

export const LEGAL_POSITION_MAP = Object.fromEntries(LEGAL_POSITION_OPTIONS.map((p) => [p.key, p]));

export const INVOICE_STATUS_OPTIONS = [
  { key: "not_sent", label: "Belum Dikirim", badgeClass: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300" },
  { key: "sent", label: "Terkirim ke Klien", badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300" },
  { key: "received_by_client", label: "Diterima Klien", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300" },
  { key: "processing", label: "Sedang Diproses", badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300" },
  { key: "paid", label: "Sudah Dibayar", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300" },
  { key: "overdue", label: "Lewat Jatuh Tempo", badgeClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300" },
];

export const INVOICE_STATUS_MAP = Object.fromEntries(INVOICE_STATUS_OPTIONS.map((s) => [s.key, s]));

export const FOLLOWUP_QUICK_PRESETS = [
  { label: "Hari Ini", addDays: 0 },
  { label: "Besok", addDays: 1 },
  { label: "+2 Hari", addDays: 2 },
  { label: "+3 Hari", addDays: 3 },
  { label: "+5 Hari", addDays: 5 },
  { label: "Minggu Depan", addDays: 7 },
  { label: "+14 Hari", addDays: 14 },
  { label: "+30 Hari", addDays: 30 },
];

export const REMIND_BEFORE_OPTIONS = [
  { value: 0, label: "Ingatkan tepat di Hari-H" },
  { value: 1, label: "Ingatkan 1 hari sebelumnya (H-1)" },
  { value: 2, label: "Ingatkan 2 hari sebelumnya (H-2)" },
  { value: 3, label: "Ingatkan 3 hari sebelumnya (H-3)" },
  { value: 7, label: "Ingatkan 7 hari sebelumnya (H-7)" },
];

export const REPEAT_REMINDER_OPTIONS = [
  { value: 0, label: "Sekali saja sesuai jadwal" },
  { value: 1, label: "Ulangi setiap hari sampai selesai" },
  { value: 2, label: "Ulangi setiap 2 hari" },
  { value: 3, label: "Ulangi setiap 3 hari" },
  { value: 5, label: "Ulangi setiap 5 hari" },
  { value: 7, label: "Ulangi setiap minggu (7 hari)" },
];

export function addDaysIsoDate(days = 0, baseIso) {
  const base = baseIso ? new Date(baseIso) : new Date();
  const validBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const d = new Date(validBase.getTime() + Number(days || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

export function formatIdrCurrency(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatCompactIdr(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num) || num === 0) return "Rp 0";
  if (num >= 1_000_000_000) {
    const b = (num / 1_000_000_000).toFixed(num % 1_000_000_000 === 0 ? 0 : 2);
    return `Rp ${b.replace(".", ",")} M`;
  }
  if (num >= 1_000_000) {
    const m = (num / 1_000_000).toFixed(num % 1_000_000 === 0 ? 0 : 0);
    return `Rp ${m} Jt`;
  }
  return formatIdrCurrency(num);
}

export function formatShortDateId(iso) {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatRelativeDayLabel(daysFromToday) {
  if (daysFromToday === null || daysFromToday === undefined || daysFromToday === "") {
    return "Belum dijadwalkan";
  }
  let delta = Number(daysFromToday);
  if (!Number.isFinite(delta) && typeof daysFromToday === "string") {
    const parsed = new Date(
      daysFromToday.length === 10 ? `${daysFromToday}T00:00:00` : daysFromToday
    );
    if (!Number.isNaN(parsed.getTime())) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      parsed.setHours(0, 0, 0, 0);
      delta = Math.round((parsed.getTime() - today.getTime()) / 86400000);
    }
  }
  if (!Number.isFinite(delta)) return "Belum dijadwalkan";
  if (delta === 0) return "Hari ini";
  if (delta === 1) return "Besok";
  if (delta > 1) return `${delta} hari lagi`;
  return `Terlewat ${Math.abs(delta)} hari`;
}

export function buildSalesFollowUpCopy(deal, senderName = "Tim ASLI RI") {
  const pic = deal?.client_pic_name || "Bapak/Ibu";
  const company = deal?.company_name || "Perusahaan Bapak/Ibu";
  const product = deal?.product_interest || "solusi layanan kami";
  const stage = deal?.stage || "lead";
  const nextAction = deal?.next_action ? `\n\nTerkait agenda berikutnya (${deal.next_action}), ` : "\n\n";

  if (stage === "lead" || stage === "initial_meeting" || stage === "qualification") {
    return {
      subject: `Tindak Lanjut Diskusi Kerja Sama ${product} — ${company}`,
      message: `Halo ${pic} dari ${company}, semoga sehat dan lancar selalu.\n\nSaya ${senderName} ingin menindaklanjuti diskusi sebelumnya bersama tim Internal mengenai kebutuhan ${product} untuk mendukung operasional di ${company}.${nextAction}kira-kira apakah Bapak/Ibu ada waktu luang minggu ini untuk berdiskusi singkat? Terima kasih banyak.`,
    };
  }

  if (stage === "nda" || stage === "pks") {
    const docName = stage === "nda" ? "dokumen kerahasiaan (NDA)" : "Perjanjian Kerja Sama (PKS)";
    const draftVer = stage === "nda" ? deal?.nda_draft_version : deal?.pks_draft_version;
    return {
      subject: `Update Review ${docName.toUpperCase()} (${draftVer || "Draf Terbaru"}) — ${company}`,
      message: `Halo ${pic}, semoga hari Anda menyenangkan.\n\nSaya ${senderName} ingin menanyakan perkembangan review ${docName} ${draftVer ? `versi ${draftVer} ` : ""}untuk kerja sama ${product} dengan ${company}. Apakah ada poin dari tim Legal ${company} yang perlu disesuaikan bersama tim Legal Internal? Terima kasih.`,
    };
  }

  if (stage === "poc" || stage === "proposal_negotiation") {
    return {
      subject: `Tindak Lanjut Proposal & Penawaran ${product} — ${company}`,
      message: `Halo ${pic}, semoga sehat selalu.\n\nSaya ${senderName} ingin menindaklanjuti penawaran dan pembahasan ${product} yang sudah kami kirimkan untuk ${company}. Apakah ada hal terkait skema kerja sama atau kebutuhan teknis yang ingin didiskusikan lebih lanjut? Kami siap membantu. Terima kasih.`,
    };
  }

  if (stage === "po_invoice") {
    const invNum = deal?.invoice_number || "tagihan terakhir";
    const invAmt = formatIdrCurrency(deal?.invoice_amount || deal?.deal_value || 0);
    return {
      subject: `Konfirmasi Tagihan Invoice ${invNum} — ${company}`,
      message: `Halo ${pic} dan tim Finance ${company}, semoga sehat selalu.\n\nKami ingin mengonfirmasi status pemrosesan Invoice ${invNum} senilai ${invAmt} untuk layanan ${product}${deal?.invoice_due_date ? ` (jatuh tempo ${formatShortDateId(deal.invoice_due_date)})` : ""}. Apabila membutuhkan dokumen pendukung tambahan atau bukti potong pajak, silakan kabari kami ya. Terima kasih atas kerja samanya.`,
    };
  }

  if (stage === "closed_won") {
    return {
      subject: `Pendampingan Layanan & Evaluasi Berkala ${product} — ${company}`,
      message: `Halo ${pic}, semoga operasional di ${company} berjalan lancar.\n\nSaya ${senderName} ingin menyapa sekaligus memastikan layanan ${product} berjalan optimal untuk tim ${company}. Dalam waktu dekat, apakah tim Internal kami dapat menjadwalkan sesi evaluasi singkat atau berdiskusi mengenai rencana pengembangan kapasitas ke depan? Terima kasih banyak.`,
    };
  }

  return {
    subject: `Menyapa Kembali dari Tim ASLI RI — ${company}`,
    message: `Halo ${pic} dari ${company}, semoga sehat dan sukses selalu.\n\nSaya ${senderName} ingin menyapa kembali terkait rencana kebutuhan ${product} yang sempat dibahas bersama tim Internal beberapa waktu lalu. Jika saat ini ${company} sudah membuka kembali rencana tersebut, kami dengan senang hati siap berdiskusi. Terima kasih.`,
  };
}

export function buildSalesWhatsAppUrl(deal, senderName) {
  const rawPhone = String(deal?.client_pic_phone || "").replace(/[^\d+]/g, "");
  let cleanPhone = rawPhone.replace(/^\+/, "");
  if (cleanPhone.startsWith("0")) {
    cleanPhone = `62${cleanPhone.slice(1)}`;
  }
  const { message } = buildSalesFollowUpCopy(deal, senderName);
  const encoded = encodeURIComponent(message);
  if (!cleanPhone) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${cleanPhone}?text=${encoded}`;
}

export function buildSalesMailtoUrl(deal, senderName) {
  const email = String(deal?.client_pic_email || "").trim();
  const { subject, message } = buildSalesFollowUpCopy(deal, senderName);
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}

export function buildSalesExportRows(deals = []) {
  return deals.map((d, idx) => ({
    No: idx + 1,
    Perusahaan: d.company_name || "",
    "PIC Klien": d.client_pic_name || "",
    "WhatsApp PIC": d.client_pic_phone || "",
    "Email PIC": d.client_pic_email || "",
    "PIC Sales": d.sales_owner_name || "",
    "Produk Diminati": d.product_interest || "",
    "Nilai Deal (IDR)": Number(d.deal_value || 0),
    "Proses Pipeline": d.stage_label || d.stage || "",
    "Hari di Proses Ini": Number(d.days_in_stage || 0),
    "Rencana Follow-Up (Next Action)": d.next_action || "",
    "Tanggal Follow-Up": d.next_action_date || "",
    "Hambatan (Bottleneck)": BOTTLENECK_MAP[d.bottleneck_type]?.label || d.bottleneck_type || "",
    "Catatan Hambatan": d.bottleneck_note || "",
    "Status NDA": LEGAL_STATUS_MAP[d.nda_status]?.label || d.nda_status || "",
    "Versi & Posisi NDA": `${d.nda_draft_version || "-"} (${LEGAL_POSITION_MAP[d.nda_position]?.label || d.nda_position || "-"})`,
    "Status PKS": LEGAL_STATUS_MAP[d.pks_status]?.label || d.pks_status || "",
    "Versi & Posisi PKS": `${d.pks_draft_version || "-"} (${LEGAL_POSITION_MAP[d.pks_position]?.label || d.pks_position || "-"})`,
    "Nomor Invoice": d.invoice_number || "",
    "Status Invoice": INVOICE_STATUS_MAP[d.invoice_status]?.label || d.invoice_status || "",
    "Jatuh Tempo Invoice": d.invoice_due_date || "",
    "Catatan Terakhir": d.last_note || "",
  }));
}

export function exportSalesDealsToCsv(deals = [], filename = "sales-pipeline-deals.csv") {
  const rows = buildSalesExportRows(deals);
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(","),
    ...rows.map((r) =>
      headers
        .map((h) => {
          const val = String(r[h] ?? "").replace(/"/g, '""');
          return `"${val}"`;
        })
        .join(",")
    ),
  ];
  const blob = new Blob(["\uFEFF" + csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportSalesDealsToExcel(deals = [], filename = "sales-pipeline-deals.xlsx") {
  const rows = buildSalesExportRows(deals);
  if (!rows.length) return;
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sales Pipeline");
  XLSX.writeFile(wb, filename);
}
