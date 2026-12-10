import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Globe, Link2, Lock, ShieldCheck, Upload, Image as ImageIcon, ArrowRight, Layers } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { Switch } from "./ui/switch";
import { useApp } from "../context/AppContext";
import { api, errMsg, fileUrl, compressImageForUpload } from "../lib/api";
import { slugifyWorkspaceName } from "../lib/roomContext";
import { preloadRoute } from "../lib/routePreload";

const DEFAULT_LOGO = "/assets/aistudio/657343220_18309991366279811_6828424809008890253_n_c00cf220.png";
const DEFAULT_LOGIN_IMG = "/assets/aistudio/SIGN_DEPAN_2_86dd649d.jpg";

export default function CreateRoomModal({ open, onOpenChange, prefillGoogle = null, lockGoogleEmail = false, onCreated }) {
  const navigate = useNavigate();
  const { enterRoomSession, platformNotices, t: tr } = useApp();

  const [workspaceName, setWorkspaceName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [tagline, setTagline] = useState("Enterprise Collaboration & Management");
  const [description, setDescription] = useState("");
  const [orgLevels, setOrgLevels] = useState("Executive, Division, Department, Team");
  const [divisions, setDivisions] = useState("");
  const [customDomain, setCustomDomain] = useState("");
  const [allowedDomains, setAllowedDomains] = useState("");
  const [autoJoinDomain, setAutoJoinDomain] = useState(true);
  const [requireApproval, setRequireApproval] = useState(true);
  const [superAdminName, setSuperAdminName] = useState("");
  const [superAdminEmail, setSuperAdminEmail] = useState("");

  const [logoFileId, setLogoFileId] = useState("");
  const [loginImageFileId, setLoginImageFileId] = useState("");
  const [uploadingSlot, setUploadingSlot] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    preloadRoute("/setup");
    if (prefillGoogle) {
      if (prefillGoogle.name && (!superAdminName || lockGoogleEmail)) setSuperAdminName(prefillGoogle.name);
      if (prefillGoogle.email) setSuperAdminEmail(prefillGoogle.email);
      const emailDomain = String(prefillGoogle.email || "").split("@")[1] || "";
      if (emailDomain && !["gmail.com", "googlemail.com"].includes(emailDomain.toLowerCase()) && !allowedDomains) {
        setAllowedDomains(emailDomain.toLowerCase());
      }
    }
  }, [open, prefillGoogle, lockGoogleEmail]);

  const handleWorkspaceNameChange = (val) => {
    setWorkspaceName(val);
    if (!slugEditedManually) {
      setSlug(val.trim() ? slugifyWorkspaceName(val) : "");
    }
  };

  const handleUploadBranding = async (slot, e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (
      file.type === "image/svg+xml" ||
      /\.svg$/i.test(file.name || "") ||
      (!file.type.startsWith("image/") && !/\.(png|jpg|jpeg|webp|gif|avif|ico)$/i.test(file.name || ""))
    ) {
      toast.error(tr("admin_room_err_img_type", "Pilih file gambar raster (PNG, JPG, WebP, GIF, AVIF, atau ICO)."));
      return;
    }
    setUploadingSlot(slot);
    try {
      const prepared =
        slot === "login"
          ? await compressImageForUpload(file, {
              maxDim: 2880,
              quality: 0.93,
              minBytesToCompress: 600 * 1024,
              preservePngThresholdBytes: 2 * 1024 * 1024,
            })
          : slot === "logo"
          ? await compressImageForUpload(file, {
              maxDim: 1024,
              quality: 0.92,
              minBytesToCompress: 200 * 1024,
              preservePngThresholdBytes: 512 * 1024,
            })
          : file;
      const fd = new FormData();
      fd.append("file", prepared);
      const headers = prefillGoogle?.idToken ? { "x-firebase-id-token": prefillGoogle.idToken } : undefined;
      const { data } = await api.post("/saas/upload-branding", fd, headers ? { headers } : undefined);
      if (data?.id) {
        if (slot === "logo") setLogoFileId(data.id);
        if (slot === "login") setLoginImageFileId(data.id);
        toast.success(tr("admin_room_toast_branding_uploaded", "Aset branding berhasil diunggah!"));
      }
    } catch (err) {
      toast.error(errMsg(err, tr("admin_room_err_branding_upload", "Gagal mengunggah aset branding")));
    } finally {
      setUploadingSlot("");
    }
  };

  const resetDefaults = () => {
    setTagline("Enterprise Collaboration & Management");
    setOrgLevels("Executive, Division, Department, Team");
    setDivisions("");
    setLogoFileId("");
    setLoginImageFileId("");
    toast.info(tr("admin_room_toast_reset_defaults", "Pengaturan awal room dikembalikan ke kondisi kosong & bersih."));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!workspaceName.trim()) {
      return toast.error(tr("admin_room_err_name_required", "Nama Workspace wajib diisi."));
    }
    const cleanSlug = slugifyWorkspaceName(slug || workspaceName);
    if (!cleanSlug) {
      return toast.error(tr("admin_room_err_slug_invalid", "Slug URL Workspace tidak valid."));
    }
    if (!superAdminName.trim()) {
      return toast.error(tr("admin_room_err_admin_name_required", "Nama Lengkap Super Admin wajib diisi."));
    }
    const cleanEmail = superAdminEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return toast.error(tr("admin_room_err_admin_email_invalid", "Email Google Super Admin yang valid wajib diisi."));
    }

    setBusy(true);
    try {
      const { data } = await api.post("/saas/rooms", {
        workspace_name: workspaceName.trim(),
        slug: cleanSlug,
        tagline: tagline.trim() || "Enterprise Collaboration & Management",
        description: description.trim(),
        org_levels: orgLevels.split(",").map((s) => s.trim()).filter(Boolean),
        divisions: divisions.split(",").map((s) => s.trim()).filter(Boolean),
        logo_file_id: logoFileId || null,
        login_image_file_id: loginImageFileId || null,
        custom_domain: customDomain.trim().toLowerCase(),
        allowed_domains: allowedDomains.split(",").map((d) => d.trim().replace(/^@/, "").toLowerCase()).filter(Boolean),
        auto_join_domain: autoJoinDomain,
        require_approval: requireApproval,
        super_admin_name: superAdminName.trim(),
        super_admin_email: cleanEmail,
        super_admin_picture: prefillGoogle?.picture || "",
        idToken: prefillGoogle?.idToken || "",
      });

      enterRoomSession(data.slug, data);
      toast.success(`${tr("admin_room_toast_created_prefix", "Room")} "${workspaceName.trim()}" ${tr("admin_room_toast_created_suffix", "berhasil dibuat! Lanjutkan penyesuaian awal workspace.")}`);
      onOpenChange(false);
      if (onCreated) {
        onCreated(data);
      } else {
        navigate(`/w/${data.slug}/setup`, { replace: true });
      }
    } catch (err) {
      toast.error(errMsg(err, tr("admin_room_err_create", "Gagal membuat room workspace baru")));
    } finally {
      setBusy(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "https://aslispace.app";
  const previewSlug = slugifyWorkspaceName(slug || workspaceName || "workspace-baru");
  const logoSrc = logoFileId ? fileUrl(logoFileId) : DEFAULT_LOGO;
  const faviconSrc = platformNotices?.login_branding?.favicon_url || DEFAULT_LOGO;
  const loginImgSrc = loginImageFileId ? `/api/public/login-image/${loginImageFileId}` : DEFAULT_LOGIN_IMG;

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent
        className="max-w-3xl max-h-[92dvh] overflow-y-auto scroll-thin p-5 sm:p-7 rounded-[28px] bg-surface border border-border shadow-2xl font-sans"
        data-testid="create-room-modal"
      >
        <DialogHeader className="text-left pb-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-brand mt-0.5">
              <Layers size={20} />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-lg sm:text-xl font-extrabold tracking-tight text-ink">
                {tr("admin_room_dialog_title", "Buat Room Workspace Baru")}
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-[13px] text-sub mt-0.5 leading-relaxed">
                {tr("admin_room_dialog_desc", "Setiap room memiliki database, file unggahan, kode undangan, domain khusus, dan autentikasi Google terpisah.")}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 mt-1">
          {/* SECTION 1: 1. Identitas & Branding Workspace */}
          <section className="rounded-3xl border border-border bg-surface p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
                <Building2 size={16} className="text-brand shrink-0" />
                <span>{tr("admin_room_sec1_title", "1. Identitas & Branding Workspace")}</span>
              </div>
              <button
                type="button"
                onClick={resetDefaults}
                className="text-xs font-bold text-brand hover:underline cursor-pointer"
              >
                {tr("admin_room_reset_identity_btn", "Sama seperti Identitas Workspace")}
              </button>
            </div>

            {/* 3 Upload Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Logo Workspace */}
              <div className="rounded-2xl border border-border bg-surface2/40 p-3 flex flex-col justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src={logoSrc}
                    alt={tr("admin_room_logo_title", "Logo Workspace")}
                    className="h-11 w-11 rounded-full object-cover border border-border shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-ink leading-tight">{tr("admin_room_logo_title", "Logo Workspace")}</p>
                    <p className="text-[11px] text-sub leading-snug mt-0.5">{tr("admin_room_logo_sub", "Header sidebar & room")}</p>
                  </div>
                </div>
                <label className="btn-accent h-9 w-full rounded-full text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs">
                  <Upload size={13} />
                  <span>{uploadingSlot === "logo" ? tr("common_uploading", "Mengunggah...") : tr("admin_room_upload_logo", "Unggah Logo")}</span>
                  <input type="file" accept="image/*" hidden onChange={(e) => handleUploadBranding("logo", e)} />
                </label>
              </div>

              {/* Icon Website (Global Platform - Locked to Superpower Admin) */}
              <div className="rounded-2xl border border-border bg-surface2/40 p-3 flex flex-col justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-11 w-11 rounded-2xl border border-border bg-surface flex items-center justify-center p-1.5 shrink-0">
                    <img src={faviconSrc} alt={tr("admin_room_icon_title", "Icon Website")} className="h-8 w-8 rounded-lg object-contain" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-ink leading-tight">{tr("admin_room_icon_title", "Icon Browser")}</p>
                    <p className="text-[11px] text-sub leading-snug mt-0.5">{tr("admin_room_icon_sub", "Global Platform Console")}</p>
                  </div>
                </div>
                <div className="h-9 w-full rounded-full border border-amber-200 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/40 text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center justify-center gap-1.5 px-3">
                  <Lock size={12} />
                  <span>{tr("admin_room_icon_locked", "Diatur Superpower Admin")}</span>
                </div>
              </div>

              {/* Gambar Login */}
              <div className="rounded-2xl border border-border bg-surface2/40 p-3 flex flex-col justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src={loginImgSrc}
                    alt={tr("admin_room_login_img_title", "Gambar Login")}
                    onError={(e) => { e.currentTarget.src = DEFAULT_LOGIN_IMG; }}
                    className="h-11 w-14 rounded-xl object-cover border border-border shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-ink leading-tight">{tr("admin_room_login_img_title", "Gambar Login")}</p>
                    <p className="text-[11px] text-sub leading-snug mt-0.5">{tr("admin_room_login_img_sub", "Banner sisi kiri masuk")}</p>
                  </div>
                </div>
                <label className="btn-accent h-9 w-full rounded-full text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs">
                  <ImageIcon size={13} />
                  <span>{uploadingSlot === "login" ? tr("common_uploading", "Mengunggah...") : tr("admin_room_upload_photo", "Unggah Foto")}</span>
                  <input type="file" accept="image/*" hidden onChange={(e) => handleUploadBranding("login", e)} />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-sub">{tr("admin_room_app_name_label", "Sub-identitas Sidebar *")}</label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sub">
                    <Lock size={11} /> {tr("admin_room_locked_badge", "Terkunci")}
                  </span>
                </div>
                <input
                  value="@aslispace"
                  readOnly
                  className="h-11 w-full rounded-full border border-border bg-surface2/70 px-4 text-xs sm:text-sm font-extrabold text-ink outline-none cursor-not-allowed"
                  data-testid="create-room-app-name"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub">{tr("admin_room_ws_name_label", "Nama Workspace *")}</label>
                <input
                  required
                  value={workspaceName}
                  onChange={(e) => handleWorkspaceNameChange(e.target.value)}
                  placeholder={tr("admin_room_ws_name_ph", "Contoh: PT Acme Nusantara")}
                  className="h-11 w-full rounded-full border border-border bg-surface px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand"
                  data-testid="create-room-workspace-name"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub">{tr("admin_room_tagline_label", "Tagline")}</label>
                <input
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Enterprise Collaboration & Management"
                  className="h-11 w-full rounded-full border border-border bg-surface px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub">{tr("admin_room_desc_label", "Deskripsi")}</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tr("admin_room_desc_ph", "Portal kolaborasi resmi perusahaan")}
                  className="h-11 w-full rounded-full border border-border bg-surface px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub">{tr("admin_room_org_levels_label", "Level Organisasi")}</label>
                <input
                  value={orgLevels}
                  onChange={(e) => setOrgLevels(e.target.value)}
                  placeholder="Executive, Division, Department, Team"
                  className="h-11 w-full rounded-full border border-border bg-surface px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub">{tr("admin_room_divisions_label", "Divisi Awal (opsional, kosongkan untuk mulai kosong)")}</label>
                <input
                  value={divisions}
                  onChange={(e) => setDivisions(e.target.value)}
                  placeholder={tr("admin_room_divisions_ph", "Kosongkan untuk bangun struktur organisasi dari awal")}
                  className="h-11 w-full rounded-full border border-border bg-surface px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand"
                />
              </div>
            </div>
          </section>

          {/* SECTION 2: 2. Subdomain, Domain Khusus & Kebijakan Akses */}
          <section className="rounded-3xl border border-border bg-surface p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
              <Globe size={16} className="text-brand shrink-0" />
              <span>{tr("admin_room_sec2_title", "2. Subdomain, Domain Khusus & Kebijakan Akses")}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub">{tr("admin_room_slug_label", "Slug URL Workspace *")}</label>
                <div className="flex h-11 w-full items-center overflow-hidden rounded-full border border-border bg-surface focus-within:border-brand">
                  <span className="flex h-full items-center border-r border-border bg-surface2/80 px-3.5 text-xs font-semibold text-sub shrink-0">
                    /w/
                  </span>
                  <input
                    value={slug}
                    onChange={(e) => {
                      setSlugEditedManually(true);
                      setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
                    }}
                    placeholder={tr("admin_room_slug_ph", "nama-perusahaan")}
                    className="h-full w-full bg-transparent px-3 text-xs sm:text-sm text-ink outline-none !border-0 !rounded-none"
                    data-testid="create-room-slug"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub leading-snug">
                  {tr("admin_room_custom_domain_label", "Domain Khusus (Custom Domain / CNAME Opsional)")}
                </label>
                <input
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder={tr("admin_room_custom_domain_ph", "mis. portal.perusahaananda.co.id")}
                  className="h-11 w-full rounded-full border border-border bg-surface px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface2/40 px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-sub">
                <Link2 size={13} className="text-brand shrink-0" />
                <span>{tr("admin_room_portal_addr_label", "Alamat Portal Room:")}</span>
              </p>
              <p className="mt-1 text-xs sm:text-sm font-extrabold text-ink break-all">
                {origin}/w/{previewSlug}
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-sub">
                {tr("admin_room_allowed_domains_label", "Domain Email Perusahaan yang Diizinkan (pisahkan koma, opsional)")}
              </label>
              <input
                value={allowedDomains}
                onChange={(e) => setAllowedDomains(e.target.value)}
                placeholder={tr("admin_room_allowed_domains_ph", "mis. acmecorp.co.id, acme.id")}
                className="h-11 w-full rounded-full border border-border bg-surface px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-ink">{tr("admin_room_autojoin_title", "Auto-join domain email")}</p>
                  <p className="text-[11px] text-sub mt-0.5">{tr("admin_room_autojoin_desc", "Karyawan berdomain sama langsung aktif")}</p>
                </div>
                <Switch checked={autoJoinDomain} onCheckedChange={setAutoJoinDomain} />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-ink">{tr("admin_room_approval_title", "Approval Admin domain luar")}</p>
                  <p className="text-[11px] text-sub mt-0.5">{tr("admin_room_approval_desc", "Akun eksternal perlu approval admin")}</p>
                </div>
                <Switch checked={requireApproval} onCheckedChange={setRequireApproval} />
              </label>
            </div>
          </section>

          {/* SECTION 3: 3. Akun Google Super Admin Room */}
          <section className="rounded-3xl border border-border bg-surface p-4 sm:p-5 space-y-3.5">
            <div>
              <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
                <ShieldCheck size={16} className="text-brand shrink-0" />
                <span>{tr("admin_room_sec3_title", "3. Akun Google Super Admin Room")}</span>
              </div>
              <p className="text-xs text-sub mt-1 leading-relaxed">
                {tr("admin_room_sec3_desc", "Super Admin masuk menggunakan akun Google di bawah ini (tanpa password terpisah). Data room terisolasi penuh dari room lain.")}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub">{tr("admin_room_admin_name_label", "Nama Lengkap Super Admin *")}</label>
                <input
                  required
                  value={superAdminName}
                  onChange={(e) => setSuperAdminName(e.target.value)}
                  placeholder={tr("admin_room_admin_name_ph", "Contoh: Budi Santoso")}
                  className="h-11 w-full rounded-full border border-border bg-surface px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand"
                  data-testid="create-room-admin-name"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-sub">{tr("admin_room_admin_email_label", "Email Google Super Admin *")}</label>
                <input
                  required
                  type="email"
                  readOnly={Boolean(lockGoogleEmail && prefillGoogle?.email)}
                  value={superAdminEmail}
                  onChange={(e) => {
                    if (lockGoogleEmail && prefillGoogle?.email) return;
                    setSuperAdminEmail(e.target.value);
                  }}
                  placeholder={tr("admin_room_admin_email_ph", "admin@perusahaananda.co.id")}
                  className={`h-11 w-full rounded-full border border-border px-4 text-xs sm:text-sm text-ink outline-none focus:border-brand ${
                    lockGoogleEmail && prefillGoogle?.email ? "bg-surface2/70 text-sub cursor-not-allowed" : "bg-surface"
                  }`}
                  data-testid="create-room-admin-email"
                />
                {lockGoogleEmail && prefillGoogle?.email && (
                  <p className="mt-1 text-[11px] text-sub">
                    {tr("admin_room_google_bound_hint", "Terikat ke akun Google yang sedang login (1 akun untuk 1 workspace).")}
                  </p>
                )}
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpenChange(false)}
              className="h-11 rounded-full border border-border bg-surface px-6 text-xs sm:text-sm font-bold text-ink hover:bg-surface2 transition-colors cursor-pointer"
            >
              {tr("common_cancel", "Batal")}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-accent h-11 rounded-full px-6 text-xs sm:text-sm font-extrabold shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              data-testid="create-room-submit-btn"
            >
              <span>{busy ? tr("admin_room_creating_btn", "Membuat Room...") : tr("admin_room_submit_btn", "Buat Room & Lanjut Setup")}</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
