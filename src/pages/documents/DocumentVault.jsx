import { Fragment, memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  LayoutGrid,
  Link2,
  List,
  Lock,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import {
  api,
  downloadAttachment,
  errMsg,
  fileUrl,
  uploadFile,
} from "../../lib/api";
import {
  formatDocSize,
  getDocBadgeMeta,
  isImageFile,
  isPreviewableDocument,
  openDocumentPreview,
} from "../../lib/docPreview";
import { formatIdrCurrency, STAGE_MAP } from "../../lib/salesUtils";
import { EXCEL_COLORS, exportStyledExcelWorkbook } from "../../lib/styledExcelExport";
import { readCachedLibraryOverview, writeCachedLibraryOverview } from "../../lib/libraryCache";
import { useSmoothExpandWidth } from "../../lib/useSmoothExpandWidth";
import { Avatar, ExpandWidthButton, PageHeader } from "../../components/common";
import { AppSelect } from "../../components/ui/select";
import { SortableTh, compareSortValues } from "../../components/SortableTh";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";

const DIVISION_TABS = [
  {
    key: "sales",
    label: "Sales",
    subtitle: "Daftar Klien & Riwayat Deal",
    icon: Briefcase,
  },
  {
    key: "legal",
    label: "Legal",
    subtitle: "Library Dokumen NDA, PKS & Kontrak",
    icon: Scale,
  },
  {
    key: "finance",
    label: "Finance",
    subtitle: "Library Invoice, PO & Dokumen Keuangan",
    icon: RupiahReceiptIcon,
  },
];

function inferDefaultDivisionTab(user) {
  const dept = String(user?.department || user?.job_title || "").trim().toLowerCase();
  if (/(legal|hukum|compliance)/.test(dept)) return "legal";
  if (/(finance|keuangan|accounting|akuntansi|tax|pajak)/.test(dept)) return "finance";
  return "sales";
}

function formatDateId(raw) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

function formatCompactIdr(num) {
  const n = Number(num || 0);
  if (!Number.isFinite(n) || n === 0) return "Rp 0";
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) {
    return `Rp ${(n / 1_000_000_000)
      .toFixed(abs >= 10_000_000_000 ? 1 : 2)
      .replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1")} M`;
  }
  if (abs >= 1_000_000) {
    return `Rp ${(n / 1_000_000)
      .toFixed(abs >= 100_000_000 ? 0 : 1)
      .replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1")} jt`;
  }
  return formatIdrCurrency(n);
}

function isSafeExternalHref(url) {
  const s = String(url || "").trim();
  if (!s) return false;
  if (s.startsWith("/api/files/")) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function getStatusToneClass(status, division) {
  const s = String(status || "").toLowerCase();
  if (s === "signed" || s === "approved" || s === "done" || s === "paid" || s === "archived") {
    return "text-emerald-700 dark:text-emerald-400";
  }
  if (s === "overdue" || s === "rejected" || s === "revision_needed" || s === "cancelled") {
    return "text-rose-600 dark:text-rose-400";
  }
  if (
    s === "review" ||
    s === "drafting" ||
    s === "negotiation" ||
    s === "waiting_client" ||
    s === "sent_to_client" ||
    s === "signing" ||
    s === "sent" ||
    s === "partial"
  ) {
    return "text-amber-700 dark:text-amber-400";
  }
  return division === "finance" ? "text-sub" : "text-sub";
}

function getClientStatusMeta(group) {
  if (group === "existing") {
    return {
      label: "Klien Aktif",
      tone: "text-emerald-700 dark:text-emerald-400",
    };
  }
  if (group === "lost") {
    return {
      label: "Tidak Lanjut",
      tone: "text-rose-600 dark:text-rose-400",
    };
  }
  return {
    label: "Dalam Proses",
    tone: "text-amber-700 dark:text-amber-400",
  };
}

const CLIENT_STATUS_PILLS = {
  "Klien Aktif": { bg: "FFD1FAE5", fg: "FF065F46" },
  "Dalam Proses": { bg: "FFFEF3C7", fg: "FF92400E" },
  "Tidak Lanjut": { bg: "FFFFE4E6", fg: "FF9F1239" },
};

async function exportClientsToExcel(clients) {
  const totalValue = clients.reduce((acc, c) => acc + Number(c.total_deal_value || 0), 0);
  const wonValue = clients.reduce((acc, c) => acc + Number(c.won_deal_value || 0), 0);
  const activeCount = clients.filter((c) => c.status_group === "existing").length;

  const rows = clients.map((c) => ({
    company_name: c.company_name || "",
    status_label: getClientStatusMeta(c.status_group).label,
    latest_stage_label: c.latest_stage_label || "",
    owner_name: c.owner_name || "",
    first_deal_date: c.first_deal_date || "",
    tenure_label: c.tenure_label || "",
    total_deal_value: Number(c.total_deal_value || 0),
    won_deal_value: Number(c.won_deal_value || 0),
    deal_count: Number(c.deal_count || 0),
    legal_doc_count: Number(c.legal_doc_count || 0),
    finance_doc_count: Number(c.finance_doc_count || 0),
    contact_name: c.contact_name || "",
    contact_email: c.contact_email || "",
    contact_phone: c.contact_phone || "",
    pipeline_names: (c.pipeline_names || []).join(" / "),
  }));

  await exportStyledExcelWorkbook({
    fileName: `client-list-sales-${new Date().toISOString().slice(0, 10)}.xlsx`,
    sheets: [
      {
        name: "Daftar Klien Sales",
        title: "Laporan Daftar Klien — Library Sales",
        metaParts: ["Sumber: Sales Pipeline (ASLISPACE Library)"],
        showIndex: true,
        totalLabel: `Total (${clients.length} klien)`,
        kpis: [
          {
            label: "Total Klien",
            value: clients.length,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiSlateBg,
            accent: EXCEL_COLORS.navy,
            fg: EXCEL_COLORS.navy,
          },
          {
            label: "Klien Aktif",
            value: activeCount,
            fmt: "#,##0",
            bg: EXCEL_COLORS.kpiEmeraldBg,
            accent: EXCEL_COLORS.emerald,
            fg: EXCEL_COLORS.emerald,
          },
          {
            label: "Total Nilai Deal",
            value: totalValue,
            fmt: '"Rp "#,##0',
            bg: EXCEL_COLORS.kpiIndigoBg,
            accent: EXCEL_COLORS.indigo,
            fg: EXCEL_COLORS.indigo,
          },
          {
            label: "Nilai Closed Won",
            value: wonValue,
            fmt: '"Rp "#,##0',
            bg: EXCEL_COLORS.kpiRoseBg,
            accent: EXCEL_COLORS.brandRose,
            fg: EXCEL_COLORS.brandRose,
          },
        ],
        columns: [
          { header: "Nama Klien", key: "company_name", width: 28, bold: true, wrap: true },
          { header: "Status", key: "status_label", width: 15, align: "center", pillMap: CLIENT_STATUS_PILLS },
          { header: "Stage Terakhir", key: "latest_stage_label", width: 18 },
          { header: "PIC Sales", key: "owner_name", width: 20 },
          { header: "Tgl Pertama Deal", key: "first_deal_date", width: 15, type: "date" },
          { header: "Lama Kerja Sama", key: "tenure_label", width: 16, align: "center" },
          { header: "Total Nilai Deal", key: "total_deal_value", width: 20, type: "currency", sum: true },
          { header: "Nilai Closed Won", key: "won_deal_value", width: 20, type: "currency", sum: true },
          { header: "Jml Deal", key: "deal_count", width: 10, type: "number", align: "center", sum: true },
          { header: "Dok. Legal", key: "legal_doc_count", width: 11, type: "number", align: "center", sum: true },
          { header: "Dok. Finance", key: "finance_doc_count", width: 12, type: "number", align: "center", sum: true },
          { header: "Kontak", key: "contact_name", width: 20 },
          { header: "Email", key: "contact_email", width: 26 },
          { header: "Telepon", key: "contact_phone", width: 18 },
          { header: "Pipeline", key: "pipeline_names", width: 22, wrap: true },
        ],
        rows,
      },
    ],
  });
}

const INITIAL_VISIBLE_ROWS = 40;
const LOAD_MORE_STEP = 50;

const ClientTableRow = memo(function ClientTableRow({
  client,
  isExpanded,
  onToggleExpand,
  onNavigate,
  onOpenTabQuery,
  withRoom,
}) {
  const statusMeta = getClientStatusMeta(client.status_group);
  return (
    <Fragment>
      <tr
        onClick={() => onToggleExpand(client.id)}
        className="group hover:bg-surface2/45 cursor-pointer"
      >
        <td className="py-3.5 pl-5 pr-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 text-sub shrink-0">
              {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </span>
            <div className="min-w-0">
              <p className="font-bold text-ink text-sm leading-snug truncate max-w-[260px]">
                {client.company_name}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-sub">
                {client.contact_name && <span>{client.contact_name}</span>}
                {client.contact_name && client.industry && (
                  <span aria-hidden="true">·</span>
                )}
                {client.industry && <span>{client.industry}</span>}
                {!client.contact_name && !client.industry && (
                  <span>{(client.pipeline_names || []).join(", ")}</span>
                )}
                {client.deal_count > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-ink tabular-nums">
                      {client.deal_count} deal
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </td>

        <td className="px-3 py-3.5 align-top">
          <div className={`font-semibold ${statusMeta.tone}`}>
            {statusMeta.label}
          </div>
          <div className="mt-0.5 text-[11px] text-sub">
            {client.latest_stage_label}
          </div>
        </td>

        <td className="px-3 py-3.5 align-top tabular-nums">
          <div className="font-semibold text-ink">
            {formatDateId(client.first_deal_date)}
          </div>
          <div className="mt-0.5 text-[11px] text-sub">
            {client.first_deal_date_source === "won"
              ? "Sejak deal disepakati"
              : "Masuk pipeline"}
          </div>
        </td>

        <td className="px-3 py-3.5 align-top tabular-nums">
          <div className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <Clock size={12} className="text-sub shrink-0" />
            <span>{client.tenure_label}</span>
          </div>
          {client.contract_end_date && (
            <div className="mt-0.5 text-[11px] text-sub">
              Kontrak s.d. {formatDateId(client.contract_end_date)}
            </div>
          )}
        </td>

        <td className="px-3 py-3.5 align-top text-right tabular-nums">
          <div className="font-bold text-ink">
            {formatIdrCurrency(client.total_deal_value)}
          </div>
          {client.won_deal_value > 0 &&
            client.won_deal_value !== client.total_deal_value && (
              <div className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                Won {formatCompactIdr(client.won_deal_value)}
              </div>
            )}
        </td>

        <td className="px-3 py-3.5 align-top">
          <div className="flex items-center gap-2 min-w-0">
            <Avatar
              user={{
                name: client.owner_name,
                avatar: client.owner_avatar,
              }}
              size={22}
              showStatus={false}
            />
            <span className="truncate max-w-[120px] font-medium text-ink">
              {client.owner_name}
            </span>
          </div>
        </td>

        <td className="px-3 py-3.5 align-top text-right tabular-nums">
          <div className="text-[11px] text-sub">
            <span className="font-semibold text-ink">
              {client.legal_doc_count}
            </span>{" "}
            Legal{" "}
            <span aria-hidden="true">·</span>{" "}
            <span className="font-semibold text-ink">
              {client.finance_doc_count}
            </span>{" "}
            Finance
          </div>
        </td>

        <td
          className="py-3.5 pl-3 pr-5 align-top text-right"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onNavigate(withRoom(client.sales_link))}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-ink hover:bg-surface2 whitespace-nowrap cursor-pointer"
          >
            Pipeline
            <ArrowUpRight size={12} />
          </button>
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-surface2/30">
          <td colSpan={8} className="px-5 py-3.5">
            <div className="pl-6 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-sub">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-ink">
                    Rincian Deal ({client.deals.length})
                  </span>
                  {client.contact_email && (
                    <span>Email: {client.contact_email}</span>
                  )}
                  {client.contact_phone && (
                    <span>Telp: {client.contact_phone}</span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {client.legal_doc_count > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenTabQuery("legal", client.company_name)}
                      className="font-semibold text-brand hover:underline cursor-pointer"
                    >
                      Lihat {client.legal_doc_count} dokumen Legal →
                    </button>
                  )}
                  {client.finance_doc_count > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenTabQuery("finance", client.company_name)}
                      className="font-semibold text-brand hover:underline cursor-pointer"
                    >
                      Lihat {client.finance_doc_count} dokumen Finance →
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-border/70 border-t border-border/70">
                {client.deals.map((d) => {
                  const stMeta = STAGE_MAP[d.stage];
                  return (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-ink">
                          {d.title || d.company_name}
                        </span>
                        <span className="mx-1.5 text-sub">·</span>
                        <span className="text-sub">{d.pipeline_name}</span>
                        <span className="mx-1.5 text-sub">·</span>
                        <span className="text-sub">
                          {stMeta?.shortLabel || d.stage_label}
                        </span>
                        {d.contract_start_date && (
                          <>
                            <span className="mx-1.5 text-sub">·</span>
                            <span className="text-sub tabular-nums">
                              Kontrak {formatDateId(d.contract_start_date)}
                              {d.contract_end_date
                                ? ` – ${formatDateId(d.contract_end_date)}`
                                : ""}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0 tabular-nums">
                        <span className="font-bold text-ink">
                          {formatIdrCurrency(d.deal_value)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onNavigate(withRoom(d.sales_link))}
                          className="text-brand font-semibold hover:underline cursor-pointer"
                        >
                          Buka Deal
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
});

const DocTableRow = memo(function DocTableRow({
  doc,
  activeTab,
  deletingId,
  onOpenDoc,
  onDownloadDoc,
  onDeleteDoc,
  onNavigate,
  withRoom,
}) {
  const badge = getDocBadgeMeta(doc);
  const statusTone = getStatusToneClass(doc.status, activeTab);
  return (
    <tr className="group hover:bg-surface2/45">
      <td className="py-3.5 pl-5 pr-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => onOpenDoc(doc)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface2 text-[10px] font-bold text-ink hover:border-brand/50 cursor-pointer"
            title="Buka dokumen"
          >
            {doc.is_link_only ? (
              <Link2 size={15} className="text-brand" />
            ) : (
              <span className={badge.iconColor}>{badge.label}</span>
            )}
          </button>
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenDoc(doc)}
              className="block max-w-[280px] truncate text-left text-sm font-semibold text-ink hover:text-brand cursor-pointer"
            >
              {doc.name}
            </button>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-sub">
              <span>
                {doc.source === "sales_pipeline" ? "Sales Pipeline" : "Arsip Manual"}
              </span>
              {doc.size > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatDocSize(doc.size)}</span>
                </>
              )}
              {doc.invoice_number && activeTab === "finance" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-ink">#{doc.invoice_number}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </td>

      <td className="px-3 py-3.5 align-top">
        <div className="font-semibold text-ink">{doc.doc_category}</div>
        <div className="mt-0.5 text-[11px] text-sub font-mono">
          {doc.version || "v1.0"}
        </div>
      </td>

      <td className="px-3 py-3.5 align-top">
        <div className="font-semibold text-ink truncate max-w-[200px]">
          {doc.company_name}
        </div>
        <div className="mt-0.5 text-[11px] text-sub">
          {doc.pipeline_name}
          {activeTab === "legal" && doc.deal_value > 0
            ? ` · ${formatCompactIdr(doc.deal_value)}`
            : ""}
        </div>
      </td>

      {activeTab === "finance" && (
        <td className="px-3 py-3.5 align-top text-right tabular-nums">
          <div className="font-bold text-ink">
            {formatIdrCurrency(doc.invoice_amount || doc.deal_value || 0)}
          </div>
          {doc.invoice_paid_date ? (
            <div className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
              Lunas {formatDateId(doc.invoice_paid_date)}
            </div>
          ) : doc.invoice_due_date ? (
            <div className="mt-0.5 text-[11px] text-sub">
              Jatuh tempo {formatDateId(doc.invoice_due_date)}
            </div>
          ) : null}
        </td>
      )}

      <td className="px-3 py-3.5 align-top">
        <div className={`font-semibold ${statusTone}`}>{doc.status_label}</div>
        {doc.review_approved && doc.source === "sales_pipeline" && (
          <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
            <FileCheck2 size={11} /> Disetujui
          </div>
        )}
      </td>

      <td className="px-3 py-3.5 align-top tabular-nums">
        <div className="font-medium text-ink truncate max-w-[140px]">
          {doc.uploaded_by_name}
        </div>
        <div className="mt-0.5 text-[11px] text-sub">
          {formatDateId(doc.uploaded_at)}
        </div>
      </td>

      <td className="py-3.5 pl-3 pr-5 align-top text-right">
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onOpenDoc(doc)}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer"
          >
            {doc.is_link_only ? (
              <>
                <ExternalLink size={12} /> Buka
              </>
            ) : (
              <>
                <Eye size={12} /> Preview
              </>
            )}
          </button>

          {!doc.is_link_only && (
            <button
              type="button"
              onClick={() => onDownloadDoc(doc)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              title="Unduh berkas"
              aria-label="Unduh berkas"
            >
              <Download size={13} />
            </button>
          )}

          {doc.sales_link && (
            <button
              type="button"
              onClick={() => onNavigate(withRoom(doc.sales_link))}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sub hover:bg-surface2 hover:text-brand cursor-pointer"
              title="Buka deal di Sales Pipeline"
              aria-label="Buka deal di Sales Pipeline"
            >
              <ArrowUpRight size={13} />
            </button>
          )}

          {doc.can_delete && (
            <button
              type="button"
              disabled={deletingId === doc.id}
              onClick={() => onDeleteDoc(doc)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sub hover:border-rose-300 hover:text-rose-600 cursor-pointer disabled:opacity-50"
              title="Hapus arsip manual"
              aria-label="Hapus arsip manual"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
});

const DocGridCard = memo(function DocGridCard({
  doc,
  activeTab,
  deletingId,
  onOpenDoc,
  onDownloadDoc,
  onDeleteDoc,
  onNavigate,
  withRoom,
}) {
  const badge = getDocBadgeMeta(doc);
  const statusTone = getStatusToneClass(doc.status, activeTab);
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-surface2/35 [content-visibility:auto] [contain-intrinsic-size:auto_190px]">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface2 text-[11px] font-bold">
            {doc.is_link_only ? (
              <Link2 size={16} className="text-brand" />
            ) : (
              <span className={badge.iconColor}>{badge.label}</span>
            )}
          </div>
          <div className="text-right text-[11px]">
            <div className={`font-semibold ${statusTone}`}>{doc.status_label}</div>
            <div className="text-sub font-mono">{doc.version || "v1.0"}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenDoc(doc)}
          className="mt-3 block w-full truncate text-left text-sm font-bold text-ink hover:text-brand cursor-pointer"
        >
          {doc.name}
        </button>

        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-sub">
          <span className="font-medium text-ink">{doc.doc_category}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{doc.company_name}</span>
        </div>

        {activeTab === "finance" && (doc.invoice_amount || doc.deal_value) > 0 && (
          <p className="mt-2 text-sm font-bold text-ink tabular-nums">
            {formatIdrCurrency(doc.invoice_amount || doc.deal_value)}
            {doc.invoice_number && (
              <span className="ml-2 text-xs font-normal text-sub font-mono">
                #{doc.invoice_number}
              </span>
            )}
          </p>
        )}

        {doc.note && (
          <p className="mt-2 line-clamp-2 text-xs text-sub leading-relaxed">
            {doc.note}
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-sub">
        <div className="min-w-0 truncate tabular-nums">
          {doc.uploaded_by_name} · {formatDateId(doc.uploaded_at)}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onOpenDoc(doc)}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer"
          >
            <Eye size={11} /> Lihat
          </button>
          {!doc.is_link_only && (
            <button
              type="button"
              onClick={() => onDownloadDoc(doc)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
              title="Unduh"
            >
              <Download size={12} />
            </button>
          )}
          {doc.sales_link && (
            <button
              type="button"
              onClick={() => onNavigate(withRoom(doc.sales_link))}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-sub hover:bg-surface2 hover:text-brand cursor-pointer"
              title="Buka di Sales Pipeline"
            >
              <ArrowUpRight size={12} />
            </button>
          )}
          {doc.can_delete && (
            <button
              type="button"
              disabled={deletingId === doc.id}
              onClick={() => onDeleteDoc(doc)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-sub hover:text-rose-600 cursor-pointer disabled:opacity-50"
              title="Hapus"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

function UploadVaultModal({ open, onClose, defaultDivision, dealsOptions, onSaved }) {
  const [division, setDivision] = useState(defaultDivision || "legal");
  const [mode, setMode] = useState("file"); // "file" | "link"
  const [title, setTitle] = useState("");
  const [docCategory, setDocCategory] = useState("");
  const [dealId, setDealId] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [version, setVersion] = useState("v1.0");
  const [externalUrl, setExternalUrl] = useState("");
  const [note, setNote] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setDivision(defaultDivision || "legal");
      setMode("file");
      setTitle("");
      setDocCategory("");
      setDealId("");
      setCompanyName("");
      setVersion("v1.0");
      setExternalUrl("");
      setNote("");
      setSelectedFile(null);
    }
  }, [open, defaultDivision]);

  if (!open) return null;

  const categoryPresets =
    division === "legal"
      ? ["NDA", "PKS", "Addendum", "Review Kontrak", "Legalitas & Perizinan", "Dokumen Legal"]
      : division === "finance"
      ? ["Invoice / PO", "Bukti Pembayaran", "Faktur Pajak", "Quotation / RAB", "Dokumen Finance"]
      : ["Company Profile", "Deck Presentasi", "Proposal Penawaran", "Daftar Klien", "Dokumen Sales"];

  const handleDealChange = (nextDealId) => {
    setDealId(nextDealId);
    const matched = (dealsOptions || []).find((d) => d.id === nextDealId);
    if (matched) {
      setCompanyName(matched.company_name || "");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const cleanTitle = title.trim() || selectedFile?.name || "";
    if (!cleanTitle) {
      toast.error("Masukkan nama dokumen terlebih dahulu.");
      return;
    }
    if (mode === "file" && !selectedFile) {
      toast.error("Pilih berkas yang ingin disimpan ke Library.");
      return;
    }
    if (mode === "link" && !isSafeExternalHref(externalUrl)) {
      toast.error("Masukkan tautan dokumen valid yang diawali http:// atau https://.");
      return;
    }

    setSaving(true);
    try {
      let uploadedMeta = null;
      if (mode === "file" && selectedFile) {
        uploadedMeta = await uploadFile(selectedFile);
      }

      await api.post("/document-vault/files", {
        division,
        title: cleanTitle,
        doc_category: docCategory || categoryPresets[0],
        deal_id: dealId || "",
        company_name: companyName.trim(),
        version: version.trim() || "v1.0",
        note: note.trim(),
        ...(uploadedMeta
          ? {
              file_id: uploadedMeta.id,
              file_name: uploadedMeta.name || selectedFile?.name || cleanTitle,
              url: uploadedMeta.url || fileUrl(uploadedMeta.id),
              size: uploadedMeta.size || selectedFile?.size || 0,
              content_type: uploadedMeta.content_type || selectedFile?.type || "",
            }
          : {
              external_url: externalUrl.trim(),
            }),
      });

      toast.success("Berkas berhasil disimpan ke Library.");
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan berkas."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-border bg-surface shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-ink">Simpan Berkas ke Library</h2>
            <p className="mt-0.5 text-xs text-sub">
              Tambahkan dokumen arsip divisi atau kaitkan ke klien Sales Pipeline.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
            aria-label="Tutup modal"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 max-h-[78dvh] overflow-y-auto">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Divisi Library</label>
              <AppSelect
                value={division}
                onChange={(e) => {
                  setDivision(e.target.value);
                  setDocCategory("");
                }}
                className="w-full"
              >
                <option value="sales">Sales</option>
                <option value="legal">Legal</option>
                <option value="finance">Finance</option>
              </AppSelect>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Kategori Dokumen</label>
              <AppSelect
                value={docCategory || categoryPresets[0]}
                onChange={(e) => setDocCategory(e.target.value)}
                className="w-full"
              >
                {categoryPresets.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </AppSelect>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-sub">Sumber Dokumen</label>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface2 p-1">
              <button
                type="button"
                onClick={() => setMode("file")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === "file"
                    ? "bg-surface text-ink shadow-xs"
                    : "text-sub hover:text-ink"
                }`}
              >
                <Upload size={13} /> Upload File
              </button>
              <button
                type="button"
                onClick={() => setMode("link")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === "link"
                    ? "bg-surface text-ink shadow-xs"
                    : "text-sub hover:text-ink"
                }`}
              >
                <Link2 size={13} /> Tautan Dokumen
              </button>
            </div>
          </div>

          {mode === "file" ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setSelectedFile(f);
                  if (f && !title.trim()) {
                    setTitle(f.name);
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-surface2/50 px-4 py-3 text-left transition-colors hover:border-brand/60 hover:bg-surface2 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">
                    {selectedFile ? selectedFile.name : "Klik untuk memilih berkas (PDF, DOCX, XLSX, Gambar)"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-sub">
                    {selectedFile
                      ? formatDocSize(selectedFile.size)
                      : "Berkas akan tersimpan rapi di arsip divisi"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-ink">
                  Pilih File
                </span>
              </button>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Tautan Dokumen (URL)</label>
              <input
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="h-10 w-full rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-sub">Nama Dokumen</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: PKS Final PT Nusantara 2026"
                className="h-10 w-full rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Versi</label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="v1.0"
                className="h-10 w-full rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">
                Kaitkan Deal Sales (Opsional)
              </label>
              <AppSelect
                value={dealId}
                onChange={(e) => handleDealChange(e.target.value)}
                className="w-full"
              >
                <option value="">Tidak dikaitkan ke deal</option>
                {(dealsOptions || []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.company_name} ({d.pipeline_name})
                  </option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">
                Nama Klien / Entitas
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Opsional, isi nama klien..."
                className="h-10 w-full rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-sub">Catatan (Opsional)</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ringkasan isi atau keterangan dokumen..."
              className="w-full rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-xs sm:text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-accent h-9 px-5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Menyimpan..." : "Simpan ke Library"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function DocumentVault() {
  const { me, canAccessSales, subscribe, currentRoomSlug } = useApp();
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_library_wide_layout");
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const roomPrefix = `/w/${currentRoomSlug || "asli-workspace"}`;
  const withRoom = useCallback(
    (p) => {
      if (!p) return roomPrefix;
      if (p.startsWith("/w/")) return p;
      return p === "/" ? roomPrefix : `${roomPrefix}${p}`;
    },
    [roomPrefix]
  );

  const initialTab = useMemo(() => {
    const q = String(searchParams.get("tab") || "").toLowerCase();
    if (q === "sales" || q === "legal" || q === "finance") return q;
    return inferDefaultDivisionTab(me);
  }, [searchParams, me]);

  const [activeTab, setActiveTab] = useState(initialTab);
  const currentUserId = me?.user_id || null;
  const initialCached = useMemo(
    () => readCachedLibraryOverview(currentUserId),
    [currentUserId]
  );
  const [overview, setOverview] = useState(() => initialCached);
  const [loading, setLoading] = useState(() => !initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const overviewRef = useRef(overview);
  overviewRef.current = overview;
  const requestSeqRef = useRef(0);
  const wsRefreshTimerRef = useRef(null);

  // Shared & per-tab filter states
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [pipelineFilter, setPipelineFilter] = useState("all");
  const [clientStatusFilter, setClientStatusFilter] = useState("all");
  const [clientSort, setClientSort] = useState("value_desc");
  const [docTableSort, setDocTableSort] = useState({ key: "date", dir: "desc" });
  const [docCategoryFilter, setDocCategoryFilter] = useState("all");
  const [docStatusFilter, setDocStatusFilter] = useState("all");
  const [docViewMode, setDocViewMode] = useState("table"); // "table" | "grid"
  const [expandedClientId, setExpandedClientId] = useState(null);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_ROWS);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [exportingExcel, setExportingExcel] = useState(false);

  // Sync clickable header sort state with the existing clientSort dropdown
  const clientHeaderSort = useMemo(() => {
    const [rawKey, rawDir] = String(clientSort || "value_desc").split("_");
    if (rawKey === "first" && clientSort.startsWith("first_deal_")) {
      return { key: "first_deal", dir: clientSort.endsWith("_asc") ? "asc" : "desc" };
    }
    return { key: rawKey, dir: rawDir === "asc" ? "asc" : "desc" };
  }, [clientSort]);

  const handleClientHeaderSort = useCallback((nextSort) => {
    setClientSort(`${nextSort.key}_${nextSort.dir}`);
  }, []);

  // Reset progressive render window whenever active tab/filters/sort change
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_ROWS);
  }, [activeTab, pipelineFilter, clientStatusFilter, clientSort, docTableSort, docCategoryFilter, docStatusFilter, deferredQuery]);

  // Sync URL query param when tab changes
  const handleTabChange = useCallback((nextTab) => {
    setActiveTab(nextTab);
    setQuery("");
    setDocCategoryFilter("all");
    setDocStatusFilter("all");
    const next = new URLSearchParams(searchParams);
    next.set("tab", nextTab);
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleToggleExpandClient = useCallback((clientId) => {
    setExpandedClientId((prev) => (prev === clientId ? null : clientId));
  }, []);

  const handleOpenTabQuery = useCallback((tab, q) => {
    handleTabChange(tab);
    setQuery(q);
  }, [handleTabChange]);

  const fetchOverview = useCallback(
    async (silent = false, { bypassCache = false } = {}) => {
      if (!canAccessSales) return;
      const reqId = ++requestSeqRef.current;
      const hasExistingData = Boolean(overviewRef.current);
      if (silent || hasExistingData) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError("");
      try {
        const { data } = await api.get(
          "/document-vault/overview",
          bypassCache ? { noCache: true } : undefined
        );
        if (reqId !== requestSeqRef.current) return;
        writeCachedLibraryOverview(data, currentUserId);
        setOverview(data);
      } catch (err) {
        if (reqId !== requestSeqRef.current) return;
        const status = err?.response?.status;
        const hasServerDetail = typeof err?.response?.data?.detail === "string";
        const msg =
          status === 404 && !hasServerDetail
            ? "Endpoint Library belum aktif di server (404). Pastikan backend Node.js sudah di-rebuild dan restart ke versi terbaru."
            : errMsg(err, "Gagal memuat data Library.");
        setLoadError(msg);
        if (!silent && !hasExistingData) toast.error(msg);
      } finally {
        if (reqId === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canAccessSales, currentUserId]
  );

  const prevRoomRef = useRef(currentRoomSlug);
  useEffect(() => {
    if (!canAccessSales) {
      setLoading(false);
      return;
    }
    const roomChanged = prevRoomRef.current !== currentRoomSlug;
    prevRoomRef.current = currentRoomSlug;
    const cached = readCachedLibraryOverview(currentUserId);
    if (roomChanged) {
      setOverview(cached || null);
      setLoading(!cached);
      fetchOverview(Boolean(cached), { bypassCache: true });
      return;
    }
    if (cached && !overviewRef.current) {
      setOverview(cached);
      setLoading(false);
    }
    fetchOverview(Boolean(cached || overviewRef.current), { bypassCache: false });
  }, [canAccessSales, currentUserId, currentRoomSlug, fetchOverview]);

  // Auto-refresh when Sales Pipeline or Document Vault changes in real time (debounced)
  useEffect(() => {
    if (!subscribe || !canAccessSales) return undefined;
    const unsub = subscribe((ev) => {
      const t = ev?.type || "";
      if (
        t === "document_vault:changed" ||
        t.startsWith("sales:") ||
        t.startsWith("sales_deal")
      ) {
        if (wsRefreshTimerRef.current) clearTimeout(wsRefreshTimerRef.current);
        wsRefreshTimerRef.current = setTimeout(() => {
          fetchOverview(true, { bypassCache: true });
        }, 250);
      }
    });
    return () => {
      if (wsRefreshTimerRef.current) {
        clearTimeout(wsRefreshTimerRef.current);
        wsRefreshTimerRef.current = null;
      }
      unsub?.();
    };
  }, [subscribe, canAccessSales, fetchOverview]);

  const isColdLoading = loading && !overview;
  const summary = overview?.summary || {};
  const pipelines = overview?.pipelines || [];
  const salesClients = overview?.sales_clients || [];
  const salesDocuments = overview?.sales_documents || [];
  const legalDocuments = overview?.legal_documents || [];
  const financeDocuments = overview?.finance_documents || [];

  // Filtered Sales clients
  const filteredClients = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    let list = salesClients.filter((c) => {
      if (pipelineFilter !== "all" && !(c.pipeline_ids || []).includes(pipelineFilter)) {
        return false;
      }
      if (clientStatusFilter !== "all" && c.status_group !== clientStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (c.company_name || "").toLowerCase().includes(q) ||
        (c.owner_name || "").toLowerCase().includes(q) ||
        (c.contact_name || "").toLowerCase().includes(q) ||
        (c.industry || "").toLowerCase().includes(q) ||
        (c.latest_stage_label || "").toLowerCase().includes(q)
      );
    });

    list = [...list].sort((a, b) => {
      switch (clientSort) {
        case "tenure_desc":
          return compareSortValues(a.tenure_days, b.tenure_days, "desc", "number");
        case "tenure_asc":
          return compareSortValues(a.tenure_days, b.tenure_days, "asc", "number");
        case "first_deal_asc":
          return compareSortValues(a.first_deal_date, b.first_deal_date, "asc", "date");
        case "first_deal_desc":
          return compareSortValues(a.first_deal_date, b.first_deal_date, "desc", "date");
        case "name_asc":
          return compareSortValues(a.company_name, b.company_name, "asc");
        case "name_desc":
          return compareSortValues(a.company_name, b.company_name, "desc");
        case "status_asc":
          return compareSortValues(a.latest_stage_label || a.status_group, b.latest_stage_label || b.status_group, "asc");
        case "status_desc":
          return compareSortValues(a.latest_stage_label || a.status_group, b.latest_stage_label || b.status_group, "desc");
        case "owner_asc":
          return compareSortValues(a.owner_name, b.owner_name, "asc");
        case "owner_desc":
          return compareSortValues(a.owner_name, b.owner_name, "desc");
        case "docs_asc":
          return compareSortValues(
            (a.legal_doc_count || 0) + (a.finance_doc_count || 0),
            (b.legal_doc_count || 0) + (b.finance_doc_count || 0),
            "asc",
            "number"
          );
        case "docs_desc":
          return compareSortValues(
            (a.legal_doc_count || 0) + (a.finance_doc_count || 0),
            (b.legal_doc_count || 0) + (b.finance_doc_count || 0),
            "desc",
            "number"
          );
        case "value_asc":
          return compareSortValues(a.total_deal_value, b.total_deal_value, "asc", "number");
        case "value_desc":
        default:
          return compareSortValues(a.total_deal_value, b.total_deal_value, "desc", "number");
      }
    });
    return list;
  }, [salesClients, pipelineFilter, clientStatusFilter, deferredQuery, clientSort]);

  const visibleClients = useMemo(
    () => filteredClients.slice(0, visibleCount),
    [filteredClients, visibleCount]
  );

  // Active document list for Legal / Finance tabs
  const activeRawDocs = activeTab === "legal" ? legalDocuments : financeDocuments;

  const docCategories = useMemo(() => {
    const set = new Set();
    activeRawDocs.forEach((d) => {
      if (d?.doc_category) set.add(d.doc_category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeRawDocs]);

  const docStatuses = useMemo(() => {
    const map = new Map();
    activeRawDocs.forEach((d) => {
      if (d?.status) map.set(d.status, d.status_label || d.status);
    });
    return Array.from(map.entries());
  }, [activeRawDocs]);

  const filteredDocs = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const list = activeRawDocs.filter((d) => {
      if (pipelineFilter !== "all" && d.pipeline_id && d.pipeline_id !== pipelineFilter) {
        return false;
      }
      if (docCategoryFilter !== "all" && d.doc_category !== docCategoryFilter) {
        return false;
      }
      if (docStatusFilter !== "all" && d.status !== docStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (d.name || "").toLowerCase().includes(q) ||
        (d.company_name || "").toLowerCase().includes(q) ||
        (d.doc_category || "").toLowerCase().includes(q) ||
        (d.uploaded_by_name || "").toLowerCase().includes(q) ||
        (d.invoice_number || "").toLowerCase().includes(q) ||
        (d.note || "").toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const { key, dir } = docTableSort;
      if (key === "name") return compareSortValues(a.name, b.name, dir);
      if (key === "category") return compareSortValues(a.doc_category, b.doc_category, dir);
      if (key === "client") return compareSortValues(a.company_name || a.deal_title, b.company_name || b.deal_title, dir);
      if (key === "amount") return compareSortValues(a.amount ?? a.invoice_amount ?? a.deal_value, b.amount ?? b.invoice_amount ?? b.deal_value, dir, "number");
      if (key === "status") return compareSortValues(a.status_label || a.status, b.status_label || b.status, dir);
      if (key === "uploader") return compareSortValues(a.uploaded_by_name, b.uploaded_by_name, dir);
      return compareSortValues(a.uploaded_at || a.created_at, b.uploaded_at || b.created_at, dir, "date");
    });
  }, [activeRawDocs, pipelineFilter, docCategoryFilter, docStatusFilter, deferredQuery, docTableSort]);

  const visibleDocs = useMemo(
    () => filteredDocs.slice(0, visibleCount),
    [filteredDocs, visibleCount]
  );

  const openSafeExternalLink = (href) => {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleOpenDoc = useCallback((doc) => {
    const targetUrl = doc.file_id ? fileUrl(doc.file_id) : doc.url;
    if (!targetUrl || !isSafeExternalHref(targetUrl)) {
      toast.error("Tautan berkas tidak tersedia.");
      return;
    }
    if (doc.is_link_only) {
      openSafeExternalLink(targetUrl);
      return;
    }
    const previewObj = {
      id: doc.file_id || doc.id,
      name: doc.name,
      url: targetUrl,
      content_type: doc.content_type,
      size: doc.size,
    };
    if (isPreviewableDocument(previewObj) || isImageFile(previewObj)) {
      openDocumentPreview(previewObj);
    } else {
      downloadAttachment(previewObj);
    }
  }, []);

  const handleDownloadDoc = useCallback((doc) => {
    const targetUrl = doc.file_id ? fileUrl(doc.file_id) : doc.url;
    if (!targetUrl || !isSafeExternalHref(targetUrl)) {
      toast.error("Tautan unduhan tidak tersedia.");
      return;
    }
    if (doc.is_link_only) {
      openSafeExternalLink(targetUrl);
      return;
    }
    downloadAttachment({
      id: doc.file_id || doc.id,
      name: doc.name,
      url: targetUrl,
      content_type: doc.content_type,
    });
  }, []);

  const handleDeleteManualDoc = useCallback(async (doc) => {
    if (!doc?.can_delete || deletingId) return;
    setDeletingId(doc.id);
    try {
      await api.delete(`/document-vault/files/${encodeURIComponent(doc.id)}`);
      toast.success(`"${doc.name}" dihapus dari Library.`);
      fetchOverview(true, { bypassCache: true });
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus berkas."));
    } finally {
      setDeletingId("");
    }
  }, [deletingId, fetchOverview]);

  const handleExportClientsExcel = useCallback(async () => {
    if (!filteredClients.length || exportingExcel) return;
    setExportingExcel(true);
    try {
      await exportClientsToExcel(filteredClients);
      toast.success(`${filteredClients.length} data klien diekspor ke Excel (.xlsx).`);
    } catch {
      toast.error("Gagal mengekspor data klien ke Excel.");
    } finally {
      setExportingExcel(false);
    }
  }, [filteredClients, exportingExcel]);

  // Strict access-control screen for users without Sales Pipeline access
  if (!canAccessSales) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface2 text-sub">
          <Lock size={24} />
        </div>
        <h1 className="mt-4 text-xl font-bold text-ink">Akses Library Terbatas</h1>
        <p className="mt-2 text-sm text-sub leading-relaxed">
          Menu Library ini terintegrasi langsung dengan Sales Pipeline dan hanya dapat diakses oleh divisi atau akun yang memiliki izin akses Sales Pipeline.
        </p>
        <button
          type="button"
          onClick={() => navigate(withRoom("/"))}
          className="btn-accent mt-6 h-10 px-5 text-xs font-bold cursor-pointer"
        >
          Kembali ke Dashboard
        </button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 space-y-5"
      data-testid="library-page"
    >
      <PageHeader
        icon={FolderArchive}
        title="Library"
        subtitle="Arsip klien dan dokumen per divisi yang tersinkronisasi otomatis dengan Sales Pipeline."
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0 whitespace-nowrap">
            <button
              type="button"
              onClick={() => fetchOverview(true, { bypassCache: true })}
              disabled={refreshing}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-ink shadow-xs hover:bg-surface2 transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
              title="Segarkan data Library"
              aria-label="Segarkan data Library"
            >
              <RefreshCw size={15} className={`text-sub ${refreshing ? "animate-spin" : ""}`} />
            </button>

            {activeTab === "sales" && filteredClients.length > 0 && (
              <button
                type="button"
                disabled={exportingExcel}
                onClick={handleExportClientsExcel}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface hover:bg-surface2 px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <FileSpreadsheet size={15} className="text-emerald-600" />
                <span>{exportingExcel ? "Menyiapkan..." : "Ekspor Excel"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="btn-accent inline-flex h-10 items-center justify-center gap-1.5 px-3 sm:px-4 text-xs sm:text-sm font-bold shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={16} />
              <span>Tambah Berkas</span>
            </button>

            <ExpandWidthButton
              wideLayout={wideLayout}
              onToggle={toggleWideLayout}
              testid="library-expand-width-btn"
            />
          </div>
        }
      />

      {/* Division Cabinet Switcher */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {DIVISION_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          const count =
            tab.key === "sales"
              ? summary.total_clients ?? 0
              : tab.key === "legal"
              ? summary.legal_total ?? 0
              : summary.finance_total ?? 0;
          const unitLabel = tab.key === "sales" ? "klien" : "berkas";

          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => handleTabChange(tab.key)}
              className={`group flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors cursor-pointer ${
                isActive
                  ? "border-brand bg-brand/[0.06] dark:bg-brand/[0.12]"
                  : "border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-surface2/60"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                    isActive
                      ? "border-brand/30 bg-brand text-white"
                      : "border-border bg-surface2 text-sub group-hover:text-ink"
                  }`}
                >
                  <Icon size={18} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-bold truncate ${
                        isActive ? "text-brand" : "text-ink"
                      }`}
                    >
                      Divisi {tab.label}
                    </span>
                  </div>
                  <p className="text-xs text-sub truncate">{tab.subtitle}</p>
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums min-w-[44px]">
                <div className={`text-lg font-bold leading-tight ${isActive ? "text-brand" : "text-ink"}`}>
                  {isColdLoading ? (
                    <span className="inline-block h-5 w-7 rounded bg-surface2 animate-pulse align-middle" />
                  ) : (
                    count
                  )}
                </div>
                <div className="text-[11px] text-sub">{unitLabel}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 4 KPI Cards — Unified with SalesPipeline.jsx */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {activeTab === "sales" && (
          <>
            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Total Klien Tercatat</span>
                <Users size={15} className="text-brand shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-20 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {summary.total_clients ?? 0}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
                {isColdLoading
                  ? "Memuat..."
                  : `${summary.existing_clients ?? 0} klien aktif · ${summary.active_prospects ?? 0} dalam proses`}
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Total Nilai Deal</span>
                <TrendingUp size={15} className="text-brand shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-24 sm:w-28 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {formatCompactIdr(summary.total_deal_value)}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
                Akumulasi seluruh pipeline aktif
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Nilai Closed Won</span>
                <BadgeCheck size={15} className="text-emerald-600 shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-24 sm:w-28 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
                  {formatCompactIdr(summary.won_deal_value)}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub tabular-nums leading-snug">
                {isColdLoading
                  ? "Memuat..."
                  : `Dari ${summary.existing_clients ?? 0} klien existing`}
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Rata-rata Lama Kerja Sama</span>
                <Clock size={15} className="text-emerald-600 shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-20 sm:w-24 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {summary.avg_tenure_label || "—"}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Dihitung sejak deal pertama tercatat
              </p>
            </div>
          </>
        )}

        {activeTab === "legal" && (
          <>
            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Total Dokumen Legal</span>
                <Scale size={15} className="text-brand shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {summary.legal_total ?? 0}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Tersinkronisasi dari Sales Pipeline
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Dokumen NDA</span>
                <FileText size={15} className="text-sky-600 shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {summary.legal_nda_count ?? 0}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Draft &amp; versi final NDA klien
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Dokumen PKS</span>
                <FileCheck2 size={15} className="text-emerald-600 shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {summary.legal_pks_count ?? 0}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Perjanjian Kerja Sama klien
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Dokumen Legal Lainnya</span>
                <FolderArchive size={15} className="text-amber-600 shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {summary.legal_other_count ?? 0}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Addendum, kontrak kustom &amp; arsip manual
              </p>
            </div>
          </>
        )}

        {activeTab === "finance" && (
          <>
            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Total Dokumen Finance</span>
                <RupiahReceiptIcon size={15} className="text-brand shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {summary.finance_total ?? 0}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Tersinkronisasi dari Sales Pipeline
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Berkas Invoice &amp; PO</span>
                <FileSpreadsheet size={15} className="text-sky-600 shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {summary.finance_invoice_count ?? 0}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Tagihan &amp; dokumen penagihan klien
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Status Lunas</span>
                <BadgeCheck size={15} className="text-emerald-600 shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
                  {summary.finance_paid_count ?? 0}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Berkas dengan status pembayaran lunas
              </p>
            </div>

            <div className="asli-kpi-card text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 hover:border-slate-300 dark:hover:border-slate-700 min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-semibold text-sub">
                <span className="truncate">Nilai Dokumen Terkait</span>
                <TrendingUp size={15} className="text-brand shrink-0" />
              </div>
              {isColdLoading ? (
                <div className="mt-3 h-7 sm:h-8 w-24 sm:w-28 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 sm:mt-2.5 text-lg sm:text-3xl font-extrabold tracking-tight text-ink tabular-nums truncate">
                  {formatCompactIdr(summary.finance_total_value)}
                </p>
              )}
              <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-sub leading-snug">
                Total nilai invoice/deal pada arsip
              </p>
            </div>
          </>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sub"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              activeTab === "sales"
                ? "Cari nama klien, PIC sales, industri..."
                : activeTab === "legal"
                ? "Cari dokumen NDA, PKS, klien, pengunggah..."
                : "Cari invoice, nomor tagihan, klien..."
            }
            className="h-10 w-full rounded-full border border-border bg-surface pl-9 pr-8 text-xs sm:text-sm text-ink outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-sub hover:text-ink cursor-pointer"
              aria-label="Hapus pencarian"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pipelines.length > 1 && (
            <AppSelect
              value={pipelineFilter}
              onChange={(e) => setPipelineFilter(e.target.value)}
              aria-label="Filter Pipeline"
              className="w-44"
            >
              <option value="all">Semua Pipeline</option>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </AppSelect>
          )}

          {activeTab === "sales" ? (
            <>
              <AppSelect
                value={clientStatusFilter}
                onChange={(e) => setClientStatusFilter(e.target.value)}
                aria-label="Filter Status Klien"
                className="w-40"
              >
                <option value="all">Semua Status</option>
                <option value="existing">Klien Aktif (Won)</option>
                <option value="active">Dalam Proses</option>
                <option value="lost">Tidak Lanjut</option>
              </AppSelect>
              <AppSelect
                value={clientSort}
                onChange={(e) => setClientSort(e.target.value)}
                aria-label="Urutkan Klien"
                className="w-48"
              >
                <option value="value_desc">Nilai Deal Tertinggi</option>
                <option value="value_asc">Nilai Deal Terendah</option>
                <option value="tenure_desc">Kerja Sama Terlama</option>
                <option value="tenure_asc">Kerja Sama Terbaru</option>
                <option value="first_deal_asc">Deal Pertama Terlama</option>
                <option value="first_deal_desc">Deal Pertama Terbaru</option>
                <option value="name_asc">Nama Klien (A–Z)</option>
                <option value="name_desc">Nama Klien (Z–A)</option>
              </AppSelect>
            </>
          ) : (
            <>
              <AppSelect
                value={docCategoryFilter}
                onChange={(e) => setDocCategoryFilter(e.target.value)}
                aria-label="Filter Kategori Dokumen"
                className="w-44"
              >
                <option value="all">Semua Kategori</option>
                {docCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </AppSelect>

              <AppSelect
                value={docStatusFilter}
                onChange={(e) => setDocStatusFilter(e.target.value)}
                aria-label="Filter Status Dokumen"
                className="w-44"
              >
                <option value="all">Semua Status</option>
                {docStatuses.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </AppSelect>

              <div className="inline-flex h-10 items-center rounded-full border border-border bg-surface p-1">
                <button
                  type="button"
                  onClick={() => setDocViewMode("table")}
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    docViewMode === "table"
                      ? "bg-brand text-white"
                      : "text-sub hover:text-ink"
                  }`}
                  title="Tampilan Tabel"
                  aria-label="Tampilan Tabel"
                >
                  <List size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setDocViewMode("grid")}
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    docViewMode === "grid"
                      ? "bg-brand text-white"
                      : "text-sub hover:text-ink"
                  }`}
                  title="Tampilan Kartu"
                  aria-label="Tampilan Kartu"
                >
                  <LayoutGrid size={14} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Error banner */}
      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-300/60 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => fetchOverview(false, { bypassCache: true })}
            className="font-bold underline cursor-pointer shrink-0"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Main Content Area */}
      {isColdLoading ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-border overflow-hidden">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 px-5 py-4 animate-pulse">
              <div className="space-y-2 flex-1">
                <div className="h-3.5 w-48 rounded bg-surface2" />
                <div className="h-2.5 w-32 rounded bg-surface2" />
              </div>
              <div className="h-3.5 w-24 rounded bg-surface2" />
              <div className="h-3.5 w-28 rounded bg-surface2" />
            </div>
          ))}
        </div>
      ) : activeTab === "sales" ? (
        /* ================= SALES TAB: CLIENT LIST ================= */
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {filteredClients.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface2 text-sub">
                  <Building2 size={20} />
                </div>
                <p className="mt-3 text-sm font-bold text-ink">
                  {salesClients.length === 0
                    ? "Belum ada data klien dari Sales Pipeline"
                    : "Tidak ada klien yang cocok dengan filter"}
                </p>
                <p className="mt-1 max-w-md text-xs text-sub">
                  {salesClients.length === 0
                    ? "Setiap deal yang dibuat di Sales Pipeline akan otomatis terdata lengkap di daftar klien ini."
                    : "Ubah kata kunci pencarian atau reset filter untuk melihat seluruh daftar klien."}
                </p>
                {salesClients.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => navigate(withRoom("/sales"))}
                    className="btn-accent mt-4 h-9 px-4 text-xs font-bold cursor-pointer"
                  >
                    Buka Sales Pipeline
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setPipelineFilter("all");
                      setClientStatusFilter("all");
                    }}
                    className="mt-4 h-9 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-border bg-surface2/45 text-[11px] font-semibold text-sub">
                      <SortableTh label="Klien & Kontak" sortKey="name" sort={clientHeaderSort} onSort={handleClientHeaderSort} className="py-3 pl-5 pr-3" />
                      <SortableTh label="Status & Stage" sortKey="status" sort={clientHeaderSort} onSort={handleClientHeaderSort} className="px-3 py-3" />
                      <SortableTh label="Pertama Deal" sortKey="first_deal" sort={clientHeaderSort} onSort={handleClientHeaderSort} defaultDir="asc" className="px-3 py-3" />
                      <SortableTh label="Lama Kerja Sama" sortKey="tenure" sort={clientHeaderSort} onSort={handleClientHeaderSort} defaultDir="desc" className="px-3 py-3" />
                      <SortableTh label="Nilai Deal" sortKey="value" sort={clientHeaderSort} onSort={handleClientHeaderSort} defaultDir="desc" align="right" className="px-3 py-3" />
                      <SortableTh label="PIC Sales" sortKey="owner" sort={clientHeaderSort} onSort={handleClientHeaderSort} className="px-3 py-3" />
                      <SortableTh label="Berkas" sortKey="docs" sort={clientHeaderSort} onSort={handleClientHeaderSort} defaultDir="desc" align="right" className="px-3 py-3" />
                      <th className="py-3 pl-3 pr-5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-xs">
                    {visibleClients.map((client) => (
                      <ClientTableRow
                        key={client.id}
                        client={client}
                        isExpanded={expandedClientId === client.id}
                        onToggleExpand={handleToggleExpandClient}
                        onNavigate={navigate}
                        onOpenTabQuery={handleOpenTabQuery}
                        withRoom={withRoom}
                      />
                    ))}
                  </tbody>
                </table>
                {filteredClients.length > INITIAL_VISIBLE_ROWS && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface2/30 px-5 py-3 text-xs">
                    <span className="text-sub tabular-nums">
                      Menampilkan <strong className="text-ink">{visibleClients.length}</strong> dari{" "}
                      <strong className="text-ink">{filteredClients.length}</strong> klien
                    </span>
                    {visibleClients.length < filteredClients.length ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVisibleCount((n) => n + LOAD_MORE_STEP)}
                          className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                        >
                          Tampilkan {Math.min(LOAD_MORE_STEP, filteredClients.length - visibleClients.length)} lagi
                        </button>
                        <button
                          type="button"
                          onClick={() => setVisibleCount(filteredClients.length)}
                          className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                        >
                          Tampilkan Semua
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setVisibleCount(INITIAL_VISIBLE_ROWS)}
                        className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                      >
                        Ringkas ke {INITIAL_VISIBLE_ROWS}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Optional manually archived Sales files */}
          {salesDocuments.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink">
                  Arsip Berkas Tambahan Sales ({salesDocuments.length})
                </h2>
              </div>
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-border overflow-hidden">
                {salesDocuments.map((doc) => {
                  const badge = getDocBadgeMeta(doc);
                  return (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-surface2/45 [content-visibility:auto] [contain-intrinsic-size:auto_60px]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface2 text-xs font-bold text-ink">
                          {doc.is_link_only ? <Link2 size={15} /> : badge.label}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">{doc.name}</p>
                          <p className="text-[11px] text-sub">
                            {doc.doc_category} · {doc.company_name} · {doc.uploaded_by_name} ·{" "}
                            {formatDateId(doc.uploaded_at)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenDoc(doc)}
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                        >
                          <Eye size={13} /> Lihat
                        </button>
                        {!doc.is_link_only && (
                          <button
                            type="button"
                            onClick={() => handleDownloadDoc(doc)}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                            title="Unduh"
                          >
                            <Download size={13} />
                          </button>
                        )}
                        {doc.can_delete && (
                          <button
                            type="button"
                            disabled={deletingId === doc.id}
                            onClick={() => handleDeleteManualDoc(doc)}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sub hover:border-rose-300 hover:text-rose-600 cursor-pointer disabled:opacity-50"
                            title="Hapus arsip"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ================= LEGAL & FINANCE TABS: DOCUMENT LIBRARY ================= */
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {filteredDocs.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface2 text-sub">
                {activeTab === "legal" ? <Scale size={20} /> : <RupiahReceiptIcon size={20} />}
              </div>
              <p className="mt-3 text-sm font-bold text-ink">
                {activeRawDocs.length === 0
                  ? `Belum ada berkas ${activeTab === "legal" ? "Legal" : "Finance"} dari Sales Pipeline`
                  : "Tidak ada berkas yang cocok dengan filter"}
              </p>
              <p className="mt-1 max-w-md text-xs text-sub">
                {activeRawDocs.length === 0
                  ? activeTab === "legal"
                    ? "Setiap dokumen NDA, PKS, atau dokumen legal yang diunggah di Sales Pipeline otomatis masuk ke Library ini."
                    : "Setiap Invoice, PO, atau dokumen keuangan yang diunggah di Sales Pipeline otomatis masuk ke Library ini."
                  : "Coba ubah kata kunci pencarian atau pilih kategori dokumen lain."}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {activeRawDocs.length === 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setUploadOpen(true)}
                      className="btn-accent h-9 px-4 text-xs font-bold cursor-pointer"
                    >
                      + Tambah Berkas Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(withRoom("/sales"))}
                      className="h-9 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                    >
                      Buka Sales Pipeline
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setPipelineFilter("all");
                      setDocCategoryFilter("all");
                      setDocStatusFilter("all");
                    }}
                    className="h-9 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            </div>
          ) : docViewMode === "table" ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-border bg-surface2/45 text-[11px] font-semibold text-sub">
                    <SortableTh label="Nama Dokumen" sortKey="name" sort={docTableSort} onSort={setDocTableSort} className="py-3 pl-5 pr-3" />
                    <SortableTh label="Kategori & Versi" sortKey="category" sort={docTableSort} onSort={setDocTableSort} className="px-3 py-3" />
                    <SortableTh label="Klien & Deal" sortKey="client" sort={docTableSort} onSort={setDocTableSort} className="px-3 py-3" />
                    {activeTab === "finance" && (
                      <SortableTh label="Nilai / Tagihan" sortKey="amount" sort={docTableSort} onSort={setDocTableSort} defaultDir="desc" align="right" className="px-3 py-3" />
                    )}
                    <SortableTh label="Status" sortKey="status" sort={docTableSort} onSort={setDocTableSort} className="px-3 py-3" />
                    <SortableTh label="Disubmit Oleh" sortKey="uploader" sort={docTableSort} onSort={setDocTableSort} className="px-3 py-3" />
                    <th className="py-3 pl-3 pr-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {visibleDocs.map((doc) => (
                    <DocTableRow
                      key={doc.id}
                      doc={doc}
                      activeTab={activeTab}
                      deletingId={deletingId}
                      onOpenDoc={handleOpenDoc}
                      onDownloadDoc={handleDownloadDoc}
                      onDeleteDoc={handleDeleteManualDoc}
                      onNavigate={navigate}
                      withRoom={withRoom}
                    />
                  ))}
                </tbody>
              </table>
              {filteredDocs.length > INITIAL_VISIBLE_ROWS && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface2/30 px-5 py-3 text-xs">
                  <span className="text-sub tabular-nums">
                    Menampilkan <strong className="text-ink">{visibleDocs.length}</strong> dari{" "}
                    <strong className="text-ink">{filteredDocs.length}</strong> berkas
                  </span>
                  {visibleDocs.length < filteredDocs.length ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((n) => n + LOAD_MORE_STEP)}
                        className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                      >
                        Tampilkan {Math.min(LOAD_MORE_STEP, filteredDocs.length - visibleDocs.length)} lagi
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibleCount(filteredDocs.length)}
                        className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                      >
                        Tampilkan Semua
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setVisibleCount(INITIAL_VISIBLE_ROWS)}
                      className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                    >
                      Ringkas ke {INITIAL_VISIBLE_ROWS}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Grid view for Legal & Finance documents */
            <>
              <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleDocs.map((doc) => (
                  <DocGridCard
                    key={doc.id}
                    doc={doc}
                    activeTab={activeTab}
                    deletingId={deletingId}
                    onOpenDoc={handleOpenDoc}
                    onDownloadDoc={handleDownloadDoc}
                    onDeleteDoc={handleDeleteManualDoc}
                    onNavigate={navigate}
                    withRoom={withRoom}
                  />
                ))}
              </div>
              {filteredDocs.length > INITIAL_VISIBLE_ROWS && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface2/30 px-5 py-3 text-xs">
                  <span className="text-sub tabular-nums">
                    Menampilkan <strong className="text-ink">{visibleDocs.length}</strong> dari{" "}
                    <strong className="text-ink">{filteredDocs.length}</strong> berkas
                  </span>
                  {visibleDocs.length < filteredDocs.length ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((n) => n + LOAD_MORE_STEP)}
                        className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                      >
                        Tampilkan {Math.min(LOAD_MORE_STEP, filteredDocs.length - visibleDocs.length)} lagi
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibleCount(filteredDocs.length)}
                        className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                      >
                        Tampilkan Semua
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setVisibleCount(INITIAL_VISIBLE_ROWS)}
                      className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-sub hover:text-ink hover:bg-surface2 cursor-pointer"
                    >
                      Ringkas ke {INITIAL_VISIBLE_ROWS}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Upload / Archive Manual Document Modal */}
      <UploadVaultModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        defaultDivision={activeTab}
        dealsOptions={overview?.deals_options || []}
        onSaved={() => fetchOverview(true, { bypassCache: true })}
      />
    </div>
  );
}
