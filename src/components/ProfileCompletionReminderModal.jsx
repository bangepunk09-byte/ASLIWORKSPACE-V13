import { useEffect, useMemo, useState } from "react";
import { Briefcase, Calendar, Check, CheckCircle2, Loader2, Sparkles, UserCheck, Users2 } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg } from "../lib/api";
import { getRequiredCoreProfileStatus } from "../lib/profileCompletion";
import { upsertAccountInVault } from "../lib/persistentMirror";
import { roomStorageKey } from "../lib/roomContext";
import {
  getActiveHolidayGreeting,
  getProfileReminderDeferRemainingMs,
  HOLIDAY_GREETING_EVENT,
} from "../lib/holidayGreeting";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { AppSelect } from "./ui/select";
import { DatePicker } from "./ui/date-picker";

export default function ProfileCompletionReminderModal() {
  const { me, ws, setSession, reloadUsers } = useApp();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    job_title: "",
    department: "",
    birth_date: "",
    join_date: "",
  });

  const coreStatus = useMemo(() => getRequiredCoreProfileStatus(me), [me]);
  const snoozeKey = me?.user_id ? roomStorageKey(`asli_profile_reminder_snoozed_${me.user_id}`) : null;

  const divisionOptions = useMemo(() => {
    const raw = Array.isArray(ws?.divisions) ? ws.divisions : [];
    const list = Array.from(
      new Set([...raw.map((d) => String(d || "").trim()), String(form.department || "").trim()].filter(Boolean))
    );
    return list.map((d) => ({ value: d, label: d }));
  }, [ws?.divisions, form.department]);

  useEffect(() => {
    if (!me?.user_id || me.is_bot || me.role === "assistant" || me.is_demo || me.status === "deleted") {
      setOpen(false);
      return;
    }
    if (coreStatus.complete) {
      setOpen(false);
      return;
    }

    let snoozed = false;
    try {
      if (snoozeKey && sessionStorage.getItem(snoozeKey) === "1") {
        snoozed = true;
      }
    } catch {}

    if (snoozed) return;

    setForm({
      job_title: String(me.job_title || "").trim(),
      department: String(me.department || me.division || "").trim(),
      birth_date: String(me.birth_date || "").slice(0, 10),
      join_date: String(me.join_date || "").slice(0, 10),
    });

    let timer = null;
    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleReminder = () => {
      clearTimer();
      // Always check if the user snoozed this session
      try {
        if (snoozeKey && sessionStorage.getItem(snoozeKey) === "1") return;
      } catch {}

      // If a holiday greeting is shown (or within 6 hours after it), defer popup
      const deferRemaining = getProfileReminderDeferRemainingMs(me.user_id);
      if (deferRemaining > 0) {
        setOpen(false);
        timer = setTimeout(scheduleReminder, Math.min(deferRemaining + 250, 2147483000));
        return;
      }

      // If a holiday greeting is pending to appear on this laptop open, yield to it
      // so both popups never appear simultaneously.
      if (getActiveHolidayGreeting(me)) {
        setOpen(false);
        timer = setTimeout(scheduleReminder, 1500);
        return;
      }

      timer = setTimeout(() => {
        // Re-verify right before opening
        if (getProfileReminderDeferRemainingMs(me.user_id) > 0 || getActiveHolidayGreeting(me)) {
          scheduleReminder();
          return;
        }
        setOpen(true);
      }, 850);
    };

    const onGreetingShown = (evt) => {
      if (evt?.detail?.userId && evt.detail.userId !== me.user_id) return;
      setOpen(false);
      scheduleReminder();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") scheduleReminder();
    };

    scheduleReminder();
    window.addEventListener(HOLIDAY_GREETING_EVENT, onGreetingShown);
    window.addEventListener("focus", onVisibility);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearTimer();
      window.removeEventListener(HOLIDAY_GREETING_EVENT, onGreetingShown);
      window.removeEventListener("focus", onVisibility);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    me?.user_id,
    me?.is_bot,
    me?.role,
    me?.is_demo,
    me?.status,
    me?.job_title,
    me?.department,
    me?.division,
    me?.birth_date,
    me?.join_date,
    coreStatus.complete,
    snoozeKey,
  ]);

  const liveStatus = useMemo(
    () =>
      getRequiredCoreProfileStatus({
        ...me,
        job_title: form.job_title,
        department: form.department,
        birth_date: form.birth_date,
        join_date: form.join_date,
      }),
    [me, form]
  );

  const handleSnooze = () => {
    try {
      if (snoozeKey) sessionStorage.setItem(snoozeKey, "1");
    } catch {}
    setOpen(false);
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (saving || !me?.user_id) return;

    const jobTitle = String(form.job_title || "").trim();
    const department = String(form.department || "").trim();
    const birthDate = String(form.birth_date || "").trim();
    const joinDate = String(form.join_date || "").trim();

    if (!jobTitle) {
      toast.error("Mohon isi Jabatan Anda terlebih dahulu.");
      return;
    }
    if (!department) {
      toast.error("Mohon pilih atau isi Divisi Anda.");
      return;
    }
    if (!birthDate) {
      toast.error("Mohon isi Tanggal Lahir Anda.");
      return;
    }
    if (!joinDate) {
      toast.error("Mohon isi Tanggal Masuk Anda.");
      return;
    }

    setSaving(true);
    try {
      const { data } = await api.patch(`/users/${me.user_id}`, {
        job_title: jobTitle,
        department,
        division: department,
        birth_date: birthDate,
        join_date: joinDate,
      });

      if (data?.user_id) {
        upsertAccountInVault(data);
        try {
          const usersKey = roomStorageKey("circle_users_cache");
          const rawUsers = localStorage.getItem(usersKey);
          if (rawUsers) {
            const parsed = JSON.parse(rawUsers);
            if (Array.isArray(parsed)) {
              const updated = parsed.map((u) => (u?.user_id === data.user_id ? { ...u, ...data } : u));
              localStorage.setItem(usersKey, JSON.stringify(updated));
            }
          }
        } catch {}

        setSession((prev) => {
          if (!prev) return prev;
          const next = { ...prev, user: { ...prev.user, ...data } };
          try {
            localStorage.setItem(roomStorageKey("circle_session_cache"), JSON.stringify(next));
          } catch {}
          return next;
        });
      }

      try {
        if (snoozeKey) sessionStorage.removeItem(snoozeKey);
      } catch {}

      reloadUsers?.();
      toast.success("Profil kerja berhasil dilengkapi!");
      setOpen(false);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan profil."));
    } finally {
      setSaving(false);
    }
  };

  if (!open || !me?.user_id) return null;

  const pct = Math.round((liveStatus.filledCount / liveStatus.totalCount) * 100);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) handleSnooze();
      }}
    >
      <DialogContent
        className="max-w-lg rounded-2xl sm:rounded-3xl bg-surface p-0 overflow-hidden"
        data-testid="profile-completion-reminder-modal"
      >
        <DialogHeader className="border-b border-border bg-gradient-to-br from-brand/[0.06] via-surface to-surface px-6 py-5 text-left">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand/12 text-brand">
                <UserCheck size={20} />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold text-ink">Lengkapi Profil Kerja Anda</DialogTitle>
                <DialogDescription className="text-xs text-sub mt-0.5 leading-relaxed">
                  Diperlukan agar ucapan Birthday, Work Anniversary, dan data divisi otomatis berjalan akurat.
                </DialogDescription>
              </div>
            </div>
            <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-brand/10 px-2.5 text-[11px] font-bold text-brand tabular-nums">
              <Sparkles size={11} />
              <span>
                {liveStatus.filledCount}/{liveStatus.totalCount}
              </span>
            </span>
          </div>

          <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
            <div
              className="h-full rounded-full bg-brand transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </DialogHeader>

        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-6 py-5">
            <div className="space-y-1.5">
              <label className="flex items-center justify-between text-xs font-semibold text-sub">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <Briefcase size={13} className="text-brand" />
                  <span>
                    Jabatan <span className="text-brand">*</span>
                  </span>
                </span>
                {String(form.job_title || "").trim() && (
                  <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                )}
              </label>
              <input
                type="text"
                value={form.job_title}
                onChange={(e) => setForm((p) => ({ ...p, job_title: e.target.value }))}
                placeholder="mis. Product Designer"
                className="h-10 w-full rounded-xl border border-border bg-surface2/75 px-3.5 text-sm text-ink placeholder:text-sub/70 outline-none focus:border-brand"
                data-testid="reminder-job-title-input"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center justify-between text-xs font-semibold text-sub">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <Users2 size={13} className="text-brand" />
                  <span>
                    Divisi <span className="text-brand">*</span>
                  </span>
                </span>
                {String(form.department || "").trim() && (
                  <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                )}
              </label>
              {divisionOptions.length > 0 ? (
                <AppSelect
                  value={form.department}
                  onValueChange={(val) => setForm((p) => ({ ...p, department: val }))}
                  options={divisionOptions}
                  placeholder="Pilih divisi..."
                  className="h-10 w-full text-sm"
                  data-testid="reminder-department-select"
                />
              ) : (
                <input
                  type="text"
                  value={form.department}
                  onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                  placeholder="mis. Product & Design"
                  className="h-10 w-full rounded-xl border border-border bg-surface2/75 px-3.5 text-sm text-ink placeholder:text-sub/70 outline-none focus:border-brand"
                  data-testid="reminder-department-input"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center justify-between text-xs font-semibold text-sub">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <Calendar size={13} className="text-brand" />
                  <span>
                    Tanggal Lahir <span className="text-brand">*</span>
                  </span>
                </span>
                {Boolean(form.birth_date) && <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />}
              </label>
              <DatePicker
                showQuickPresets={false}
                value={form.birth_date}
                onChange={(val) => setForm((p) => ({ ...p, birth_date: val }))}
                placeholder="Pilih tanggal lahir"
                className="h-10 w-full rounded-xl border-border bg-surface2/75"
                data-testid="reminder-birth-date-input"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center justify-between text-xs font-semibold text-sub">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <Calendar size={13} className="text-brand" />
                  <span>
                    Tanggal Masuk <span className="text-brand">*</span>
                  </span>
                </span>
                {Boolean(form.join_date) && <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />}
              </label>
              <DatePicker
                showQuickPresets={false}
                value={form.join_date}
                onChange={(val) => setForm((p) => ({ ...p, join_date: val }))}
                placeholder="Pilih tanggal masuk"
                className="h-10 w-full rounded-xl border-border bg-surface2/75"
                data-testid="reminder-join-date-input"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border bg-surface2/40 px-6 py-4">
            <button
              type="button"
              disabled={saving}
              onClick={handleSnooze}
              className="inline-flex h-9 items-center rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer disabled:opacity-50"
            >
              Ingatkan Nanti
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="reminder-save-profile-btn"
              className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-xl px-5 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>{saving ? "Menyimpan..." : "Simpan & Lengkapi"}</span>
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
