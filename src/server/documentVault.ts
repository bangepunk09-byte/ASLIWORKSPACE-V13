import crypto from "crypto";
import type { Express, Request, Response } from "express";
import {
  buildSalesLookupContext,
  canAccessSalesPipelineServer,
  canUserAccessPipeline,
  decorateSalesDeal,
  ensureSalesPipelines,
  getDealPipelineId,
  isManagerOrLeadUser,
  isSalesDealTrashed,
  STAGE_LABEL_BY_ID,
  type SalesPipelineDeps,
} from "./salesPipeline";

export type VaultDivisionKey = "sales" | "legal" | "finance";

const VALID_DIVISIONS = new Set<VaultDivisionKey>(["sales", "legal", "finance"]);

function sanitizeSafeUrl(raw: any): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("/api/files/")) return s;
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return u.toString();
    }
  } catch {
    // Reject invalid or unsafe protocol URLs (e.g. javascript:, data:)
  }
  return "";
}

function parseValidDate(raw: any): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function toSafeNumber(val: any): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  const direct = Number(val);
  if (Number.isFinite(direct)) return direct;
  const digits = String(val).replace(/[^\d.-]+/g, "");
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIsoDateOnly(d: Date | null): string {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

function formatTenureId(daysRaw: number): string {
  const days = Math.max(0, Math.floor(daysRaw));
  if (days <= 0) return "Hari ini";
  if (days < 30) return `${days} hari`;
  const years = Math.floor(days / 365);
  const remAfterYears = days % 365;
  const months = Math.floor(remAfterYears / 30);
  const remDays = remAfterYears % 30;
  if (years > 0) {
    return months > 0 ? `${years} thn ${months} bln` : `${years} tahun`;
  }
  if (months > 0) {
    return remDays >= 7 && months < 3 ? `${months} bln ${remDays} hr` : `${months} bulan`;
  }
  return `${days} hari`;
}

function buildDealSalesLink(deal: any): string {
  const pid = getDealPipelineId(deal);
  const qs = new URLSearchParams();
  if (deal?.id) qs.set("deal", String(deal.id));
  if (pid && pid !== "default") qs.set("pipeline", pid);
  const q = qs.toString();
  return q ? `/sales?${q}` : "/sales";
}

function normalizeFileUrl(fileObj: any): string {
  const fid = String(fileObj?.id || fileObj?.file_id || "").trim();
  const rawUrl = sanitizeSafeUrl(fileObj?.url);
  if (rawUrl) return rawUrl;
  if (fid && !fid.includes("/") && !fid.includes("..")) {
    return `/api/files/${encodeURIComponent(fid)}`;
  }
  return "";
}

function resolveFileDedupKey(fileObj: any, fallbackUrl: string): string {
  const fid = String(fileObj?.id || fileObj?.file_id || "").trim();
  if (fid) return `fid:${fid}`;
  if (fallbackUrl) return `url:${fallbackUrl.toLowerCase()}`;
  const nm = String(fileObj?.name || "").trim().toLowerCase();
  return nm ? `name:${nm}` : "";
}

function pickEarliestDate(candidates: Array<any>): Date | null {
  let best: Date | null = null;
  for (const raw of candidates) {
    const d = parseValidDate(raw);
    if (!d) continue;
    if (!best || d.getTime() < best.getTime()) {
      best = d;
    }
  }
  return best;
}

export function ensureDocumentVaultCollection(db: Record<string, any>) {
  if (!Array.isArray(db.document_vault_files)) {
    db.document_vault_files = [];
  }
  return db.document_vault_files;
}

interface ExtractedDocEntry {
  id: string;
  file_id: string;
  division: VaultDivisionKey;
  source: "sales_pipeline" | "manual";
  name: string;
  url: string;
  is_link_only: boolean;
  size: number;
  content_type: string;
  doc_category: string;
  doc_group_key: string;
  version: string;
  status: string;
  status_label: string;
  review_approved: boolean;
  deal_id: string;
  company_name: string;
  deal_value: number;
  pipeline_id: string;
  pipeline_name: string;
  sales_link: string;
  uploaded_by: string;
  uploaded_by_name: string;
  uploaded_at: string;
  note: string;
  invoice_number?: string;
  invoice_amount?: number;
  invoice_due_date?: string;
  invoice_paid_date?: string;
  can_delete: boolean;
}

export function buildDocumentVaultOverviewForUser(
  db: Record<string, any>,
  reqUser: any
) {
  ensureDocumentVaultCollection(db);
  const pipelines = ensureSalesPipelines(db);
  const accessiblePipelines = pipelines.filter((p) =>
    canUserAccessPipeline(db, reqUser, p)
  );
  const accessiblePipelineIds = new Set(accessiblePipelines.map((p) => p.id));
  const pipelineMap = new Map(accessiblePipelines.map((p) => [p.id, p]));

  const rawDeals = (Array.isArray(db.sales_deals) ? db.sales_deals : []).filter(
    (d: any) =>
      d &&
      !isSalesDealTrashed(d) &&
      accessiblePipelineIds.has(getDealPipelineId(d))
  );

  const ctx = buildSalesLookupContext(db);
  const decoratedDeals = rawDeals.map((d: any) => decorateSalesDeal(d, db, ctx));
  const userNameById = (uid: any, fallback = "") => {
    if (!uid) return fallback;
    const u = ctx.userById.get(String(uid));
    return u?.name || fallback;
  };

  const legalDocuments: ExtractedDocEntry[] = [];
  const financeDocuments: ExtractedDocEntry[] = [];
  const salesExtraDocuments: ExtractedDocEntry[] = [];

  const legalCountByDeal = new Map<string, number>();
  const financeCountByDeal = new Map<string, number>();

  const pushExtractedDocs = (params: {
    targetList: ExtractedDocEntry[];
    countMap: Map<string, number>;
    division: "legal" | "finance";
    deal: any;
    pipelineName: string;
    salesLink: string;
    docCategory: string;
    docGroupKey: string;
    status: string;
    statusLabel: string;
    reviewApproved: boolean;
    defaultVersion: string;
    versions: any[];
    attachments: any[];
    previewLink: string;
    fallbackUpdatedAt: string;
    fallbackNote: string;
    invoiceMeta?: {
      invoice_number: string;
      invoice_amount: number;
      invoice_due_date: string;
      invoice_paid_date: string;
    };
  }) => {
    const {
      targetList,
      countMap,
      division,
      deal,
      pipelineName,
      salesLink,
      docCategory,
      docGroupKey,
      status,
      statusLabel,
      reviewApproved,
      defaultVersion,
      versions,
      attachments,
      previewLink,
      fallbackUpdatedAt,
      fallbackNote,
      invoiceMeta,
    } = params;

    const seenKeys = new Set<string>();
    const dealId = String(deal.id || "");
    const companyName = String(deal.company_name || "Tanpa Nama Klien").trim();
    const dealValue = toSafeNumber(deal.deal_value);
    const pipeId = getDealPipelineId(deal);

    const addFileRecord = (
      f: any,
      verLabel: string,
      uploaderId: string,
      uploaderName: string,
      uploadedAt: string,
      note: string,
      idxSuffix: string
    ) => {
      if (!f || typeof f !== "object") return;
      const url = normalizeFileUrl(f);
      const name = String(f.name || f.filename || "").trim();
      if (!url && !name) return;
      const dedupKey = resolveFileDedupKey(f, url);
      if (dedupKey && seenKeys.has(dedupKey)) return;
      if (dedupKey) seenKeys.add(dedupKey);

      const finalUploaderId = String(f.uploaded_by || uploaderId || "");
      const finalUploaderName =
        String(f.uploaded_by_name || "").trim() ||
        userNameById(finalUploaderId, uploaderName) ||
        deal.sales_owner_name ||
        "Tim";

      targetList.push({
        id: `sp_${division}_${dealId}_${docGroupKey}_${String(f.id || idxSuffix)}`,
        file_id: String(f.id || f.file_id || ""),
        division,
        source: "sales_pipeline",
        name: name || `${docCategory} - ${companyName}`,
        url,
        is_link_only: false,
        size: Number(f.size || 0),
        content_type: String(f.content_type || f.mimetype || ""),
        doc_category: docCategory,
        doc_group_key: docGroupKey,
        version: verLabel || defaultVersion || "v1.0",
        status,
        status_label: statusLabel,
        review_approved: reviewApproved,
        deal_id: dealId,
        company_name: companyName,
        deal_value: dealValue,
        pipeline_id: pipeId,
        pipeline_name: pipelineName,
        sales_link: salesLink,
        uploaded_by: finalUploaderId,
        uploaded_by_name: finalUploaderName,
        uploaded_at: String(
          f.uploaded_at || uploadedAt || fallbackUpdatedAt || deal.updated_at || deal.created_at || ""
        ),
        note: String(note || fallbackNote || "").trim(),
        ...(invoiceMeta || {}),
        can_delete: false,
      });
      countMap.set(dealId, (countMap.get(dealId) || 0) + 1);
    };

    // 1. Version history files & links
    const safeVersions = Array.isArray(versions) ? versions : [];
    safeVersions.forEach((v: any, vIdx: number) => {
      if (!v || typeof v !== "object") return;
      const verLabel = String(v.version || defaultVersion || `v${safeVersions.length - vIdx}.0`);
      const vUploaderId = String(v.uploaded_by || v.created_by || "");
      const vUploaderName =
        String(v.uploaded_by_name || "").trim() || userNameById(vUploaderId, "");
      const vDate = String(v.created_at || v.uploaded_at || fallbackUpdatedAt || "");
      const vNote = String(v.note || v.notes || "");

      if (Array.isArray(v.files)) {
        v.files.forEach((f: any, fIdx: number) => {
          addFileRecord(f, verLabel, vUploaderId, vUploaderName, vDate, vNote, `v${vIdx}_f${fIdx}`);
        });
      }

      const vLink = sanitizeSafeUrl(v.link_url || v.preview_url);
      if (vLink) {
        const linkKey = `url:${vLink.toLowerCase()}`;
        if (!seenKeys.has(linkKey)) {
          seenKeys.add(linkKey);
          targetList.push({
            id: `sp_${division}_${dealId}_${docGroupKey}_vlink_${vIdx}`,
            file_id: "",
            division,
            source: "sales_pipeline",
            name: `${docCategory} · ${companyName} (${verLabel})`,
            url: vLink,
            is_link_only: true,
            size: 0,
            content_type: "text/url",
            doc_category: docCategory,
            doc_group_key: docGroupKey,
            version: verLabel,
            status,
            status_label: statusLabel,
            review_approved: reviewApproved,
            deal_id: dealId,
            company_name: companyName,
            deal_value: dealValue,
            pipeline_id: pipeId,
            pipeline_name: pipelineName,
            sales_link: salesLink,
            uploaded_by: vUploaderId,
            uploaded_by_name: vUploaderName || deal.sales_owner_name || "Tim",
            uploaded_at: vDate || deal.updated_at || deal.created_at || "",
            note: vNote || fallbackNote || "",
            ...(invoiceMeta || {}),
            can_delete: false,
          });
          countMap.set(dealId, (countMap.get(dealId) || 0) + 1);
        }
      }
    });

    // 2. Aggregated attachments (includes legacy arrays & linked task attachments)
    const safeAttachments = Array.isArray(attachments) ? attachments : [];
    safeAttachments.forEach((f: any, aIdx: number) => {
      addFileRecord(
        f,
        String(f?.version || defaultVersion || "v1.0"),
        String(f?.uploaded_by || ""),
        String(f?.uploaded_by_name || ""),
        String(f?.uploaded_at || fallbackUpdatedAt || ""),
        fallbackNote,
        `att_${aIdx}`
      );
    });

    // 3. Direct preview link (Google Docs / Drive / PDF link) if not already recorded
    const cleanPreviewLink = sanitizeSafeUrl(previewLink);
    if (cleanPreviewLink) {
      const linkKey = `url:${cleanPreviewLink.toLowerCase()}`;
      if (!seenKeys.has(linkKey)) {
        seenKeys.add(linkKey);
        targetList.push({
          id: `sp_${division}_${dealId}_${docGroupKey}_preview`,
          file_id: "",
          division,
          source: "sales_pipeline",
          name: `${docCategory} · ${companyName} (Tautan Dokumen)`,
          url: cleanPreviewLink,
          is_link_only: true,
          size: 0,
          content_type: "text/url",
          doc_category: docCategory,
          doc_group_key: docGroupKey,
          version: defaultVersion || "v1.0",
          status,
          status_label: statusLabel,
          review_approved: reviewApproved,
          deal_id: dealId,
          company_name: companyName,
          deal_value: dealValue,
          pipeline_id: pipeId,
          pipeline_name: pipelineName,
          sales_link: salesLink,
          uploaded_by: String(deal.sales_owner_id || ""),
          uploaded_by_name:
            division === "legal"
              ? deal.legal_pic_name || deal.sales_owner_name || "Tim Legal"
              : deal.finance_pic_name || deal.sales_owner_name || "Tim Finance",
          uploaded_at: fallbackUpdatedAt || deal.updated_at || deal.created_at || "",
          note: fallbackNote || "",
          ...(invoiceMeta || {}),
          can_delete: false,
        });
        countMap.set(dealId, (countMap.get(dealId) || 0) + 1);
      }
    }
  };

  for (const deal of decoratedDeals) {
    const pipe = pipelineMap.get(getDealPipelineId(deal));
    const pipelineName = pipe?.name || "Sales Pipeline";
    const salesLink = buildDealSalesLink(deal);

    // Legal: NDA
    pushExtractedDocs({
      targetList: legalDocuments,
      countMap: legalCountByDeal,
      division: "legal",
      deal,
      pipelineName,
      salesLink,
      docCategory: "NDA",
      docGroupKey: "nda",
      status: String(deal.nda_status || "not_started"),
      statusLabel: String(deal.nda_status_label || deal.nda_status || "Belum Mulai"),
      reviewApproved: Boolean(deal.nda_review_approved),
      defaultVersion: String(deal.nda_draft_version || "v1.0"),
      versions: deal.nda_versions || [],
      attachments: deal.nda_attachments || [],
      previewLink: deal.nda_preview_link || "",
      fallbackUpdatedAt: deal.nda_updated_at || deal.updated_at || deal.created_at || "",
      fallbackNote: deal.nda_note || "",
    });

    // Legal: PKS
    pushExtractedDocs({
      targetList: legalDocuments,
      countMap: legalCountByDeal,
      division: "legal",
      deal,
      pipelineName,
      salesLink,
      docCategory: "PKS",
      docGroupKey: "pks",
      status: String(deal.pks_status || "not_started"),
      statusLabel: String(deal.pks_status_label || deal.pks_status || "Belum Mulai"),
      reviewApproved: Boolean(deal.pks_review_approved),
      defaultVersion: String(deal.pks_draft_version || "v1.0"),
      versions: deal.pks_versions || [],
      attachments: deal.pks_attachments || [],
      previewLink: deal.pks_preview_link || "",
      fallbackUpdatedAt: deal.pks_updated_at || deal.updated_at || deal.created_at || "",
      fallbackNote: deal.pks_note || "",
    });

    // Finance: Invoice / PO
    pushExtractedDocs({
      targetList: financeDocuments,
      countMap: financeCountByDeal,
      division: "finance",
      deal,
      pipelineName,
      salesLink,
      docCategory: "Invoice / PO",
      docGroupKey: "invoice",
      status: String(deal.invoice_status || "not_sent"),
      statusLabel: String(deal.invoice_status_label || deal.invoice_status || "Belum Dikirim"),
      reviewApproved: Boolean(deal.invoice_review_approved),
      defaultVersion: String(deal.invoice_draft_version || "v1.0"),
      versions: deal.invoice_versions || [],
      attachments: deal.invoice_attachments || [],
      previewLink: deal.invoice_preview_link || "",
      fallbackUpdatedAt:
        deal.invoice_paid_date || deal.invoice_sent_date || deal.updated_at || deal.created_at || "",
      fallbackNote: deal.invoice_note || "",
      invoiceMeta: {
        invoice_number: String(deal.invoice_number || ""),
        invoice_amount: toSafeNumber(deal.invoice_amount || deal.deal_value),
        invoice_due_date: String(deal.invoice_due_date || ""),
        invoice_paid_date: String(deal.invoice_paid_date || ""),
      },
    });

    // Custom Legal & Finance documents from Sales Pipeline
    const customDocs = Array.isArray(deal.custom_documents) ? deal.custom_documents : [];
    for (const cd of customDocs) {
      if (!cd || typeof cd !== "object") continue;
      const team: "legal" | "finance" = cd.team === "finance" ? "finance" : "legal";
      const docTitle = String(cd.title || (team === "finance" ? "Dokumen Finance" : "Dokumen Legal")).trim();
      pushExtractedDocs({
        targetList: team === "finance" ? financeDocuments : legalDocuments,
        countMap: team === "finance" ? financeCountByDeal : legalCountByDeal,
        division: team,
        deal,
        pipelineName,
        salesLink,
        docCategory: docTitle,
        docGroupKey: String(cd.id || docTitle.toLowerCase().replace(/\s+/g, "_")),
        status: String(cd.status || (team === "finance" ? "not_sent" : "not_started")),
        statusLabel: String(cd.status_label || cd.status || "Aktif"),
        reviewApproved: Boolean(cd.review_approved),
        defaultVersion: String(cd.draft_version || "v1.0"),
        versions: cd.versions || [],
        attachments: cd.attachments || [],
        previewLink: cd.preview_link || "",
        fallbackUpdatedAt: cd.updated_at || cd.created_at || deal.updated_at || "",
        fallbackNote: cd.notes || "",
        ...(team === "finance"
          ? {
              invoiceMeta: {
                invoice_number: String(deal.invoice_number || ""),
                invoice_amount: toSafeNumber(deal.invoice_amount || deal.deal_value),
                invoice_due_date: String(deal.invoice_due_date || ""),
                invoice_paid_date: String(deal.invoice_paid_date || ""),
              },
            }
          : {}),
      });
    }
  }

  // Merge manually uploaded cabinet files
  const isAdminOrManager =
    reqUser?.role === "admin" || isManagerOrLeadUser(reqUser, db);
  const dealById = new Map(decoratedDeals.map((d: any) => [String(d.id), d]));
  const manualFiles = Array.isArray(db.document_vault_files)
    ? db.document_vault_files
    : [];

  for (const mf of manualFiles) {
    if (!mf || mf.deleted) continue;
    const div: VaultDivisionKey = VALID_DIVISIONS.has(mf.division)
      ? mf.division
      : "legal";
    const linkedDeal = mf.deal_id ? dealById.get(String(mf.deal_id)) : null;
    if (mf.deal_id && !linkedDeal) {
      // Deal belongs to a pipeline the user cannot access or was deleted
      continue;
    }
    const pipe = linkedDeal ? pipelineMap.get(getDealPipelineId(linkedDeal)) : null;
    const url = normalizeFileUrl({ id: mf.file_id, url: mf.url });
    const entry: ExtractedDocEntry = {
      id: String(mf.id),
      file_id: String(mf.file_id || ""),
      division: div,
      source: "manual",
      name: String(mf.title || mf.file_name || "Dokumen"),
      url,
      is_link_only: Boolean(mf.is_link_only && !mf.file_id),
      size: Number(mf.size || 0),
      content_type: String(mf.content_type || ""),
      doc_category: String(
        mf.doc_category ||
          (div === "legal" ? "Dokumen Legal" : div === "finance" ? "Dokumen Finance" : "Dokumen Sales")
      ),
      doc_group_key: "manual",
      version: String(mf.version || "v1.0"),
      status: "archived",
      status_label: "Tersimpan di Library",
      review_approved: true,
      deal_id: linkedDeal ? String(linkedDeal.id) : "",
      company_name: String(linkedDeal?.company_name || mf.company_name || "Umum / Internal"),
      deal_value: toSafeNumber(linkedDeal?.deal_value),
      pipeline_id: linkedDeal ? getDealPipelineId(linkedDeal) : "",
      pipeline_name: pipe?.name || "Arsip Divisi",
      sales_link: linkedDeal ? buildDealSalesLink(linkedDeal) : "",
      uploaded_by: String(mf.uploaded_by || ""),
      uploaded_by_name:
        String(mf.uploaded_by_name || "").trim() ||
        userNameById(mf.uploaded_by, "Anggota Tim"),
      uploaded_at: String(mf.uploaded_at || mf.created_at || ""),
      note: String(mf.note || ""),
      can_delete:
        Boolean(isAdminOrManager) ||
        Boolean(reqUser?.user_id && String(mf.uploaded_by) === String(reqUser.user_id)),
    };

    if (div === "legal") {
      legalDocuments.push(entry);
      if (linkedDeal) {
        const did = String(linkedDeal.id);
        legalCountByDeal.set(did, (legalCountByDeal.get(did) || 0) + 1);
      }
    } else if (div === "finance") {
      financeDocuments.push(entry);
      if (linkedDeal) {
        const did = String(linkedDeal.id);
        financeCountByDeal.set(did, (financeCountByDeal.get(did) || 0) + 1);
      }
    } else {
      salesExtraDocuments.push(entry);
    }
  }

  // Sort newest first
  const byUploadedDesc = (a: ExtractedDocEntry, b: ExtractedDocEntry) => {
    const ta = parseValidDate(a.uploaded_at)?.getTime() || 0;
    const tb = parseValidDate(b.uploaded_at)?.getTime() || 0;
    return tb - ta;
  };
  legalDocuments.sort(byUploadedDesc);
  financeDocuments.sort(byUploadedDesc);
  salesExtraDocuments.sort(byUploadedDesc);

  // Build Sales Client List aggregated per client/company
  const nowMs = Date.now();
  const clientGroups = new Map<string, any[]>();
  for (const deal of decoratedDeals) {
    const rawName = String(deal.company_name || "Tanpa Nama Klien").trim();
    const key = rawName.toLowerCase();
    const list = clientGroups.get(key) || [];
    list.push(deal);
    clientGroups.set(key, list);
  }

  const salesClients = Array.from(clientGroups.entries()).map(([normKey, deals]) => {
    // Sort deals by updated_at desc so deals[0] is latest
    deals.sort((a, b) => {
      const ta = parseValidDate(a.updated_at || a.created_at)?.getTime() || 0;
      const tb = parseValidDate(b.updated_at || b.created_at)?.getTime() || 0;
      return tb - ta;
    });

    const latest = deals[0];
    const wonDeals = deals.filter((d) => d.stage === "closed_won");
    const lostDeals = deals.filter((d) => d.stage === "closed_lost");
    const activeDeals = deals.filter(
      (d) => d.stage !== "closed_won" && d.stage !== "closed_lost"
    );

    const wonDateCandidates: any[] = [];
    for (const d of wonDeals) {
      wonDateCandidates.push(
        d.client_lifecycle?.contract_start,
        d.contract_start_date,
        d.closed_won_at,
        d.won_at,
        d.legal_tracker?.pks?.signed_at,
        d.invoice_paid_date,
        d.stage_entered_at,
        d.created_at
      );
    }
    const firstWonDate = pickEarliestDate(wonDateCandidates);
    const firstPipelineDate = pickEarliestDate(
      deals.map((d) => d.created_at || d.stage_entered_at || d.updated_at)
    );
    const firstDealDate = firstWonDate || firstPipelineDate;
    const firstDealDateSource = firstWonDate ? "won" : "pipeline";

    const tenureDays = firstDealDate
      ? Math.max(0, Math.floor((nowMs - firstDealDate.getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    const wonDealValue = wonDeals.reduce((sum, d) => sum + toSafeNumber(d.deal_value), 0);
    const nonLostValue = deals
      .filter((d) => d.stage !== "closed_lost")
      .reduce((sum, d) => sum + toSafeNumber(d.deal_value), 0);
    const allDealsValue = deals.reduce((sum, d) => sum + toSafeNumber(d.deal_value), 0);
    const totalDealValue = nonLostValue > 0 ? nonLostValue : allDealsValue;

    const statusGroup =
      wonDeals.length > 0
        ? "existing"
        : activeDeals.length > 0
        ? "active"
        : "lost";

    const pipelineIds = Array.from(new Set(deals.map((d) => getDealPipelineId(d))));
    const pipelineNames = pipelineIds.map(
      (pid) => pipelineMap.get(pid)?.name || "Sales Pipeline"
    );

    let legalDocCount = 0;
    let financeDocCount = 0;
    for (const d of deals) {
      const did = String(d.id);
      legalDocCount += legalCountByDeal.get(did) || 0;
      financeDocCount += financeCountByDeal.get(did) || 0;
    }

    const contractEndDates = deals
      .map((d) => parseValidDate(d.client_lifecycle?.contract_end || d.contract_end_date))
      .filter(Boolean) as Date[];
    contractEndDates.sort((a, b) => b.getTime() - a.getTime());
    const latestContractEnd = contractEndDates[0] ? toIsoDateOnly(contractEndDates[0]) : "";

    const primaryContactDeal =
      deals.find((d) => d.contact_name || d.contact_email || d.contact_phone) || latest;

    return {
      id: `client_${Buffer.from(normKey).toString("base64url").slice(0, 24)}`,
      company_name: String(latest.company_name || "Tanpa Nama Klien").trim(),
      industry: String(deals.find((d) => d.industry)?.industry || "").trim(),
      contact_name: String(primaryContactDeal?.contact_name || "").trim(),
      contact_email: String(primaryContactDeal?.contact_email || "").trim(),
      contact_phone: String(primaryContactDeal?.contact_phone || "").trim(),
      owner_id: String(latest.sales_owner_id || ""),
      owner_name: String(latest.sales_owner_name || "Tim Sales"),
      owner_avatar: String(latest.sales_owner_avatar || ""),
      pipeline_ids: pipelineIds,
      pipeline_names: pipelineNames,
      status_group: statusGroup,
      latest_stage: String(latest.stage || "lead"),
      latest_stage_label: String(
        latest.stage_label || STAGE_LABEL_BY_ID[latest.stage] || latest.stage || "Lead"
      ),
      first_deal_date: toIsoDateOnly(firstDealDate),
      first_deal_date_source: firstDealDateSource,
      tenure_days: tenureDays,
      tenure_label: firstDealDate ? formatTenureId(tenureDays) : "—",
      contract_end_date: latestContractEnd,
      deal_count: deals.length,
      won_deal_count: wonDeals.length,
      active_deal_count: activeDeals.length,
      lost_deal_count: lostDeals.length,
      total_deal_value: totalDealValue,
      won_deal_value: wonDealValue,
      legal_doc_count: legalDocCount,
      finance_doc_count: financeDocCount,
      latest_deal_id: String(latest.id),
      sales_link: buildDealSalesLink(latest),
      deals: deals.map((d) => ({
        id: String(d.id),
        company_name: String(d.company_name || ""),
        title: String(d.deal_title || d.product_name || d.service_type || d.brand || "").trim(),
        stage: String(d.stage || "lead"),
        stage_label: String(d.stage_label || STAGE_LABEL_BY_ID[d.stage] || d.stage || ""),
        deal_value: toSafeNumber(d.deal_value),
        pipeline_id: getDealPipelineId(d),
        pipeline_name: pipelineMap.get(getDealPipelineId(d))?.name || "Sales Pipeline",
        owner_name: String(d.sales_owner_name || "Tim Sales"),
        created_at: String(d.created_at || ""),
        contract_start_date: String(d.client_lifecycle?.contract_start || d.contract_start_date || ""),
        contract_end_date: String(d.client_lifecycle?.contract_end || d.contract_end_date || ""),
        invoice_status: String(d.invoice_status || ""),
        invoice_status_label: String(d.invoice_status_label || ""),
        nda_status_label: String(d.nda_status_label || ""),
        pks_status_label: String(d.pks_status_label || ""),
        sales_link: buildDealSalesLink(d),
      })),
    };
  });

  // Sort clients: Existing clients first, then by total_deal_value desc, then tenure_days desc
  const groupRank: Record<string, number> = { existing: 0, active: 1, lost: 2 };
  salesClients.sort((a, b) => {
    const r = (groupRank[a.status_group] ?? 9) - (groupRank[b.status_group] ?? 9);
    if (r !== 0) return r;
    if (b.total_deal_value !== a.total_deal_value) {
      return b.total_deal_value - a.total_deal_value;
    }
    return b.tenure_days - a.tenure_days;
  });

  const existingClients = salesClients.filter((c) => c.status_group === "existing");
  const avgTenureDays =
    existingClients.length > 0
      ? Math.round(
          existingClients.reduce((s, c) => s + c.tenure_days, 0) / existingClients.length
        )
      : salesClients.length > 0
      ? Math.round(
          salesClients.reduce((s, c) => s + c.tenure_days, 0) / salesClients.length
        )
      : 0;

  const seenFinanceValueDeals = new Set<string>();
  let financeTotalValue = 0;
  for (const d of financeDocuments) {
    const val = toSafeNumber(d.invoice_amount || d.deal_value);
    if (val <= 0) continue;
    const dedupKey = d.deal_id ? `deal:${d.deal_id}` : `doc:${d.id}`;
    if (seenFinanceValueDeals.has(dedupKey)) continue;
    seenFinanceValueDeals.add(dedupKey);
    financeTotalValue += val;
  }

  const summary = {
    total_clients: salesClients.length,
    existing_clients: existingClients.length,
    active_prospects: salesClients.filter((c) => c.status_group === "active").length,
    total_deal_value: salesClients.reduce((s, c) => s + toSafeNumber(c.total_deal_value), 0),
    won_deal_value: salesClients.reduce((s, c) => s + toSafeNumber(c.won_deal_value), 0),
    avg_tenure_days: avgTenureDays,
    avg_tenure_label: avgTenureDays > 0 ? formatTenureId(avgTenureDays) : "—",
    legal_total: legalDocuments.length,
    legal_nda_count: legalDocuments.filter((d) => d.doc_group_key === "nda").length,
    legal_pks_count: legalDocuments.filter((d) => d.doc_group_key === "pks").length,
    legal_other_count: legalDocuments.filter(
      (d) => d.doc_group_key !== "nda" && d.doc_group_key !== "pks"
    ).length,
    finance_total: financeDocuments.length,
    finance_paid_count: financeDocuments.filter((d) => d.status === "paid").length,
    finance_invoice_count: financeDocuments.filter((d) => d.doc_group_key === "invoice").length,
    finance_total_value: financeTotalValue,
    sales_files_total: salesExtraDocuments.length,
  };

  return {
    pipelines: accessiblePipelines.map((p) => ({
      id: p.id,
      name: p.name,
      company_label: p.company_label,
      pipeline_mode: p.pipeline_mode,
    })),
    deals_options: decoratedDeals.map((d: any) => ({
      id: String(d.id),
      company_name: String(d.company_name || "Tanpa Nama Klien"),
      stage_label: String(d.stage_label || ""),
      deal_value: toSafeNumber(d.deal_value),
      pipeline_id: getDealPipelineId(d),
      pipeline_name: pipelineMap.get(getDealPipelineId(d))?.name || "Sales Pipeline",
    })),
    summary,
    sales_clients: salesClients,
    sales_documents: salesExtraDocuments,
    legal_documents: legalDocuments,
    finance_documents: financeDocuments,
    generated_at: new Date().toISOString(),
  };
}

export function registerDocumentVaultRoutes(app: Express, deps: SalesPipelineDeps) {
  const { db, getReqUser, saveDbToFile, broadcast, createAuditLog } = deps;

  const requireVaultAccess = (req: Request, res: Response) => {
    const reqUser = getReqUser(req);
    if (!reqUser) {
      res.status(401).json({ detail: "Unauthorized" });
      return null;
    }
    if (!canAccessSalesPipelineServer(reqUser, db)) {
      res.status(403).json({
        detail: "Library ini hanya dapat diakses oleh divisi yang memiliki akses Sales Pipeline.",
      });
      return null;
    }
    return reqUser;
  };

  app.get("/api/document-vault/overview", (req: Request, res: Response) => {
    const reqUser = requireVaultAccess(req, res);
    if (!reqUser) return;
    try {
      const payload = buildDocumentVaultOverviewForUser(db, reqUser);
      res.json(payload);
    } catch (err: any) {
      console.error("[DocumentVault] overview error:", err);
      res.status(500).json({ detail: "Gagal memuat data Library." });
    }
  });

  app.post("/api/document-vault/files", (req: Request, res: Response) => {
    const reqUser = requireVaultAccess(req, res);
    if (!reqUser) return;

    const body = req.body || {};
    const rawDiv = String(body.division || "legal").trim().toLowerCase() as VaultDivisionKey;
    const division: VaultDivisionKey = VALID_DIVISIONS.has(rawDiv) ? rawDiv : "legal";

    const title = String(body.title || body.file_name || "").trim().slice(0, 180);
    const fileId = String(body.file_id || "").trim().slice(0, 120);
    const safeUrl = sanitizeSafeUrl(body.url || body.external_url || (fileId ? `/api/files/${encodeURIComponent(fileId)}` : ""));

    if (!title) {
      return res.status(400).json({ detail: "Nama dokumen wajib diisi." });
    }
    if (!fileId && !safeUrl) {
      return res.status(400).json({ detail: "Upload berkas atau masukkan tautan dokumen yang valid (http/https)." });
    }

    const dealId = String(body.deal_id || "").trim();
    let companyName = String(body.company_name || "").trim().slice(0, 140);
    if (dealId) {
      const pipelines = ensureSalesPipelines(db);
      const deal = (Array.isArray(db.sales_deals) ? db.sales_deals : []).find(
        (d: any) => d && !isSalesDealTrashed(d) && String(d.id) === dealId
      );
      if (!deal) {
        return res.status(404).json({ detail: "Deal terkait tidak ditemukan." });
      }
      const pipe = pipelines.find((p) => p.id === getDealPipelineId(deal));
      if (pipe && !canUserAccessPipeline(db, reqUser, pipe)) {
        return res.status(403).json({ detail: "Anda tidak memiliki akses ke pipeline deal tersebut." });
      }
      if (!companyName) {
        companyName = String(deal.company_name || "").trim();
      }
    }

    const list = ensureDocumentVaultCollection(db);
    const nowIso = new Date().toISOString();
    const record = {
      id: `vault_${crypto.randomBytes(8).toString("hex")}`,
      division,
      title,
      file_id: fileId,
      file_name: String(body.file_name || title).trim().slice(0, 180),
      url: safeUrl,
      is_link_only: !fileId,
      size: Math.max(0, Number(body.size || 0) || 0),
      content_type: String(body.content_type || (!fileId ? "text/url" : "")).trim().slice(0, 120),
      doc_category: String(
        body.doc_category ||
          (division === "legal" ? "Dokumen Legal" : division === "finance" ? "Dokumen Finance" : "Dokumen Sales")
      )
        .trim()
        .slice(0, 80),
      version: String(body.version || "v1.0").trim().slice(0, 24),
      deal_id: dealId,
      company_name: companyName,
      note: String(body.note || "").trim().slice(0, 500),
      uploaded_by: String(reqUser.user_id || ""),
      uploaded_by_name: String(reqUser.name || "Anggota Tim"),
      uploaded_at: nowIso,
      created_at: nowIso,
    };

    list.unshift(record);
    saveDbToFile(true);
    createAuditLog?.(String(reqUser.user_id || ""), "document_vault_file_created", {
      id: record.id,
      division: record.division,
      title: record.title,
      deal_id: record.deal_id || null,
    });
    broadcast({ type: "document_vault:changed", division: record.division });

    res.status(201).json(record);
  });

  app.delete("/api/document-vault/files/:id", (req: Request, res: Response) => {
    const reqUser = requireVaultAccess(req, res);
    if (!reqUser) return;

    const targetId = String(req.params.id || "").trim();
    const list = ensureDocumentVaultCollection(db);
    const idx = list.findIndex((item: any) => item && String(item.id) === targetId);
    if (idx === -1) {
      return res.status(404).json({ detail: "Berkas arsip tidak ditemukan atau bersumber otomatis dari Sales Pipeline." });
    }

    const item = list[idx];
    const isAdminOrManager =
      reqUser?.role === "admin" || isManagerOrLeadUser(reqUser, db);
    const isOwner =
      reqUser?.user_id && String(item.uploaded_by) === String(reqUser.user_id);

    if (!isAdminOrManager && !isOwner) {
      return res.status(403).json({
        detail: "Hanya pengunggah berkas atau Admin/Manager yang dapat menghapus arsip ini.",
      });
    }

    list.splice(idx, 1);
    saveDbToFile(true);
    createAuditLog?.(String(reqUser.user_id || ""), "document_vault_file_deleted", {
      id: targetId,
      division: item.division,
      title: item.title,
    });
    broadcast({ type: "document_vault:changed", division: item.division });

    res.json({ ok: true, id: targetId });
  });
}
