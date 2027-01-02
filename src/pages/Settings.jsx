import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Settings as Cog, Sun, Moon, Monitor, Upload, Volume2, Music, Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg, uploadFile } from "../lib/api";
import { useSmoothExpandWidth } from "../lib/useSmoothExpandWidth";
import { PageHeader, ExpandWidthButton } from "../components/common";
import { Switch } from "../components/ui/switch";
import { AppSelect } from "../components/ui/select";
import { Slider } from "../components/ui/slider";
import HoldToConfirmButton from "../components/ui/HoldToConfirmButton";
import ThemeEditor from "./settings/ThemeEditor";
import BackgroundEditor from "./settings/BackgroundEditor";
import { UserProfileSettings } from "./settings/UserProfileSettings";
import { Card, AdminOverview, PeopleAccess, FeatureAccessAdmin, DivisionsAdmin, BoardsNameAdmin, ItemTypesAdmin, WeeklyReportCard, LabelsAdmin, StatusesAdmin, ProfileFieldsAdmin, StickersAdmin, AssistantBranding, MarketplaceSettingsCard, prefetchAdminAccessData, prefetchAdminOverviewData } from "./settings/AdminPanels";
import { SidebarOrderListEditor } from "../components/SidebarOrderEditor";
import BillingPanel, { prefetchBillingOverview } from "../components/BillingPanel";
import {
  playSound,
  playSoundPreview,
  NOTIFICATION_SOUND_PRESETS,
  DEFAULT_WS_SOUND_CONFIG,
  getWorkspaceSoundConfig,
  setWorkspaceSoundConfig,
} from "../lib/sound";
import { PWAInstallButton } from "../components/PWAInstallButton";
import BackupRestorePanel, { prefetchBackupSummary } from "./settings/BackupRestorePanel";
import {
  getNotificationPermission,
  isStandalonePWA,
  isInIframe,
  enableSystemAndPushNotifications,
  showSystemNotification,
} from "../lib/systemNotifications";
import { BellRing, Smartphone, ExternalLink, ShieldAlert, CheckCircle2 } from "lucide-react";

const CATS = [
  ["messages", "notif_cat_messages", "Pesan langsung & grup"],
  ["mentions", "notif_cat_mentions", "Mention & tag"],
  ["calls", "notif_cat_calls", "Panggilan & panggilan tak terjawab"],
  ["tasks", "notif_cat_tasks", "Penugasan, review & penyelesaian tugas"],
  ["deadlines", "notif_cat_deadlines", "Deadline mendekati & overdue"],
  ["polls", "notif_cat_polls", "Polling baru"],
  ["groups", "notif_cat_groups", "Undangan grup"],
  ["org", "notif_cat_org", "Perubahan struktur organisasi"],
  ["beranda", "notif_cat_beranda", "Beranda: balasan, suka & mention"],
];

function Appearance() {
  const { prefs, savePrefs, isAdmin, t } = useApp();
  const [scope, setScope] = useState("personal");
  return (
    <div className="space-y-5">
      <Card title={t("settings_theme_mode_card", "Mode Tampilan")} testid="theme-mode-card">
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          {[
            ["light", t("theme_mode_light", "Terang"), Sun],
            ["dark", t("theme_mode_dark", "Gelap"), Moon],
            ["system", t("theme_mode_system", "Sistem"), Monitor],
          ].map(([k, l, I]) => (
            <button
              type="button"
              key={k}
              onClick={() => {
                savePrefs({ theme_mode: k });
                toast.success(`${t("settings_theme_mode_changed", "Mode tampilan diubah ke")} ${l}`);
              }}
              className={`flex h-16 sm:h-20 flex-col items-center justify-center gap-1.5 rounded-2xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${(prefs.theme_mode || "light") === k ? "border-[var(--c-accent)] bg-soft-red" : "border-border hover:bg-surface2/50"}`}
              data-testid={`theme-mode-${k}`}
            >
              <I size={18} />
              {l}
            </button>
          ))}
        </div>
      </Card>
      <Card title={t("settings_theme_editor_card", "Editor Tema")} testid="theme-editor-card">
        {isAdmin && (
          <div className="mb-4 flex rounded-full border p-1 text-sm font-semibold w-fit">
            {[
              ["personal", t("settings_theme_scope_personal", "Tema Pribadi")],
              ["workspace", t("settings_theme_scope_workspace", "Tema Workspace")],
            ].map(([k, l]) => (
              <button
                type="button"
                key={k}
                onClick={() => setScope(k)}
                className={`rounded-full px-4 py-1.5 transition-colors cursor-pointer ${scope === k ? "bg-brand text-white shadow-xs" : "text-sub hover:text-ink"}`}
                data-testid={`theme-scope-${k}`}
              >
                {l}
              </button>
            ))}
          </div>
        )}
        <div key={scope} className="animate-tab-in">
          <ThemeEditor scope={scope} />
        </div>
      </Card>
    </div>
  );
}

function SuperAdminNotificationSoundCard() {
  const { me, ws, setSession, reloadWs, t } = useApp();
  const [cfg, setCfg] = useState(() => ({
    ...DEFAULT_WS_SOUND_CONFIG,
    ...getWorkspaceSoundConfig(),
    ...(ws?.notification_sound_config || {}),
  }));
  const [saving, setSaving] = useState(false);
  const [uploadingChannel, setUploadingChannel] = useState(null);

  useEffect(() => {
    if (ws?.notification_sound_config) {
      setCfg((prev) => ({
        ...prev,
        ...DEFAULT_WS_SOUND_CONFIG,
        ...ws.notification_sound_config,
      }));
    }
  }, [ws?.notification_sound_config]);

  if (me?.role !== "super_admin") return null;

  const updateDraft = (patch) => {
    setCfg((prev) => {
      const next = { ...prev, ...patch };
      setWorkspaceSoundConfig(next);
      return next;
    });
  };

  const handleUploadCustomSound = async (channel, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("audio/") && !/\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name || "")) {
      toast.error("Pilih file audio (.mp3, .wav, .ogg, atau .m4a)");
      e.target.value = "";
      return;
    }
    setUploadingChannel(channel);
    try {
      const uploaded = await uploadFile(file);
      if (channel === "message") {
        updateDraft({
          message_preset: "custom",
          message_custom_file_id: uploaded.id,
          message_custom_name: file.name,
        });
        playSoundPreview("custom", { customFileId: uploaded.id, volume: cfg.volume });
      } else {
        updateDraft({
          notif_preset: "custom",
          notif_custom_file_id: uploaded.id,
          notif_custom_name: file.name,
        });
        playSoundPreview("custom", { customFileId: uploaded.id, volume: cfg.volume });
      }
      toast.success(t("notif_sound_upload_success", `Audio kustom "${file.name}" berhasil diunggah. Klik Simpan Suara Notifikasi.`));
    } catch (err) {
      toast.error(errMsg(err, t("notif_sound_upload_err", "Gagal mengunggah file audio")));
    } finally {
      setUploadingChannel(null);
      e.target.value = "";
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      setWorkspaceSoundConfig(cfg);
      const { data } = await api.patch("/workspace", {
        notification_sound_config: cfg,
      });
      if (data && typeof data === "object") {
        setSession((s) => (s ? { ...s, workspace: data } : s));
      } else {
        await reloadWs();
      }
      toast.success(t("notif_sound_save_success", "Pengaturan custom suara notifikasi berhasil disimpan untuk workspace!"));
    } catch (err) {
      toast.error(errMsg(err, t("notif_sound_save_err", "Gagal menyimpan suara notifikasi")));
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    const def = { ...DEFAULT_WS_SOUND_CONFIG };
    setCfg(def);
    setWorkspaceSoundConfig(def);
    setSaving(true);
    try {
      const { data } = await api.patch("/workspace", {
        notification_sound_config: def,
      });
      if (data && typeof data === "object") {
        setSession((s) => (s ? { ...s, workspace: data } : s));
      }
      toast.success(t("notif_sound_reset_success", "Suara notifikasi dikembalikan ke default!"));
    } catch (err) {
      toast.error(errMsg(err, t("notif_sound_reset_err", "Gagal mereset suara notifikasi")));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={t("notif_sound_card_title", "Custom Suara Notifikasi (Khusus Super Admin)")} testid="super-admin-notif-sound-card">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-brand/10 border border-brand/20 px-3 py-2 text-xs font-medium text-brand">
          <span className="flex items-center gap-2">
            <Volume2 size={15} className="shrink-0" />
            <span>{t("notif_sound_super_admin_note", "Hanya Super Admin yang dapat mengatur nada atau mengunggah suara notifikasi kustom untuk seluruh workspace.")}</span>
          </span>
          <span className="shrink-0 rounded-full bg-brand px-2.5 py-0.5 text-[10px] font-bold text-white uppercase tracking-wider">
            Super Admin
          </span>
        </div>

        {/* 1. Suara Notifikasi Pesan Masuk */}
        <div className="rounded-2xl border bg-surface2/60 p-3.5 space-y-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                <Music size={14} className="text-brand shrink-0" />
                <span>{t("notif_sound_msg_title", "Suara Notifikasi Pesan Masuk (Chat Pribadi & Grup)")}</span>
              </p>
              <p className="text-[11px] text-sub">
                {t("notif_sound_msg_desc", "Diputar saat ada pesan baru atau mention di obrolan.")}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                playSoundPreview(cfg.message_preset, {
                  customFileId: cfg.message_custom_file_id,
                  volume: cfg.volume,
                })
              }
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 px-3 text-xs font-bold text-rose-600 dark:text-rose-300 transition-colors cursor-pointer"
              data-testid="preview-msg-sound-btn"
            >
              <Play size={12} className="fill-current" /> {t("notif_sound_msg_test_btn", "Uji Suara Pesan")}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 min-w-0">
            <div className="flex-1 min-w-0">
              <AppSelect
                value={cfg.message_preset || "bbm"}
                onChange={(e) => {
                  const val = e.target.value;
                  updateDraft({ message_preset: val });
                  playSoundPreview(val, {
                    customFileId: cfg.message_custom_file_id,
                    volume: cfg.volume,
                  });
                }}
                className="h-10 w-full min-w-0 rounded-xl border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                data-testid="msg-sound-preset-select"
              >
                {NOTIFICATION_SOUND_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.desc}
                  </option>
                ))}
                {cfg.message_custom_file_id && (
                  <option value="custom">
                    🎵 {t("notif_sound_custom_prefix", "Audio Kustom:")} {cfg.message_custom_name || t("notif_sound_custom_file_fallback", "File Audio")}
                  </option>
                )}
              </AppSelect>
            </div>

            <label className="inline-flex h-10 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-full border bg-surface hover:bg-surface2 px-3.5 text-xs font-bold text-ink cursor-pointer transition-colors shadow-2xs">
              <Upload size={14} className="text-brand shrink-0" />
              <span>{uploadingChannel === "message" ? t("common_uploading", "Mengunggah...") : t("notif_sound_upload_btn", "Unggah Audio")}</span>
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.m4a"
                hidden
                disabled={uploadingChannel === "message"}
                onChange={(e) => handleUploadCustomSound("message", e)}
                data-testid="upload-msg-sound-input"
              />
            </label>
          </div>

          {cfg.message_custom_file_id && (
            <div className="flex items-center justify-between gap-2 rounded-xl border bg-surface px-3 py-2 text-xs">
              <span className="truncate font-semibold text-ink">
                🎵 {t("notif_sound_custom_file_label", "File Audio Kustom:")} <b className="text-brand">{cfg.message_custom_name || cfg.message_custom_file_id}</b>
              </span>
              <button
                type="button"
                onClick={() =>
                  updateDraft({
                    message_preset: "bbm",
                    message_custom_file_id: "",
                    message_custom_name: "",
                  })
                }
                className="inline-flex items-center gap-1 text-rose-600 hover:underline font-semibold shrink-0 cursor-pointer"
                data-testid="remove-msg-custom-sound-btn"
              >
                <Trash2 size={12} /> {t("notif_sound_remove_file", "Hapus File")}
              </button>
            </div>
          )}
        </div>

        {/* 2. Suara Notifikasi Umum, Tugas & Approval */}
        <div className="rounded-2xl border bg-surface2/60 p-3.5 space-y-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                <BellRing size={14} className="text-emerald-600 shrink-0" />
                <span>{t("notif_sound_sys_title", "Suara Notifikasi Tugas, Approval & Sistem")}</span>
              </p>
              <p className="text-[11px] text-sub">
                {t("notif_sound_sys_desc", "Diputar saat ada penugasan baru, Form Approval masuk, atau pengumuman workspace.")}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                playSoundPreview(cfg.notif_preset, {
                  customFileId: cfg.notif_custom_file_id,
                  volume: cfg.volume,
                })
              }
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 px-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
              data-testid="preview-sys-sound-btn"
            >
              <Play size={12} className="fill-current" /> {t("notif_sound_sys_test_btn", "Uji Suara Notifikasi")}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 min-w-0">
            <div className="flex-1 min-w-0">
              <AppSelect
                value={cfg.notif_preset || "marimba"}
                onChange={(e) => {
                  const val = e.target.value;
                  updateDraft({ notif_preset: val });
                  playSoundPreview(val, {
                    customFileId: cfg.notif_custom_file_id,
                    volume: cfg.volume,
                  });
                }}
                className="h-10 w-full min-w-0 rounded-xl border bg-surface px-3 text-xs sm:text-sm font-semibold text-ink"
                data-testid="sys-sound-preset-select"
              >
                {NOTIFICATION_SOUND_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.desc}
                  </option>
                ))}
                {cfg.notif_custom_file_id && (
                  <option value="custom">
                    🎵 {t("notif_sound_custom_prefix", "Audio Kustom:")} {cfg.notif_custom_name || t("notif_sound_custom_file_fallback", "File Audio")}
                  </option>
                )}
              </AppSelect>
            </div>

            <label className="inline-flex h-10 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-full border bg-surface hover:bg-surface2 px-3.5 text-xs font-bold text-ink cursor-pointer transition-colors shadow-2xs">
              <Upload size={14} className="text-emerald-600 shrink-0" />
              <span>{uploadingChannel === "notif" ? t("common_uploading", "Mengunggah...") : t("notif_sound_upload_btn", "Unggah Audio")}</span>
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.m4a"
                hidden
                disabled={uploadingChannel === "notif"}
                onChange={(e) => handleUploadCustomSound("notif", e)}
                data-testid="upload-sys-sound-input"
              />
            </label>
          </div>

          {cfg.notif_custom_file_id && (
            <div className="flex items-center justify-between gap-2 rounded-xl border bg-surface px-3 py-2 text-xs">
              <span className="truncate font-semibold text-ink">
                🎵 {t("notif_sound_custom_file_label", "File Audio Kustom:")} <b className="text-emerald-600">{cfg.notif_custom_name || cfg.notif_custom_file_id}</b>
              </span>
              <button
                type="button"
                onClick={() =>
                  updateDraft({
                    notif_preset: "marimba",
                    notif_custom_file_id: "",
                    notif_custom_name: "",
                  })
                }
                className="inline-flex items-center gap-1 text-rose-600 hover:underline font-semibold shrink-0 cursor-pointer"
                data-testid="remove-sys-custom-sound-btn"
              >
                <Trash2 size={12} /> {t("notif_sound_remove_file", "Hapus File")}
              </button>
            </div>
          )}
        </div>

        {/* 3. Volume Slider */}
        <div className="rounded-2xl border bg-surface2/60 p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs font-bold text-ink">
            <span>{t("notif_sound_volume_label", "Volume Suara Notifikasi")}</span>
            <span className="text-brand">{cfg.volume ?? 100}%</span>
          </div>
          <Slider
            min={10}
            max={100}
            step={5}
            value={[Number(cfg.volume) || 100]}
            onValueChange={([v]) => updateDraft({ volume: v })}
            data-testid="notif-sound-volume-slider"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <HoldToConfirmButton
            tone="warning"
            holdDurationMs={800}
            disabled={saving}
            onConfirm={handleResetDefault}
            holdLabel="Tahan..."
            title="Reset suara notifikasi ke default"
            className="btn-ghost h-9 rounded-full border px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            data-testid="reset-notif-sound-btn"
          >
            {t("common_reset_default", "Reset Default")}
          </HoldToConfirmButton>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="btn-accent h-9 rounded-full px-4 text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
            data-testid="save-notif-sound-btn"
          >
            {saving ? t("common_saving", "Menyimpan...") : t("notif_sound_save_btn", "Simpan Suara Notifikasi")}
          </button>
        </div>
      </div>
    </Card>
  );
}

function NotificationPrefs() {
  const { me, prefs, savePrefs, showTopNotif, t } = useApp();
  const n = prefs.notifications || {};
  const [testing, setTesting] = useState(false);
  const [perm, setPerm] = useState(() => getNotificationPermission());
  const [enablingSys, setEnablingSys] = useState(false);
  const standalone = isStandalonePWA();
  const inIframe = isInIframe();

  const handleEnableSystemNotif = async () => {
    setEnablingSys(true);
    try {
      const res = await enableSystemAndPushNotifications(api);
      setPerm(res.permission);
      if (res.permission === "granted") {
        await showSystemNotification(
          {
            id: `welcome_sys_${Date.now()}`,
            title: "Notifikasi Sistem aslispace Aktif!",
            body: standalone
              ? "Mode PWA siap menerima notifikasi langsung ke perangkat Anda."
              : "Notifikasi sistem perangkat berhasil diaktifkan.",
            type: "system",
          },
          { force: true }
        );
        toast.success(
          res.pushSubscribed
            ? "Notifikasi sistem & Push PWA berhasil diaktifkan!"
            : "Notifikasi sistem berhasil diaktifkan!"
        );
      } else if (res.permission === "denied") {
        toast.error("Izin notifikasi diblokir oleh browser. Buka pengaturan situs browser untuk mengizinkannya.");
      } else {
        toast.info("Izin notifikasi belum diizinkan.");
      }
    } catch {
      toast.error("Gagal meminta izin notifikasi sistem.");
    } finally {
      setEnablingSys(false);
    }
  };

  const triggerTest = async (mode) => {
    setTesting(true);
    let payload;

    // 1. Instantly render the popup via AppContext with complete actionable data
    if (mode === "access_request") {
      const demoId = `req_test_${Date.now()}`;
      payload = {
        id: `test_notif_${Date.now()}`,
        title: "Permintaan Akses Masuk Baru",
        body: "Jessica Iskandar (Marketing) mengajukan permohonan akses masuk",
        type: "access_request",
        category: "system",
        access_request: {
          id: demoId,
          name: "Jessica Iskandar",
          email: "jessica@asliri.id",
          department: "Marketing",
          job_title: "Brand Specialist",
          status: "pending"
        }
      };
    } else if (mode === "message") {
      payload = {
        id: `test_notif_${Date.now()}`,
        title: "Pesan Baru dari Budi Santoso",
        body: "Halo! Apakah dokumen spesifikasi project sudah siap di-review?",
        type: "dm",
        category: "messages",
        conversation_id: "conv_circle_user_admin1"
      };
    } else {
      payload = {
        id: `test_notif_${Date.now()}`,
        title: "Tugas Baru Ditugaskan",
        body: "Budi Santoso menugaskan 'Review Dokumen Desain' kepadamu.",
        type: "task_assigned",
        category: "tasks",
        task_id: "tsk_init_1"
      };
    }

    showTopNotif(payload);

    // 2. Also fire real System/OS Notification (works in PWA Standalone & Desktop/Mobile)
    await showSystemNotification(payload, { force: true });

    // 3. Play sound feedback immediately
    playSound(mode === "message" ? "message_notif" : "notification");

    // 4. Persist to server in background
    try {
      await api.post("/notifications/test", { mode });
    } catch (err) {
      console.warn("Server test notification warning:", err);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PWAInstallButton variant="card" />
      <Card title={t("notif_pwa_card_title", "Notifikasi Sistem & Mode PWA")} testid="pwa-system-notif-card">
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface2/60 p-3.5">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                perm === "granted"
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  : perm === "denied"
                  ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                  : "bg-brand/10 text-brand"
              }`}>
                <BellRing size={19} />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold text-ink">{t("notif_device_status_title", "Status Notifikasi Perangkat")}</p>
                  <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                    perm === "granted"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : perm === "denied"
                      ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  }`} data-testid="system-notif-perm-badge">
                    {perm === "granted"
                      ? t("notif_perm_granted", "Aktif")
                      : perm === "denied"
                      ? t("notif_perm_denied", "Diblokir Browser")
                      : perm === "unsupported"
                      ? t("notif_perm_unsupported", "Tidak Didukung")
                      : t("notif_perm_default", "Belum Diaktifkan")}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border bg-surface px-2 py-0.5 text-[10px] font-semibold text-sub whitespace-nowrap">
                    <Smartphone size={10} />
                    {standalone ? t("notif_mode_pwa", "Mode PWA") : t("notif_mode_browser", "Mode Browser")}
                  </span>
                </div>
                <p className="text-[11px] text-sub leading-relaxed">
                  {perm === "granted"
                    ? t("notif_perm_desc_granted", "Notifikasi masuk melalui Service Worker PWA sehingga tetap tampil di bar notifikasi HP/Desktop saat aplikasi diminimize atau berjalan di latar belakang.")
                    : perm === "denied"
                    ? t("notif_perm_desc_denied", "Izin notifikasi sedang diblokir di browser. Klik ikon gembok di sebelah URL lalu ubah Notifikasi menjadi Izinkan.")
                    : t("notif_perm_desc_default", "Aktifkan izin agar pesan baru, approval, dan tugas tetap muncul sebagai notifikasi sistem perangkat.")}
                </p>
              </div>
            </div>

            {perm !== "granted" && perm !== "unsupported" && (
              <button
                type="button"
                disabled={enablingSys}
                onClick={handleEnableSystemNotif}
                className="btn-accent h-9 rounded-full px-4 text-xs font-bold shadow-xs shrink-0 cursor-pointer disabled:opacity-50"
                data-testid="enable-system-notif-btn"
              >
                {enablingSys ? t("notif_enabling_btn", "Meminta Izin...") : t("notif_enable_btn", "Aktifkan Notifikasi Sistem")}
              </button>
            )}
            {perm === "granted" && (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                <CheckCircle2 size={16} /> {t("notif_connected_badge", "Terhubung")}
              </span>
            )}
          </div>

          {inIframe && perm !== "granted" && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-[11px] text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <ShieldAlert size={15} className="shrink-0 mt-0.5 text-amber-600" />
                <span>
                  {t("notif_iframe_warn", "Aplikasi sedang dibuka di mode pratinjau. Browser umumnya membatasi popup izin notifikasi dalam pratinjau—buka di tab penuh atau Mode PWA terpasang untuk mengaktifkan izin sistem.")}
                </span>
              </div>
              <a
                href={typeof window !== "undefined" ? window.location.href : "/"}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-xl bg-amber-600 hover:bg-amber-700 px-3 text-[11px] font-bold text-white shrink-0"
              >
                <ExternalLink size={12} /> {t("notif_open_full_tab", "Buka Tab Penuh")}
              </a>
            </div>
          )}

          <label className="flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-xs sm:text-sm">
            <div>
              <span className="font-semibold text-ink block">{t("notif_system_always_title", "Tampilkan notifikasi sistem meski aplikasi sedang dibuka")}</span>
              <span className="text-[11px] text-sub">{t("notif_system_always_desc", "Jika dimatikan, notifikasi sistem muncul saat jendela PWA/browser berada di latar belakang atau diminimize.")}</span>
            </div>
            <Switch
              checked={Boolean(n.system_always_in_pwa)}
              onCheckedChange={(v) => {
                savePrefs({ notifications: { ...n, system_always_in_pwa: v } });
                toast.success(v ? t("notif_system_always_on_toast", "Notifikasi sistem akan selalu tampil") : t("notif_system_always_off_toast", "Notifikasi sistem hanya tampil saat aplikasi di latar belakang"));
              }}
              data-testid="notif-pref-system-always"
            />
          </label>
        </div>
      </Card>

      {me?.role === "super_admin" && <SuperAdminNotificationSoundCard />}

      <Card title={t("notif_test_card_title", "Uji Coba Popup Notifikasi")} testid="test-notification-card">
        <p className="text-xs text-sub mb-3.5">
          {t("notif_test_card_desc", "Klik tombol di bawah ini untuk menguji popup notifikasi dalam aplikasi sekaligus notifikasi sistem perangkat.")}
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={testing}
            onClick={() => triggerTest("access_request")}
            className="flex h-10 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition-colors disabled:opacity-50"
            data-testid="test-notif-access-btn"
          >
            🔔 {t("notif_test_access_btn", "Uji Akses Masuk")}
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={() => triggerTest("message")}
            className="flex h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-white shadow-xs hover:bg-brand/90 transition-colors disabled:opacity-50"
            data-testid="test-notif-msg-btn"
          >
            💬 {t("notif_test_msg_btn", "Uji Pesan Baru")}
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={() => triggerTest("task")}
            className="flex h-10 items-center gap-1.5 rounded-full border bg-surface2 px-4 text-xs font-bold text-ink hover:bg-surface transition-colors shadow-2xs disabled:opacity-50"
            data-testid="test-notif-task-btn"
          >
            📋 {t("notif_test_task_btn", "Uji Penugasan Tugas")}
          </button>
        </div>
      </Card>

      <Card title={t("notif_prefs_card_title", "Preferensi Notifikasi")} testid="notification-prefs">
        <div className="divide-y">
          {CATS.map(([k, catKey, catDef]) => (
            <label key={k} className="flex items-center justify-between py-3 text-sm">
              {t(catKey, catDef)}
              <Switch
                checked={n[k] !== false}
                onCheckedChange={(v) => {
                  savePrefs({ notifications: { ...n, [k]: v } });
                  toast.success(t("notif_prefs_updated_toast", "Preferensi notifikasi diperbarui"));
                }}
                data-testid={`notif-pref-${k}`}
              />
            </label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t pt-3">
          <p className="text-xs text-sub">{t("notif_prefs_mute_hint", "Senyapkan notifikasi grup tertentu langsung dari panel detail obrolan.")}</p>
          <button
            type="button"
            onClick={() => {
              savePrefs({ notifications: n });
              toast.success(t("notif_prefs_saved_toast", "Preferensi notifikasi berhasil disimpan!"));
            }}
            className="btn-accent h-9 px-4 text-xs font-semibold ml-auto"
            data-testid="save-notif-prefs-btn"
          >
            {t("notif_prefs_save_btn", "Simpan Preferensi")}
          </button>
        </div>
      </Card>
    </div>
  );
}

export default function Settings() {
  const { me, isAdmin, isManager, t } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_settings_wide_layout");
  const isSuperAdmin = me?.role === "super_admin";
  const canEditTaskStatuses = isSuperAdmin || Boolean(String(me?.department || "").trim());
  const canAccessWorkspaceSettings = isAdmin || isManager || canEditTaskStatuses;

  const tabs = useMemo(
    () => [
      ...(isSuperAdmin ? [["billing", t("settings_tab_billing", "Langganan & Kuota")]] : []),
      ["profile", t("settings_tab_profile", "Profil & Keamanan")],
      ["notifications", t("settings_tab_notifications", "Notifikasi & PWA")],
      ["appearance", t("settings_tab_appearance", "Tema & Tampilan")],
      ...(canAccessWorkspaceSettings ? [["workspace", t("settings_tab_workspace", "Pengaturan Workspace")]] : []),
      ...(isAdmin
        ? [
            ["admin", t("settings_tab_admin", "Ringkasan Admin")],
            ["access", t("settings_tab_access", "Tim, Divisi & Akses")],
            ["features", t("settings_tab_features", "Akses Fitur Khusus")],
            ["backup", t("settings_tab_backup", "Backup & Restore")],
          ]
        : []),
      ...(isSuperAdmin ? [["marketplace", t("settings_tab_marketplace", "Marketplace Employee")]] : []),
      ["background", t("settings_tab_background", "Latar Dashboard")],
      ...(isAdmin
        ? [
            ["fields", t("settings_tab_fields", "Kolom Profil")],
            ["stickers", t("settings_tab_stickers", "Stiker Tim")],
          ]
        : []),
    ],
    [isAdmin, isSuperAdmin, canAccessWorkspaceSettings, t]
  );

  const validTabKeys = useMemo(() => new Set(tabs.map(([k]) => k)), [tabs]);
  const defaultTab = isSuperAdmin ? "billing" : "profile";
  const rawTabParam = searchParams.get("tab");

  const tab = useMemo(() => {
    const param = String(rawTabParam || "").trim();
    if (!param) return defaultTab;
    if (param === "boards" || param === "labels" || param === "statuses") {
      return validTabKeys.has("workspace") ? "workspace" : defaultTab;
    }
    return validTabKeys.has(param) ? param : defaultTab;
  }, [rawTabParam, validTabKeys, defaultTab]);

  const navRef = useRef(null);

  const handleSelectTab = useCallback(
    (nextKey) => {
      if (!validTabKeys.has(nextKey) || nextKey === tab) return;
      const scrollEl = document.querySelector('[data-scroll-container="workspace"]');
      if (scrollEl && scrollEl.scrollTop > 120) {
        scrollEl.scrollTo({ top: 0, behavior: "instant" });
      }
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("tab", nextKey);
      setSearchParams(nextParams, { replace: true });
    },
    [validTabKeys, tab, searchParams, setSearchParams]
  );

  // Keep selected mobile tab pill comfortably visible inside horizontal nav without disturbing page scroll
  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl || navEl.scrollWidth <= navEl.clientWidth + 4) return;
    const activeBtn = navEl.querySelector(`[data-testid="settings-tab-${tab}"]`);
    if (!activeBtn) return;
    const navRect = navEl.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    if (btnRect.left < navRect.left + 8 || btnRect.right > navRect.right - 8) {
      activeBtn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  }, [tab]);

  const isTopAdmin = me?.role === "super_admin" || me?.role === "workspace_admin";

  const warmSettingsTab = useCallback(
    (tabKey) => {
      if (tabKey === "billing" && isSuperAdmin) prefetchBillingOverview();
      else if (tabKey === "backup" && isAdmin) prefetchBackupSummary();
      else if ((tabKey === "access" || tabKey === "features") && isAdmin) prefetchAdminAccessData(isTopAdmin);
      else if (tabKey === "admin" && isAdmin) prefetchAdminOverviewData();
    },
    [isAdmin, isSuperAdmin, isTopAdmin]
  );

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10"
      data-testid="settings-page"
    >
      <PageHeader
        icon={Cog}
        title={t("settings_title", "Pengaturan")}
        subtitle={t("settings_subtitle", "Sesuaikan tampilan aslispace dan kelola workspace Anda.")}
        actions={<ExpandWidthButton wideLayout={wideLayout} onToggle={toggleWideLayout} />}
      />
      <div className="flex w-full min-w-0 flex-col gap-4 sm:gap-6 lg:flex-row">
        <nav
          ref={navRef}
          className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1 lg:w-56 lg:shrink-0 lg:flex-col lg:pb-0 lg:sticky lg:top-6 lg:self-start"
        >
          {tabs.map(([k, l]) => {
            const active = tab === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => handleSelectTab(k)}
                onMouseEnter={() => warmSettingsTab(k)}
                onPointerDown={() => warmSettingsTab(k)}
                onFocus={() => warmSettingsTab(k)}
                className={`flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-left text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? "border-brand bg-brand text-white shadow-xs lg:border-border lg:bg-surface lg:text-ink"
                    : "border-border/70 bg-surface text-sub hover:bg-surface2 hover:text-ink lg:border-transparent lg:bg-transparent"
                }`}
                data-testid={`settings-tab-${k}`}
              >
                {l}
              </button>
            );
          })}
        </nav>
        <div
          key={tab}
          data-tab-panel
          className="min-w-0 flex-1 min-h-[420px] [overflow-anchor:none] animate-tab-in"
        >
          {tab === "billing" && isSuperAdmin && <BillingPanel />}
          {tab === "profile" && <UserProfileSettings />}
          {tab === "appearance" && <Appearance />}
          {tab === "background" && <Card title={t("settings_tab_background", "Latar Dashboard")} testid="background-card"><BackgroundEditor /></Card>}
          {tab === "notifications" && <NotificationPrefs />}
          {tab === "admin" && isAdmin && <AdminOverview />}
          {tab === "access" && isAdmin && <PeopleAccess />}
          {tab === "features" && isAdmin && <FeatureAccessAdmin />}
          {tab === "workspace" && canAccessWorkspaceSettings && (
            <div className="space-y-5">
              {isSuperAdmin && (
                <Card title={t("settings_sidebar_order_card", "Urutan Menu Sidebar")} testid="sidebar-order-settings-card">
                  <SidebarOrderListEditor />
                </Card>
              )}
              {isAdmin && <AssistantBranding />}
              {isAdmin && <WeeklyReportCard />}
              {isAdmin && <DivisionsAdmin />}
              {(isAdmin || isManager) && <BoardsNameAdmin />}
              {(isAdmin || isManager) && <LabelsAdmin />}
              {canEditTaskStatuses && <StatusesAdmin />}
              {isAdmin && <ItemTypesAdmin />}
            </div>
          )}
          {tab === "backup" && isAdmin && <BackupRestorePanel />}
          {tab === "marketplace" && isSuperAdmin && <MarketplaceSettingsCard />}
          {tab === "fields" && isAdmin && <ProfileFieldsAdmin />}
          {tab === "stickers" && isAdmin && <StickersAdmin />}
        </div>
      </div>
    </div>
  );
}

