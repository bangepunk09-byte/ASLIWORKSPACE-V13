import { useMemo, useRef, useState } from "react";
import { Plus, X, FileText, Check, ChevronDown, Palette, Trash2, Clock, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile, extractAttachmentFileId, resolveAttachmentSafeUrl, downloadAttachment } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { LabelChip, PRIORITY, Avatar, ImageLightbox, SearchBar } from "../../components/common";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem, AppSelect } from "../../components/ui/select";
import { formatDocSize, getDocBadgeMeta, isImageFile, isPreviewableDocument, openDocumentPreview } from "../../lib/docPreview";

export const CARD_COLORS = ["#FF5364", "#F59E0B", "#EAB308", "#22C55E", "#0EA5A4", "#2F7DE1", "#8B5CF6", "#EC4899", "#64748B"];
export const inp = "h-10 w-full rounded-xl border border-border bg-surface2/75 px-3.5 text-sm outline-none";

export function getPendingAssigneeIdSet(taskOrList) {
  const list = Array.isArray(taskOrList)
    ? taskOrList
    : Array.isArray(taskOrList?.pending_assignees)
    ? taskOrList.pending_assignees
    : [];
  const set = new Set();
  for (const p of list) {
    if (p && p.status === "pending" && p.user_id) {
      set.add(String(p.user_id));
    }
  }
  return set;
}

export function UserSelect({ value, onChange, placeholder, testid, ids, pendingIds = [], emptyMessage, className }) {
  const { users, t: tr } = useApp();
  const resolvedPlaceholder = placeholder ?? tr("table_unassigned", "Belum Ditugaskan");
  const resolvedEmptyMessage = emptyMessage ?? tr("task_field_no_div_members", "Belum ada anggota divisi");
  const humanUsers = (users || []).filter(
    (u) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"
  );
  const hasScopedArray = Array.isArray(ids);
  const list = hasScopedArray
    ? humanUsers.filter((u) => ids.includes(u.user_id))
    : humanUsers;
  const legacySelectedUser =
    hasScopedArray && value && !ids.includes(value)
      ? humanUsers.find((u) => u.user_id === value)
      : null;
  const pendingSet = new Set((Array.isArray(pendingIds) ? pendingIds : []).filter(Boolean).map(String));
  const isValuePending = Boolean(value && pendingSet.has(String(value)));

  return (
    <AppSelect
      value={value || ""}
      onChange={(e) => onChange(e.target.value || null)}
      className={`${className || inp} ${isValuePending ? "text-amber-600 dark:text-amber-400 border-amber-300/80 dark:border-amber-700/70" : ""}`}
      title={isValuePending ? "Menunggu konfirmasi penugasan via DM" : undefined}
      data-testid={testid}
    >
      <option value="">{resolvedPlaceholder}</option>
      {legacySelectedUser && (
        <option value={legacySelectedUser.user_id}>
          {legacySelectedUser.name} · {tr("task_field_out_of_div", "Luar Divisi")}
        </option>
      )}
      {list.length === 0 ? (
        <option value="" disabled>
          {resolvedEmptyMessage}
        </option>
      ) : (
        list.map((u) => (
          <option key={u.user_id} value={u.user_id}>
            {u.name}{pendingSet.has(String(u.user_id)) ? " (Menunggu)" : ""}
          </option>
        ))
      )}
    </AppSelect>
  );
}

export function MultiUserSelect({
  value = [],
  onChange,
  placeholder,
  ids,
  pendingIds = [],
  scopeLabel,
  emptyMessage,
  testid
}) {
  const { users, userMap, t: tr } = useApp();
  const resolvedPlaceholder = placeholder ?? tr("task_field_pic_ph", "Pilih penanggung jawab / PIC...");
  const resolvedEmptyMessage = emptyMessage ?? tr("task_field_no_active_members", "Belum ada akun aktif di divisi ini.");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const humanUsers = (users || []).filter(
    (u) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"
  );
  const hasScopedArray = Array.isArray(ids);
  const safeList = hasScopedArray
    ? humanUsers.filter((u) => ids.includes(u.user_id))
    : humanUsers;

  const selectedIds = Array.isArray(value) ? value.filter(Boolean) : (value ? [value] : []);
  const pendingSet = new Set((Array.isArray(pendingIds) ? pendingIds : []).filter(Boolean).map(String));

  const filteredList = safeList.filter((u) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (u.name || "").toLowerCase().includes(q) ||
      (u.department || "").toLowerCase().includes(q) ||
      (u.job_title || "").toLowerCase().includes(q)
    );
  });

  const toggleUser = (uid) => {
    const next = selectedIds.includes(uid)
      ? selectedIds.filter((id) => id !== uid)
      : [...selectedIds, uid];
    onChange(next);
  };

  const removeUser = (e, uid) => {
    e.stopPropagation();
    onChange(selectedIds.filter((id) => id !== uid));
  };

  return (
    <div className="relative space-y-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[42px] w-full flex-wrap items-center gap-1.5 rounded-xl border bg-surface2 px-2.5 py-1.5 text-left text-sm transition-colors hover:border-brand/40 focus:outline-none focus:border-brand cursor-pointer"
        data-testid={testid}
      >
        {selectedIds.length > 0 ? (
          selectedIds.map((uid) => {
            const u = userMap?.[uid] || humanUsers.find((x) => x.user_id === uid);
            if (!u) return null;
            const isPending = pendingSet.has(String(uid));
            return (
              <span
                key={uid}
                title={isPending ? `${u.name} · Menunggu konfirmasi penugasan via DM` : u.name}
                data-testid={testid ? `${testid}-chip-${uid}` : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all ${
                  isPending
                    ? "border-amber-300/90 bg-amber-50/85 text-amber-600 hover:bg-amber-100/80 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-400"
                    : "border-border bg-surface text-ink shadow-2xs hover:bg-surface2/70"
                }`}
              >
                <Avatar user={u} size={18} showStatus={false} />
                <span className={`truncate max-w-[160px] leading-normal ${isPending ? "text-amber-600 dark:text-amber-400" : "text-ink"}`}>
                  {u.name}
                </span>
                {isPending && (
                  <span className="shrink-0 text-[10px] font-medium text-amber-600/85 dark:text-amber-400/85">
                    · Menunggu
                  </span>
                )}
                <span
                  onClick={(e) => removeUser(e, uid)}
                  className={`ml-0.5 rounded-full p-0.5 cursor-pointer transition-colors ${
                    isPending
                      ? "text-amber-600/75 hover:bg-amber-200/60 hover:text-amber-800 dark:text-amber-400/80 dark:hover:bg-amber-900/60"
                      : "text-sub hover:bg-surface2 hover:text-ink"
                  }`}
                  title={`${tr("task_field_remove_prefix", "Hapus")} ${u.name}`}
                >
                  <X size={12} />
                </span>
              </span>
            );
          })
        ) : (
          <span className="text-sub text-xs">{resolvedPlaceholder}</span>
        )}
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-brand px-2 py-0.5 rounded-md hover:bg-brand/10">
          <Plus size={13} /> {selectedIds.length > 0 ? tr("task_field_add_person", "Tambah orang") : tr("task_field_pick_pic", "Pilih PIC")}
        </span>
      </button>

      {scopeLabel && (
        <p className="text-[11px] font-medium text-sub px-0.5" data-testid={`${testid || "assignee"}-scope-label`}>
          {scopeLabel}
        </p>
      )}

      {/* Quick one-click colleague pills for instant assignment */}
      {safeList.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {safeList.map((u) => {
            const isSelected = selectedIds.includes(u.user_id);
            const isPending = isSelected && pendingSet.has(String(u.user_id));
            return (
              <button
                key={u.user_id}
                type="button"
                onClick={() => toggleUser(u.user_id)}
                title={isPending ? "Menunggu konfirmasi di pesan langsung" : u.name}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                  isPending
                    ? "border-amber-400/90 bg-amber-50 text-amber-600 shadow-2xs hover:bg-amber-100/75 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
                    : isSelected
                    ? "border-brand bg-brand text-white shadow-xs"
                    : "border-slate-200 dark:border-slate-700 bg-surface hover:border-brand/50 hover:bg-surface2 text-ink"
                }`}
                data-testid={`quick-assign-${u.user_id}`}
              >
                <Avatar user={u} size={16} showStatus={false} />
                <span>{u.name?.split(" ")[0] || u.name}</span>
                {isPending ? <Clock size={11} strokeWidth={2.4} /> : isSelected ? <Check size={11} strokeWidth={3} /> : null}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-surface2/50 px-3 py-2 text-xs text-sub" data-testid={`${testid || "assignee"}-empty`}>
          {resolvedEmptyMessage}
        </p>
      )}

      {open && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-surface p-2.5 shadow-xl space-y-2">
          <div className="flex items-center justify-between px-1">
            <p className="text-[11px] font-bold text-sub uppercase tracking-wider">
              {tr("task_field_pick_pic_header", "Pilih Penanggung Jawab")} · {selectedIds.length} {tr("task_field_selected_suffix", "terpilih")}
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg px-2 py-0.5 text-xs font-semibold text-brand hover:bg-brand/10 cursor-pointer"
            >
              {tr("task_field_done_btn", "Selesai")}
            </button>
          </div>
          {safeList.length > 4 && (
            <SearchBar
              value={search}
              onChange={setSearch}
              variant="subtle"
              placeholder={tr("task_field_search_member_ph", "Cari nama atau divisi...")}
            />
          )}
          <div className="max-h-52 overflow-y-auto space-y-0.5 pr-1">
            {filteredList.map((u) => {
              const on = selectedIds.includes(u.user_id);
              const isPending = on && pendingSet.has(String(u.user_id));
              return (
                <button
                  key={u.user_id}
                  type="button"
                  onClick={() => toggleUser(u.user_id)}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                    isPending
                      ? "bg-amber-50/80 font-bold text-amber-600 dark:bg-amber-950/30 dark:text-amber-400"
                      : on
                      ? "bg-surface2 font-bold text-ink"
                      : "hover:bg-surface2 text-ink"
                  }`}
                  data-testid={`user-option-${u.user_id}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar user={u} size={22} showStatus={false} />
                    <div className="truncate text-left">
                      <span className={`block truncate font-medium ${isPending ? "text-amber-600 dark:text-amber-400" : "text-ink"}`}>
                        {u.name}
                        {isPending && (
                          <span className="ml-1.5 text-[10px] font-medium opacity-85">· Menunggu</span>
                        )}
                      </span>
                      <span className="block text-[10px] text-sub">
                        {u.job_title || tr("task_field_member_fallback", "Anggota")}{u.department ? ` · ${u.department}` : ""}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      isPending
                        ? "border-amber-500 bg-amber-500 text-white"
                        : on
                        ? "border-brand bg-brand text-white"
                        : "border-slate-300 dark:border-slate-600"
                    }`}
                  >
                    {on && <Check size={11} strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
            {filteredList.length === 0 && (
              <p className="py-3 text-center text-xs text-sub">
                {safeList.length === 0 ? resolvedEmptyMessage : tr("task_field_no_match_member", "Tidak ada anggota yang cocok.")}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function PrioritySelect({ value, onChange, testid }) {
  const { t: tr } = useApp();
  const currentKey = value || "medium";
  const current = PRIORITY[currentKey] || PRIORITY.medium;
  return (
    <Select value={currentKey} onValueChange={onChange}>
      <SelectTrigger className="w-full" data-testid={testid}>
        <SelectValue>{tr(`common_priority_${currentKey}`, current.name)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {Object.entries(PRIORITY).map(([k, p]) => (
          <SelectItem key={k} value={k} data-testid={`priority-option-${k}`}>
            {tr(`common_priority_${k}`, p.name)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function StatusSelect({ value, onChange, testid, statuses: propStatuses }) {
  const { statuses: wsStatuses } = useApp();
  const source = Array.isArray(propStatuses) && propStatuses.length ? propStatuses : wsStatuses;
  const list = source && source.length ? source : [{ key: "todo", name: "To Do" }];
  const current = list.find((s) => s.key === value) || list[0];
  return (
    <Select value={value || list[0]?.key || "todo"} onValueChange={onChange}>
      <SelectTrigger className="w-full" data-testid={testid}>
        <SelectValue>{current?.name || value}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {list.map((s) => (
          <SelectItem key={s.key} value={s.key} data-testid={`status-option-${s.key}`}>
            {s.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function LabelPicker({ value = [], onChange, department = "", testid = "label-picker", error = false }) {
  const { labels, reloadLabels, t: tr } = useApp();
  const [name, setName] = useState("");
  const [color, setColor] = useState(CARD_COLORS[5]);
  const [deletingId, setDeletingId] = useState(null);

  const cleanDept = String(department || "").trim();
  const deptKey = cleanDept.toLowerCase();

  const visibleLabels = useMemo(() => {
    return (Array.isArray(labels) ? labels : []).filter((l) => {
      if (!l || l.archived) return false;
      const lblDept = String(l.department || "").trim().toLowerCase();
      if (deptKey) {
        if (lblDept) return lblDept === deptKey;
        const hiddenDepts = Array.isArray(l.hidden_departments)
          ? l.hidden_departments.map((d) => String(d || "").trim().toLowerCase())
          : [];
        return !hiddenDepts.includes(deptKey);
      }
      return !lblDept;
    });
  }, [labels, deptKey]);

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const payload = { name: trimmed, color, ...(cleanDept ? { department: cleanDept } : {}) };
      const { data } = await api.post("/labels", payload);
      await reloadLabels();
      onChange([...value, data.id]);
      setName("");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const removeLabel = async (lbl) => {
    if (!lbl?.id || deletingId) return;
    setDeletingId(lbl.id);
    try {
      const query = cleanDept ? `?department=${encodeURIComponent(cleanDept)}` : "";
      await api.delete(`/labels/${encodeURIComponent(lbl.id)}${query}`);
      if (value.includes(lbl.id)) {
        onChange(value.filter((x) => x !== lbl.id));
      }
      await reloadLabels();
      toast.success(`Label "${lbl.name}" dihapus${cleanDept ? ` untuk divisi ${cleanDept}` : ""}`);
    } catch (e) {
      toast.error(errMsg(e, "Gagal menghapus label"));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`flex min-h-[40px] w-full flex-wrap items-center justify-between gap-1.5 rounded-full border bg-surface px-3.5 py-1.5 text-left text-xs sm:text-sm shadow-xs transition-colors cursor-pointer ${
            error
              ? "border-[#FF5364] ring-2 ring-[#FF5364]/20"
              : "border-border hover:bg-surface2 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          }`}
          data-testid={testid}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {value.length ? value.map((id) => <LabelChip key={id} label={labels.find((l) => l.id === id)} small />) : <span className="text-sub font-medium">{tr("task_field_add_brand_ph", "Tambah label IP / Brand")}</span>}
          </span>
          <ChevronDown className="h-4 w-4 text-sub opacity-75 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 bg-surface p-2" align="start">
        {cleanDept && (
          <div className="mb-1.5 flex items-center justify-between border-b border-border/60 px-1.5 pb-1.5">
            <span className="text-[11px] font-bold text-sub">
              IP / Brand · <span className="text-ink">{cleanDept}</span>
            </span>
          </div>
        )}
        <div className="max-h-56 overflow-y-auto space-y-0.5">
          {visibleLabels.length > 0 ? (
            visibleLabels.map((l) => {
              const on = value.includes(l.id);
              return (
                <div key={l.id} className="group flex w-full items-center gap-1 rounded-lg hover:bg-surface2">
                  <button
                    type="button"
                    onClick={() => onChange(on ? value.filter((x) => x !== l.id) : [...value, l.id])}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1.5 text-left cursor-pointer"
                    data-testid={`label-option-${l.id}`}
                  >
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded border">{on && <Check size={12} />}</span>
                    <LabelChip label={l} small />
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === l.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeLabel(l);
                    }}
                    title={`Hapus "${l.name}"${cleanDept ? ` dari divisi ${cleanDept}` : ""}`}
                    className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sub/50 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })
          ) : (
            <p className="py-3 text-center text-xs text-sub">
              Belum ada IP / Brand{cleanDept ? ` untuk divisi ${cleanDept}` : ""}.
            </p>
          )}
        </div>
        <div className="mt-2 flex items-center gap-1 border-t pt-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                create();
              }
            }}
            placeholder={cleanDept ? `Tambah IP / Brand (${cleanDept})` : tr("task_field_new_label_ph", "Label baru")}
            className="h-8 min-w-0 flex-1 rounded-lg border bg-surface2 px-3 text-xs"
            data-testid="new-label-input"
          />
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-8 rounded" aria-label={tr("task_field_label_color_aria", "Warna label")} />
          <button type="button" onClick={create} disabled={!name.trim()} className="btn-accent h-8 px-2 text-xs disabled:opacity-40" data-testid="create-label-btn">{tr("task_field_add_btn", "Tambah")}</button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export const DEFAULT_ITEM_TYPES = [
  { name: "Feed Post", color: "#FFF2F4", text_color: "#FF5364", border_color: "#FFC7CE" },
  { name: "Reels", color: "#FFEDD5", text_color: "#C2410C", border_color: "#FED7AA" },
  { name: "Story", color: "#FEF08A", text_color: "#854D0E", border_color: "#FDE047" },
  { name: "Ads", color: "#FF5364", text_color: "#FFFFFF", border_color: "#E64152" },
  { name: "Youtube", color: "#FFF2F4", text_color: "#FF5364", border_color: "#FFC7CE" },
  { name: "Deck", color: "#2563EB", text_color: "#FFFFFF", border_color: "#1D4ED8" },
  { name: "Proposal", color: "#DDD6FE", text_color: "#4C1D95", border_color: "#C4B5FD" },
  { name: "Poster", color: "#F3E8FF", text_color: "#7E22CE", border_color: "#E9D5FF" },
  { name: "Campaign", color: "#DCFCE7", text_color: "#15803D", border_color: "#BBF7D0" },
  { name: "Research", color: "#BAE6FD", text_color: "#0369A1", border_color: "#7DD3FC" },
  { name: "Documentation", color: "#F1F5F9", text_color: "#334155", border_color: "#CBD5E1" },
  { name: "Photo Editing", color: "#CCFBF1", text_color: "#0F766E", border_color: "#99F6E4" },
  { name: "Printing", color: "#1E293B", text_color: "#FFFFFF", border_color: "#0F172A" }
];

export const DEFAULT_ITEM_TYPES_BY_DIVISION = {
  marketing: DEFAULT_ITEM_TYPES,
  legal: [
    { name: "NDA", color: "#EDE9FE", text_color: "#5B21B6", border_color: "#DDD6FE" },
    { name: "PKS", color: "#DBEAFE", text_color: "#1D4ED8", border_color: "#BFDBFE" },
    { name: "Review Kontrak", color: "#FEF3C7", text_color: "#B45309", border_color: "#FDE68A" },
    { name: "Addendum", color: "#E0E7FF", text_color: "#4338CA", border_color: "#C7D2FE" },
    { name: "Legalitas & Perizinan", color: "#DCFCE7", text_color: "#15803D", border_color: "#BBF7D0" },
    { name: "Surat Kuasa / Somasi", color: "#FFE4E6", text_color: "#BE123C", border_color: "#FECDD3" },
    { name: "Legal Opinion", color: "#CCFBF1", text_color: "#0F766E", border_color: "#99F6E4" },
    { name: "Dokumen Compliance", color: "#F1F5F9", text_color: "#334155", border_color: "#CBD5E1" }
  ],
  finance: [
    { name: "Invoice & Penagihan", color: "#DCFCE7", text_color: "#15803D", border_color: "#BBF7D0" },
    { name: "Pembayaran Vendor", color: "#FFEDD5", text_color: "#C2410C", border_color: "#FED7AA" },
    { name: "Reimbursement", color: "#FEF3C7", text_color: "#B45309", border_color: "#FDE68A" },
    { name: "Pajak & Faktur", color: "#FFE4E6", text_color: "#BE123C", border_color: "#FECDD3" },
    { name: "Laporan Keuangan", color: "#DBEAFE", text_color: "#1D4ED8", border_color: "#BFDBFE" },
    { name: "Rekonsiliasi Bank", color: "#CCFBF1", text_color: "#0F766E", border_color: "#99F6E4" },
    { name: "Budgeting & Cashflow", color: "#F3E8FF", text_color: "#7E22CE", border_color: "#E9D5FF" },
    { name: "Audit & Verifikasi", color: "#F1F5F9", text_color: "#334155", border_color: "#CBD5E1" }
  ],
  sales: [
    { name: "Prospek / Lead", color: "#DBEAFE", text_color: "#1D4ED8", border_color: "#BFDBFE" },
    { name: "Follow-Up Klien", color: "#FEF3C7", text_color: "#B45309", border_color: "#FDE68A" },
    { name: "Proposal & Penawaran", color: "#DDD6FE", text_color: "#4C1D95", border_color: "#C4B5FD" },
    { name: "Presentasi / Demo", color: "#FFEDD5", text_color: "#C2410C", border_color: "#FED7AA" },
    { name: "Negosiasi & Closing", color: "#DCFCE7", text_color: "#15803D", border_color: "#BBF7D0" },
    { name: "Onboarding Klien", color: "#CCFBF1", text_color: "#0F766E", border_color: "#99F6E4" },
    { name: "Account Management", color: "#E0F2FE", text_color: "#0369A1", border_color: "#BAE6FD" },
    { name: "Renewal / Upsell", color: "#FFE4E6", text_color: "#BE123C", border_color: "#FECDD3" }
  ]
};

export function resolveDivisionItemTypePresetKey(department = "") {
  const key = String(department || "").trim().toLowerCase();
  if (!key) return null;
  if (/(legal|hukum|compliance)/.test(key)) return "legal";
  if (/(finance|keuangan|accounting|akuntansi|tax|pajak)/.test(key)) return "finance";
  if (/(sales|commercial|bizdev|business dev|penjualan|\bbd\b)/.test(key)) return "sales";
  if (/(marketing|creative|brand|social|sosmed|content|konten|media)/.test(key)) return "marketing";
  return null;
}

export function getDefaultItemTypesForDivision(department = "") {
  const presetKey = resolveDivisionItemTypePresetKey(department);
  if (presetKey && DEFAULT_ITEM_TYPES_BY_DIVISION[presetKey]) {
    return DEFAULT_ITEM_TYPES_BY_DIVISION[presetKey];
  }
  return DEFAULT_ITEM_TYPES;
}

const ALL_DEFAULT_ITEM_TYPES = [
  ...DEFAULT_ITEM_TYPES,
  ...DEFAULT_ITEM_TYPES_BY_DIVISION.legal,
  ...DEFAULT_ITEM_TYPES_BY_DIVISION.finance,
  ...DEFAULT_ITEM_TYPES_BY_DIVISION.sales,
];

export const isDarkHex = (hex) => {
  if (!hex || typeof hex !== "string") return false;
  const c = hex.replace("#", "");
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.55;
};

export function getItemMeta(name, customList = []) {
  if (!name) return null;
  const nameNorm = String(name).trim().toLowerCase();
  const fromWs = (customList || []).find((i) => i?.name?.toLowerCase() === nameNorm);
  if (fromWs) {
    const bg = fromWs.color || "#E2E8F0";
    const isDark = isDarkHex(bg);
    return {
      name: fromWs.name,
      color: bg,
      text_color: fromWs.text_color || (isDark ? "#FFFFFF" : "#1E293B"),
      border_color: fromWs.border_color || (isDark ? bg : `${bg}`)
    };
  }
  const fromDefault = ALL_DEFAULT_ITEM_TYPES.find((i) => i.name.toLowerCase() === nameNorm);
  if (fromDefault) return fromDefault;
  return { name, color: "#E2E8F0", text_color: "#1E293B", border_color: "#CBD5E1" };
}

export const itemStyle = (c) => {
  if (!c) return { backgroundColor: "#E2E8F0", color: "#1E293B", borderColor: "#CBD5E1" };
  if (typeof c === "object") {
    const bg = c.color || "#E2E8F0";
    const isDark = isDarkHex(bg);
    const text = c.text_color || (isDark ? "#FFFFFF" : "#1E293B");
    const border = c.border_color || (isDark ? bg : `${bg}`);
    return { backgroundColor: bg, color: text, borderColor: border };
  }
  const isDark = isDarkHex(c);
  return {
    backgroundColor: c,
    color: isDark ? "#FFFFFF" : "#1E293B",
    borderColor: isDark ? c : `${c}90`
  };
};

export function getItemTypesForDivision(ws, department = "") {
  const deptKey = String(department || "").trim().toLowerCase();
  if (deptKey && ws?.item_types_by_division && Array.isArray(ws.item_types_by_division[deptKey])) {
    return ws.item_types_by_division[deptKey];
  }
  const presetKey = resolveDivisionItemTypePresetKey(deptKey);
  if (presetKey && presetKey !== "marketing" && DEFAULT_ITEM_TYPES_BY_DIVISION[presetKey]) {
    return DEFAULT_ITEM_TYPES_BY_DIVISION[presetKey];
  }
  const hasConfiguredGlobal =
    Array.isArray(ws?.item_types) && (ws.item_types.length > 0 || ws?.item_types_configured);
  return hasConfiguredGlobal ? ws.item_types : DEFAULT_ITEM_TYPES;
}

export function ItemChip({ name, department = "", small, className = "" }) {
  const { ws } = useApp();
  if (!name) return null;
  const divList = getItemTypesForDivision(ws, department);
  const allDivCustom = ws?.item_types_by_division && typeof ws.item_types_by_division === "object"
    ? Object.values(ws.item_types_by_division).flat().filter(Boolean)
    : [];
  const allFallback = [...divList, ...allDivCustom, ...(Array.isArray(ws?.item_types) ? ws.item_types : [])];
  const meta = getItemMeta(name, allFallback);
  const style = itemStyle(meta);
  return (
    <span
      className={`inline-flex max-w-full items-center truncate whitespace-nowrap rounded-full font-semibold border transition-all leading-normal ${
        small ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
      } ${className}`}
      style={style}
      data-testid="item-chip"
    >
      {meta?.name || name}
    </span>
  );
}

export function ItemPicker({ value, onChange, department = "", testid = "item-picker", trigger, defaultOpen = false, error = false }) {
  const { ws, reloadWs, setSession, t: tr } = useApp();
  const [open, setOpen] = useState(defaultOpen);
  const [q, setQ] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customColor, setCustomColor] = useState("#2563EB");
  const [confirmDeleteName, setConfirmDeleteName] = useState(null);
  const [deletingName, setDeletingName] = useState(null);

  const cleanDept = String(department || "").trim();
  const deptKey = cleanDept.toLowerCase();

  // Authoritative per-division item_types when configured, fallback to global workspace item_types / DEFAULT_ITEM_TYPES
  const sourceList = getItemTypesForDivision(ws, cleanDept);
  const combinedMap = new Map();
  sourceList.forEach((item) => item?.name && combinedMap.set(item.name.toLowerCase(), item));
  const all = Array.from(combinedMap.values());

  const list = all.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
  const exact = all.find((i) => i.name.toLowerCase() === q.trim().toLowerCase());

  const pick = (n) => {
    onChange(n);
    setOpen(false);
    setQ("");
    setShowAddForm(false);
    setConfirmDeleteName(null);
  };

  const createItem = async (nameToCreate, colorToUse) => {
    const finalName = (nameToCreate || "").trim();
    if (!finalName) return;
    const finalColor = colorToUse || customColor || "#2563EB";
    const isDark = isDarkHex(finalColor);
    const payload = {
      name: finalName,
      color: finalColor,
      text_color: isDark ? "#FFFFFF" : "#1E293B",
      border_color: isDark ? finalColor : undefined,
      ...(cleanDept ? { department: cleanDept } : {}),
    };
    try {
      const { data } = await api.post("/item-types", payload);
      if (setSession && data?.item_types_by_division && deptKey) {
        setSession((prev) =>
          prev
            ? {
                ...prev,
                workspace: {
                  ...(prev.workspace || {}),
                  item_types_by_division: data.item_types_by_division,
                },
              }
            : prev
        );
      }
      await reloadWs();
      toast.success(
        `${tr("task_field_item_added_prefix", "Item")} "${finalName}" ${tr("task_field_item_added_suffix", "berhasil ditambahkan!")}${cleanDept ? ` (${cleanDept})` : ""}`
      );
      pick(finalName);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const deleteItem = async (nameToDelete) => {
    const targetName = String(nameToDelete || "").trim();
    if (!targetName || deletingName) return;
    setDeletingName(targetName);
    try {
      const query = cleanDept ? `?department=${encodeURIComponent(cleanDept)}` : "";
      const { data } = await api.delete(`/item-types/${encodeURIComponent(targetName)}${query}`);
      const nextTypes = Array.isArray(data?.item_types)
        ? data.item_types
        : all.filter((x) => x.name.toLowerCase() !== targetName.toLowerCase());
      if (setSession) {
        setSession((prev) => {
          if (!prev) return prev;
          if (deptKey) {
            return {
              ...prev,
              workspace: {
                ...(prev.workspace || {}),
                item_types_by_division: data?.item_types_by_division || {
                  ...(prev.workspace?.item_types_by_division || {}),
                  [deptKey]: nextTypes,
                },
              },
            };
          }
          return {
            ...prev,
            workspace: {
              ...(prev.workspace || {}),
              item_types: nextTypes,
              item_types_configured: true,
            },
          };
        });
      }
      if (value && value.toLowerCase() === targetName.toLowerCase()) {
        onChange(null);
      }
      setConfirmDeleteName(null);
      toast.success(`Jenis item "${targetName}" dihapus${cleanDept ? ` untuk divisi ${cleanDept}` : ""}`);
      reloadWs().catch(() => {});
    } catch (e) {
      toast.error(errMsg(e, "Gagal menghapus jenis item"));
    } finally {
      setDeletingName(null);
    }
  };

  const onKey = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (exact) {
      pick(exact.name);
    } else if (q.trim()) {
      createItem(q.trim(), customColor);
    } else if (list[0]) {
      pick(list[0].name);
    }
  };

  const PRESET_NEW_COLORS = [
    { bg: "#FFE4E6", name: "Rose" },
    { bg: "#FFEDD5", name: "Orange" },
    { bg: "#FEF08A", name: "Yellow" },
    { bg: "#DCFCE7", name: "Green" },
    { bg: "#BAE6FD", name: "Sky" },
    { bg: "#CCFBF1", name: "Teal" },
    { bg: "#F3E8FF", name: "Purple" },
    { bg: "#2563EB", name: "Blue" },
    { bg: "#DDD6FE", name: "Lavender" },
    { bg: "#581C87", name: "Dark Purple" },
    { bg: "#047857", name: "Emerald" },
    { bg: "#78350F", name: "Brown" },
    { bg: "#6B21A8", name: "Plum" },
    { bg: "#E2E8F0", name: "Gray" }
  ];

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setConfirmDeleteName(null);
      }}
    >
      <PopoverTrigger asChild>
        {trigger || (
          <button
            type="button"
            className={`inline-flex h-10 w-full items-center justify-between gap-2 rounded-full border bg-surface px-3.5 text-left text-xs sm:text-sm font-semibold text-ink shadow-xs cursor-pointer transition-colors ${
              error
                ? "border-[#FF5364] ring-2 ring-[#FF5364]/20"
                : "border-border hover:bg-surface2 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
            }`}
            data-testid={testid}
          >
            <span className="min-w-0 flex-1 truncate">
              {value ? <ItemChip name={value} department={cleanDept} /> : <span className="text-sub text-xs font-medium">{tr("task_field_item_ph", "Pilih jenis item...")}</span>}
            </span>
            <ChevronDown className="h-4 w-4 text-sub opacity-75 shrink-0" />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3" align="start">
        {cleanDept && (
          <div className="mb-2 flex items-center justify-between px-0.5">
            <span className="text-[11px] font-bold text-sub">
              Jenis Item · <span className="text-ink">{cleanDept}</span>
            </span>
          </div>
        )}
        {/* Search header */}
        <div className="relative">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder={tr("task_field_item_search_ph", "Cari atau ketik item baru...")}
            className="h-9 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none transition-colors focus:border-brand"
            data-testid={`${testid}-search`}
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sub hover:text-ink cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* List of items */}
        <div className="mt-2.5 max-h-56 space-y-1 overflow-y-auto pr-1">
          {list.length > 0 ? (
            list.map((i) => {
              const isSelected = value === i.name;
              const isConfirming = confirmDeleteName === i.name;
              const isDeleting = deletingName === i.name;
              const slugTestId = i.name.replace(/\s/g, "-");
              return (
                <div
                  key={i.name}
                  className={`group flex w-full items-center justify-between gap-1.5 rounded-xl p-1 transition-colors ${
                    isSelected ? "bg-brand/10" : "hover:bg-surface2"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => pick(i.name)}
                    className={`flex min-w-0 flex-1 items-center justify-between rounded-lg px-1 py-0.5 text-left cursor-pointer ${
                      isSelected ? "font-bold" : ""
                    }`}
                    data-testid={`${testid}-option-${slugTestId}`}
                  >
                    <ItemChip name={i.name} department={cleanDept} />
                    {isSelected && !isConfirming && (
                      <Check size={14} className="text-brand shrink-0 ml-1.5" strokeWidth={2.5} />
                    )}
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1 shrink-0 pr-0.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteItem(i.name);
                        }}
                        className="btn-accent h-7 bg-[#FF5364] hover:bg-[#e64454] px-2.5 text-[11px] font-bold text-white disabled:opacity-50 whitespace-nowrap"
                        data-testid={`${testid}-confirm-delete-${slugTestId}`}
                      >
                        {isDeleting ? "..." : "Hapus"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteName(null);
                        }}
                        className="btn-ghost h-7 px-2.5 text-[11px] font-semibold whitespace-nowrap"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteName(i.name);
                      }}
                      title={`Hapus jenis item "${i.name}"`}
                      aria-label={`Hapus jenis item ${i.name}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--btn-radius)] text-sub/55 hover:bg-[#FF5364]/10 hover:text-[#FF5364] transition-colors cursor-pointer"
                      data-testid={`${testid}-delete-${slugTestId}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              );
            })
          ) : (
            <p className="py-2 text-center text-xs text-sub">{tr("task_field_no_match_item", "Tidak ada item yang cocok.")}</p>
          )}
        </div>

        {/* Quick add if search text doesn't match */}
        {q.trim() && !exact && (
          <button
            type="button"
            onClick={() => createItem(q.trim(), customColor)}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand/50 bg-brand/5 p-2 text-xs font-semibold text-brand hover:bg-brand/10 transition-colors cursor-pointer"
            data-testid={`${testid}-create-quick`}
          >
            <Plus size={13} /> {tr("task_field_add_btn", "Tambah")} "{q.trim()}"
          </button>
        )}

        {/* Collapsible custom item creator */}
        <div className="mt-2.5 border-t border-slate-100 dark:border-slate-800 pt-2">
          {!showAddForm ? (
            <button
              type="button"
              onClick={() => {
                setShowAddForm(true);
                if (q.trim() && !exact) setCustomName(q.trim());
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs font-semibold text-sub hover:bg-surface2 hover:text-brand transition-colors cursor-pointer"
              data-testid={`${testid}-toggle-add-form`}
            >
              <span className="flex items-center gap-1.5">
                <Palette size={13} /> {tr("task_field_create_custom_item", "Buat Item Baru Kustom")}
              </span>
              <Plus size={13} />
            </button>
          ) : (
            <div className="space-y-2 rounded-xl bg-surface2/60 p-2.5 border border-slate-200/60 dark:border-slate-700/60">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-sub uppercase tracking-wider">{tr("task_field_add_new_item_hdr", "Tambah Item Baru")}</span>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-sub hover:text-ink text-xs cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>

              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={tr("task_field_custom_item_name_ph", "Nama item baru, mis. Newsletter")}
                className="h-8 w-full rounded-lg border bg-surface px-2.5 text-xs outline-none focus:border-brand"
                data-testid={`${testid}-custom-name`}
              />

              {/* Color swatches */}
              <div>
                <p className="mb-1 text-[10px] font-semibold text-sub">{tr("task_field_pick_color_label", "Pilih Warna:")}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRESET_NEW_COLORS.map((p) => {
                    const isSelected = customColor.toLowerCase() === p.bg.toLowerCase();
                    return (
                      <button
                        key={p.bg}
                        type="button"
                        onClick={() => setCustomColor(p.bg)}
                        className={`h-5 w-5 rounded-full border border-black/10 transition-transform cursor-pointer ${
                          isSelected ? "scale-115 ring-2 ring-brand ring-offset-1" : "hover:scale-105"
                        }`}
                        style={{ backgroundColor: p.bg }}
                        title={p.name}
                      />
                    );
                  })}
                  <label className="relative flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-dashed border-slate-400 bg-white dark:bg-slate-800 text-[10px] text-sub" title={tr("task_field_pick_custom_color", "Pilih warna kustom")}>
                    +
                    <input
                      type="color"
                      value={customColor}
                      onChange={(e) => setCustomColor(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Live Preview */}
              {customName.trim() && (
                <div className="pt-1">
                  <span className="text-[10px] text-sub block mb-1">{tr("task_field_preview_label", "Preview:")}</span>
                  <span
                    className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold border shadow-xs"
                    style={{
                      backgroundColor: customColor,
                      color: isDarkHex(customColor) ? "#FFFFFF" : "#1E293B",
                      borderColor: isDarkHex(customColor) ? customColor : `${customColor}`
                    }}
                  >
                    {customName.trim()}
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={!customName.trim()}
                onClick={() => createItem(customName.trim(), customColor)}
                className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
                data-testid={`${testid}-submit-custom`}
              >
                <Plus size={13} /> {tr("task_field_add_and_pick_btn", "Tambah & Pilih")}
              </button>
            </div>
          )}
        </div>

        {/* Clear selection */}
        {value && (
          <button
            type="button"
            onClick={() => pick(null)}
            className="mt-2 w-full rounded-xl py-1.5 text-center text-xs font-medium text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
            data-testid={`${testid}-clear`}
          >
            {tr("task_field_clear_item_btn", "Kosongkan Pilihan Item")}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function ColorPicker({ value, onChange, style, onStyle }) {
  const { t: tr } = useApp();
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="card-color-picker">
      {CARD_COLORS.map((c) => (
        <button
          type="button"
          key={c}
          onClick={() => onChange(c)}
          className={`h-7 w-7 rounded-full transition-transform cursor-pointer ${
            value === c ? "ring-2 ring-offset-2 ring-[var(--c-text)] scale-110" : "hover:scale-105"
          }`}
          style={{ background: c }}
          aria-label={`${tr("task_field_color_aria", "Warna")} ${c}`}
          data-testid={`card-color-${c.slice(1)}`}
        />
      ))}
      <input
        type="color"
        value={value || "#FF5364"}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-7 rounded cursor-pointer border-0 p-0 bg-transparent"
        aria-label={tr("task_field_custom_color_aria", "Warna kustom")}
      />
      <button
        type="button"
        onClick={() => onChange(null)}
        className="text-xs font-semibold text-sub hover:text-ink px-1 cursor-pointer"
        data-testid="card-color-reset"
      >
        {tr("task_field_reset_btn", "Reset")}
      </button>

      {onStyle && (
        <div className="w-36 ml-1">
          <Select value={style || "accent"} onValueChange={onStyle}>
            <SelectTrigger className="h-9 w-full text-xs" data-testid="card-style-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="accent">{tr("task_field_style_accent", "Garis aksen")}</SelectItem>
              <SelectItem value="tint">{tr("task_field_style_tint", "Latar lembut")}</SelectItem>
              <SelectItem value="badge">{tr("task_field_style_badge", "Badge saja")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}

export function AttachmentList({ items = [], onRemove }) {
  const { t: tr } = useApp();
  const [downloadingKey, setDownloadingKey] = useState(null);
  const [lightboxImg, setLightboxImg] = useState(null);

  const handleDownloadClick = async (attObj, itemKey, e) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    if (downloadingKey === itemKey) return;
    setDownloadingKey(itemKey);
    try {
      await downloadAttachment(attObj);
    } catch (err) {
      toast.error(err?.message || tr("task_att_download_err", "Gagal mengunduh file lampiran."));
    } finally {
      setDownloadingKey((curr) => (curr === itemKey ? null : curr));
    }
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {(Array.isArray(items) ? items : []).map((rawAtt, idx) => {
          const a = typeof rawAtt === "string" ? { url: rawAtt, name: rawAtt.split("/").pop() || "Lampiran" } : rawAtt;
          if (!a || typeof a !== "object") return null;
          const fileId = extractAttachmentFileId(a);
          const safeUrl = resolveAttachmentSafeUrl(a);
          const itemKey = String(fileId || safeUrl || a.key || idx);
          const normalizedAtt = {
            ...a,
            ...(fileId ? { id: fileId } : {}),
            ...(safeUrl ? { url: safeUrl } : {}),
            name: a.name || a.filename || a.original_name || (fileId ? `lampiran-${fileId}` : "Lampiran"),
          };
          const isImg = Boolean((fileId || safeUrl) && isImageFile(normalizedAtt));
          const isDownloading = downloadingKey === itemKey;
          const hasSource = Boolean(!a.uploading && (fileId || safeUrl));

          if (isImg) {
            return (
              <div
                key={itemKey}
                className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border bg-surface2"
                title={normalizedAtt.name}
              >
                <button
                  type="button"
                  onClick={() => setLightboxImg({ id: fileId || undefined, url: safeUrl, name: normalizedAtt.name })}
                  className="block h-full w-full cursor-zoom-in"
                  data-testid={`attachment-${fileId || idx}`}
                >
                  <img src={safeUrl} alt={normalizedAtt.name} className="h-full w-full object-cover" />
                </button>
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={(e) => handleDownloadClick(normalizedAtt, itemKey, e)}
                  className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-xs backdrop-blur-[2px] transition hover:bg-brand disabled:opacity-60 cursor-pointer"
                  title={tr("task_field_download_att_aria", "Unduh lampiran")}
                  aria-label={tr("task_field_download_att_aria", "Unduh lampiran")}
                  data-testid={`download-attachment-${fileId || idx}`}
                >
                  {isDownloading ? <Loader2 size={10} className="animate-spin" /> : <Download size={10} />}
                </button>
                {onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(rawAtt)}
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-xs backdrop-blur-[2px] transition hover:bg-rose-600 cursor-pointer"
                    aria-label={tr("task_field_remove_att_aria", "Hapus lampiran")}
                    data-testid={`remove-attachment-${fileId || idx}`}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          }

          const badge = getDocBadgeMeta(normalizedAtt);
          const sizeStr = formatDocSize(a.size);
          const canPreview = hasSource && isPreviewableDocument(normalizedAtt);
          return (
            <div
              key={itemKey}
              className="flex h-14 items-center gap-1.5 rounded-xl border bg-surface2 px-2.5 text-xs hover:border-brand/40 transition-colors"
            >
              <button
                type="button"
                disabled={!hasSource || isDownloading}
                onClick={() => {
                  if (!hasSource) return;
                  if (canPreview) {
                    openDocumentPreview(normalizedAtt);
                  } else {
                    void handleDownloadClick(normalizedAtt, itemKey);
                  }
                }}
                className="flex min-w-0 items-center gap-2 text-left cursor-pointer disabled:cursor-default disabled:opacity-60"
                title={canPreview ? `Pratinjau ${normalizedAtt.name}` : `Unduh ${normalizedAtt.name}`}
                data-testid={`attachment-${fileId || idx}`}
              >
                <span className={`inline-flex items-center justify-center rounded-md border px-1.5 py-0.5 text-[9.5px] font-extrabold shrink-0 ${badge.badgeClass}`}>
                  {badge.label}
                </span>
                <div className="min-w-0">
                  <span className="block max-w-[140px] truncate font-medium text-ink">
                    {a.uploading ? tr("task_field_uploading", "Mengunggah…") : normalizedAtt.name}
                  </span>
                  {sizeStr && (
                    <span className="block text-[10px] text-sub tabular-nums">{sizeStr}</span>
                  )}
                </div>
              </button>
              {hasSource && (
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={(e) => handleDownloadClick(normalizedAtt, itemKey, e)}
                  className="ml-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sub transition hover:bg-surface hover:text-brand disabled:opacity-60 cursor-pointer"
                  title={tr("task_field_download_att_aria", "Unduh lampiran")}
                  aria-label={tr("task_field_download_att_aria", "Unduh lampiran")}
                  data-testid={`download-attachment-${fileId || idx}`}
                >
                  {isDownloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                </button>
              )}
              {onRemove && (
                <button
                  type="button"
                  onClick={() => onRemove(rawAtt)}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink/10 text-ink transition hover:bg-rose-500 hover:text-white cursor-pointer"
                  aria-label={tr("task_field_remove_att_aria", "Hapus lampiran")}
                  data-testid={`remove-attachment-${fileId || idx}`}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <ImageLightbox image={lightboxImg} onClose={() => setLightboxImg(null)} />
    </>
  );
}

export function useUploader(setList) {
  const { t: tr } = useApp();
  const ref = useRef(null);
  const pick = () => ref.current.click();
  const input = <input ref={ref} type="file" multiple hidden onChange={async (e) => {
    const files = Array.from(e.target.files); e.target.value = "";
    for (const f of files) {
      if (f.size > 10 * 1024 * 1024) { toast.error(`${tr("task_field_file_too_big_prefix", "Ukuran")} ${f.name} ${tr("task_field_file_too_big_suffix", "melebihi 10 MB")}`); continue; }
      try { const up = await uploadFile(f); setList((x) => [...x, up]); } catch (er) { toast.error(errMsg(er)); }
    }
  }} data-testid="task-attachment-input" />;
  return { pick, input };
}

export function ListEditor({ items, onChange, placeholder, field = "text", testid }) {
  const { t: tr } = useApp();
  const [t, setT] = useState("");
  return (
    <div data-testid={testid}>
      {items.map((it, idx) => (
        <div key={it.id || idx} className="flex items-center gap-2 py-1">
          <input type="checkbox" checked={!!it.done} onChange={() => onChange(items.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)))} className="h-4 w-4 accent-[var(--c-accent)]" />
          <span className={`flex-1 text-sm ${it.done ? "line-through text-sub" : ""}`}>{it[field]}</span>
          <button type="button" onClick={() => onChange(items.filter((x) => x.id !== it.id))} className="text-sub" aria-label={tr("task_field_list_remove_aria", "Hapus item")}><X size={13} /></button>
        </div>
      ))}
      <div className="mt-1 flex gap-1"><input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (t.trim()) { onChange([...items, { id: `i${Date.now()}`, [field]: t.trim(), done: false }]); setT(""); } } }} placeholder={placeholder} className="h-9 flex-1 rounded-lg border bg-surface2 px-3 text-sm" />
        <button type="button" onClick={() => { if (t.trim()) { onChange([...items, { id: `i${Date.now()}`, [field]: t.trim(), done: false }]); setT(""); } }} className="flex h-9 w-9 items-center justify-center rounded-lg border" aria-label={tr("task_field_list_add_aria", "Tambah item")}><Plus size={14} /></button></div>
    </div>
  );
}
