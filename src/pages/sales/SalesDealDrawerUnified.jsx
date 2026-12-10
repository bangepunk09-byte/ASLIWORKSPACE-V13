import { useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshCw,
  CheckCircle2,
  MessageCircle,
  Mail,
  Send,
  ListTodo,
  ArrowUpRight,
  History,
  Link2,
  Clock,
  Users,
  Search,
  Check,
  ExternalLink,
  X,
  Paperclip,
  FileText,
  Lock,
  Share2,
  Download,
  RotateCcw,
  Reply,
  Unlink,
  ChevronDown,
  ChevronUp,
  Edit3,
  Calendar,
  Trash2,
  ArrowRightLeft,
  FilePlus2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, downloadAttachment, extractAttachmentFileId, fileUrl, resolveAttachmentSafeUrl } from "../../lib/api";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { Avatar, SearchBar } from "../../components/common";
import SmartLinkChip from "../../components/SmartLinkChip";
import { normalizeExplicitLinkInput, normalizeSafeHttpUrl } from "../../lib/smartLinks";
import { isPreviewableDocument, openDocumentPreview } from "../../lib/docPreview";
import {
  googleGmailOAuthSignIn,
  getGmailAccessToken,
  clearGmailAuth,
  getConnectedGmailEmail,
} from "../../lib/auth";
import {
  buildSalesDocumentCopy,
  buildSalesDocumentWhatsAppUrl,
  buildSalesDocumentMailtoUrl,
  formatShortDateId,
} from "../../lib/salesUtils";
import { ReviewFeedbackComposer, formatFeedbackTimestamp } from "./ReviewFeedbackComposer";

function isEscalationLeaderUser(u) {
  if (!u || u.is_bot || u.role === "assistant" || u.status === "deleted") return false;
  const salesRole = String(u.sales_team_role || "").toLowerCase();
  if (salesRole === "atasan" || salesRole === "atasan_sales") return true;
  const role = String(u.role || "").toLowerCase();
  if (
    [
      "super_admin",
      "owner",
      "admin",
      "workspace_admin",
      "manager",
      "department_manager",
      "project_manager",
      "head",
      "lead",
      "director",
      "vp",
      "cxo",
    ].includes(role)
  ) {
    return true;
  }
  return false;
}

const inpCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink outline-none transition focus:border-brand";
const selCls = "w-full text-xs font-semibold";
const areaCls =
  "w-full rounded-xl border border-border bg-surface p-3 text-xs text-ink outline-none transition focus:border-brand";
const dateCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink";

function resolveAbsoluteDocHref(att) {
  if (!att) return "";
  const safe = resolveAttachmentSafeUrl(att);
  if (safe) return safe;
  const fid = extractAttachmentFileId(att);
  if (fid) return fileUrl(fid);
  return "";
}

function formatFileBytes(bytes) {
  const num = Number(bytes);
  if (!num || Number.isNaN(num)) return "";
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function evaluateSalesDocApproval(deal, target, linkedTask, db) {
  const isInvoice = target === "invoice";
  const slot1Label = isInvoice ? "Finance Manager" : "Legal Manager";
  const slot2Label = "PIC Sales";

  let slot1Approved = false;
  let slot1By = null;
  let slot1ByName = null;
  let slot1At = null;

  let slot2Approved = false;
  let slot2By = null;
  let slot2ByName = null;
  let slot2At = null;

  const serverApp = deal?.[`${target}_approval`] || linkedTask?.approvals || linkedTask?.approval || null;
  if (serverApp && typeof serverApp === "object") {
    const slots = serverApp.sales_slots || serverApp.slots || {};
    const s1 = slots.dept_manager || slots.slot1 || null;
    const s2 = slots.sales_pic || slots.slot2 || null;

    if (s1 && (s1.approved || s1.user_id || s1.approved_at)) {
      slot1Approved = true;
      slot1By = s1.user_id || s1.approved_by || null;
      slot1ByName = s1.user_name || s1.name || "Manager";
      slot1At = s1.approved_at || s1.at || null;
    }
    if (s2 && (s2.approved || s2.user_id || s2.approved_at)) {
      slot2Approved = true;
      slot2By = s2.user_id || s2.approved_by || null;
      slot2ByName = s2.user_name || s2.name || "Sales PIC";
      slot2At = s2.approved_at || s2.at || null;
    }

    if (!slot1Approved && Array.isArray(serverApp.approved_by)) {
      const foundMgr = serverApp.approved_by.find((u) => {
        const r = String(u.role || u.bucket || "").toLowerCase();
        return r.includes("manager") || r.includes("legal") || r.includes("finance") || r.includes("admin");
      });
      if (foundMgr) {
        slot1Approved = true;
        slot1By = foundMgr.user_id;
        slot1ByName = foundMgr.name;
        slot1At = foundMgr.approved_at;
      }
    }
  }

  const dealDocObj = deal && typeof deal === "object" ? deal[target] || deal[`${target}_doc`] || {} : {};
  if (dealDocObj.approved_by_manager || dealDocObj.slot1_approved) {
    slot1Approved = true;
    slot1By = dealDocObj.slot1_by || slot1By;
    slot1ByName = dealDocObj.slot1_by_name || slot1ByName;
  }
  if (dealDocObj.approved_by_sales || dealDocObj.slot2_approved) {
    slot2Approved = true;
    slot2By = dealDocObj.slot2_by || slot2By;
    slot2ByName = dealDocObj.slot2_by_name || slot2ByName;
  }

  const count = (slot1Approved ? 1 : 0) + (slot2Approved ? 1 : 0);
  const isFullyApproved = count >= 2;

  return {
    target,
    needed: 2,
    slot1_label: slot1Label,
    slot1_approved: slot1Approved,
    slot1_by: slot1By,
    slot1_by_name: slot1ByName,
    slot1_at: slot1At,
    slot2_label: slot2Label,
    slot2_approved: slot2Approved,
    slot2_by: slot2By,
    slot2_by_name: slot2ByName,
    slot2_at: slot2At,
    count,
    status: isFullyApproved ? "approved" : count === 1 ? "partial" : serverApp?.status || "pending",
    is_fully_approved: isFullyApproved,
  };
}

function DocApprovalStatusPanel({
  approval,
  docLabel,
  isLegalDoc = false,
  taskStatus = null,
  onApprove,
  onRevisionRequest,
  approving = false,
  canApprove = true,
  blockReason = "",
}) {
  const [showRevisionInput, setShowRevisionInput] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  if (!approval) return null;
  const pct = approval.is_fully_approved ? 100 : approval.count === 1 ? 50 : 0;
  const isLegalDone = isLegalDoc && taskStatus === "done";
  const approvedLabel = isLegalDoc
    ? isLegalDone
      ? "2/2 Approved · Signed & Done"
      : "2/2 Approved · Tahap Signing"
    : "2/2 Approved · Siap Kirim";

  return (
    <div className="border-t border-border/70 pt-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {approval.is_fully_approved ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <span className="text-xs font-bold text-ink truncate">
            Approval 2 Pihak ({docLabel})
          </span>
          <span
            className={`text-[11px] font-semibold tabular-nums ${
              approval.is_fully_approved
                ? isLegalDoc && !isLegalDone
                  ? "text-indigo-600 dark:text-indigo-400"
                  : "text-emerald-600 dark:text-emerald-400"
                : approval.count === 1
                ? "text-amber-600 dark:text-amber-400"
                : "text-sub"
            }`}
          >
            · {approval.is_fully_approved ? approvedLabel : `${approval.count}/2 Approved`}
          </span>
        </div>

        {!approval.is_fully_approved && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={approving || !canApprove}
              onClick={() => onApprove?.("")}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              title={blockReason || "Berikan persetujuan Anda"}
            >
              <Check className="h-3 w-3 shrink-0" />
              <span>{approving ? "Menyetujui..." : "Approve"}</span>
            </button>
            <button
              type="button"
              disabled={approving}
              onClick={() => setShowRevisionInput((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/55 dark:text-amber-300 dark:hover:bg-amber-900/60 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3 shrink-0" />
              <span>Revisi</span>
            </button>
          </div>
        )}
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface2">
        <div
          className={`h-full transition-all duration-300 ${
            approval.is_fully_approved
              ? isLegalDoc && !isLegalDone
                ? "bg-indigo-500"
                : "bg-emerald-500"
              : "bg-amber-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 text-xs">
        {[
          {
            key: "slot1",
            label: approval.slot1_label,
            done: approval.slot1_approved,
            byName: approval.slot1_by_name,
          },
          {
            key: "slot2",
            label: approval.slot2_label,
            done: approval.slot2_approved,
            byName: approval.slot2_by_name,
          },
        ].map((slot) => (
          <div key={slot.key} className="flex items-center gap-1.5 min-w-0">
            {slot.done ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Clock className="h-3.5 w-3.5 shrink-0 text-sub/70" />
            )}
            <span className="font-semibold text-ink truncate">{slot.label}:</span>
            <span
              className={`truncate ${
                slot.done
                  ? "font-semibold text-emerald-700 dark:text-emerald-400"
                  : "text-sub"
              }`}
            >
              {slot.done ? slot.byName || "Approved" : "Menunggu"}
            </span>
          </div>
        ))}
      </div>

      {approval.is_fully_approved && isLegalDoc && !isLegalDone && (
        <p className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
          Otomatis masuk status Signing. Setelah tanda tangan selesai, pindahkan kartu ke Done di Menu Tugas.
        </p>
      )}

      {showRevisionInput && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={revisionNote}
            onChange={(e) => setRevisionNote(e.target.value)}
            placeholder="Tulis catatan revisi singkat..."
            className="h-8 flex-1 rounded-lg border border-amber-300 bg-surface px-2.5 text-xs text-ink outline-none focus:border-brand"
          />
          <button
            type="button"
            disabled={approving || !revisionNote.trim()}
            onClick={() => {
              onRevisionRequest?.(revisionNote.trim());
              setRevisionNote("");
              setShowRevisionInput(false);
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
          >
            Kirim Revisi
          </button>
        </div>
      )}

      {!approval.is_fully_approved && blockReason && !showRevisionInput && (
        <p className="text-[11px] text-sub">{blockReason}</p>
      )}
    </div>
  );
}

function DocShareApprovalPicker({
  open,
  target,
  team = "legal",
  docLabel,
  groups = [],
  loadingGroups = false,
  users = [],
  me,
  sending = false,
  onSelectGroup,
  onSelectUser,
  onClose,
}) {
  const [tab, setTab] = useState("group");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) {
      setTab("group");
      setSearch("");
    }
  }, [open, target]);

  const isFinanceDoc = team === "finance" || target === "invoice";
  const officialCollabGroupId = isFinanceDoc
    ? "group_private_salesxfinance"
    : "group_private_salesxlegal";
  const officialCollabName = isFinanceDoc ? "salesxfinance" : "salesxlegal";

  const sortedFilteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (Array.isArray(groups) ? groups : []).filter((g) => {
      if (!g || !g.id) return false;
      if (!q) return true;
      return String(g.name || "").toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      const aOfficial =
        a.id === officialCollabGroupId ||
        String(a.name || "").trim().toLowerCase() === officialCollabName;
      const bOfficial =
        b.id === officialCollabGroupId ||
        String(b.name || "").trim().toLowerCase() === officialCollabName;
      if (aOfficial && !bOfficial) return -1;
      if (!aOfficial && bOfficial) return 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "id", { sensitivity: "base" });
    });
  }, [groups, search, officialCollabGroupId, officialCollabName]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (Array.isArray(users) ? users : []).filter((u) => {
      if (!u || u.user_id === me?.user_id || u.is_bot) return false;
      if (!q) return true;
      return (
        String(u.name || "").toLowerCase().includes(q) ||
        String(u.department || "").toLowerCase().includes(q) ||
        String(u.job_title || "").toLowerCase().includes(q)
      );
    });
  }, [users, search, me?.user_id]);

  return (
    <div className="border-t border-border/70 pt-3.5 space-y-2.5 animate-fadeIn">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Share2 className="h-3.5 w-3.5 text-brand" />
          <p className="text-xs font-bold text-ink">
            Kirim Approval {docLabel} ke Group / Rekan
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1 rounded-lg bg-surface2/60 p-1">
        <button
          type="button"
          onClick={() => setTab("group")}
          className={`flex-1 rounded-md py-1 text-center text-xs font-bold transition ${
            tab === "group" ? "bg-surface text-brand shadow-2xs" : "text-sub hover:text-ink"
          }`}
        >
          Pilih Group Privat / Divisi
        </button>
        <button
          type="button"
          onClick={() => setTab("user")}
          className={`flex-1 rounded-md py-1 text-center text-xs font-bold transition ${
            tab === "user" ? "bg-surface text-brand shadow-2xs" : "text-sub hover:text-ink"
          }`}
        >
          Cari Rekan / PIC
        </button>
      </div>

      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder={tab === "group" ? "Cari nama group..." : "Cari nama rekan atau jabatan..."}
      />

      {tab === "group" ? (
        loadingGroups ? (
          <p className="py-3 text-center text-xs text-sub">Memuat daftar group...</p>
        ) : sortedFilteredGroups.length === 0 ? (
          <p className="py-3 text-center text-xs text-sub">Tidak ada group yang cocok.</p>
        ) : (
          <div className="max-h-48 divide-y divide-border/60 overflow-y-auto">
            {sortedFilteredGroups.map((g) => {
              const isOfficial =
                g.id === officialCollabGroupId ||
                String(g.name || "").trim().toLowerCase() === officialCollabName;
              return (
                <button
                  key={g.id}
                  type="button"
                  disabled={sending}
                  onClick={() => onSelectGroup?.(g.id)}
                  className="flex w-full items-center justify-between gap-2 px-1.5 py-2 text-left text-xs font-semibold text-ink transition hover:bg-surface2/60 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Users className="h-3.5 w-3.5 shrink-0 text-brand" />
                    <span className="truncate">{g.name}</span>
                  </div>
                  {isOfficial && (
                    <span className="shrink-0 text-[10px] font-bold text-brand">
                      Resmi
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )
      ) : filteredUsers.length === 0 ? (
        <p className="py-2 text-xs text-sub">Tidak ada rekan yang cocok.</p>
      ) : (
        <div className="grid max-h-44 gap-1 overflow-y-auto sm:grid-cols-2">
          {filteredUsers.map((u) => (
            <button
              key={u.user_id}
              type="button"
              disabled={sending}
              onClick={() => onSelectUser?.(u.user_id)}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold transition hover:bg-surface2/70 disabled:opacity-50 cursor-pointer"
            >
              <Avatar user={u} size={24} showStatus={false} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-ink">{u.name}</p>
                {(u.department || u.job_title) && (
                  <p className="truncate text-[10.5px] font-normal text-sub">
                    {u.department || u.job_title}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function formatGmailAuthError(err, fallback = "Gagal terhubung ke akun Gmail.") {
  const code = String(err?.code || "");
  if (code === "auth/popup-closed-by-user") return "Popup login Gmail ditutup sebelum selesai.";
  if (code === "auth/popup-blocked") return "Popup login Gmail diblokir browser. Izinkan popup lalu coba lagi.";
  return err?.response?.data?.detail || err?.message || fallback;
}

async function ensureSalesGmailToken(forcePrompt = false) {
  if (!forcePrompt) {
    const existing = await getGmailAccessToken();
    if (existing) {
      return { token: existing, email: getConnectedGmailEmail() || "" };
    }
  }
  if (forcePrompt) {
    clearGmailAuth();
  }
  const authRes = await googleGmailOAuthSignIn();
  if (!authRes?.accessToken) {
    throw new Error("Token akses Gmail tidak diperoleh. Pastikan izin membaca & mengirim Gmail disetujui.");
  }
  return {
    token: authRes.accessToken,
    email: authRes.email || getConnectedGmailEmail() || "",
  };
}

function GmailThreadPickerBox({
  dealId,
  defaultQuery = "",
  linkedThreadId = "",
  onPickThread,
  picking = false,
  onClose,
}) {
  const [query, setQuery] = useState(defaultQuery || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [threads, setThreads] = useState([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [accountEmail, setAccountEmail] = useState(() => getConnectedGmailEmail() || "");

  useEffect(() => {
    setQuery((prev) => prev || defaultQuery || "");
  }, [defaultQuery]);

  const loadThreads = async (searchText, forcePrompt = false) => {
    if (!dealId) return;
    setLoading(true);
    setError("");
    try {
      let authInfo = await ensureSalesGmailToken(forcePrompt);
      if (authInfo.email) setAccountEmail(authInfo.email);

      const postSearch = async (token) =>
        api.post(`/sales/deals/${dealId}/gmail/threads`, {
          gmail_access_token: token,
          query: String(searchText ?? query).trim(),
          max_results: 12,
        });

      let resp;
      try {
        resp = await postSearch(authInfo.token);
      } catch (err) {
        const status = err?.response?.status;
        const expired = Boolean(err?.response?.data?.gmail_auth_expired);
        if ((status === 401 || status === 403 || expired) && !forcePrompt) {
          authInfo = await ensureSalesGmailToken(true);
          if (authInfo.email) setAccountEmail(authInfo.email);
          resp = await postSearch(authInfo.token);
        } else {
          throw err;
        }
      }

      const data = resp?.data || {};
      if (data.account_email) setAccountEmail(data.account_email);
      setThreads(Array.isArray(data.threads) ? data.threads : []);
      setHasLoaded(true);
    } catch (err) {
      setError(formatGmailAuthError(err, "Gagal memuat daftar thread Gmail."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const existingToken = await getGmailAccessToken();
      if (existingToken && !cancelled && !hasLoaded && dealId) {
        loadThreads(defaultQuery || "", false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dealId]);

  return (
    <div className="space-y-2.5 rounded-xl border border-sky-200/80 bg-surface p-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-ink">Pilih Thread Email Awal (Gmail)</p>
          <p className="text-[11px] text-sub">
            {accountEmail
              ? `Akun terhubung: ${accountEmail}`
              : "Hubungkan Gmail untuk mencari riwayat email approach klien"}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchBar
          value={query}
          onChange={setQuery}
          variant="subtle"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              loadThreads(query, false);
            }
          }}
          placeholder="Cari email klien, nama PT, atau subjek..."
          className="flex-1"
        />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => loadThreads(query, false)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-[11px] font-bold text-white shadow-2xs transition hover:bg-sky-700 disabled:opacity-55 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 shrink-0 ${loading ? "animate-spin" : ""}`} />
            <span>
              {loading
                ? "Memuat..."
                : hasLoaded
                ? "Cari Thread"
                : accountEmail
                ? "Muat Thread"
                : "Hubungkan & Cari"}
            </span>
          </button>
          {accountEmail && (
            <button
              type="button"
              disabled={loading}
              onClick={() => loadThreads(query, true)}
              title="Ganti akun Gmail"
              className="inline-flex h-8 items-center rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub transition hover:bg-surface2 hover:text-ink disabled:opacity-50 cursor-pointer"
            >
              Ganti Akun
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/45 dark:text-rose-300">
          {error}
        </div>
      )}

      {hasLoaded && threads.length === 0 && !loading && !error && (
        <div className="rounded-lg border border-dashed border-border bg-surface2/40 px-3 py-3 text-center text-[11px] text-sub">
          Tidak ditemukan thread Gmail untuk kata kunci{" "}
          <span className="font-bold text-ink">{query || "(kosong)"}</span>. Coba ubah kata kunci atau kosongkan untuk melihat email terbaru.
        </div>
      )}

      {threads.length > 0 && (
        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
          {threads.map((th) => {
            const isSelected = Boolean(linkedThreadId && linkedThreadId === th.thread_id);
            const recentMsgs = Array.isArray(th.messages) ? th.messages.slice(-2) : [];
            return (
              <div
                key={th.thread_id}
                className={`rounded-xl border p-2.5 transition ${
                  isSelected
                    ? "border-sky-400 bg-sky-50/70 dark:border-sky-700 dark:bg-sky-950/40"
                    : "border-border bg-surface2/30 hover:border-sky-300 dark:hover:border-sky-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-xs font-bold text-ink">
                        {th.subject || "(Tanpa Subjek)"}
                      </p>
                      <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                        {th.message_count || 1} email
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-sub">
                      {th.from || th.to || "-"}
                      {th.last_message_date ? ` · ${th.last_message_date}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={picking}
                    onClick={() => onPickThread?.({ ...th, account_email: accountEmail })}
                    className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition cursor-pointer ${
                      isSelected
                        ? "bg-sky-600 text-white"
                        : "border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60"
                    }`}
                  >
                    {isSelected ? <Check className="h-3 w-3" /> : <Reply className="h-3 w-3" />}
                    <span>{isSelected ? "Terpilih" : "Pilih Thread"}</span>
                  </button>
                </div>
                {recentMsgs.length > 0 ? (
                  <div className="mt-1.5 space-y-1 border-t border-border/60 pt-1.5">
                    {recentMsgs.map((m, idx) => (
                      <p key={m.id || idx} className="truncate text-[10.5px] text-sub">
                        <span className="font-semibold text-ink/80">
                          {String(m.from || "").replace(/<[^>]+>/g, "").trim() || "Email"}:
                        </span>{" "}
                        {m.snippet || "(Tanpa pratinjau)"}
                      </p>
                    ))}
                  </div>
                ) : th.snippet ? (
                  <p className="mt-1 truncate text-[10.5px] text-sub">{th.snippet}</p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EmailThreadLinkerCard({ dealId, linkedThread, defaultQuery = "", onUpdated }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleLink = async (th) => {
    if (!dealId || !th?.thread_id) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/sales/deals/${dealId}/email-thread/link`, th);
      setPickerOpen(false);
      onUpdated?.(data?.deal || null, data?.email_thread || th);
      toast.success(`Thread "${th.subject || "Email"}" ditautkan ke deal.`);
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal menautkan thread Gmail.");
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async () => {
    if (!dealId) return;
    setSaving(true);
    try {
      const { data } = await api.delete(`/sales/deals/${dealId}/email-thread`);
      onUpdated?.(data?.deal || null, null);
      toast.success("Tautan thread Gmail dilepas dari deal.");
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal melepas tautan thread.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sm:col-span-2 rounded-xl border border-border bg-surface px-3.5 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700 border border-sky-200 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300">
            <Reply className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-ink">
              Thread Email Awal Klien (Gmail)
            </p>
            <p className="text-[11px] text-sub">
              {linkedThread?.thread_id
                ? "Pengiriman NDA, PKS & Invoice via Email akan membalas thread ini agar history menyambung."
                : "Tautkan thread approach awal sales supaya pengiriman NDA, PKS & Invoice bisa langsung reply."}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => setPickerOpen((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-[11px] font-bold text-sky-700 transition hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60 disabled:opacity-50 cursor-pointer"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>{linkedThread?.thread_id ? "Ganti Thread" : "Tautkan Thread Gmail"}</span>
          </button>
          {linkedThread?.thread_id && (
            <button
              type="button"
              disabled={saving}
              onClick={handleUnlink}
              title="Lepas tautan thread"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-800/70 dark:hover:bg-rose-950/45 dark:hover:text-rose-300 disabled:opacity-50 cursor-pointer"
            >
              <Unlink className="h-3 w-3 shrink-0" />
              <span>Putus</span>
            </button>
          )}
        </div>
      </div>

      {linkedThread?.thread_id && (
        <div className="rounded-lg border border-sky-200/70 bg-sky-50/40 dark:border-sky-800/60 dark:bg-sky-950/30 px-3 py-2 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-bold text-ink truncate">
              {linkedThread.subject || "(Tanpa Subjek)"}
            </span>
            <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-700 dark:bg-sky-900/60 dark:text-sky-300">
              {linkedThread.message_count || 1} email dalam thread
            </span>
          </div>
          {(linkedThread.from || linkedThread.last_message_date) && (
            <p className="truncate text-[11px] text-sub">
              {linkedThread.from || "-"}
              {linkedThread.last_message_date ? ` · ${linkedThread.last_message_date}` : ""}
            </p>
          )}
          {Array.isArray(linkedThread.messages) && linkedThread.messages.length > 0 ? (
            <div className="space-y-0.5 border-t border-sky-200/60 dark:border-sky-800/60 pt-1">
              {linkedThread.messages.slice(-2).map((m, idx) => (
                <p key={m.id || idx} className="truncate text-[10.5px] text-sub">
                  <span className="font-semibold text-ink/80">
                    {String(m.from || "").replace(/<[^>]+>/g, "").trim() || "Email"}:
                  </span>{" "}
                  {m.snippet || "(Tanpa pratinjau)"}
                </p>
              ))}
            </div>
          ) : linkedThread.snippet ? (
            <p className="truncate text-[10.5px] text-sub">{linkedThread.snippet}</p>
          ) : null}
        </div>
      )}

      {pickerOpen && (
        <GmailThreadPickerBox
          dealId={dealId}
          defaultQuery={defaultQuery}
          linkedThreadId={linkedThread?.thread_id || ""}
          picking={saving}
          onPickThread={handleLink}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}

function SalesGmailSendModal({
  open,
  target,
  deal,
  form,
  linkedThread,
  attachments = [],
  docUrl = "",
  mailDocUrl = "",
  senderName = "Tim ASLI RI",
  onClose,
  onSent,
  onMailtoFallback,
}) {
  const docLabel = target === "nda" ? "NDA" : target === "pks" ? "PKS" : "Invoice";
  const draftVersion =
    target === "nda"
      ? form?.nda_draft_version
      : target === "pks"
      ? form?.pks_draft_version
      : "";
  const fileAttachments = useMemo(
    () => (Array.isArray(attachments) ? attachments.filter((a) => a && a.id) : []),
    [attachments]
  );

  const [selectedThread, setSelectedThread] = useState(null);
  const [replyInThread, setReplyInThread] = useState(false);
  const [showThreadPicker, setShowThreadPicker] = useState(false);
  const [toEmail, setToEmail] = useState("");
  const [ccEmail, setCcEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [selectedAttIds, setSelectedAttIds] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !target) return;
    const baseCopy = buildSalesDocumentCopy(
      { ...(deal || {}), ...(form || {}) },
      { docLabel, draftVersion, docUrl, senderName }
    );
    const hasLinked = Boolean(linkedThread?.thread_id);
    setSelectedThread(hasLinked ? linkedThread : null);
    setReplyInThread(hasLinked);
    setShowThreadPicker(false);
    setToEmail(String(form?.client_pic_email || "").trim());
    setCcEmail("");
    if (hasLinked && linkedThread?.subject) {
      const cleanSubj = String(linkedThread.subject).replace(/^re:\s*/i, "").trim();
      setSubject(cleanSubj ? `Re: ${cleanSubj}` : baseCopy.subject);
    } else {
      setSubject(baseCopy.subject);
    }
    setBodyText(baseCopy.message);
    setSelectedAttIds(fileAttachments.map((a) => String(a.id)));
    setError("");
  }, [open, target]);

  const handleToggleReplyMode = (nextReply) => {
    setReplyInThread(nextReply);
    if (nextReply && selectedThread?.subject) {
      const cleanSubj = String(selectedThread.subject).replace(/^re:\s*/i, "").trim();
      if (cleanSubj) setSubject(`Re: ${cleanSubj}`);
    } else if (!nextReply) {
      const baseCopy = buildSalesDocumentCopy(
        { ...(deal || {}), ...(form || {}) },
        { docLabel, draftVersion, docUrl, senderName }
      );
      setSubject(baseCopy.subject);
    }
  };

  const handlePickThreadInModal = (th) => {
    setSelectedThread(th);
    setReplyInThread(true);
    setShowThreadPicker(false);
    if (th?.subject) {
      const cleanSubj = String(th.subject).replace(/^re:\s*/i, "").trim();
      if (cleanSubj) setSubject(`Re: ${cleanSubj}`);
    }
  };

  const toggleAttachment = (attId) => {
    setSelectedAttIds((prev) =>
      prev.includes(attId) ? prev.filter((id) => id !== attId) : [...prev, attId]
    );
  };

  const handleConfirmSend = async (e) => {
    e?.preventDefault?.();
    if (!deal?.id || !target || sending) return;
    const cleanTo = String(toEmail || "").trim();
    if (!cleanTo || !cleanTo.includes("@")) {
      setError("Masukkan alamat email tujuan (Kepada) yang valid.");
      return;
    }
    if (!String(bodyText || "").trim()) {
      setError("Isi pesan email tidak boleh kosong.");
      return;
    }
    if (replyInThread && !selectedThread?.thread_id) {
      setError("Pilih thread email terlebih dahulu atau ubah mode ke Email Baru.");
      return;
    }

    setSending(true);
    setError("");
    try {
      let authInfo = await ensureSalesGmailToken(false);
      const sendReq = async (token, accountEmail) =>
        api.post(`/sales/deals/${deal.id}/documents/${target}/send-gmail`, {
          gmail_access_token: token,
          account_email: accountEmail || "",
          to_email: cleanTo,
          cc_email: String(ccEmail || "").trim(),
          subject: String(subject || "").trim(),
          body: String(bodyText || "").trim(),
          reply_in_thread: Boolean(replyInThread && selectedThread?.thread_id),
          thread_id: replyInThread ? selectedThread?.thread_id || "" : "",
          in_reply_to: replyInThread ? selectedThread?.last_message_id || "" : "",
          references: replyInThread ? selectedThread?.references || "" : "",
          attach_files: selectedAttIds.length > 0,
          attachment_ids: selectedAttIds,
        });

      let resp;
      try {
        resp = await sendReq(authInfo.token, authInfo.email);
      } catch (err) {
        const status = err?.response?.status;
        const expired = Boolean(err?.response?.data?.gmail_auth_expired);
        if (status === 401 || status === 403 || expired) {
          if (status === 403 && !expired) throw err;
          authInfo = await ensureSalesGmailToken(true);
          resp = await sendReq(authInfo.token, authInfo.email);
        } else {
          throw err;
        }
      }

      onSent?.(resp?.data || {});
      onClose?.();
    } catch (err) {
      setError(formatGmailAuthError(err, `Gagal mengirim ${docLabel} via Gmail.`));
    } finally {
      setSending(false);
    }
  };

  if (!open || !target) return null;

  const connectedEmail = getConnectedGmailEmail() || selectedThread?.account_email || "";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !sending && onClose?.()}>
      <DialogContent className="max-w-2xl overflow-hidden bg-[var(--c-surface)] p-0">
        <DialogHeader className="border-b border-border bg-surface2/40 px-5 py-4 text-left">
          <div className="flex items-center gap-2.5 pr-6">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300">
              {replyInThread && selectedThread?.thread_id ? (
                <Reply className="h-4 w-4" />
              ) : (
                <Mail className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-extrabold text-ink">
                Konfirmasi Kirim {docLabel} via Gmail
              </DialogTitle>
              <DialogDescription className="text-xs text-sub">
                {form?.company_name || deal?.company_name || "Klien"}
                {connectedEmail ? ` · Akun pengirim: ${connectedEmail}` : ""}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleConfirmSend} className="flex max-h-[78vh] flex-col overflow-hidden">
          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
            {/* Mode Toggle: Reply Thread vs New Email */}
            <div className="rounded-xl border border-border bg-surface2/35 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-surface p-0.5 border border-border">
                  <button
                    type="button"
                    onClick={() => handleToggleReplyMode(true)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold transition cursor-pointer ${
                      replyInThread
                        ? "bg-sky-600 text-white shadow-2xs"
                        : "text-sub hover:text-ink"
                    }`}
                  >
                    <Reply className="h-3 w-3" />
                    <span>Balas Thread Email Awal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleReplyMode(false)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold transition cursor-pointer ${
                      !replyInThread
                        ? "bg-brand text-white shadow-2xs"
                        : "text-sub hover:text-ink"
                    }`}
                  >
                    <Mail className="h-3 w-3" />
                    <span>Email Baru</span>
                  </button>
                </div>

                {replyInThread && (
                  <button
                    type="button"
                    onClick={() => setShowThreadPicker((v) => !v)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-bold text-sky-700 hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/55 dark:text-sky-300 dark:hover:bg-sky-900/60 cursor-pointer"
                  >
                    <Search className="h-3 w-3" />
                    <span>{selectedThread?.thread_id ? "Ganti Thread" : "Cari & Pilih Thread"}</span>
                  </button>
                )}
              </div>

              {replyInThread && selectedThread?.thread_id && (
                <div className="rounded-lg border border-sky-200/80 bg-sky-50/50 dark:border-sky-800/60 dark:bg-sky-950/30 px-3 py-2 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-ink truncate">
                      Membalas thread: {selectedThread.subject || "(Tanpa Subjek)"}
                    </span>
                    <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-700 dark:bg-sky-900/60 dark:text-sky-300">
                      {selectedThread.message_count || 1} email sebelumnya
                    </span>
                  </div>
                  {Array.isArray(selectedThread.messages) && selectedThread.messages.length > 0 && (
                    <div className="space-y-1 border-t border-sky-200/60 dark:border-sky-800/60 pt-1">
                      {selectedThread.messages.slice(-3).map((m, idx) => (
                        <p key={m.id || idx} className="truncate text-[10.5px] text-sub">
                          <span className="font-semibold text-ink/85">
                            {String(m.from || "").replace(/<[^>]+>/g, "").trim() || "Email"}:
                          </span>{" "}
                          {m.snippet || "(Tanpa pratinjau)"}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {replyInThread && !selectedThread?.thread_id && !showThreadPicker && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 dark:border-amber-800/70 dark:bg-amber-950/45 dark:text-amber-300 rounded-lg px-2.5 py-1.5">
                  Belum ada thread email awal yang dipilih. Klik{" "}
                  <button
                    type="button"
                    onClick={() => setShowThreadPicker(true)}
                    className="font-bold underline cursor-pointer"
                  >
                    Cari &amp; Pilih Thread
                  </button>{" "}
                  atau pilih mode Email Baru.
                </p>
              )}

              {showThreadPicker && (
                <GmailThreadPickerBox
                  dealId={deal?.id}
                  defaultQuery={form?.client_pic_email || form?.company_name || ""}
                  linkedThreadId={selectedThread?.thread_id || ""}
                  onPickThread={handlePickThreadInModal}
                  onClose={() => setShowThreadPicker(false)}
                />
              )}
            </div>

            {/* Recipient & Subject */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">
                  Kepada (Email Klien) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="nama@perusahaan.co.id"
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">
                  CC (Opsional, pisahkan koma)
                </label>
                <input
                  type="text"
                  value={ccEmail}
                  onChange={(e) => setCcEmail(e.target.value)}
                  placeholder="legal@klien.co.id, finance@..."
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-sub">Subjek Email</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink outline-none focus:border-brand"
                />
              </div>
            </div>

            {/* Body */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">Isi Email</label>
              <textarea
                rows={6}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface p-3 text-xs leading-relaxed text-ink outline-none focus:border-brand"
              />
            </div>

            {/* File Attachments */}
            {fileAttachments.length > 0 && (
              <div className="rounded-xl border border-border bg-surface2/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">
                    Lampirkan File Dokumen ({selectedAttIds.length}/{fileAttachments.length})
                  </span>
                  <span className="text-[10.5px] text-sub">Otomatis terlampir di email</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {fileAttachments.map((att) => {
                    const aid = String(att.id);
                    const checked = selectedAttIds.includes(aid);
                    return (
                      <button
                        key={aid}
                        type="button"
                        onClick={() => toggleAttachment(aid)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          checked
                            ? "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700/70 dark:bg-sky-950/55 dark:text-sky-200"
                            : "border-border bg-surface text-sub opacity-70"
                        }`}
                      >
                        <Paperclip className="h-3 w-3 shrink-0" />
                        <span className="max-w-[200px] truncate">{att.name || "Dokumen"}</span>
                        {att.sales_version && (
                          <span className="rounded bg-indigo-100 px-1 py-0.5 text-[9.5px] font-extrabold text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                            {att.sales_version}
                          </span>
                        )}
                        {checked && <Check className="h-3 w-3 text-sky-600 dark:text-sky-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/45 dark:text-rose-300">
                {error}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-[var(--c-surface)] px-5 py-3.5">
            {mailDocUrl ? (
              <a
                href={mailDocUrl}
                onClick={() => {
                  onMailtoFallback?.();
                  onClose?.();
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub transition hover:bg-surface2 hover:text-ink"
              >
                <ExternalLink className="h-3 w-3 shrink-0" />
                <span>Buka App Email (mailto:)</span>
              </a>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={onClose}
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub transition hover:bg-surface2 hover:text-ink disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-sky-700 disabled:opacity-55 cursor-pointer"
              >
                {replyInThread && selectedThread?.thread_id ? (
                  <Reply className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Send className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {sending
                    ? "Mengirim via Gmail..."
                    : replyInThread && selectedThread?.thread_id
                    ? "Konfirmasi & Balas Thread"
                    : "Konfirmasi & Kirim via Gmail"}
                </span>
              </button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UnifiedDocumentCard({
  target,
  docLabel,
  teamLabel,
  team = "legal",
  isCustom = false,
  customDoc = null,
  onUpdateCustomDoc = null,
  onDeleteCustomDoc = null,
  deletingCustomDoc = false,
  deadline = "",
  deadlineNegotiation = null,
  canProposeDeadlineNego = false,
  canResolveDeadlineNego = false,
  negotiatingDeadline = false,
  onNegotiateDeadline = null,
  form,
  setField,
  approval,
  preview,
  canUpload = true,
  uploading = false,
  onUploadVersion,
  onRemoveDocFile = null,
  removingDocFileKey = null,
  onSendDocument,
  onOpenGmailModal,
  onShare,
  sharePickerOpen,
  shareGroups,
  shareLoading,
  meetingParticipantCandidates,
  me,
  onShareApproval,
  onCreateTask,
  creatingTask,
  onWithdrawPic = null,
  withdrawingPic = false,
  feedbackLog = [],
  legacyNote = "",
  onSendFeedback,
  onApproveReview,
  sendingFeedback,
  approving,
  onCloseDrawer,
  isCreate,
  localizedStatuses = [],
  localizedPositions = [],
  extraContent = null,
  deal = null,
  linkedThread = null,
}) {
  const { t: tr } = useApp();
  const [isEditMetaOpen, setIsEditMetaOpen] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const [savingCustomMeta, setSavingCustomMeta] = useState(false);
  const [confirmDeleteCustom, setConfirmDeleteCustom] = useState(false);
  const [confirmRemoveFileKey, setConfirmRemoveFileKey] = useState(null);
  const [confirmWithdrawPic, setConfirmWithdrawPic] = useState(false);

  const isFinanceDoc = team === "finance" || target === "invoice";
  const isLegalDoc = !isFinanceDoc;

  const [draftDeadline, setDraftDeadline] = useState(deadline || "");
  const [showNegoForm, setShowNegoForm] = useState(false);
  const [negoDate, setNegoDate] = useState("");
  const [negoReason, setNegoReason] = useState("");
  const [showCounterForm, setShowCounterForm] = useState(false);
  const [counterDate, setCounterDate] = useState("");
  const [counterNote, setCounterNote] = useState("");

  const [customTitleDraft, setCustomTitleDraft] = useState(customDoc?.title || docLabel || "");
  const [customStatusDraft, setCustomStatusDraft] = useState(
    customDoc?.status || (isFinanceDoc ? "not_sent" : "not_started")
  );
  const [customVersionDraft, setCustomVersionDraft] = useState(customDoc?.draft_version || "v1.0");
  const [customPositionDraft, setCustomPositionDraft] = useState(customDoc?.position || "us");

  useEffect(() => {
    setDraftDeadline(deadline || "");
  }, [deadline]);

  useEffect(() => {
    if (!isCustom || !customDoc) return;
    setCustomTitleDraft(customDoc.title || docLabel || "");
    setCustomStatusDraft(customDoc.status || (isFinanceDoc ? "not_sent" : "not_started"));
    setCustomVersionDraft(customDoc.draft_version || "v1.0");
    setCustomPositionDraft(customDoc.position || "us");
  }, [
    isCustom,
    customDoc?.title,
    customDoc?.status,
    customDoc?.draft_version,
    customDoc?.position,
    docLabel,
    isFinanceDoc,
  ]);

  const fileInputRef = useRef(null);
  const [pendingFiles, setPendingFiles] = useState([]);
  const [linkDraft, setLinkDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");

  const statusKey = isCustom ? "" : target === "invoice" ? "invoice_status" : `${target}_status`;
  const versionKey = isCustom ? "" : target === "invoice" ? "" : `${target}_draft_version`;
  const positionKey = isCustom ? "" : target === "invoice" ? "" : `${target}_position`;

  const currentStatusVal = isCustom
    ? customDoc?.status || (isFinanceDoc ? "not_sent" : "not_started")
    : form[statusKey] || "not_started";
  const currentVersionVal = isCustom
    ? customDoc?.draft_version || "v1.0"
    : versionKey
    ? form[versionKey] || "v1.0"
    : "v1.0";
  const currentPositionVal = isCustom
    ? customDoc?.position || "us"
    : positionKey
    ? form[positionKey] || "internal"
    : "internal";

  const statusObj = localizedStatuses.find((s) => s.key === currentStatusVal);
  const positionObj = localizedPositions.find((p) => p.key === currentPositionVal);

  const safeUrl = normalizeExplicitLinkInput(preview.previewUrl) || normalizeSafeHttpUrl(preview.previewUrl);
  const attList = Array.isArray(preview.attachments) ? preview.attachments : [];
  const versionList = Array.isArray(preview.versions) ? preview.versions : [];
  const hasDocContent = Boolean(safeUrl || attList.length > 0 || versionList.length > 0);
  const isFullyApproved = Boolean(approval?.is_fully_approved);
  const canSendToClient = Boolean(hasDocContent && isFullyApproved);

  const activeDeadline = String(
    deadline ||
      deadlineNegotiation?.current_deadline ||
      preview?.liveTask?.deadline ||
      ""
  )
    .trim()
    .slice(0, 10);
  const negoStatus = String(deadlineNegotiation?.status || "none").toLowerCase();
  const hasPendingNego = negoStatus === "proposed" && Boolean(deadlineNegotiation?.proposed_deadline);
  const taskStatus = preview?.taskStatus || preview?.liveTask?.status || null;
  const acceptedPics = Array.isArray(preview?.acceptedPics) ? preview.acceptedPics : [];
  const pendingPicCount = Number(preview?.pendingCount || 0);

  const salesOwnerUser = useMemo(() => {
    const ownerId = deal?.sales_owner_id || form?.sales_owner_id;
    if (!ownerId || !Array.isArray(meetingParticipantCandidates)) return null;
    return meetingParticipantCandidates.find((u) => u?.user_id === ownerId) || null;
  }, [deal?.sales_owner_id, form?.sales_owner_id, meetingParticipantCandidates]);

  const legacyAuthor = useMemo(
    () => ({
      name: salesOwnerUser?.name || deal?.sales_owner_name || tr("sales_team_sales", "PIC Sales"),
      avatar: salesOwnerUser?.avatar || "",
      roleLabel: "PIC Sales",
      createdAt:
        (isCustom ? customDoc?.updated_at : deal?.[`${target}_updated_at`]) ||
        deal?.updated_at ||
        "",
    }),
    [salesOwnerUser, deal, target, tr, isCustom, customDoc?.updated_at]
  );

  const lockHint = !hasDocContent
    ? `Unggah file atau tambahkan link ${docLabel} & lengkapi approval 2/2 agar tombol kirim aktif`
    : !isFullyApproved
    ? `Terkunci: butuh approval ${approval?.missing_roles_label || "2 pihak"} (${approval?.count || 0}/2)`
    : "";

  const handleFilesSelected = (e) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length > 0) {
      setPendingFiles((prev) => [...prev, ...picked].slice(0, 15));
    }
    e.target.value = "";
  };

  const handleUploadSubmit = async () => {
    if (uploading || isCreate || !canUpload) return;
    const cleanLink = linkDraft.trim();
    if (pendingFiles.length === 0 && !cleanLink) return;
    const ok = await onUploadVersion?.({
      files: pendingFiles,
      linkUrl: cleanLink,
      note: noteDraft.trim(),
    });
    if (ok) {
      setPendingFiles([]);
      setLinkDraft("");
      setNoteDraft("");
    }
  };

  const handleSaveCustomMeta = async () => {
    if (!isCustom || !onUpdateCustomDoc || savingCustomMeta) return;
    const cleanTitle = String(customTitleDraft || "").trim();
    if (!cleanTitle) {
      toast.error("Nama dokumen tidak boleh kosong.");
      return;
    }
    setSavingCustomMeta(true);
    try {
      const ok = await onUpdateCustomDoc({
        title: cleanTitle,
        status: customStatusDraft,
        draft_version: customVersionDraft,
        ...(isLegalDoc ? { position: customPositionDraft } : {}),
      });
      if (ok) setIsEditMetaOpen(false);
    } finally {
      setSavingCustomMeta(false);
    }
  };

  const handleProposeDeadline = async () => {
    if (!onNegotiateDeadline || negotiatingDeadline) return;
    if (!negoDate) {
      toast.error("Pilih tanggal usulan deadline baru terlebih dahulu.");
      return;
    }
    const ok = await onNegotiateDeadline({
      action: "propose",
      proposed_deadline: negoDate,
      reason: negoReason.trim(),
    });
    if (ok) {
      setShowNegoForm(false);
      setNegoDate("");
      setNegoReason("");
    }
  };

  const handleAcceptNegotiation = async () => {
    if (!onNegotiateDeadline || negotiatingDeadline) return;
    await onNegotiateDeadline({ action: "accept" });
    setShowCounterForm(false);
  };

  const handleRejectNegotiation = async () => {
    if (!onNegotiateDeadline || negotiatingDeadline) return;
    const ok = await onNegotiateDeadline({
      action: "reject",
      counter_deadline: counterDate || "",
      note: counterNote.trim(),
    });
    if (ok) {
      setShowCounterForm(false);
      setCounterDate("");
      setCounterNote("");
    }
  };

  const waUrl = buildSalesDocumentWhatsAppUrl(form, {
    docLabel,
    draftVersion: currentVersionVal,
    docUrl: safeUrl || (attList[0] ? resolveAbsoluteDocHref(attList[0]) : ""),
    senderName: me?.name || tr("sales_default_sender", "Tim ASLI RI"),
    t: tr,
  });

  const taskStatusBadge = (() => {
    if (!preview.assigned) return null;
    if (taskStatus === "done") {
      return (
        <span className="inline-flex h-7 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Done</span>
        </span>
      );
    }
    if (taskStatus === "signing") {
      return (
        <span className="inline-flex h-7 items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-bold text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Signing</span>
        </span>
      );
    }
    return (
      <span className="inline-flex h-7 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>Assigned</span>
      </span>
    );
  })();

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-4">
      {/* Top Bar: Title & Unboxed Inline Metadata / Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <h3 className="text-sm font-extrabold text-ink">{docLabel}</h3>
          {isCustom && (
            <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/55 dark:text-indigo-300">
              Custom
            </span>
          )}
          <span className="text-sub">·</span>
          <span className="text-xs font-semibold text-ink">
            {statusObj?.label || currentStatusVal}
          </span>
          {(versionKey || isCustom) && (
            <>
              <span className="text-sub">·</span>
              <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {currentVersionVal}
              </span>
            </>
          )}
          {(positionKey || (isCustom && isLegalDoc)) && (
            <>
              <span className="text-sub">·</span>
              <span className="text-xs font-medium text-sub">
                {positionObj?.label || currentPositionVal}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsEditMetaOpen((v) => !v)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-sub transition hover:border-brand hover:text-ink cursor-pointer"
          >
            <Edit3 className="h-3 w-3" />
            <span>{isEditMetaOpen ? "Tutup" : "Ubah"}</span>
          </button>

          {!isCreate && (
            <button
              type="button"
              onClick={onShare}
              disabled={uploading}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-brand/30 bg-brand/5 px-2.5 text-[11px] font-bold text-brand transition hover:bg-brand/10 cursor-pointer"
            >
              <Share2 className="h-3 w-3" />
              <span>Approval Group</span>
            </button>
          )}

          {!isCreate && taskStatusBadge}
        </div>
      </div>

      {/* Inline Meta Editor (Collapsible, Flat) */}
      {isEditMetaOpen && (
        <div className="border-t border-border/70 pt-3 space-y-3">
          {isCustom ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-sub">Nama Dokumen</label>
                  <input
                    type="text"
                    value={customTitleDraft}
                    onChange={(e) => setCustomTitleDraft(e.target.value)}
                    placeholder="Nama dokumen custom..."
                    className={inpCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Status Dokumen</label>
                  <AppSelect
                    value={customStatusDraft}
                    onValueChange={setCustomStatusDraft}
                    className={selCls}
                    options={localizedStatuses.map((opt) => ({ value: opt.key, label: opt.label }))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Versi Draf</label>
                  <input
                    type="text"
                    value={customVersionDraft}
                    onChange={(e) => setCustomVersionDraft(e.target.value)}
                    placeholder="v1.0 / v2.0"
                    className={inpCls}
                  />
                </div>
                {isLegalDoc && localizedPositions.length > 0 && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-sub">Posisi Dokumen</label>
                    <AppSelect
                      value={customPositionDraft}
                      onValueChange={setCustomPositionDraft}
                      className={selCls}
                      options={localizedPositions.map((opt) => ({ value: opt.key, label: opt.label }))}
                    />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {onDeleteCustomDoc ? (
                  confirmDeleteCustom ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Hapus dokumen ini?</span>
                      <button
                        type="button"
                        disabled={deletingCustomDoc}
                        onClick={() => onDeleteCustomDoc?.()}
                        className="inline-flex h-7 items-center rounded-lg bg-rose-600 px-2.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingCustomDoc ? "Menghapus..." : "Ya, Hapus"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCustom(false)}
                        className="inline-flex h-7 items-center rounded-lg border border-border bg-surface px-2 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCustom(true)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Hapus Dokumen</span>
                    </button>
                  )
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  disabled={savingCustomMeta}
                  onClick={handleSaveCustomMeta}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white shadow-2xs transition hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{savingCustomMeta ? "Menyimpan..." : "Simpan Perubahan"}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Status {docLabel}</label>
                <AppSelect
                  value={currentStatusVal}
                  onValueChange={(v) => setField(statusKey, v)}
                  className={selCls}
                  options={localizedStatuses.map((opt) => ({ value: opt.key, label: opt.label }))}
                />
              </div>
              {versionKey && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Versi Draf</label>
                  <input
                    type="text"
                    value={currentVersionVal}
                    onChange={(e) => setField(versionKey, e.target.value)}
                    placeholder="v1.0 / v2.0"
                    className={inpCls}
                  />
                </div>
              )}
              {positionKey && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Posisi Dokumen</label>
                  <AppSelect
                    value={currentPositionVal}
                    onValueChange={(v) => setField(positionKey, v)}
                    className={selCls}
                    options={localizedPositions.map((opt) => ({ value: opt.key, label: opt.label }))}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Uniform Deadline Dispatch & Negotiation Strip (Matching AutoAssignedPicField + DatePicker Design) */}
      {!isCreate && (
        <div className="rounded-2xl border border-border bg-surface2/30 p-3.5 space-y-3">
          {!preview.assigned ? (
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-sub">
                    Target Deadline {docLabel} <span className="font-normal text-sub/70">(Opsional)</span>
                  </label>
                  <DatePicker
                    value={draftDeadline}
                    onChange={(v) => setDraftDeadline(v)}
                    placeholder="Pilih target deadline (opsional)..."
                    className={dateCls}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-sub">
                    Kirim Tugas ke {teamLabel}
                  </label>
                  <button
                    type="button"
                    disabled={creatingTask}
                    onClick={() => onCreateTask?.(draftDeadline || "")}
                    title={`Kirim task ${docLabel} ke ${teamLabel}`}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white shadow-2xs transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                  >
                    <ListTodo className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {creatingTask ? "Mengirim..." : `Kirim Task ${docLabel}`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Left Column: PIC Field (Identical Uniform Style) */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-sub">
                      PIC {teamLabel}
                    </label>
                    {Boolean(
                      onWithdrawPic &&
                        preview?.taskId &&
                        taskStatus !== "done" &&
                        me?.user_id &&
                        acceptedPics.some((p) => p?.user_id === me.user_id)
                    ) && (
                      <button
                        type="button"
                        disabled={withdrawingPic}
                        onClick={() => setConfirmWithdrawPic((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer disabled:opacity-50"
                        title={`Tarik diri dari tugas ${docLabel} agar bisa diambil rekan ${teamLabel} lain`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{confirmWithdrawPic ? "Batal" : "Tarik Diri"}</span>
                      </button>
                    )}
                  </div>
                  {acceptedPics.length > 0 ? (
                    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5">
                      {acceptedPics.map((pic) => (
                        <span
                          key={pic.user_id || pic.name}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300"
                        >
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>{pic.name}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="flex h-9 items-center gap-2 overflow-hidden rounded-xl border border-dashed border-amber-300/80 bg-amber-50/40 px-3 text-xs font-medium text-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {pendingPicCount > 0
                          ? `Menunggu ${teamLabel} (${pendingPicCount} diundang)`
                          : `Menunggu konfirmasi ${teamLabel}`}
                      </span>
                    </div>
                  )}
                  {confirmWithdrawPic && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200/80 bg-rose-50/70 px-3 py-2 dark:border-rose-900/60 dark:bg-rose-950/30">
                      <span className="text-[11px] font-medium text-rose-800 dark:text-rose-200">
                        Tarik diri? Tugas dibuka lagi untuk {teamLabel}.
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={withdrawingPic}
                          onClick={async () => {
                            const ok = await onWithdrawPic?.(preview.taskId);
                            if (ok) setConfirmWithdrawPic(false);
                          }}
                          className="inline-flex h-6 items-center rounded-full bg-rose-600 px-2.5 text-[11px] font-bold text-white transition hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                        >
                          {withdrawingPic ? "Memproses..." : "Ya, Tarik Diri"}
                        </button>
                        <button
                          type="button"
                          disabled={withdrawingPic}
                          onClick={() => setConfirmWithdrawPic(false)}
                          className="inline-flex h-6 items-center rounded-full border border-border bg-surface px-2.5 text-[11px] font-semibold text-sub transition hover:text-ink cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Column: Target Deadline + Nego Action (Identical Uniform Pill Style) */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-sub">
                      Target Deadline {docLabel}
                    </label>
                    {canProposeDeadlineNego && taskStatus !== "done" && (
                      <button
                        type="button"
                        disabled={negotiatingDeadline}
                        onClick={() => {
                          setNegoDate(deadlineNegotiation?.proposed_deadline || activeDeadline || "");
                          setShowNegoForm((v) => !v);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline cursor-pointer disabled:opacity-50"
                      >
                        <ArrowRightLeft className="h-3 w-3" />
                        <span>{showNegoForm ? "Tutup Nego" : "Nego Deadline"}</span>
                      </button>
                    )}
                  </div>
                  <div className="flex min-h-9 items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                      <span className="truncate text-xs font-semibold text-ink tabular-nums">
                        {activeDeadline ? formatShortDateId(activeDeadline) : "Belum diatur"}
                      </span>
                    </div>
                    {hasPendingNego ? (
                      <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-300">
                        Nego Diajukan
                      </span>
                    ) : negoStatus === "accepted" ? (
                      <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/55 dark:text-emerald-300">
                        Disepakati
                      </span>
                    ) : negoStatus === "rejected" ? (
                      <span className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/55 dark:text-rose-300">
                        Nego Ditolak
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Legal/Finance Propose Deadline Negotiation Form */}
              {showNegoForm && canProposeDeadlineNego && (
                <div className="rounded-xl border border-brand/25 bg-surface p-3 space-y-2.5">
                  <p className="text-xs font-bold text-ink">
                    Ajukan Negosiasi Deadline ke PIC Sales
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-sub">
                        Usulan Tanggal Baru <span className="text-rose-500">*</span>
                      </label>
                      <DatePicker
                        value={negoDate}
                        onChange={setNegoDate}
                        placeholder="Pilih usulan deadline..."
                        className={dateCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-sub">
                        Alasan Negosiasi
                      </label>
                      <input
                        type="text"
                        value={negoReason}
                        onChange={(e) => setNegoReason(e.target.value)}
                        placeholder="Contoh: Butuh review pasal SLA tambahan..."
                        className={inpCls}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={negotiatingDeadline}
                      onClick={() => setShowNegoForm(false)}
                      className="inline-flex h-8 items-center rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={negotiatingDeadline || !negoDate}
                      onClick={handleProposeDeadline}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white shadow-2xs transition hover:opacity-95 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="h-3 w-3" />
                      <span>{negotiatingDeadline ? "Mengirim..." : "Ajukan Nego"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Active Pending Negotiation Banner (For Sales to Accept / Reject / Counter) */}
              {hasPendingNego && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/75 dark:border-amber-800/60 dark:bg-amber-950/25 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                        {deadlineNegotiation.proposed_by_name || teamLabel} mengajukan perubahan deadline
                      </p>
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                        {activeDeadline ? formatShortDateId(activeDeadline) : "-"} →{" "}
                        <span className="underline">
                          {formatShortDateId(deadlineNegotiation.proposed_deadline)}
                        </span>
                      </p>
                      {deadlineNegotiation.reason && (
                        <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                          Alasan: {deadlineNegotiation.reason}
                        </p>
                      )}
                    </div>

                    {canResolveDeadlineNego ? (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={negotiatingDeadline}
                          onClick={handleAcceptNegotiation}
                          className="inline-flex h-8 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-[11px] font-bold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Setujui Deadline Baru</span>
                        </button>
                        <button
                          type="button"
                          disabled={negotiatingDeadline}
                          onClick={() => setShowCounterForm((v) => !v)}
                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-amber-300 bg-surface px-3 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-700/70 dark:text-amber-300 dark:hover:bg-amber-950/55 disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Tolak / Usul Balik</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        Menunggu persetujuan PIC Sales
                      </span>
                    )}
                  </div>

                  {showCounterForm && canResolveDeadlineNego && (
                    <div className="border-t border-amber-200/80 dark:border-amber-800/60 pt-2.5 space-y-2">
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                            Usul Tanggal Balik (Opsional)
                          </label>
                          <DatePicker
                            value={counterDate}
                            onChange={setCounterDate}
                            placeholder="Kosongkan jika tetap tanggal awal"
                            className={dateCls}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                            Catatan PIC Sales
                          </label>
                          <input
                            type="text"
                            value={counterNote}
                            onChange={(e) => setCounterNote(e.target.value)}
                            placeholder="Contoh: Klien minta selesai sebelum Jumat..."
                            className={inpCls}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowCounterForm(false)}
                          className="inline-flex h-7 items-center rounded-lg border border-amber-300 bg-surface px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-50 dark:border-amber-700/70 dark:text-amber-200 dark:hover:bg-amber-950/50 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={negotiatingDeadline}
                          onClick={handleRejectNegotiation}
                          className="inline-flex h-7 items-center rounded-lg bg-amber-600 px-3 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                        >
                          {counterDate ? "Kirim Usul Balik" : "Tolak Nego"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Compact Outcome Line when Resolved */}
              {!hasPendingNego &&
                (negoStatus === "accepted" || negoStatus === "rejected") &&
                deadlineNegotiation?.resolved_by_name && (
                  <p className="text-[11px] text-sub">
                    {negoStatus === "accepted"
                      ? `Deadline baru disetujui oleh ${deadlineNegotiation.resolved_by_name}`
                      : `Usulan deadline ditolak oleh ${deadlineNegotiation.resolved_by_name}`}
                    {deadlineNegotiation.resolution_note
                      ? ` — "${deadlineNegotiation.resolution_note}"`
                      : ""}
                  </p>
                )}
            </>
          )}
        </div>
      )}

      {extraContent}

      {/* Group Approval Share Picker */}
      {!isCreate && sharePickerOpen && (
        <DocShareApprovalPicker
          open
          target={target}
          team={team}
          docLabel={docLabel}
          groups={shareGroups || []}
          loadingGroups={shareLoading}
          users={meetingParticipantCandidates}
          me={me}
          onSelectGroup={(cid) => onShareApproval?.({ conversationId: cid })}
          onSelectUser={(uid) => onShareApproval?.({ recipientUserId: uid })}
          onClose={onShare}
        />
      )}

      {/* Unified Approval Status Panel */}
      {!isCreate && (
        <DocApprovalStatusPanel
          approval={approval}
          docLabel={docLabel}
          isLegalDoc={isLegalDoc}
          taskStatus={taskStatus}
          approving={approving}
          canApprove={approval?.can_current_user_approve}
          blockReason={approval?.block_reason}
          onApprove={(txt) => onApproveReview?.(txt, "approve")}
          onRevisionRequest={(txt) => onApproveReview?.(txt, "revision")}
        />
      )}

      {/* Active Files, Links & Version History (Flat Section) */}
      <div className="border-t border-border/70 pt-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-bold text-ink">File &amp; Pratinjau Dokumen</span>
            {versionList.length > 0 && (
              <button
                type="button"
                onClick={() => setShowVersions((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
              >
                <History className="h-3 w-3" />
                <span className="tabular-nums">
                  Riwayat Versi ({versionList.length} · {versionList[0]?.version || currentVersionVal})
                </span>
              </button>
            )}
          </div>
          {preview.taskKey && (
            <Link
              to={`/tasks?task=${preview.taskId}`}
              onClick={() => onCloseDrawer?.()}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline"
            >
              <span>{preview.taskKey}</span>
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          )}
        </div>

        {/* Collapsible Version History (Flat Divide-Y) */}
        {showVersions && versionList.length > 0 && (
          <div className="max-h-44 divide-y divide-border/60 overflow-y-auto border-l-2 border-indigo-300/70 pl-3 text-[11px]">
            {versionList.map((v) => (
              <div key={v.id || v.version} className="py-2 first:pt-0.5 last:pb-0.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {v.version}
                    </span>
                    <span className="font-bold text-ink">{v.uploaded_by_name || teamLabel}</span>
                  </div>
                  <span className="text-[10.5px] text-sub tabular-nums">
                    {formatFeedbackTimestamp(v.created_at)}
                  </span>
                </div>
                {(v.note || (Array.isArray(v.files) && v.files.length > 0) || v.link_url) && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    {v.note && <p className="text-ink/90">{v.note}</p>}
                    {Array.isArray(v.files) && v.files.map((f, idx) => {
                      const canPreview = isPreviewableDocument(f) && Boolean(f.id || f.url);
                      if (canPreview) {
                        return (
                          <button
                            key={f.id || `${v.version}-${idx}`}
                            type="button"
                            onClick={() => openDocumentPreview(f)}
                            className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface2/40 px-2 py-0.5 text-xs font-medium text-ink hover:border-brand hover:text-brand cursor-pointer"
                            title="Klik untuk pratinjau dokumen"
                          >
                            <FileText className="h-3 w-3 shrink-0" />
                            <span className="max-w-[180px] truncate">{f.name}</span>
                          </button>
                        );
                      }
                      return (
                        <button
                          key={f.id || `${v.version}-${idx}`}
                          type="button"
                          onClick={() =>
                            void downloadAttachment(f).catch((err) =>
                              toast.error(err?.message || "Gagal mengunduh file.")
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface2/40 px-2 py-0.5 text-xs font-medium text-ink hover:border-brand hover:text-brand cursor-pointer"
                        >
                          <FileText className="h-3 w-3 shrink-0" />
                          <span className="max-w-[180px] truncate">{f.name}</span>
                        </button>
                      );
                    })}
                    {normalizeSafeHttpUrl(v.link_url) && (
                      <a
                        href={normalizeSafeHttpUrl(v.link_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                      >
                        <Link2 className="h-3 w-3" />
                        <span className="max-w-[260px] truncate">{v.link_url}</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Active Files & Link Chip */}
        {hasDocContent ? (
          <div className="space-y-2">
            {safeUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SmartLinkChip href={safeUrl} autoResolve className="min-w-0" />
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface2/50 px-2.5 text-xs font-bold text-ink transition hover:border-brand/40 hover:text-brand"
                >
                  Buka Link
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              </div>
            )}
            {attList.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {attList.map((att, idx) => {
                  const sz = formatFileBytes(att.size);
                  const canPreview = isPreviewableDocument(att) && Boolean(att.id || att.url);
                  const fileKey = `${target}::${att.id || att.url || att.name}`;
                  const isConfirmingRemove = confirmRemoveFileKey === fileKey;
                  const isRemovingThis = removingDocFileKey === fileKey;
                  const canRetract = Boolean(!isCreate && canUpload && onRemoveDocFile);

                  return (
                    <div
                      key={att.id || `${att.url}-${idx}`}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/80 bg-surface2/40 pl-3 pr-1.5 py-1 text-xs font-semibold text-ink transition hover:border-brand/60"
                    >
                      {canPreview ? (
                        <button
                          type="button"
                          onClick={() => openDocumentPreview(att)}
                          className="inline-flex min-w-0 items-center gap-1.5 text-left hover:text-brand cursor-pointer"
                          title="Klik untuk pratinjau dokumen"
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0 text-brand" />
                          {att.sales_version && (
                            <span className="shrink-0 font-extrabold text-indigo-600 dark:text-indigo-400">
                              {att.sales_version}
                            </span>
                          )}
                          <span className="max-w-[190px] truncate">{att.name || "Dokumen"}</span>
                          {sz && <span className="shrink-0 text-xs text-sub tabular-nums">{sz}</span>}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void downloadAttachment(att).catch((err) =>
                              toast.error(err?.message || "Gagal mengunduh file.")
                            )
                          }
                          className="inline-flex min-w-0 items-center gap-1.5 text-left hover:text-brand cursor-pointer"
                          title={att.name}
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0 text-brand" />
                          {att.sales_version && (
                            <span className="shrink-0 font-extrabold text-indigo-600 dark:text-indigo-400">
                              {att.sales_version}
                            </span>
                          )}
                          <span className="max-w-[190px] truncate">{att.name || "Dokumen"}</span>
                          {sz && <span className="shrink-0 text-xs text-sub tabular-nums">{sz}</span>}
                        </button>
                      )}

                      <span className="mx-0.5 h-3.5 w-px shrink-0 bg-border/80" aria-hidden="true" />

                      <div className="inline-flex shrink-0 items-center gap-0.5">
                        {isConfirmingRemove ? (
                          <>
                            <button
                              type="button"
                              disabled={isRemovingThis}
                              onClick={async (e) => {
                                e.stopPropagation();
                                const ok = await onRemoveDocFile(att);
                                if (ok) setConfirmRemoveFileKey(null);
                              }}
                              className="inline-flex h-6 shrink-0 whitespace-nowrap items-center gap-1 rounded-full bg-rose-600 px-2 text-[11px] font-bold text-white transition hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                              title="Konfirmasi tarik file dari dokumen"
                            >
                              {isRemovingThis ? (
                                <RefreshCw className="h-3 w-3 animate-spin" />
                              ) : (
                                <span>Tarik</span>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isRemovingThis}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmRemoveFileKey(null);
                              }}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sub transition hover:bg-surface hover:text-ink cursor-pointer"
                              title="Batal"
                              aria-label="Batal tarik file"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void downloadAttachment(att).catch((err) =>
                                  toast.error(err?.message || "Gagal mengunduh file.")
                                );
                              }}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sub transition hover:bg-surface hover:text-brand cursor-pointer"
                              title="Unduh file"
                              aria-label="Unduh file"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            {canRetract && (
                              <button
                                type="button"
                                disabled={isRemovingThis}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmRemoveFileKey(fileKey);
                                }}
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sub transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400 cursor-pointer"
                                title="Tarik file dari dokumen"
                                aria-label="Tarik file"
                                data-testid={`sales-retract-file-${target}-${idx}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-sub">Belum ada file atau link di dokumen {docLabel}.</p>
        )}

        {/* Direct Uploader (Flat Sub-Block) */}
        {!isCreate && canUpload && (
          <div className="border-t border-border/60 pt-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-sub">
                Upload Versi Baru ({currentVersionVal}) · Sinkron ke {preview.taskKey || teamLabel}
              </span>
              <input ref={fileInputRef} type="file" multiple onChange={handleFilesSelected} className="hidden" />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-ink transition hover:border-brand hover:text-brand cursor-pointer"
              >
                <Paperclip className="h-3 w-3" />
                <span>Tambah File</span>
              </button>
            </div>

            {pendingFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {pendingFiles.map((pf, idx) => (
                  <span
                    key={`${pf.name}-${pf.size}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800 dark:border-indigo-700/60 dark:bg-indigo-950/50 dark:text-indigo-200"
                  >
                    <FileText className="h-3 w-3 shrink-0" />
                    <span className="max-w-[160px] truncate">{pf.name}</span>
                    <button
                      type="button"
                      onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="ml-0.5 text-indigo-500 hover:text-rose-600 dark:text-indigo-300 dark:hover:text-rose-400 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="grid flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2">
                <input
                  type="url"
                  value={linkDraft}
                  onChange={(e) => setLinkDraft(e.target.value)}
                  placeholder="Link Google Docs/Drive (opsional)..."
                  className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-ink outline-none focus:border-brand"
                />
                <input
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder={`Catatan versi ${currentVersionVal} (opsional)...`}
                  className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <button
                type="button"
                disabled={uploading || (pendingFiles.length === 0 && !linkDraft.trim())}
                onClick={handleUploadSubmit}
                className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-bold text-white shadow-2xs transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>{uploading ? "Mengirim..." : "Upload"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Client Dispatch Bar (Flat Section) */}
      {!isCreate && (
        <div className="border-t border-border/70 pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {!canSendToClient ? (
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            <span className="text-[11px] font-medium text-sub truncate">
              {canSendToClient ? `${docLabel} siap dikirim ke klien (Approval 2/2 lengkap)` : lockHint}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canSendToClient && waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onSendDocument?.("whatsapp", safeUrl)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-700/60 dark:bg-emerald-950/45 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Kirim WA</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                title={lockHint}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[11px] font-bold text-sub opacity-50 cursor-not-allowed"
              >
                <Lock className="h-3 w-3 shrink-0" />
                <span>Kirim WA</span>
              </button>
            )}

            {canSendToClient ? (
              <button
                type="button"
                onClick={() => onOpenGmailModal?.(safeUrl)}
                title={
                  (linkedThread?.thread_id || preview.linkedThread?.thread_id)
                    ? `Balas thread Gmail & lampirkan file ${docLabel}`
                    : `Kirim ${docLabel} via Email`
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-[11px] font-bold text-sky-700 transition hover:bg-sky-100 dark:border-sky-700/60 dark:bg-sky-950/45 dark:text-sky-300 dark:hover:bg-sky-950/70 cursor-pointer"
              >
                {(linkedThread?.thread_id || preview.linkedThread?.thread_id) ? (
                  <Reply className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{(linkedThread?.thread_id || preview.linkedThread?.thread_id) ? "Balas Thread Email" : "Kirim Email"}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                title={lockHint}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[11px] font-bold text-sub opacity-50 cursor-not-allowed"
              >
                <Lock className="h-3 w-3 shrink-0" />
                <span>Kirim Email</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Beranda-Style 2-Way Discussion Thread (Flat Section) */}
      {!isCreate && (
        <div className="border-t border-border/70 pt-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MessageCircle className="h-3.5 w-3.5 shrink-0 text-brand" />
              <span className="text-xs font-bold text-ink truncate">
                Diskusi &amp; Review
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsCommentsOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline cursor-pointer"
            >
              <span>{isCommentsOpen ? "Tutup" : "Buka Diskusi"}</span>
              {isCommentsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {isCommentsOpen && (
            <ReviewFeedbackComposer
              label=""
              placeholder={`Tulis komentar untuk ${teamLabel} atau PIC Sales...`}
              teamLabel={teamLabel}
              docLabel={docLabel}
              taskId={preview.taskId}
              taskKey={preview.taskKey}
              isCreate={false}
              feedbackLog={feedbackLog}
              legacyNote={legacyNote}
              legacyAuthor={legacyAuthor}
              me={me}
              sending={sendingFeedback}
              approving={approving}
              onSend={(text, mode) => onSendFeedback?.(text, mode)}
              onCloseDrawer={onCloseDrawer}
              draftScopeKey={deal?.id ? `sales:feedback:${deal.id}:${target}` : null}
            />
          )}
        </div>
      )}
    </div>
  );
}

const CUSTOM_DOC_PRESETS = {
  legal: ["Addendum PKS", "MoU", "Surat Kuasa", "DPA", "Berita Acara"],
  finance: ["Faktur Pajak", "Proforma Invoice", "Kwitansi", "Rekap Billing", "Debit / Credit Note"],
};

export function CustomDocumentRequestCard({
  team = "legal",
  isCreate = false,
  creating = false,
  onCreateCustomDoc,
}) {
  const isFinance = team === "finance";
  const teamLabel = isFinance ? "Tim Finance" : "Tim Legal";
  const presets = isFinance ? CUSTOM_DOC_PRESETS.finance : CUSTOM_DOC_PRESETS.legal;

  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  const [note, setNote] = useState("");

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || creating || isCreate) return;
    const ok = await onCreateCustomDoc?.({
      team,
      title: cleanTitle,
      deadline: deadline || "",
      note: note.trim(),
    });
    if (ok) {
      setTitle("");
      setDeadline("");
      setNote("");
      setExpanded(false);
    }
  };

  return (
    <div className="rounded-2xl border border-dashed border-border bg-surface2/25 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-brand">
            <FilePlus2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-ink">
              {isFinance ? "Request Dokumen Finance Lainnya" : "Request Dokumen Legal Lainnya"}
            </p>
            <p className="text-[11px] text-sub">
              {isFinance
                ? "Faktur Pajak, Proforma Invoice, Kwitansi, atau dokumen custom lainnya"
                : "Addendum PKS, MoU, Surat Kuasa, DPA, atau dokumen custom lainnya"}
            </p>
          </div>
        </div>

        {!isCreate && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink transition hover:border-brand hover:text-brand cursor-pointer"
          >
            <span>{expanded ? "Tutup Form" : "Request Dokumen"}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {isCreate ? (
        <p className="text-[11px] text-sub">
          Simpan deal terlebih dahulu untuk mengirim request dokumen custom ke {teamLabel}.
        </p>
      ) : (
        expanded && (
          <div className="border-t border-border/70 pt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTitle(preset)}
                  className={`inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                    title === preset
                      ? "border-brand bg-brand/10 text-brand"
                      : "border-border bg-surface text-sub hover:border-brand/50 hover:text-ink"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-sub">
                  Nama Dokumen <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isFinance ? "Contoh: Faktur Pajak Termin 1" : "Contoh: Addendum PKS Q2"}
                  className={inpCls}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-sub">
                  Target Deadline <span className="font-normal text-sub/70">(Opsional)</span>
                </label>
                <DatePicker
                  value={deadline}
                  onChange={setDeadline}
                  placeholder="Pilih target deadline (opsional)..."
                  className={dateCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-sub">
                  Catatan / Instruksi (Opsional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={`Tuliskan detail kebutuhan dokumen untuk ${teamLabel}...`}
                  className={inpCls}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <p className="text-[11px] text-sub">
                Otomatis membuat Card Tugas di Board {isFinance ? "Finance" : "Legal"} dengan approval 2 pihak &amp; nego deadline.
              </p>
              <button
                type="button"
                disabled={creating || !title.trim()}
                onClick={handleSubmit}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-2xs transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{creating ? "Mengirim..." : `Kirim Request ke ${teamLabel}`}</span>
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
}
