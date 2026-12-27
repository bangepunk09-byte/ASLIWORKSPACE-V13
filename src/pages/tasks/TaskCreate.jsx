import { useEffect, useMemo, useState } from "react";
import { Paperclip, Link2, X, Plus, Layers } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";
import { roomStorageKey } from "../../lib/roomContext";
import { useApp } from "../../context/AppContext";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import { AppSelect } from "../../components/ui/select";
import { DatePicker, TimePicker } from "../../components/ui/date-picker";
import RichEditor from "../../components/RichEditor";
import { inp, UserSelect, MultiUserSelect, PrioritySelect, StatusSelect, LabelPicker, ItemPicker, ColorPicker, AttachmentList, useUploader, ListEditor, getItemTypesForDivision } from "./fields";
import { getBoardAssigneeScope, getHumanUsers, isBoardCollaborative } from "./boardScope";
import { CheckpointPresetBar } from "./Checkpoints";
import { playSound } from "../../lib/sound";
import SmartLinkChip from "../../components/SmartLinkChip";
import { formatSmartLinkMarkdown, normalizeExplicitLinkInput, parseLinkEntry, resolveSmartLinkMeta } from "../../lib/smartLinks";
import { useDraftPersistence } from "../../hooks/useDraft";
import { clearDraft, readDraft } from "../../lib/draftStorage";

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const blank = (me, d = {}) => {
  const explicitAssignees = Array.isArray(d?.assignee_ids) && d.assignee_ids.length
    ? d.assignee_ids.filter(Boolean)
    : (d?.assignee_id ? [d.assignee_id] : []);
  return {
    title: "",
    description: "",
    requestor_ids: me?.user_id ? [me.user_id] : ["user_admin1"],
    assignee_id: explicitAssignees[0] || null,
    assignee_ids: explicitAssignees,
    priority: "medium",
    deadline_date: "",
    deadline_time: "",
    start_date: d?.start_date || todayYmd(),
    project_id: d?.project_id || "",
    department: d?.department || "",
    board_id: d?.board_id || "",
    label_ids: d?.label_ids || [],
    item_type: null,
    link_url: "",
    collaborator_ids: [],
    checkpoints: d?.checkpoints || [],
    checklist: [],
    subtasks: [],
    links: [],
    attachments: [],
    estimate: "",
    card_color: null,
    card_style: "accent",
    custom: {},
    status: d?.status || "todo"
  };
};

function Row({ label, children, hint, required = false }) {
  return (
    <div className="grid w-full min-w-0 items-start gap-1 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-3">
      <div className="pt-2 min-w-0">
        <span className="block text-xs font-semibold text-sub">
          {label}
          {required && <span className="ml-0.5 text-[#FF5364]" aria-hidden="true">*</span>}
        </span>
        {hint && <span className="block text-[10px] text-slate-400 leading-tight">{hint}</span>}
      </div>
      <div className="min-w-0 w-full max-w-full">{children}</div>
    </div>
  );
}

export function toDeadline(date, time) {
  if (!date) return null;
  return new Date(`${date}T${time || "17:00"}`).toISOString();
}

function CheckpointCreator({
  checkpoints = [],
  onChange,
  members,
  pendingIds = [],
  emptyMessage,
  defaultPic = null,
  department = "",
  boardId = "",
  projectId = "",
  boardName = "",
  isProjectBoard = false,
}) {
  const { t: tr } = useApp();
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  const [pic, setPic] = useState(null);

  const applyPreset = (items) => {
    const newItems = items.map((t, idx) => ({
      id: `cp_preset_${Date.now()}_${idx}`,
      title: t,
      assignee_id: defaultPic || null,
      unassigned: false,
      deadline: "",
      done: false
    }));
    onChange([...checkpoints, ...newItems]);
  };

  const add = () => {
    if (!title.trim()) return;
    onChange([
      ...checkpoints,
      {
        id: `cp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        title: title.trim(),
        assignee_id: pic || defaultPic || null,
        unassigned: false,
        deadline: deadline || "",
        done: false
      }
    ]);
    setTitle("");
    setDeadline("");
    setPic(null);
  };

  const remove = (id) => {
    onChange(checkpoints.filter((c) => (c.id || c) !== id));
  };

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden space-y-3 rounded-2xl border border-slate-200 bg-surface2/60 p-3 sm:p-3.5 dark:border-slate-800" data-testid="task-create-checkpoints">
      {/* Preset & Custom Template quick actions */}
      <CheckpointPresetBar
        onApply={applyPreset}
        currentCheckpoints={checkpoints}
        department={department}
        boardId={boardId}
        projectId={projectId}
        boardName={boardName}
        isProjectBoard={isProjectBoard}
        testidPrefix="preset-btn"
      />

      {/* Added Checkpoints List — 1 line per checkpoint */}
      {checkpoints.length > 0 && (
        <div className="space-y-1.5 pt-1 min-w-0">
          <div className="flex items-center justify-between text-xs font-semibold text-sub">
            <span className="flex items-center gap-1 text-brand"><Layers size={13} /> {tr("cp_active_label", "Checkpoint Aktif")} · {checkpoints.length}</span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[11px] font-semibold text-[#FF5364] hover:underline cursor-pointer"
            >
              {tr("cp_clear_all", "Hapus Semua")}
            </button>
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto overflow-x-hidden pr-0.5">
            {checkpoints.map((c, idx) => (
              <div
                key={c.id || idx}
                className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-surface px-2.5 py-2 sm:py-1.5 text-xs dark:border-slate-800 shadow-xs min-w-0"
              >
                <div className="flex items-center gap-1.5 flex-1 basis-full sm:basis-0 min-w-0">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 font-bold text-brand text-[10px]">
                    {idx + 1}
                  </span>
                  <input
                    value={c.title}
                    onChange={(e) =>
                      onChange(checkpoints.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item)))
                    }
                    className="min-w-0 w-full flex-1 bg-transparent font-medium text-slate-800 dark:text-slate-200 outline-none truncate"
                  />
                </div>
                <div className="flex items-center gap-1.5 w-full sm:w-auto pl-6 sm:pl-0 shrink-0">
                  <DatePicker
                    compact
                    value={c.deadline ? String(c.deadline).slice(0, 10) : ""}
                    onChange={(val) =>
                      onChange(checkpoints.map((item, i) => (i === idx ? { ...item, deadline: val || "" } : item)))
                    }
                    placeholder={tr("cp_deadline_ph", "Deadline")}
                    title="Deadline checkpoint"
                    className="h-7 flex-1 sm:flex-initial sm:w-[104px] shrink-0 rounded-lg border bg-surface2 px-2 text-[11px] font-medium"
                    data-testid={`task-create-cp-deadline-${idx}`}
                  />
                  <div className="flex-1 sm:flex-initial sm:w-[106px] shrink-0">
                    <UserSelect
                      value={c.assignee_id || (!c.unassigned ? defaultPic : null)}
                      ids={members}
                      pendingIds={pendingIds}
                      emptyMessage={emptyMessage}
                      onChange={(v) =>
                        onChange(
                          checkpoints.map((item, i) =>
                            i === idx ? { ...item, assignee_id: v, unassigned: !v } : item
                          )
                        )
                      }
                      placeholder={tr("cp_pic_ph", "PIC")}
                      className="h-7 w-full rounded-lg border bg-surface2 pl-2 pr-5 text-[11px] font-semibold outline-none truncate"
                      testid={`task-create-cp-pic-${idx}`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(c.id || idx)}
                    className="text-sub hover:text-[#FF5364] p-1 transition-colors shrink-0 cursor-pointer"
                    aria-label="Hapus checkpoint"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Input new checkpoint */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 pt-1 min-w-0">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={tr("cp_add_ph", "Tambah checkpoint baru…")}
          className="h-9 min-w-0 w-full flex-1 basis-full sm:basis-0 rounded-xl border bg-surface px-3 text-xs outline-none focus:border-brand"
          data-testid="task-create-checkpoint-input"
        />
        <DatePicker
          compact
          value={deadline}
          onChange={setDeadline}
          placeholder={tr("cp_deadline_ph", "Deadline")}
          title="Deadline checkpoint"
          className="h-9 flex-1 sm:flex-initial sm:w-[108px] shrink-0 rounded-xl border bg-surface px-2.5 text-[11px] font-medium"
          data-testid="task-create-checkpoint-deadline"
        />
        <div className="flex-1 sm:flex-initial sm:w-[108px] shrink-0">
          <UserSelect
            value={pic}
            ids={members}
            pendingIds={pendingIds}
            emptyMessage={emptyMessage}
            onChange={setPic}
            placeholder={tr("cp_pic_ph", "PIC")}
            className="h-9 w-full rounded-xl border bg-surface pl-2.5 pr-5 text-xs font-semibold outline-none truncate"
            testid="task-create-checkpoint-pic"
          />
        </div>
        <button
          type="button"
          onClick={add}
          disabled={!title.trim()}
          title={tr("cp_add_btn", "Tambah")}
          aria-label={tr("cp_add_btn", "Tambah")}
          className="btn-accent flex h-9 w-9 items-center justify-center p-0 text-xs font-semibold disabled:opacity-40 shrink-0 cursor-pointer"
          data-testid="task-create-checkpoint-add-btn"
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

export default function TaskCreate({ open, onOpenChange, preset, defaults, onCreated }) {
  const { me, ws, users, statuses: wsStatuses, getStatusesForDivision, t: tr } = useApp();
  const [f, setF] = useState(() => blank(me, defaults));
  const [boards, setBoards] = useState(() => {
    try {
      const cached = localStorage.getItem(roomStorageKey("circle_boards_cache"));
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [link, setLink] = useState("");
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ label_ids: false, item_type: false });
  const taskDraftScope = preset?.conversation_id
    ? `task:create:conv:${preset.conversation_id}`
    : preset?.project_id
    ? `task:create:proj:${preset.project_id}`
    : "task:create";
  const setAtt = (fn) => setF((x) => ({ ...x, attachments: fn(x.attachments) }));
  const { pick, input } = useUploader(setAtt);

  const hasTaskDraftContent = (val) => {
    if (!val || typeof val !== "object") return false;
    return Boolean(
      String(val.title || "").trim() ||
      String(val.description || "").replace(/<[^>]*>/g, "").trim() ||
      (Array.isArray(val.checkpoints) && val.checkpoints.length > 0) ||
      (Array.isArray(val.links) && val.links.length > 0) ||
      (Array.isArray(val.attachments) && val.attachments.length > 0) ||
      String(val.link_url || "").trim() ||
      String(val.estimate || "").trim()
    );
  };

  const { clearDraft: clearTaskCreateDraft } = useDraftPersistence({
    scopeKey: open ? taskDraftScope : null,
    userId: me?.user_id,
    value: f,
    enabled: Boolean(open && me?.user_id),
    isDirty: hasTaskDraftContent,
    onRestore: (saved) => {
      if (saved && saved.value && typeof saved.value === "object") {
        setF((prev) => ({ ...prev, ...saved.value }));
      } else if (!preset) {
        const fresh = applyBoardDefaults(blank(me, defaults), boards);
        setF(fresh);
      }
    },
  });

  const humanUsers = useMemo(() => getHumanUsers(users), [users]);

  const applyBoardDefaults = (initialObj, boardsList) => {
    const list = Array.isArray(boardsList) ? boardsList : [];
    let resolvedBoardId = initialObj.board_id || "";
    if (!resolvedBoardId && list.length > 0) {
      if (initialObj.project_id) {
        const linkedProjectBoard =
          list.find((b) => b.project_id === initialObj.project_id) ||
          list.find((b) => isBoardCollaborative(b));
        resolvedBoardId = linkedProjectBoard?.id || "";
      } else {
        const deptLower = String(me?.department || "").trim().toLowerCase();
        const myDivBoard = deptLower
          ? list.find(
              (b) =>
                b.department &&
                b.department.toLowerCase() === deptLower &&
                !isBoardCollaborative(b) &&
                (String(b.id || "").startsWith("brd_div_") || b.id === "board_sales_pipeline" || b.system_key === "sales_pipeline")
            ) ||
            list.find((b) => b.department && b.department.toLowerCase() === deptLower && !isBoardCollaborative(b))
          : null;
        resolvedBoardId = myDivBoard?.id || list[0]?.id || "";
      }
    }
    const targetBoard = list.find((b) => b.id === resolvedBoardId) || null;
    const resolvedDept = targetBoard ? (targetBoard.department || initialObj.department || "") : initialObj.department;
    const scope = getBoardAssigneeScope({
      board: targetBoard,
      boards: list,
      boardId: resolvedBoardId,
      projectId: initialObj.project_id,
      department: resolvedDept,
      users,
      tr
    });
    const allowedSet = new Set(scope.ids);
    let nextAssignees = (initialObj.assignee_ids || []).filter((uid) => allowedSet.has(uid));
    if (nextAssignees.length === 0 && !defaults?.assignee_ids && !defaults?.assignee_id && me?.user_id && allowedSet.has(me.user_id)) {
      nextAssignees = [me.user_id];
    }
    let nextRequestors = (initialObj.requestor_ids || []).filter((uid) => allowedSet.has(uid));
    if (nextRequestors.length === 0) {
      if (me?.user_id && allowedSet.has(me.user_id)) {
        nextRequestors = [me.user_id];
      } else if (scope.ids.length > 0) {
        nextRequestors = [scope.ids[0]];
      }
    }
    return {
      ...initialObj,
      board_id: resolvedBoardId,
      department: resolvedDept,
      requestor_ids: nextRequestors,
      assignee_ids: nextAssignees,
      assignee_id: nextAssignees[0] || null
    };
  };

  const activeTargetBoard = useMemo(() => boards.find((b) => b.id === f.board_id) || null, [boards, f.board_id]);
  const statuses = useMemo(() => {
    const divName = f.department || activeTargetBoard?.department || me?.department || "";
    return getStatusesForDivision ? getStatusesForDivision(divName) : wsStatuses;
  }, [getStatusesForDivision, f.department, activeTargetBoard?.department, me?.department, wsStatuses]);

  useEffect(() => {
    if (open) {
      const initial = { ...blank(me, defaults), ...(preset || {}) };
      if ((!initial.assignee_ids || !initial.assignee_ids.length) && initial.assignee_id) {
        initial.assignee_ids = [initial.assignee_id];
      }
      const next = applyBoardDefaults(initial, boards);
      const divStatuses = getStatusesForDivision
        ? getStatusesForDivision(next.department || me?.department || "")
        : wsStatuses;
      const requestedStatus = preset?.status || defaults?.status || next.status;
      next.status = requestedStatus && divStatuses.some((s) => s.key === requestedStatus)
        ? requestedStatus
        : (divStatuses?.[0]?.key || "todo");
      const savedDraft = !preset ? readDraft(taskDraftScope, { userId: me?.user_id }) : null;
      const mergedDraft = savedDraft?.value && typeof savedDraft.value === "object"
        ? { ...next, ...savedDraft.value }
        : next;
      setF(mergedDraft);
      setFieldErrors({ label_ids: false, item_type: false });
      setLink("");
      setMore(false);
      api.get("/boards").then((r) => {
        const list = Array.isArray(r.data) ? r.data : [];
        setBoards(list);
        try { localStorage.setItem(roomStorageKey("circle_boards_cache"), JSON.stringify(list)); } catch {}
        setF((prev) => applyBoardDefaults(prev, list));
      }).catch(() => {});
    }
  }, [open, defaults?.status, preset?.status]); // eslint-disable-line

  useEffect(() => {
    if (!open || !Array.isArray(statuses) || statuses.length === 0) return;
    if (!f.status || !statuses.some((s) => s.key === f.status)) {
      setF((prev) => ({ ...prev, status: statuses[0]?.key || "todo" }));
    }
  }, [open, statuses, f.status]);

  const assigneeScope = useMemo(
    () =>
      getBoardAssigneeScope({
        boards,
        boardId: f.board_id,
        projectId: f.project_id,
        department: f.department,
        users,
        tr
      }),
    [boards, f.board_id, f.project_id, f.department, users, tr]
  );
  const members = assigneeScope.ids;

  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));

  const toggleRequestor = (uid) => {
    const curr = f.requestor_ids || [];
    if (curr.includes(uid)) {
      if (curr.length === 1) return toast.error(tr("task_min_requestor_err", "Minimal harus ada 1 requestor"));
      setF((x) => ({ ...x, requestor_ids: curr.filter((id) => id !== uid) }));
    } else {
      setF((x) => ({ ...x, requestor_ids: [...curr, uid] }));
    }
  };

  const submit = async (e) => {
    e?.preventDefault();
    if (!f.title.trim()) return toast.error(tr("task_title_required_err", "Judul tugas wajib diisi"));
    const missingBrand = !Array.isArray(f.label_ids) || f.label_ids.length === 0;
    const missingItemType = !String(f.item_type || "").trim();
    if (missingBrand || missingItemType) {
      setFieldErrors({ label_ids: missingBrand, item_type: missingItemType });
      if (missingBrand && missingItemType) {
        return toast.error(tr("task_brand_item_required_err", "IP / Brand dan Jenis Item wajib diisi"));
      }
      if (missingBrand) {
        return toast.error(tr("task_brand_required_err", "IP / Brand wajib diisi"));
      }
      return toast.error(tr("task_item_type_required_err", "Jenis Item wajib diisi"));
    }
    setFieldErrors({ label_ids: false, item_type: false });
    setBusy(true);
    try {
      const cpPics = (f.checkpoints || []).map((c) => c?.assignee_id).filter(Boolean);
      let assigneeIds = Array.isArray(f.assignee_ids) && f.assignee_ids.length
        ? f.assignee_ids.filter(Boolean)
        : (f.assignee_id ? [f.assignee_id] : []);
      if (assigneeIds.length === 0 && cpPics.length > 0) {
        assigneeIds = Array.from(new Set(cpPics));
      }
      const primaryAssigneeId = assigneeIds[0] || null;
      const normalizedCheckpoints = (f.checkpoints || []).map((c) =>
        c && !c.assignee_id && !c.unassigned && primaryAssigneeId
          ? { ...c, assignee_id: primaryAssigneeId }
          : c
      );
      const myUserId = me?.user_id || "user_admin1";
      const reqIds = f.requestor_ids && f.requestor_ids.length ? f.requestor_ids : [myUserId];

      const { deadline_date, deadline_time, ...rest } = f;
      const { data } = await api.post("/tasks", {
        ...rest,
        checkpoints: normalizedCheckpoints,
        status: f.status || statuses?.[0]?.key || "todo",
        board_id: f.board_id || "",
        assignee_id: primaryAssigneeId,
        assignee_ids: assigneeIds,
        requestor_ids: reqIds,
        reviewer_ids: reqIds,
        project_id: f.project_id || null,
        deadline: toDeadline(deadline_date, deadline_time),
        deadline_has_time: !!deadline_time,
        start_date: f.start_date || todayYmd(),
        estimate: f.estimate || null
      });
      const invited = Array.isArray(data?.newly_invited_assignees) ? data.newly_invited_assignees : [];
      if (invited.length > 0) {
        const names = invited.map((x) => x.name).filter(Boolean).join(", ");
        toast.success(`Tugas ${data.number_str || ""} dibuat & PIC ditambahkan (${names}). Konfirmasi dikirim via pesan langsung.`);
      } else {
        toast.success(`Tugas ${data.number_str || ""} berhasil dibuat!`);
      }
      playSound("task_create");
      clearTaskCreateDraft();
      clearDraft(taskDraftScope, { userId: me?.user_id });
      setF(applyBoardDefaults(blank(me, defaults), boards));
      setFieldErrors({ label_ids: false, item_type: false });
      setLink("");
      setMore(false);
      setBusy(false);
      onOpenChange(false);
      onCreated?.(data);
    } catch (er) {
      toast.error(errMsg(er));
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full max-w-full overflow-y-auto overflow-x-hidden bg-surface p-0 sm:max-w-3xl" data-testid="task-create-panel">
        <form onSubmit={submit} className="flex min-h-full w-full max-w-full min-w-0 flex-col overflow-x-hidden">
          <SheetHeader className="flex flex-row items-center justify-between border-b px-4 py-3.5 sm:p-5">
            <SheetTitle>{tr("task_create_title", "Buat Tugas Baru")}</SheetTitle>
            {hasTaskDraftContent(f) && (
              <button
                type="button"
                onClick={() => {
                  clearTaskCreateDraft();
                  setF(applyBoardDefaults(blank(me, defaults), boards));
                  setFieldErrors({ label_ids: false, item_type: false });
                }}
                className="btn-ghost h-8 rounded-full px-3 text-xs font-semibold text-sub hover:text-[#FF5364] transition-colors cursor-pointer"
                data-testid="task-create-clear-draft-btn"
              >
                {tr("draft_reset_form", "Reset draf")}
              </button>
            )}
          </SheetHeader>
          <div className="flex-1 w-full max-w-full min-w-0 space-y-4 p-4 sm:p-5 overflow-x-hidden">
            <input autoFocus value={f.title} onChange={set("title")} placeholder={tr("task_create_title_ph", "Judul tugas...")} className="w-full bg-transparent text-xl sm:text-2xl font-bold outline-none placeholder:text-sub" data-testid="task-title-input" />
            <RichEditor value={f.description} onChange={set("description")} testid="task-description-editor" />
            
            {/* Multiple Requestors — restricted to selected Board members + invited members */}
            <Row label={tr("task_field_requestor", "Requestor")}>
              <div className="flex flex-wrap gap-1.5" data-testid="task-requestor-list">
                {humanUsers
                  .filter((u) => members.includes(u.user_id))
                  .map((u) => {
                    const isSelected = (f.requestor_ids || []).includes(u.user_id);
                    return (
                      <button
                        type="button"
                        key={u.user_id}
                        onClick={() => toggleRequestor(u.user_id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all cursor-pointer ${
                          isSelected
                            ? "border-[var(--c-accent)] bg-brand text-white shadow-sm"
                            : "border-slate-200 bg-surface hover:bg-surface2 text-slate-700 dark:text-slate-200"
                        }`}
                        data-testid={`requestor-toggle-${u.user_id}`}
                      >
                        <span>{u.name.split(" ")[0]}</span>
                        {isSelected && <span>✓</span>}
                      </button>
                    );
                  })}
              </div>
            </Row>

            <Row label={tr("task_field_board", "Board")}>
              <AppSelect
                value={f.board_id || ""}
                onChange={(e) => {
                  const bid = e.target.value;
                  const b = boards.find((x) => x.id === bid) || null;
                  const nextDept = b ? (b.department || "") : "";
                  const nextProjectId = b?.project_id || "";
                  const nextScope = getBoardAssigneeScope({
                    board: b,
                    boards,
                    boardId: bid,
                    projectId: nextProjectId || f.project_id,
                    department: nextDept,
                    users,
                    tr
                  });
                  const allowedSet = new Set(nextScope.ids);
                  setF((prev) => {
                    const filteredAssignees = (prev.assignee_ids || []).filter((uid) => allowedSet.has(uid));
                    const filteredRequestors = (prev.requestor_ids || []).filter((uid) => allowedSet.has(uid));
                    const nextRequestors = filteredRequestors.length > 0
                      ? filteredRequestors
                      : (me?.user_id && allowedSet.has(me.user_id)
                          ? [me.user_id]
                          : (nextScope.ids[0] ? [nextScope.ids[0]] : []));
                    const filteredCps = (prev.checkpoints || []).map((c) =>
                      c && c.assignee_id && !allowedSet.has(c.assignee_id)
                        ? { ...c, assignee_id: null }
                        : c
                    );
                    const nextDivItems = getItemTypesForDivision(ws, nextDept);
                    const currentItemStillValid =
                      prev.item_type &&
                      nextDivItems.some(
                        (it) => String(it?.name || "").trim().toLowerCase() === String(prev.item_type || "").trim().toLowerCase()
                      );
                    return {
                      ...prev,
                      board_id: bid,
                      project_id: nextProjectId || (isBoardCollaborative(b) ? prev.project_id : ""),
                      department: nextDept,
                      item_type: currentItemStillValid ? prev.item_type : null,
                      requestor_ids: nextRequestors,
                      assignee_ids: filteredAssignees,
                      assignee_id: filteredAssignees[0] || null,
                      checkpoints: filteredCps
                    };
                  });
                  setFieldErrors((er) => ({ ...er, item_type: false }));
                }}
                className={inp}
                data-testid="task-board-select"
              >
                {(f.project_id || boards.length === 0) && (
                  <option value="">{tr("task_collab_project_mode", "Mode Project Kolaborasi")}</option>
                )}
                {boards.filter((b) => !isBoardCollaborative(b)).length > 0 && (
                  <optgroup label={tr("board_group_divisi", "Board Divisi")}>
                    {boards.filter((b) => !isBoardCollaborative(b)).map((b) => {
                      const isPrimary =
                        String(b.id || "").startsWith("brd_div_") ||
                        b.id === "board_sales_pipeline" ||
                        b.system_key === "sales_pipeline";
                      const showDept =
                        !isPrimary &&
                        b.department &&
                        !String(b.name || "").toLowerCase().includes(String(b.department || "").toLowerCase());
                      return (
                        <option key={b.id} value={b.id}>
                          {b.name}{showDept ? ` (${b.department})` : ""}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {boards.filter((b) => isBoardCollaborative(b)).length > 0 && (
                  <optgroup label={tr("board_group_proyek", "Project / Kolaborasi")}>
                    {boards.filter((b) => isBoardCollaborative(b)).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} · {tr("board_project_tag", "Project")}
                      </option>
                    ))}
                  </optgroup>
                )}
              </AppSelect>
            </Row>

            <Row label={tr("task_field_status", "Status")}>
              <StatusSelect
                value={f.status || statuses?.[0]?.key || "todo"}
                onChange={set("status")}
                statuses={statuses}
                testid="task-status-select"
              />
            </Row>

            <Row label={tr("task_field_assignee", "Assignee")}>
              {(() => {
                const selectedAssignees = f.assignee_ids || (f.assignee_id ? [f.assignee_id] : []);
                const pendingOtherIds = selectedAssignees.filter((uid) => uid && me?.user_id && uid !== me.user_id);
                return (
                  <div className="space-y-1">
                    <MultiUserSelect
                      value={selectedAssignees}
                      onChange={(ids) =>
                        setF((prev) => {
                          const prevPrimary = prev.assignee_ids?.[0] || prev.assignee_id || null;
                          const nextPrimary = ids[0] || null;
                          const updatedCps = (prev.checkpoints || []).map((c) => {
                            if (!c || c.unassigned) return c;
                            if (!c.assignee_id || (prevPrimary && c.assignee_id === prevPrimary && nextPrimary && !ids.includes(c.assignee_id))) {
                              return { ...c, assignee_id: nextPrimary };
                            }
                            return c;
                          });
                          return { ...prev, assignee_ids: ids, assignee_id: nextPrimary, checkpoints: updatedCps };
                        })
                      }
                      ids={members}
                      pendingIds={pendingOtherIds}
                      scopeLabel={assigneeScope.scopeLabel}
                      emptyMessage={assigneeScope.emptyMessage}
                      testid="task-assignee-select"
                    />
                    {pendingOtherIds.length > 0 && (
                      <p className="px-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        Nama berwarna oranye akan menunggu konfirmasi DM dari rekan terkait.
                      </p>
                    )}
                  </div>
                );
              })()}
            </Row>
            <Row label={tr("task_field_priority", "Prioritas")}><PrioritySelect value={f.priority} onChange={set("priority")} testid="task-priority-select" /></Row>
            <Row label={tr("task_field_start_date", "Tanggal Mulai")} hint={tr("task_field_start_date_hint", "Otomatis tgl dibuat")}><DatePicker value={f.start_date} onChange={(val) => set("start_date")(val || todayYmd())} placeholder={tr("task_start_date_ph", "Otomatis hari ini")} className={inp} data-testid="task-start-date-input" /></Row>
            <Row label={tr("task_field_deadline", "Deadline")}><div className="flex gap-2"><DatePicker value={f.deadline_date} onChange={set("deadline_date")} placeholder={tr("task_deadline_date_ph", "Pilih tanggal")} className={inp} data-testid="task-deadline-input" /><TimePicker value={f.deadline_time} onChange={set("deadline_time")} placeholder={tr("task_deadline_time_ph", "Jam")} className={`${inp} w-32 shrink-0`} data-testid="task-deadline-time-input" /></div></Row>

            {/* Checkpoints */}
            <Row label={tr("task_field_checkpoint", "Checkpoint")} hint={tr("task_field_checkpoint_hint", "Ukur progres tugas per checkpoint")}>
              <CheckpointCreator
                checkpoints={f.checkpoints}
                onChange={set("checkpoints")}
                members={members}
                pendingIds={(f.checkpoints || []).map((c) => c?.assignee_id).concat(f.assignee_ids || []).filter((uid) => uid && me?.user_id && uid !== me.user_id)}
                emptyMessage={assigneeScope.emptyMessage}
                defaultPic={f.assignee_ids?.[0] || f.assignee_id || null}
                department={f.department || activeTargetBoard?.department || ""}
                boardId={f.board_id || activeTargetBoard?.id || ""}
                projectId={f.project_id || activeTargetBoard?.project_id || ""}
                boardName={activeTargetBoard?.name || ""}
                isProjectBoard={Boolean(
                  isBoardCollaborative(activeTargetBoard) ||
                    f.project_id ||
                    ["semua divisi", "all", "kolaborasi", "all divisions"].includes(
                      String(f.department || activeTargetBoard?.department || "").trim().toLowerCase()
                    )
                )}
              />
            </Row>

            <Row label={tr("task_field_brand", "IP / Brand")} required>
              <div className="space-y-1">
                <LabelPicker
                  value={f.label_ids}
                  onChange={(nextIds) => {
                    set("label_ids")(nextIds);
                    if (Array.isArray(nextIds) && nextIds.length > 0) {
                      setFieldErrors((er) => (er.label_ids ? { ...er, label_ids: false } : er));
                    }
                  }}
                  department={f.department || activeTargetBoard?.department || ""}
                  error={fieldErrors.label_ids}
                  testid="task-label-picker"
                />
                {fieldErrors.label_ids && (
                  <p className="px-0.5 text-[11px] font-medium text-[#FF5364]" data-testid="task-label-error">
                    {tr("task_brand_required_err", "IP / Brand wajib diisi")}
                  </p>
                )}
              </div>
            </Row>
            <Row label={tr("task_field_item_type", "Jenis Item")} required>
              <div className="space-y-1">
                <ItemPicker
                  value={f.item_type}
                  onChange={(nextType) => {
                    set("item_type")(nextType);
                    if (String(nextType || "").trim()) {
                      setFieldErrors((er) => (er.item_type ? { ...er, item_type: false } : er));
                    }
                  }}
                  department={f.department || activeTargetBoard?.department || ""}
                  error={fieldErrors.item_type}
                  testid="task-item-picker"
                />
                {fieldErrors.item_type && (
                  <p className="px-0.5 text-[11px] font-medium text-[#FF5364]" data-testid="task-item-error">
                    {tr("task_item_type_required_err", "Jenis Item wajib diisi")}
                  </p>
                )}
              </div>
            </Row>
            <Row label={tr("task_field_link_url", "Preview")}>
              <div className="space-y-1.5">
                <input value={f.link_url} onChange={set("link_url")} placeholder="https://…" className={inp} data-testid="task-link-input" />
                {normalizeExplicitLinkInput(f.link_url) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <SmartLinkChip href={normalizeExplicitLinkInput(f.link_url)} autoResolve />
                    <a
                      href={normalizeExplicitLinkInput(f.link_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-surface px-2 text-[11px] font-semibold text-brand hover:bg-brand/10 transition-colors"
                    >
                      Buka Preview ↗
                    </a>
                  </div>
                )}
              </div>
            </Row>
            <Row label={tr("task_field_attachments", "Lampiran")}><div className="space-y-2"><AttachmentList items={f.attachments} onRemove={(a) => setAtt((x) => (Array.isArray(x) ? x : []).filter((y) => (a?.id && y?.id ? y.id !== a.id : a?.url && y?.url ? y.url !== a.url : y !== a)))} /><button type="button" onClick={pick} className="flex items-center gap-1.5 text-sm font-semibold text-brand" data-testid="task-add-attachment-btn"><Paperclip size={14} />{tr("task_add_attachment_btn", "Tambah gambar atau dokumen")}</button>{input}</div></Row>
            {!more ? <button type="button" onClick={() => setMore(true)} className="text-sm font-semibold text-sub hover:text-ink" data-testid="task-more-fields-btn">{tr("task_more_fields_btn", "+ Field lainnya")}</button> : <>
              <Row label={tr("task_field_collaborators", "Kolaborator")}><div className="flex flex-wrap gap-1">{humanUsers.map((u) => { const on = f.collaborator_ids.includes(u.user_id); return <button type="button" key={u.user_id} onClick={() => set("collaborator_ids")(on ? f.collaborator_ids.filter((x) => x !== u.user_id) : [...f.collaborator_ids, u.user_id])} className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-[var(--c-accent)] bg-soft-red" : ""}`}>{u.name.split(" ")[0]}</button>; })}</div></Row>
              <Row label={tr("task_field_checklist", "Checklist")}><ListEditor items={f.checklist} onChange={set("checklist")} placeholder={tr("task_checklist_add_ph", "Tambah item checklist")} testid="task-checklist-editor" /></Row>
              <Row label={tr("task_field_subtasks", "Subtugas")}><ListEditor items={f.subtasks} onChange={set("subtasks")} field="title" placeholder={tr("task_subtasks_add_ph", "Tambah subtugas")} testid="task-subtasks-editor" /></Row>
              <Row label={tr("task_field_ref_links", "Link Referensi")}>
                <div className="space-y-2">
                  {f.links.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {f.links.map((l, i) => {
                        const parsed = parseLinkEntry(l);
                        if (!parsed) return null;
                        return (
                          <SmartLinkChip
                            key={`${l}-${i}`}
                            href={parsed.href}
                            label={parsed.isCustomLabel ? parsed.label : undefined}
                            provider={parsed.provider}
                            editable
                            onRename={(nextLabel) => {
                              const nextList = f.links.map((item, idx) =>
                                idx === i ? formatSmartLinkMarkdown(nextLabel, parsed.href) : item
                              );
                              set("links")(nextList);
                            }}
                            onRemove={() => set("links")(f.links.filter((_, idx) => idx !== i))}
                          />
                        );
                      })}
                    </div>
                  )}
                  <div className="flex gap-1">
                    <input
                      value={link}
                      onChange={(e) => setLink(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === "Tab" && /^https?:\/\//i.test(link.trim())) {
                          e.preventDefault();
                          const url = link.trim();
                          const resolved = await resolveSmartLinkMeta(url);
                          set("links")([...f.links, formatSmartLinkMarkdown(resolved.displayTitle, url)]);
                          setLink("");
                        } else if (e.key === "Enter" && /^https?:\/\//i.test(link.trim())) {
                          e.preventDefault();
                          const url = link.trim();
                          const resolved = await resolveSmartLinkMeta(url);
                          set("links")([...f.links, formatSmartLinkMarkdown(resolved.displayTitle, url)]);
                          setLink("");
                        }
                      }}
                      placeholder="Tempel link lalu tekan Tab / klik Tambah…"
                      className={inp}
                      data-testid="task-link-input"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const trimmed = link.trim();
                        if (/^https?:\/\//i.test(trimmed)) {
                          const resolved = await resolveSmartLinkMeta(trimmed);
                          set("links")([...f.links, formatSmartLinkMarkdown(resolved.displayTitle, trimmed)]);
                          setLink("");
                        } else {
                          toast.error(tr("task_invalid_url_err", "Masukkan URL yang valid"));
                        }
                      }}
                      className="btn-ghost h-10 rounded-xl border bg-surface px-3.5 text-xs sm:text-sm font-semibold hover:bg-surface2 cursor-pointer whitespace-nowrap"
                      data-testid="task-add-link-btn"
                    >
                      {tr("task_add_link_btn", "Tambah")}
                    </button>
                  </div>
                </div>
              </Row>
              <Row label={tr("task_field_estimate", "Estimasi Durasi")}><input value={f.estimate} onChange={set("estimate")} placeholder={tr("task_estimate_ph", "mis. 4 jam, 2 hari")} className={inp} /></Row>
              <Row label={tr("task_field_card_color", "Warna Kartu")}><ColorPicker value={f.card_color} onChange={set("card_color")} style={f.card_style} onStyle={set("card_style")} /></Row>
              {(ws?.task_fields || []).map((cf) => <Row key={cf.key} label={cf.name}><input value={f.custom[cf.key] || ""} onChange={(e) => set("custom")({ ...f.custom, [cf.key]: e.target.value })} className={inp} /></Row>)}
            </>}
          </div>
          <div className="sticky bottom-0 flex items-center gap-3 border-t bg-surface px-4 py-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5 sm:pb-7 shadow-lg">
            <button type="button" onClick={() => onOpenChange(false)} className="btn-ghost h-11 flex-1 border font-semibold text-sm">{tr("task_cancel_btn", "Batal")}</button>
            <button disabled={busy} className="btn-accent h-11 flex-[2] font-semibold text-sm disabled:opacity-50" data-testid="task-create-submit-btn">{tr("task_create_submit_btn", "Buat Tugas")}</button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

