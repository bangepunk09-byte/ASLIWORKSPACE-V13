import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Briefcase,
  Calendar,
  Scale,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  MessageCircle,
  Send,
  ListTodo,
  Trash2,
  ArrowUpRight,
  History,
  Save,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api, invalidateApiGetCache } from "../../lib/api";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "../../components/ui/sheet";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { MentionText } from "../../components/common";
import { SmartTextarea } from "../../components/SmartLinkPrompt";
import { RupiahReceiptIcon } from "../marketplace/catalogAssets";
import {
  SALES_STAGES,
  STAGE_MAP,
  BOTTLENECK_OPTIONS,
  LEGAL_STATUS_OPTIONS,
  LEGAL_POSITION_OPTIONS,
  INVOICE_STATUS_OPTIONS,
  FOLLOWUP_QUICK_PRESETS,
  REMIND_BEFORE_OPTIONS,
  REPEAT_REMINDER_OPTIONS,
  addDaysIsoDate,
  formatIdrCurrency,
  formatShortDateId,
  buildSalesWhatsAppUrl,
  buildSalesMailtoUrl,
} from "../../lib/salesUtils";
import { partitionSalesDirectory } from "../../lib/orgLevels";

const EMPTY_FORM = {
  company_name: "",
  client_pic_name: "",
  client_pic_phone: "",
  client_pic_email: "",
  sales_owner_id: "",
  product_interest: "",
  deal_value: "",
  expected_close_date: addDaysIsoDate(30),
  stage: "lead",
  stage_entered_at: new Date().toISOString().slice(0, 10),
  stage_override_note: "",
  next_action: "",
  next_action_date: addDaysIsoDate(2),
  remind_before_days: 0,
  repeat_every_days: 0,
  custom_reminder_note: "",
  bottleneck_type: "none",
  bottleneck_note: "",
  last_note: "",
  lost_reason: "",
  in_nurture: false,
  recheck_date: "",
  nda_status: "not_started",
  nda_draft_version: "v1.0",
  nda_position: "us",
  nda_updated_at: "",
  nda_note: "",
  pks_status: "not_started",
  pks_draft_version: "v1.0",
  pks_position: "us",
  pks_updated_at: "",
  pks_note: "",
  legal_pic_id: "",
  legal_followup_date: "",
  invoice_number: "",
  invoice_amount: "",
  invoice_status: "not_sent",
  invoice_sent_date: "",
  invoice_due_date: "",
  invoice_paid_date: "",
  finance_pic_id: "",
  invoice_note: "",
  contract_start_date: "",
  contract_end_date: "",
  checkin_30d_date: "",
  upsell_60d_date: "",
  upsell_potential_note: "",
  sync_task: true,
  open_task_after_save: false,
};

const inpCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand";
const selCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink outline-none transition focus:border-brand";
const dateCls =
  "h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-medium text-ink";
const areaCls =
  "w-full rounded-xl border border-border bg-surface p-2.5 text-xs font-medium text-ink outline-none transition focus:border-brand";

export default function SalesDealDrawer({
  open,
  deal,
  directory = [],
  me,
  canDelete = false,
  onClose,
  onSaved,
  onDeleted,
  onTaskCreated,
}) {
  const navigate = useNavigate();
  const isCreate = !deal?.id;
  const [activeTab, setActiveTab] = useState("utama");
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [creatingTaskKind, setCreatingTaskKind] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const { salesTeam, legalTeam, financeTeam, allHumans } = useMemo(
    () => partitionSalesDirectory(directory),
    [directory]
  );

  const buildPrioritizedGroups = (primaryTeam, primaryLabel, allList) => {
    const formatOpt = (u) => ({
      value: u.user_id,
      label: `${u.name}${u.department ? ` · ${u.department}` : ""}`,
    });
    const primaryIds = new Set(primaryTeam.map((u) => u.user_id));
    const others = allList.filter((u) => !primaryIds.has(u.user_id));
    const groups = [];
    if (primaryTeam.length > 0) {
      groups.push({ label: primaryLabel, options: primaryTeam.map(formatOpt) });
    }
    if (others.length > 0) {
      groups.push({
        label: primaryTeam.length > 0 ? "Anggota Lainnya" : "Semua Anggota",
        options: others.map(formatOpt),
      });
    }
    return groups;
  };

  const salesSelectGroups = useMemo(
    () => buildPrioritizedGroups(salesTeam, "Tim Sales", allHumans),
    [salesTeam, allHumans]
  );

  const legalSelectGroups = useMemo(
    () => buildPrioritizedGroups(legalTeam, "Tim Legal", allHumans),
    [legalTeam, allHumans]
  );

  const financeSelectGroups = useMemo(
    () => buildPrioritizedGroups(financeTeam, "Tim Finance", allHumans),
    [financeTeam, allHumans]
  );

  useEffect(() => {
    if (!open) return;
    setActiveTab("utama");
    if (deal?.id) {
      setForm({
        company_name: deal.company_name || "",
        client_pic_name: deal.client_pic_name || "",
        client_pic_phone: deal.client_pic_phone || "",
        client_pic_email: deal.client_pic_email || "",
        sales_owner_id: deal.sales_owner_id || me?.user_id || "",
        product_interest: deal.product_interest || "",
        deal_value: deal.deal_value ?? "",
        expected_close_date: deal.expected_close_date
          ? String(deal.expected_close_date).slice(0, 10)
          : addDaysIsoDate(30),
        stage: deal.stage || "lead",
        stage_entered_at: (deal.stage_entered_at || new Date().toISOString()).slice(0, 10),
        stage_override_note: "",
        next_action: deal.next_action || "",
        next_action_date: deal.next_action_date ? String(deal.next_action_date).slice(0, 10) : "",
        remind_before_days: Number(deal.remind_before_days ?? 0),
        repeat_every_days: Number(deal.repeat_every_days ?? 0),
        custom_reminder_note: deal.custom_reminder_note || "",
        bottleneck_type: deal.bottleneck_type || "none",
        bottleneck_note: deal.bottleneck_note || "",
        last_note: deal.last_note || "",
        lost_reason: deal.lost_reason || "",
        in_nurture: Boolean(deal.in_nurture || deal.is_nurture),
        recheck_date: deal.recheck_date ? String(deal.recheck_date).slice(0, 10) : "",
        nda_status: deal.nda_status || "not_started",
        nda_draft_version: deal.nda_draft_version || "v1.0",
        nda_position: deal.nda_position || "us",
        nda_updated_at: deal.nda_updated_at ? String(deal.nda_updated_at).slice(0, 10) : "",
        nda_note: deal.nda_note || "",
        pks_status: deal.pks_status || "not_started",
        pks_draft_version: deal.pks_draft_version || "v1.0",
        pks_position: deal.pks_position || "us",
        pks_updated_at: deal.pks_updated_at ? String(deal.pks_updated_at).slice(0, 10) : "",
        pks_note: deal.pks_note || "",
        legal_pic_id: deal.legal_pic_id || (legalTeam.length === 1 ? legalTeam[0].user_id : ""),
        legal_followup_date: deal.legal_followup_date ? String(deal.legal_followup_date).slice(0, 10) : "",
        invoice_number: deal.invoice_number || "",
        invoice_amount: deal.invoice_amount ?? deal.deal_value ?? "",
        invoice_status: deal.invoice_status || "not_sent",
        invoice_sent_date: deal.invoice_sent_date ? String(deal.invoice_sent_date).slice(0, 10) : "",
        invoice_due_date: deal.invoice_due_date ? String(deal.invoice_due_date).slice(0, 10) : "",
        invoice_paid_date: deal.invoice_paid_date ? String(deal.invoice_paid_date).slice(0, 10) : "",
        finance_pic_id: deal.finance_pic_id || (financeTeam.length === 1 ? financeTeam[0].user_id : ""),
        invoice_note: deal.invoice_note || "",
        contract_start_date: deal.contract_start_date ? String(deal.contract_start_date).slice(0, 10) : "",
        contract_end_date: deal.contract_end_date ? String(deal.contract_end_date).slice(0, 10) : "",
        checkin_30d_date: deal.checkin_30d_date ? String(deal.checkin_30d_date).slice(0, 10) : "",
        upsell_60d_date: deal.upsell_60d_date ? String(deal.upsell_60d_date).slice(0, 10) : "",
        upsell_potential_note: deal.upsell_potential_note || "",
        sync_task: true,
        open_task_after_save: false,
      });
    } else {
      const meInSales = salesTeam.some((u) => u.user_id === me?.user_id);
      const defaultSalesOwner = meInSales
        ? me?.user_id
        : salesTeam.length === 1
        ? salesTeam[0].user_id
        : me?.user_id || salesTeam[0]?.user_id || allHumans[0]?.user_id || "";
      setForm({
        ...EMPTY_FORM,
        sales_owner_id: defaultSalesOwner,
        legal_pic_id: legalTeam.length === 1 ? legalTeam[0].user_id : "",
        finance_pic_id: financeTeam.length === 1 ? financeTeam[0].user_id : "",
        stage_entered_at: new Date().toISOString().slice(0, 10),
        expected_close_date: addDaysIsoDate(30),
        next_action_date: addDaysIsoDate(2),
      });
    }
  }, [open, deal, me, salesTeam, legalTeam, financeTeam, allHumans]);

  const stageMeta = useMemo(() => STAGE_MAP[form.stage] || SALES_STAGES[0], [form.stage]);
  const stageChanged = Boolean(deal?.id && deal.stage !== form.stage);

  const setField = (key, val) => {
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if (key === "stage" && val === "closed_won") {
        if (!next.contract_start_date) next.contract_start_date = addDaysIsoDate(0);
        if (!next.contract_end_date) next.contract_end_date = addDaysIsoDate(365);
        if (!next.checkin_30d_date) next.checkin_30d_date = addDaysIsoDate(30);
        if (!next.upsell_60d_date) next.upsell_60d_date = addDaysIsoDate(60);
      }
      if (key === "stage" && val === "closed_lost" && !next.recheck_date) {
        next.recheck_date = addDaysIsoDate(90);
      }
      return next;
    });
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (!String(form.company_name || "").trim()) {
      toast.error("Nama perusahaan wajib diisi");
      setActiveTab("utama");
      return;
    }
    if (!String(form.client_pic_name || "").trim()) {
      toast.error("Nama PIC klien wajib diisi");
      setActiveTab("utama");
      return;
    }
    if (!String(form.product_interest || "").trim()) {
      toast.error("Produk yang diminati wajib diisi");
      setActiveTab("utama");
      return;
    }
    if (form.stage === "closed_lost" && !String(form.lost_reason || "").trim()) {
      toast.error("Alasan batal (Closed Lost) wajib diisi agar tercatat untuk evaluasi 90 hari");
      setActiveTab("utama");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        deal_value: Number(form.deal_value || 0),
        invoice_amount: Number(form.invoice_amount || form.deal_value || 0),
        remind_before_days: Number(form.remind_before_days || 0),
        repeat_every_days: Number(form.repeat_every_days || 0),
      };
      const { data } = isCreate
        ? await api.post("/sales/deals", payload)
        : await api.patch(`/sales/deals/${deal.id}`, payload);
      invalidateApiGetCache("/sales");

      const savedDeal = data?.deal || data || payload;
      const createdTask = data?.task || null;
      const taskKey =
        createdTask?.key ||
        savedDeal?.primary_task_key ||
        savedDeal?.linked_tasks?.next_action_task_key ||
        null;
      const taskId =
        createdTask?.id ||
        savedDeal?.primary_task_id ||
        savedDeal?.linked_tasks?.next_action_task_id ||
        null;

      toast.success(
        isCreate
          ? taskKey
            ? `Deal ${form.company_name} ditambahkan & otomatis dibuat Card Tugas (${taskKey}) di Board Sales Pipeline`
            : `Deal ${form.company_name} berhasil ditambahkan ke pipeline`
          : taskKey
            ? `Deal ${form.company_name} & Card Tugas (${taskKey}) berhasil diperbarui`
            : `Data deal ${form.company_name} berhasil diperbarui`
      );
      onSaved?.(savedDeal);
      onClose?.();

      if (form.open_task_after_save && taskId) {
        navigate(`/tasks?task=${taskId}`);
      }
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal menyimpan data deal");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateOneClickTask = async (kind) => {
    if (!deal?.id) {
      toast.info("Simpan deal baru ini terlebih dahulu (otomatis membuat Card Tugas)");
      return;
    }
    setCreatingTaskKind(kind);
    try {
      const { data } = await api.post(`/sales/deals/${deal.id}/create-task`, { kind });
      invalidateApiGetCache("/sales");
      const labelMap = {
        followup: "Card Tugas Follow-Up Sales",
        legal_nda: "Card Tugas Review NDA untuk Tim Legal",
        legal_pks: "Card Tugas Review PKS untuk Tim Legal",
        finance_invoice: "Card Tugas Penagihan Invoice untuk Tim Finance",
        manager_escalation: "Card Tugas Eskalasi Deal ke Atasan",
      };
      const keyStr = data?.task?.key ? ` (${data.task.key})` : "";
      toast.success(`${labelMap[kind] || "Card Tugas"}${keyStr} berhasil dibuat di Board Sales Pipeline`);
      onTaskCreated?.(data);
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal membuat Card Tugas");
    } finally {
      setCreatingTaskKind(null);
    }
  };

  const handleDelete = async () => {
    if (!deal?.id) return;
    setDeleting(true);
    try {
      await api.delete(`/sales/deals/${deal.id}`);
      invalidateApiGetCache("/sales");
      toast.success(`Deal ${deal.company_name} dihapus dari pipeline`);
      onDeleted?.(deal.id);
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.message || "Gagal menghapus deal");
    } finally {
      setDeleting(false);
    }
  };

  const waUrl = buildSalesWhatsAppUrl(form, me?.name || "Tim ASLI RI");
  const mailUrl = buildSalesMailtoUrl(form, me?.name || "Tim ASLI RI");

  const linkedTaskList = useMemo(() => {
    if (Array.isArray(deal?.linked_task_list)) return deal.linked_task_list;
    const lt = deal?.linked_tasks;
    if (!lt || typeof lt !== "object") return [];
    const list = [];
    for (const [k, label] of [
      ["next_action", "Follow-Up"],
      ["legal", "Legal"],
      ["finance", "Invoice"],
      ["escalation", "Eskalasi"],
    ]) {
      if (lt[`${k}_task_id`]) {
        list.push({
          id: lt[`${k}_task_id`],
          key: lt[`${k}_task_key`] || "Task",
          kindLabel: label,
        });
      }
    }
    return list;
  }, [deal]);

  return (
    <Sheet open={open} onOpenChange={(nextOpen) => !nextOpen && onClose?.()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden bg-surface p-0 sm:max-w-xl"
      >
        {/* Balanced Header */}
        <SheetHeader className="shrink-0 space-y-0 border-b border-border bg-surface2/35 px-5 py-4 text-left">
          <div className="flex flex-wrap items-center gap-1.5 pr-8">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${stageMeta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${stageMeta.dotClass}`} />
              {stageMeta.label}
            </span>
            {deal?.is_aging_breached && (
              <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                <AlertTriangle className="h-3 w-3" />
                Tertahan {deal.days_in_stage}h (batas {deal.stage_max_days}h)
              </span>
            )}
            {form.in_nurture && (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                Siklus Nurture
              </span>
            )}
          </div>
          <SheetTitle className="mt-2 truncate text-base font-extrabold text-ink">
            {isCreate ? "Tambah Deal Klien Baru" : form.company_name || "Detail Deal Klien"}
          </SheetTitle>
          {isCreate ? (
            <SheetDescription className="sr-only">Tambah Deal Klien Baru</SheetDescription>
          ) : (
            <SheetDescription className="mt-0.5 truncate text-xs text-sub">
              {`${form.product_interest || "Solusi B2B"} · Nilai ${formatIdrCurrency(form.deal_value || 0)}`}
            </SheetDescription>
          )}

          {/* Direct 1-Click Action Strip (Only shown for existing deals so Create Drawer stays clean & compact) */}
          {!isCreate && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3 w-3" />
                  WhatsApp PIC
                </a>
                <a
                  href={mailUrl}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-bold text-sky-700 transition hover:bg-sky-100"
                >
                  <Send className="h-3 w-3" />
                  Email
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={creatingTaskKind === "followup"}
                  onClick={() => handleCreateOneClickTask("followup")}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-ink transition hover:bg-surface2 disabled:opacity-50 cursor-pointer"
                >
                  <ListTodo className="h-3 w-3 text-brand" />
                  {creatingTaskKind === "followup" ? "Membuat..." : "Update Card Tugas"}
                </button>
                {linkedTaskList.length > 0 && (
                  <Link
                    to={`/tasks?task=${linkedTaskList[0].id}`}
                    onClick={() => onClose?.()}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-brand/25 bg-brand/10 px-2.5 text-[11px] font-bold text-brand transition hover:bg-brand/15"
                    title="Buka langsung Card Tugas di Task Management"
                  >
                    {linkedTaskList[0].key}
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            </div>
          )}
        </SheetHeader>

        {/* Symmetrical Single-Line Segmented Sub-Tabs (no outline border) */}
        <div className="shrink-0 border-b border-border bg-surface px-5 py-2.5">
          <div className="flex items-center justify-between gap-1 rounded-xl bg-surface2/70 p-1">
            {[
              { id: "utama", label: "Info & Follow-Up", icon: Briefcase },
              { id: "legal", label: "Legal NDA/PKS", icon: Scale },
              { id: "invoice", label: "Invoice", icon: RupiahReceiptIcon },
              { id: "siklus", label: "Siklus & Log", icon: RefreshCw },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                    active
                      ? "bg-surface text-brand shadow-2xs"
                      : "text-sub hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Flex-Column Form with Independent Scroll Body & Flush Bottom Footer */}
        <form onSubmit={handleSave} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {activeTab === "utama" && (
            <div className="space-y-4">
              {/* Section 1: Data Klien & Nilai Deal */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                  <Building2 className="h-3.5 w-3.5 text-brand" />
                  1. Informasi Perusahaan & PIC Klien
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Nama Perusahaan Klien <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.company_name}
                      onChange={(e) => setField("company_name", e.target.value)}
                      placeholder="Contoh: PT Bank Nusantara Digital Tbk"
                      className={inpCls}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Produk / Solusi yang Diminati <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.product_interest}
                      onChange={(e) => setField("product_interest", e.target.value)}
                      placeholder="Contoh: Enterprise e-KYC & Biometric Verification API"
                      className={inpCls}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Nama & Jabatan PIC Klien <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.client_pic_name}
                      onChange={(e) => setField("client_pic_name", e.target.value)}
                      placeholder="Contoh: Bpk. Hendra (VP IT)"
                      className={inpCls}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      PIC Sales <span className="text-rose-500">*</span>
                    </label>
                    <AppSelect
                      value={form.sales_owner_id}
                      onValueChange={(v) => setField("sales_owner_id", v)}
                      placeholder="Pilih PIC Sales"
                      className={selCls}
                      groups={salesSelectGroups}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      No. WhatsApp PIC Klien
                    </label>
                    <input
                      type="text"
                      value={form.client_pic_phone}
                      onChange={(e) => setField("client_pic_phone", e.target.value)}
                      placeholder="62812xxxxxxx"
                      className={inpCls}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Email PIC Klien
                    </label>
                    <input
                      type="email"
                      value={form.client_pic_email}
                      onChange={(e) => setField("client_pic_email", e.target.value)}
                      placeholder="nama@perusahaan.co.id"
                      className={inpCls}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Nilai Deal (IDR) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000000}
                      value={form.deal_value}
                      onChange={(e) => setField("deal_value", e.target.value)}
                      placeholder="250000000"
                      className={`${inpCls} font-bold tabular-nums`}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Target Tanggal / Bulan Closing
                    </label>
                    <DatePicker
                      value={form.expected_close_date}
                      onChange={(v) => setField("expected_close_date", v)}
                      className={dateCls}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Tanggal Masuk Proses Ini
                    </label>
                    <DatePicker
                      value={form.stage_entered_at}
                      onChange={(v) => setField("stage_entered_at", v)}
                      className={dateCls}
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Proses Pipeline */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                  <CheckCircle2 className="h-3.5 w-3.5 text-brand" />
                  2. Proses Pipeline Deal
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Proses Saat Ini
                    </label>
                    <AppSelect
                      value={form.stage}
                      onValueChange={(v) => setField("stage", v)}
                      className={selCls}
                      options={SALES_STAGES.map((s) => ({
                        value: s.key,
                        label: `${s.order}. ${s.label}`,
                      }))}
                    />
                  </div>

                  <div className="flex flex-col justify-center rounded-xl border border-border bg-surface px-3 py-2">
                    <span className="text-[11px] font-bold text-sub">Syarat Lanjut:</span>
                    <span className="text-xs font-medium text-ink">{stageMeta.exitCriteria}</span>
                  </div>
                </div>

                {stageChanged && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Catatan Perpindahan Proses
                    </label>
                    <input
                      type="text"
                      value={form.stage_override_note}
                      onChange={(e) => setField("stage_override_note", e.target.value)}
                      placeholder="Contoh: NDA berjalan paralel sambil review proposal awal"
                      className={inpCls}
                    />
                  </div>
                )}

                {form.stage === "closed_lost" && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-rose-800">
                        Alasan Batal / Closed Lost (Wajib Diisi) <span className="text-rose-600">*</span>
                      </label>
                      <SmartTextarea
                        rows={2}
                        required
                        value={form.lost_reason}
                        onChangeText={(val) => setField("lost_reason", val)}
                        placeholder="Jelaskan alasan klien menunda atau membatalkan deal ini..."
                        className={`${areaCls} border-rose-200 bg-white`}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-center">
                      <span className="text-xs font-semibold text-rose-800">
                        Jadwal Otomatis Cek Ulang (90 Hari):
                      </span>
                      <DatePicker
                        value={form.recheck_date}
                        onChange={(v) => setField("recheck_date", v)}
                        className={dateCls}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Section 3: Rencana Follow-Up (Next Action) & Jadwal Reminder */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                    <Calendar className="h-3.5 w-3.5 text-brand" />
                    3. Rencana Follow-Up (Next Action) & Pengingat
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {FOLLOWUP_QUICK_PRESETS.map((preset) => {
                      const targetIso = addDaysIsoDate(preset.addDays);
                      const isSelected = form.next_action_date === targetIso;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setField("next_action_date", targetIso)}
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${
                            isSelected
                              ? "bg-brand text-white"
                              : "border border-border bg-surface text-sub hover:text-ink"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Apa Langkah Follow-Up Berikutnya? (Next Action) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.next_action}
                    onChange={(e) => setField("next_action", e.target.value)}
                    placeholder="Contoh: Follow up hasil review draf NDA ke Legal klien & konfirmasi jadwal POC"
                    className={inpCls}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Tanggal Follow-Up
                    </label>
                    <DatePicker
                      value={form.next_action_date}
                      onChange={(v) => setField("next_action_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Waktu Pengingat
                    </label>
                    <AppSelect
                      value={String(form.remind_before_days)}
                      onValueChange={(v) => setField("remind_before_days", Number(v))}
                      className={selCls}
                      options={REMIND_BEFORE_OPTIONS.map((opt) => ({
                        value: String(opt.value),
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Pengingat Berulang
                    </label>
                    <AppSelect
                      value={String(form.repeat_every_days)}
                      onValueChange={(v) => setField("repeat_every_days", Number(v))}
                      className={selCls}
                      options={REPEAT_REMINDER_OPTIONS.map((opt) => ({
                        value: String(opt.value),
                        label: opt.label,
                      }))}
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Hambatan (Bottleneck) & Catatan Terakhir */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-sub uppercase">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  4. Status Hambatan (Bottleneck) & Catatan Terakhir
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Kategori Hambatan
                    </label>
                    <AppSelect
                      value={form.bottleneck_type}
                      onValueChange={(v) => setField("bottleneck_type", v)}
                      className={selCls}
                      options={BOTTLENECK_OPTIONS.map((b) => ({
                        value: b.key,
                        label: b.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Detail Hambatan (Jika Ada)
                    </label>
                    <input
                      type="text"
                      value={form.bottleneck_note}
                      onChange={(e) => setField("bottleneck_note", e.target.value)}
                      placeholder="Contoh: Menunggu revisi klausul penalti SLA dari Legal klien"
                      className={inpCls}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Catatan Update Terakhir
                  </label>
                  <SmartTextarea
                    rows={2}
                    value={form.last_note}
                    onChangeText={(val) => setField("last_note", val)}
                    placeholder="Catat hasil diskusi atau progres terbaru dengan klien..."
                    className={areaCls}
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === "legal" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950">
                <strong>Tracker Legal Terpisah:</strong> Status NDA dan PKS dipantau masing-masing beserta versi draf dan posisi dokumen terakhir (Di Internal atau Di Klien).
              </div>

              {/* NDA Section */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-ink">
                    Dokumen NDA (Non-Disclosure Agreement)
                  </h3>
                  {!isCreate && (
                    <button
                      type="button"
                      disabled={creatingTaskKind === "legal_nda"}
                      onClick={() => handleCreateOneClickTask("legal_nda")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      <ListTodo className="h-3.5 w-3.5" />
                      {creatingTaskKind === "legal_nda" ? "Membuat..." : "1-Klik Buat Task NDA ke Legal"}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Status NDA</label>
                    <AppSelect
                      value={form.nda_status}
                      onValueChange={(v) => setField("nda_status", v)}
                      className={selCls}
                      options={LEGAL_STATUS_OPTIONS.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Versi Draf NDA</label>
                    <input
                      type="text"
                      value={form.nda_draft_version}
                      onChange={(e) => setField("nda_draft_version", e.target.value)}
                      placeholder="v1.0 / v2.0 / Final"
                      className={inpCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Posisi Dokumen</label>
                    <AppSelect
                      value={form.nda_position}
                      onValueChange={(v) => setField("nda_position", v)}
                      className={selCls}
                      options={LEGAL_POSITION_OPTIONS.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Catatan Review NDA</label>
                  <input
                    type="text"
                    value={form.nda_note}
                    onChange={(e) => setField("nda_note", e.target.value)}
                    placeholder="Contoh: Draf v2.0 sedang direview klausul kerahasiaan data oleh Legal klien"
                    className={inpCls}
                  />
                </div>
              </div>

              {/* PKS Section */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-ink">
                    Dokumen PKS (Perjanjian Kerja Sama)
                  </h3>
                  {!isCreate && (
                    <button
                      type="button"
                      disabled={creatingTaskKind === "legal_pks"}
                      onClick={() => handleCreateOneClickTask("legal_pks")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3 text-xs font-bold text-purple-700 transition hover:bg-purple-100"
                    >
                      <ListTodo className="h-3.5 w-3.5" />
                      {creatingTaskKind === "legal_pks" ? "Membuat..." : "1-Klik Buat Task PKS ke Legal"}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Status PKS</label>
                    <AppSelect
                      value={form.pks_status}
                      onValueChange={(v) => setField("pks_status", v)}
                      className={selCls}
                      options={LEGAL_STATUS_OPTIONS.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Versi Draf PKS</label>
                    <input
                      type="text"
                      value={form.pks_draft_version}
                      onChange={(e) => setField("pks_draft_version", e.target.value)}
                      placeholder="v1.0 / v2.1 / Final"
                      className={inpCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Posisi Dokumen</label>
                    <AppSelect
                      value={form.pks_position}
                      onValueChange={(v) => setField("pks_position", v)}
                      className={selCls}
                      options={LEGAL_POSITION_OPTIONS.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Catatan Review PKS</label>
                  <input
                    type="text"
                    value={form.pks_note}
                    onChange={(e) => setField("pks_note", e.target.value)}
                    placeholder="Contoh: Posisi di Legal Internal untuk finalisasi lampiran SLA & harga tiering"
                    className={inpCls}
                  />
                </div>
              </div>

              {/* PIC Legal & Target Follow-Up */}
              <div className="rounded-2xl border border-border bg-surface2/30 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      PIC Tim Legal Internal
                    </label>
                    <AppSelect
                      value={form.legal_pic_id}
                      onValueChange={(v) => setField("legal_pic_id", v)}
                      placeholder="Pilih PIC Legal"
                      className={selCls}
                      groups={legalSelectGroups}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Jadwal Follow-Up Dokumen Legal
                    </label>
                    <DatePicker
                      value={form.legal_followup_date}
                      onChange={(v) => setField("legal_followup_date", v)}
                      className={dateCls}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "invoice" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
                <strong>Jadwal Pengingat Invoice Otomatis:</strong> H-7 sebelum jatuh tempo, H-0 hari jatuh tempo, H+3 (ke Finance), H+7 (ke Sales), dan H+14 (Eskalasi ke Atasan).
              </div>

              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-ink">
                    Detail Tagihan Invoice & Penagihan Finance
                  </h3>
                  {!isCreate && (
                    <button
                      type="button"
                      disabled={creatingTaskKind === "finance_invoice"}
                      onClick={() => handleCreateOneClickTask("finance_invoice")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
                    >
                      <ListTodo className="h-3.5 w-3.5" />
                      {creatingTaskKind === "finance_invoice"
                        ? "Membuat..."
                        : "1-Klik Buat Task Tagih Invoice"}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Nomor Invoice</label>
                    <input
                      type="text"
                      value={form.invoice_number}
                      onChange={(e) => setField("invoice_number", e.target.value)}
                      placeholder="Contoh: INV/ASLI/2026/041"
                      className={inpCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Status Tagihan</label>
                    <AppSelect
                      value={form.invoice_status}
                      onValueChange={(v) => setField("invoice_status", v)}
                      className={selCls}
                      options={INVOICE_STATUS_OPTIONS.map((opt) => ({
                        value: opt.key,
                        label: opt.label,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Nominal Tagihan (IDR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000000}
                      value={form.invoice_amount}
                      onChange={(e) => setField("invoice_amount", e.target.value)}
                      placeholder={String(form.deal_value || "150000000")}
                      className={`${inpCls} font-bold tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      PIC Tim Finance
                    </label>
                    <AppSelect
                      value={form.finance_pic_id}
                      onValueChange={(v) => setField("finance_pic_id", v)}
                      placeholder="Pilih PIC Finance"
                      className={selCls}
                      groups={financeSelectGroups}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Tanggal Invoice Dikirim
                    </label>
                    <DatePicker
                      value={form.invoice_sent_date}
                      onChange={(v) => setField("invoice_sent_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Tanggal Jatuh Tempo (Due Date)
                    </label>
                    <DatePicker
                      value={form.invoice_due_date}
                      onChange={(v) => setField("invoice_due_date", v)}
                      className={dateCls}
                    />
                  </div>
                  {form.invoice_status === "paid" && (
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-sub">
                        Tanggal Lunas Dibayar
                      </label>
                      <DatePicker
                        value={form.invoice_paid_date}
                        onChange={(v) => setField("invoice_paid_date", v)}
                        className={dateCls}
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Catatan Penagihan Finance
                  </label>
                  <SmartTextarea
                    rows={2}
                    value={form.invoice_note}
                    onChangeText={(val) => setField("invoice_note", val)}
                    placeholder="Contoh: Invoice sudah diterima AP klien, menunggu jadwal pencairan Jumat & bukti potong PPh 23..."
                    className={areaCls}
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === "siklus" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
                <strong>Siklus Retensi & Pertumbuhan Klien:</strong> Check-in rutin 30 hari, penjajakan Upsell 60 hari, persiapan Renewal kontrak H-90/H-60/H-30, serta sapa ulang deal batal setelah 90 hari.
              </div>

              <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3.5">
                <h3 className="text-sm font-extrabold text-ink">
                  Jadwal Check-In, Upsell & Masa Aktif Kontrak
                </h3>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Tanggal Mulai Kontrak
                    </label>
                    <DatePicker
                      value={form.contract_start_date}
                      onChange={(v) => setField("contract_start_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Tanggal Berakhir Kontrak (Renewal)
                    </label>
                    <DatePicker
                      value={form.contract_end_date}
                      onChange={(v) => setField("contract_end_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Jadwal Sapa Rutin (Check-In 30 Hari)
                    </label>
                    <DatePicker
                      value={form.checkin_30d_date}
                      onChange={(v) => setField("checkin_30d_date", v)}
                      className={dateCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Jadwal Penawaran Upsell (60 Hari)
                    </label>
                    <DatePicker
                      value={form.upsell_60d_date}
                      onChange={(v) => setField("upsell_60d_date", v)}
                      className={dateCls}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Catatan Potensi Upsell / Cross-Sell
                  </label>
                  <SmartTextarea
                    rows={2}
                    value={form.upsell_potential_note}
                    onChangeText={(val) => setField("upsell_potential_note", val)}
                    placeholder="Contoh: Potensi tambah kuota verifikasi 100.000 hit/bulan & modul Digital Signature..."
                    className={areaCls}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={form.in_nurture}
                      onChange={(e) => setField("in_nurture", e.target.checked)}
                      className="h-4 w-4 rounded-sm border-border text-brand"
                    />
                    Masukkan ke Daftar Siklus Nurture (Sapa Berkala)
                  </label>
                  <div className="w-48">
                    <DatePicker
                      value={form.recheck_date}
                      onChange={(v) => setField("recheck_date", v)}
                      placeholder="Tanggal Sapa Ulang"
                      className={dateCls}
                    />
                  </div>
                </div>
              </div>

              {/* Linked Tasks & Stage History */}
              {!isCreate && (
                <div className="rounded-2xl border border-border bg-surface2/30 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-sub uppercase">
                      <History className="h-3.5 w-3.5 text-brand" />
                      Card Tugas Terhubung & Riwayat Proses
                    </h4>
                    <button
                      type="button"
                      disabled={creatingTaskKind === "manager_escalation"}
                      onClick={() => handleCreateOneClickTask("manager_escalation")}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                      + Eskalasi ke Atasan
                    </button>
                  </div>

                  {linkedTaskList.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {linkedTaskList.map((t) => {
                        const isDone = t.status === "done";
                        return (
                          <Link
                            key={t.id}
                            to={`/tasks?task=${t.id}`}
                            onClick={() => onClose?.()}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                              isDone
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                : "border-border bg-surface text-ink hover:border-brand hover:text-brand"
                            }`}
                          >
                            {isDone ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <ListTodo className="h-3.5 w-3.5 text-brand" />
                            )}
                            <span>{t.key}</span>
                            {isDone && (
                              <span className="rounded-sm bg-emerald-100 px-1 py-0.2 text-[10px] font-bold text-emerald-700">
                                Selesai
                              </span>
                            )}
                            {t.title && <span className="max-w-[180px] truncate text-sub">· {t.title}</span>}
                            <ArrowUpRight className="h-3 w-3 text-sub" />
                          </Link>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-sub">
                      Belum ada Card Tugas terhubung. Klik Simpan untuk membuat otomatis.
                    </p>
                  )}

                  {Array.isArray(deal?.activity_logs) && deal.activity_logs.length > 0 && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <span className="block text-[11px] font-extrabold tracking-wider text-sub uppercase">
                        Riwayat Log Follow-Up & Sinkronisasi Task
                      </span>
                      <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                        {deal.activity_logs.slice(0, 12).map((act, idx) => (
                          <div
                            key={act.id || idx}
                            className="rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-medium leading-snug text-ink">
                                <MentionText text={act.text} />
                              </p>
                              <span className="shrink-0 text-[10px] font-semibold text-sub tabular-nums">
                                {formatShortDateId(act.created_at)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {Array.isArray(deal?.stage_history) && deal.stage_history.length > 0 && (
                    <div className="space-y-1.5 border-t border-border pt-2.5">
                      <span className="block text-[11px] font-extrabold tracking-wider text-sub uppercase">
                        Riwayat Perpindahan Proses
                      </span>
                      {deal.stage_history.slice(0, 5).map((h, i) => (
                        <div key={i} className="flex items-start justify-between gap-2 text-xs">
                          <span className="font-medium text-ink">
                            {h.from_stage ? `${STAGE_MAP[h.from_stage]?.shortLabel || h.from_stage} → ` : ""}
                            <strong>{STAGE_MAP[h.to_stage]?.shortLabel || h.to_stage}</strong>
                            {h.note || h.override_note ? ` — ${h.note || h.override_note}` : ""}
                          </span>
                          <span className="shrink-0 text-[11px] text-sub">
                            {formatShortDateId(h.changed_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          </div>

          {/* Flush Bottom Action Bar with zero gap below */}
          <div className="shrink-0 flex items-center justify-between gap-3 border-t border-border bg-surface px-5 py-3.5">
            <div>
              {!isCreate && canDelete && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {deleting ? "Menghapus..." : "Hapus"}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub transition hover:bg-surface2 hover:text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-xs transition hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving
                  ? "Menyimpan..."
                  : isCreate
                    ? "Simpan & Buat Card Tugas"
                    : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
