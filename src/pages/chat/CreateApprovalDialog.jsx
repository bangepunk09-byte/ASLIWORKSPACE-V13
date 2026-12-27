import { useEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardCheck,
  CalendarDays,
  Package,
  Users,
  Plus,
  X,
  CheckCircle2,
  Paperclip,
  FileText,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";
import { DatePicker, MultiDatePicker } from "../../components/ui/date-picker";
import { Avatar } from "../../components/common";
import { playSound } from "../../lib/sound";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import { IdrCurrencyInput, formatIdrDigits } from "../../components/ui/idr-currency-input";
import {
  formatWeekdayShortChip,
  getNearestWeekdayIso,
  normalizeWeekdayLeaveDates,
} from "../../lib/leaveDates";
import { useDraftPersistence } from "../../hooks/useDraft";

export const APPROVAL_FORM_TYPES = [
  {
    id: "leave",
    labelKey: "chat_appr_type_leave",
    shortLabelKey: "chat_appr_short_leave",
    label: "Form Izin Cuti",
    shortLabel: "Izin Cuti",
    icon: CalendarDays,
    badgeColor: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
    accentHex: "#0EA5E9",
  },
  {
    id: "item_request",
    labelKey: "chat_appr_type_item",
    shortLabelKey: "chat_appr_short_item",
    label: "Form Request Barang",
    shortLabel: "Request Barang",
    icon: Package,
    badgeColor: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300",
    accentHex: "#6366F1",
  },
  {
    id: "reimbursement",
    labelKey: "chat_appr_type_reimb",
    shortLabelKey: "chat_appr_short_reimb",
    label: "Form Reimbursement & Dana",
    shortLabel: "Reimbursement",
    icon: RupiahReceiptIcon,
    badgeColor: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    accentHex: "#F59E0B",
  },
];

const LEAVE_CATEGORIES = [
  { value: "Cuti Tahunan", labelKey: "chat_appr_leave_cat_annual" },
  { value: "Izin Sakit", labelKey: "chat_appr_leave_cat_sick" },
  { value: "Izin Keperluan Keluarga / Mendesak", labelKey: "chat_appr_leave_cat_family" },
  { value: "Cuti Menikah / Melahirkan", labelKey: "chat_appr_leave_cat_marry" },
  { value: "Work From Home (WFH) / Dinas Luar", labelKey: "chat_appr_leave_cat_wfh" },
];

const ITEM_CATEGORIES = [
  { value: "Perangkat Kerja & IT", labelKey: "chat_appr_item_cat_it" },
  { value: "Kebutuhan Produksi & Studio", labelKey: "chat_appr_item_cat_prod" },
  { value: "Perlengkapan Kantor (ATK & Inventaris)", labelKey: "chat_appr_item_cat_office" },
  { value: "Lisensi Software & Langganan", labelKey: "chat_appr_item_cat_soft" },
  { value: "Lainnya", labelKey: "chat_appr_cat_other" },
];

const ITEM_UNITS = [
  { value: "Unit", labelKey: "chat_appr_unit_unit" },
  { value: "Pcs", labelKey: "chat_appr_unit_pcs" },
  { value: "Set / Paket", labelKey: "chat_appr_unit_set" },
  { value: "Box", labelKey: "chat_appr_unit_box" },
  { value: "Lisensi", labelKey: "chat_appr_unit_license" },
];

const ITEM_URGENCY = [
  { value: "Normal", labelKey: "chat_appr_urg_normal" },
  { value: "Penting", labelKey: "chat_appr_urg_important" },
  { value: "Mendesak (Urgent)", labelKey: "chat_appr_urg_urgent" },
];

const REIMBURSE_CATEGORIES = [
  { value: "Transportasi & Perjalanan Dinas", labelKey: "chat_appr_reimb_cat_trans" },
  { value: "Kebutuhan Produksi & Operasional", labelKey: "chat_appr_reimb_cat_ops" },
  { value: "Konsumsi & Jamuan Klien", labelKey: "chat_appr_reimb_cat_meal" },
  { value: "Iklan & Kampanye Marketing", labelKey: "chat_appr_reimb_cat_ads" },
  { value: "Lainnya", labelKey: "chat_appr_cat_other" },
];

function isImageAttachment(a) {
  if (!a) return false;
  if (a.content_type && a.content_type.startsWith("image/")) return true;
  return /\.(png|jpe?g|gif|webp|svg|bmp|heic)$/i.test(a.name || "");
}

function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.ceil(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function CreateApprovalDialog({ open, onOpenChange, conv, onCreated }) {
  const { me, users, t: tr } = useApp();
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const reimbFileInputRef = useRef(null);

  const [formType, setFormType] = useState("leave");
  const [approverIds, setApproverIds] = useState([]);
  const [pickerValue, setPickerValue] = useState("");
  const [busy, setBusy] = useState(false);

  // Leave form state (weekday-only multi-date)
  const [leaveCategory, setLeaveCategory] = useState(LEAVE_CATEGORIES[0].value);
  const [leaveDates, setLeaveDates] = useState(() => [getNearestWeekdayIso()]);
  const [delegateId, setDelegateId] = useState("");
  const [leaveReason, setLeaveReason] = useState("");
  const [leaveBalance, setLeaveBalance] = useState(null);

  // Item request state
  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState(ITEM_CATEGORIES[0].value);
  const [itemQty, setItemQty] = useState("1");
  const [itemUnit, setItemUnit] = useState(ITEM_UNITS[0].value);
  const [itemUrgency, setItemUrgency] = useState(ITEM_URGENCY[1].value);
  const [itemPrice, setItemPrice] = useState("");
  const [itemLink, setItemLink] = useState("");
  const [itemReason, setItemReason] = useState("");

  // Reimbursement state
  const [reimbTitle, setReimbTitle] = useState("");
  const [reimbCategory, setReimbCategory] = useState(REIMBURSE_CATEGORIES[0].value);
  const [reimbAmount, setReimbAmount] = useState("");
  const [reimbDate, setReimbDate] = useState(todayIso);
  const [reimbReason, setReimbReason] = useState("");
  const [reimbFiles, setReimbFiles] = useState([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);

  const approvalDraftValue = useMemo(
    () => ({
      formType,
      approverIds,
      leaveCategory,
      leaveDates,
      delegateId,
      leaveReason,
      itemName,
      itemCategory,
      itemQty,
      itemUnit,
      itemUrgency,
      itemPrice,
      itemLink,
      itemReason,
      reimbTitle,
      reimbCategory,
      reimbAmount,
      reimbDate,
      reimbReason,
      reimbFiles,
    }),
    [
      formType,
      approverIds,
      leaveCategory,
      leaveDates,
      delegateId,
      leaveReason,
      itemName,
      itemCategory,
      itemQty,
      itemUnit,
      itemUrgency,
      itemPrice,
      itemLink,
      itemReason,
      reimbTitle,
      reimbCategory,
      reimbAmount,
      reimbDate,
      reimbReason,
      reimbFiles,
    ]
  );

  const { clearDraft: clearApprovalDraft } = useDraftPersistence({
    scopeKey: conv?.id ? `approval:create:${conv.id}` : null,
    userId: me?.user_id,
    enabled: Boolean(open && conv?.id && me?.user_id),
    value: approvalDraftValue,
    isDirty: (v) =>
      Boolean(
        String(v?.leaveReason || "").trim() ||
          String(v?.itemName || "").trim() ||
          String(v?.itemPrice || "").trim() ||
          String(v?.itemLink || "").trim() ||
          String(v?.itemReason || "").trim() ||
          String(v?.reimbTitle || "").trim() ||
          String(v?.reimbAmount || "").trim() ||
          String(v?.reimbReason || "").trim() ||
          (Array.isArray(v?.reimbFiles) && v.reimbFiles.length > 0)
      ),
    onRestore: (saved) => {
      const v = saved?.value;
      if (!v || typeof v !== "object") return;
      if (v.formType) setFormType(v.formType);
      if (Array.isArray(v.approverIds) && v.approverIds.length > 0) setApproverIds(v.approverIds);
      if (typeof v.leaveCategory === "string") setLeaveCategory(v.leaveCategory);
      if (Array.isArray(v.leaveDates) && v.leaveDates.length > 0) setLeaveDates(v.leaveDates);
      if (typeof v.delegateId === "string") setDelegateId(v.delegateId);
      if (typeof v.leaveReason === "string") setLeaveReason(v.leaveReason);
      if (typeof v.itemName === "string") setItemName(v.itemName);
      if (typeof v.itemCategory === "string") setItemCategory(v.itemCategory);
      if (typeof v.itemQty === "string") setItemQty(v.itemQty);
      if (typeof v.itemUnit === "string") setItemUnit(v.itemUnit);
      if (typeof v.itemUrgency === "string") setItemUrgency(v.itemUrgency);
      if (typeof v.itemPrice === "string") setItemPrice(v.itemPrice);
      if (typeof v.itemLink === "string") setItemLink(v.itemLink);
      if (typeof v.itemReason === "string") setItemReason(v.itemReason);
      if (typeof v.reimbTitle === "string") setReimbTitle(v.reimbTitle);
      if (typeof v.reimbCategory === "string") setReimbCategory(v.reimbCategory);
      if (typeof v.reimbAmount === "string") setReimbAmount(v.reimbAmount);
      if (typeof v.reimbDate === "string") setReimbDate(v.reimbDate);
      if (typeof v.reimbReason === "string") setReimbReason(v.reimbReason);
      if (Array.isArray(v.reimbFiles)) setReimbFiles(v.reimbFiles);
    },
  });

  const activeCandidates = useMemo(() => {
    const convMems = new Set(conv?.member_ids || conv?.members || []);
    const allHumans = (Array.isArray(users) ? users : []).filter(
      (u) =>
        u &&
        u.user_id &&
        u.user_id !== me?.user_id &&
        u.user_id !== "user_circle_assistant" &&
        !u.is_bot &&
        u.role !== "assistant" &&
        u.status !== "suspended" &&
        u.status !== "pending"
    );
    return allHumans.sort((a, b) => {
      const aInConv = convMems.has(a.user_id) ? 1 : 0;
      const bInConv = convMems.has(b.user_id) ? 1 : 0;
      if (aInConv !== bInConv) return bInConv - aInConv;
      const aMgr = ["super_admin", "workspace_admin", "department_manager", "project_manager", "manager"].includes(a.role) ? 1 : 0;
      const bMgr = ["super_admin", "workspace_admin", "department_manager", "project_manager", "manager"].includes(b.role) ? 1 : 0;
      if (aMgr !== bMgr) return bMgr - aMgr;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }, [users, conv?.member_ids, conv?.members, me?.user_id]);

  // Pre-populate reasonable default approvers when dialog opens
  useEffect(() => {
    if (!open) return;
    if (approverIds.length > 0) return;
    const convMems = (conv?.member_ids || conv?.members || []).filter(
      (id) => id && id !== me?.user_id && id !== "user_circle_assistant"
    );
    if (conv?.type === "dm" && convMems.length === 1) {
      setApproverIds([convMems[0]]);
    } else {
      const managersInConv = activeCandidates
        .filter((u) => convMems.includes(u.user_id) && ["super_admin", "workspace_admin", "department_manager", "project_manager", "manager"].includes(u.role))
        .slice(0, 2)
        .map((u) => u.user_id);
      if (managersInConv.length > 0) {
        setApproverIds(managersInConv);
      } else if (activeCandidates.length > 0) {
        setApproverIds(activeCandidates.slice(0, Math.min(2, activeCandidates.length)).map((u) => u.user_id));
      }
    }
  }, [open]); // eslint-disable-line

  const normalizedLeaveDates = useMemo(() => normalizeWeekdayLeaveDates(leaveDates), [leaveDates]);
  const startDate = normalizedLeaveDates[0] || todayIso;
  const endDate = normalizedLeaveDates[normalizedLeaveDates.length - 1] || startDate;

  // Load requester's live HR annual leave balance when Leave form is open
  const leaveYear = useMemo(() => {
    const m = String(startDate || "").match(/^(\d{4})/);
    return m ? Number(m[1]) : new Date().getFullYear();
  }, [startDate]);

  useEffect(() => {
    if (!open || formType !== "leave" || !me?.user_id) return;
    let cancelled = false;
    api
      .get(`/hr/my-leave-balance?year=${leaveYear}`, { noCache: true })
      .then(({ data }) => {
        if (!cancelled && data) setLeaveBalance(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, formType, leaveYear, me?.user_id]);

  const toggleApprover = (uid) => {
    if (!uid) return;
    playSound("click");
    setApproverIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleUploadReimbFiles = async (e) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = "";
    if (fileList.length === 0) return;
    if (reimbFiles.length + fileList.length > 6) {
      toast.error(tr("chat_appr_err_max_files", "Maksimal 6 file lampiran per pengajuan."));
      return;
    }
    setUploadingFiles(true);
    try {
      const uploaded = [];
      for (const file of fileList) {
        if (file.size > 10 * 1024 * 1024) {
          toast.error(`${tr("chat_appr_err_file_size_prefix", "File")} "${file.name}" ${tr("chat_appr_err_file_size_suffix", "melebihi batas maksimal 10 MB.")}`);
          continue;
        }
        const up = await uploadFile(file);
        if (up?.id) {
          uploaded.push({
            id: up.id,
            name: up.name || file.name,
            content_type: up.content_type || file.type || "",
            size: up.size || file.size || 0,
          });
        }
      }
      if (uploaded.length > 0) {
        setReimbFiles((prev) => [...prev, ...uploaded]);
        playSound("pop");
      }
    } catch (err) {
      toast.error(errMsg(err, tr("chat_appr_err_upload", "Gagal mengunggah lampiran invoice")));
    } finally {
      setUploadingFiles(false);
    }
  };

  const removeReimbFile = (fileId) => {
    setReimbFiles((prev) => prev.filter((f) => f.id !== fileId));
  };

  const leaveDurationDays = normalizedLeaveDates.length;
  const stepPct = approverIds.length > 0 ? Math.round(100 / approverIds.length) : 100;

  const handleSubmit = async () => {
    if (approverIds.length === 0) {
      toast.error(tr("chat_appr_err_no_approver", "Pilih minimal 1 orang tujuan approval"));
      return;
    }
    if (uploadingFiles) {
      toast.info(tr("chat_appr_wait_upload", "Tunggu unggahan file selesai terlebih dahulu"));
      return;
    }

    let title = "";
    let fields = {};
    let attachments = [];

    if (formType === "leave") {
      if (normalizedLeaveDates.length === 0) {
        toast.error(tr("chat_appr_err_no_leave_date", "Pilih minimal 1 tanggal hari kerja (Senin–Jumat) untuk izin/cuti."));
        return;
      }
      if (!leaveReason.trim()) {
        toast.error(tr("chat_appr_err_no_leave_reason", "Mohon isi alasan atau keterangan izin cuti"));
        return;
      }
      const delegateUser = activeCandidates.find((u) => u.user_id === delegateId);
      title = `${leaveCategory} (${leaveDurationDays} ${tr("chat_appr_workdays_unit", "Hari Kerja")})`;
      fields = {
        category: leaveCategory,
        leave_category: leaveCategory,
        start_date: startDate,
        end_date: endDate,
        selected_dates: normalizedLeaveDates,
        duration_days: leaveDurationDays,
        days: leaveDurationDays,
        delegate_id: delegateId || null,
        delegate_name: delegateUser?.name || null,
        reason: leaveReason.trim(),
      };
    } else if (formType === "item_request") {
      if (!itemName.trim()) {
        toast.error(tr("chat_appr_err_no_item_name", "Nama barang atau perangkat wajib diisi"));
        return;
      }
      if (!itemReason.trim()) {
        toast.error(tr("chat_appr_err_no_item_reason", "Alasan kebutuhan barang wajib diisi"));
        return;
      }
      const formattedItemPrice = itemPrice ? `Rp ${formatIdrDigits(itemPrice)}` : null;
      title = `${itemName.trim()} (${itemQty || 1} ${itemUnit})`;
      fields = {
        item_name: itemName.trim(),
        category: itemCategory,
        qty: Number(itemQty) || 1,
        unit: itemUnit,
        urgency: itemUrgency,
        estimated_price: formattedItemPrice,
        reference_link: itemLink.trim() || null,
        reason: itemReason.trim(),
      };
    } else {
      if (!reimbTitle.trim() || !reimbAmount.trim()) {
        toast.error(tr("chat_appr_err_no_reimb_fields", "Judul klaim dan nominal wajib diisi"));
        return;
      }
      const formattedReimbAmount = `Rp ${formatIdrDigits(reimbAmount)}`;
      title = `${reimbTitle.trim()} — ${formattedReimbAmount}`;
      attachments = reimbFiles;
      fields = {
        claim_title: reimbTitle.trim(),
        category: reimbCategory,
        amount: formattedReimbAmount,
        transaction_date: reimbDate,
        reason: reimbReason.trim(),
        attachments: reimbFiles,
      };
    }

    setBusy(true);
    try {
      const formMeta = APPROVAL_FORM_TYPES.find((f) => f.id === formType) || APPROVAL_FORM_TYPES[0];
      const resolvedFormLabel = tr(formMeta.labelKey, formMeta.label);
      const tempId = `msg_appr_opt_${Date.now()}`;
      const nowIso = new Date().toISOString();
      const formApprovalObj = {
        id: `fappr_${Date.now()}`,
        form_type: formType,
        form_label: resolvedFormLabel,
        title,
        fields,
        attachments,
        requester_id: me?.user_id || "user_admin1",
        requester_name: me?.name || tr("common_member", "Anggota"),
        requester_department: me?.department || tr("common_general", "Umum"),
        requester_job_title: me?.job_title || "Employee",
        approver_ids: approverIds,
        approvals: [],
        rejections: [],
        status: "pending",
        progress: 0,
        created_at: nowIso,
      };

      const optimisticMsg = {
        id: tempId,
        conversation_id: conv.id,
        sender_id: me?.user_id || "user_admin1",
        user_id: me?.user_id || "user_admin1",
        type: "form_approval",
        form_approval: formApprovalObj,
        mention_ids: approverIds,
        text: `📋 ${resolvedFormLabel}: ${title}`,
        created_at: nowIso,
        _optimistic: true,
      };

      playSound("post");
      onOpenChange(false);
      onCreated?.(optimisticMsg);

      const { data } = await api.post(`/conversations/${conv.id}/form-approvals`, {
        form_type: formType,
        form_label: resolvedFormLabel,
        title,
        fields,
        attachments,
        approver_ids: approverIds,
      });

      if (data?.message) {
        onCreated?.(data.message, tempId);
      }
      toast.success(`${resolvedFormLabel} ${tr("chat_appr_sent_suffix", "berhasil dikirim ke obrolan!")}`);

      clearApprovalDraft();

      // Reset fields
      setLeaveReason("");
      setItemName("");
      setItemPrice("");
      setItemLink("");
      setItemReason("");
      setReimbTitle("");
      setReimbAmount("");
      setReimbReason("");
      setReimbFiles([]);
    } catch (err) {
      toast.error(errMsg(err, tr("chat_appr_send_err", "Gagal mengirim Approval Card")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-surface rounded-3xl w-[min(94vw,54rem)] max-w-4xl max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
        <DialogHeader className="pb-1">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pr-7">
            <DialogTitle className="flex items-center gap-2.5 text-base sm:text-lg font-extrabold text-ink">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-brand">
                <ClipboardCheck size={19} />
              </span>
              <span>{tr("chat_appr_create_title", "Buat Approval Card")}</span>
            </DialogTitle>

            {/* Horizontal Segmented Form Type Switcher */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-surface2/80 p-1 border">
              {APPROVAL_FORM_TYPES.map((ft) => {
                const Icon = ft.icon;
                const active = formType === ft.id;
                return (
                  <button
                    key={ft.id}
                    type="button"
                    onClick={() => {
                      playSound("tab");
                      setFormType(ft.id);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-1.5 px-2.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-brand text-white shadow-xs"
                        : "text-sub hover:bg-surface hover:text-ink"
                    }`}
                    data-testid={`approval-type-tab-${ft.id}`}
                  >
                    <Icon size={14} className="shrink-0" />
                    <span className="truncate">{tr(ft.shortLabelKey, ft.shortLabel)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </DialogHeader>

        {/* Landscape 2-Column Body */}
        <div className="mt-2 grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          {/* LEFT COLUMN: Form Fields */}
          <div className="md:col-span-7 flex flex-col">
            {/* FORM 1: FORM IZIN CUTI */}
            {formType === "leave" && (
              <div className="flex-1 space-y-3 rounded-2xl border bg-surface2/40 p-4" data-testid="approval-form-leave">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_leave_cat_label", "Kategori Izin / Cuti")}</label>
                    <AppSelect
                      value={leaveCategory}
                      onChange={(e) => setLeaveCategory(e.target.value)}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                      data-testid="leave-category-select"
                    >
                      {LEAVE_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>{tr(c.labelKey, c.value)}</option>
                      ))}
                    </AppSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_delegate_label", "Delegasi / Backup (Opsional)")}</label>
                    <AppSelect
                      value={delegateId}
                      onChange={(e) => setDelegateId(e.target.value)}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-medium text-ink"
                      data-testid="leave-delegate-select"
                    >
                      <option value="">{tr("chat_appr_delegate_none", "— Tanpa delegasi khusus —")}</option>
                      {activeCandidates.map((u) => (
                        <option key={u.user_id} value={u.user_id}>
                          {u.name} — {u.department || u.job_title || tr("common_team", "Tim")}
                        </option>
                      ))}
                    </AppSelect>
                  </div>
                </div>

                {delegateId && (() => {
                  const selDel = activeCandidates.find((u) => u.user_id === delegateId);
                  return (
                    <div
                      className="flex items-start gap-2 rounded-xl border border-sky-200/80 dark:border-sky-800/70 bg-sky-50/75 dark:bg-sky-950/30 px-3 py-2 text-[11.5px] leading-snug text-sky-900 dark:text-sky-200"
                      data-testid="leave-auto-delegation-hint"
                    >
                      <Users size={14} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
                      <span>
                        {tr("chat_appr_del_hint_1", "Saat pengajuan ini disetujui, seluruh tugas aktif Anda yang belum selesai akan otomatis dialihkan ke")}{" "}
                        <b className="font-bold">{selDel?.name || tr("chat_appr_del_selected", "delegasi terpilih")}</b> {tr("chat_appr_del_hint_2", "beserta notifikasinya, dan dapat dikembalikan kapan saja setelah masuk kembali.")}
                      </span>
                    </div>
                  );
                })()}

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                    <label className="text-xs font-semibold text-sub">
                      {tr("chat_appr_leave_dates_label", "Tanggal Izin / Cuti")} <span className="font-normal">({tr("chat_appr_weekdays_hint", "Senin–Jumat")})</span>
                    </label>
                    <span className="text-xs font-bold text-brand tabular-nums">
                      {leaveDurationDays} {tr("chat_appr_workdays_unit", "Hari Kerja")}
                    </span>
                  </div>
                  <MultiDatePicker
                    values={normalizedLeaveDates}
                    onChange={setLeaveDates}
                    disableWeekends
                    placeholder={tr("chat_appr_leave_dates_ph", "Pilih satu atau beberapa hari kerja")}
                    className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-medium"
                    data-testid="leave-multi-date"
                  />
                  {normalizedLeaveDates.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5" data-testid="leave-selected-chips">
                      {normalizedLeaveDates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setLeaveDates((prev) => prev.filter((x) => x !== d))}
                          title={tr("chat_appr_remove_date_title", "Klik untuk hapus tanggal ini")}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink hover:border-rose-300 hover:bg-rose-50/70 hover:text-rose-600 dark:hover:bg-rose-950/30 transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0"
                        >
                          <span>{formatWeekdayShortChip(d)}</span>
                          <X size={11} className="opacity-70" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {leaveCategory === "Cuti Tahunan" && leaveBalance && (
                  (() => {
                    const remaining = Number(leaveBalance.annual_leave_remaining ?? 0);
                    const effQuota = Number(leaveBalance.annual_leave_effective_quota ?? 12);
                    const used = Number(leaveBalance.annual_leave_used ?? 0);
                    const afterApproval = Math.max(0, remaining - leaveDurationDays);
                    const exceeds = leaveDurationDays > remaining;
                    return (
                      <div
                        className={`rounded-xl border px-3 py-2 text-xs ${
                          exceeds
                            ? "border-rose-200 bg-rose-50/80 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300"
                            : "border-sky-200/80 bg-sky-50/70 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/35 dark:text-sky-200"
                        }`}
                        data-testid="leave-balance-banner"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                          <span>{tr("chat_appr_leave_quota_title", "Jatah Cuti Tahunan HR")} ({leaveBalance.year})</span>
                          <span className="tabular-nums">
                            {tr("chat_appr_leave_remaining", "Sisa")} {remaining} / {effQuota} {tr("common_days", "hari")}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] opacity-90">
                          {exceeds
                            ? `${tr("chat_appr_leave_exceeds_1", "Pengajuan")} ${leaveDurationDays} ${tr("chat_appr_leave_exceeds_2", "hari melebihi sisa jatah cuti tahunan Anda saat ini (terpakai")} ${used} ${tr("common_days", "hari")}).`
                            : `${tr("chat_appr_leave_deduct_1", "Setelah disetujui, pengajuan ini otomatis memotong")} ${leaveDurationDays} ${tr("chat_appr_leave_deduct_2", "hari jatah cuti di HR (menjadi sisa")} ${afterApproval} ${tr("common_days", "hari")}).`}
                        </p>
                      </div>
                    );
                  })()
                )}

                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_leave_reason_label", "Alasan / Keterangan Cuti")}</label>
                  <textarea
                    rows={4}
                    value={leaveReason}
                    onChange={(e) => setLeaveReason(e.target.value)}
                    placeholder={tr("chat_appr_leave_reason_ph", "Tuliskan alasan pengajuan izin/cuti dan catatan serah terima tugas...")}
                    className="w-full rounded-xl border bg-surface p-2.5 text-sm text-ink outline-none focus:border-brand resize-none"
                    data-testid="leave-reason-input"
                  />
                </div>
              </div>
            )}

            {/* FORM 2: FORM REQUEST BARANG */}
            {formType === "item_request" && (
              <div className="flex-1 space-y-3 rounded-2xl border bg-surface2/40 p-4" data-testid="approval-form-item">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_item_name_label", "Nama Barang / Spesifikasi")}</label>
                    <input
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder={tr("chat_appr_item_name_ph", "Contoh: Mouse Logitech MX Master 3S / SSD External 2TB")}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      data-testid="item-name-input"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_item_cat_label", "Kategori Barang")}</label>
                    <AppSelect
                      value={itemCategory}
                      onChange={(e) => setItemCategory(e.target.value)}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                      data-testid="item-category-select"
                    >
                      {ITEM_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>{tr(c.labelKey, c.value)}</option>
                      ))}
                    </AppSelect>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_item_prio_label", "Prioritas Kebutuhan")}</label>
                    <AppSelect
                      value={itemUrgency}
                      onChange={(e) => setItemUrgency(e.target.value)}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                      data-testid="item-urgency-select"
                    >
                      {ITEM_URGENCY.map((u) => (
                        <option key={u.value} value={u.value}>{tr(u.labelKey, u.value)}</option>
                      ))}
                    </AppSelect>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_item_qty_label", "Jumlah")}</label>
                    <input
                      type="number"
                      min={1}
                      value={itemQty}
                      onChange={(e) => setItemQty(e.target.value)}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-bold text-ink outline-none focus:border-brand"
                      data-testid="item-qty-input"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_item_unit_label", "Satuan")}</label>
                    <AppSelect
                      value={itemUnit}
                      onChange={(e) => setItemUnit(e.target.value)}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                      data-testid="item-unit-select"
                    >
                      {ITEM_UNITS.map((u) => (
                        <option key={u.value} value={u.value}>{tr(u.labelKey, u.value)}</option>
                      ))}
                    </AppSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_item_price_label", "Estimasi Harga (Rp)")}</label>
                    <IdrCurrencyInput
                      value={itemPrice}
                      onValueChange={setItemPrice}
                      placeholder={tr("chat_appr_item_price_ph", "1.500.000")}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-bold tabular-nums text-ink outline-none focus:border-brand"
                      data-testid="item-price-input"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_item_link_label", "Link Referensi / Toko (Opsional)")}</label>
                  <input
                    value={itemLink}
                    onChange={(e) => setItemLink(e.target.value)}
                    placeholder={tr("chat_appr_item_link_ph", "https://tokopedia.com/... atau link katalog")}
                    className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm text-ink outline-none focus:border-brand"
                    data-testid="item-link-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_item_reason_label", "Alasan Kebutuhan & Kegunaan")}</label>
                  <textarea
                    rows={2}
                    value={itemReason}
                    onChange={(e) => setItemReason(e.target.value)}
                    placeholder={tr("chat_appr_item_reason_ph", "Jelaskan kebutuhan penggunaan barang ini untuk tim/project...")}
                    className="w-full rounded-xl border bg-surface p-2.5 text-sm text-ink outline-none focus:border-brand resize-none"
                    data-testid="item-reason-input"
                  />
                </div>
              </div>
            )}

            {/* FORM 3: FORM REIMBURSEMENT */}
            {formType === "reimbursement" && (
              <div className="flex-1 space-y-3 rounded-2xl border bg-surface2/40 p-4" data-testid="approval-form-reimbursement">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_reimb_title_label", "Judul / Keperluan Klaim")}</label>
                    <input
                      value={reimbTitle}
                      onChange={(e) => setReimbTitle(e.target.value)}
                      placeholder={tr("chat_appr_reimb_title_ph", "Contoh: Biaya Operasional Shooting Klien")}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      data-testid="reimb-title-input"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_reimb_cat_label", "Kategori Klaim")}</label>
                    <AppSelect
                      value={reimbCategory}
                      onChange={(e) => setReimbCategory(e.target.value)}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                    >
                      {REIMBURSE_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>{tr(c.labelKey, c.value)}</option>
                      ))}
                    </AppSelect>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_reimb_amount_label", "Nominal Klaim (Rp)")}</label>
                    <IdrCurrencyInput
                      value={reimbAmount}
                      onValueChange={setReimbAmount}
                      placeholder={tr("chat_appr_reimb_amount_ph", "750.000")}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-sm font-bold tabular-nums text-ink outline-none focus:border-brand"
                      data-testid="reimb-amount-input"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_reimb_date_label", "Tanggal Transaksi")}</label>
                    <DatePicker
                      value={reimbDate}
                      onChange={setReimbDate}
                      placeholder={tr("chat_appr_reimb_date_ph", "Pilih tanggal transaksi")}
                      className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-medium"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-sub mb-1">{tr("chat_appr_reimb_reason_label", "Rincian & Catatan Rekening")}</label>
                  <textarea
                    rows={2}
                    value={reimbReason}
                    onChange={(e) => setReimbReason(e.target.value)}
                    placeholder={tr("chat_appr_reimb_reason_ph", "Tuliskan rincian pengeluaran dan nomor rekening tujuan...")}
                    className="w-full rounded-xl border bg-surface p-2.5 text-sm text-ink outline-none focus:border-brand resize-none"
                    data-testid="reimb-reason-input"
                  />
                </div>

                {/* Lampiran Invoice / Bukti Pembayaran */}
                <div>
                  <label className="block text-xs font-semibold text-sub mb-1.5">
                    {tr("chat_appr_reimb_attach_label", "Lampiran Invoice / Struk (Gambar, PDF, Dokumen)")}
                  </label>
                  <input
                    ref={reimbFileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
                    hidden
                    onChange={handleUploadReimbFiles}
                    data-testid="reimb-file-input"
                  />

                  {reimbFiles.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-surface p-2" data-testid="reimb-attached-files">
                      {reimbFiles.map((f) => {
                        const isImg = isImageAttachment(f);
                        return (
                          <div
                            key={f.id}
                            className="group relative flex items-center gap-2 rounded-xl border bg-surface2/60 p-1.5 pr-2 max-w-[200px]"
                          >
                            {isImg ? (
                              <img
                                src={fileUrl(f.id)}
                                alt={f.name}
                                className="h-9 w-9 shrink-0 rounded-lg object-cover border"
                              />
                            ) : (
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                                <FileText size={16} />
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[11px] font-bold text-ink">{f.name}</p>
                              {f.size > 0 && (
                                <p className="text-[10px] text-sub">{formatFileSize(f.size)}</p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => removeReimbFile(f.id)}
                              className="rounded-full p-0.5 text-sub hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                              title={tr("chat_appr_remove_attach", "Hapus lampiran")}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        disabled={uploadingFiles}
                        onClick={() => reimbFileInputRef.current?.click()}
                        className="inline-flex h-9 items-center gap-1 rounded-xl border border-dashed border-border bg-surface2/40 hover:bg-surface2 px-2.5 text-[11px] font-bold text-sub hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
                        data-testid="reimb-attach-more-btn"
                      >
                        {uploadingFiles ? (
                          <Loader2 size={12} className="animate-spin text-brand" />
                        ) : (
                          <Plus size={12} />
                        )}
                        <span>{uploadingFiles ? tr("common_uploading", "Mengunggah...") : tr("common_add", "Tambah")}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingFiles}
                      onClick={() => reimbFileInputRef.current?.click()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface/70 hover:bg-surface px-3 py-2.5 text-xs font-medium text-sub hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
                      data-testid="reimb-attach-file-btn"
                    >
                      {uploadingFiles ? (
                        <Loader2 size={14} className="animate-spin text-brand shrink-0" />
                      ) : (
                        <Paperclip size={14} className="text-amber-500 shrink-0" />
                      )}
                      <span>
                        {uploadingFiles
                          ? tr("chat_appr_uploading_attach", "Mengunggah lampiran...")
                          : tr("chat_appr_attach_cta", "Klik untuk melampirkan nota, invoice PDF, foto struk, atau dokumen pendukung")}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Approver Picker, Progress Preview & Submit */}
          <div className="md:col-span-5 flex flex-col justify-between gap-3 rounded-2xl border bg-surface2/50 p-4" data-testid="approval-approvers-section">
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <Users size={14} className="text-brand shrink-0" />
                  <span>{tr("chat_appr_target_label", "Tujuan Approval")} ({approverIds.length} {tr("common_people", "Orang")})</span>
                </label>
                <p className="text-[11px] text-sub mt-0.5">
                  {tr("chat_appr_target_hint", "Progress bar otomatis mengikuti jumlah approver yang menyetujui.")}
                </p>
              </div>

              {/* Dropdown tambah approver */}
              <AppSelect
                value={pickerValue}
                onChange={(e) => {
                  const uid = e.target.value;
                  setPickerValue("");
                  if (uid && !approverIds.includes(uid)) {
                    toggleApprover(uid);
                  }
                }}
                className="h-10 w-full rounded-xl border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                data-testid="add-approver-select"
              >
                <option value="">{tr("chat_appr_add_approver_ph", "+ Tambah Pihak Approver...")}</option>
                {activeCandidates.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {approverIds.includes(u.user_id) ? "✓ " : ""}
                    {u.name} — {u.job_title || u.department || tr("common_team", "Tim")}
                  </option>
                ))}
              </AppSelect>

              {/* Selected Approvers Chips */}
              {approverIds.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {approverIds.map((uid) => {
                    const u = activeCandidates.find((x) => x.user_id === uid) || { user_id: uid, name: uid };
                    return (
                      <span
                        key={uid}
                        className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-surface pl-1.5 pr-2 py-1 text-xs font-bold text-ink shadow-2xs"
                        data-testid={`selected-approver-chip-${uid}`}
                      >
                        <Avatar user={u} size={18} showStatus={false} />
                        <span className="truncate max-w-[120px]">{u.name}</span>
                        <button
                          type="button"
                          onClick={() => toggleApprover(uid)}
                          className="rounded-full p-0.5 text-sub hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          title={tr("chat_appr_remove_approver_title", "Hapus dari daftar approver")}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-rose-500 font-semibold">
                  {tr("chat_appr_pick_min_one", "Pilih minimal 1 orang approver.")}
                </p>
              )}

              {/* Quick Pick Member List */}
              {activeCandidates.length > 0 && (
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-sub mb-1.5">
                    {tr("chat_appr_quick_pick", "Pilih Cepat:")}
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-0.5 scroll-thin">
                    {activeCandidates.slice(0, 10).map((u) => {
                      const selected = approverIds.includes(u.user_id);
                      return (
                        <button
                          key={u.user_id}
                          type="button"
                          onClick={() => toggleApprover(u.user_id)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                            selected
                              ? "border-[var(--c-accent)] bg-rose-500/10 text-brand font-bold"
                              : "bg-surface text-sub hover:text-ink hover:bg-surface2"
                          }`}
                          data-testid={`quick-approver-${u.user_id}`}
                        >
                          <Avatar user={u} size={16} showStatus={false} />
                          <span className="truncate max-w-[95px]">{u.name?.split(" ")[0]}</span>
                          {selected ? <CheckCircle2 size={12} className="text-brand" /> : <Plus size={11} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t">
              {/* Progress Bar Preview Info */}
              {approverIds.length > 0 && (
                <div className="rounded-xl border bg-surface p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold gap-2">
                    <span className="text-sub">{tr("chat_appr_sim_progress", "Simulasi Progress")}</span>
                    <span className="text-emerald-600 tabular-nums">
                      1/{approverIds.length} = {stepPct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all duration-300"
                      style={{ width: `${stepPct}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={busy || uploadingFiles || approverIds.length === 0}
                onClick={handleSubmit}
                className="btn-accent w-full h-11 text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                data-testid="submit-approval-card-btn"
              >
                {busy ? tr("chat_appr_submitting", "Mengirim Approval Card...") : tr("chat_appr_submit_btn", "Kirim Approval Card")}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
