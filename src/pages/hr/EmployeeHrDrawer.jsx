import { useEffect, useState } from "react";
import {
  UserPlus,
  Pencil,
  CalendarDays,
  Plus,
  Trash2,
  ExternalLink,
  Loader2,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { ROLE_OPTIONS } from "../../components/common";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "../../components/ui/sheet";
import { AppSelect } from "../../components/ui/select";
import { DatePicker, MultiDatePicker } from "../../components/ui/date-picker";
import { DEFAULT_ORG_LEVELS, inferUserOrgLevel } from "../../lib/orgLevels";
import {
  formatLeaveDatesSummary,
  formatWeekdayShortChip,
  getNearestWeekdayIso,
  normalizeWeekdayLeaveDates,
} from "../../lib/leaveDates";
import {
  EMPLOYMENT_OPTIONS,
  WORK_MODE_OPTIONS,
  LEAVE_CATEGORIES,
  getHrRoleLabel,
  isContractOrProbation,
  getContractPeriodLabel,
  validateContractDatesClient,
  formatShortDateId,
} from "../../lib/hrUtils";

const inp =
  "h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm text-ink outline-none focus:border-brand";

export default function EmployeeHrDrawer({
  open,
  onOpenChange,
  mode = "add", // "add" | "edit" | "detail"
  employee = null,
  divisions = [],
  managers = [],
  activeYear = new Date().getFullYear(),
  onSaved,
  onViewProfile,
}) {
  const { me } = useApp();
  const canEditRole = me?.role === "super_admin" || me?.role === "workspace_admin";
  const [tab, setTab] = useState("profile"); // "profile" | "leave"
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    employee_id: "",
    role: "employee",
    job_title: "",
    department: divisions[0] || "",
    team: "",
    org_level: "Staff",
    employment_status: "",
    contract_start: "",
    contract_end: "",
    join_date: new Date().toISOString().slice(0, 10),
    work_mode: "",
    city: "",
    office: "",
    custom_location: "",
    manager_id: "",
    annual_leave_quota: 12,
    annual_leave_adjustment: 0,
    hr_notes: "",
  });

  // Manual leave/izin record form (weekday multi-date)
  const [leaveForm, setLeaveForm] = useState(() => ({
    leave_category: "Cuti Tahunan",
    selected_dates: [getNearestWeekdayIso()],
    reason: "",
  }));
  const [addingLeave, setAddingLeave] = useState(false);
  const [deletingLeaveId, setDeletingLeaveId] = useState(null);

  useEffect(() => {
    if (!open) return;
    setTab(mode === "detail" ? "leave" : "profile");
    if (employee && mode !== "add") {
      setForm({
        name: employee.name || "",
        email: employee.email || "",
        phone: employee.phone || "",
        employee_id: employee.employee_id || "",
        role: employee.role || "employee",
        job_title: employee.job_title || "",
        department: employee.department || employee.division || divisions[0] || "",
        team: employee.team || "",
        org_level: employee.org_level || inferUserOrgLevel(employee, DEFAULT_ORG_LEVELS),
        employment_status: employee.employment_status || "",
        contract_start: employee.contract_start || "",
        contract_end: employee.contract_end || "",
        join_date: employee.join_date || "",
        work_mode: employee.work_mode || "",
        city: employee.city || "",
        office: employee.office || "",
        custom_location: employee.custom_location || "",
        manager_id: employee.manager_id || "",
        annual_leave_quota: Number(employee.annual_leave_quota ?? 12),
        annual_leave_adjustment: Number(employee.leave_stats?.annual_leave_adjustment ?? 0),
        hr_notes: employee.hr_notes || "",
      });
    } else {
      setForm({
        name: "",
        email: "",
        phone: "",
        employee_id: "",
        role: "employee",
        job_title: "",
        department: divisions[0] || "",
        team: "",
        org_level: "Staff",
        employment_status: "Probation",
        contract_start: new Date().toISOString().slice(0, 10),
        contract_end: "",
        join_date: new Date().toISOString().slice(0, 10),
        work_mode: "On-site",
        city: "",
        office: "",
        custom_location: "",
        manager_id: "",
        annual_leave_quota: 12,
        annual_leave_adjustment: 0,
        hr_notes: "",
      });
    }
  }, [open, mode, employee, divisions, activeYear]);

  const needsContractPeriod = isContractOrProbation(form.employment_status);

  const handleSaveEmployee = async (e) => {
    if (e) e.preventDefault();
    if (!form.name.trim()) return toast.error("Nama karyawan wajib diisi.");
    if (mode === "add" && (!form.email.trim() || !form.email.includes("@"))) {
      return toast.error("Email karyawan yang valid wajib diisi.");
    }
    const contractErr = validateContractDatesClient(
      form.employment_status,
      form.contract_start,
      form.contract_end
    );
    if (contractErr) return toast.error(contractErr);

    setSaving(true);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        division: form.department,
        contract_start: needsContractPeriod ? form.contract_start : null,
        contract_end: needsContractPeriod ? form.contract_end : null,
        annual_leave_quota: Math.max(0, Number(form.annual_leave_quota) || 0),
        annual_leave_adjustment: Number(form.annual_leave_adjustment) || 0,
        year: activeYear,
        manager_id: form.manager_id || null,
      };
      if (!canEditRole) {
        delete payload.role;
      }
      let savedUser = null;
      if (mode === "add") {
        const res = await api.post("/hr/employees", payload);
        savedUser = res?.data || null;
        toast.success("Karyawan baru berhasil ditambahkan & tersinkron ke profil.");
      } else if (employee?.user_id) {
        const res = await api.patch(`/hr/employees/${employee.user_id}`, payload);
        savedUser = res?.data || null;
        toast.success("Data HR & profil karyawan berhasil disinkronkan.");
      }
      onSaved?.(savedUser);
      onOpenChange(false);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan data karyawan."));
    } finally {
      setSaving(false);
    }
  };

  const handleAddLeaveRecord = async (e) => {
    e.preventDefault();
    if (!employee?.user_id) return;
    const picked = normalizeWeekdayLeaveDates(leaveForm.selected_dates);
    if (picked.length === 0) return toast.error("Pilih minimal 1 tanggal hari kerja (Senin–Jumat).");
    setAddingLeave(true);
    try {
      await api.post(`/hr/employees/${employee.user_id}/leave-records`, {
        leave_category: leaveForm.leave_category,
        start_date: picked[0],
        end_date: picked[picked.length - 1],
        selected_dates: picked,
        days: picked.length,
        reason: leaveForm.reason.trim(),
      });
      toast.success("Catatan cuti/izin berhasil ditambahkan.");
      setLeaveForm((prev) => ({ ...prev, reason: "" }));
      onSaved?.();
    } catch (err) {
      toast.error(errMsg(err, "Gagal menambahkan catatan cuti/izin."));
    } finally {
      setAddingLeave(false);
    }
  };

  const handleDeleteLeaveRecord = async (recordId) => {
    if (!recordId || deletingLeaveId) return;
    setDeletingLeaveId(recordId);
    try {
      await api.delete(`/hr/leave-records/${recordId}`);
      toast.success("Catatan cuti/izin manual dihapus.");
      onSaved?.();
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus catatan."));
    } finally {
      setDeletingLeaveId(null);
    }
  };

  const stats = employee?.leave_stats;
  const records = Array.isArray(stats?.records) ? stats.records : [];
  const divisionOptions = Array.from(
    new Set([
      ...divisions,
      ...(form.department && !(divisions.length > 0 && ["umum", "general"].includes(String(form.department).trim().toLowerCase()))
        ? [form.department]
        : []),
    ].filter(Boolean))
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl overflow-y-auto bg-surface p-0 flex flex-col"
        data-testid="employee-hr-drawer"
      >
        <SheetHeader className="border-b border-border px-6 py-4 text-left shrink-0">
          <div className="flex items-start justify-between gap-2 pr-8">
            <div className="min-w-0">
              <SheetTitle className="text-base font-bold text-ink flex items-center gap-2">
                {mode === "add" ? <UserPlus size={17} className="text-brand" /> : <Pencil size={16} className="text-brand" />}
                <span className="truncate">{mode === "add" ? "Tambah Karyawan Baru" : employee?.name || "Detail Karyawan"}</span>
              </SheetTitle>
              <SheetDescription className="text-xs text-sub mt-0.5">
                {mode === "add"
                  ? "Input data kepegawaian, masa kontrak/probation, dan jatah cuti tahunan langsung dari sheet."
                  : `${employee?.job_title || "Karyawan"} · ${employee?.department || "Umum"} · ${getHrRoleLabel(employee?.role)}`}
              </SheetDescription>
            </div>
            {mode !== "add" && employee?.user_id && onViewProfile && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onViewProfile(employee.user_id);
                }}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface2/70 px-2.5 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
              >
                <ExternalLink size={12} />
                <span>Profil</span>
              </button>
            )}
          </div>
          <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-sub">
            <Link2 size={11} className="text-brand shrink-0" />
            <span>Sinkron dua arah secara langsung dengan Profil Karyawan & Pengaturan Admin.</span>
          </p>

          {mode !== "add" && employee && (
            <div className="mt-3 flex gap-1.5 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setTab("profile")}
                className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === "profile" ? "bg-brand text-white" : "bg-surface2 text-sub hover:text-ink"
                }`}
              >
                Data Kepegawaian & Profil
              </button>
              <button
                type="button"
                onClick={() => setTab("leave")}
                className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === "leave" ? "bg-brand text-white" : "bg-surface2 text-sub hover:text-ink"
                }`}
              >
                Cuti & Riwayat Izin ({records.length})
              </button>
            </div>
          )}
        </SheetHeader>

        {tab === "profile" ? (
          <form onSubmit={handleSaveEmployee} className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Nama Lengkap <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Nama lengkap karyawan"
                    className={inp}
                    data-testid="hr-emp-name-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Email Kerja {mode === "add" && <span className="text-rose-500">*</span>}
                  </label>
                  <input
                    type="email"
                    disabled={mode !== "add"}
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="nama@perusahaan.id"
                    className={`${inp} disabled:opacity-60`}
                    data-testid="hr-emp-email-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">ID Karyawan</label>
                  <input
                    value={form.employee_id}
                    onChange={(e) => setForm((p) => ({ ...p, employee_id: e.target.value }))}
                    placeholder="mis. EMP-012"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">No. HP</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="08xx"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Jabatan</label>
                  <input
                    value={form.job_title}
                    onChange={(e) => setForm((p) => ({ ...p, job_title: e.target.value }))}
                    placeholder="mis. Product Specialist"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Divisi</label>
                  <AppSelect
                    value={form.department}
                    onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                    className={inp}
                  >
                    {divisionOptions.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </AppSelect>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Role Akun</label>
                  {canEditRole ? (
                    <AppSelect
                      value={
                        form.role === "super_admin"
                          ? "super_admin"
                          : form.role === "hr"
                          ? "hr"
                          : "employee"
                      }
                      onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                      disabled={employee?.role === "super_admin" && me?.role !== "super_admin"}
                      className={inp}
                      data-testid="hr-emp-role-select"
                    >
                      {ROLE_OPTIONS.filter(
                        ([k]) => k !== "super_admin" || me?.role === "super_admin" || employee?.role === "super_admin"
                      ).map(([k, l]) => (
                        <option key={k} value={k}>{l}</option>
                      ))}
                    </AppSelect>
                  ) : (
                    <input
                      disabled
                      value={getHrRoleLabel(form.role)}
                      className={`${inp} disabled:opacity-70`}
                      title="Role akses dikelola oleh Admin Workspace / Super Admin"
                    />
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Tim</label>
                  <input
                    value={form.team}
                    onChange={(e) => setForm((p) => ({ ...p, team: e.target.value }))}
                    placeholder="mis. Creative, Growth"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Level</label>
                  <AppSelect
                    value={form.org_level}
                    onChange={(e) => setForm((p) => ({ ...p, org_level: e.target.value }))}
                    className={inp}
                  >
                    {DEFAULT_ORG_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>{lvl}</option>
                    ))}
                  </AppSelect>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Reporting Line</label>
                  <AppSelect
                    value={form.manager_id || ""}
                    onChange={(e) => setForm((p) => ({ ...p, manager_id: e.target.value }))}
                    placeholder="Tidak ada"
                    className={inp}
                  >
                    <option value="">Tidak ada</option>
                    {managers
                      .filter((m) => m.user_id !== employee?.user_id)
                      .map((m) => (
                        <option key={m.user_id} value={m.user_id}>{m.name}</option>
                      ))}
                  </AppSelect>
                </div>
              </div>

              {/* Employment Status & Mandatory Contract/Probation Dates */}
              <div className="border-t border-border pt-4 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                  Status & Masa Kepegawaian
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Status Kepegawaian</label>
                    <AppSelect
                      value={form.employment_status}
                      onChange={(e) => setForm((p) => ({ ...p, employment_status: e.target.value }))}
                      placeholder="Belum diatur"
                      className={inp}
                      data-testid="hr-emp-status-select"
                    >
                      <option value="">Belum diatur</option>
                      {EMPLOYMENT_OPTIONS.map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </AppSelect>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Tanggal Bergabung</label>
                    <DatePicker
                      showQuickPresets={false}
                      value={form.join_date}
                      onChange={(val) => setForm((p) => ({ ...p, join_date: val }))}
                      placeholder="Pilih tanggal bergabung"
                      className={inp}
                    />
                  </div>
                  {needsContractPeriod && (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-sub">
                          Mulai {getContractPeriodLabel(form.employment_status)}{" "}
                          <span className="text-rose-500">*</span>
                        </label>
                        <DatePicker
                          showQuickPresets={false}
                          value={form.contract_start}
                          onChange={(val) => setForm((p) => ({ ...p, contract_start: val }))}
                          placeholder="Wajib diisi"
                          className={inp}
                          data-testid="hr-emp-contract-start"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-sub">
                          Akhir {getContractPeriodLabel(form.employment_status)}{" "}
                          <span className="text-rose-500">*</span>
                        </label>
                        <DatePicker
                          showQuickPresets={false}
                          value={form.contract_end}
                          onChange={(val) => setForm((p) => ({ ...p, contract_end: val }))}
                          placeholder="Wajib diisi"
                          className={inp}
                          data-testid="hr-emp-contract-end"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Annual Leave Quota Settings */}
              <div className="border-t border-border pt-4 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                  Kuota Cuti Tahunan & Lokasi Kerja
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Jatah Cuti Tahunan (Hari/Thn)</label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={form.annual_leave_quota}
                      onChange={(e) => setForm((p) => ({ ...p, annual_leave_quota: Number(e.target.value) }))}
                      className={`${inp} tabular-nums font-semibold`}
                      data-testid="hr-emp-leave-quota-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      Penyesuaian Tahun {activeYear} (+/- Hari)
                    </label>
                    <input
                      type="number"
                      min={-30}
                      max={30}
                      value={form.annual_leave_adjustment}
                      onChange={(e) => setForm((p) => ({ ...p, annual_leave_adjustment: Number(e.target.value) }))}
                      className={`${inp} tabular-nums font-semibold`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Mode Kerja</label>
                    <AppSelect
                      value={form.work_mode}
                      onChange={(e) => setForm((p) => ({ ...p, work_mode: e.target.value }))}
                      placeholder="Pilih mode kerja"
                      className={inp}
                      data-testid="hr-emp-workmode-select"
                    >
                      <option value="">Belum diatur</option>
                      {WORK_MODE_OPTIONS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </AppSelect>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Kantor</label>
                    <input
                      value={form.office}
                      onChange={(e) => setForm((p) => ({ ...p, office: e.target.value }))}
                      placeholder="mis. BBC / HQ Jakarta"
                      className={inp}
                      data-testid="hr-emp-office-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">Kota</label>
                    <input
                      value={form.city}
                      onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                      placeholder="mis. Jakarta Selatan"
                      className={inp}
                    />
                  </div>
                  {(form.work_mode === "Kustom" || form.work_mode === "Custom") && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-sub">Lokasi Kustom</label>
                      <input
                        value={form.custom_location}
                        onChange={(e) => setForm((p) => ({ ...p, custom_location: e.target.value }))}
                        placeholder="Lokasi kerja khusus"
                        className={inp}
                      />
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-sub">
                  Hanya kategori <strong>Cuti Tahunan</strong> yang mengurangi sisa jatah cuti di atas. Izin Sakit, Keperluan Keluarga, dan WFH tercatat pada statistik izin tahunan tanpa memotong cuti. Jatah cuti tahunan <strong>selalu reset otomatis ke kuota awal setiap tanggal 1 Januari</strong> tanpa carry-over dari tahun sebelumnya.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Catatan Internal HR</label>
                <textarea
                  rows={2}
                  value={form.hr_notes}
                  onChange={(e) => setForm((p) => ({ ...p, hr_notes: e.target.value }))}
                  placeholder="Catatan evaluasi, perpanjangan kontrak, dll..."
                  className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                />
              </div>
            </div>

            <div className="border-t border-border bg-surface px-6 py-3.5 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="h-10 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-accent inline-flex h-10 items-center gap-1.5 px-5 text-xs font-bold whitespace-nowrap"
                data-testid="hr-emp-save-btn"
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                <span>{mode === "add" ? "Simpan Karyawan" : "Simpan Perubahan"}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {/* Summary Strip */}
            {stats && (
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-border bg-surface2/50 p-3">
                  <p className="text-[11px] text-sub">Sisa Cuti</p>
                  <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">
                    {stats.annual_leave_remaining}
                    <span className="text-xs font-medium text-sub"> / {stats.annual_leave_effective_quota} hr</span>
                  </p>
                  <p className="text-[10px] text-sub mt-0.5 tabular-nums">
                    Terpakai {stats.annual_leave_used} hr · Reset 1 Jan
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface2/50 p-3">
                  <p className="text-[11px] text-sub">Izin Non-Cuti</p>
                  <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">
                    {stats.yearly_permission_count}
                    <span className="text-xs font-medium text-sub"> kali</span>
                  </p>
                  <p className="text-[10px] text-sub mt-0.5 tabular-nums">Total {stats.yearly_permission_days} hari</p>
                </div>
                <div className="rounded-xl border border-border bg-surface2/50 p-3">
                  <p className="text-[11px] text-sub">Rincian Izin</p>
                  <p className="mt-1 text-xs font-semibold text-ink tabular-nums leading-relaxed">
                    Sakit {stats.breakdown?.sick_count || 0} · Mendesak {stats.breakdown?.urgent_count || 0} · WFH{" "}
                    {stats.breakdown?.wfh_count || 0}
                  </p>
                </div>
              </div>
            )}

            {/* Quick Manual Log Form */}
            <form onSubmit={handleAddLeaveRecord} className="rounded-xl border border-border bg-surface2/40 p-4 space-y-3">
              <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                <Plus size={14} className="text-brand" />
                <span>Catat Cuti / Izin Manual (HR)</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-sub">Kategori</label>
                  <AppSelect
                    value={leaveForm.leave_category}
                    onChange={(e) => setLeaveForm((p) => ({ ...p, leave_category: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-ink"
                  >
                    {LEAVE_CATEGORIES.map((c) => {
                      const val = typeof c === "string" ? c : c.value;
                      const lbl = typeof c === "string" ? c : c.label;
                      const deducts = val === "Cuti Tahunan";
                      return (
                        <option key={val} value={val}>
                          {lbl} {deducts ? "(Potong Cuti Tahunan)" : "(Tidak Potong Cuti)"}
                        </option>
                      );
                    })}
                  </AppSelect>
                </div>
                <div className="sm:col-span-2">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-sub">
                      Tanggal Izin / Cuti (Hari Kerja Sen–Jum)
                    </label>
                    <span className="text-[11px] font-bold text-brand tabular-nums">
                      {normalizeWeekdayLeaveDates(leaveForm.selected_dates).length} Hari
                    </span>
                  </div>
                  <MultiDatePicker
                    values={leaveForm.selected_dates}
                    onChange={(next) => setLeaveForm((p) => ({ ...p, selected_dates: next }))}
                    disableWeekends
                    placeholder="Pilih tanggal hari kerja"
                    className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs"
                  />
                  {normalizeWeekdayLeaveDates(leaveForm.selected_dates).length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {normalizeWeekdayLeaveDates(leaveForm.selected_dates).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            setLeaveForm((p) => ({
                              ...p,
                              selected_dates: p.selected_dates.filter((x) => x !== d),
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10.5px] font-semibold text-ink hover:text-rose-600 cursor-pointer tabular-nums whitespace-nowrap shrink-0"
                        >
                          <span>{formatWeekdayShortChip(d)}</span>
                          <span>×</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <input
                    value={leaveForm.reason}
                    onChange={(e) => setLeaveForm((p) => ({ ...p, reason: e.target.value }))}
                    placeholder="Keterangan singkat (opsional)"
                    className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs text-ink outline-none focus:border-brand"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-sub">
                  {leaveForm.leave_category === "Cuti Tahunan"
                    ? "Akan mengurangi sisa cuti tahunan karyawan."
                    : "Masuk hitungan izin tahunan tanpa memotong sisa cuti."}
                </span>
                <button
                  type="submit"
                  disabled={addingLeave}
                  className="btn-accent h-8 px-3.5 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {addingLeave ? "Menyimpan..." : "Catat"}
                </button>
              </div>
            </form>

            {/* Records List */}
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-sub">
                Riwayat Disetujui Tahun {activeYear}
              </p>
              {records.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-sub">
                  Belum ada catatan cuti atau izin yang disetujui pada tahun {activeYear}.
                </div>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border">
                  {records.map((rec) => (
                    <div key={rec.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-ink">{rec.leave_category}</span>
                          <span className="text-sub">·</span>
                          <span className="font-semibold tabular-nums text-ink">{rec.days} hari</span>
                          <span
                            className={`text-[10px] font-semibold ${
                              rec.deducts_annual_leave
                                ? "text-brand"
                                : "text-sub"
                            }`}
                          >
                            {rec.deducts_annual_leave ? "Potong Cuti" : "Izin Non-Cuti"}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-sub tabular-nums">
                          {formatLeaveDatesSummary(rec.selected_dates, rec.start_date, rec.end_date)}
                          {rec.reason ? ` · ${rec.reason}` : ""}
                        </p>
                      </div>
                      {rec.source === "hr_manual" && (
                        <button
                          type="button"
                          disabled={deletingLeaveId === rec.id}
                          onClick={() => handleDeleteLeaveRecord(rec.id)}
                          className="shrink-0 p-1 text-sub hover:text-rose-600 cursor-pointer"
                          title="Hapus catatan manual"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
