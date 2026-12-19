import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  ClipboardCheck,
  Clock,
  Mail,
  MessageCircle,
  Send,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { canAccessSalesPipeline, getAccessibleSalesPipelines } from "../../lib/orgLevels";
import { Avatar, SearchBar } from "../../components/common";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { getLocalizedStageLabel } from "../../lib/salesUtils";

const LEADER_ROLE_RX =
  /(super_admin|workspace_admin|admin|manager|head|lead|director|vp|ceo|coo|cfo|cto|founder|supervisor|chief)/i;

function getTodayJakartaStr() {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function isDealDueOrOverdue(deal, todayStr) {
  if (!deal) return false;
  if (deal.stage === "closed_won" || deal.stage === "closed_lost") return false;
  if (deal.is_followup_overdue || deal.is_followup_today || deal.needs_followup) return true;
  const due = String(deal.next_action_date || "").slice(0, 10);
  return Boolean(due && due <= todayStr);
}

export default function SalesDailyTaskModal({
  open,
  onOpenChange,
  deals = [],
  users = [],
  currentUser = null,
  defaultRecipientIds = [],
  pipelineId = "default",
  t = null,
  onCreated = null,
}) {
  const navigate = useNavigate();
  const { ws } = useApp();
  const tr = typeof t === "function" ? t : (_k, fb) => fb;

  const [dealFilter, setDealFilter] = useState("due"); // "due" | "mine" | "all"
  const [dealQuery, setDealQuery] = useState("");
  const [selectedDealIds, setSelectedDealIds] = useState([]);

  const [recipientQuery, setRecipientQuery] = useState("");
  const [selectedRecipientIds, setSelectedRecipientIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const todayStr = useMemo(() => getTodayJakartaStr(), []);

  // Active non-closed deals prioritized first, closed deals at bottom
  const availableDeals = useMemo(() => {
    const list = Array.isArray(deals) ? deals : [];
    return [...list].sort((a, b) => {
      const aClosed = a.stage === "closed_won" || a.stage === "closed_lost" ? 1 : 0;
      const bClosed = b.stage === "closed_won" || b.stage === "closed_lost" ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;

      const aDue = isDealDueOrOverdue(a, todayStr) ? 0 : 1;
      const bDue = isDealDueOrOverdue(b, todayStr) ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;

      const aDate = String(a.next_action_date || "9999-12-31");
      const bDate = String(b.next_action_date || "9999-12-31");
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      return String(a.company_name || "").localeCompare(String(b.company_name || ""));
    });
  }, [deals, todayStr]);

  const dueDealIds = useMemo(
    () => availableDeals.filter((d) => isDealDueOrOverdue(d, todayStr)).map((d) => d.id),
    [availableDeals, todayStr]
  );

  // Only users with Sales Pipeline feature access can receive summary reports, sorted with leaders first
  const availableRecipients = useMemo(() => {
    const targetPid = String(pipelineId || "default").trim() || "default";
    const list = (Array.isArray(users) ? users : []).filter((u) => {
      if (!u || !u.user_id || u.is_bot || u.role === "assistant") return false;
      if (
        u.status === "deleted" ||
        u.status === "inactive" ||
        u.status === "rejected" ||
        u.status === "pending"
      ) {
        return false;
      }
      if (!canAccessSalesPipeline(u, ws)) return false;
      if (ws) {
        const accessible = getAccessibleSalesPipelines(ws, u);
        return accessible.some((p) => p.id === targetPid);
      }
      return true;
    });
    const scoreUser = (u) => {
      const text = `${u.role || ""} ${u.job_title || ""} ${u.org_level || ""}`;
      let score = 0;
      if (LEADER_ROLE_RX.test(text)) score += 3;
      if (defaultRecipientIds.includes(u.user_id)) score += 4;
      if (currentUser?.user_id && u.user_id === currentUser.user_id) score -= 5;
      return score;
    };
    return [...list].sort((a, b) => {
      const diff = scoreUser(b) - scoreUser(a);
      if (diff !== 0) return diff;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }, [users, ws, pipelineId, defaultRecipientIds, currentUser?.user_id]);

  // Always start clean with nothing pre-checked when modal opens
  const prevOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = Boolean(open);
    if (!justOpened) return;
    setDealQuery("");
    setRecipientQuery("");
    setDealFilter(dueDealIds.length > 0 ? "due" : "all");
    setSelectedDealIds([]);
    setSelectedRecipientIds([]);
  }, [open, dueDealIds.length]);

  const filteredDeals = useMemo(() => {
    const q = dealQuery.trim().toLowerCase();
    return availableDeals.filter((d) => {
      if (dealFilter === "due" && !isDealDueOrOverdue(d, todayStr)) return false;
      if (dealFilter === "mine" && currentUser?.user_id && d.sales_owner_id !== currentUser.user_id) {
        return false;
      }
      if (!q) return true;
      const hay = `${d.company_name || ""} ${d.client_pic_name || ""} ${d.product_interest || ""} ${d.next_action || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [availableDeals, dealFilter, dealQuery, todayStr, currentUser?.user_id]);

  const filteredRecipients = useMemo(() => {
    const q = recipientQuery.trim().toLowerCase();
    if (!q) return availableRecipients;
    return availableRecipients.filter((u) => {
      const hay = `${u.name || ""} ${u.job_title || ""} ${u.department || ""} ${u.role || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [availableRecipients, recipientQuery]);

  const toggleDeal = (dealId) => {
    setSelectedDealIds((prev) =>
      prev.includes(dealId) ? prev.filter((id) => id !== dealId) : [...prev, dealId]
    );
  };

  const toggleRecipient = (uid) => {
    setSelectedRecipientIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (selectedDealIds.length === 0) {
      toast.error(tr("sales_dt_err_no_deals", "Pilih minimal 1 klien untuk di-follow up hari ini."));
      return;
    }
    if (selectedRecipientIds.length === 0) {
      toast.error(
        tr("sales_dt_err_no_recipient", "Pilih minimal 1 atasan penerima ringkasan laporan jam 17:00 WIB.")
      );
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post("/sales/daily-tasks", {
        pipeline_id: pipelineId || "default",
        deal_ids: selectedDealIds,
        recipient_ids: selectedRecipientIds,
      });
      onOpenChange(false);
      onCreated?.(data);

      toast.success(
        tr(
          "sales_dt_created_toast",
          `Daily Task (${selectedDealIds.length} klien) tersimpan di chat pribadi Anda.`
        ),
        {
          description: tr(
            "sales_dt_created_desc",
            "Ringkasan otomatis akan dikirim langsung atas nama Anda ke atasan pukul 17:00 WIB."
          ),
          action: data?.conversation_id
            ? {
                label: tr("sales_dt_open_chat", "Buka Chat"),
                onClick: () => navigate(`/messages/${data.conversation_id}`),
              }
            : undefined,
        }
      );
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          err?.message ||
          tr("sales_dt_err_create", "Gagal menyimpan Daily Task")
      );
    } finally {
      setSubmitting(false);
    }
  };

  const tabOptions = [
    { key: "due", label: `Perlu Follow-Up (${dueDealIds.length})` },
    { key: "mine", label: "Milik Saya" },
    { key: "all", label: `Semua Deal (${availableDeals.length})` },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden gap-0 bg-surface border border-border">
        <DialogHeader className="px-5 pt-5 pb-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <ClipboardCheck className="h-[18px] w-[18px]" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-ink">
                {tr("sales_dt_modal_title", "Buat Daily Task Follow-Up")}
              </DialogTitle>
              <DialogDescription className="text-xs text-sub mt-0.5">
                {tr(
                  "sales_dt_modal_desc",
                  "Pilih klien target follow-up hari ini dan atasan penerima laporan. Kartu interaktif tersimpan di chat pribadi Anda, pengingat otomatis dikirim pukul 13:30 WIB jika belum ada yang dikontak, lalu ringkasan dikirim langsung atas nama Anda ke atasan pukul 17:00 WIB."
                )}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col max-h-[76vh]">
          <div className="overflow-y-auto px-5 py-4 space-y-5">
            {/* Section 1: Client Selection */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink">
                    1. Pilih Klien Follow-Up Hari Ini
                  </span>
                  <span className="text-xs font-semibold text-brand tabular-nums">
                    {selectedDealIds.length} dipilih
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  {dueDealIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedDealIds(dueDealIds)}
                      className="font-semibold text-brand hover:underline cursor-pointer"
                    >
                      Pilih Jatuh Tempo ({dueDealIds.length})
                    </button>
                  )}
                  {selectedDealIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedDealIds([])}
                      className="font-medium text-sub hover:text-ink cursor-pointer"
                    >
                      Bersihkan
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <SearchBar
                  value={dealQuery}
                  onChange={setDealQuery}
                  placeholder="Cari nama perusahaan, PIC, atau rencana follow-up..."
                  className="flex-1"
                />
                <div className="inline-flex shrink-0 rounded-xl border border-border bg-surface2/60 p-0.5">
                  {tabOptions.map((tab) => {
                    const active = dealFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setDealFilter(tab.key)}
                        className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer tabular-nums ${
                          active
                            ? "bg-surface text-ink shadow-xs"
                            : "text-sub hover:text-ink"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-surface divide-y divide-border/70">
                {filteredDeals.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-sub">
                    Tidak ada klien yang cocok dengan filter ini.
                  </div>
                ) : (
                  filteredDeals.map((deal) => {
                    const checked = selectedDealIds.includes(deal.id);
                    const due = isDealDueOrOverdue(deal, todayStr);
                    const contactedToday = String(deal.last_contact_at || "").slice(0, 10) === todayStr;
                    const stageLabel = getLocalizedStageLabel(deal.stage, t);
                    const linkedNum =
                      deal.next_action_task_key ||
                      deal.primary_task_key ||
                      deal.linked_task_number ||
                      null;
                    const hasPhone = Boolean(String(deal.client_pic_phone || "").trim());
                    const hasEmail = Boolean(String(deal.client_pic_email || "").trim());

                    return (
                      <button
                        key={deal.id}
                        type="button"
                        onClick={() => toggleDeal(deal.id)}
                        className={`flex w-full items-start gap-3 px-3.5 py-2.5 text-left transition cursor-pointer ${
                          checked ? "bg-brand/[0.05]" : "hover:bg-surface2/60"
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition ${
                            checked
                              ? "border-brand bg-brand text-white"
                              : "border-border bg-surface text-transparent"
                          }`}
                        >
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-bold text-ink">
                              {deal.company_name}
                            </span>
                            <div className="flex shrink-0 items-center gap-2 text-[11px] tabular-nums">
                              {contactedToday ? (
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  Sudah dikontak hari ini
                                </span>
                              ) : due ? (
                                <span className="font-semibold text-amber-600 dark:text-amber-400">
                                  Jatuh tempo
                                </span>
                              ) : null}
                              <span
                                className={hasPhone ? "text-emerald-600 dark:text-emerald-400" : "text-sub/40"}
                                title={hasPhone ? deal.client_pic_phone : "Nomor WhatsApp belum diisi"}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </span>
                              <span
                                className={hasEmail ? "text-sky-600 dark:text-sky-400" : "text-sub/40"}
                                title={hasEmail ? deal.client_pic_email : "Email PIC belum diisi"}
                              >
                                <Mail className="h-3.5 w-3.5" />
                              </span>
                            </div>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-sub">
                            {deal.client_pic_name || "PIC belum diisi"} · {stageLabel}
                            {linkedNum ? ` · ${linkedNum}` : ""}
                            {deal.next_action ? ` · ${deal.next_action}` : ""}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* Section 2: Supervisor / Atasan Selection */}
            <section className="space-y-2.5 pt-1 border-t border-border/70">
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink">
                    2. Atasan Penerima Ringkasan Laporan
                  </span>
                  <span className="text-xs font-semibold text-brand tabular-nums">
                    {selectedRecipientIds.length} dipilih
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sub tabular-nums">
                  <Clock className="h-3 w-3 text-brand" />
                  Otomatis terkirim pukul 17:00 WIB
                </span>
              </div>

              <SearchBar
                value={recipientQuery}
                onChange={setRecipientQuery}
                placeholder="Cari nama atasan, manager, atau divisi..."
              />

              <div className="max-h-40 overflow-y-auto rounded-xl border border-border bg-surface divide-y divide-border/70">
                {filteredRecipients.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-sub">
                    {availableRecipients.length === 0
                      ? "Belum ada anggota dengan akses fitur Sales Pipeline."
                      : "Tidak ada anggota Sales Pipeline yang cocok."}
                  </div>
                ) : (
                  filteredRecipients.map((u) => {
                    const checked = selectedRecipientIds.includes(u.user_id);
                    const subtitle = [u.job_title, u.department]
                      .filter(Boolean)
                      .filter((v, idx, arr) => arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === idx)
                      .join(" · ");

                    return (
                      <button
                        key={u.user_id}
                        type="button"
                        onClick={() => toggleRecipient(u.user_id)}
                        className={`flex w-full items-center gap-3 px-3.5 py-2 text-left transition cursor-pointer ${
                          checked ? "bg-brand/[0.05]" : "hover:bg-surface2/60"
                        }`}
                      >
                        <span
                          className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition ${
                            checked
                              ? "border-brand bg-brand text-white"
                              : "border-border bg-surface text-transparent"
                          }`}
                        >
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                        <Avatar user={u} size={26} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-ink">
                            {u.name}
                            {currentUser?.user_id === u.user_id && (
                              <span className="ml-1.5 font-normal text-sub">(Anda)</span>
                            )}
                          </p>
                          {subtitle && <p className="truncate text-[11px] text-sub">{subtitle}</p>}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </section>
          </div>

          <DialogFooter className="border-t border-border bg-surface2/40 px-5 py-3.5 flex flex-col-reverse sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:space-x-0 gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-sub">
              <Users className="h-3.5 w-3.5 shrink-0 text-brand" />
              <span className="truncate">Tersinkron otomatis ke Sales Pipeline & Card Tugas</span>
            </div>
            <div className="flex shrink-0 items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="inline-flex h-9 shrink-0 whitespace-nowrap items-center justify-center rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink transition hover:bg-surface2 cursor-pointer"
              >
                {tr("common_cancel", "Batal")}
              </button>
              <button
                type="submit"
                disabled={submitting || selectedDealIds.length === 0 || selectedRecipientIds.length === 0}
                data-testid="sales-daily-task-submit-btn"
                className="btn-accent inline-flex h-9 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-full px-5 text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">
                  {submitting
                    ? "Menyimpan..."
                    : `Simpan (${selectedDealIds.length} Klien)`}
                </span>
              </button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
