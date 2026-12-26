import { useEffect, useMemo, useState } from "react";
import {
  UserPlus,
  Pencil,
  CalendarDays,
  Plus,
  Trash2,
  ExternalLink,
  Loader2,
  Link2,
  Camera,
  ImagePlus,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { ROLE_OPTIONS } from "../../components/common";
import PortraitCropperModal from "../../components/PortraitCropperModal";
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
  WORK_MODE_OPTIONS,
  getLocalizedEmploymentOptions,
  getLocalizedLeaveCategories,
  getHrRoleLabel,
  isContractOrProbation,
  getContractPeriodLabel,
  validateContractDatesClient,
} from "../../lib/hrUtils";
import { useDraftPersistence, mergeRestoredForm } from "../../hooks/useDraft";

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
  const { me, t } = useApp();
  const canEditRole = me?.role === "super_admin" || me?.role === "workspace_admin";
  const [tab, setTab] = useState("profile"); // "profile" | "leave"
  const [saving, setSaving] = useState(false);
  const employmentOptions = useMemo(() => getLocalizedEmploymentOptions(t), [t]);
  const leaveCategories = useMemo(() => getLocalizedLeaveCategories(t), [t]);

  const baselineEmpForm = useMemo(() => {
    if (employee && mode !== "add") {
      return {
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
        birth_date: employee.birth_date || "",
        portrait_photo_url: employee.portrait_photo_url || "",
        portrait_photo_id: employee.portrait_photo_id || "",
        work_mode: employee.work_mode || "",
        city: employee.city || "",
        office: employee.office || "",
        custom_location: employee.custom_location || "",
        manager_id: employee.manager_id || "",
        annual_leave_quota: Number(employee.annual_leave_quota ?? 12),
        annual_leave_adjustment: Number(employee.leave_stats?.annual_leave_adjustment ?? 0),
        hr_notes: employee.hr_notes || "",
      };
    }
    return {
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
      birth_date: "",
      portrait_photo_url: "",
      portrait_photo_id: "",
      work_mode: "On-site",
      city: "",
      office: "",
      custom_location: "",
      manager_id: "",
      annual_leave_quota: 12,
      annual_leave_adjustment: 0,
      hr_notes: "",
    };
  }, [employee, mode, divisions, activeYear]);

  const [form, setForm] = useState(() => baselineEmpForm);

  // Manual leave/izin record form (weekday multi-date)
  const defaultLeaveForm = useMemo(
    () => ({
      leave_category: "Cuti Tahunan",
      selected_dates: [getNearestWeekdayIso()],
      reason: "",
    }),
    []
  );
  const [leaveForm, setLeaveForm] = useState(() => defaultLeaveForm);
  const [addingLeave, setAddingLeave] = useState(false);
  const [deletingLeaveId, setDeletingLeaveId] = useState(null);
  const [cropperOpen, setCropperOpen] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState(null);

  const empScopeKey = open
    ? mode === "add"
      ? "hr:emp:add"
      : employee?.user_id
      ? `hr:emp:${employee.user_id}`
      : null
    : null;

  const { clearDraft: clearEmpDraft } = useDraftPersistence({
    scopeKey: empScopeKey,
    userId: me?.user_id,
    enabled: Boolean(empScopeKey && me?.user_id),
    value: form,
    baselineValue: baselineEmpForm,
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object") {
        setForm(mergeRestoredForm(baselineEmpForm, saved.value));
      } else {
        setForm(baselineEmpForm);
      }
    },
  });

  const { clearDraft: clearLeaveDraft } = useDraftPersistence({
    scopeKey: open && employee?.user_id && mode !== "add" ? `hr:emp-leave:${employee.user_id}` : null,
    userId: me?.user_id,
    enabled: Boolean(open && employee?.user_id && mode !== "add" && me?.user_id),
    value: leaveForm,
    baselineValue: defaultLeaveForm,
    isDirty: (v) => Boolean(String(v?.reason || "").trim()),
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object") {
        setLeaveForm(mergeRestoredForm(defaultLeaveForm, saved.value));
      }
    },
  });

  useEffect(() => {
    if (!open) return;
    setTab(mode === "detail" ? "leave" : "profile");
  }, [open, mode]);

  const needsContractPeriod = isContractOrProbation(form.employment_status);

  const handleSaveEmployee = async (e) => {
    if (e) e.preventDefault();
    if (!form.name.trim()) return toast.error(t("hr_emp_err_name", "Nama karyawan wajib diisi."));
    if (mode === "add" && (!form.email.trim() || !form.email.includes("@"))) {
      return toast.error(t("hr_emp_err_email", "Email karyawan yang valid wajib diisi."));
    }
    const contractErr = validateContractDatesClient(
      form.employment_status,
      form.contract_start,
      form.contract_end,
      t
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
        toast.success(
          t(
            "hr_emp_toast_added",
            "Karyawan berhasil ditambahkan & diundang — saat login dengan email ini akan langsung masuk menggunakan data HR."
          )
        );
      } else if (employee?.user_id) {
        const res = await api.patch(`/hr/employees/${employee.user_id}`, payload);
        savedUser = res?.data || null;
        toast.success(t("hr_emp_toast_updated", "Data HR & profil karyawan berhasil disinkronkan."));
      }
      clearEmpDraft();
      onSaved?.(savedUser);
      onOpenChange(false);
    } catch (err) {
      toast.error(errMsg(err, t("hr_emp_err_save", "Gagal menyimpan data karyawan.")));
    } finally {
      setSaving(false);
    }
  };

  const handleAddLeaveRecord = async (e) => {
    e.preventDefault();
    if (!employee?.user_id) return;
    const picked = normalizeWeekdayLeaveDates(leaveForm.selected_dates);
    if (picked.length === 0) return toast.error(t("hr_leave_err_min_date", "Pilih minimal 1 tanggal hari kerja (Senin–Jumat)."));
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
      toast.success(t("hr_leave_toast_added", "Catatan cuti/izin berhasil ditambahkan."));
      clearLeaveDraft();
      setLeaveForm((prev) => ({ ...prev, reason: "" }));
      onSaved?.();
    } catch (err) {
      toast.error(errMsg(err, t("hr_leave_err_add", "Gagal menambahkan catatan cuti/izin.")));
    } finally {
      setAddingLeave(false);
    }
  };

  const handleDeleteLeaveRecord = async (recordId) => {
    if (!recordId || deletingLeaveId) return;
    setDeletingLeaveId(recordId);
    try {
      await api.delete(`/hr/leave-records/${recordId}`);
      toast.success(t("hr_leave_toast_deleted", "Catatan cuti/izin manual dihapus."));
      onSaved?.();
    } catch (err) {
      toast.error(errMsg(err, t("hr_leave_err_delete", "Gagal menghapus catatan.")));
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
    <>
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
                <span className="truncate">{mode === "add" ? t("hr_emp_drawer_add_title", "Tambah Karyawan Baru") : employee?.name || t("hr_emp_drawer_detail_title", "Detail Karyawan")}</span>
              </SheetTitle>
              <SheetDescription className="text-xs text-sub mt-0.5">
                {mode === "add"
                  ? t("hr_emp_drawer_add_desc", "Input data kepegawaian, masa kontrak/probation, dan jatah cuti tahunan langsung dari sheet.")
                  : `${employee?.job_title || t("hr_emp_default_job", "Karyawan")} · ${employee?.department || "Umum"} · ${getHrRoleLabel(employee?.role, t)}`}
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
                <span>{t("hr_emp_btn_profile", "Profil")}</span>
              </button>
            )}
          </div>
          <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-sub">
            <Link2 size={11} className="text-brand shrink-0" />
            <span>{t("hr_emp_sync_note", "Sinkron dua arah secara langsung dengan Profil Karyawan & Pengaturan Admin.")}</span>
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
                {t("hr_emp_tab_profile", "Data Kepegawaian & Profil")}
              </button>
              <button
                type="button"
                onClick={() => setTab("leave")}
                className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === "leave" ? "bg-brand text-white" : "bg-surface2 text-sub hover:text-ink"
                }`}
              >
                {t("hr_emp_tab_leave", "Cuti & Riwayat Izin")} ({records.length})
              </button>
            </div>
          )}
        </SheetHeader>

        {tab === "profile" ? (
          <form key="hr-drawer-profile" onSubmit={handleSaveEmployee} className="flex-1 flex flex-col overflow-hidden animate-tab-in">
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    {t("hr_emp_field_name", "Nama Lengkap")} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder={t("hr_emp_field_name_ph", "Nama lengkap karyawan")}
                    className={inp}
                    data-testid="hr-emp-name-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    {t("hr_emp_field_email", "Email Kerja")} {mode === "add" && <span className="text-rose-500">*</span>}
                  </label>
                  <input
                    type="email"
                    disabled={mode !== "add"}
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder={t("hr_emp_field_email_ph", "nama@perusahaan.id")}
                    className={`${inp} disabled:opacity-60`}
                    data-testid="hr-emp-email-input"
                  />
                  {mode === "add" && (
                    <p className="mt-1 text-[11px] leading-snug text-sub">
                      Otomatis mengundang email ini ke workspace. Saat login Google pertama kali, karyawan cukup memasukkan Kode Room dari HR tanpa mengisi form profil ulang.
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_emp_id", "ID Karyawan")}</label>
                  <input
                    value={form.employee_id}
                    onChange={(e) => setForm((p) => ({ ...p, employee_id: e.target.value }))}
                    placeholder={t("hr_emp_field_emp_id_ph", "mis. EMP-012")}
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_phone", "No. HP")}</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder={t("hr_emp_field_phone_ph", "08xx")}
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_job_title", "Jabatan")}</label>
                  <input
                    value={form.job_title}
                    onChange={(e) => setForm((p) => ({ ...p, job_title: e.target.value }))}
                    placeholder={t("hr_emp_field_job_title_ph", "mis. Product Specialist")}
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_division", "Divisi")}</label>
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
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_role", "Role Akun")}</label>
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
                        <option key={k} value={k}>{getHrRoleLabel(k, t) || l}</option>
                      ))}
                    </AppSelect>
                  ) : (
                    <input
                      disabled
                      value={getHrRoleLabel(form.role, t)}
                      className={`${inp} disabled:opacity-70`}
                      title={t("hr_emp_role_readonly_tip", "Role akses dikelola oleh Admin Workspace / Super Admin")}
                    />
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_team", "Tim")}</label>
                  <input
                    value={form.team}
                    onChange={(e) => setForm((p) => ({ ...p, team: e.target.value }))}
                    placeholder={t("hr_emp_field_team_ph", "mis. Creative, Growth")}
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_level", "Level")}</label>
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
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_reporting_line", "Reporting Line")}</label>
                  <AppSelect
                    value={form.manager_id || ""}
                    onChange={(e) => setForm((p) => ({ ...p, manager_id: e.target.value }))}
                    placeholder={t("hr_emp_reporting_none", "Tidak ada")}
                    className={inp}
                  >
                    <option value="">{t("hr_emp_reporting_none", "Tidak ada")}</option>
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
                  {t("hr_emp_sec_status", "Status & Masa Kepegawaian")}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_status", "Status Kepegawaian")}</label>
                    <AppSelect
                      value={form.employment_status}
                      onChange={(e) => setForm((p) => ({ ...p, employment_status: e.target.value }))}
                      placeholder={t("hr_emp_not_set", "Belum diatur")}
                      className={inp}
                      data-testid="hr-emp-status-select"
                    >
                      <option value="">{t("hr_emp_not_set", "Belum diatur")}</option>
                      {employmentOptions.map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </AppSelect>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_join_date", "Tanggal Bergabung")}</label>
                    <DatePicker
                      showQuickPresets={false}
                      value={form.join_date}
                      onChange={(val) => setForm((p) => ({ ...p, join_date: val }))}
                      placeholder={t("hr_emp_field_join_date_ph", "Pilih tanggal bergabung")}
                      className={inp}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">
                      {t("hr_emp_field_birth_date", "Tanggal Lahir")}
                    </label>
                    <DatePicker
                      showQuickPresets={false}
                      value={form.birth_date}
                      onChange={(val) => setForm((p) => ({ ...p, birth_date: val }))}
                      placeholder={t("hr_emp_field_birth_date_ph", "Pilih tanggal lahir (untuk Birthday)")}
                      className={inp}
                      data-testid="hr-emp-birth-date"
                    />
                  </div>
                  {needsContractPeriod && (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-sub">
                          {t("hr_emp_field_contract_start", "Mulai")} {getContractPeriodLabel(form.employment_status, t)}{" "}
                          <span className="text-rose-500">*</span>
                        </label>
                        <DatePicker
                          showQuickPresets={false}
                          value={form.contract_start}
                          onChange={(val) => setForm((p) => ({ ...p, contract_start: val }))}
                          placeholder={t("hr_emp_required_ph", "Wajib diisi")}
                          className={inp}
                          data-testid="hr-emp-contract-start"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-sub">
                          {t("hr_emp_field_contract_end", "Akhir")} {getContractPeriodLabel(form.employment_status, t)}{" "}
                          <span className="text-rose-500">*</span>
                        </label>
                        <DatePicker
                          showQuickPresets={false}
                          value={form.contract_end}
                          onChange={(val) => setForm((p) => ({ ...p, contract_end: val }))}
                          placeholder={t("hr_emp_required_ph", "Wajib diisi")}
                          className={inp}
                          data-testid="hr-emp-contract-end"
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Foto Potret 3:4 Vertikal untuk Mini Studio (Birthday & Work Anniversary) */}
                <div className="rounded-2xl border border-border bg-surface2/35 p-3.5">
                  <div className="flex items-start gap-3.5">
                    <div className="relative h-[108px] w-[81px] shrink-0 overflow-hidden rounded-xl border border-border bg-surface2 flex items-center justify-center">
                      {form.portrait_photo_url ? (
                        <img
                          src={fileUrl(form.portrait_photo_url)}
                          alt={form.name || "Foto Potret 3:4"}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center text-center px-1.5 text-sub">
                          <Camera size={18} className="opacity-70" />
                          <span className="mt-1 text-[9.5px] font-semibold leading-tight">3:4</span>
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-ink">
                          Foto Potret 3:4 Vertikal
                        </p>
                        <span className="text-[10.5px] font-semibold text-sub tabular-nums">900×1200 px</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-sub">
                        Dipakai otomatis oleh Mini Studio untuk kartu Birthday & kolase Work Anniversary. Anda bisa menggeser & zoom area 3:4 sebelum menyimpan.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer">
                          <ImagePlus size={13} className="text-brand" />
                          <span>{form.portrait_photo_url ? "Ganti & Potong 3:4" : "Unggah Foto 3:4"}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                setPendingCropFile(f);
                                setCropperOpen(true);
                              }
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {form.portrait_photo_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({ ...p, portrait_photo_url: "", portrait_photo_id: "" }))
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 size={12} />
                            <span>Hapus</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Annual Leave Quota Settings */}
              <div className="border-t border-border pt-4 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                  {t("hr_emp_sec_leave_loc", "Kuota Cuti Tahunan & Lokasi Kerja")}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_leave_quota", "Jatah Cuti Tahunan (Hari/Thn)")}</label>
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
                      {t("hr_emp_field_leave_adj_prefix", "Penyesuaian Tahun")} {activeYear} {t("hr_emp_field_leave_adj_suffix", "(+/- Hari)")}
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
                    <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_work_mode", "Mode Kerja")}</label>
                    <AppSelect
                      value={form.work_mode}
                      onChange={(e) => setForm((p) => ({ ...p, work_mode: e.target.value }))}
                      placeholder={t("hr_emp_field_work_mode_ph", "Pilih mode kerja")}
                      className={inp}
                      data-testid="hr-emp-workmode-select"
                    >
                      <option value="">{t("hr_emp_not_set", "Belum diatur")}</option>
                      {WORK_MODE_OPTIONS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </AppSelect>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_office", "Kantor")}</label>
                    <input
                      value={form.office}
                      onChange={(e) => setForm((p) => ({ ...p, office: e.target.value }))}
                      placeholder={t("hr_emp_field_office_ph", "mis. BBC / HQ Jakarta")}
                      className={inp}
                      data-testid="hr-emp-office-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_city", "Kota")}</label>
                    <input
                      value={form.city}
                      onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                      placeholder={t("hr_emp_field_city_ph", "mis. Jakarta Selatan")}
                      className={inp}
                    />
                  </div>
                  {(form.work_mode === "Kustom" || form.work_mode === "Custom") && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_custom_loc", "Lokasi Kustom")}</label>
                      <input
                        value={form.custom_location}
                        onChange={(e) => setForm((p) => ({ ...p, custom_location: e.target.value }))}
                        placeholder={t("hr_emp_field_custom_loc_ph", "Lokasi kerja khusus")}
                        className={inp}
                      />
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-sub">
                  {t("hr_emp_leave_quota_note", "Hanya kategori Cuti Tahunan yang mengurangi sisa jatah cuti di atas. Izin Sakit, Keperluan Keluarga, dan WFH tercatat pada statistik izin tahunan tanpa memotong cuti. Jatah cuti tahunan selalu reset otomatis ke kuota awal setiap tanggal 1 Januari tanpa carry-over dari tahun sebelumnya.")}
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_emp_field_notes", "Catatan Internal HR")}</label>
                <textarea
                  rows={2}
                  value={form.hr_notes}
                  onChange={(e) => setForm((p) => ({ ...p, hr_notes: e.target.value }))}
                  placeholder={t("hr_emp_field_notes_ph", "Catatan evaluasi, perpanjangan kontrak, dll...")}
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
                {t("common_cancel", "Batal")}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-accent inline-flex h-10 items-center gap-1.5 px-5 text-xs font-bold whitespace-nowrap"
                data-testid="hr-emp-save-btn"
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                <span>{mode === "add" ? t("hr_emp_save_add_btn", "Simpan Karyawan") : t("hr_emp_save_edit_btn", "Simpan Perubahan")}</span>
              </button>
            </div>
          </form>
        ) : (
          <div key="hr-drawer-leave" className="flex-1 overflow-y-auto px-6 py-5 space-y-5 animate-tab-in">
            {/* Summary Strip */}
            {stats && (
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-border bg-surface2/50 p-3">
                  <p className="text-[11px] text-sub">{t("hr_emp_leave_remaining", "Sisa Cuti")}</p>
                  <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">
                    {stats.annual_leave_remaining}
                    <span className="text-xs font-medium text-sub"> / {stats.annual_leave_effective_quota} {t("hr_emp_day_short", "hr")}</span>
                  </p>
                  <p className="text-[10px] text-sub mt-0.5 tabular-nums">
                    {t("hr_emp_leave_used_prefix", "Terpakai")} {stats.annual_leave_used} {t("hr_emp_day_short", "hr")} · {t("hr_emp_leave_reset_note", "Reset 1 Jan")}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface2/50 p-3">
                  <p className="text-[11px] text-sub">{t("hr_emp_perm_non_leave", "Izin Non-Cuti")}</p>
                  <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">
                    {stats.yearly_permission_count}
                    <span className="text-xs font-medium text-sub"> {t("hr_emp_times_unit", "kali")}</span>
                  </p>
                  <p className="text-[10px] text-sub mt-0.5 tabular-nums">{t("hr_emp_total_prefix", "Total")} {stats.yearly_permission_days} {t("common_day_unit", "hari")}</p>
                </div>
                <div className="rounded-xl border border-border bg-surface2/50 p-3">
                  <p className="text-[11px] text-sub">{t("hr_emp_perm_breakdown", "Rincian Izin")}</p>
                  <p className="mt-1 text-xs font-semibold text-ink tabular-nums leading-relaxed">
                    {t("hr_emp_perm_sick_lbl", "Sakit")} {stats.breakdown?.sick_count || 0} · {t("hr_emp_perm_urgent_lbl", "Mendesak")} {stats.breakdown?.urgent_count || 0} · WFH{" "}
                    {stats.breakdown?.wfh_count || 0}
                  </p>
                </div>
              </div>
            )}

            {/* Quick Manual Log Form */}
            <form onSubmit={handleAddLeaveRecord} className="rounded-xl border border-border bg-surface2/40 p-4 space-y-3">
              <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                <Plus size={14} className="text-brand" />
                <span>{t("hr_emp_manual_leave_title", "Catat Cuti / Izin Manual (HR)")}</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-sub">{t("hr_emp_leave_cat_lbl", "Kategori")}</label>
                  <AppSelect
                    value={leaveForm.leave_category}
                    onChange={(e) => setLeaveForm((p) => ({ ...p, leave_category: e.target.value }))}
                    className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-ink"
                  >
                    {leaveCategories.map((c) => {
                      const val = typeof c === "string" ? c : c.value;
                      const lbl = typeof c === "string" ? c : c.label;
                      const deducts = val === "Cuti Tahunan";
                      return (
                        <option key={val} value={val}>
                          {lbl} {deducts ? t("hr_emp_leave_deducts_tag", "(Potong Cuti Tahunan)") : t("hr_emp_leave_nondeduct_tag", "(Tidak Potong Cuti)")}
                        </option>
                      );
                    })}
                  </AppSelect>
                </div>
                <div className="sm:col-span-2">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-sub">
                      {t("hr_emp_leave_dates_lbl", "Tanggal Izin / Cuti (Hari Kerja Sen–Jum)")}
                    </label>
                    <span className="text-[11px] font-bold text-brand tabular-nums">
                      {normalizeWeekdayLeaveDates(leaveForm.selected_dates).length} {t("hr_emp_days_title_unit", "Hari")}
                    </span>
                  </div>
                  <MultiDatePicker
                    values={leaveForm.selected_dates}
                    onChange={(next) => setLeaveForm((p) => ({ ...p, selected_dates: next }))}
                    disableWeekends
                    placeholder={t("hr_emp_leave_dates_ph", "Pilih tanggal hari kerja")}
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
                    placeholder={t("hr_emp_leave_reason_ph", "Keterangan singkat (opsional)")}
                    className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs text-ink outline-none focus:border-brand"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-sub">
                  {leaveForm.leave_category === "Cuti Tahunan"
                    ? t("hr_emp_leave_deduct_hint", "Akan mengurangi sisa cuti tahunan karyawan.")
                    : t("hr_emp_leave_nondeduct_hint", "Masuk hitungan izin tahunan tanpa memotong sisa cuti.")}
                </span>
                <button
                  type="submit"
                  disabled={addingLeave}
                  className="btn-accent h-8 px-3.5 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {addingLeave ? t("hr_emp_leave_saving", "Menyimpan...") : t("hr_emp_leave_submit_btn", "Catat")}
                </button>
              </div>
            </form>

            {/* Records List */}
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-sub">
                {t("hr_emp_leave_history_title", "Riwayat Disetujui Tahun")} {activeYear}
              </p>
              {records.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-sub">
                  {t("hr_emp_leave_history_empty", "Belum ada catatan cuti atau izin yang disetujui pada tahun")} {activeYear}.
                </div>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border">
                  {records.map((rec) => (
                    <div key={rec.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-ink">{rec.leave_category}</span>
                          <span className="text-sub">·</span>
                          <span className="font-semibold tabular-nums text-ink">{rec.days} {t("common_day_unit", "hari")}</span>
                          <span
                            className={`text-[10px] font-semibold ${
                              rec.deducts_annual_leave
                                ? "text-brand"
                                : "text-sub"
                            }`}
                          >
                            {rec.deducts_annual_leave ? t("hr_emp_deducts_badge", "Potong Cuti") : t("hr_emp_nondeduct_badge", "Izin Non-Cuti")}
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
                          title={t("hr_emp_leave_delete_tip", "Hapus catatan manual")}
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
    <PortraitCropperModal
      open={cropperOpen}
      onOpenChange={(v) => {
        setCropperOpen(v);
        if (!v) setPendingCropFile(null);
      }}
      initialFile={pendingCropFile}
      employeeName={form.name || employee?.name || ""}
      onCropped={({ url, id }) => {
        setForm((p) => ({
          ...p,
          portrait_photo_url: url,
          portrait_photo_id: id || "",
        }));
        toast.success("Foto potret 3:4 siap disimpan. Klik Simpan Perubahan untuk menyimpan ke profil karyawan.");
      }}
    />
    </>
  );
}
