import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Columns3, ArrowUp, ArrowDown, Eye, EyeOff, Plus, ArrowUpDown, Pencil, Maximize2, Link2, Layers, LayoutList, Calendar, Check, ExternalLink, Copy, CheckSquare, Square, Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { PRIORITY, fmtDate, Avatar, AvatarStack, AccentButton, GhostButton, getTaskCompliance, getTaskComplianceDetail } from "../../components/common";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../../components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../../components/ui/dialog";
import { playSound } from "../../lib/sound";
import { recordDeletedTaskIds } from "../../lib/persistentMirror";
import { TaskCard } from "./Board";
import { ItemPicker, ItemChip, getItemMeta, getItemTypesForDivision, itemStyle, getPendingAssigneeIdSet } from "./fields";
import { getBoardAssigneeScope } from "./boardScope";
import { resolveMode } from "../../lib/theme";

const COLLATOR_ID = new Intl.Collator("id", { sensitivity: "base", numeric: true });

const MONTH_OPTIONS = [
  ["01", "Januari"], ["02", "Februari"], ["03", "Maret"], ["04", "April"],
  ["05", "Mei"], ["06", "Juni"], ["07", "Juli"], ["08", "Agustus"],
  ["09", "September"], ["10", "Oktober"], ["11", "November"], ["12", "Desember"]
];

export const COLS = [
  ["requestor_id", "Requestor", 11],
  ["assignee_id", "Assignee", 12],
  ["label_ids", "Brand", 11],
  ["item_type", "Jenis Item", 14],
  ["title", "Judul Tugas", 22],
  ["priority", "Prioritas", 9],
  ["link_url", "Preview", 11],
  ["status", "Status", 11],
  ["number", "ID", 5],
  ["completed_at", "Selesai", 9],
  ["updated_at", "Diperbarui", 9]
];
export const DEFAULT_HIDDEN = ["number", "completed_at", "updated_at"];
const ci = "h-7 w-full min-w-0 rounded-md bg-transparent px-1.5 text-xs outline-none hover:bg-surface2 focus:bg-surface focus:border focus:border-brand";

function getReqIds(taskItem) {
  if (!taskItem) return [];
  if (Array.isArray(taskItem.requestor_ids) && taskItem.requestor_ids.length) return taskItem.requestor_ids.filter(Boolean);
  if (taskItem.requestor_id) return [taskItem.requestor_id];
  if (taskItem.created_by) return [taskItem.created_by];
  return [];
}

function getAssigneeIds(taskItem) {
  if (!taskItem) return [];
  if (Array.isArray(taskItem.assignee_ids) && taskItem.assignee_ids.length) return taskItem.assignee_ids.filter(Boolean);
  if (taskItem.assignee_id) return [taskItem.assignee_id];
  return [];
}

function getEffectiveCheckpointAssignees(cp, taskItem) {
  if (!cp) return getAssigneeIds(taskItem);
  if (cp.assignee_id) return [cp.assignee_id];
  if (cp.unassigned) return [];
  return getAssigneeIds(taskItem);
}

function getCheckpointCompliance(cp, taskItem) {
  if (!cp) return getTaskCompliance(taskItem);
  const effectiveDeadline = cp.deadline || taskItem?.deadline || null;
  if (cp.done) {
    if (!effectiveDeadline) return "On time";
    const finishedAt = new Date(cp.done_at || taskItem?.completed_at || taskItem?.updated_at || Date.now());
    const dl = new Date(effectiveDeadline);
    if (cp.deadline && /^\d{4}-\d{2}-\d{2}$/.test(String(cp.deadline))) {
      dl.setHours(23, 59, 59, 999);
    }
    return finishedAt > dl ? "Overdue" : "On time";
  }
  if (!effectiveDeadline) return "In Progress";
  const now = new Date();
  const dl = new Date(effectiveDeadline);
  if (cp.deadline && /^\d{4}-\d{2}-\d{2}$/.test(String(cp.deadline))) {
    dl.setHours(23, 59, 59, 999);
  }
  return now > dl ? "Overdue" : "In Progress";
}

function getCheckpointComplianceDetail(cp, taskItem) {
  if (!cp) return getTaskComplianceDetail(taskItem);
  const effectiveDeadline = cp.deadline || taskItem?.deadline || null;
  if (cp.done) {
    if (!effectiveDeadline) return `Tahap "${cp.title}" selesai tepat waktu`;
    const finishedAt = new Date(cp.done_at || taskItem?.completed_at || taskItem?.updated_at || Date.now());
    const dl = new Date(effectiveDeadline);
    if (cp.deadline && /^\d{4}-\d{2}-\d{2}$/.test(String(cp.deadline))) {
      dl.setHours(23, 59, 59, 999);
    }
    return finishedAt > dl
      ? `Tahap "${cp.title}" selesai melewati deadline`
      : `Tahap "${cp.title}" selesai tepat waktu`;
  }
  if (!effectiveDeadline) return `Tahap "${cp.title}" sedang dikerjakan`;
  const now = new Date();
  const dl = new Date(effectiveDeadline);
  if (cp.deadline && /^\d{4}-\d{2}-\d{2}$/.test(String(cp.deadline))) {
    dl.setHours(23, 59, 59, 999);
  }
  return now > dl
    ? `Tahap "${cp.title}" melewati deadline`
    : `Tahap "${cp.title}" sedang dikerjakan dalam tenggat waktu`;
}

function LazyPopover({
  triggerClassName,
  triggerStyle,
  triggerTitle,
  triggerTestId,
  triggerChildren,
  contentClassName,
  align = "start",
  renderContent
}) {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);

  if (!mounted) {
    return (
      <button
        type="button"
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
        className={triggerClassName}
        style={triggerStyle}
        title={triggerTitle}
        data-testid={triggerTestId}
      >
        {triggerChildren}
      </button>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={triggerClassName}
          style={triggerStyle}
          title={triggerTitle}
          data-testid={triggerTestId}
        >
          {triggerChildren}
        </button>
      </PopoverTrigger>
      {open && (
        <PopoverContent className={contentClassName} align={align}>
          {renderContent(() => setOpen(false))}
        </PopoverContent>
      )}
    </Popover>
  );
}

function LazyItemPickerCell({ value, onChange, department = "", testid, itemMeta, itemBtnStyle }) {
  const [mounted, setMounted] = useState(false);
  const triggerClass = `flex h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-full px-2.5 text-xs font-semibold cursor-pointer outline-none focus:outline-none transition-colors duration-100 hover:opacity-90 border ${
    itemMeta ? "" : "border-transparent bg-surface2 text-sub hover:bg-surface2/80 font-medium"
  }`;
  const inner = (
    <>
      <span className="truncate flex-1 text-left">{itemMeta?.name || value || "-"}</span>
      <ChevronDown size={11} className={`shrink-0 print:hidden ${itemMeta ? "opacity-75" : "opacity-40"}`} />
    </>
  );

  if (!mounted) {
    return (
      <button
        type="button"
        onClick={() => setMounted(true)}
        className={triggerClass}
        style={itemBtnStyle}
        data-testid={testid}
      >
        {inner}
      </button>
    );
  }

  return (
    <ItemPicker
      defaultOpen
      value={value}
      onChange={onChange}
      department={department}
      testid={testid}
      trigger={
        <button
          type="button"
          className={triggerClass}
          style={itemBtnStyle}
          data-testid={testid}
        >
          {inner}
        </button>
      }
    />
  );
}

function LinkCell({ t, patch, tr }) {
  const [edit, setEdit] = useState(false);
  const v = t.link_url || "";
  if (edit || !v) {
    return (
      <input
        autoFocus={edit}
        defaultValue={v}
        placeholder={edit ? tr("table_paste_link", "Tempel link…") : ""}
        onBlur={(e) => {
          setEdit(false);
          const n = e.target.value.trim();
          if (n !== v) patch(t, { link_url: n });
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className={ci}
        data-testid={`sheet-link-input-${t.id}`}
      />
    );
  }
  const href = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  return (
    <div className="flex h-7 items-center gap-1 px-1.5">
      <Link2 size={12} className="shrink-0 text-sub print:hidden" />
      <a href={href} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-xs font-medium text-[#FF5364] underline hover:opacity-80" data-testid={`sheet-link-${t.id}`}>
        {v.replace(/^https?:\/\//i, "")}
      </a>
      <button onClick={() => setEdit(true)} className="shrink-0 text-sub opacity-0 group-hover:opacity-100 print:hidden" aria-label={tr("table_edit_link", "Edit link")} data-testid={`sheet-link-edit-${t.id}`}>
        <Pencil size={11} />
      </button>
    </div>
  );
}

function TitleCell({ row, patch, onOpen, t }) {
  const [editing, setEditing] = useState(false);
  const taskItem = row.task;
  const cp = row.cp;

  if (editing) {
    return (
      <div className="flex h-7 items-center gap-1 min-w-0">
        <input
          autoFocus
          defaultValue={taskItem.title}
          key={`title_edit_${taskItem.id}_${taskItem.updated_at || ""}`}
          onBlur={(e) => {
            setEditing(false);
            const val = e.target.value.trim();
            if (val && val !== taskItem.title) patch(taskItem, { title: val });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setEditing(false);
            }
          }}
          className={`${ci} text-[13px] font-medium`}
          data-testid={`list-title-${taskItem.id}`}
        />
      </div>
    );
  }

  return (
    <div className="flex h-7 items-center gap-1.5 min-w-0 flex-nowrap px-1">
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="min-w-0 truncate text-left text-[13px] font-medium text-ink hover:text-brand cursor-text"
        title={taskItem.title}
        data-testid={`list-title-${taskItem.id}`}
      >
        {taskItem.title}
      </button>
      {cp && (
        <button
          type="button"
          onClick={() => onOpen(taskItem.id)}
          className="inline-flex shrink-0 max-w-[54%] items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand hover:bg-brand/15 truncate cursor-pointer"
          title={`${t("table_stage_prefix", "Tahap")} ${row.cpIndex + 1}/${row.cpTotal}: ${cp.title}${cp.deadline ? ` (Deadline: ${cp.deadline})` : ""}`}
        >
          <span className="truncate">{row.cpIndex + 1}/{row.cpTotal} · {cp.title}</span>
          {cp.deadline && <span className="shrink-0 opacity-75">· {fmtDate(cp.deadline, "d MMM")}</span>}
        </button>
      )}
      <button
        onClick={() => onOpen(taskItem.id)}
        className="ml-auto shrink-0 rounded-md p-1 text-sub opacity-0 hover:bg-surface2 group-hover:opacity-100 print:hidden"
        aria-label={t("table_open_detail", "Buka detail")}
        data-testid={`open-task-${taskItem.id}`}
      >
        <Maximize2 size={12} />
      </button>
    </div>
  );
}

const Cell = memo(function Cell({
  k,
  row,
  projects,
  assigneeScope,
  scopedAssignUsers,
  patch,
  onOpen,
  userMap,
  statusesByDept,
  wsStatuses,
  allStatuses,
  labels,
  labelMap,
  itemMetaByKey,
  customFieldByKey,
  t
}) {
  const taskItem = row.task;
  const cp = row.cp;
  const statuses = statusesByDept?.get(taskItem?.department || "") || wsStatuses;

  switch (k) {
    case "requestor_id": {
      const reqUids = getReqIds(taskItem);
      return (
        <LazyPopover
          triggerClassName="flex h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-full border border-transparent bg-surface2 px-2.5 text-left text-xs hover:border-brand/40 transition-colors duration-100 cursor-pointer outline-none focus:outline-none"
          triggerTestId={`sheet-requestor-${taskItem.id}`}
          triggerChildren={
            <>
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {reqUids.length > 0 ? (
                  <>
                    <AvatarStack ids={reqUids} max={2} size={18} />
                    <span className="truncate font-medium">
                      {reqUids.map((id) => userMap[id]?.name?.split(" ")[0]).filter(Boolean).join(", ") || "-"}
                    </span>
                  </>
                ) : (
                  <span className="text-sub">-</span>
                )}
              </div>
              <ChevronDown size={11} className="shrink-0 opacity-40 print:hidden" />
            </>
          }
          contentClassName="w-64 bg-surface p-2 shadow-xl rounded-2xl border outline-none focus:outline-none"
          renderContent={() => (
            <>
              <p className="px-2 py-1 text-[11px] font-bold text-sub uppercase tracking-wider">{t("table_choose_requestor", "Pilih Requestor")} · {reqUids.length}</p>
              <p className="px-2 pb-1 text-[10px] text-sub truncate">{assigneeScope.scopeLabel}</p>
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                {scopedAssignUsers.map((u) => {
                  const on = reqUids.includes(u.user_id);
                  return (
                    <button
                      key={u.user_id}
                      type="button"
                      onClick={() => {
                        const next = on ? reqUids.filter((id) => id !== u.user_id) : [...reqUids, u.user_id];
                        patch(taskItem, { requestor_ids: next, requestor_id: next[0] || null });
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs transition-colors cursor-pointer outline-none focus:outline-none ${
                        on ? "bg-brand/10 font-bold text-brand" : "hover:bg-surface2 text-ink"
                      }`}
                    >
                      <span className="truncate">{u.name}</span>
                      {on && <span className="text-brand font-bold text-xs">✓</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        />
      );
    }
    case "assignee_id": {
      const pendingSet = getPendingAssigneeIdSet(taskItem);
      if (cp) {
        const effUids = getEffectiveCheckpointAssignees(cp, taskItem);
        const cpUid = cp.assignee_id || effUids[0] || null;
        const cpUser = cpUid ? userMap[cpUid] : null;
        const isInherited = !cp.assignee_id && !cp.unassigned && effUids.length > 0;
        const hasPendingCp = effUids.some((id) => pendingSet.has(String(id)));
        return (
          <LazyPopover
            triggerClassName="flex h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-full border border-transparent bg-surface2 px-2.5 text-left text-xs hover:border-brand/40 transition-colors duration-100 cursor-pointer outline-none focus:outline-none"
            triggerTitle={`PIC Tahap ${row.cpIndex + 1}: ${cp.title}${isInherited ? " · Otomatis dari Assignee" : ""}${hasPendingCp ? " · Menunggu konfirmasi DM" : ""}`}
            triggerTestId={`sheet-name-${row.rowKey}`}
            triggerChildren={
              <>
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {effUids.length > 1 && isInherited ? (
                    <>
                      <AvatarStack ids={effUids} max={2} size={18} />
                      <span className="truncate">
                        {effUids.map((id, idx) => {
                          const first = userMap[id]?.name?.split(" ")[0];
                          if (!first) return null;
                          const isPend = pendingSet.has(String(id));
                          return (
                            <span key={id}>
                              {idx > 0 && <span className="text-sub">, </span>}
                              <span className={isPend ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-ink font-medium"}>
                                {first}
                              </span>
                            </span>
                          );
                        })}
                      </span>
                    </>
                  ) : cpUser ? (
                    <>
                      <Avatar user={cpUser} size={18} showStatus={false} ringDeadline={false} />
                      <span
                        className={`truncate ${
                          pendingSet.has(String(cpUid))
                            ? "text-amber-600 dark:text-amber-400 font-semibold"
                            : "text-ink font-medium"
                        }`}
                      >
                        {cpUser.name?.split(" ")[0] || cpUser.name}
                      </span>
                    </>
                  ) : (
                    <span className="text-sub">-</span>
                  )}
                </div>
                <ChevronDown size={11} className="shrink-0 opacity-40 print:hidden" />
              </>
            }
            contentClassName="w-64 bg-surface p-2 shadow-xl rounded-2xl border outline-none focus:outline-none"
            renderContent={() => (
              <>
                <p className="px-2 py-1 text-[11px] font-bold text-sub uppercase tracking-wider truncate">
                  {t("table_pic_stage_prefix", "PIC Tahap")} {row.cpIndex + 1}: {cp.title}
                </p>
                <p className="px-2 pb-1 text-[10px] text-sub truncate">{assigneeScope.scopeLabel}</p>
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const updatedCps = (taskItem.checkpoints || []).map((c, idx) =>
                        (c.id && cp.id ? c.id === cp.id : idx === row.cpIndex) ? { ...c, assignee_id: null, unassigned: true } : c
                      );
                      patch(taskItem, { checkpoints: updatedCps });
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                      !cpUid ? "bg-brand/10 font-bold text-brand" : "hover:bg-surface2 text-sub"
                    }`}
                  >
                    <span>- {t("table_unassigned", "Belum Ditugaskan")}</span>
                    {!cpUid && <span className="text-brand font-bold text-xs">✓</span>}
                  </button>
                  {scopedAssignUsers.length === 0 ? (
                    <p className="px-2 py-2 text-[11px] text-sub text-center">{assigneeScope.emptyMessage}</p>
                  ) : (
                    scopedAssignUsers.map((u) => {
                      const on = cpUid === u.user_id;
                      const isPend = on && pendingSet.has(String(u.user_id));
                      return (
                        <button
                          key={u.user_id}
                          type="button"
                          onClick={() => {
                            const updatedCps = (taskItem.checkpoints || []).map((c, idx) =>
                              (c.id && cp.id ? c.id === cp.id : idx === row.cpIndex) ? { ...c, assignee_id: u.user_id, unassigned: false } : c
                            );
                            const patchBody = { checkpoints: updatedCps };
                            if (getAssigneeIds(taskItem).length === 0) {
                              patchBody.assignee_ids = [u.user_id];
                              patchBody.assignee_id = u.user_id;
                            }
                            patch(taskItem, patchBody);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                            isPend
                              ? "bg-amber-50/80 font-bold text-amber-600 dark:bg-amber-950/30 dark:text-amber-400"
                              : on
                              ? "bg-surface2 font-bold text-ink"
                              : "hover:bg-surface2 text-ink"
                          }`}
                        >
                          <span className="truncate">
                            {u.name}
                            {isPend && <span className="ml-1 text-[10px] font-medium opacity-85">· Menunggu</span>}
                          </span>
                          {on && <span className={`font-bold text-xs ${isPend ? "text-amber-600 dark:text-amber-400" : "text-brand"}`}>✓</span>}
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          />
        );
      }

      const uids = getAssigneeIds(taskItem);
      const pendingNames = uids
        .filter((id) => pendingSet.has(String(id)))
        .map((id) => userMap[id]?.name?.split(" ")[0])
        .filter(Boolean);
      return (
        <LazyPopover
          triggerClassName="flex h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-full border border-transparent bg-surface2 px-2.5 text-left text-xs hover:border-brand/40 transition-colors duration-100 cursor-pointer outline-none focus:outline-none focus:ring-0"
          triggerTitle={pendingNames.length > 0 ? `Menunggu konfirmasi DM: ${pendingNames.join(", ")}` : undefined}
          triggerTestId={`sheet-name-${taskItem.id}`}
          triggerChildren={
            <>
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {uids.length > 0 ? (
                  <>
                    <AvatarStack ids={uids} max={2} size={18} />
                    <span className="truncate">
                      {uids.map((id, idx) => {
                        const first = userMap[id]?.name?.split(" ")[0];
                        if (!first) return null;
                        const isPend = pendingSet.has(String(id));
                        return (
                          <span key={id}>
                            {idx > 0 && <span className="text-sub">, </span>}
                            <span className={isPend ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-ink font-medium"}>
                              {first}
                            </span>
                          </span>
                        );
                      })}
                    </span>
                  </>
                ) : (
                  <span className="text-sub">-</span>
                )}
              </div>
              <ChevronDown size={11} className="shrink-0 opacity-40 print:hidden" />
            </>
          }
          contentClassName="w-64 bg-surface p-2 shadow-xl rounded-2xl border outline-none focus:outline-none"
          renderContent={() => (
            <>
              <p className="px-2 py-1 text-[11px] font-bold text-sub uppercase tracking-wider">{t("table_choose_assignee", "Pilih Assignee")} · {uids.length}</p>
              <p className="px-2 pb-1 text-[10px] text-sub truncate">{assigneeScope.scopeLabel}</p>
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                {scopedAssignUsers.length === 0 ? (
                  <p className="px-2 py-2 text-[11px] text-sub text-center">{assigneeScope.emptyMessage}</p>
                ) : (
                  scopedAssignUsers.map((u) => {
                    const on = uids.includes(u.user_id);
                    const isPend = on && pendingSet.has(String(u.user_id));
                    return (
                      <button
                        key={u.user_id}
                        type="button"
                        onClick={() => {
                          const next = on ? uids.filter((id) => id !== u.user_id) : [...uids, u.user_id];
                          const nextPrimary = next[0] || null;
                          const prevPrimary = uids[0] || null;
                          const patchBody = { assignee_ids: next, assignee_id: nextPrimary };
                          if (Array.isArray(taskItem.checkpoints) && taskItem.checkpoints.length > 0 && nextPrimary) {
                            patchBody.checkpoints = taskItem.checkpoints.map((c) => {
                              if (!c || c.unassigned) return c;
                              if (!c.assignee_id || (prevPrimary && c.assignee_id === prevPrimary && !next.includes(prevPrimary))) {
                                return { ...c, assignee_id: nextPrimary };
                              }
                              return c;
                            });
                          }
                          patch(taskItem, patchBody);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs transition-colors cursor-pointer outline-none focus:outline-none ${
                          isPend
                            ? "bg-amber-50/80 font-bold text-amber-600 dark:bg-amber-950/30 dark:text-amber-400"
                            : on
                            ? "bg-surface2 font-bold text-ink"
                            : "hover:bg-surface2 text-ink"
                        }`}
                      >
                        <span className="truncate">
                          {u.name}
                          {isPend && <span className="ml-1 text-[10px] font-medium opacity-85">· Menunggu</span>}
                        </span>
                        {on && <span className={`font-bold text-xs ${isPend ? "text-amber-600 dark:text-amber-400" : "text-brand"}`}>✓</span>}
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}
        />
      );
    }
    case "label_ids": {
      const l = labelMap[taskItem.label_ids?.[0]];
      const set = (id) => patch(taskItem, { label_ids: id ? [id, ...(taskItem.label_ids || []).slice(1).filter((x) => x !== id)] : (taskItem.label_ids || []).slice(1) });
      return (
        <LazyPopover
          triggerClassName={`flex h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-full px-2.5 text-xs font-semibold cursor-pointer outline-none focus:outline-none transition-colors duration-100 hover:opacity-90 ${
            l ? "" : "bg-surface2 text-sub hover:bg-surface2/80 font-medium"
          }`}
          triggerStyle={l ? { background: l.color, color: "#fff" } : undefined}
          triggerTestId={`sheet-owner-${taskItem.id}`}
          triggerChildren={
            <>
              <span className="truncate flex-1 text-left">{l ? l.name : "-"}</span>
              <ChevronDown size={11} className={`shrink-0 print:hidden ${l ? "opacity-75 text-white" : "opacity-40"}`} />
            </>
          }
          contentClassName="w-56 bg-surface p-2 shadow-xl rounded-2xl border outline-none focus:outline-none"
          renderContent={(closePopover) => (
            <>
              <p className="px-2 py-1 text-[11px] font-bold text-sub uppercase tracking-wider">{t("table_choose_brand", "Pilih Brand")}</p>
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    set(null);
                    closePopover();
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs transition-colors cursor-pointer outline-none focus:outline-none ${
                    !l ? "bg-brand/10 font-bold text-brand" : "hover:bg-surface2 text-sub"
                  }`}
                >
                  <span>- {t("table_no_brand", "Tanpa Brand")}</span>
                  {!l && <span className="text-brand font-bold text-xs">✓</span>}
                </button>
                {labels.filter((x) => !x.archived || x.id === l?.id).map((x) => {
                  const on = l?.id === x.id;
                  return (
                    <button
                      key={x.id}
                      type="button"
                      onClick={() => {
                        set(x.id);
                        closePopover();
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs transition-colors cursor-pointer outline-none focus:outline-none ${
                        on ? "bg-brand/10 font-bold text-brand" : "hover:bg-surface2 text-ink"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: x.color }} />
                        <span className="truncate">{x.name}</span>
                      </div>
                      {on && <span className="text-brand font-bold text-xs">✓</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        />
      );
    }
    case "item_type": {
      const taskDept = taskItem.department || "";
      const cachedItem = taskItem.item_type ? itemMetaByKey?.get(`${taskDept}::${taskItem.item_type}`) : null;
      const itemMeta = cachedItem?.itemMeta || null;
      const itemBtnStyle = cachedItem?.itemBtnStyle;
      return (
        <LazyItemPickerCell
          value={taskItem.item_type}
          onChange={(v) => patch(taskItem, { item_type: v })}
          department={taskDept}
          testid={`sheet-item-${taskItem.id}`}
          itemMeta={itemMeta}
          itemBtnStyle={itemBtnStyle}
        />
      );
    }
    case "link_url": return <LinkCell t={taskItem} patch={patch} tr={t} />;
    case "title": return <TitleCell row={row} patch={patch} onOpen={onOpen} t={t} />;
    case "priority": {
      const pObj = PRIORITY[taskItem.priority] || PRIORITY.none;
      return (
        <LazyPopover
          triggerClassName="flex h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-full bg-surface2 px-2.5 text-xs font-semibold cursor-pointer outline-none focus:outline-none hover:bg-surface2/80 transition-colors duration-100"
          triggerTestId={`list-priority-${taskItem.id}`}
          triggerChildren={
            <>
              <div className="flex items-center gap-1.5 min-w-0">
                {pObj?.color ? <span className="h-2 w-2 rounded-full shrink-0" style={{ background: pObj.color }} /> : null}
                <span className="truncate" style={pObj?.color ? { color: pObj.color } : {}}>{pObj?.name || taskItem.priority || t("table_priority_none", "Tidak Ada")}</span>
              </div>
              <ChevronDown size={11} className="shrink-0 opacity-40 print:hidden" />
            </>
          }
          contentClassName="w-48 bg-surface p-2 shadow-xl rounded-2xl border outline-none focus:outline-none"
          renderContent={(closePopover) => (
            <>
              <p className="px-2 py-1 text-[11px] font-bold text-sub uppercase tracking-wider">{t("table_choose_priority", "Pilih Prioritas")}</p>
              <div className="space-y-0.5">
                {Object.entries(PRIORITY).map(([p, v]) => {
                  const on = taskItem.priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        patch(taskItem, { priority: p });
                        closePopover();
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs transition-colors cursor-pointer outline-none focus:outline-none ${
                        on ? "bg-brand/10 font-bold text-brand" : "hover:bg-surface2 text-ink"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {v.color ? <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: v.color }} /> : <span className="h-2.5 w-2.5 rounded-full shrink-0 bg-sub/30" />}
                        <span>{v.name}</span>
                      </div>
                      {on && <span className="text-brand font-bold text-xs">✓</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        />
      );
    }
    case "status":
    case "deadline_compliance": {
      const val = cp ? getCheckpointCompliance(cp, taskItem) : getTaskCompliance(taskItem);
      const valLabel = val === "On time"
        ? t("compliance_on_time", "On time")
        : val === "Overdue"
        ? t("compliance_late", "Overdue")
        : t("compliance_in_progress", "In Progress");
      const detail = cp ? getCheckpointComplianceDetail(cp, taskItem) : getTaskComplianceDetail(taskItem);
      const isDone = cp ? !!cp.done : taskItem.status === "done";
      const effectiveDeadline = cp ? (cp.deadline || taskItem.deadline) : taskItem.deadline;
      const doneTimestamp = cp ? cp.done_at : (taskItem.completed_at || (isDone ? taskItem.updated_at : null));

      return (
        <LazyPopover
          triggerClassName={`flex h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-full px-2.5 text-xs font-semibold cursor-pointer outline-none focus:outline-none focus:ring-0 transition-colors duration-100 hover:opacity-90 ${
            val === "On time"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              : val === "Overdue"
              ? "bg-[#FF5364]/12 text-[#FF5364] dark:bg-[#FF5364]/20 dark:text-[#FF7886]"
              : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
          }`}
          triggerTitle={detail}
          triggerTestId={`list-status-${row.rowKey}`}
          triggerChildren={
            <>
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    val === "On time" ? "bg-emerald-500" : val === "Overdue" ? "bg-[#FF5364]" : "bg-amber-500"
                  }`}
                />
                <span className="truncate flex-1 text-left font-bold">{valLabel}</span>
              </div>
              <ChevronDown size={11} className="shrink-0 opacity-40 print:hidden" />
            </>
          }
          contentClassName="w-64 bg-surface p-3 shadow-xl rounded-2xl border outline-none focus:outline-none text-xs"
          renderContent={(closePopover) => (
            <>
              <div className="flex items-center justify-between pb-2 mb-2 border-b">
                <span className="text-[10px] font-bold text-sub uppercase tracking-wider">
                  {cp ? `${t("table_stage_prefix", "Tahap")} ${row.cpIndex + 1}/${row.cpTotal}` : t("table_choose_status", "Status Otomatis")}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    val === "On time"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : val === "Overdue"
                      ? "bg-[#FF5364]/12 text-[#FF5364] dark:bg-[#FF5364]/20 dark:text-[#FF7886]"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      val === "On time" ? "bg-emerald-500" : val === "Overdue" ? "bg-[#FF5364]" : "bg-amber-500"
                    }`}
                  />
                  {valLabel}
                </span>
              </div>
              <p className="text-sub text-[11px] mb-2.5 leading-relaxed">{detail}</p>
              <div className="space-y-1.5 pt-1.5 text-[11px] border-t">
                <div className="flex justify-between">
                  <span className="text-sub">{t("table_due_label", "Tenggat:")}</span>
                  <span className="font-semibold text-ink">
                    {effectiveDeadline ? fmtDate(effectiveDeadline, cp?.deadline ? "d MMM yyyy" : "d MMM yyyy HH:mm") : t("table_no_deadline", "Tanpa Deadline")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sub">{t("table_completed_at_label", "Selesai pada:")}</span>
                  <span className="font-semibold text-ink">
                    {doneTimestamp ? fmtDate(doneTimestamp, "d MMM yyyy HH:mm") : t("table_not_done_yet", "Belum selesai")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sub">{t("table_board_status_label", "Status Board:")}</span>
                  <span className="font-semibold text-ink">{statuses.find((s) => s.key === taskItem.status)?.name || (allStatuses || []).find((s) => s.key === taskItem.status)?.name || taskItem.status}</span>
                </div>
              </div>
              {(() => {
                const approvalCount = (taskItem.approvals?.approved_by || taskItem.approval?.approved_by || []).length;
                const isLockedDone = approvalCount >= 2;
                if (!cp && isDone && isLockedDone) {
                  return (
                    <div className="mt-3 pt-2 border-t text-center text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      ✓ Terkunci saklek di Done (2/2 Approved)
                    </div>
                  );
                }
                return (
                  <div className="mt-3 pt-2 border-t">
                    <button
                      type="button"
                      onClick={() => {
                        closePopover();
                        if (cp) {
                          const nextDone = !cp.done;
                          const updatedCps = (taskItem.checkpoints || []).map((c, idx) =>
                            (c.id && cp.id ? c.id === cp.id : idx === row.cpIndex)
                              ? { ...c, done: nextDone, done_at: nextDone ? new Date().toISOString() : null }
                              : c
                          );
                          patch(taskItem, { checkpoints: updatedCps });
                          return;
                        }
                        const nextDone = !isDone;
                        const nextCompletedAt = nextDone ? new Date().toISOString() : null;
                        let nextCompliance = "In Progress";
                        if (nextDone) {
                          nextCompliance = taskItem.deadline ? (new Date(nextCompletedAt) > new Date(taskItem.deadline) ? "Overdue" : "On time") : "On time";
                        } else {
                          nextCompliance = (taskItem.deadline && new Date() > new Date(taskItem.deadline)) ? "Overdue" : "In Progress";
                        }
                        patch(taskItem, {
                          status: nextDone ? "done" : "in_progress",
                          completed_at: nextCompletedAt,
                          deadline_compliance: nextCompliance,
                          progress: nextDone ? 100 : taskItem.progress
                        });
                      }}
                      className={`w-full py-1.5 text-center font-bold text-xs transition-colors cursor-pointer ${
                        isDone
                          ? "btn-ghost h-8 px-3 justify-center"
                          : "h-8 rounded-[var(--btn-radius)] bg-emerald-500 hover:bg-emerald-600 text-white shadow-xs"
                      }`}
                    >
                      {cp
                        ? (isDone ? t("table_reopen_stage", "Buka Kembali Tahap Ini") : t("table_mark_stage_done", "Tandai Tahap Selesai"))
                        : (isDone ? t("table_reopen_task", "Buka Kembali") : t("table_mark_task_done", "Tandai Selesai"))}
                    </button>
                  </div>
                );
              })()}
            </>
          )}
        />
      );
    }
    case "number": return <button onClick={() => onOpen(taskItem.id)} className="px-1.5 text-xs font-semibold text-sub hover:text-brand hover:underline cursor-pointer text-left" title={t("table_open_task_detail", "Buka detail tugas")}>{taskItem.number_str}</button>;
    case "project_id": return <span className="block truncate px-1.5 text-xs">{projects[taskItem.project_id]?.name || "-"}</span>;
    case "completed_at": return <span className="block truncate px-1.5 text-xs text-emerald-600">{taskItem.completed_at ? fmtDate(taskItem.completed_at, "d MMM") : "-"}</span>;
    case "updated_at": return <span className="block truncate px-1.5 text-xs text-sub">{fmtDate(taskItem.updated_at, "d MMM HH:mm")}</span>;
    default: {
      const cf = customFieldByKey?.get(k);
      return cf ? <input defaultValue={taskItem.custom?.[k] || ""} onBlur={(e) => e.target.value !== (taskItem.custom?.[k] || "") && patch(taskItem, { custom: { ...(taskItem.custom || {}), [k]: e.target.value } })} className={ci} /> : null;
    }
  }
});

function getColLabel(t, key, defaultLabel) {
  switch (key) {
    case "assignee_id": return t("col_name", defaultLabel);
    case "label_ids": return t("col_brand", defaultLabel);
    case "item_type": return t("col_item", defaultLabel);
    case "title": return t("col_title", defaultLabel);
    case "priority": return t("col_priority", defaultLabel);
    case "status": return t("col_status", defaultLabel);
    case "deadline_compliance": return t("col_status_tenggat", defaultLabel);
    case "link_url": return t("col_link", defaultLabel);
    case "number": return t("col_number", defaultLabel);
    case "requestor_id": return t("col_requestor", defaultLabel);
    case "project_id": return t("col_project", defaultLabel);
    case "completed_at": return t("col_completed", defaultLabel);
    case "updated_at": return t("col_updated", defaultLabel);
    default: return defaultLabel;
  }
}

export function ColumnMenu({ cols, cfg, save }) {
  const { isManager, ws, reloadWs, t } = useApp();
  const [name, setName] = useState("");
  const move = (k, dir) => { const o = cols.map((c) => c[0]); const i = o.indexOf(k); const j = i + dir; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; save({ ...cfg, order: o }); };
  const toggle = (k) => save({ ...cfg, hidden: (cfg.hidden || []).includes(k) ? cfg.hidden.filter((x) => x !== k) : [...(cfg.hidden || []), k] });
  const add = async () => { try { await api.put("/settings/task-config", { task_fields: [...(ws.task_fields || []), { name }] }); setName(""); reloadWs(); toast.success(t("table_custom_col_added", "Kolom berhasil ditambahkan")); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <Popover><PopoverTrigger asChild><button type="button" className="btn-ghost inline-flex h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold transition-colors shadow-xs text-ink hover:bg-surface2 outline-none focus:outline-none focus:border-brand cursor-pointer" data-testid="list-columns-btn"><Columns3 size={14} className="text-sub" /><span>{t("table_columns_btn", "Kolom")}</span></button></PopoverTrigger>
      <PopoverContent className="w-72 bg-surface p-2 shadow-xl rounded-2xl border outline-none focus:outline-none" align="end">
        <div className="max-h-72 overflow-y-auto">{cols.map(([k, l], i) => (
          <div key={`col_${k}`} className="flex items-center gap-1 rounded-xl px-2 py-1 text-sm hover:bg-surface2"><span className={`flex-1 ${(cfg.hidden || []).includes(k) ? "text-sub line-through" : ""}`}>{getColLabel(t, k, l)}</span>
            <button type="button" onClick={() => move(k, -1)} disabled={!i} className="text-sub disabled:opacity-30 p-1 rounded-lg hover:bg-surface hover:text-ink cursor-pointer" aria-label="Geser ke atas"><ArrowUp size={13} /></button>
            <button type="button" onClick={() => move(k, 1)} className="text-sub p-1 rounded-lg hover:bg-surface hover:text-ink cursor-pointer" aria-label="Geser ke bawah"><ArrowDown size={13} /></button>
            <button type="button" onClick={() => toggle(k)} className="text-sub p-1 rounded-lg hover:bg-surface hover:text-ink cursor-pointer" aria-label="Tampilkan atau sembunyikan kolom" data-testid={`toggle-col-${k}`}>{(cfg.hidden || []).includes(k) ? <EyeOff size={13} /> : <Eye size={13} />}</button></div>))}</div>
        {isManager && <div className="mt-2 flex gap-1 border-t pt-2"><input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("table_custom_col_ph", "Kolom kustom baru")} className="h-8 flex-1 rounded-lg border bg-surface2 px-3 text-xs" data-testid="custom-column-input" /><button type="button" onClick={add} disabled={!name.trim()} className="btn-accent flex h-8 w-8 items-center justify-center disabled:opacity-40 cursor-pointer" aria-label="Tambah kolom" data-testid="custom-column-add"><Plus size={14} /></button></div>}
        <button type="button" onClick={() => save({ hidden: DEFAULT_HIDDEN, order: undefined })} className="btn-ghost mt-2 flex h-8 w-full items-center justify-center rounded-xl text-xs font-semibold text-[#FF5364] hover:bg-[#FF5364]/10 cursor-pointer">{t("table_reset_columns", "Reset Kolom")}</button>
      </PopoverContent></Popover>
  );
}

const AddRow = memo(function AddRow({ span, onAdd, gkey }) {
  const { t } = useApp();
  const [v, setV] = useState("");
  const submit = async () => { if (!v.trim()) return; await onAdd(gkey, v.trim()); setV(""); };
  return <tr className="print:hidden"><td className="border-r p-0 text-center text-sub"><Plus size={13} className="mx-auto" /></td><td colSpan={span} className="p-0"><input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} onBlur={submit} placeholder={t("table_add_row", "Tambah baris baru — ketik judul lalu Enter")} className="h-9 w-full bg-transparent px-3 text-xs outline-none placeholder:text-sub focus:bg-surface2" data-testid={`sheet-add-row-${gkey}`} /></td></tr>;
});

const VIRTUAL_ROW_HEIGHT = 34;
const VIRTUAL_THRESHOLD = 28;
const VIRTUAL_OVERSCAN = 6;
const EMPTY_SCOPE_ENTRY = { assigneeScope: { scopeLabel: "", emptyMessage: "", ids: [] }, scopedAssignUsers: [] };

const scrollCoordRegistry = new WeakMap();

function subscribeSharedVerticalScroll(scrollParent, callback) {
  let entry = scrollCoordRegistry.get(scrollParent);
  if (!entry) {
    entry = {
      callbacks: new Set(),
      rafId: 0,
      schedule: null,
      cleanup: null,
    };
    const flush = () => {
      entry.rafId = 0;
      const parentTop = scrollParent === window ? 0 : scrollParent.getBoundingClientRect().top;
      const viewportH = scrollParent === window ? window.innerHeight : scrollParent.clientHeight;
      entry.callbacks.forEach((cb) => {
        try {
          cb(parentTop, viewportH);
        } catch {}
      });
    };
    entry.schedule = () => {
      if (!entry.rafId) entry.rafId = requestAnimationFrame(flush);
    };
    scrollParent.addEventListener("scroll", entry.schedule, { passive: true });
    window.addEventListener("resize", entry.schedule, { passive: true });
    entry.cleanup = () => {
      if (entry.rafId) cancelAnimationFrame(entry.rafId);
      scrollParent.removeEventListener("scroll", entry.schedule);
      window.removeEventListener("resize", entry.schedule);
      scrollCoordRegistry.delete(scrollParent);
    };
    scrollCoordRegistry.set(scrollParent, entry);
  }
  entry.callbacks.add(callback);
  entry.schedule();
  return () => {
    entry.callbacks.delete(callback);
    if (entry.callbacks.size === 0) {
      entry.cleanup();
    }
  };
}

function findVerticalScrollParent(el) {
  let node = el?.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const oy = style.overflowY;
    if (oy === "auto" || oy === "scroll" || oy === "overlay") {
      return node;
    }
    node = node.parentElement;
  }
  return window;
}

const TaskListRow = memo(function TaskListRow({
  groupKey,
  row,
  rowIndex,
  visible,
  isSelected,
  isCtxTarget,
  toggleSel,
  scopeEntry,
  projects,
  patch,
  onOpen,
  userMap,
  statusesByDept,
  wsStatuses,
  allStatuses,
  labels,
  labelMap,
  itemMetaByKey,
  customFieldByKey,
  t,
  onRowContextMenu,
}) {
  const taskItem = row.task;
  return (
    <tr
      onContextMenu={(e) => onRowContextMenu?.(e, row)}
      className={`task-list-row group border-b transition-colors ${
        isCtxTarget
          ? "bg-brand/10 ring-1 ring-inset ring-brand/40"
          : isSelected
          ? "bg-soft-red"
          : rowIndex % 2
          ? "bg-[var(--s-blue)]/30"
          : ""
      } hover:bg-surface2/70`}
      data-testid={`task-row-${row.rowKey}`}
    >
      <td className="relative border-r p-0 text-center">
        <span className={`text-[11px] text-sub ${isSelected ? "opacity-0 print:opacity-100" : "group-hover:opacity-0 print:group-hover:opacity-100"}`}>{rowIndex + 1}</span>
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => toggleSel(taskItem.id)}
          className={`absolute inset-0 m-auto h-4 w-4 accent-[var(--c-accent)] print:hidden cursor-pointer ${isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
          aria-label="Pilih tugas"
          data-testid={`select-task-${row.rowKey}`}
        />
      </td>
      {visible.map(([k], idx) => (
        <td key={`${groupKey}_cell_${row.rowKey}_${k || idx}`} className="border-r px-1 py-0.5 last:border-r-0">
          <Cell
            k={k}
            row={row}
            projects={projects}
            assigneeScope={scopeEntry.assigneeScope}
            scopedAssignUsers={scopeEntry.scopedAssignUsers}
            patch={patch}
            onOpen={onOpen}
            userMap={userMap}
            statusesByDept={statusesByDept}
            wsStatuses={wsStatuses}
            allStatuses={allStatuses}
            labels={labels}
            labelMap={labelMap}
            itemMetaByKey={itemMetaByKey}
            customFieldByKey={customFieldByKey}
            t={t}
          />
        </td>
      ))}
    </tr>
  );
});

const VirtualizedGroupBody = memo(function VirtualizedGroupBody({
  groupKey,
  rows,
  visible,
  selectedSet,
  toggleSel,
  scopeByKey,
  humanUsers,
  projects,
  patch,
  onOpen,
  userMap,
  statusesByDept,
  wsStatuses,
  allStatuses,
  labels,
  labelMap,
  itemMetaByKey,
  customFieldByKey,
  t,
  onAddRow,
  ctxRowKey,
  onRowContextMenu
}) {
  const tbodyRef = useRef(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const shouldVirtualize = !isPrinting && rows.length > VIRTUAL_THRESHOLD;
  const [range, setRange] = useState(() => ({
    start: 0,
    end: Math.min(rows.length, VIRTUAL_THRESHOLD)
  }));

  useEffect(() => {
    const onBeforePrint = () => setIsPrinting(true);
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  useEffect(() => {
    if (!shouldVirtualize) return undefined;
    const tbody = tbodyRef.current;
    if (!tbody) return undefined;
    const scrollParent = findVerticalScrollParent(tbody);
    const rowLen = rows.length;

    return subscribeSharedVerticalScroll(scrollParent, (parentTop, viewportH) => {
      const el = tbodyRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrolledPast = Math.max(0, parentTop - rect.top);
      const visibleBottom = Math.max(0, scrolledPast + viewportH);
      const nextStart = Math.max(0, Math.floor(scrolledPast / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN);
      const nextEnd = Math.min(rowLen, Math.ceil(visibleBottom / VIRTUAL_ROW_HEIGHT) + VIRTUAL_OVERSCAN);
      setRange((prev) => (prev.start === nextStart && prev.end === nextEnd ? prev : { start: nextStart, end: nextEnd }));
    });
  }, [shouldVirtualize, rows.length]);

  const startIdx = shouldVirtualize ? Math.min(range.start, rows.length) : 0;
  const endIdx = shouldVirtualize ? Math.min(Math.max(range.end, startIdx), rows.length) : rows.length;
  const topSpacer = shouldVirtualize ? startIdx * VIRTUAL_ROW_HEIGHT : 0;
  const bottomSpacer = shouldVirtualize ? Math.max(0, rows.length - endIdx) * VIRTUAL_ROW_HEIGHT : 0;
  const slice = rows.slice(startIdx, endIdx);

  return (
    <tbody ref={tbodyRef}>
      {topSpacer > 0 && (
        <tr aria-hidden="true" className="pointer-events-none border-0">
          <td colSpan={visible.length + 1} className="border-0 p-0" style={{ height: topSpacer }} />
        </tr>
      )}
      {slice.map((row, offset) => {
        const i = startIdx + offset;
        const taskItem = row.task;
        const on = selectedSet.has(taskItem.id);
        const isCtxTarget = ctxRowKey === row.rowKey;
        const sKey = `${taskItem.board_id || ""}::${taskItem.project_id || ""}::${taskItem.department || ""}`;
        const scopeEntry = scopeByKey.get(sKey) || { assigneeScope: EMPTY_SCOPE_ENTRY.assigneeScope, scopedAssignUsers: humanUsers };
        return (
          <TaskListRow
            key={`${groupKey}_row_${row.rowKey}`}
            groupKey={groupKey}
            row={row}
            rowIndex={i}
            visible={visible}
            isSelected={on}
            isCtxTarget={isCtxTarget}
            toggleSel={toggleSel}
            scopeEntry={scopeEntry}
            projects={projects}
            patch={patch}
            onOpen={onOpen}
            userMap={userMap}
            statusesByDept={statusesByDept}
            wsStatuses={wsStatuses}
            allStatuses={allStatuses}
            labels={labels}
            labelMap={labelMap}
            itemMetaByKey={itemMetaByKey}
            customFieldByKey={customFieldByKey}
            t={t}
            onRowContextMenu={onRowContextMenu}
          />
        );
      })}
      {bottomSpacer > 0 && (
        <tr aria-hidden="true" className="pointer-events-none border-0">
          <td colSpan={visible.length + 1} className="border-0 p-0" style={{ height: bottomSpacer }} />
        </tr>
      )}
      <AddRow span={visible.length} onAdd={onAddRow} gkey={groupKey} />
    </tbody>
  );
});

const ListView = memo(function ListView({
  tasks,
  projects,
  boards = [],
  statuses: propStatuses,
  projectId,
  onOpen,
  selected,
  setSelected,
  reload,
  onPatchTask,
  onDeleteTask,
  groupBy,
  boardId,
  reportMode: controlledReportMode,
  onReportModeChange,
  reportMonth = "",
  reportYear = "",
  onReportMonthChange,
  onReportYearChange,
  availableReportYears = [],
  monthCounts = {},
  yearCounts = {},
  periodLabel = "",
  isCurrentPeriod = true,
  onResetToCurrentPeriod,
  archivedLoading = false
}) {
  const { me, prefs, ws, statuses: wsStatuses, allStatuses, getStatusesForDivision, users, userMap, labels, labelMap, t } = useApp();
  const isDarkMode = resolveMode(prefs?.theme?.mode) === "dark";
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const activeBoardForList = boards.find((b) => b.id === boardId);
  const statuses = Array.isArray(propStatuses) && propStatuses.length > 0
    ? propStatuses
    : (getStatusesForDivision ? getStatusesForDivision(activeBoardForList?.department) : wsStatuses);
  const [collapsed, setCollapsed] = useState({});
  const [sort, setSort] = useState({ k: "created_at", dir: -1 });
  const [localReportMode, setLocalReportMode] = useState("checkpoint"); // "checkpoint" (3 stages = 3 PIC rows) | "card" (1 card = 1 row)
  const reportMode = controlledReportMode ?? localReportMode;
  const setReportMode = onReportModeChange ?? setLocalReportMode;
  const [ctxMenu, setCtxMenu] = useState(null);
  const ctxMenuRef = useRef(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const cfg = prefs.task_sheet || { hidden: DEFAULT_HIDDEN };

  const { visible, total } = useMemo(() => {
    const standardKeys = new Set(COLS.map((c) => c[0].toLowerCase()));
    const standardNames = new Set(COLS.map((c) => c[1].toLowerCase()));
    const customCols = (ws.task_fields || [])
      .filter((f) => {
        const k = (f.key || f.name || "").toLowerCase();
        const n = (f.name || "").toLowerCase();
        return n !== "estimate" && !standardKeys.has(k) && !standardNames.has(n);
      })
      .map((f) => [f.key || f.name, f.name, 10]);

    const rawAll = [...COLS, ...customCols].map(([k, l, w]) => [k, getColLabel(t, k, l), w]);
    const seenK = new Set();
    const all = rawAll.filter(([k]) => {
      if (seenK.has(k)) return false;
      seenK.add(k);
      return true;
    });

    const targetPrefix = ["requestor_id", "assignee_id", "label_ids", "item_type", "title", "priority", "link_url", "status"];
    const isOutdatedOrder =
      !cfg.order ||
      cfg.order.includes("deadline_compliance") ||
      cfg.order.indexOf("link_url") > cfg.order.indexOf("status") ||
      cfg.order.indexOf("priority") > cfg.order.indexOf("link_url") ||
      cfg.order.filter((x) => x === "priority").length > 1;

    const effectiveOrder = isOutdatedOrder ? targetPrefix : cfg.order;
    const cols = [
      ...(effectiveOrder || []).map((k) => all.find((c) => c[0] === k)).filter(Boolean),
      ...all.filter((c) => !(effectiveOrder || []).includes(c[0]))
    ];
    const vis = cols.filter((c) => !(cfg.hidden || []).includes(c[0]));
    const tot = 4 + vis.reduce((s, c) => s + c[2], 0);
    return { visible: vis, total: tot };
  }, [ws?.task_fields, cfg.order, cfg.hidden, t]);

  const statusesByDept = useMemo(() => {
    const map = new Map();
    map.set("", wsStatuses);
    for (let i = 0; i < tasks.length; i += 1) {
      const dept = tasks[i]?.department || "";
      if (!map.has(dept)) {
        map.set(dept, getStatusesForDivision ? getStatusesForDivision(dept) : wsStatuses);
      }
    }
    return map;
  }, [tasks, wsStatuses, getStatusesForDivision]);

  const itemMetaByKey = useMemo(() => {
    const map = new Map();
    const deptTypesCache = new Map();
    const wsItemTypes = ws?.item_types || [];
    for (let i = 0; i < tasks.length; i += 1) {
      const taskItem = tasks[i];
      if (!taskItem?.item_type) continue;
      const dept = taskItem.department || "";
      const key = `${dept}::${taskItem.item_type}`;
      if (map.has(key)) continue;
      let mergedTypes = deptTypesCache.get(dept);
      if (!mergedTypes) {
        const divTypes = getItemTypesForDivision(ws, dept);
        mergedTypes = [...divTypes, ...wsItemTypes];
        deptTypesCache.set(dept, mergedTypes);
      }
      const itemMeta = getItemMeta(taskItem.item_type, mergedTypes);
      map.set(key, {
        itemMeta,
        itemBtnStyle: itemMeta ? itemStyle(itemMeta) : undefined,
      });
    }
    return map;
  }, [tasks, ws]);

  const customFieldByKey = useMemo(() => {
    const map = new Map();
    const fields = ws?.task_fields || [];
    for (let i = 0; i < fields.length; i += 1) {
      const f = fields[i];
      if (f?.key) map.set(f.key, f);
    }
    return map;
  }, [ws?.task_fields]);
  const patch = useCallback(async (taskObj, body) => {
    const optimisticPatch = { ...body };
    if (body.assignee_ids !== undefined || body.assignee_id !== undefined || body.checkpoints !== undefined) {
      const prevAssignees = Array.isArray(taskObj.assignee_ids) && taskObj.assignee_ids.length
        ? taskObj.assignee_ids
        : (taskObj.assignee_id ? [taskObj.assignee_id] : []);
      const prevCpPics = (Array.isArray(taskObj.checkpoints) ? taskObj.checkpoints : [])
        .map((c) => c?.assignee_id)
        .filter(Boolean);
      const prevAssignedSet = new Set([...prevAssignees, ...prevCpPics].map(String));

      const nextAssignees = body.assignee_ids !== undefined
        ? (Array.isArray(body.assignee_ids) ? body.assignee_ids.filter(Boolean) : [])
        : body.assignee_id !== undefined
        ? (body.assignee_id ? [body.assignee_id] : [])
        : prevAssignees;
      const nextCps = Array.isArray(body.checkpoints) ? body.checkpoints : (taskObj.checkpoints || []);
      const nextCpPics = nextCps.map((c) => c?.assignee_id).filter(Boolean);
      const nextAllAssignedSet = new Set([...nextAssignees, ...nextCpPics].map(String));

      const existingPending = Array.isArray(taskObj.pending_assignees) ? taskObj.pending_assignees : [];
      const nextPending = existingPending.filter((p) => {
        if (!p) return false;
        if (p.status !== "pending") return true;
        return nextAllAssignedSet.has(String(p.user_id));
      });
      nextAllAssignedSet.forEach((uid) => {
        if (uid !== me?.user_id && !prevAssignedSet.has(uid) && !nextPending.some((p) => p && p.user_id === uid && p.status === "pending")) {
          nextPending.push({
            id: `opt_${uid}`,
            user_id: uid,
            name: userMap?.[uid]?.name || "Anggota",
            status: "pending",
          });
        }
      });
      optimisticPatch.pending_assignees = nextPending;
    }
    onPatchTask?.(taskObj.id, optimisticPatch);
    try {
      const { data } = await api.patch(`/tasks/${taskObj.id}`, body);
      if (data) onPatchTask?.(taskObj.id, data);
      const invited = Array.isArray(data?.newly_invited_assignees) ? data.newly_invited_assignees : [];
      if (invited.length > 0) {
        const names = invited.map((x) => x.name).filter(Boolean).join(", ");
        toast.info(`PIC ditambahkan (${names}). Konfirmasi penugasan telah dikirim via pesan langsung.`);
      }
      return true;
    } catch (e) {
      toast.error(errMsg(e));
      reload();
      return false;
    }
  }, [onPatchTask, reload, me?.user_id, userMap]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = (ev) => {
      if (ev?.type === "mousedown" && ctxMenuRef.current?.contains(ev.target)) return;
      setCtxMenu(null);
    };
    const onKey = (ev) => {
      if (ev.key === "Escape" || ev.key === "Esc") {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation?.();
        setCtxMenu(null);
      }
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, { capture: true, passive: true });
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, { capture: true });
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [ctxMenu]);

  const handleRowContextMenu = useCallback((e, row) => {
    if (!row?.task) return;
    const targetEl = e.target;
    if (
      targetEl instanceof HTMLInputElement ||
      targetEl instanceof HTMLTextAreaElement ||
      (targetEl instanceof HTMLElement && targetEl.isContentEditable)
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const menuW = 248;
    const menuH = 264;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    const vh = typeof window !== "undefined" ? window.innerHeight : 768;
    const x = Math.max(10, Math.min(e.clientX, vw - menuW - 10));
    const y = Math.max(10, Math.min(e.clientY, vh - menuH - 10));
    setCtxMenu({
      x,
      y,
      task: row.task,
      rowKey: row.rowKey,
      cp: row.cp || null,
      cpIndex: row.cpIndex || 0,
      cpTotal: row.cpTotal || 0
    });
  }, []);

  const executeDeleteTask = async () => {
    if (!confirmDeleteTask?.id || deletingBusy) return;
    setDeletingBusy(true);
    try {
      if (onDeleteTask) {
        await onDeleteTask(confirmDeleteTask);
      } else {
        await api.delete(`/tasks/${confirmDeleteTask.id}`);
        recordDeletedTaskIds([confirmDeleteTask.id]);
        setSelected((prev) => prev.filter((id) => id !== confirmDeleteTask.id));
        reload?.();
      }
      playSound("trash");
      toast.success(`${t("task_delete_success", "Tugas berhasil dihapus permanen")} (${confirmDeleteTask.title})`);
      setConfirmDeleteTask(null);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus tugas"));
    } finally {
      setDeletingBusy(false);
    }
  };

  const humanUsers = useMemo(
    () => users.filter((u) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant"),
    [users]
  );

  const scopeByKey = useMemo(() => {
    const map = new Map();
    const seenKeys = new Set();
    tasks.forEach((taskItem) => {
      if (!taskItem) return;
      const sKey = `${taskItem.board_id || ""}::${taskItem.project_id || ""}::${taskItem.department || ""}`;
      if (seenKeys.has(sKey)) return;
      seenKeys.add(sKey);
      const assigneeScope = getBoardAssigneeScope({
        boards,
        boardId: taskItem.board_id,
        projectId: taskItem.project_id,
        department: taskItem.department,
        users,
        tr: t
      });
      const idSet = new Set(assigneeScope.ids);
      const scopedAssignUsers = humanUsers.filter((u) => idSet.has(u.user_id));
      map.set(sKey, { assigneeScope, scopedAssignUsers });
    });
    return map;
  }, [tasks, boards, users, humanUsers, t]);

  const parseTsFast = (raw) => {
    if (!raw) return 0;
    const ts = Date.parse(raw);
    return Number.isFinite(ts) ? ts : 0;
  };

  const expandedRows = useMemo(() => {
    const out = [];
    for (let ti = 0; ti < tasks.length; ti += 1) {
      const taskItem = tasks[ti];
      const cps = Array.isArray(taskItem.checkpoints) ? taskItem.checkpoints : [];
      const createdTs = parseTsFast(taskItem.created_at || taskItem.updated_at);
      const updatedTs = parseTsFast(taskItem.updated_at || taskItem.created_at);
      const completedTs = parseTsFast(taskItem.completed_at || taskItem.created_at || taskItem.updated_at);
      const numVal = Number(taskItem.number) || 0;
      const reqIds = getReqIds(taskItem);
      const baseAssignees = getAssigneeIds(taskItem);

      if (reportMode === "checkpoint" && cps.length > 0) {
        for (let idx = 0; idx < cps.length; idx += 1) {
          const cp = cps[idx];
          const effAssignees = cp.assignee_id ? [cp.assignee_id] : cp.unassigned ? [] : baseAssignees;
          out.push({
            rowKey: `${taskItem.id}__cp_${cp.id || idx}`,
            task: taskItem,
            cp,
            cpIndex: idx,
            cpTotal: cps.length,
            _createdTs: createdTs,
            _updatedTs: updatedTs,
            _completedTs: completedTs,
            _num: numVal,
            _reqIds: reqIds,
            _effAssignees: effAssignees,
          });
        }
      } else {
        out.push({
          rowKey: taskItem.id,
          task: taskItem,
          cp: null,
          cpIndex: 0,
          cpTotal: 0,
          _createdTs: createdTs,
          _updatedTs: updatedTs,
          _completedTs: completedTs,
          _num: numVal,
          _reqIds: reqIds,
          _effAssignees: baseAssignees,
        });
      }
    }
    return out;
  }, [tasks, reportMode]);

  const sortedRows = useMemo(() => {
    const k = sort.k;
    const dir = sort.dir;
    const isNumericTs = k === "created_at" || k === "updated_at" || k === "completed_at";
    const isNumberCol = k === "number";

    const getRowSortKey = (row) => {
      const taskItem = row.task;
      if (isNumericTs) {
        return k === "updated_at" ? row._updatedTs : k === "completed_at" ? row._completedTs : row._createdTs;
      }
      if (isNumberCol) return row._num;
      if (k === "requestor_id") {
        return row._reqIds.map((id) => userMap[id]?.name).filter(Boolean).join(", ");
      }
      if (k === "assignee_id") {
        return row._effAssignees.map((id) => userMap[id]?.name).filter(Boolean).join(", ");
      }
      if (k === "label_ids") return labelMap[taskItem.label_ids?.[0]]?.name ?? "";
      if (k === "status" || k === "deadline_compliance") {
        return row.cp ? getCheckpointCompliance(row.cp, taskItem) : getTaskCompliance(taskItem);
      }
      return String(taskItem[k] ?? "");
    };

    const keyed = expandedRows.map((row) => ({
      row,
      sk: getRowSortKey(row),
    }));

    keyed.sort((aObj, bObj) => {
      const a = aObj.row;
      const b = bObj.row;
      if (a.task.id === b.task.id) {
        return (a.cpIndex || 0) - (b.cpIndex || 0);
      }
      let cmp = 0;
      if (isNumericTs || isNumberCol) {
        cmp = aObj.sk - bObj.sk;
        if (cmp === 0 && isNumericTs) cmp = a._num - b._num;
      } else {
        cmp = COLLATOR_ID.compare(aObj.sk, bObj.sk);
      }
      if (cmp !== 0) return cmp * dir;
      const tsDiff = b._createdTs - a._createdTs;
      if (tsDiff !== 0) return tsDiff;
      return b._num - a._num;
    });

    return keyed.map((x) => x.row);
  }, [expandedRows, sort.k, sort.dir, userMap, labelMap]);

  const groups = useMemo(() => {
    const withUniqueIds = (arr) =>
      arr.map(([k, name, color, rows]) => {
        const seen = new Set();
        const uniqueIds = [];
        for (let i = 0; i < rows.length; i += 1) {
          const tid = rows[i].task.id;
          if (!seen.has(tid)) {
            seen.add(tid);
            uniqueIds.push(tid);
          }
        }
        return [k, name, color, rows, uniqueIds];
      });

    if (groupBy === "status") {
      const buckets = new Map();
      for (let i = 0; i < statuses.length; i += 1) buckets.set(statuses[i].key, []);
      for (let i = 0; i < sortedRows.length; i += 1) {
        const r = sortedRows[i];
        const bucket = buckets.get(r.task.status);
        if (bucket) bucket.push(r);
      }
      return withUniqueIds(statuses.map((s) => [s.key, s.name, s.color, buckets.get(s.key) || []]));
    }
    if (groupBy === "assignee") {
      const buckets = new Map();
      for (let i = 0; i < sortedRows.length; i += 1) {
        const r = sortedRows[i];
        const uids = r._effAssignees;
        if (!uids.length) {
          let b = buckets.get("");
          if (!b) {
            b = [];
            buckets.set("", b);
          }
          b.push(r);
        } else {
          for (let j = 0; j < uids.length; j += 1) {
            const uid = uids[j];
            let b = buckets.get(uid);
            if (!b) {
              b = [];
              buckets.set(uid, b);
            }
            b.push(r);
          }
        }
      }
      return withUniqueIds(
        Array.from(buckets.entries()).map(([id, rows]) => [
          id || "none",
          userMap[id]?.name || t("table_unassigned", "Belum Ditugaskan"),
          "var(--s-blue)",
          rows,
        ])
      );
    }
    if (groupBy === "department") {
      const buckets = new Map();
      for (let i = 0; i < sortedRows.length; i += 1) {
        const r = sortedRows[i];
        const d = r.task.department || "";
        let b = buckets.get(d);
        if (!b) {
          b = [];
          buckets.set(d, b);
        }
        b.push(r);
      }
      return withUniqueIds(
        Array.from(buckets.entries()).map(([d, rows]) => [
          d || "none",
          d || t("table_no_division", "Tanpa Divisi"),
          "var(--s-green)",
          rows,
        ])
      );
    }
    if (groupBy === "label") {
      const buckets = new Map();
      for (let i = 0; i < sortedRows.length; i += 1) {
        const r = sortedRows[i];
        const lids = r.task.label_ids;
        if (!lids || !lids.length) {
          let b = buckets.get("");
          if (!b) {
            b = [];
            buckets.set("", b);
          }
          b.push(r);
        } else {
          for (let j = 0; j < lids.length; j += 1) {
            const l = lids[j];
            let b = buckets.get(l);
            if (!b) {
              b = [];
              buckets.set(l, b);
            }
            b.push(r);
          }
        }
      }
      return withUniqueIds(
        Array.from(buckets.entries()).map(([l, rows]) => [
          l || "none",
          labelMap[l]?.name || t("table_no_brand", "Tanpa Brand"),
          labelMap[l] ? `${labelMap[l].color}33` : "var(--s-yellow)",
          rows,
        ])
      );
    }
    if (groupBy === "item_type") {
      const buckets = new Map();
      for (let i = 0; i < sortedRows.length; i += 1) {
        const r = sortedRows[i];
        const it = r.task.item_type || "";
        let b = buckets.get(it);
        if (!b) {
          b = [];
          buckets.set(it, b);
        }
        b.push(r);
      }
      return withUniqueIds(
        Array.from(buckets.entries()).map(([it, rows]) => {
          const meta = it ? getItemMeta(it, ws?.item_types) : null;
          return [
            it || "none",
            meta?.name || it || t("table_no_item_type", "Tanpa Jenis Item"),
            meta?.color || "var(--s-blue)",
            rows,
          ];
        })
      );
    }
    return withUniqueIds([["all", null, null, sortedRows]]);
  }, [groupBy, sortedRows, statuses, userMap, labelMap, ws?.item_types, t]);

  const toggleSel = useCallback(
    (id) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
    [setSelected]
  );
  const addRow = useCallback(async (key, title) => {
    const rowScope = getBoardAssigneeScope({ boards, boardId, projectId, users, tr: t });
    const body = { title, ...(boardId ? { board_id: boardId } : {}), ...(projectId ? { project_id: projectId } : {}) };
    if (groupBy === "status") body.status = key;
    if (groupBy === "assignee" && key !== "none") {
      body.assignee_id = key;
      body.assignee_ids = [key];
    } else if (me?.user_id && rowScope.ids.includes(me.user_id)) {
      body.assignee_id = me.user_id;
      body.assignee_ids = [me.user_id];
    } else {
      body.assignee_id = null;
      body.assignee_ids = [];
    }
    if (groupBy === "label" && key !== "none") body.label_ids = [key];
    if (groupBy === "item_type" && key !== "none") body.item_type = key;
    try { await api.post("/tasks", body); reload(); } catch (e) { toast.error(errMsg(e)); }
  }, [boards, boardId, projectId, users, t, groupBy, me?.user_id, reload]);

  const checkpointTasksCount = useMemo(
    () => tasks.filter((x) => Array.isArray(x.checkpoints) && x.checkpoints.length > 0).length,
    [tasks]
  );
  const selectedMonthLabel =
    reportMonth === "all"
      ? t("tasks_period_all_months", "Semua Bulan")
      : (MONTH_OPTIONS.find(([code]) => code === reportMonth)?.[1] || reportMonth);
  const yearTotalCount = yearCounts?.[reportYear] ?? 0;

  return (
    <div data-testid="task-list-view">
      {/* Report Mode Switcher + Monthly Period Filter (Bulan & Tahun) */}
      <div className="mb-3 flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2 print:mb-2">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto print:hidden">
          <div className="grid grid-cols-2 sm:inline-flex h-10 w-full sm:w-auto items-center gap-0.5 rounded-full border bg-surface p-1 shadow-2xs" data-testid="report-mode-switcher">
            <button
              type="button"
              onClick={() => setReportMode("checkpoint")}
              className={`inline-flex h-8 w-full sm:w-auto items-center justify-center gap-1.5 rounded-full px-3 sm:px-3.5 text-xs sm:text-sm font-semibold transition-colors duration-120 cursor-pointer whitespace-nowrap ${
                reportMode === "checkpoint" ? "bg-brand text-white shadow-xs" : "text-sub hover:text-ink hover:bg-surface2"
              }`}
              data-testid="report-mode-checkpoint"
            >
              <Layers size={14} />
              <span className="sm:hidden">{t("tasks_report_checkpoint_short", "Per Tahap PIC")}</span>
              <span className="hidden sm:inline">{t("tasks_report_checkpoint", "Per Tahap PIC")}</span>
            </button>
            <button
              type="button"
              onClick={() => setReportMode("card")}
              className={`inline-flex h-8 w-full sm:w-auto items-center justify-center gap-1.5 rounded-full px-3 sm:px-3.5 text-xs sm:text-sm font-semibold transition-colors duration-120 cursor-pointer whitespace-nowrap ${
                reportMode === "card" ? "bg-brand text-white shadow-xs" : "text-sub hover:text-ink hover:bg-surface2"
              }`}
              data-testid="report-mode-card"
            >
              <LayoutList size={14} />
              <span className="sm:hidden">{t("tasks_report_card_short", "Per Card")}</span>
              <span className="hidden sm:inline">{t("tasks_report_card", "Per Card Tugas")}</span>
            </button>
          </div>

          {onReportMonthChange && onReportYearChange && (
            <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-center gap-1.5" data-testid="list-period-controls">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="btn-ghost group inline-flex h-10 w-full sm:w-auto items-center justify-between sm:justify-start gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-2xs transition-colors duration-120 hover:bg-surface2 focus-visible:outline-none focus-visible:border-brand whitespace-nowrap shrink-0 cursor-pointer min-w-0"
                    data-testid="list-month-btn"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Calendar size={14} className="text-brand shrink-0" />
                      <span className="text-sub font-medium">{t("tasks_period_month_label", "Bulan")}:</span>
                      <span className="truncate">{selectedMonthLabel}</span>
                    </span>
                    <ChevronDown size={14} className="text-sub opacity-75 shrink-0 transition-transform duration-150 group-data-[state=open]:rotate-180" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="bg-surface w-52 max-h-80 overflow-y-auto">
                  <DropdownMenuItem
                    onSelect={() => onReportMonthChange("all")}
                    className={reportMonth === "all" ? "bg-brand/10 text-brand font-semibold" : ""}
                    data-testid="list-month-option-all"
                  >
                    <span className="flex-1">{t("tasks_period_all_months", "Semua Bulan")}</span>
                    <span className="text-[11px] font-semibold text-sub tabular-nums mr-1">{yearTotalCount}</span>
                    {reportMonth === "all" && <Check size={14} className="text-brand shrink-0" />}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {MONTH_OPTIONS.map(([code, label]) => {
                    const isActive = reportMonth === code;
                    const count = monthCounts?.[code] ?? 0;
                    return (
                      <DropdownMenuItem
                        key={code}
                        onSelect={() => onReportMonthChange(code)}
                        className={isActive ? "bg-brand/10 text-brand font-semibold" : ""}
                        data-testid={`list-month-option-${code}`}
                      >
                        <span className="flex-1">{label}</span>
                        <span className={`text-[11px] font-semibold tabular-nums mr-1 ${count > 0 ? "text-ink" : "text-sub/60"}`}>{count}</span>
                        {isActive && <Check size={14} className="text-brand shrink-0" />}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="btn-ghost group inline-flex h-10 w-full sm:w-auto items-center justify-between sm:justify-start gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-2xs transition-colors duration-120 hover:bg-surface2 focus-visible:outline-none focus-visible:border-brand whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                    data-testid="list-year-btn"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span className="text-sub font-medium">{t("tasks_period_year_label", "Tahun")}:</span>
                      <span className="tabular-nums">{reportYear}</span>
                    </span>
                    <ChevronDown size={14} className="text-sub opacity-75 shrink-0 transition-transform duration-150 group-data-[state=open]:rotate-180" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="bg-surface w-40">
                  {(availableReportYears.length ? availableReportYears : [reportYear]).map((yr) => {
                    const isActive = String(reportYear) === String(yr);
                    const count = yearCounts?.[yr] ?? 0;
                    return (
                      <DropdownMenuItem
                        key={yr}
                        onSelect={() => onReportYearChange(String(yr))}
                        className={isActive ? "bg-brand/10 text-brand font-semibold" : ""}
                        data-testid={`list-year-option-${yr}`}
                      >
                        <span className="flex-1 tabular-nums">{yr}</span>
                        <span className={`text-[11px] font-semibold tabular-nums mr-1 ${count > 0 ? "text-ink" : "text-sub/60"}`}>{count}</span>
                        {isActive && <Check size={14} className="text-brand shrink-0" />}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>

        <p className="text-xs font-medium text-sub tabular-nums">
          {t("table_showing_prefix", "Menampilkan")} <b className="text-ink">{expandedRows.length} {t("table_rows_unit", "baris")}</b> · {tasks.length} {t("table_card_unit", "card")}{checkpointTasksCount > 0 ? ` · ${checkpointTasksCount} ${t("table_with_checkpoint_suffix", "dengan checkpoint")}` : ""}{periodLabel ? ` · ${periodLabel}` : ""}
        </p>
      </div>

      {!tasks.length && (
        <div className="mb-3 rounded-2xl border border-dashed p-6 text-center text-sm text-sub" data-testid="task-list-empty">
          <p>
            {archivedLoading
              ? t("common_loading", "Memuat...")
              : periodLabel
              ? `${t("tasks_period_empty_prefix", "Belum ada tugas pada periode")} ${periodLabel}.`
              : t("table_empty_filtered", "Belum ada tugas yang sesuai filter.")}
          </p>
          {!archivedLoading && periodLabel && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 print:hidden">
              {!isCurrentPeriod && onResetToCurrentPeriod && (
                <GhostButton
                  type="button"
                  onClick={onResetToCurrentPeriod}
                  className="h-9 rounded-full px-4 text-xs font-semibold"
                  data-testid="list-reset-current-period-btn"
                >
                  {t("tasks_period_back_current", "Bulan Berjalan")}
                </GhostButton>
              )}
              {reportMonth !== "all" && onReportMonthChange && (
                <GhostButton
                  type="button"
                  onClick={() => onReportMonthChange("all")}
                  className="h-9 rounded-full px-4 text-xs font-semibold"
                  data-testid="list-show-all-months-btn"
                >
                  {t("tasks_period_show_all_months", "Lihat Semua Bulan")}
                </GhostButton>
              )}
            </div>
          )}
        </div>
      )}
      <div className="space-y-5">
        {groups.map(([key, name, color, rows, uniqueTaskIds]) => {
          const headerBg =
            isDarkMode && typeof color === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim())
              ? `${color.trim()}24`
              : color;
          return (
            <section key={key} data-testid={`list-group-${key}`}>
              {name && (
                <button
                  type="button"
                  onClick={() => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className="mb-2 flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[#20283B] dark:text-ink cursor-pointer"
                  style={{ background: headerBg }}
                >
                  {collapsed[key] ? <ChevronRight size={15} className="print:hidden shrink-0" /> : <ChevronDown size={15} className="print:hidden shrink-0" />}
                  <span className="text-sm font-bold text-[#20283B] dark:text-ink">{name}</span>
                  <span className="rounded-full bg-surface px-2 text-xs font-semibold text-ink tabular-nums">{rows.length}</span>
                </button>
              )}
              {!collapsed[key] && (
                <div className="overflow-x-auto rounded-xl border bg-surface">
                  <table className="task-list-table w-full min-w-[780px] md:min-w-0 table-fixed border-collapse text-left" data-testid={`task-sheet-${key}`}>
                    <colgroup>
                      <col key={`${key}_col_num`} style={{ width: `${(4 / total) * 100}%` }} />
                      {visible.map(([k, , w], idx) => (
                        <col key={`${key}_col_${k || idx}`} style={{ width: `${(w / total) * 100}%` }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr className="bg-surface2">
                        <th className="border-b border-r p-0 text-center">
                          <input
                            type="checkbox"
                            checked={uniqueTaskIds.length > 0 && uniqueTaskIds.every((id) => selectedSet.has(id))}
                            onChange={(e) => setSelected((prev) => e.target.checked ? [...new Set([...prev, ...uniqueTaskIds])] : prev.filter((x) => !uniqueTaskIds.includes(x)))}
                            className="accent-[var(--c-accent)] print:hidden cursor-pointer"
                            aria-label="Pilih semua"
                            data-testid={`select-all-${key}`}
                          />
                          <span className="hidden text-[11px] font-bold text-sub print:inline">#</span>
                        </th>
                        {visible.map(([k, l], idx) => (
                          <th key={`${key}_th_${k || idx}`} className="border-b border-r px-2 py-2 last:border-r-0">
                            <button type="button" onClick={() => setSort((prev) => ({ k, dir: prev.k === k ? -prev.dir : 1 }))} className="flex w-full min-w-0 items-center gap-1 text-xs font-bold text-ink cursor-pointer" data-testid={`sort-${k}`}>
                              <span className="truncate">{l}</span>
                              <ArrowUpDown size={10} className={`shrink-0 print:hidden ${sort.k === k ? "text-brand" : "opacity-30"}`} />
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <VirtualizedGroupBody
                      groupKey={key}
                      rows={rows}
                      visible={visible}
                      selectedSet={selectedSet}
                      toggleSel={toggleSel}
                      scopeByKey={scopeByKey}
                      humanUsers={humanUsers}
                      projects={projects}
                      patch={patch}
                      onOpen={onOpen}
                      userMap={userMap}
                      statusesByDept={statusesByDept}
                      wsStatuses={wsStatuses}
                      allStatuses={allStatuses}
                      labels={labels}
                      labelMap={labelMap}
                      itemMetaByKey={itemMetaByKey}
                      customFieldByKey={customFieldByKey}
                      t={t}
                      onAddRow={addRow}
                      ctxRowKey={ctxMenu?.rowKey || null}
                      onRowContextMenu={handleRowContextMenu}
                    />
                  </table>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Right-Click Row Context Menu */}
      {ctxMenu && (() => {
        const target = ctxMenu.task;
        const isSelected = selectedSet.has(target.id);
        const isArchived = Boolean(target.archived);
        const canDeleteTask = Boolean(me?.user_id && getReqIds(target).includes(me.user_id));
        const stageTag = ctxMenu.cp ? ` · ${t("table_stage_prefix", "Tahap")} ${ctxMenu.cpIndex + 1}/${ctxMenu.cpTotal}` : "";
        return (
          <div
            ref={ctxMenuRef}
            style={{ top: ctxMenu.y, left: ctxMenu.x }}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[300] w-60 rounded-2xl border border-border bg-surface p-1.5 text-ink shadow-xl shadow-slate-900/12 dark:shadow-black/45 animate-in fade-in zoom-in-95 duration-100 print:hidden"
            role="menu"
            data-testid="task-list-context-menu"
          >
            <div className="mb-1 border-b border-border/60 px-2.5 py-1.5">
              <p className="truncate text-[11px] font-bold text-sub">
                {target.number_str || "TSK"}{stageTag}{isArchived ? ` · ${t("tasks_view_archived", "Arsip")}` : ""}
              </p>
              <p className="truncate text-xs font-semibold text-ink">{target.title}</p>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setCtxMenu(null);
                onOpen(target.id);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-ink hover:bg-surface2 transition-colors cursor-pointer"
              data-testid="list-ctx-open"
            >
              <ExternalLink size={14} className="text-sub shrink-0" />
              <span className="truncate">{t("table_ctx_open", "Buka Detail Tugas")}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const textToCopy = target.number_str || (target.number ? `#${target.number}` : target.id);
                setCtxMenu(null);
                navigator.clipboard?.writeText(textToCopy).catch(() => {});
                toast.success(`ID ${textToCopy} berhasil disalin`);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-ink hover:bg-surface2 transition-colors cursor-pointer"
              data-testid="list-ctx-copy-id"
            >
              <Copy size={14} className="text-sub shrink-0" />
              <span className="truncate">{t("table_ctx_copy_id", "Salin ID Tugas")}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setCtxMenu(null);
                toggleSel(target.id);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-ink hover:bg-surface2 transition-colors cursor-pointer"
              data-testid="list-ctx-select"
            >
              {isSelected ? <CheckSquare size={14} className="text-brand shrink-0" /> : <Square size={14} className="text-sub shrink-0" />}
              <span className="truncate">{isSelected ? t("table_ctx_deselect", "Batal Pilih") : t("table_ctx_select", "Pilih Baris")}</span>
            </button>

            <div className="-mx-0.5 my-1 h-px bg-border/60" />

            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                setCtxMenu(null);
                playSound("click");
                const nextArchived = !isArchived;
                const ok = await patch(target, {
                  archived: nextArchived,
                  ...(nextArchived ? { archived_at: new Date().toISOString() } : {})
                });
                if (ok) {
                  toast.success(
                    nextArchived
                      ? `${t("task_archive_success", "Tugas berhasil diarsipkan")} (${target.title})`
                      : `${t("task_restore_success", "Tugas berhasil dipulihkan dari arsip")} (${target.title})`
                  );
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors cursor-pointer"
              data-testid="list-ctx-archive"
            >
              {isArchived ? <ArchiveRestore size={14} className="shrink-0" /> : <Archive size={14} className="shrink-0" />}
              <span className="truncate">{isArchived ? t("table_ctx_restore", "Pulihkan dari Arsip") : t("table_ctx_archive", "Arsipkan Tugas")}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={!canDeleteTask}
              title={canDeleteTask ? t("table_ctx_delete", "Hapus Tugas") : "Hanya requestor yang dapat menghapus tugas ini"}
              onClick={() => {
                if (!canDeleteTask) return;
                setCtxMenu(null);
                setConfirmDeleteTask(target);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                canDeleteTask
                  ? "text-[#FF5364] hover:bg-[#FF5364]/10 cursor-pointer"
                  : "text-sub/60 opacity-60 cursor-not-allowed"
              }`}
              data-testid="list-ctx-delete"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Trash2 size={14} className="shrink-0" />
                <span className="truncate">{t("table_ctx_delete", "Hapus Tugas")}</span>
              </span>
              {!canDeleteTask && (
                <span className="shrink-0 text-[10px] font-medium text-sub">
                  {t("table_ctx_delete_req_only", "Hanya requestor")}
                </span>
              )}
            </button>
          </div>
        );
      })()}

      {/* Permanent Task Delete Confirmation Dialog */}
      <Dialog open={Boolean(confirmDeleteTask)} onOpenChange={(v) => !v && !deletingBusy && setConfirmDeleteTask(null)}>
        <DialogContent className="bg-surface rounded-3xl max-w-sm" data-testid="list-task-delete-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FF5364]/12 text-[#FF5364]">
                <Trash2 size={16} />
              </span>
              <span>{t("task_delete_confirm_title", "Hapus Tugas Permanen?")}</span>
            </DialogTitle>
            <DialogDescription className="pt-1 text-xs leading-relaxed">
              Tugas{" "}
              {confirmDeleteTask?.number_str ? <b className="text-ink">{confirmDeleteTask.number_str} · </b> : null}
              <b className="text-ink">"{confirmDeleteTask?.title}"</b>{" "}
              {Array.isArray(confirmDeleteTask?.checkpoints) && confirmDeleteTask.checkpoints.length > 0
                ? `beserta ${confirmDeleteTask.checkpoints.length} tahap checkpoint di dalamnya `
                : ""}
              akan dihapus permanen dan tidak dapat dipulihkan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2 pt-2">
            <GhostButton
              type="button"
              disabled={deletingBusy}
              onClick={() => setConfirmDeleteTask(null)}
              className="h-9 rounded-full px-4 text-xs font-semibold"
              data-testid="cancel-list-task-delete-btn"
            >
              {t("tasks_cancel_btn", "Batal")}
            </GhostButton>
            <AccentButton
              type="button"
              disabled={deletingBusy}
              onClick={executeDeleteTask}
              className="h-9 rounded-full bg-[#FF5364] hover:bg-[#e64454] px-4 text-xs font-semibold text-white whitespace-nowrap"
              data-testid="confirm-list-task-delete-btn"
            >
              {deletingBusy ? t("common_deleting", "Menghapus...") : t("task_delete_confirm_btn", "Ya, Hapus Permanen")}
            </AccentButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
});

export default ListView;
