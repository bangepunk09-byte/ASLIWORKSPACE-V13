import { useState, useEffect, useMemo, useRef } from "react";
import { Camera, Save, Check, Upload, Lock, Eye, EyeOff, KeyRound, ShieldCheck, LogOut } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, uploadFile, fileUrl } from "../../lib/api";
import { PRESET_AVATARS } from "../../lib/avatars";
import { upsertAccountInVault } from "../../lib/persistentMirror";
import { PasswordStrengthMeter } from "../../components/PasswordStrengthMeter";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { Card } from "./AdminPanels";
import { DEFAULT_ORG_LEVELS, inferUserOrgLevel } from "../../lib/orgLevels";
import {
  getLocalizedEmploymentOptions,
  isContractOrProbation,
  getContractPeriodLabel,
  validateContractDatesClient,
} from "../../lib/hrUtils";
import { useDraftPersistence, mergeRestoredForm } from "../../hooks/useDraft";

const DEFAULT_DEPARTMENTS = ["Management", "Marketing", "Sales", "IT", "Finance", "Legal", "HRGA"];

export function UserProfileSettings() {
  const { me, ws, setSession, reloadUsers, t } = useApp();
  const [f, setF] = useState({
    name: me?.name || "",
    job_title: me?.job_title || "",
    org_level: inferUserOrgLevel(me, DEFAULT_ORG_LEVELS),
    department: me?.department || (Array.isArray(ws?.divisions) && ws.divisions[0]) || "",
    phone: me?.phone || "",
    employee_id: me?.employee_id || "",
    employment_status: me?.employment_status || "",
    contract_start: me?.contract_start || "",
    contract_end: me?.contract_end || "",
    join_date: me?.join_date || "",
    bio: me?.bio || "",
    avatar: me?.avatar || me?.picture || PRESET_AVATARS[0],
    custom_fields: { ...(me?.custom || {}), ...(me?.custom_fields || {}) }
  });
  const [busy, setBusy] = useState(false);

  // Change password state
  const [pwForm, setPwForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: ""
  });
  const [showPw, setShowPw] = useState(false);
  const [busyPw, setBusyPw] = useState(false);
  const [busyRevoke, setBusyRevoke] = useState(false);

  const loadedKeyRef = useRef(me?.user_id ? `${me.user_id}:${me.updated_at || ""}` : "");

  const profileBaseline = useMemo(
    () => ({
      name: me?.name || "",
      job_title: me?.job_title || "",
      org_level: inferUserOrgLevel(me, DEFAULT_ORG_LEVELS),
      department: me?.department || (Array.isArray(ws?.divisions) && ws.divisions[0]) || "",
      phone: me?.phone || "",
      employee_id: me?.employee_id || "",
      employment_status: me?.employment_status || "",
      contract_start: me?.contract_start || "",
      contract_end: me?.contract_end || "",
      join_date: me?.join_date || "",
      bio: me?.bio || "",
      avatar: me?.avatar || me?.picture || PRESET_AVATARS[0],
      custom_fields: { ...(me?.custom || {}), ...(me?.custom_fields || {}) },
    }),
    [me?.user_id, me?.updated_at, ws?.divisions] // eslint-disable-line
  );

  const { clearDraft: clearProfileSettingsDraft } = useDraftPersistence({
    scopeKey: me?.user_id ? `profile:settings:${me.user_id}` : null,
    userId: me?.user_id,
    enabled: Boolean(me?.user_id),
    value: f,
    baselineValue: profileBaseline,
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object") {
        setF(mergeRestoredForm(profileBaseline, saved.value));
        loadedKeyRef.current = `${me?.user_id}:${me?.updated_at || ""}`;
      }
    },
  });

  useEffect(() => {
    if (!me?.user_id) return;
    const syncKey = `${me.user_id}:${me.updated_at || ""}`;
    if (loadedKeyRef.current === syncKey) return;
    loadedKeyRef.current = syncKey;
    setF(profileBaseline);
  }, [me?.user_id, me?.updated_at, profileBaseline]); // eslint-disable-line

  const baseDivisions = Array.isArray(ws?.divisions) && ws.divisions.length > 0 ? ws.divisions : DEFAULT_DEPARTMENTS;
  const departments = Array.from(new Set([...baseDivisions, f.department].filter(Boolean)));
  const customProfileFields = Array.isArray(ws?.profile_fields) ? ws.profile_fields : [];

  const handleSelectPresetAvatar = async (avUrl) => {
    setF((prev) => ({ ...prev, avatar: avUrl, picture: avUrl }));
    try {
      const targetId = me?.user_id || "me";
      const { data } = await api.patch(`/users/${targetId}`, { avatar: avUrl, picture: avUrl });
      upsertAccountInVault(data);
      setSession((s) => {
        const next = {
          ...s,
          user: { ...s?.user, ...data, avatar: avUrl, picture: avUrl }
        };
        try { localStorage.setItem("circle_session_cache", JSON.stringify(next)); } catch {}
        return next;
      });
      reloadUsers();
      toast.success(t("profile_avatar_updated", "Avatar profil berhasil diperbarui!"));
    } catch (err) {
      toast.error(errMsg(err, t("profile_avatar_error", "Gagal memperbarui avatar")));
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error(t("profile_photo_type_err", "Pilih file gambar untuk foto profil"));
    try {
      const up = await uploadFile(file, { maxDim: 256, quality: 0.82 });
      const url = fileUrl(up.id);
      setF((prev) => ({ ...prev, avatar: url, picture: url }));

      const targetId = me?.user_id || "me";
      const { data } = await api.patch(`/users/${targetId}`, { avatar: url, picture: url });
      upsertAccountInVault(data);
      setSession((s) => {
        const next = {
          ...s,
          user: { ...s?.user, ...data, avatar: url, picture: url }
        };
        try { localStorage.setItem("circle_session_cache", JSON.stringify(next)); } catch {}
        return next;
      });
      reloadUsers();
      toast.success(t("profile_photo_updated", "Foto profil berhasil diperbarui!"));
    } catch (err) {
      toast.error(errMsg(err, t("profile_photo_error", "Gagal mengupload foto profil")));
    } finally {
      e.target.value = "";
    }
  };

  const needsContractPeriod = isContractOrProbation(f.employment_status);

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!f.name.trim()) {
      return toast.error(t("profile_name_required", "Nama lengkap wajib diisi."));
    }
    const contractErr = validateContractDatesClient(f.employment_status, f.contract_start, f.contract_end, t);
    if (contractErr) {
      return toast.error(contractErr);
    }
    setBusy(true);
    try {
      const payload = {
        ...f,
        name: f.name.trim(),
        contract_start: needsContractPeriod ? f.contract_start : null,
        contract_end: needsContractPeriod ? f.contract_end : null,
        avatar: f.avatar || f.picture || "",
        picture: f.avatar || f.picture || "",
        custom: f.custom_fields || {},
        custom_fields: f.custom_fields || {}
      };
      const targetId = me?.user_id || "me";
      const { data } = await api.patch(`/users/${targetId}`, payload);
      loadedKeyRef.current = `${data?.user_id || targetId}:${data?.updated_at || ""}`;
      upsertAccountInVault(data);
      setSession((s) => {
        const next = {
          ...s,
          user: { ...s?.user, ...data, avatar: data.avatar || data.picture, picture: data.avatar || data.picture }
        };
        try { localStorage.setItem("circle_session_cache", JSON.stringify(next)); } catch {}
        return next;
      });
      reloadUsers();
      clearProfileSettingsDraft();
      toast.success(t("profile_save_success", "Data diri lengkap & divisi organisasi berhasil disimpan!"));
    } catch (err) {
      toast.error(errMsg(err, t("profile_save_error", "Gagal menyimpan data diri")));
    } finally {
      setBusy(false);
    }
  };

  const hasPassword = me?.has_password !== false;

  const handleChangePassword = async (e) => {
    if (e) e.preventDefault();
    if (hasPassword && !pwForm.current_password) {
      return toast.error(t("profile_pw_current_required", "Masukkan password saat ini terlebih dahulu."));
    }
    if (!pwForm.new_password || pwForm.new_password.length < 6) {
      return toast.error(t("profile_pw_min_len", "Password baru minimal 6 karakter."));
    }
    if (pwForm.new_password !== pwForm.confirm_password) {
      return toast.error(t("profile_pw_mismatch", "Konfirmasi password baru tidak cocok."));
    }
    setBusyPw(true);
    try {
      const { data } = await api.post("/auth/change-password", {
        current_password: pwForm.current_password,
        new_password: pwForm.new_password
      });
      setSession((s) => {
        const next = {
          ...s,
          ...(data?.token ? { token: data.token } : {}),
          user: { ...s?.user, ...(data?.user || {}), has_password: true }
        };
        try { localStorage.setItem("circle_session_cache", JSON.stringify(next)); } catch {}
        return next;
      });
      setPwForm({ current_password: "", new_password: "", confirm_password: "" });
      toast.success(data?.detail || t("profile_pw_updated", "Password akun berhasil diperbarui!"));
    } catch (err) {
      toast.error(errMsg(err, t("profile_pw_error", "Gagal mengubah password")));
    } finally {
      setBusyPw(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setBusyRevoke(true);
    try {
      const { data } = await api.post("/auth/revoke-sessions", { keep_current: true });
      setSession((s) => {
        const next = {
          ...s,
          ...(data?.token ? { token: data.token } : {}),
          user: { ...s?.user, ...(data?.user || {}) }
        };
        try { localStorage.setItem("circle_session_cache", JSON.stringify(next)); } catch {}
        return next;
      });
      toast.success(data?.detail || t("profile_revoke_success", "Semua sesi di perangkat lain berhasil dikeluarkan!"));
    } catch (err) {
      toast.error(errMsg(err, t("profile_revoke_error", "Gagal mencabut sesi perangkat lain")));
    } finally {
      setBusyRevoke(false);
    }
  };

  return (
    <div className="space-y-5">
    <Card title={t("profile_full_data_title", "Data Diri Lengkap")} testid="user-profile-settings-card">
      <form onSubmit={handleSave} className="space-y-4 pt-1">
        <p className="text-xs text-sub leading-relaxed">
          {t("profile_full_data_desc", "Ubah informasi profil dan data diri Anda yang akan dilihat oleh rekan kerja di seluruh aslispace.")}
        </p>

        {/* Avatar Upload & Preset Selector */}
        <div className="rounded-2xl border bg-surface2/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <img
                  src={f.avatar || PRESET_AVATARS[0]}
                  alt="Avatar preview"
                  className="h-20 w-20 rounded-full object-cover border-2 border-brand/40 shadow-sm"
                  onError={(e) => { e.currentTarget.src = PRESET_AVATARS[0]; }}
                />
                <label className="absolute bottom-0 right-0 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-md hover:bg-brand/90 transition-colors" title={t("profile_upload_photo_title", "Upload foto profil")}>
                  <Camera size={13} />
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
              </div>
              <div>
                <h4 className="text-sm font-bold text-ink">{f.name || t("profile_default_user_name", "Nama Pengguna")}</h4>
                <p className="text-xs text-sub">{me?.email}</p>
              </div>
            </div>

            <label className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity cursor-pointer">
              <Upload size={14} />
              <span>{t("profile_upload_photo_btn", "Unggah Foto")}</span>
              <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" data-testid="profile-upload-photo-input" />
            </label>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold text-sub">{t("profile_choose_avatar_label", "Pilih Avatar Karakter:")}</p>
            <div className="flex flex-wrap items-center gap-2.5">
              {PRESET_AVATARS.slice(0, 6).map((avUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectPresetAvatar(avUrl)}
                  className={`relative h-10 w-10 rounded-full overflow-hidden border-2 transition-transform hover:scale-110 cursor-pointer ${
                    f.avatar === avUrl ? "border-brand scale-105" : "border-transparent opacity-80 hover:opacity-100"
                  }`}
                  data-testid={`profile-avatar-option-${idx}`}
                >
                  <img src={avUrl} alt={`Avatar ${idx + 1}`} className="h-full w-full object-cover" />
                  {f.avatar === avUrl && (
                    <span className="absolute bottom-0 right-0 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-brand text-white">
                      <Check size={8} strokeWidth={3} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_fullname", "Nama Lengkap *")}</label>
            <input
              required
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder={t("profile_field_fullname_ph", "Nama lengkap Anda")}
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
              data-testid="profile-name-input"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_email", "Alamat Email")}</label>
            <input
              disabled
              value={me?.email || ""}
              className="h-10 w-full rounded-xl border bg-surface2/50 px-3 text-xs text-sub cursor-not-allowed"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_division", "Divisi / Departemen")}</label>
            <AppSelect
              value={f.department}
              onChange={(e) => setF({ ...f, department: e.target.value })}
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs font-medium text-ink"
              data-testid="profile-dept-select"
            >
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </AppSelect>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_level", "Level")}</label>
            <AppSelect
              value={f.org_level || inferUserOrgLevel(me, DEFAULT_ORG_LEVELS)}
              onChange={(e) => setF({ ...f, org_level: e.target.value })}
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs font-medium text-ink"
              data-testid="profile-settings-level-select"
            >
              {DEFAULT_ORG_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>{lvl}</option>
              ))}
            </AppSelect>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_job_title", "Jabatan / Posisi")}</label>
            <input
              value={f.job_title}
              onChange={(e) => setF({ ...f, job_title: e.target.value })}
              placeholder={t("profile_field_job_title_ph", "Mis. Senior Software Engineer")}
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
              data-testid="profile-title-input"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_phone", "Nomor Telepon / WhatsApp")}</label>
            <input
              value={f.phone || ""}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
              placeholder="+62 812-3456-7890"
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
              data-testid="profile-phone-input"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_empid", "ID Employee")}</label>
            <input
              value={f.employee_id || ""}
              onChange={(e) => setF({ ...f, employee_id: e.target.value })}
              placeholder={t("profile_field_empid_ph", "mis. EMP-001")}
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
              data-testid="profile-settings-empid-input"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_empstatus", "Status Kepegawaian")}</label>
            <AppSelect
              value={f.employment_status || ""}
              onChange={(e) => setF({ ...f, employment_status: e.target.value })}
              placeholder={t("profile_field_empstatus_ph", "Pilih status")}
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs font-medium text-ink"
              data-testid="profile-settings-empstatus-select"
            >
              {getLocalizedEmploymentOptions(t).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </AppSelect>
          </div>

          {needsContractPeriod && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">
                  {t("hr_contract_start_prefix", "Mulai")} {getContractPeriodLabel(f.employment_status, t)} <span className="text-rose-500">*</span>
                </label>
                <DatePicker
                  showQuickPresets={false}
                  value={f.contract_start || ""}
                  onChange={(val) => setF({ ...f, contract_start: val })}
                  placeholder={t("hr_contract_start_ph", "Pilih tanggal mulai")}
                  className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
                  data-testid="profile-settings-contract-start-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">
                  {t("hr_contract_end_prefix", "Akhir")} {getContractPeriodLabel(f.employment_status, t)} <span className="text-rose-500">*</span>
                </label>
                <DatePicker
                  showQuickPresets={false}
                  value={f.contract_end || ""}
                  onChange={(val) => setF({ ...f, contract_end: val })}
                  placeholder={t("hr_contract_end_ph", "Pilih tanggal berakhir")}
                  className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
                  data-testid="profile-settings-contract-end-input"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_joindate", "Tanggal Bergabung")}</label>
            <DatePicker
              showQuickPresets={false}
              value={f.join_date || ""}
              onChange={(val) => setF({ ...f, join_date: val })}
              placeholder={t("profile_field_joindate_ph", "Pilih tanggal bergabung")}
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
              data-testid="profile-settings-joindate-input"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_field_bio", "Bio / Tentang Saya")}</label>
          <textarea
            rows={3}
            value={f.bio || ""}
            onChange={(e) => setF({ ...f, bio: e.target.value })}
            placeholder={t("profile_field_bio_ph", "Tuliskan sedikit tentang keahlian atau fokus kerja Anda...")}
            className="w-full rounded-xl border bg-surface2 p-3 text-xs outline-none focus:border-brand resize-none"
            data-testid="profile-bio-input"
          />
        </div>

        {customProfileFields.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
            {customProfileFields.map((cf) => (
              <div key={cf.key}>
                <label className="mb-1 block text-xs font-semibold text-sub">{cf.name}</label>
                {cf.type === "dropdown" && Array.isArray(cf.options) && cf.options.length > 0 ? (
                  <AppSelect
                    value={f.custom_fields?.[cf.key] || ""}
                    onChange={(e) => setF({ ...f, custom_fields: { ...(f.custom_fields || {}), [cf.key]: e.target.value } })}
                    placeholder={`${t("common_select", "Pilih")} ${cf.name}...`}
                    className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs font-medium text-ink"
                  >
                    <option value="">{t("common_select", "Pilih")} {cf.name}...</option>
                    {cf.options.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </AppSelect>
                ) : (
                  <input
                    type={cf.type === "date" ? "date" : cf.type === "url" ? "url" : "text"}
                    value={f.custom_fields?.[cf.key] || ""}
                    onChange={(e) => setF({ ...f, custom_fields: { ...(f.custom_fields || {}), [cf.key]: e.target.value } })}
                    placeholder={cf.name}
                    className="h-10 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
                  />
                )}
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t">
          <button
            type="submit"
            disabled={busy}
            className="btn-accent flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold shadow-xs disabled:opacity-50"
            data-testid="profile-save-btn"
          >
            <Save size={14} />
            <span>{busy ? t("common_saving", "Menyimpan...") : t("profile_save_btn", "Simpan Perubahan Profil")}</span>
          </button>
        </div>
      </form>
    </Card>

    <Card title={t("profile_security_title", "Keamanan & Ubah Password")} testid="user-password-settings-card">
      <form onSubmit={handleChangePassword} className="space-y-4 pt-1">
        <p className="text-xs text-sub leading-relaxed">
          {hasPassword
            ? t("profile_security_desc_has_pw", "Perbarui password akun Anda secara berkala untuk menjaga keamanan akses ke aslispace.")
            : t("profile_security_desc_no_pw", "Akun Anda belum memiliki password lokal. Buat password di bawah ini agar Anda bisa login menggunakan Email & Password.")}
        </p>

        {hasPassword && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_pw_current_label", "Password Saat Ini *")}</label>
            <div className="relative flex items-center">
              <Lock size={14} className="absolute left-3 text-sub" />
              <input
                type={showPw ? "text" : "password"}
                required
                value={pwForm.current_password}
                onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
                placeholder={t("profile_pw_current_ph", "Masukkan password saat ini")}
                className="h-10 w-full rounded-xl border bg-surface2 pl-9 pr-10 text-xs outline-none focus:border-brand"
                data-testid="profile-current-password-input"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-3 text-sub hover:text-ink cursor-pointer"
              >
                {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/25 p-3.5 space-y-2.5" data-testid="account-encryption-status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">
                <ShieldCheck size={16} />
              </div>
              <div>
                <p className="text-xs font-bold text-ink">{t("profile_encryption_title", "Enkripsi & Proteksi Akun Aktif")}</p>
                <p className="text-[11px] text-sub">
                  {me?.password_updated_at
                    ? `${t("profile_pw_last_updated", "Password terakhir diperbarui")} ${new Date(me.password_updated_at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`
                    : t("profile_encryption_desc", "Kredensial akun terenkripsi penuh di server.")}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyRevoke}
              onClick={handleRevokeOtherSessions}
              className="h-8 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-surface px-3 text-[11px] font-bold text-ink hover:bg-surface2 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              data-testid="revoke-other-sessions-btn"
            >
              <LogOut size={13} className="text-rose-500" />
              <span>{busyRevoke ? t("common_processing", "Memproses...") : t("profile_revoke_sessions_btn", "Keluarkan Perangkat Lain")}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-xl bg-surface/90 border px-2.5 py-1.5">
              <span className="text-sub block">{t("profile_enc_hash_label", "Hash Password")}</span>
              <b className="text-ink font-mono">scrypt + Salt 128-bit</b>
            </div>
            <div className="rounded-xl bg-surface/90 border px-2.5 py-1.5">
              <span className="text-sub block">{t("profile_enc_secret_label", "Enkripsi Rahasia")}</span>
              <b className="text-ink font-mono">AES-256-GCM</b>
            </div>
            <div className="rounded-xl bg-surface/90 border px-2.5 py-1.5">
              <span className="text-sub block">{t("profile_enc_token_label", "Token Sesi")}</span>
              <b className="text-ink font-mono">HMAC-SHA256 · v{me?.token_version || 1}</b>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_pw_new_label", "Password Baru *")}</label>
            <div className="relative flex items-center">
              <KeyRound size={14} className="absolute left-3 text-sub" />
              <input
                type={showPw ? "text" : "password"}
                required
                value={pwForm.new_password}
                onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
                placeholder={t("profile_pw_new_ph", "Minimal 6 karakter")}
                className="h-10 w-full rounded-xl border bg-surface2 pl-9 pr-10 text-xs outline-none focus:border-brand"
                data-testid="profile-new-password-input"
              />
              {!hasPassword && (
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 text-sub hover:text-ink cursor-pointer"
                >
                  {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("profile_pw_confirm_label", "Konfirmasi Password Baru *")}</label>
            <div className="relative flex items-center">
              <KeyRound size={14} className="absolute left-3 text-sub" />
              <input
                type={showPw ? "text" : "password"}
                required
                value={pwForm.confirm_password}
                onChange={(e) => setPwForm({ ...pwForm, confirm_password: e.target.value })}
                placeholder={t("profile_pw_confirm_ph", "Ulangi password baru")}
                className="h-10 w-full rounded-xl border bg-surface2 pl-9 pr-3 text-xs outline-none focus:border-brand"
                data-testid="profile-confirm-password-input"
              />
            </div>
          </div>
        </div>
        <PasswordStrengthMeter password={pwForm.new_password} />

        <div className="flex justify-end pt-2 border-t">
          <button
            type="submit"
            disabled={busyPw}
            className="btn-accent flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold shadow-xs disabled:opacity-50"
            data-testid="profile-save-password-btn"
          >
            <KeyRound size={14} />
            <span>{busyPw ? t("common_saving", "Menyimpan...") : hasPassword ? t("profile_save_password_btn", "Simpan Password Baru") : t("profile_create_password_btn", "Buat Password Akun")}</span>
          </button>
        </div>
      </form>
    </Card>
    </div>
  );
}
