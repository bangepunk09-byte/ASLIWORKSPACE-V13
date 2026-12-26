import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Network,
  ChevronRight,
  ChevronDown,
  Plus,
  Pencil,
  Trash2,
  Download,
  Upload,
  GripVertical,
  Crown,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Users,
  Check,
  Building2,
  UserPlus,
  Layers,
  FileSpreadsheet,
  AlertTriangle
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg } from "../lib/api";
import { EXCEL_COLORS, exportStyledExcelWorkbook } from "../lib/styledExcelExport";
import { useSmoothExpandWidth } from "../lib/useSmoothExpandWidth";
import { Avatar, PageHeader, GhostButton, ExpandWidthButton, SearchBar } from "../components/common";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { AppSelect } from "../components/ui/select";
import { DivisionImpactBreakdown } from "../components/DivisionDeleteDialog";
import { EmployeesPanel } from "./Employees";

import { INITIAL_UNITS, ORG_UNITS_CACHE_BOX, hydrateOrgUnitsCache } from "../lib/bootstrapCaches";
import { getActiveRoomSlug, roomStorageKey, DEFAULT_ROOM_SLUG } from "../lib/roomContext";
export { INITIAL_UNITS, hydrateOrgUnitsCache };

const UNIT_COLORS = [
  "#FF5364",
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
  "#10B981",
  "#F59E0B",
  "#06B6D4",
  "#14B8A6",
  "#6366F1",
  "#F97316",
  "#64748B"
];

let ORG_UNITS_CACHE_ROOM = getActiveRoomSlug();
let ORG_UNITS_CACHE =
  ORG_UNITS_CACHE_BOX.roomSlug === ORG_UNITS_CACHE_ROOM
    ? ORG_UNITS_CACHE_BOX.units
    : ORG_UNITS_CACHE_ROOM === DEFAULT_ROOM_SLUG
      ? INITIAL_UNITS
      : [];

function getOrgCacheForActiveRoom() {
  const rid = getActiveRoomSlug();
  if (ORG_UNITS_CACHE_ROOM !== rid) {
    ORG_UNITS_CACHE_ROOM = rid;
    if (ORG_UNITS_CACHE_BOX.roomSlug === rid && Array.isArray(ORG_UNITS_CACHE_BOX.units)) {
      ORG_UNITS_CACHE = ORG_UNITS_CACHE_BOX.units;
    } else {
      try {
        const raw = localStorage.getItem(roomStorageKey("circle_org_units_cache", rid));
        if (raw) {
          const parsed = JSON.parse(raw);
          ORG_UNITS_CACHE = Array.isArray(parsed) ? parsed : [];
        } else {
          ORG_UNITS_CACHE = rid === DEFAULT_ROOM_SLUG ? INITIAL_UNITS : [];
        }
      } catch {
        ORG_UNITS_CACHE = rid === DEFAULT_ROOM_SLUG ? INITIAL_UNITS : [];
      }
    }
  }
  return ORG_UNITS_CACHE;
}

function UnitDialog({ state, setState, units, levels, humanUsers, divisions, onDone }) {
  const { t: tr } = useApp();
  const [f, setF] = useState({});
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    if (state.unit) {
      setF({
        ...state.unit,
        division: state.unit.division || state.unit.name || "",
        color: state.unit.color || "#FF5364"
      });
      setSelectedMembers(
        humanUsers
          .filter((u) => u.org_unit_id === state.unit.id)
          .map((u) => u.user_id)
      );
    } else {
      setF({
        name: "",
        division: "",
        description: "",
        level: state.parent_id ? (levels[1] || "Division") : (levels[0] || "Executive"),
        color: UNIT_COLORS[units.length % UNIT_COLORS.length],
        parent_id: state.parent_id || "",
        head_id: ""
      });
      setSelectedMembers([]);
    }
  }, [state, humanUsers, levels, units.length]);

  if (!state) return null;

  const toggleMember = (uid) => {
    setSelectedMembers((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const save = async () => {
    const cleanName = String(f.name || "").trim();
    if (!cleanName) return toast.error("Nama unit / divisi wajib diisi");
    setSaving(true);
    try {
      const payload = {
        name: cleanName,
        division: String(f.division || cleanName).trim(),
        description: String(f.description || "").trim(),
        level: f.level || "Division",
        color: f.color || "#FF5364",
        head_id: f.head_id || null,
        parent_id: f.parent_id || null,
        member_ids: selectedMembers,
        sync_division: true
      };
      if (state.unit) {
        await api.patch(`/org/units/${state.unit.id}`, payload);
        toast.success(`Unit "${cleanName}" berhasil diperbarui!`);
      } else {
        await api.post("/org/units", payload);
        toast.success(`Unit "${cleanName}" berhasil ditambahkan!`);
      }
      setState(null);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const inp = "h-10 w-full rounded-xl border border-border bg-surface2/75 px-3.5 text-sm outline-none focus:border-brand";
  const allDivisionOptions = Array.from(
    new Set([...(divisions || []), f.division, f.name].filter(Boolean))
  );

  return (
    <Dialog open onOpenChange={() => setState(null)}>
      <DialogContent className="bg-surface rounded-3xl max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{state.unit ? tr("org_unit_edit_title", "Edit Unit & Divisi Organisasi") : tr("org_unit_add_title", "Tambah Unit / Divisi Baru")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">{tr("org_unit_name_label", "Nama Unit / Divisi *")}</label>
              <input
                value={f.name || ""}
                onChange={(e) =>
                  setF((prev) => ({
                    ...prev,
                    name: e.target.value,
                    division: !prev.division || prev.division === prev.name ? e.target.value : prev.division
                  }))
                }
                placeholder={tr("org_unit_name_ph", "Mis. Engineering, Marketing")}
                className={inp}
                data-testid="unit-name-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">{tr("org_unit_division_label", "Tag Divisi Terhubung")}</label>
              <input
                list="org-divisions-datalist"
                value={f.division || ""}
                onChange={(e) => setF({ ...f, division: e.target.value })}
                placeholder={tr("org_unit_division_ph", "Nama divisi")}
                className={inp}
                data-testid="unit-division-input"
              />
              <datalist id="org-divisions-datalist">
                {allDivisionOptions.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{tr("org_unit_desc_label", "Deskripsi Fokus Unit")}</label>
            <input
              value={f.description || ""}
              onChange={(e) => setF({ ...f, description: e.target.value })}
              placeholder={tr("org_unit_desc_ph", "Deskripsi singkat tanggung jawab divisi / unit...")}
              className={inp}
              data-testid="unit-desc-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">{tr("org_unit_level_label", "Level")}</label>
              <AppSelect
                value={f.level || ""}
                onChange={(e) => setF({ ...f, level: e.target.value })}
                placeholder={tr("org_unit_level_ph", "Pilih level")}
                className={inp}
                data-testid="unit-level-select"
              >
                {levels.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </AppSelect>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">{tr("org_unit_parent_label", "Unit Induk")}</label>
              <AppSelect
                value={f.parent_id || ""}
                onChange={(e) => setF({ ...f, parent_id: e.target.value })}
                placeholder={tr("org_unit_no_parent", "Tanpa Induk")}
                className={inp}
                data-testid="unit-parent-select"
              >
                <option value="">{tr("org_unit_no_parent", "Tanpa Induk")}</option>
                {units
                  .filter((u) => u.id !== state.unit?.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>{u.name} · {u.level}</option>
                  ))}
              </AppSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">{tr("org_unit_head_label", "Kepala Unit / Pimpinan")}</label>
              <AppSelect
                value={f.head_id || ""}
                onChange={(e) => setF({ ...f, head_id: e.target.value })}
                placeholder={tr("org_unit_head_ph", "Belum ditentukan")}
                className={inp}
                data-testid="unit-head-select"
              >
                <option value="">{tr("org_unit_head_ph", "Belum ditentukan")}</option>
                {humanUsers.map((u) => (
                  <option key={u.user_id} value={u.user_id}>{u.name} · {u.job_title || u.department}</option>
                ))}
              </AppSelect>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">{tr("org_unit_color_label", "Warna Identitas Unit")}</label>
              <div className="flex items-center gap-1.5 h-10">
                {UNIT_COLORS.slice(0, 7).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setF({ ...f, color: c })}
                    className={`h-6 w-6 rounded-full border transition-transform ${
                      f.color === c ? "scale-110 ring-2 ring-ink ring-offset-1" : "opacity-80 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <input
                  type="color"
                  value={f.color || "#FF5364"}
                  onChange={(e) => setF({ ...f, color: e.target.value })}
                  className="h-7 w-7 cursor-pointer rounded-lg border bg-surface2 p-0.5"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-sub">
              <span>{tr("org_unit_members_label", "Anggota Unit")} ({selectedMembers.length} {tr("directory_selected_suffix", "dipilih")})</span>
              <span className="text-[11px] font-normal">{tr("org_unit_members_hint", "Otomatis menyelaraskan divisi anggota")}</span>
            </label>
            <div className="max-h-40 overflow-y-auto rounded-2xl border bg-surface2/60 p-2 space-y-1">
              {humanUsers.map((u) => {
                const checked = selectedMembers.includes(u.user_id);
                return (
                  <label
                    key={u.user_id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                      checked ? "bg-brand/10 text-ink font-semibold" : "hover:bg-surface"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMember(u.user_id)}
                        className="accent-[var(--c-accent)]"
                      />
                      <Avatar user={u} size={22} showStatus={false} />
                      <span className="truncate">{u.name}</span>
                    </span>
                    <span className="text-[11px] text-sub truncate">{u.department || "—"}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <button
              type="button"
              onClick={() => setState(null)}
              className="btn-ghost h-10 border px-4 text-sm font-semibold"
            >
              {tr("common_cancel", "Batal")}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={save}
              className="btn-accent h-10 px-5 text-sm font-semibold disabled:opacity-50"
              data-testid="unit-save-btn"
            >
              {saving ? tr("org_unit_saving_btn", "Menyimpan...") : tr("org_unit_save_btn", "Simpan Unit")}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ unit, setUnit, units, counts, onDone }) {
  const { t: tr } = useApp();
  const [to, setTo] = useState("");
  const [removeDiv, setRemoveDiv] = useState(true);
  const [impact, setImpact] = useState(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [impactErr, setImpactErr] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!unit?.id) {
      setImpact(null);
      setImpactErr("");
      setTo("");
      setRemoveDiv(true);
      return;
    }
    let cancelled = false;
    setLoadingImpact(true);
    setImpactErr("");
    api
      .get(`/org/units/${unit.id}/delete-impact`, {
        params: { remove_division: removeDiv },
      })
      .then((r) => {
        if (!cancelled) setImpact(r.data);
      })
      .catch((e) => {
        if (!cancelled) setImpactErr(errMsg(e, "Gagal memuat rincian dampak penghapusan."));
      })
      .finally(() => {
        if (!cancelled) setLoadingImpact(false);
      });
    return () => {
      cancelled = true;
    };
  }, [unit?.id, removeDiv]);

  if (!unit) return null;
  const nonEmpty = Boolean(counts.kids || counts.members || Number(impact?.counts?.employees || 0) > 0);
  const affectedEmpCount = Number(impact?.counts?.employees ?? counts.members ?? 0);
  const willRemoveDivision = Boolean(impact?.will_remove_division);

  const del = async () => {
    if (submitting || loadingImpact) return;
    setSubmitting(true);
    try {
      await api.delete(`/org/units/${unit.id}`, {
        params: {
          ...(to ? { reassign_to: to } : {}),
          remove_division: removeDiv
        }
      });
      toast.success(`Unit "${unit.name}" berhasil dihapus`);
      setUnit(null);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <Dialog open onOpenChange={(v) => !submitting && !v && setUnit(null)}>
      <DialogContent className="bg-surface rounded-3xl max-w-lg" data-testid="org-delete-dialog">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF5364]/10 text-[#FF5364]">
              <AlertTriangle size={20} />
            </span>
            <div className="min-w-0 text-left">
              <DialogTitle className="text-base font-bold text-ink leading-snug">
                {tr("org_del_title_prefix", "Hapus Unit")} “{unit.name}”?
              </DialogTitle>
              <DialogDescription className="mt-1 text-xs text-sub leading-relaxed">
                {willRemoveDivision
                  ? tr(
                      "org_del_cascade_desc",
                      "Unit ini merupakan satu-satunya unit untuk divisi tersebut. Jika dihapus bersama divisinya, seluruh data operasional divisi ikut terhapus permanen."
                    )
                  : tr(
                      "org_del_unit_only_desc",
                      "Unit organisasi ini akan dihapus dari struktur. Akun karyawan tetap aktif."
                    )}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <label className="flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={removeDiv}
            disabled={submitting}
            onChange={(e) => setRemoveDiv(e.target.checked)}
            className="accent-[#FF5364]"
            data-testid="org-del-remove-div-checkbox"
          />
          {tr("org_del_remove_div", "Hapus juga dari daftar divisi apabila tidak dipakai unit lain")}
        </label>

        {willRemoveDivision ? (
          <DivisionImpactBreakdown
            counts={impact?.counts}
            loading={loadingImpact}
            error={impactErr}
            extraRows={
              counts.kids > 0
                ? [
                    {
                      label: tr("org_del_subunits_row", "Sub-unit Turunan"),
                      detail: `${counts.kids} sub-unit dipindahkan`,
                      total: counts.kids,
                    },
                  ]
                : []
            }
          />
        ) : (
          !loadingImpact && (
            <div className="rounded-xl border border-border bg-surface2/35 px-3.5 py-2.5 text-xs text-sub">
              {counts.kids || counts.members ? (
                <span>
                  Terdapat <strong className="font-mono tabular-nums text-ink">{counts.kids}</strong> sub-unit dan{" "}
                  <strong className="font-mono tabular-nums text-ink">{counts.members}</strong> anggota di unit ini.
                </span>
              ) : (
                <span>{tr("org_del_empty_desc", "Unit ini kosong dan dapat dihapus dengan aman.")}</span>
              )}
            </div>
          )
        )}

        {(nonEmpty || affectedEmpCount > 0) && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink">
              Pemindahan Anggota / Sub-unit{" "}
              <span className="font-mono tabular-nums text-sub font-normal">({affectedEmpCount} karyawan)</span>
            </label>
            <p className="text-xs text-sub leading-relaxed">
              Akun karyawan tetap aktif. Pilih unit/divisi tujuan pemindahan atau biarkan kosong tanpa divisi:
            </p>
            <AppSelect
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm font-medium"
              data-testid="reassign-select"
            >
              <option value="">
                Kosongkan / Tanpa Divisi (akun tetap aktif)
              </option>
              {units
                .filter((u) => u.id !== unit.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    Pindahkan ke: {u.name}{u.division && u.division !== u.name ? ` (${u.division})` : ""}
                  </option>
                ))}
            </AppSelect>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setUnit(null)}
            className="btn-ghost h-10 border px-4 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {tr("common_cancel", "Batal")}
          </button>
          <button
            type="button"
            onClick={del}
            disabled={loadingImpact || submitting}
            className="h-10 rounded-full bg-[#FF5364] hover:bg-[#e64454] px-5 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-40"
            data-testid="confirm-delete-unit-btn"
          >
            {submitting
              ? tr("div_del_deleting", "Menghapus…")
              : willRemoveDivision
              ? tr("div_del_confirm_btn", "Ya, Hapus Permanen")
              : tr("org_del_confirm_btn", "Hapus Unit")}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Node({ unit, siblingsIndex, siblingsCount, tree, members, depth, ctx }) {
  const [open, setOpen] = useState(depth < 2);
  const { userMap, t: tr } = useApp();
  const navigate = useNavigate();
  const kids = tree[unit.id] || [];
  const mem = members[unit.id] || [];
  const total = ctx.totals[unit.id] || 0;
  const head = userMap[unit.head_id];
  const hit =
    ctx.q &&
    (unit.name?.toLowerCase().includes(ctx.q) ||
      (unit.division || "").toLowerCase().includes(ctx.q) ||
      mem.some((u) => u.name.toLowerCase().includes(ctx.q)));

  useEffect(() => {
    if (ctx.q && ctx.hasHit(unit.id)) setOpen(true);
  }, [ctx.q]); // eslint-disable-line

  const drop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const d = JSON.parse(e.dataTransfer.getData("text/plain") || "{}");
    try {
      if (d.unit && d.unit !== unit.id) {
        await api.patch(`/org/units/${d.unit}`, { parent_id: unit.id });
      } else if (d.user) {
        await api.patch(`/org/members/${d.user}`, {
          org_unit_id: unit.id,
          department: unit.division || unit.name
        });
      } else {
        return;
      }
      toast.success("Struktur berhasil diperbarui");
      ctx.reload();
    } catch (er) {
      toast.error(errMsg(er));
    }
  };

  const accentColor = unit.color || "#FF5364";

  return (
    <div className={depth ? (depth >= 3 ? "ml-1.5 sm:ml-7 border-l pl-1.5 sm:pl-5" : "ml-2.5 sm:ml-7 border-l pl-2 sm:pl-5") : ""}>
      <div
        draggable={ctx.admin}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", JSON.stringify({ unit: unit.id }))}
        onDragOver={(e) => ctx.canMove && e.preventDefault()}
        onDrop={drop}
        className={`group my-2 flex min-w-0 flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 overflow-hidden rounded-2xl border bg-surface p-3 sm:p-3.5 shadow-xs transition-all hover:shadow-sm ${
          hit ? "border-[var(--c-accent)] bg-brand/5" : ""
        }`}
        data-testid={`org-unit-${unit.id}`}
      >
        {ctx.admin && <GripVertical size={15} className="hidden cursor-grab text-sub sm:block" />}
        <button
          onClick={() => setOpen(!open)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl hover:bg-surface2"
          aria-label="Expand"
          data-testid={`org-toggle-${unit.id}`}
        >
          {kids.length || mem.length ? (
            open ? <ChevronDown size={16} /> : <ChevronRight size={16} />
          ) : (
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accentColor }} />
          )}
        </button>

        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white font-bold text-xs shadow-2xs"
          style={{ backgroundColor: accentColor }}
        >
          {(unit.name || "U").slice(0, 2).toUpperCase()}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-bold text-ink leading-snug py-0.5">{unit.name}</p>
            <span className="rounded-full bg-surface2 px-2.5 py-0.5 text-[11px] font-semibold text-sub">
              {unit.level}
            </span>
            {unit.division && unit.division !== unit.name && (
              <span className="rounded-full bg-soft-blue px-2.5 py-0.5 text-[11px] font-semibold">
                {tr("org_node_div_prefix", "Divisi:")} {unit.division}
              </span>
            )}
          </div>
          <p className="text-xs text-sub truncate mt-0.5">
            {unit.description ? `${unit.description} · ` : ""}
            {total} {tr("org_node_members_unit", "anggota")}{kids.length ? ` · ${kids.length} ${tr("org_node_subunits_unit", "sub-unit")}` : ""}
          </p>
        </div>

        {head && (
          <span className="hidden items-center gap-1.5 rounded-full bg-soft-yellow px-3 py-1 text-xs font-semibold sm:flex">
            <Crown size={12} />
            {head.name}
          </span>
        )}

        {ctx.admin && (
          <div className="flex items-center gap-1 w-full sm:w-auto justify-end pt-2 mt-0.5 border-t border-slate-200/60 dark:border-slate-800/60 sm:border-t-0 sm:pt-0 sm:mt-0 sm:ml-auto">
            <button
              type="button"
              disabled={siblingsIndex === 0}
              onClick={() => ctx.reorder(unit.id, "up")}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2 disabled:opacity-30"
              title="Geser ke atas"
              data-testid={`org-up-${unit.id}`}
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              disabled={siblingsIndex === siblingsCount - 1}
              onClick={() => ctx.reorder(unit.id, "down")}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2 disabled:opacity-30"
              title="Geser ke bawah"
              data-testid={`org-down-${unit.id}`}
            >
              <ArrowDown size={14} />
            </button>
            <button
              type="button"
              onClick={() => ctx.add(unit.id)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2"
              title="Tambah sub-unit di bawah unit ini"
              data-testid={`org-add-${unit.id}`}
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              onClick={() => ctx.edit(unit)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2"
              title="Edit unit & anggota"
              data-testid={`org-edit-${unit.id}`}
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              onClick={() => ctx.del(unit)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-surface2"
              title="Hapus unit"
              data-testid={`org-delete-${unit.id}`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      {open && (
        <>
          {mem.length > 0 && (
            <div className="ml-2.5 sm:ml-7 flex flex-wrap gap-2.5 sm:gap-3 border-l pl-2.5 sm:pl-5 py-2">
              {mem.map((u) => (
                <button
                  key={u.user_id}
                  draggable={ctx.canMove}
                  onDragStart={(e) => {
                    e.stopPropagation();
                    e.dataTransfer.setData("text/plain", JSON.stringify({ user: u.user_id }));
                  }}
                  onClick={() => navigate(`/people/${u.user_id}`)}
                  className={`flex items-center gap-2.5 rounded-full border bg-surface py-2 pl-2 pr-4 text-left shadow-2xs hover:border-brand transition-colors ${
                    ctx.q && u.name.toLowerCase().includes(ctx.q) ? "border-[var(--c-accent)] bg-brand/5" : ""
                  }`}
                  data-testid={`org-member-${u.user_id}`}
                >
                  <Avatar user={u} size={34} />
                  <span className="leading-tight">
                    <span className="block text-xs font-bold text-ink">{u.name}</span>
                    <span className="mt-0.5 block text-[10.5px] text-sub">
                      {u.job_title || u.department}
                      {userMap[u.manager_id] ? ` · ↑ ${userMap[u.manager_id].name.split(" ")[0]}` : ""}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {kids.map((k, idx) => (
            <Node
              key={k.id}
              unit={k}
              siblingsIndex={idx}
              siblingsCount={kids.length}
              tree={tree}
              members={members}
              depth={depth + 1}
              ctx={ctx}
            />
          ))}
        </>
      )}
    </div>
  );
}

function Table({ units, humanUsers, divisions, reload, canMove }) {
  const { t: tr } = useApp();
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);

  useEffect(() => {
    const initial = {};
    humanUsers.forEach((u) => {
      initial[u.user_id] = {
        job_title: u.job_title || "",
        department: u.department || "Management",
        org_unit_id: u.org_unit_id || "",
        manager_id: u.manager_id || ""
      };
    });
    setDrafts(initial);
  }, [humanUsers]);

  const setField = (uid, key, val) => {
    setDrafts((prev) => {
      const current = prev[uid] || {};
      const next = { ...current, [key]: val };
      // Automatically align unit <-> division when one is changed in the table
      if (key === "org_unit_id" && val) {
        const matchedUnit = units.find((u) => u.id === val);
        if (matchedUnit) next.department = matchedUnit.division || matchedUnit.name;
      } else if (key === "department" && val) {
        const matchedUnit = units.find(
          (u) => (u.division || u.name || "").toLowerCase() === String(val).toLowerCase()
        );
        if (matchedUnit) next.org_unit_id = matchedUnit.id;
      }
      return { ...prev, [uid]: next };
    });
  };

  const saveRow = async (uid, patchOverride) => {
    const payload = patchOverride || drafts[uid];
    if (!payload) return;
    setSavingId(uid);
    try {
      await api.patch(`/org/members/${uid}`, {
        job_title: payload.job_title,
        department: payload.department,
        org_unit_id: payload.org_unit_id || null,
        manager_id: payload.manager_id || null
      });
      toast.success("Data organisasi employee berhasil disimpan!");
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSavingId(null);
    }
  };

  const allDivisions = Array.from(
    new Set([
      ...(divisions || []),
      ...units.map((u) => u.division || u.name).filter(Boolean),
      ...humanUsers.map((u) => u.department).filter(Boolean)
    ])
  );

  return (
    <div className="card overflow-x-auto" data-testid="org-management-table">
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr className="border-b text-left text-xs font-bold uppercase tracking-wider text-sub">
            <th className="p-3.5">{tr("org_table_col_employee", "Employee")}</th>
            <th className="p-3.5">{tr("org_table_col_job", "Jabatan")}</th>
            <th className="p-3.5">{tr("org_table_col_division", "Divisi")}</th>
            <th className="p-3.5">{tr("org_table_col_unit", "Unit Organisasi")}</th>
            <th className="p-3.5">{tr("org_table_col_manager", "Reporting Line")}</th>
            {canMove && <th className="p-3.5 text-right">{tr("org_table_col_action", "Aksi")}</th>}
          </tr>
        </thead>
        <tbody>
          {humanUsers.map((u) => {
            const d = drafts[u.user_id] || {
              job_title: u.job_title || "",
              department: u.department || "",
              org_unit_id: u.org_unit_id || "",
              manager_id: u.manager_id || ""
            };
            return (
              <tr key={u.user_id} className="border-b last:border-0 hover:bg-surface2/40 transition-colors">
                <td className="p-3.5">
                  <span className="flex items-center gap-2.5">
                    <Avatar user={u} size={32} showStatus={false} />
                    <span>
                      <span className="block font-bold text-ink">{u.name}</span>
                      <span className="block text-xs text-sub">{u.email}</span>
                    </span>
                  </span>
                </td>
                <td className="p-3.5">
                  {canMove ? (
                    <input
                      value={d.job_title}
                      onChange={(e) => setField(u.user_id, "job_title", e.target.value)}
                      placeholder={tr("org_table_job_ph", "Jabatan...")}
                      className="h-9 w-full rounded-xl border bg-surface2 px-2.5 text-xs outline-none focus:border-brand"
                    />
                  ) : (
                    u.job_title || "—"
                  )}
                </td>
                <td className="p-3.5">
                  <AppSelect
                    disabled={!canMove}
                    value={d.department || ""}
                    onChange={(e) => setField(u.user_id, "department", e.target.value)}
                    placeholder={tr("org_table_div_ph", "Pilih divisi")}
                    className="h-9 w-full rounded-xl border bg-surface2 px-2.5 text-xs font-medium"
                    data-testid={`table-dept-${u.user_id}`}
                  >
                    {allDivisions.map((divName) => (
                      <option key={divName} value={divName}>{divName}</option>
                    ))}
                  </AppSelect>
                </td>
                <td className="p-3.5">
                  <AppSelect
                    disabled={!canMove}
                    value={d.org_unit_id || ""}
                    onChange={(e) => setField(u.user_id, "org_unit_id", e.target.value)}
                    placeholder={tr("org_table_unassigned", "Belum ditugaskan")}
                    className="h-9 w-full rounded-xl border bg-surface2 px-2.5 text-xs font-medium"
                    data-testid={`table-unit-${u.user_id}`}
                  >
                    <option value="">{tr("org_table_unassigned", "Belum ditugaskan")}</option>
                    {units.map((x) => (
                      <option key={x.id} value={x.id}>{x.name} · {x.level}</option>
                    ))}
                  </AppSelect>
                </td>
                <td className="p-3.5">
                  <AppSelect
                    disabled={!canMove}
                    value={d.manager_id || ""}
                    onChange={(e) => setField(u.user_id, "manager_id", e.target.value)}
                    placeholder={tr("org_table_no_manager", "Tidak ada")}
                    className="h-9 w-full rounded-xl border bg-surface2 px-2.5 text-xs font-medium"
                    data-testid={`table-manager-${u.user_id}`}
                  >
                    <option value="">{tr("org_table_no_manager", "Tidak ada")}</option>
                    {humanUsers
                      .filter((x) => x.user_id !== u.user_id)
                      .map((x) => (
                        <option key={x.user_id} value={x.user_id}>{x.name}</option>
                      ))}
                  </AppSelect>
                </td>
                {canMove && (
                  <td className="p-3.5 text-right">
                    <button
                      type="button"
                      disabled={savingId === u.user_id}
                      onClick={() => saveRow(u.user_id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white shadow-2xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      data-testid={`table-save-${u.user_id}`}
                    >
                      <Check size={13} />
                      {savingId === u.user_id ? tr("org_table_saving", "Menyimpan...") : tr("org_table_save", "Simpan")}
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Org() {
  const { users, ws, orgUnits: ctxOrgUnits, isAdmin, isManager, reloadUsers, reloadWs, subscribe, t, currentRoomSlug } = useApp();
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_org_wide_layout");
  const activeRid = currentRoomSlug || getActiveRoomSlug();
  const [units, setUnits] = useState(() => {
    if (Array.isArray(ctxOrgUnits) && (ctxOrgUnits.length > 0 || activeRid !== DEFAULT_ROOM_SLUG)) {
      ORG_UNITS_CACHE_ROOM = activeRid;
      ORG_UNITS_CACHE = ctxOrgUnits;
      return ctxOrgUnits;
    }
    return getOrgCacheForActiveRoom();
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedView = searchParams.get("view");
  const validViews = new Set(["chart", "grid", "table", "employee"]);
  const [view, setView] = useState(() => (validViews.has(requestedView) ? requestedView : "chart"));
  useEffect(() => {
    if (requestedView && validViews.has(requestedView) && requestedView !== view) {
      setView(requestedView);
    }
  }, [requestedView]); // eslint-disable-line react-hooks/exhaustive-deps
  const handleChangeView = (nextView) => {
    setView(nextView);
    const nextParams = new URLSearchParams(searchParams);
    if (nextView === "chart") nextParams.delete("view");
    else nextParams.set("view", nextView);
    setSearchParams(nextParams, { replace: true });
  };
  const [q, setQ] = useState("");
  const [dlg, setDlg] = useState(null);
  const [delUnit, setDelUnit] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const fileRef = useRef(null);

  const humanUsers = useMemo(
    () =>
      (users || [])
        .filter((u) => !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant")
        .sort((a, b) =>
          String(a?.name || a?.email || "")
            .trim()
            .localeCompare(String(b?.name || b?.email || "").trim(), "id", { sensitivity: "base" })
        ),
    [users]
  );

  useEffect(() => {
    if (Array.isArray(ctxOrgUnits)) {
      ORG_UNITS_CACHE_ROOM = activeRid;
      ORG_UNITS_CACHE = ctxOrgUnits;
      setUnits(ctxOrgUnits);
    } else {
      setUnits(getOrgCacheForActiveRoom());
    }
  }, [ctxOrgUnits, activeRid]);

  const load = () =>
    api
      .get("/org/units")
      .then((r) => {
        if (Array.isArray(r.data)) {
          ORG_UNITS_CACHE_ROOM = getActiveRoomSlug();
          ORG_UNITS_CACHE = r.data;
          setUnits(r.data);
          hydrateOrgUnitsCache(r.data);
        }
      })
      .catch(() => {});

  useEffect(() => {
    if (!Array.isArray(ctxOrgUnits) || (ctxOrgUnits.length === 0 && activeRid === DEFAULT_ROOM_SLUG)) {
      load();
    }
  }, [ctxOrgUnits, activeRid]);

  useEffect(() => {
    return subscribe((evt) => {
      if (evt.type === "org:changed" || evt.type === "workspace:changed" || evt.type === "users:changed") {
        load();
      }
    });
  }, [subscribe]);

  const reload = () => {
    load();
    reloadUsers();
    reloadWs();
  };

  const handleSyncDivisions = async () => {
    setSyncing(true);
    try {
      const { data } = await api.post("/org/sync-divisions");
      if (Array.isArray(data?.units)) {
        ORG_UNITS_CACHE_ROOM = getActiveRoomSlug();
        ORG_UNITS_CACHE = data.units;
        setUnits(data.units);
        hydrateOrgUnitsCache(data.units);
      }
      reloadUsers();
      reloadWs();
      toast.success("Struktur organisasi & daftar divisi berhasil diselaraskan!");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSyncing(false);
    }
  };

  const handleReorder = async (unitId, direction) => {
    try {
      const { data } = await api.post("/org/units/reorder", { unit_id: unitId, direction });
      if (Array.isArray(data)) {
        ORG_UNITS_CACHE_ROOM = getActiveRoomSlug();
        ORG_UNITS_CACHE = data;
        setUnits(data);
        hydrateOrgUnitsCache(data);
      }
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const { tree, members, totals, roots } = useMemo(() => {
    const tr = {};
    const mem = {};
    const tot = {};
    const unitIds = new Set((units || []).map((u) => u.id));
    (units || []).forEach((u) => {
      const pid = u.parent_id && unitIds.has(u.parent_id) ? u.parent_id : "root";
      (tr[pid] = tr[pid] || []).push(u);
    });
    humanUsers.forEach((u) => {
      if (u.org_unit_id && unitIds.has(u.org_unit_id)) {
        (mem[u.org_unit_id] = mem[u.org_unit_id] || []).push(u);
      }
    });
    const count = (id) =>
      (tot[id] = (mem[id] || []).length + (tr[id] || []).reduce((a, k) => a + count(k.id), 0));
    (tr.root || []).forEach((r) => count(r.id));
    return { tree: tr, members: mem, totals: tot, roots: tr.root || [] };
  }, [units, humanUsers]);

  const ql = q.toLowerCase();
  const hasHit = (id) =>
    (members[id] || []).some((u) => u.name.toLowerCase().includes(ql)) ||
    (tree[id] || []).some((k) => k.name?.toLowerCase().includes(ql) || hasHit(k.id));

  const ctx = {
    admin: isAdmin,
    canMove: isManager,
    totals,
    q: ql,
    hasHit,
    reload,
    reorder: handleReorder,
    add: (pid) => setDlg({ parent_id: pid }),
    edit: (u) => setDlg({ unit: u }),
    del: setDelUnit
  };

  const unitIdsSet = useMemo(() => new Set((units || []).map((u) => u.id)), [units]);
  const unassigned = humanUsers.filter((u) => !u.org_unit_id || !unitIdsSet.has(u.org_unit_id));

  const quickAssignMember = async (uid, unitId) => {
    if (!unitId) return;
    const targetUnit = units.find((u) => u.id === unitId);
    try {
      await api.patch(`/org/members/${uid}`, {
        org_unit_id: unitId,
        department: targetUnit ? targetUnit.division || targetUnit.name : undefined
      });
      toast.success("Anggota berhasil ditempatkan ke unit!");
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const importCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    e.target.value = "";
    try {
      const { data } = await api.post("/org/import", fd);
      toast.success(`Berhasil mengimpor CSV: ${data.created} unit baru, ${data.updated} diperbarui`);
      reload();
    } catch (er) {
      toast.error(errMsg(er));
    }
  };

  const handleExportExcel = async () => {
    const list = Array.isArray(units) ? units : [];
    if (!list.length) {
      toast.info("Belum ada unit organisasi untuk diekspor.");
      return;
    }
    const userById = new Map(humanUsers.map((u) => [u.user_id, u]));
    const rows = list.map((u) => ({
      id: u.id || "",
      name: u.name || "",
      division: u.division || u.name || "",
      level: u.level || "Division",
      parent_id: u.parent_id || "",
      head_name: userById.get(u.head_id)?.name || "",
      members_count: (members[u.id] || []).length,
    }));
    const totalMembers = rows.reduce((acc, r) => acc + Number(r.members_count || 0), 0);
    try {
      await exportStyledExcelWorkbook({
        fileName: `struktur-organisasi-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheets: [
          {
            name: "Struktur Organisasi",
            title: "Laporan Struktur Organisasi",
            metaParts: ["Sumber: Struktur Organisasi (ASLISPACE)"],
            showIndex: true,
            totalLabel: `Total (${rows.length} unit)`,
            kpis: [
              {
                label: "Total Unit",
                value: rows.length,
                fmt: "#,##0",
                bg: EXCEL_COLORS.kpiSlateBg,
                accent: EXCEL_COLORS.navy,
                fg: EXCEL_COLORS.navy,
              },
              {
                label: "Total Anggota Terpetakan",
                value: totalMembers,
                fmt: "#,##0",
                bg: EXCEL_COLORS.kpiEmeraldBg,
                accent: EXCEL_COLORS.emerald,
                fg: EXCEL_COLORS.emerald,
              },
              {
                label: "Unit Tanpa Induk (Root)",
                value: roots.length,
                fmt: "#,##0",
                bg: EXCEL_COLORS.kpiIndigoBg,
                accent: EXCEL_COLORS.indigo,
                fg: EXCEL_COLORS.indigo,
              },
            ],
            columns: [
              { header: "Unit ID", key: "id", width: 20 },
              { header: "Nama Unit", key: "name", width: 26, bold: true },
              { header: "Divisi", key: "division", width: 22 },
              { header: "Level", key: "level", width: 15, align: "center" },
              { header: "Parent Unit ID", key: "parent_id", width: 20 },
              { header: "Kepala Unit", key: "head_name", width: 24 },
              { header: "Jumlah Anggota", key: "members_count", width: 15, type: "number", align: "center", sum: true },
            ],
            rows,
          },
        ],
      });
      toast.success("File Excel struktur organisasi berhasil diunduh");
    } catch {
      toast.error("Gagal mengekspor struktur organisasi ke Excel");
    }
  };

  const levels = ws?.org_levels?.length
    ? ws.org_levels
    : ["Executive", "Division", "Department", "Team"];

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 animate-crossfade"
      data-testid="org-page"
    >
      <PageHeader
        icon={Network}
        title={t("org_title", "Struktur Organisasi")}
        subtitle={t("org_subtitle", "Struktur organisasi yang selaras otomatis dengan seluruh divisi aktif di workspace. Tambah, edit, geser urutan, atau atur penempatan anggota.")}
        actions={
          <div className="flex w-full lg:w-auto flex-wrap items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={handleSyncDivisions}
                disabled={syncing}
                title={t("org_sync_btn", "Selaraskan Divisi")}
                aria-label={t("org_sync_btn", "Selaraskan Divisi")}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-sub shadow-xs hover:bg-surface2 hover:text-ink disabled:opacity-50 transition-colors cursor-pointer"
                data-testid="org-sync-divisions-btn"
              >
                <RefreshCw size={15} className={syncing ? "animate-spin" : ""} />
              </button>
            )}
            {(isManager || isAdmin) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="group inline-flex h-10 shrink-0 whitespace-nowrap items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-xs sm:text-sm font-semibold text-ink shadow-xs transition-colors hover:bg-surface2 focus:outline-none focus:border-brand cursor-pointer"
                    data-testid="org-export-import-menu-btn"
                  >
                    <Download size={14} className="text-sub" />
                    <span>{t("tasks_export_import", "Ekspor / Impor")}</span>
                    <ChevronDown size={14} className="text-sub opacity-75 shrink-0 transition-transform duration-150 ease-out group-data-[state=open]:rotate-180" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="bg-surface min-w-[200px]" align="end">
                  {isManager && (
                    <DropdownMenuItem
                      onClick={handleExportExcel}
                      data-testid="org-export-btn"
                    >
                      <FileSpreadsheet size={13} className="mr-2 text-emerald-600 dark:text-emerald-400" /> {t("org_export_btn", "Ekspor Excel")}
                    </DropdownMenuItem>
                  )}
                  {isManager && isAdmin && <div className="my-1 border-t opacity-50" />}
                  {isAdmin && (
                    <DropdownMenuItem
                      onClick={() => fileRef.current?.click()}
                      data-testid="org-import-btn"
                    >
                      <FileSpreadsheet size={13} className="mr-2 text-emerald-600 dark:text-emerald-400" /> {t("org_import_btn", "Impor CSV")}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {isAdmin && (
              <>
                <input ref={fileRef} type="file" accept=".csv" hidden onChange={importCsv} />
                <button
                  onClick={() => setDlg({ parent_id: roots[0]?.id || "" })}
                  className="btn-accent flex flex-1 lg:flex-initial h-10 items-center justify-center gap-2 px-3.5 sm:px-4 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
                  data-testid="org-add-unit-btn"
                >
                  <Plus size={16} />
                  {t("org_add_btn", "Tambah Unit / Divisi")}
                </button>
              </>
            )}
            <ExpandWidthButton wideLayout={wideLayout} onToggle={toggleWideLayout} />
          </div>
        }
      />

      {/* Summary Bar (Uniform with HR & Karyawan KPI Cards) */}
      {(() => {
        const subUnitsCount = Math.max(0, units.length - roots.length);
        const populatedUnitsCount = units.filter((u) => (members[u.id] || []).length > 0).length;
        const assignedUsersCount = Math.max(0, humanUsers.length - unassigned.length);
        return (
          <div className="mb-5 grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
            <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 shadow-2xs min-w-0">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11px] sm:text-xs font-semibold text-sub truncate">{t("org_stat_units", "Total Unit & Divisi")}</p>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-rose-50 text-brand dark:bg-rose-950/40">
                  <Network size={14} />
                </span>
              </div>
              <p className="mt-2 sm:mt-3 text-xl sm:text-2xl font-extrabold text-ink font-sans tabular-nums">{units.length}</p>
              <p className="mt-1 text-[11px] sm:text-xs text-sub font-sans tabular-nums leading-snug">
                <span className="font-bold text-emerald-600">{roots.length} unit induk</span> · {subUnitsCount} sub-unit
              </p>
            </div>

            <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 shadow-2xs min-w-0">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11px] sm:text-xs font-semibold text-sub truncate">{t("org_stat_divisions", "Divisi Terdaftar")}</p>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/40">
                  <Building2 size={14} />
                </span>
              </div>
              <p className="mt-2 sm:mt-3 text-xl sm:text-2xl font-extrabold text-ink font-sans tabular-nums">{(ws?.divisions || []).length}</p>
              <p className="mt-1 text-[11px] sm:text-xs text-sub font-sans tabular-nums leading-snug">
                {populatedUnitsCount} unit terisi · sinkron otomatis
              </p>
            </div>

            <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 shadow-2xs min-w-0">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11px] sm:text-xs font-semibold text-sub truncate">{t("org_stat_members", "Personel Aktif")}</p>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/40">
                  <Users size={14} />
                </span>
              </div>
              <p className="mt-2 sm:mt-3 text-xl sm:text-2xl font-extrabold text-ink font-sans tabular-nums">{humanUsers.length}</p>
              <p className="mt-1 text-[11px] sm:text-xs text-sub font-sans tabular-nums leading-snug">
                {assignedUsersCount} ditempatkan · {unassigned.length} belum ditempatkan
              </p>
            </div>

            <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-surface p-3.5 sm:p-5 shadow-2xs min-w-0">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11px] sm:text-xs font-semibold text-sub truncate">{t("org_stat_levels", "Level")}</p>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40">
                  <Layers size={14} />
                </span>
              </div>
              <p className="mt-2 sm:mt-3 text-xl sm:text-2xl font-extrabold text-brand font-sans tabular-nums">{levels.length}</p>
              <p className="mt-1 text-[11px] sm:text-xs text-sub font-sans leading-relaxed break-words">
                {levels.join(" → ")}
              </p>
            </div>
          </div>
        );
      })()}

      {/* View Switcher & Search */}
      <div className="mb-5 flex flex-col lg:flex-row lg:flex-wrap items-stretch lg:items-center gap-2.5">
        <div className="flex w-full lg:w-auto overflow-x-auto rounded-2xl sm:rounded-full border bg-surface p-1 text-xs sm:text-sm font-semibold scroll-thin">
          {[
            ["chart", t("org_view_chart", "Bagan Organisasi")],
            ["grid", t("org_view_grid", "Kartu Divisi")],
            ["table", t("org_view_table", "Tabel Manajemen & Penempatan")],
            ["employee", t("org_view_employee", "Employee")],
          ].map(([v, label]) => (
            <button
              key={v}
              onClick={() => handleChangeView(v)}
              className={`shrink-0 whitespace-nowrap rounded-xl sm:rounded-full px-3.5 sm:px-4 py-1.5 transition-colors cursor-pointer ${
                view === v ? "bg-brand text-white shadow-xs" : "text-sub hover:text-ink"
              }`}
              data-testid={`org-view-${v}`}
            >
              {label}
            </button>
          ))}
        </div>

        {view !== "table" && view !== "employee" && (
          <SearchBar
            size="md"
            value={q}
            onChange={setQ}
            placeholder={t("org_search_ph", "Cari divisi, unit, atau nama personel...")}
            className="lg:w-auto flex-1 lg:min-w-[200px]"
            data-testid="org-search-input"
          />
        )}
      </div>

      <div key={view} data-tab-panel className="animate-tab-in">
      {view === "chart" && (
        <>
          {roots.length === 0 && (
            <div className="rounded-3xl border border-dashed border-border bg-surface/70 p-8 text-center" data-testid="org-empty-state">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-brand dark:bg-rose-950/40">
                <Network size={22} />
              </div>
              <h3 className="text-base font-bold text-ink">Struktur Organisasi Masih Kosong</h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-sub leading-relaxed">
                Room workspace ini dimulai dari nol. Buat unit induk, divisi, atau departemen sesuai struktur perusahaan Anda sendiri.
              </p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setDlg({ parent_id: "" })}
                  className="btn-accent mt-4 inline-flex h-10 items-center gap-2 px-5 text-xs sm:text-sm font-semibold cursor-pointer"
                  data-testid="org-empty-add-btn"
                >
                  <Plus size={15} />
                  <span>Buat Unit / Divisi Pertama</span>
                </button>
              )}
            </div>
          )}
          {roots.map((r, idx) => (
            <Node
              key={r.id}
              unit={r}
              siblingsIndex={idx}
              siblingsCount={roots.length}
              tree={tree}
              members={members}
              depth={0}
              ctx={ctx}
            />
          ))}
          {unassigned.length > 0 && (
            <div className="mt-6 rounded-2xl border border-dashed bg-surface/60 p-4">
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
                <UserPlus size={16} className="text-brand" />
                {t("org_unassigned_title", "Belum Ditugaskan ke Unit")} ({unassigned.length})
              </p>
              <div className="flex flex-wrap gap-2.5">
                {unassigned.map((u) => (
                  <div
                    key={u.user_id}
                    draggable={isManager}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/plain", JSON.stringify({ user: u.user_id }))
                    }
                    className="flex max-w-full min-w-0 flex-wrap items-center gap-2 rounded-2xl border bg-surface px-3 py-1.5 text-xs shadow-2xs"
                  >
                    <Avatar user={u} size={26} showStatus={false} />
                    <div className="min-w-0">
                      <span className="font-bold text-ink block truncate">{u.name}</span>
                      <span className="text-[10px] text-sub block truncate">{u.department || t("org_no_division", "Tanpa divisi")}</span>
                    </div>
                    {isManager && units.length > 0 && (
                      <AppSelect
                        value=""
                        placeholder={t("org_pick_unit_ph", "Pilih Unit...")}
                        onChange={(e) => e.target.value && quickAssignMember(u.user_id, e.target.value)}
                        className="sm:ml-2 h-8 min-w-0 rounded-xl border bg-surface2 px-2.5 text-[11px] font-semibold"
                      >
                        {units.map((unit) => (
                          <option key={unit.id} value={unit.id}>{unit.name}</option>
                        ))}
                      </AppSelect>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {view === "grid" && (
        units.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-surface/70 p-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/40">
              <Building2 size={22} />
            </div>
            <h3 className="text-base font-bold text-ink">Belum Ada Divisi Terdaftar</h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-sub leading-relaxed">
              Tambahkan unit atau divisi pertama untuk membangun struktur organisasi room Anda.
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setDlg({ parent_id: "" })}
                className="btn-accent mt-4 inline-flex h-10 items-center gap-2 px-5 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Plus size={15} />
                <span>Tambah Unit / Divisi</span>
              </button>
            )}
          </div>
        ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3 min-w-0">
          {units
            .filter(
              (u) =>
                !ql ||
                u.name?.toLowerCase().includes(ql) ||
                (u.division || "").toLowerCase().includes(ql) ||
                (u.description || "").toLowerCase().includes(ql)
            )
            .map((unit) => {
              const unitMembers = members[unit.id] || [];
              const parentUnit = units.find((x) => x.id === unit.parent_id);
              const headUser = humanUsers.find((x) => x.user_id === unit.head_id);
              return (
                <div
                  key={unit.id}
                  className="card flex min-w-0 w-full flex-col justify-between overflow-hidden p-4 sm:p-5 transition-shadow hover:shadow-md"
                  data-testid={`org-grid-card-${unit.id}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white font-bold text-sm shadow-xs"
                          style={{ backgroundColor: unit.color || "#FF5364" }}
                        >
                          {(unit.name || "U").slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <h4 className="font-bold text-ink truncate leading-snug py-0.5">{unit.name}</h4>
                          <p className="text-xs text-sub">
                            {unit.level}
                            {parentUnit ? ` · ${t("org_grid_parent_prefix", "Induk:")} ${parentUnit.name}` : ` · ${t("org_grid_root_label", "Unit Utama")}`}
                          </p>
                        </div>
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => setDlg({ unit })}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2"
                            title="Ubah unit"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            onClick={() => setDelUnit(unit)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-surface2"
                            title="Hapus unit"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>

                    {unit.description && (
                      <p className="mt-3 text-xs text-sub leading-relaxed">{unit.description}</p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 font-semibold text-ink">
                        <Building2 size={12} />
                        {t("org_node_div_prefix", "Divisi:")} {unit.division || unit.name}
                      </span>
                      {headUser && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-soft-yellow px-2.5 py-1 font-semibold">
                          <Crown size={12} />
                          {headUser.name}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t pt-3.5 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-sub">
                      <Users size={14} />
                      {unitMembers.length} {t("org_grid_direct_members", "anggota langsung")} ({totals[unit.id] || 0} {t("org_grid_total_suffix", "total")})
                    </span>
                    {isAdmin && (
                      <button
                        onClick={() => setDlg({ unit })}
                        className="font-bold text-brand hover:underline cursor-pointer"
                      >
                        {t("org_grid_manage_members", "Atur Anggota →")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
        )
      )}

      {view === "table" && (
        <Table
          units={units}
          humanUsers={humanUsers}
          divisions={ws?.divisions || []}
          reload={reload}
          canMove={isManager}
        />
      )}

      {view === "employee" && <EmployeesPanel embedded />}
      </div>

      <UnitDialog
        state={dlg}
        setState={setDlg}
        units={units}
        levels={levels}
        humanUsers={humanUsers}
        divisions={ws?.divisions || []}
        onDone={reload}
      />

      <DeleteDialog
        unit={delUnit}
        setUnit={setDelUnit}
        units={units}
        counts={{
          kids: (tree[delUnit?.id] || []).length,
          members: (members[delUnit?.id] || []).length
        }}
        onDone={reload}
      />
    </div>
  );
}
