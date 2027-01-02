import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Copy,
  Globe,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, fileUrl, errMsg } from "../../../lib/api";
import { AppSelect } from "../../../components/ui/select";
import HoldToConfirmButton from "../../../components/ui/HoldToConfirmButton";
import {
  type StudioCollaborator,
  type StudioCollaboratorRole,
  type StudioMemberOption,
  type StudioRole,
  type StudioShareSettings,
} from "../studioTypes";

export interface StudioShareModalProps {
  open: boolean;
  projectId: string | null;
  projectName: string;
  onClose: () => void;
  onUpdated?: (payload: {
    collaborators: StudioCollaborator[];
    share_settings: StudioShareSettings;
  }) => void;
}

const ROLE_LABELS: Record<StudioRole, string> = {
  owner: "Pemilik",
  editor: "Editor",
  commenter: "Komentator",
  viewer: "Hanya Lihat",
};

const ROLE_DESC: Record<StudioCollaboratorRole, string> = {
  editor: "Dapat mengedit kanvas & berkomentar",
  commenter: "Dapat melihat & memberi komentar",
  viewer: "Hanya dapat melihat desain",
};

const INVITE_ROLE_OPTIONS: Array<{ value: StudioCollaboratorRole; label: string }> = [
  { value: "editor", label: "Editor" },
  { value: "commenter", label: "Komentator" },
  { value: "viewer", label: "Hanya Lihat" },
];

const LINK_ROLE_OPTIONS: Array<{ value: StudioCollaboratorRole; label: string }> = [
  { value: "viewer", label: "Hanya Lihat" },
  { value: "commenter", label: "Komentator" },
  { value: "editor", label: "Editor" },
];

function AvatarChip({
  name,
  avatarUrl,
  size = 32,
}: {
  name?: string;
  avatarUrl?: string | null;
  size?: number;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);
  const initial = (name || "U").trim().charAt(0).toUpperCase();
  const resolved = avatarUrl ? fileUrl(avatarUrl) : "";
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-brand/10 font-bold text-brand select-none"
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.4)) }}
    >
      {resolved && !imgFailed ? (
        <img
          src={resolved}
          alt={name || ""}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        initial
      )}
    </div>
  );
}

export default function StudioShareModal({
  open,
  projectId,
  projectName,
  onClose,
  onUpdated,
}: StudioShareModalProps) {
  const [loading, setLoading] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [ownerInfo, setOwnerInfo] = useState<{
    user_id: string;
    name: string;
    email: string;
    avatar_url?: string | null;
  } | null>(null);
  const [collaborators, setCollaborators] = useState<StudioCollaborator[]>([]);
  const [shareSettings, setShareSettings] = useState<StudioShareSettings>({
    visibility: "private",
    allow_comments: true,
    link_enabled: false,
    link_role: "viewer",
    share_token: "",
  });

  const [members, setMembers] = useState<StudioMemberOption[]>([]);
  const [search, setSearch] = useState("");
  const [inviteRole, setInviteRole] = useState<StudioCollaboratorRole>("editor");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyLink, setBusyLink] = useState(false);
  const [copied, setCopied] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const lastTargetRef = useRef<{ id: string; name: string } | null>(null);
  if (open && projectId) {
    lastTargetRef.current = { id: projectId, name: projectName };
  }
  const activeProjectId = open && projectId ? projectId : lastTargetRef.current?.id || null;
  const activeProjectName = open && projectId ? projectName : lastTargetRef.current?.name || "";

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (
          e.defaultPrevented ||
          document.querySelector('[data-radix-popper-content-wrapper] [role="listbox"]')
        ) {
          return;
        }
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const loadedProjectIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !projectId) return;
    let cancelled = false;
    const isSameProject = loadedProjectIdRef.current === projectId;
    if (!isSameProject) setLoading(true);
    setSearch("");
    setCopied(false);

    Promise.all([
      api.get(`/asli-studio/projects/${projectId}/share`),
      api.get("/asli-studio/members"),
    ])
      .then(([shareRes, membersRes]) => {
        if (cancelled) return;
        loadedProjectIdRef.current = projectId;
        const sd = shareRes.data || {};
        setIsOwner(Boolean(sd.is_owner));
        setOwnerInfo(sd.owner || null);
        setCollaborators(Array.isArray(sd.collaborators) ? sd.collaborators : []);
        if (sd.share_settings) setShareSettings(sd.share_settings);
        setMembers(Array.isArray(membersRes.data?.members) ? membersRes.data.members : []);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(errMsg(err, "Gagal memuat pengaturan berbagi."));
          onCloseRef.current();
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, projectId]);

  const collaboratorIds = useMemo(
    () => new Set(collaborators.map((c) => c.user_id)),
    [collaborators]
  );

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members
      .filter((m) => m.user_id !== ownerInfo?.user_id && !collaboratorIds.has(m.user_id))
      .filter((m) => {
        if (!q) return true;
        return `${m.name} ${m.email} ${m.department || ""}`.toLowerCase().includes(q);
      })
      .slice(0, q ? 8 : 5);
  }, [members, search, ownerInfo?.user_id, collaboratorIds]);

  const shareUrl = useMemo(() => {
    if (!projectId || !shareSettings.share_token) return "";
    const url = new URL(window.location.href);
    url.searchParams.set("studio_project", projectId);
    url.searchParams.set("share_token", shareSettings.share_token);
    return url.toString();
  }, [projectId, shareSettings.share_token]);

  const emitUpdate = (nextCollabs: StudioCollaborator[], nextSettings: StudioShareSettings) => {
    onUpdated?.({ collaborators: nextCollabs, share_settings: nextSettings });
  };

  const handleInvite = async (member: StudioMemberOption) => {
    if (!projectId || !isOwner) return;
    setBusyUserId(member.user_id);
    try {
      const { data } = await api.post(`/asli-studio/projects/${projectId}/collaborators`, {
        user_id: member.user_id,
        role: inviteRole,
      });
      const next = Array.isArray(data?.collaborators) ? data.collaborators : [];
      setCollaborators(next);
      setSearch("");
      emitUpdate(next, shareSettings);
      toast.success(`${member.name} diundang sebagai ${ROLE_LABELS[inviteRole]}`);
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengundang kolaborator."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRoleChange = async (userId: string, role: StudioCollaboratorRole) => {
    if (!projectId || !isOwner) return;
    setBusyUserId(userId);
    try {
      const { data } = await api.patch(`/asli-studio/projects/${projectId}/collaborators/${userId}`, {
        role,
      });
      const next = Array.isArray(data?.collaborators) ? data.collaborators : [];
      setCollaborators(next);
      emitUpdate(next, shareSettings);
      toast.success(`Peran diperbarui ke ${ROLE_LABELS[role]}`);
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengubah peran."));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemove = async (collab: StudioCollaborator) => {
    if (!projectId || !isOwner) return;
    setBusyUserId(collab.user_id);
    try {
      const { data } = await api.delete(
        `/asli-studio/projects/${projectId}/collaborators/${collab.user_id}`
      );
      const next = Array.isArray(data?.collaborators) ? data.collaborators : [];
      setCollaborators(next);
      emitUpdate(next, shareSettings);
      toast.success(`Akses ${collab.name || "kolaborator"} dicabut`);
    } catch (err) {
      toast.error(errMsg(err, "Gagal mencabut akses."));
    } finally {
      setBusyUserId(null);
    }
  };

  const updateShareLink = async (patch: {
    link_enabled?: boolean;
    link_role?: StudioCollaboratorRole;
    allow_comments?: boolean;
    regenerate_token?: boolean;
  }) => {
    if (!projectId || !isOwner) return;
    setBusyLink(true);
    try {
      const { data } = await api.patch(`/asli-studio/projects/${projectId}/share-link`, patch);
      if (data?.share_settings) {
        setShareSettings(data.share_settings);
        emitUpdate(collaborators, data.share_settings);
        if (patch.regenerate_token) {
          toast.success("Token tautan diperbarui. Tautan lama tidak lagi berlaku.");
        } else if (patch.link_enabled === true) {
          toast.success("Tautan privat diaktifkan");
        } else if (patch.link_enabled === false) {
          toast.success("Tautan privat dinonaktifkan");
        }
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal memperbarui tautan berbagi."));
    } finally {
      setBusyLink(false);
    }
  };

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Tautan berbagi disalin");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Gagal menyalin tautan");
    }
  };

  const isVisible = Boolean(open && projectId);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="studio-share-backdrop"
          role="dialog"
          aria-modal="true"
          data-motion-dialog="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
          exit={{
            opacity: 0,
            pointerEvents: "none",
            transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] },
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/48 p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            key="studio-share-card"
            initial={{ opacity: 0, y: 8, scale: 0.972 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { duration: 0.21, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              y: 4,
              scale: 0.976,
              transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] },
            }}
            className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-surface text-ink shadow-2xl will-change-transform"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Users size={16} className="shrink-0 text-brand" />
                  <h3 className="truncate text-sm font-bold text-ink">Bagikan "{activeProjectName}"</h3>
                </div>
                <p className="mt-1 flex items-start gap-1.5 text-[11px] leading-snug text-sub">
                  <Lock size={11} className="mt-[2px] shrink-0" />
                  <span>Desain bersifat privat — hanya pembuat dan akun yang diundang yang bisa mengakses.</span>
                </p>
              </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-[260px] flex-1 space-y-5 overflow-y-auto px-5 py-4 text-xs">
          {loading ? (
            <div className="flex min-h-[220px] items-center justify-center gap-2 text-sub">
              <Loader2 size={16} className="animate-spin" />
              <span>Memuat pengaturan akses...</span>
            </div>
          ) : (
            <>
              {/* Invite workspace member */}
              {isOwner && (
                <div className="space-y-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-sub">
                    Undang Anggota Workspace
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search
                        size={14}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub"
                      />
                      <input
                        ref={searchRef}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari nama atau email anggota..."
                        className="h-9 w-full rounded-xl border border-border bg-surface2/60 pl-9 pr-3 text-xs text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <AppSelect
                      value={inviteRole}
                      onValueChange={(val) => setInviteRole(val as StudioCollaboratorRole)}
                      options={INVITE_ROLE_OPTIONS}
                      align="end"
                      aria-label="Peran undangan"
                      className="h-9 w-[136px] shrink-0 px-3 text-xs sm:text-xs"
                      contentClassName="min-w-[152px]"
                    />
                  </div>

                  {suggestions.length > 0 && (
                    <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-surface2/35">
                      {suggestions.map((m) => (
                        <div
                          key={m.user_id}
                          className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-surface2/70"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <AvatarChip name={m.name} avatarUrl={m.avatar_url} size={28} />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-ink">{m.name}</div>
                              <div className="truncate text-[10.5px] text-sub">{m.email}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyUserId === m.user_id}
                            onClick={() => handleInvite(m)}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand/90 disabled:opacity-50 cursor-pointer"
                          >
                            {busyUserId === m.user_id ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <UserPlus size={11} />
                            )}
                            <span>Undang</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-[10.5px] text-sub">{ROLE_DESC[inviteRole]}</p>
                </div>
              )}

              {/* People with access */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sub">
                  Orang dengan Akses ({1 + collaborators.length})
                </div>
                <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-surface">
                  {/* Owner */}
                  {ownerInfo && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <AvatarChip name={ownerInfo.name} avatarUrl={ownerInfo.avatar_url} size={32} />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-ink">{ownerInfo.name}</div>
                          <div className="truncate text-[10.5px] text-sub">{ownerInfo.email}</div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-surface2 px-2.5 py-1 text-[10.5px] font-semibold text-sub">
                        Pemilik
                      </span>
                    </div>
                  )}

                  {/* Collaborators */}
                  {collaborators.map((c) => (
                    <div key={c.user_id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <AvatarChip name={c.name} avatarUrl={c.avatar_url} size={32} />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-ink">{c.name || "Pengguna"}</div>
                          <div className="truncate text-[10.5px] text-sub">{c.email || c.title || ""}</div>
                        </div>
                      </div>
                      {isOwner ? (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <AppSelect
                            value={c.role}
                            disabled={busyUserId === c.user_id}
                            onValueChange={(val) =>
                              handleRoleChange(c.user_id, val as StudioCollaboratorRole)
                            }
                            options={INVITE_ROLE_OPTIONS}
                            align="end"
                            aria-label={`Peran untuk ${c.name || "kolaborator"}`}
                            className="h-8 w-[132px] shrink-0 px-3 text-xs sm:text-xs"
                            contentClassName="min-w-[148px]"
                          />
                          <HoldToConfirmButton
                            variant="icon"
                            tone="danger"
                            holdDurationMs={750}
                            ringSize={26}
                            disabled={busyUserId === c.user_id}
                            onConfirm={() => handleRemove(c)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-sub hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-40 cursor-pointer"
                            title="Cabut akses"
                          >
                            <Trash2 size={13} />
                          </HoldToConfirmButton>
                        </div>
                      ) : (
                        <span className="shrink-0 rounded-full bg-surface2 px-2.5 py-1 text-[10.5px] font-semibold text-sub">
                          {ROLE_LABELS[c.role]}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Private Share Link */}
              {isOwner && (
                <div className="space-y-3 rounded-xl border border-border bg-surface2/40 p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface border border-border text-ink">
                        {shareSettings.link_enabled ? <Globe size={15} className="text-brand" /> : <Link2 size={15} className="text-sub" />}
                      </div>
                      <div>
                        <div className="font-semibold text-ink">Tautan Berbagi Privat</div>
                        <div className="mt-0.5 text-[10.5px] text-sub">
                          {shareSettings.link_enabled
                            ? "Siapa pun anggota workspace yang memiliki tautan ini dapat membuka desain."
                            : "Nonaktif — hanya akun yang diundang langsung yang bisa mengakses."}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyLink}
                      onClick={() => updateShareLink({ link_enabled: !shareSettings.link_enabled })}
                      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
                        shareSettings.link_enabled ? "bg-brand" : "bg-border"
                      }`}
                    >
                      <span
                        className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-150 ease-out ${
                          shareSettings.link_enabled ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {shareSettings.link_enabled && (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-sub">Peran pemegang tautan</span>
                        <AppSelect
                          value={shareSettings.link_role || "viewer"}
                          disabled={busyLink}
                          onValueChange={(val) =>
                            updateShareLink({ link_role: val as StudioCollaboratorRole })
                          }
                          options={LINK_ROLE_OPTIONS}
                          align="end"
                          aria-label="Peran pemegang tautan"
                          className="h-8 w-[132px] shrink-0 px-3 text-xs sm:text-xs"
                          contentClassName="min-w-[148px]"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          readOnly
                          value={shareUrl}
                          className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 font-mono text-[10.5px] text-sub outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleCopyLink}
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand/90 cursor-pointer"
                        >
                          {copied ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copied ? "Disalin" : "Salin"}</span>
                        </button>
                        <HoldToConfirmButton
                          variant="icon"
                          tone="danger"
                          holdDurationMs={850}
                          ringSize={30}
                          disabled={busyLink}
                          onConfirm={() => updateShareLink({ regenerate_token: true })}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-sub hover:border-rose-300 hover:text-rose-500 disabled:opacity-40 cursor-pointer"
                          title="Buat ulang token (nonaktifkan tautan lama)"
                        >
                          <RefreshCw size={13} className={busyLink ? "animate-spin" : ""} />
                        </HoldToConfirmButton>
                      </div>
                    </div>
                  )}

                  {/* Allow comments toggle */}
                  <div className="flex items-center justify-between border-t border-border/70 pt-2.5">
                    <span className="flex items-center gap-1.5 text-[11px] font-medium text-sub">
                      <MessageSquare size={12} />
                      Izinkan kolaborator berkomentar
                    </span>
                    <button
                      type="button"
                      disabled={busyLink}
                      onClick={() =>
                        updateShareLink({ allow_comments: !shareSettings.allow_comments })
                      }
                      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
                        shareSettings.allow_comments !== false ? "bg-emerald-500" : "bg-border"
                      }`}
                    >
                      <span
                        className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-150 ease-out ${
                          shareSettings.allow_comments !== false ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full bg-surface2 px-5 text-xs font-semibold text-ink hover:bg-border/60 cursor-pointer"
          >
            Selesai
          </button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
