import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FolderKanban, Plus, ArrowLeft, MessageCircle, MapPin, Calendar, Trash2, Lock } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../lib/api";
import { roomStorageKey } from "../lib/roomContext";
import { useApp } from "../context/AppContext";
import { useSmoothExpandWidth } from "../lib/useSmoothExpandWidth";
import { PageHeader, AccentButton, ExpandWidthButton, AvatarStack, Labels, Spinner, Empty, fmtDate, Avatar } from "../components/common";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog";
import { AppSelect } from "../components/ui/select";
import { DatePicker } from "../components/ui/date-picker";
import { LabelPicker, inp } from "./tasks/fields";
import { TaskWorkspace } from "./Tasks";
import { useDraftPersistence } from "../hooks/useDraft";
import { readDraft } from "../lib/draftStorage";

const PROJECT_STATUS = { active: "Aktif", planning: "Perencanaan", on_hold: "Ditunda", completed: "Selesai" };

function isProtectedSalesPipelineProject(p) {
  if (!p) return false;
  return Boolean(
    p.is_protected ||
      p.id === "prj_board_sales_pipeline" ||
      p.board_id === "board_sales_pipeline" ||
      p.system_key === "sales_pipeline"
  );
}

function ProjectDialog({ open, onOpenChange, project, onSaved, onDeleted }) {
  const { users, me, isAdmin, isManager, t: tr } = useApp();
  const humanUsers = useMemo(
    () =>
      (Array.isArray(users) ? users : []).filter(
        (u) => u && !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant" && u.status !== "deleted"
      ),
    [users]
  );
  const empty = {
    name: "",
    description: "",
    start_date: "",
    deadline: "",
    status: "active",
    owner_id: me?.user_id || "",
    label_ids: [],
    member_ids: me?.user_id ? [me.user_id] : [],
    department: "",
    location: "",
    create_group: true,
  };
  const [f, setF] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isProtected = isProtectedSalesPipelineProject(project);
  const canDelete = Boolean(project?.id && !isProtected && (isAdmin || isManager || project.owner_id === me?.user_id));
  const projectScopeKey = project?.id ? `project:edit:${project.id}` : "project:create";
  const projectBaseline = useMemo(
    () =>
      project
        ? {
            ...empty,
            ...project,
            owner_id: project.owner_id || me?.user_id || "",
            member_ids: Array.isArray(project.member_ids) ? project.member_ids : [],
            label_ids: Array.isArray(project.label_ids) ? project.label_ids : [],
          }
        : {
            ...empty,
            owner_id: me?.user_id || "",
            member_ids: me?.user_id ? [me.user_id] : [],
          },
    [project, me?.user_id] // eslint-disable-line
  );

  const { clearDraft: clearProjectDraft } = useDraftPersistence({
    scopeKey: open ? projectScopeKey : null,
    userId: me?.user_id,
    value: f,
    enabled: Boolean(open && me?.user_id),
    baselineValue: project?.id ? projectBaseline : undefined,
    isDirty: (v) => {
      if (!v || typeof v !== "object") return false;
      if (project?.id) {
        return JSON.stringify(v) !== JSON.stringify(projectBaseline);
      }
      return Boolean(String(v.name || "").trim() || String(v.description || "").trim() || String(v.location || "").trim() || String(v.department || "").trim());
    },
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object") {
        setF((prev) => ({ ...prev, ...saved.value }));
      }
    },
  });

  useEffect(() => {
    if (open) {
      setConfirmDelete(false);
      const saved = readDraft(projectScopeKey, { userId: me?.user_id });
      setF(saved?.value && typeof saved.value === "object" ? { ...projectBaseline, ...saved.value } : projectBaseline);
    }
  }, [open, project, me?.user_id]); // eslint-disable-line

  const save = async () => {
    if (saving) return;
    if (!String(f.name || "").trim()) {
      toast.error("Nama project wajib diisi");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...f,
        owner_id: f.owner_id || project?.owner_id || me?.user_id || undefined,
      };
      const { data } = project ? await api.patch(`/projects/${project.id}`, payload) : await api.post("/projects", payload);
      clearProjectDraft();
      toast.success("Project berhasil disimpan");
      onOpenChange(false);
      onSaved(data);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!project?.id || deleting || isProtected) return;
    setDeleting(true);
    try {
      await api.delete(`/projects/${project.id}`);
      toast.success("Project berhasil dihapus");
      setConfirmDelete(false);
      onOpenChange(false);
      onDeleted?.(project.id);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-surface rounded-2xl sm:rounded-3xl max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader><DialogTitle>{project ? tr("projects_edit_title", "Ubah Project") : tr("projects_new_btn", "Project Baru")}</DialogTitle></DialogHeader>
        <input value={f.name || ""} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tr("projects_name_ph", "Nama project")} className={inp} data-testid="project-name-input" />
        <textarea value={f.description || ""} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder={tr("projects_desc_ph", "Deskripsi")} className={`${inp} h-20 py-2`} data-testid="project-description-input" />
        <div>
          <span className="mb-1 block text-xs font-semibold text-sub">{tr("projects_owner_label", "Pemilik Project")}</span>
          <AppSelect
            value={f.owner_id || ""}
            onChange={(e) => {
              const nextOwner = e.target.value;
              const curMems = Array.isArray(f.member_ids) ? f.member_ids : [];
              const nextMems = nextOwner && !curMems.includes(nextOwner) ? [nextOwner, ...curMems] : curMems;
              setF({ ...f, owner_id: nextOwner, member_ids: nextMems });
            }}
            placeholder="Pilih pemilik project"
            className="w-full"
            data-testid="project-owner-select"
          >
            {humanUsers.map((u) => (
              <option key={u.user_id} value={u.user_id}>
                {u.name}{u.department ? ` · ${u.department}` : ""}
              </option>
            ))}
          </AppSelect>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><div><span className="mb-1 block text-xs text-sub">{tr("projects_start_label", "Mulai")}</span><DatePicker value={f.start_date || ""} onChange={(val) => setF({ ...f, start_date: val })} placeholder={tr("projects_start_ph", "Tanggal mulai")} className={inp} /></div><div><span className="mb-1 block text-xs text-sub">{tr("projects_deadline_label", "Deadline")}</span><DatePicker value={f.deadline || ""} onChange={(val) => setF({ ...f, deadline: val })} placeholder={tr("projects_deadline_ph", "Deadline")} className={inp} data-testid="project-deadline-input" /></div></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><AppSelect value={f.status || "active"} onChange={(e) => setF({ ...f, status: e.target.value })} className="w-full" data-testid="project-status-select">{Object.entries(PROJECT_STATUS).map(([s, lbl]) => <option key={s} value={s}>{tr(`projects_status_${s}`, lbl)}</option>)}</AppSelect><input value={f.department || ""} onChange={(e) => setF({ ...f, department: e.target.value })} placeholder={tr("projects_division_ph", "Divisi")} className={inp} /></div>
        <input value={f.location || ""} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder={tr("projects_location_ph", "Lokasi")} className={inp} />
        <LabelPicker value={f.label_ids || []} onChange={(v) => setF({ ...f, label_ids: v })} testid="project-label-picker" />
        <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto">
          {humanUsers.map((u, i) => {
            const mems = Array.isArray(f.member_ids) ? f.member_ids : [];
            const on = mems.includes(u.user_id);
            return (
              <button
                type="button"
                key={u.user_id || i}
                onClick={() => setF({ ...f, member_ids: on ? mems.filter((x) => x !== u.user_id) : [...mems, u.user_id] })}
                className={`rounded-full border px-2.5 py-1 text-xs cursor-pointer ${on ? "border-[var(--c-accent)] bg-soft-red" : ""}`}
                data-testid={`project-member-${u.user_id}`}
              >
                {u.name}
              </button>
            );
          })}
        </div>
        {!project && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.create_group} onChange={(e) => setF({ ...f, create_group: e.target.checked })} className="accent-[var(--c-accent)]" />{tr("projects_create_group_label", "Buat grup obrolan project")}</label>}
        {project && isProtected && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <Lock size={14} className="shrink-0" />
            <span>Project bawaan fitur Sales Pipeline tidak dapat dihapus.</span>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          {canDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 px-2.5 py-1.5">
                <span className="text-xs font-semibold text-rose-600">Yakin hapus?</span>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="rounded-lg bg-rose-500 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-50 cursor-pointer"
                  data-testid="project-delete-confirm-btn"
                >
                  {deleting ? "Menghapus…" : "Ya, Hapus"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg border bg-surface px-2.5 py-1 text-xs font-semibold hover:bg-surface2 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 px-3.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                data-testid="project-delete-btn"
              >
                <Trash2 size={14} />
                <span>Hapus Project</span>
              </button>
            )
          ) : (
            <div />
          )}
          <AccentButton onClick={save} disabled={saving} data-testid="project-save-btn">{saving ? tr("projects_saving", "Menyimpan…") : tr("projects_save_btn", "Simpan Project")}</AccentButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}

let GLOBAL_PROJECTS_CACHE = null;
let GLOBAL_PROJECTS_CACHE_UID = null;

function projectsCacheKey(uid) {
  return uid ? roomStorageKey(`circle_projects_cache_${uid}`) : null;
}

function readCachedProjects(uid) {
  if (!uid) return [];
  if (GLOBAL_PROJECTS_CACHE_UID === uid && Array.isArray(GLOBAL_PROJECTS_CACHE)) {
    return GLOBAL_PROJECTS_CACHE.filter((p) => !isProtectedSalesPipelineProject(p));
  }
  try {
    const key = projectsCacheKey(uid);
    const cached = key ? localStorage.getItem(key) : null;
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((p) => !isProtectedSalesPipelineProject(p));
        GLOBAL_PROJECTS_CACHE = clean;
        GLOBAL_PROJECTS_CACHE_UID = uid;
        return clean;
      }
    }
  } catch {}
  return [];
}

function writeCachedProjects(uid, list) {
  if (!uid || !Array.isArray(list)) return;
  GLOBAL_PROJECTS_CACHE = list;
  GLOBAL_PROJECTS_CACHE_UID = uid;
  try {
    const key = projectsCacheKey(uid);
    if (key) localStorage.setItem(key, JSON.stringify(list));
  } catch {}
}

function getInitialProject(pid, uid) {
  const list = readCachedProjects(uid);
  return list.find((x) => x && x.id === pid) || null;
}

function Detail({ pid, wideLayout, toggleWideLayout }) {
  const { userMap, me, isAdmin, isManager, t: tr } = useApp();
  const uid = me?.user_id || "";
  const [p, setP] = useState(() => getInitialProject(pid, uid));
  const [loading, setLoading] = useState(() => !getInitialProject(pid, uid));
  const [denied, setDenied] = useState(false);
  const [edit, setEdit] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const load = () => {
    setDenied(false);
    api
      .get(`/projects/${pid}`)
      .then((r) => {
        setP(r.data);
        setDenied(false);
      })
      .catch((err) => {
        const status = err?.response?.status;
        if (status === 403 || status === 404) {
          setP(null);
          setDenied(true);
        }
      })
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    const init = getInitialProject(pid, uid);
    setP(init);
    setLoading(!init);
    setDenied(false);
    setConfirmDel(false);
    load();
  }, [pid, uid]); // eslint-disable-line
  if (loading && !p) {
    return (
      <div className="py-16">
        <Spinner label="Memuat project..." />
      </div>
    );
  }
  if (denied || !p) {
    return (
      <div className="animate-subpage-enter" data-testid="project-denied">
        <button onClick={() => navigate("/projects")} className="mb-4 flex items-center gap-1 text-sm font-semibold text-sub cursor-pointer">
          <ArrowLeft size={15} />{tr("projects_back_all", "Semua Project")}
        </button>
        <Empty
          icon={Lock}
          title="Akses project tidak tersedia"
          text="Anda belum diundang ke project kolaborasi ini atau akun Anda tidak memiliki akses ke fitur terkait."
        />
      </div>
    );
  }
  const activeP = p;
  const statusKey = activeP.status || "active";
  const isProtected = isProtectedSalesPipelineProject(activeP);
  const canDelete = Boolean(activeP?.id && !isProtected && (isAdmin || isManager || activeP.owner_id === me?.user_id));

  const onAfterDelete = (deletedId) => {
    if (uid) {
      const next = readCachedProjects(uid).filter((x) => x.id !== deletedId);
      writeCachedProjects(uid, next);
    }
    navigate("/projects");
  };

  const handleDeleteDirect = async () => {
    if (!activeP?.id || deleting || isProtected) return;
    setDeleting(true);
    try {
      await api.delete(`/projects/${activeP.id}`);
      toast.success("Project berhasil dihapus");
      onAfterDelete(activeP.id);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setDeleting(false);
      setConfirmDel(false);
    }
  };

  return (
    <div className="animate-subpage-enter" data-testid="project-detail">
      <button onClick={() => navigate("/projects")} className="mb-4 flex items-center gap-1 text-sm font-semibold text-sub cursor-pointer"><ArrowLeft size={15} />{tr("projects_back_all", "Semua Project")}</button>
      <div className="card mb-6 p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" data-testid="project-title">{activeP.name}</h1>
              {isProtected && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                  <Lock size={11} /> Project Bawaan Sales Pipeline
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-sub">{activeP.description}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-sub">
              <span className="rounded-full bg-soft-green px-2.5 py-1 font-semibold text-ink">{tr(`projects_status_${statusKey}`, PROJECT_STATUS[statusKey] || statusKey.replace("_", " "))}</span>
              <span className="flex items-center gap-1"><Avatar user={userMap[activeP.owner_id]} size={18} showStatus={false} />{tr("projects_owner_prefix", "Pemilik:")} {userMap[activeP.owner_id]?.name || "—"}</span>
              {activeP.deadline && <span className="flex items-center gap-1"><Calendar size={12} />{fmtDate(activeP.start_date, "d MMM")} – {fmtDate(activeP.deadline, "d MMM yyyy")}</span>}
              {activeP.location && <span className="flex items-center gap-1"><MapPin size={12} />{activeP.location}</span>}
              <Labels ids={activeP.label_ids || []} small max={5} />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:flex lg:flex-wrap w-full lg:w-auto items-center gap-2">
            {activeP.conversation_id && (
              <button onClick={() => navigate(`/messages/${activeP.conversation_id}`)} className="btn-ghost flex h-10 w-full lg:w-auto items-center justify-center gap-1.5 border px-3 sm:px-4 text-xs sm:text-sm font-semibold cursor-pointer" data-testid="project-chat-btn">
                <MessageCircle size={15} />{tr("projects_msg_btn", "Pesan")}
              </button>
            )}
            <button onClick={() => setEdit(true)} className="btn-ghost flex h-10 w-full lg:w-auto items-center justify-center border px-3 sm:px-4 text-xs sm:text-sm font-semibold cursor-pointer" data-testid="project-edit-btn">
              {tr("projects_edit_btn", "Ubah")}
            </button>
            {canDelete && (
              confirmDel ? (
                <div className="col-span-2 lg:col-span-1 flex items-center justify-between lg:justify-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-2.5 h-10">
                  <span className="text-xs font-semibold text-rose-600">Hapus?</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleDeleteDirect}
                      disabled={deleting}
                      className="rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-50 cursor-pointer"
                      data-testid="project-detail-delete-confirm"
                    >
                      {deleting ? "…" : "Ya"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDel(false)}
                      className="rounded-lg border bg-surface px-2 py-1 text-xs font-semibold hover:bg-surface2 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDel(true)}
                  className="btn-ghost col-span-2 lg:col-span-1 flex h-10 items-center justify-center gap-1.5 border border-rose-200 dark:border-rose-900/50 px-3.5 text-xs sm:text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  data-testid="project-detail-delete-btn"
                >
                  <Trash2 size={14} /> Hapus
                </button>
              )
            )}
            <ExpandWidthButton wideLayout={wideLayout} onToggle={toggleWideLayout} />
          </div>
        </div>
        <div className="mt-5"><div className="flex justify-between text-sm"><span className="font-semibold">{tr("projects_progress_label", "Progres")}</span><span data-testid="project-progress">{activeP.task_done || 0}/{activeP.task_total || 0} {tr("projects_tasks_unit", "tugas")} · {(activeP.task_total || 0) > 0 ? (activeP.progress || 0) : 0}%</span></div><div className="mt-2 h-2.5 rounded-full bg-surface2"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(activeP.task_total || 0) > 0 ? (activeP.progress || 0) : 0}%` }} /></div></div>
        <div className="mt-4"><AvatarStack ids={activeP.member_ids || []} max={8} /></div>
      </div>
      <TaskWorkspace projectId={pid} compactHeader />
      <ProjectDialog open={edit} onOpenChange={setEdit} project={activeP} onSaved={load} onDeleted={onAfterDelete} />
    </div>
  );
}

export default function Projects() {
  const { me, t, subscribe } = useApp();
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_projects_wide_layout");
  const uid = me?.user_id || "";
  const { pid } = useParams();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(() => readCachedProjects(uid));
  const navigate = useNavigate();
  const fetchProjects = () => {
    api.get("/projects").then((r) => {
      if (Array.isArray(r.data)) {
        const clean = r.data.filter((p) => !isProtectedSalesPipelineProject(p));
        setList(clean);
        writeCachedProjects(uid, clean);
      }
    }).catch(() => {});
  };
  useEffect(() => {
    setList(readCachedProjects(uid));
    if (!pid && uid) {
      fetchProjects();
    }
  }, [pid, uid]); // eslint-disable-line
  useEffect(() => {
    if (!subscribe) return;
    return subscribe((evt) => {
      if (evt.type === "bootstrap:dashboard" && Array.isArray(evt.projects)) {
        setList(evt.projects);
        writeCachedProjects(uid, evt.projects);
        return;
      }
      if (evt.type === "boards:changed" || evt.type === "projects:changed" || evt.type === "tasks:changed") {
        fetchProjects();
      }
    });
  }, [subscribe, uid]); // eslint-disable-line
  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 animate-crossfade"
      data-testid="projects-page"
    >
      {pid ? <Detail pid={pid} wideLayout={wideLayout} toggleWideLayout={toggleWideLayout} /> : <>
        <PageHeader
          icon={FolderKanban}
          title={t("projects_title", "Project")}
          subtitle={t("projects_subtitle", "Progres dihitung otomatis dari data tugas.")}
          actions={
            <div className="flex w-full lg:w-auto items-center gap-2">
              <AccentButton className="w-full lg:w-auto justify-center" onClick={() => setOpen(true)} data-testid="new-project-btn"><Plus size={16} />{t("projects_new_btn", "Project Baru")}</AccentButton>
              <ExpandWidthButton wideLayout={wideLayout} onToggle={toggleWideLayout} />
            </div>
          }
        />
        {!list.length ? (
          <Empty
            icon={FolderKanban}
            title={t("projects_empty", "Belum ada project kolaborasi")}
            text={t("projects_empty_sub", "Hanya project yang Anda ikuti atau project bawaan fitur aktif yang ditampilkan di sini.")}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 min-w-0 items-stretch">
            {list.map((p, i) => {
              const taskDone = p.task_done || 0;
              const taskTotal = p.task_total || 0;
              const progressPct = taskTotal > 0 ? (p.progress ?? Math.round((taskDone / taskTotal) * 100)) : 0;
              return (
                <button
                  key={p.id || i}
                  type="button"
                  onClick={() => navigate(`/projects/${p.id}`)}
                  className="card flex h-full min-w-0 w-full flex-col items-stretch justify-between overflow-hidden p-4 sm:p-5 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
                  data-testid={`project-card-${p.id}`}
                >
                  <div className="w-full min-w-0">
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className="h-10 w-10 rounded-xl shrink-0"
                        style={{ background: `linear-gradient(135deg, ${p.color || "#FF5364"}, var(--c-accent2))` }}
                      />
                      <span className="rounded-full bg-surface2 px-2.5 py-1 text-[11px] font-semibold shrink-0">
                        {t(`projects_status_${p.status || "active"}`, PROJECT_STATUS[p.status] || (p.status || "active").replace("_", " "))}
                      </span>
                    </div>
                    <p className="mt-4 truncate text-base font-bold text-ink">{p.name}</p>
                    <p className="mt-1.5 min-h-[2.625rem] line-clamp-2 text-sm text-sub">
                      {p.description || "\u00A0"}
                    </p>
                    <div className="mt-3 flex min-h-[1.75rem] items-center">
                      <Labels ids={p.label_ids || []} small />
                    </div>
                  </div>
                  <div className="mt-4 w-full">
                    <div className="flex w-full items-center justify-between text-xs text-sub">
                      <span>{taskDone}/{taskTotal} {t("projects_tasks_unit", "tugas")}</span>
                      <span className="font-semibold text-ink tabular-nums">{progressPct}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${progressPct}%` }} />
                    </div>
                    <div className="mt-4 flex min-h-[2rem] items-center px-0.5 py-0.5">
                      <AvatarStack ids={p.member_ids || []} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        <ProjectDialog open={open} onOpenChange={setOpen} onSaved={(d) => navigate(`/projects/${d.id}`)} />
      </>}
    </div>
  );
}
