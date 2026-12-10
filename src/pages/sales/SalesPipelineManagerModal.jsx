import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Check,
  Lock,
  Plus,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, invalidateApiGetCache } from "../../lib/api";
import { Avatar, SearchBar } from "../../components/common";
import { Switch } from "../../components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { getWorkspaceSalesPipelines } from "../../lib/orgLevels";
import { clearCachedSalesOverview } from "../../lib/salesCache";

export default function SalesPipelineManagerModal({
  open,
  onOpenChange,
  pipelines: propPipelines = null,
  users: propUsers = null,
  activePipelineId = "default",
  onSelectPipeline = null,
  onUpdated = null,
}) {
  const { ws, users: ctxUsers, me, setSession, reloadUsers, t } = useApp();
  const tr = typeof t === "function" ? t : (_k, fb) => fb;

  const basePipelines = useMemo(() => {
    if (Array.isArray(propPipelines) && propPipelines.length > 0) {
      return propPipelines;
    }
    return getWorkspaceSalesPipelines(ws);
  }, [propPipelines, ws]);

  const humanUsers = useMemo(() => {
    const src = Array.isArray(propUsers) && propUsers.length > 0 ? propUsers : ctxUsers || [];
    return src
      .filter(
        (u) =>
          u &&
          u.user_id &&
          !u.is_bot &&
          u.role !== "assistant" &&
          u.status !== "deleted" &&
          u.user_id !== "user_circle_assistant"
      )
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "id"));
  }, [propUsers, ctxUsers]);

  const [selectedId, setSelectedId] = useState("default");
  const [creatingNew, setCreatingNew] = useState(false);
  const [name, setName] = useState("");
  const [companyLabel, setCompanyLabel] = useState("");
  const [restrictMembers, setRestrictMembers] = useState(true);
  const [memberIds, setMemberIds] = useState([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedPipeline = useMemo(
    () => basePipelines.find((p) => p.id === selectedId) || basePipelines[0] || null,
    [basePipelines, selectedId]
  );

  useEffect(() => {
    if (!open) return;
    const initial =
      basePipelines.find((p) => p.id === activePipelineId)?.id ||
      basePipelines[0]?.id ||
      "default";
    setSelectedId(initial);
    setCreatingNew(false);
    setConfirmDelete(false);
    setMemberSearch("");
  }, [open, activePipelineId, basePipelines.length]);

  useEffect(() => {
    if (!open) return;
    if (creatingNew) {
      setName("");
      setCompanyLabel("");
      setRestrictMembers(true);
      setMemberIds(me?.user_id && me?.role !== "super_admin" ? [me.user_id] : []);
      setConfirmDelete(false);
      return;
    }
    if (selectedPipeline) {
      setName(selectedPipeline.name || "Sales Pipeline");
      setCompanyLabel(selectedPipeline.company_label || "");
      setRestrictMembers(
        selectedPipeline.restrict_members !== undefined
          ? Boolean(selectedPipeline.restrict_members)
          : !selectedPipeline.is_default
      );
      setMemberIds(Array.isArray(selectedPipeline.member_ids) ? [...selectedPipeline.member_ids] : []);
      setConfirmDelete(false);
    }
  }, [open, creatingNew, selectedPipeline, me?.user_id, me?.role]);

  const filteredUsers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return humanUsers;
    return humanUsers.filter(
      (u) =>
        String(u.name || "").toLowerCase().includes(q) ||
        String(u.department || "").toLowerCase().includes(q) ||
        String(u.job_title || "").toLowerCase().includes(q) ||
        String(u.email || "").toLowerCase().includes(q)
    );
  }, [humanUsers, memberSearch]);

  const toggleMember = (uid) => {
    setMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const syncWorkspacePipelines = (nextAllPipelines) => {
    if (!Array.isArray(nextAllPipelines)) return;
    setSession?.((s) =>
      s
        ? {
            ...s,
            workspace: {
              ...(s.workspace || {}),
              sales_pipelines: nextAllPipelines,
            },
          }
        : s
    );
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    const cleanName = String(name || "").trim();
    if (!cleanName) {
      toast.error(tr("sales_pipe_err_name", "Nama sub-menu Sales Pipeline wajib diisi."));
      return;
    }
    setSaving(true);
    try {
      let resp;
      if (creatingNew) {
        resp = await api.post("/sales/pipelines", {
          name: cleanName,
          company_label: companyLabel.trim(),
          restrict_members: restrictMembers,
          member_ids: memberIds,
        });
      } else if (selectedPipeline) {
        resp = await api.patch(`/sales/pipelines/${encodeURIComponent(selectedPipeline.id)}`, {
          name: cleanName,
          company_label: companyLabel.trim(),
          restrict_members: restrictMembers,
          member_ids: memberIds,
        });
      }
      const data = resp?.data;
      if (data?.all_pipelines) {
        syncWorkspacePipelines(data.all_pipelines);
      }
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview();
      reloadUsers?.();
      toast.success(
        creatingNew
          ? tr("sales_pipe_toast_created", `Sub-menu "${cleanName}" berhasil dibuat`).replace("{name}", cleanName)
          : tr("sales_pipe_toast_saved", `Pengaturan "${cleanName}" berhasil disimpan`).replace("{name}", cleanName)
      );
      if (creatingNew && data?.pipeline?.id) {
        setCreatingNew(false);
        setSelectedId(data.pipeline.id);
        onSelectPipeline?.(data.pipeline.id);
      }
      onUpdated?.(data);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan pengaturan Sales Pipeline"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedPipeline || selectedPipeline.is_default) return;
    setDeleting(true);
    try {
      const { data } = await api.delete(
        `/sales/pipelines/${encodeURIComponent(selectedPipeline.id)}`
      );
      if (data?.all_pipelines) {
        syncWorkspacePipelines(data.all_pipelines);
      }
      invalidateApiGetCache("/sales");
      clearCachedSalesOverview();
      toast.success(
        data?.moved_deals_count > 0
          ? `Pipeline "${selectedPipeline.name}" dihapus (${data.moved_deals_count} deal dipindahkan ke pipeline utama)`
          : `Pipeline "${selectedPipeline.name}" berhasil dihapus`
      );
      setConfirmDelete(false);
      setSelectedId("default");
      if (activePipelineId === selectedPipeline.id) {
        onSelectPipeline?.("default");
      }
      onUpdated?.(data);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus sub-menu Sales Pipeline"));
    } finally {
      setDeleting(false);
    }
  };

  const assignedCount = memberIds.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88dvh] w-[calc(100vw-1.5rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-surface p-0 sm:p-0">
        <DialogHeader className="shrink-0 border-b border-border bg-surface2/40 px-5 py-4 text-left">
          <div className="flex items-start gap-2.5 pr-8">
            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <TrendingUp className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-base font-extrabold text-ink">
                {tr("sales_pipe_mgr_title", "Kelola Sub-Menu Sales Pipeline & Akses Tim")}
              </DialogTitle>
              <DialogDescription className="text-xs text-sub mt-1 leading-relaxed">
                {tr(
                  "sales_pipe_mgr_desc",
                  "Buat beberapa Sales Pipeline dengan nama kustom (misal untuk beda perusahaan/PT) dan atur siapa saja sales yang bisa masuk ke masing-masing pipeline. Jika hanya punya 1 akses, menu tetap tampil ringkas tanpa dropdown."
                )}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12 md:overflow-hidden">
          {/* Left column: list of pipelines */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-border bg-surface2/25 p-4 space-y-2.5 md:h-full md:overflow-y-auto scroll-thin">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sub">
                {tr("sales_pipe_list_label", "Daftar Pipeline")} ({basePipelines.length})
              </span>
              <button
                type="button"
                onClick={() => setCreatingNew(true)}
                data-testid="create-sales-pipeline-btn"
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-brand px-2.5 text-[11px] font-bold text-white shadow-xs transition hover:bg-brand/90 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{tr("sales_pipe_btn_add", "Tambah Baru")}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {basePipelines.map((p) => {
                const isSelected = !creatingNew && selectedPipeline?.id === p.id;
                const memCount = Array.isArray(p.member_ids) ? p.member_ids.length : 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setCreatingNew(false);
                      setSelectedId(p.id);
                    }}
                    data-testid={`select-sales-pipeline-${p.id}`}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? "border-brand bg-brand/8 shadow-2xs"
                        : "border-border bg-surface hover:bg-surface2/70"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="truncate text-xs font-extrabold text-ink">{p.name}</span>
                          {p.is_default && (
                            <span className="rounded bg-surface2 px-1.5 py-0.5 text-[10px] font-bold text-sub">
                              Utama
                            </span>
                          )}
                        </div>
                        {p.company_label && (
                          <p className="mt-0.5 truncate text-[11px] text-sub flex items-center gap-1">
                            <Building2 className="h-3 w-3 shrink-0 opacity-70" />
                            <span className="truncate">{p.company_label}</span>
                          </p>
                        )}
                      </div>
                      {Number.isFinite(Number(p.deals_count)) && (
                        <span className="shrink-0 rounded-md bg-surface2 px-1.5 py-0.5 text-[10px] font-bold text-sub tabular-nums">
                          {p.deals_count} deal
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-[10.5px] text-sub">
                      {p.restrict_members ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                          <Lock className="h-3 w-3" />
                          Khusus {memCount} anggota + Admin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                          <Users className="h-3 w-3" />
                          Semua anggota Sales ({memCount > 0 ? `+${memCount} khusus` : "terbuka"})
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right column: editor */}
          <form
            onSubmit={handleSave}
            className="md:col-span-7 flex min-h-0 flex-col md:h-full md:overflow-hidden"
          >
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 scroll-thin">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-sub">
                  {creatingNew
                    ? tr("sales_pipe_form_new", "Buat Sub-Menu Pipeline Baru")
                    : tr("sales_pipe_form_edit", "Edit Sub-Menu & Anggota")}
                </h4>
                {!creatingNew && selectedPipeline && onSelectPipeline && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPipeline(selectedPipeline.id);
                      onOpenChange?.(false);
                    }}
                    className="text-[11px] font-bold text-brand hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Buka Pipeline Ini →
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="min-w-0">
                  <label className="mb-1.5 block truncate text-xs font-semibold text-sub">
                    {tr("sales_pipe_lbl_name", "Nama Sub-Menu Pipeline")}{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Misal: PT ASLI Solusi"
                    data-testid="sales-pipeline-name-input"
                    className="h-9 w-full rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-ink outline-none focus:border-brand"
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1.5 block truncate text-xs font-semibold text-sub">
                    {tr("sales_pipe_lbl_company_clean", "Nama Perusahaan")}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={companyLabel}
                    onChange={(e) => setCompanyLabel(e.target.value)}
                    placeholder="Misal: PT Digital Nusantara"
                    data-testid="sales-pipeline-company-input"
                    className="h-9 w-full rounded-xl border border-border bg-surface px-3.5 text-xs font-medium text-ink outline-none focus:border-brand"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface2/40 p-3 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-ink">
                    {tr("sales_pipe_lbl_restrict", "Batasi Akses Hanya ke Anggota Terpilih")}
                  </p>
                  <p className="text-[11px] text-sub mt-0.5 leading-snug">
                    {restrictMembers
                      ? "Hanya sales/anggota yang dicentang di bawah (plus Super Admin) yang dapat masuk ke pipeline ini."
                      : "Semua pengguna yang memiliki akses modul Sales dapat melihat pipeline ini."}
                  </p>
                </div>
                <Switch
                  checked={restrictMembers}
                  onCheckedChange={setRestrictMembers}
                  data-testid="sales-pipeline-restrict-switch"
                />
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">
                    {tr("sales_pipe_lbl_members", "Anggota yang Di-assign")} ({assignedCount})
                  </span>
                  {memberIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMemberIds([])}
                      className="text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                    >
                      Kosongkan Pilihan
                    </button>
                  )}
                </div>

                <SearchBar
                  value={memberSearch}
                  onChange={setMemberSearch}
                  placeholder="Cari nama, divisi, atau jabatan..."
                  data-testid="pipeline-member-search-input"
                />

                <div className="max-h-48 overflow-y-auto rounded-xl border border-border bg-surface divide-y divide-border/70 scroll-thin">
                  {filteredUsers.map((u) => {
                    const isSuper = String(u.role || "").toLowerCase() === "super_admin";
                    const checked = memberIds.includes(u.user_id);
                    return (
                      <button
                        key={u.user_id}
                        type="button"
                        onClick={() => !isSuper && toggleMember(u.user_id)}
                        disabled={isSuper}
                        data-testid={`pipeline-member-row-${u.user_id}`}
                        className={`flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left text-xs transition ${
                          isSuper
                            ? "opacity-75 cursor-default bg-surface2/30"
                            : checked
                            ? "bg-brand/8 hover:bg-brand/12 cursor-pointer"
                            : "hover:bg-surface2/60 cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar user={u} size={28} showStatus={false} />
                          <div className="min-w-0">
                            <p className="truncate font-bold text-ink">{u.name}</p>
                            <p className="truncate text-[10.5px] text-sub">
                              {u.department || "General"}
                              {u.job_title ? ` · ${u.job_title}` : ""}
                            </p>
                          </div>
                        </div>
                        {isSuper ? (
                          <span className="shrink-0 rounded-md bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand">
                            Akses Penuh
                          </span>
                        ) : (
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                              checked
                                ? "border-brand bg-brand text-white"
                                : "border-border bg-surface"
                            }`}
                          >
                            {checked && <Check className="h-3.5 w-3.5" />}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <p className="py-4 text-center text-xs text-sub">Tidak ada anggota yang cocok.</p>
                  )}
                </div>
                <p className="text-[11px] text-sub">
                  Catatan: Anggota yang Anda centang otomatis mendapatkan akses Sales Pipeline untuk sub-menu ini.
                </p>
              </div>
            </div>

            <DialogFooter className="shrink-0 flex flex-row flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-3 sm:px-5 sm:justify-between">
              <div>
                {!creatingNew && selectedPipeline && !selectedPipeline.is_default && (
                  confirmDelete ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        Hapus & pindahkan semua deal ke utama?
                      </span>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={handleDelete}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                      >
                        {deleting ? "Menghapus..." : "Ya, Hapus"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-sub hover:text-ink cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      data-testid="delete-sales-pipeline-btn"
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 text-xs font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus Sub-Menu</span>
                    </button>
                  )
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => (creatingNew ? setCreatingNew(false) : onOpenChange?.(false))}
                  className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                >
                  {creatingNew ? "Batal Tambah" : "Tutup"}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  data-testid="save-sales-pipeline-btn"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-xs transition hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    {saving
                      ? "Menyimpan..."
                      : creatingNew
                      ? "Buat Sub-Menu"
                      : "Simpan Perubahan"}
                  </span>
                </button>
              </div>
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
