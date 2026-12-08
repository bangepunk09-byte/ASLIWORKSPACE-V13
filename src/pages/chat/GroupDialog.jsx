import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Search, ShieldCheck, X } from "lucide-react";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { Avatar } from "../../components/common";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { useDraftPersistence, mergeRestoredForm } from "../../hooks/useDraft";

export function MemberPicker({ open, onOpenChange, exclude = [], onPick, title, submitLabel }) {
  const { users, t: tr } = useApp();
  const [sel, setSel] = useState([]);
  const [q, setQ] = useState("");
  const resolvedTitle = title || tr("groups_member_picker_default_title", "Tambah Anggota");
  const resolvedSubmit = submitLabel || tr("groups_member_picker_default_submit", "Tambah");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-surface rounded-3xl max-w-md">
        <DialogHeader><DialogTitle>{resolvedTitle}</DialogTitle></DialogHeader>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("groups_member_picker_search_ph", "Cari rekan kerja…")} className="h-10 rounded-xl border bg-surface2 px-3 text-sm outline-none" />
        <div className="max-h-72 overflow-y-auto">
          {users.filter((u) => !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant" && !exclude.includes(u.user_id) && `${u.name || ""} ${u.department || ""} ${u.job_title || ""}`.toLowerCase().includes(q.toLowerCase())).map((u) => (
            <label key={u.user_id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface2"><input type="checkbox" checked={sel.includes(u.user_id)} onChange={() => setSel(sel.includes(u.user_id) ? sel.filter((x) => x !== u.user_id) : [...sel, u.user_id])} className="h-4 w-4 accent-[var(--c-accent)]" data-testid={`pick-member-${u.user_id}`} /><Avatar user={u} size={28} showStatus={false} /><div className="min-w-0"><div className="truncate text-sm">{u.name}</div>{(u.department || u.job_title) && <div className="truncate text-[11px] text-sub">{[u.department, u.job_title].filter(Boolean).join(" · ")}</div>}</div></label>
          ))}
        </div>
        <button onClick={() => { onPick(sel); setSel([]); onOpenChange(false); }} disabled={!sel.length} className="btn-accent h-11 font-semibold disabled:opacity-50" data-testid="confirm-members-btn">{resolvedSubmit} {sel.length || ""}</button>
      </DialogContent>
    </Dialog>
  );
}

const GROUP_TYPE_LABELS = { public: "Publik", private: "Privat", department: "Divisi", project: "Proyek" };
const GROUP_TYPE_HINTS = {
  public: "Publik: Semua anggota workspace bisa melihat dan langsung bergabung ke grup tanpa perlu izin.",
  private: "Privat: Anggota lain wajib meminta izin dan di-approve Pembuat / Co-Admin Grup sebelum masuk.",
  department: "Divisi: Khusus anggota divisi terkait. Rekan tim dari divisi lain hanya bisa masuk melalui undangan resmi.",
  project: "Proyek: Ruang kolaborasi khusus untuk tim yang menangani proyek tertentu."
};

export function GroupDialog({ open, onOpenChange, group, onSaved }) {
  const { users, me, isAdmin, t: tr } = useApp();
  const baselineGroupForm = useMemo(() => {
    if (group) {
      return {
        ...group,
        member_ids: Array.isArray(group.member_ids) ? group.member_ids : [],
        admin_ids: Array.isArray(group.admin_ids) ? group.admin_ids : (group.created_by ? [group.created_by] : []),
      };
    }
    return {
      name: "",
      description: "",
      group_type: "public",
      location: "",
      image: "",
      member_ids: [],
      admin_ids: me?.user_id ? [me.user_id] : [],
    };
  }, [group, me?.user_id]);

  const [f, setF] = useState(() => baselineGroupForm);
  const [memberQuery, setMemberQuery] = useState("");
  const [deputyQuery, setDeputyQuery] = useState("");

  useEffect(() => {
    if (open) {
      setMemberQuery("");
      setDeputyQuery("");
    }
  }, [open]);

  const { clearDraft: clearGroupDraft } = useDraftPersistence({
    scopeKey: open ? (group?.id ? `group:edit:${group.id}` : "group:create") : null,
    userId: me?.user_id,
    enabled: Boolean(open && me?.user_id),
    value: f,
    baselineValue: baselineGroupForm,
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object") {
        setF(mergeRestoredForm(baselineGroupForm, saved.value));
      } else {
        setF(baselineGroupForm);
      }
    },
  });

  const creatorId = group?.created_by || me?.user_id;
  const isExistingDeptGroup = Boolean(
    group && (group.group_type === "department" || String(group.id || "").startsWith("group_official_"))
  );
  const canManageAdmins = !group || isAdmin || creatorId === me?.user_id || (Array.isArray(group?.admin_ids) && group.admin_ids.includes(me?.user_id));

  const toggleMember = (uid) => {
    const exists = f.member_ids.includes(uid);
    if (exists) {
      setF((prev) => ({
        ...prev,
        member_ids: prev.member_ids.filter((x) => x !== uid),
        admin_ids: prev.admin_ids.filter((x) => x !== uid || x === creatorId),
      }));
    } else {
      setF((prev) => ({ ...prev, member_ids: [...prev.member_ids, uid] }));
    }
  };

  const toggleDeputyAdmin = (uid) => {
    if (!uid || uid === creatorId) return;
    const isDeputy = (f.admin_ids || []).includes(uid);
    if (isDeputy) {
      setF((prev) => ({ ...prev, admin_ids: (prev.admin_ids || []).filter((x) => x !== uid) }));
    } else {
      setF((prev) => ({
        ...prev,
        admin_ids: Array.from(new Set([...(prev.admin_ids || []), creatorId, uid].filter(Boolean))),
        member_ids: Array.from(new Set([...(prev.member_ids || []), creatorId, uid].filter(Boolean))),
      }));
    }
  };

  const save = async () => {
    if (!f.name?.trim()) {
      toast.error(tr("groups_err_name_required", "Nama grup wajib diisi"));
      return;
    }
    const resolvedGroupType = isExistingDeptGroup
      ? "department"
      : ["public", "private", "project"].includes(f.group_type)
      ? f.group_type
      : "public";
    const deputyAdminIds = (f.admin_ids || []).filter((id) => id && id !== creatorId);
    const mergedAdmins = Array.from(new Set([creatorId, ...deputyAdminIds].filter(Boolean)));
    try {
      const body = {
        name: f.name.trim(),
        description: f.description,
        group_type: resolvedGroupType,
        location: f.location,
        image: f.image,
        ...(canManageAdmins ? { admin_ids: mergedAdmins, deputy_admin_ids: deputyAdminIds } : {}),
      };
      if (group) {
        clearGroupDraft();
        onOpenChange(false);
        onSaved?.({ ...group, ...body });
        const { data } = await api.patch(`/groups/${group.id}`, body);
        toast.success(tr("groups_toast_updated", "Grup berhasil diperbarui"));
        if (data) onSaved?.(data);
      } else {
        const mergedMembers = Array.from(new Set([...(f.member_ids || []), ...mergedAdmins].filter(Boolean)));
        const { data } = await api.post("/groups", { ...body, member_ids: mergedMembers });
        toast.success(tr("groups_toast_created", "Grup berhasil dibuat"));
        clearGroupDraft();
        onOpenChange(false);
        onSaved?.(data);
      }
    } catch (e) { toast.error(errMsg(e)); }
  };
  const img = async (e) => { try { const up = await uploadFile(e.target.files[0]); setF({ ...f, image: up.id }); } catch (er) { toast.error(errMsg(er)); } };
  const humanUsers = users.filter((u) => !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant");
  const eligibleInitialMembers = humanUsers.filter((u) => u.user_id !== me?.user_id);
  const memberNeedle = memberQuery.trim().toLowerCase();
  const filteredInitialMembers = memberNeedle
    ? eligibleInitialMembers.filter((u) =>
        `${u.name || ""} ${u.department || ""} ${u.job_title || ""} ${u.email || ""}`
          .toLowerCase()
          .includes(memberNeedle)
      )
    : eligibleInitialMembers;

  const eligibleDeputies = group
    ? humanUsers.filter((u) => u.user_id !== creatorId && (f.member_ids.includes(u.user_id) || (f.admin_ids || []).includes(u.user_id)))
    : humanUsers.filter((u) => u.user_id !== creatorId);
  const deputyNeedle = deputyQuery.trim().toLowerCase();
  const filteredDeputies = deputyNeedle
    ? eligibleDeputies.filter((u) =>
        `${u.name || ""} ${u.department || ""} ${u.job_title || ""} ${u.email || ""}`
          .toLowerCase()
          .includes(deputyNeedle)
      )
    : eligibleDeputies;

  const groupTypeLabels = {
    public: tr("groups_filter_public", "Publik"),
    private: tr("groups_filter_private", "Privat"),
    department: tr("groups_filter_dept", "Divisi"),
    project: tr("groups_filter_project", "Proyek")
  };
  const groupTypeHints = {
    public: tr("groups_hint_public", GROUP_TYPE_HINTS.public),
    private: tr("groups_hint_private", GROUP_TYPE_HINTS.private),
    department: tr("groups_hint_dept", GROUP_TYPE_HINTS.department),
    project: tr("groups_hint_project", GROUP_TYPE_HINTS.project)
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-surface rounded-3xl max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <DialogTitle>{group ? tr("groups_dialog_edit_title", "Ubah Grup") : tr("groups_dialog_create_title", "Buat Grup Baru")}</DialogTitle>
            {f.group_type === "department" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                <ShieldCheck size={10} strokeWidth={3} />
                {tr("groups_dialog_official_badge", "RESMI")}
              </span>
            )}
          </div>
        </DialogHeader>
        {me.role === "super_admin" ? <div className="flex items-center gap-3">
          {f.image ? <img src={fileUrl(f.image)} alt="" className="h-14 w-14 rounded-2xl object-cover" /> : <span className="h-14 w-14 rounded-2xl bg-soft-purple" />}
          <label className="cursor-pointer text-sm font-semibold text-brand">{tr("groups_dialog_upload_photo", "Unggah foto grup")}<input type="file" accept="image/*" hidden onChange={img} data-testid="group-image-input" /></label>
          {f.image && <button type="button" onClick={() => setF({ ...f, image: "" })} className="text-xs text-sub" data-testid="group-image-remove">{tr("groups_dialog_remove_photo", "Hapus")}</button>}
        </div> : f.image ? <img src={fileUrl(f.image)} alt="" className="h-14 w-14 rounded-2xl object-cover" /> : null}
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tr("groups_dialog_name_ph", "Nama grup")} className="h-11 rounded-xl border bg-surface2 px-3 text-sm outline-none" data-testid="group-name-input" />
        <textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder={tr("groups_dialog_desc_ph", "Deskripsi grup")} className="min-h-[72px] rounded-xl border bg-surface2 p-3 text-sm outline-none" data-testid="group-description-input" />
        {isExistingDeptGroup ? (
          <div className="flex items-center justify-between rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={14} />
              <span>{groupTypeLabels.department}</span>
            </span>
            <span className="text-[11px] font-medium opacity-80">{tr("groups_dialog_dept_auto_note", "Dikelola otomatis dari divisi")}</span>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {["public", "private", "project"].map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setF({ ...f, group_type: t })}
                className={`h-10 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                  f.group_type === t ? "border-[var(--c-accent)] bg-soft-red text-ink font-semibold" : "text-sub hover:bg-surface2"
                }`}
                data-testid={`group-type-${t}`}
              >
                {groupTypeLabels[t]}
              </button>
            ))}
          </div>
        )}
        <p className="rounded-xl bg-surface2/80 px-3 py-2 text-[11px] leading-relaxed text-sub" data-testid="group-privacy-hint">
          {groupTypeHints[isExistingDeptGroup ? "department" : f.group_type] || groupTypeHints.public}
        </p>
        <input value={f.location || ""} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder={tr("groups_dialog_loc_ph", "Lokasi / divisi")} className="h-10 rounded-xl border bg-surface2 px-3 text-sm outline-none" data-testid="group-location-input" />
        {!group && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sub">{tr("groups_dialog_initial_members", "Anggota Awal:")}</span>
              <span className="text-[11px] font-semibold text-brand tabular-nums">
                {f.member_ids.length} dipilih
              </span>
            </div>
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
              <input
                type="text"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Cari nama, divisi, atau jabatan..."
                className="h-9 w-full rounded-xl border bg-surface2 pl-8 pr-8 text-xs text-ink placeholder:text-sub outline-none focus:border-[var(--c-accent)]"
                data-testid="group-member-search-input"
              />
              {memberQuery && (
                <button
                  type="button"
                  onClick={() => setMemberQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sub hover:text-ink cursor-pointer"
                  aria-label="Hapus pencarian anggota"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <div className="max-h-40 overflow-y-auto rounded-xl border p-1">
              {filteredInitialMembers.length > 0 ? filteredInitialMembers.map((u) => (
                <label key={u.user_id} className="flex items-center gap-2.5 rounded-lg p-1.5 text-sm hover:bg-surface2 cursor-pointer">
                  <input type="checkbox" checked={f.member_ids.includes(u.user_id)} onChange={() => toggleMember(u.user_id)} className="accent-[var(--c-accent)]" data-testid={`group-member-${u.user_id}`} />
                  <Avatar user={u} size={22} showStatus={false} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm leading-tight text-ink">{u.name}</div>
                    {(u.department || u.job_title) && (
                      <div className="truncate text-[10.5px] text-sub">
                        {[u.department, u.job_title].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </div>
                </label>
              )) : (
                <p className="p-3 text-center text-xs text-sub">Tidak ada rekan kerja yang cocok dengan pencarian.</p>
              )}
            </div>
          </div>
        )}
        {canManageAdmins && (
          <div className="space-y-1.5" data-testid="group-deputy-admins-section">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sub">{tr("groups_manage_admins_title", "Admin Utama & Co-Admin Grup")}</span>
              <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand">{tr("groups_dialog_creator_auto", "Pembuat = Admin Otomatis")}</span>
            </div>
            {eligibleDeputies.length > 0 && (
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
                <input
                  type="text"
                  value={deputyQuery}
                  onChange={(e) => setDeputyQuery(e.target.value)}
                  placeholder="Cari Co-Admin (nama atau divisi)..."
                  className="h-9 w-full rounded-xl border bg-surface2 pl-8 pr-8 text-xs text-ink placeholder:text-sub outline-none focus:border-[var(--c-accent)]"
                  data-testid="group-deputy-search-input"
                />
                {deputyQuery && (
                  <button
                    type="button"
                    onClick={() => setDeputyQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sub hover:text-ink cursor-pointer"
                    aria-label="Hapus pencarian co-admin"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            )}
            <div className="max-h-36 overflow-y-auto rounded-xl border p-1.5 space-y-1">
              {filteredDeputies.length > 0 ? filteredDeputies.map((u) => (
                <label key={u.user_id} className="flex items-center justify-between gap-2 rounded-lg p-1.5 text-sm hover:bg-surface2 cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={(f.admin_ids || []).includes(u.user_id)}
                      onChange={() => toggleDeputyAdmin(u.user_id)}
                      className="accent-[var(--c-accent)]"
                      data-testid={`group-deputy-${u.user_id}`}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-ink">{u.name}</span>
                      {(u.department || u.job_title) && (
                        <span className="block truncate text-[10.5px] text-sub">
                          {[u.department, u.job_title].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                  </span>
                  {(f.admin_ids || []).includes(u.user_id) && (
                    <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      {tr("groups_co_admin_badge", "Co-Admin")}
                    </span>
                  )}
                </label>
              )) : eligibleDeputies.length > 0 ? (
                <p className="p-2 text-center text-xs text-sub">Tidak ada Co-Admin yang cocok dengan pencarian.</p>
              ) : (
                <p className="p-2 text-xs text-sub">{tr("groups_co_admin_empty_hint", "Tambahkan anggota untuk menunjuk Co-Admin Grup.")}</p>
              )}
            </div>
          </div>
        )}
        <button onClick={save} className="btn-accent h-11 font-semibold" data-testid="group-save-btn">{group ? tr("groups_dialog_save_btn", "Simpan Perubahan") : tr("groups_dialog_create_btn", "Buat Grup")}</button>
      </DialogContent>
    </Dialog>
  );
}
