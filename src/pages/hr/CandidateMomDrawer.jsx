import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FileText,
  Upload,
  Paperclip,
  Trash2,
  Star,
  Loader2,
  UserPlus,
  Download,
  Calculator,
  CheckCircle2,
  Send,
  Users,
  User,
  Search,
  CalendarCheck,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { openDocumentPreview } from "../../lib/docPreview";
import { Avatar } from "../../components/common";
import { useDraftPersistence, mergeRestoredForm } from "../../hooks/useDraft";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "../../components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import { IdrCurrencyInput } from "../../components/ui/idr-currency-input";
import {
  getLocalizedRecruitmentStages,
} from "../../lib/hrUtils";

const inp =
  "h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm text-ink outline-none focus:border-brand";

const BASE_RECOMMENDATIONS = [
  ["", "hr_cand_rec_choose", "Pilih rekomendasi"],
  ["Strong Hire", "hr_cand_rec_strong", "Strong Hire (Sangat Direkomendasikan)"],
  ["Hire", "hr_cand_rec_hire", "Hire (Direkomendasikan)"],
  ["Hold", "hr_cand_rec_hold", "Hold (Pertimbangkan / Cadangan)"],
  ["No Hire", "hr_cand_rec_no_hire", "No Hire (Belum Sesuai)"],
];

function ScoreSelector({ label, value, onChange }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2">
      <span className="text-xs font-medium text-ink">{label}</span>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(value === n ? 0 : n)}
            className={`h-7 w-7 rounded-md text-xs font-bold tabular-nums transition-colors cursor-pointer ${
              value >= n
                ? "bg-brand text-white"
                : "bg-surface2 text-sub hover:text-ink"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function buildCandidateInitialForm(candidate, divisions = []) {
  if (candidate) {
    return {
      name: candidate.name || "",
      email: candidate.email || "",
      phone: candidate.phone || "",
      position: candidate.position || "",
      department: candidate.department || divisions[0] || "",
      stage: candidate.stage || "screening",
      source: candidate.source || "",
      location: candidate.location || "",
      experience_years: candidate.experience_years ?? "",
      notice_period: candidate.notice_period || "",
      skillsText: Array.isArray(candidate.skills) ? candidate.skills.join(", ") : "",
      previous_salary: Number(candidate.previous_salary || 0),
      expected_salary: Number(candidate.expected_salary || 0),
      cv_attachment: candidate.cv_attachment || null,
      scores: {
        technical: Number(candidate.scores?.technical || 0),
        communication: Number(candidate.scores?.communication || 0),
        culture_fit: Number(candidate.scores?.culture_fit || 0),
      },
      mom: {
        interview_date: candidate.mom?.interview_date || "",
        interviewers: candidate.mom?.interviewers || "",
        summary: candidate.mom?.summary || "",
        strengths: candidate.mom?.strengths || "",
        concerns: candidate.mom?.concerns || "",
        recommendation: candidate.mom?.recommendation || "",
        notes: candidate.mom?.notes || "",
      },
    };
  }
  return {
    name: "",
    email: "",
    phone: "",
    position: "",
    department: divisions[0] || "",
    stage: "screening",
    source: "",
    location: "",
    experience_years: "",
    notice_period: "",
    skillsText: "",
    previous_salary: 0,
    expected_salary: 0,
    cv_attachment: null,
    scores: { technical: 0, communication: 0, culture_fit: 0 },
    mom: {
      interview_date: new Date().toISOString().slice(0, 10),
      interviewers: "",
      summary: "",
      strengths: "",
      concerns: "",
      recommendation: "",
      notes: "",
    },
  };
}

export default function CandidateMomDrawer({
  open,
  onOpenChange,
  candidate = null,
  divisions = [],
  onSaved,
  onOpenOffering,
  onOpenConvert,
}) {
  const { me, users = [], currentRoomSlug, reloadTasks, t } = useApp();
  const navigate = useNavigate();
  const isEdit = Boolean(candidate?.id);
  const [saving, setSaving] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);
  const recruitmentStages = useMemo(() => getLocalizedRecruitmentStages(t), [t]);
  const recommendations = useMemo(
    () => BASE_RECOMMENDATIONS.map(([val, key, fb]) => [val, t(key, fb)]),
    [t]
  );

  const baselineForm = useMemo(
    () => buildCandidateInitialForm(candidate, divisions),
    [candidate, divisions]
  );

  const [form, setForm] = useState(() => baselineForm);

  // Onboarding Task Scheduler modal state
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingDate, setOnboardingDate] = useState("");
  const [onboardingPicId, setOnboardingPicId] = useState("");
  const [creatingOnboarding, setCreatingOnboarding] = useState(false);

  // Share MOM to Group / Personal modal state
  const [shareMomOpen, setShareMomOpen] = useState(false);
  const [shareTargetType, setShareTargetType] = useState("group"); // 'group' | 'personal'
  const [groupsList, setGroupsList] = useState([]);
  const [shareGroupId, setShareGroupId] = useState("");
  const [shareUserId, setShareUserId] = useState("");
  const [shareSearch, setShareSearch] = useState("");
  const [shareExtraNote, setShareExtraNote] = useState("");
  const [sendingMom, setSendingMom] = useState(false);

  const hrPicOptions = useMemo(() => {
    const active = (Array.isArray(users) ? users : []).filter(
      (u) =>
        u &&
        u.user_id &&
        !u.is_bot &&
        u.role !== "assistant" &&
        u.user_id !== "user_circle_assistant" &&
        u.status === "active"
    );
    const isHrMember = (u) =>
      u.role === "hr" ||
      u.can_access_hr === true ||
      /hr|human\s*resource/i.test(String(u.department || u.job_title || ""));
    return [...active].sort((a, b) => {
      const ah = isHrMember(a) ? 0 : 1;
      const bh = isHrMember(b) ? 0 : 1;
      if (ah !== bh) return ah - bh;
      return String(a.name || "").localeCompare(String(b.name || ""), "id", { sensitivity: "base" });
    });
  }, [users]);

  const defaultHrPicId = useMemo(() => {
    if (candidate?.onboarding_pic_id && hrPicOptions.some((u) => u.user_id === candidate.onboarding_pic_id)) {
      return candidate.onboarding_pic_id;
    }
    if (me?.user_id && hrPicOptions.some((u) => u.user_id === me.user_id)) {
      return me.user_id;
    }
    return hrPicOptions[0]?.user_id || me?.user_id || "";
  }, [candidate?.onboarding_pic_id, hrPicOptions, me?.user_id]);

  const withRoom = (path) => {
    const slug = currentRoomSlug || "asli-workspace";
    return `/w/${slug}${path.startsWith("/") ? path : `/${path}`}`;
  };

  const personalUsers = useMemo(
    () =>
      (Array.isArray(users) ? users : [])
        .filter(
          (u) =>
            u &&
            u.user_id &&
            u.user_id !== me?.user_id &&
            !u.is_bot &&
            u.role !== "assistant" &&
            u.user_id !== "user_circle_assistant" &&
            u.status !== "deleted"
        )
        .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "id", { sensitivity: "base" })),
    [users, me?.user_id]
  );

  const filteredGroups = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    if (!q) return groupsList;
    return groupsList.filter((g) => String(g.name || "").toLowerCase().includes(q));
  }, [groupsList, shareSearch]);

  const filteredPersonalUsers = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    if (!q) return personalUsers;
    return personalUsers.filter(
      (u) =>
        String(u.name || "").toLowerCase().includes(q) ||
        String(u.department || "").toLowerCase().includes(q) ||
        String(u.job_title || "").toLowerCase().includes(q)
    );
  }, [personalUsers, shareSearch]);

  const { clearDraft: clearMomDraft } = useDraftPersistence({
    scopeKey: open ? `hr:mom:${candidate?.id || "new"}` : null,
    userId: me?.user_id,
    enabled: Boolean(open && me?.user_id),
    value: form,
    baselineValue: baselineForm,
    onRestore: (saved) => {
      if (saved?.value && typeof saved.value === "object") {
        setForm((prev) => {
          const merged = mergeRestoredForm(baselineForm, saved.value);
          return {
            ...prev,
            ...merged,
            scores: { ...baselineForm.scores, ...(saved.value.scores || {}) },
            mom: { ...baselineForm.mom, ...(saved.value.mom || {}) },
          };
        });
      } else {
        setForm(baselineForm);
      }
    },
  });

  useEffect(() => {
    if (!open) return;
    setForm((prev) => prev || baselineForm);
  }, [open, baselineForm]);

  const handleUploadCv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCv(true);
    try {
      const up = await uploadFile(file);
      setForm((p) => ({
        ...p,
        cv_attachment: {
          id: up.id,
          name: file.name,
          size: file.size,
          content_type: file.type,
        },
      }));
      toast.success(t("hr_cand_cv_uploaded", "Lampiran CV berhasil diunggah."));
    } catch (err) {
      toast.error(errMsg(err, t("hr_cand_cv_upload_err", "Gagal mengunggah CV.")));
    } finally {
      setUploadingCv(false);
      e.target.value = "";
    }
  };

  const buildCandidatePayload = () => ({
    name: form.name.trim(),
    email: form.email.trim().toLowerCase(),
    phone: form.phone.trim(),
    position: form.position.trim(),
    department: form.department || divisions[0] || "",
    stage: form.stage,
    source: form.source.trim(),
    location: form.location.trim(),
    experience_years: Number(form.experience_years) || 0,
    notice_period: form.notice_period.trim(),
    skills: form.skillsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    previous_salary: Number(form.previous_salary) || 0,
    expected_salary: Number(form.expected_salary) || 0,
    cv_attachment: form.cv_attachment || null,
    scores: form.scores,
    mom: form.mom,
  });

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!form.name.trim()) return toast.error(t("hr_cand_name_req", "Nama kandidat wajib diisi."));
    if (!form.position.trim()) return toast.error(t("hr_cand_pos_req", "Posisi yang dilamar wajib diisi."));

    setSaving(true);
    try {
      const payload = buildCandidatePayload();
      if (isEdit) {
        await api.patch(`/hr/candidates/${candidate.id}`, payload);
        toast.success(t("hr_cand_saved_toast", "Profil kandidat & MOM interview berhasil disimpan."));
      } else {
        await api.post("/hr/candidates", payload);
        toast.success(t("hr_cand_added_toast", "Kandidat baru & MOM interview berhasil ditambahkan."));
      }
      clearMomDraft();
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      toast.error(errMsg(err, t("hr_cand_save_err", "Gagal menyimpan data kandidat.")));
    } finally {
      setSaving(false);
    }
  };

  const handleOpenOnboardingDialog = () => {
    if (!form.name.trim()) return toast.error(t("hr_cand_name_req", "Nama kandidat wajib diisi."));
    if (!form.position.trim()) return toast.error(t("hr_cand_pos_req", "Posisi yang dilamar wajib diisi."));
    setOnboardingDate(candidate?.onboarding_date || "");
    setOnboardingPicId(defaultHrPicId);
    setOnboardingOpen(true);
  };

  const handleConfirmOnboardingTask = async (e) => {
    e.preventDefault();
    if (!onboardingDate) {
      return toast.error(t("hr_cand_onboarding_date_req", "Pilih tanggal onboarding terlebih dahulu."));
    }
    setCreatingOnboarding(true);
    try {
      const payload = buildCandidatePayload();
      let targetCandId = candidate?.id || "";
      if (isEdit && targetCandId) {
        await api.patch(`/hr/candidates/${targetCandId}`, payload);
      } else {
        const createdRes = await api.post("/hr/candidates", payload);
        targetCandId = createdRes?.data?.id || "";
      }
      if (!targetCandId) throw new Error("Gagal menyimpan data kandidat.");

      const { data } = await api.post(`/hr/candidates/${targetCandId}/onboarding-task`, {
        onboarding_date: onboardingDate,
        pic_hr_id: onboardingPicId || defaultHrPicId,
      });

      clearMomDraft();
      onSaved?.();
      reloadTasks?.().catch?.(() => {});
      setOnboardingOpen(false);
      onOpenChange(false);

      const createdTask = data?.task;
      const taskCode = createdTask?.number_str || createdTask?.key || "";
      toast.success(
        data?.updated
          ? `${t("hr_cand_onboarding_updated_toast", "Jadwal tugas onboarding diperbarui")} (${taskCode})`
          : `${t("hr_cand_onboarding_created_toast", "Card tugas onboarding otomatis dibuat")} (${taskCode})`,
        createdTask?.id
          ? {
              action: {
                label: t("hr_cand_open_task_btn", "Buka Tugas"),
                onClick: () => navigate(withRoom(`/tasks?task=${createdTask.id}`)),
              },
            }
          : undefined
      );
    } catch (err) {
      toast.error(errMsg(err, t("hr_cand_onboarding_err", "Gagal membuat tugas onboarding.")));
    } finally {
      setCreatingOnboarding(false);
    }
  };

  const avgScore = (() => {
    const vals = [form.scores.technical, form.scores.communication, form.scores.culture_fit].filter((v) => v > 0);
    if (!vals.length) return 0;
    return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  })();

  const openShareMomModal = async () => {
    if (!form.name.trim()) {
      toast.error(t("hr_cand_share_name_req", "Isi nama kandidat terlebih dahulu sebelum mengirim MOM."));
      return;
    }
    setShareTargetType("group");
    setShareSearch("");
    setShareExtraNote("");
    setShareGroupId("");
    setShareUserId(personalUsers[0]?.user_id || "");
    setShareMomOpen(true);
    try {
      const [convRes, browseRes] = await Promise.all([
        api.get("/conversations").catch(() => ({ data: [] })),
        api.get("/groups/browse").catch(() => ({ data: [] })),
      ]);
      const convGroups = Array.isArray(convRes.data)
        ? convRes.data.filter((c) => c && c.type === "group")
        : [];
      const browseGroups = Array.isArray(browseRes.data)
        ? browseRes.data.filter(
            (g) =>
              g &&
              (g.is_member ||
                (Array.isArray(g.member_ids) && g.member_ids.includes(me?.user_id)) ||
                me?.role === "super_admin")
          )
        : [];
      const mergedMap = new Map();
      [...convGroups, ...browseGroups].forEach((g) => {
        if (!g?.id) return;
        mergedMap.set(g.id, { ...(mergedMap.get(g.id) || {}), ...g });
      });
      const list = Array.from(mergedMap.values()).sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""))
      );
      setGroupsList(list);
      if (list.length > 0) setShareGroupId(list[0].id);
    } catch {}
  };

  const buildMomMessageText = () => {
    const lines = [
      `📋 **${t("hr_mom_msg_header", "MOM Interview")} — ${form.name.trim()}**`,
      `• ${t("hr_mom_msg_pos", "Posisi")}: ${form.position.trim() || "-"}${form.department ? ` (${form.department})` : ""}`,
      form.mom.interview_date ? `• ${t("hr_mom_msg_date", "Tanggal Interview")}: ${form.mom.interview_date}` : null,
      form.mom.interviewers ? `• ${t("hr_mom_msg_interviewers", "Pewawancara")}: ${form.mom.interviewers.trim()}` : null,
      avgScore > 0
        ? `• ${t("hr_mom_msg_score", "Skor Penilaian")}: ${avgScore}/5 (${t("hr_mom_msg_tech", "Teknis")} ${form.scores.technical}/5 · ${t("hr_mom_msg_comm", "Komunikasi")} ${form.scores.communication}/5 · ${t("hr_mom_msg_culture", "Culture")} ${form.scores.culture_fit}/5)`
        : null,
      form.mom.recommendation ? `• ${t("hr_mom_msg_rec", "Rekomendasi")}: ${form.mom.recommendation}` : null,
      form.mom.summary?.trim() ? `\n**${t("hr_mom_msg_summary", "Ringkasan:")}**\n${form.mom.summary.trim()}` : null,
      form.mom.strengths?.trim() ? `\n**${t("hr_mom_msg_strengths", "Kelebihan:")}**\n${form.mom.strengths.trim()}` : null,
      form.mom.concerns?.trim() ? `\n**${t("hr_mom_msg_concerns", "Catatan / Risiko:")}**\n${form.mom.concerns.trim()}` : null,
      form.mom.notes?.trim() ? `\n**${t("hr_mom_msg_notes", "Tindak Lanjut:")}**\n${form.mom.notes.trim()}` : null,
      shareExtraNote.trim() ? `\n💬 **${t("hr_mom_msg_sender_note", "Catatan Pengirim:")}**\n${shareExtraNote.trim()}` : null,
    ].filter(Boolean);
    return lines.join("\n");
  };

  const handleConfirmSendMom = async (e) => {
    e.preventDefault();
    if (shareTargetType === "group" && !shareGroupId) return;
    if (shareTargetType === "personal" && !shareUserId) return;
    setSendingMom(true);
    try {
      let targetConvId = shareGroupId;
      let targetName = groupsList.find((g) => g.id === shareGroupId)?.name || t("hr_mom_target_group_fallback", "Grup");
      if (shareTargetType === "personal") {
        const dmRes = await api.post("/conversations/dm", { user_id: shareUserId });
        targetConvId = dmRes.data?.id || "";
        targetName = personalUsers.find((u) => u.user_id === shareUserId)?.name || t("hr_mom_target_personal_fallback", "Personal");
        if (!targetConvId) throw new Error(t("hr_mom_dm_open_err", "Gagal membuka chat personal tujuan."));
      }
      await api.post(`/conversations/${targetConvId}/messages`, {
        text: buildMomMessageText(),
      });
      setShareMomOpen(false);
      toast.success(
        shareTargetType === "personal"
          ? `${t("hr_mom_sent_personal_prefix", "MOM interview dikirim ke")} ${targetName}`
          : `${t("hr_mom_sent_group_prefix", "MOM interview dikirim ke grup")} #${targetName}`,
        {
          action: {
            label: shareTargetType === "personal" ? t("hr_mom_open_chat_btn", "Buka Chat") : t("hr_mom_open_group_btn", "Buka Grup"),
            onClick: () => navigate(`/messages/${targetConvId}`),
          },
        }
      );
    } catch (err) {
      toast.error(errMsg(err, t("hr_mom_send_err", "Gagal mengirim MOM interview")));
    } finally {
      setSendingMom(false);
    }
  };

  const divisionOptions = Array.from(new Set([...divisions, form.department].filter(Boolean)));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-2xl overflow-y-auto bg-surface p-0 flex flex-col"
        data-testid="candidate-mom-drawer"
      >
        <SheetHeader className="border-b border-border px-6 py-4 text-left shrink-0">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div>
              <SheetTitle className="text-base font-bold text-ink flex items-center gap-2">
                <FileText size={17} className="text-brand" />
                <span>{isEdit ? `${t("hr_cand_title_edit_prefix", "MOM & Profil:")} ${candidate.name}` : t("hr_cand_title_add", "Tambah Kandidat & MOM Interview")}</span>
              </SheetTitle>
              <SheetDescription className="text-xs text-sub mt-0.5">
                {t("hr_cand_subtitle", "Catat detail kandidat, keahlian, ekspektasi gaji, skor penilaian, CV, dan risalah interview (MOM).")}
              </SheetDescription>
            </div>
          </div>
          {(isEdit || form.name.trim()) && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={openShareMomModal}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink hover:border-brand hover:text-brand transition-colors cursor-pointer whitespace-nowrap"
                data-testid="cand-send-mom-btn"
              >
                <Send size={13} />
                <span>{t("hr_cand_send_mom_btn", "Kirim MOM (Grup / Personal)")}</span>
              </button>
              {isEdit && (
                <button
                  type="button"
                  onClick={() => onOpenOffering?.(candidate)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand/40 bg-brand/[0.06] px-3 text-xs font-semibold text-brand hover:bg-brand hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Calculator size={13} />
                  <span>{t("hr_cand_offering_btn", "Buat / Kirim Offering Gaji")}</span>
                </button>
              )}
              {isEdit && !candidate.converted_user_id && (
                <button
                  type="button"
                  onClick={() => onOpenConvert?.(candidate)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserPlus size={13} />
                  <span>{t("hr_cand_convert_btn", "Konversi ke Karyawan Aktif")}</span>
                </button>
              )}
              {isEdit && candidate.converted_user_id && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 size={13} />
                  {t("hr_cand_already_converted", "Sudah Menjadi Karyawan Aktif")}
                </span>
              )}
            </div>
          )}
        </SheetHeader>

        <form onSubmit={handleSave} className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* Candidate Identity */}
            <section className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sub">{t("hr_cand_sec_identity", "Identitas & Pipeline")}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    {t("hr_cand_field_name", "Nama Kandidat")} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder={t("hr_cand_field_name_ph", "Nama lengkap kandidat")}
                    className={inp}
                    data-testid="cand-name-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    {t("hr_cand_field_position", "Posisi Dilamar")} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={form.position}
                    onChange={(e) => setForm((p) => ({ ...p, position: e.target.value }))}
                    placeholder={t("hr_cand_field_position_ph", "mis. Frontend Engineer")}
                    className={inp}
                    data-testid="cand-position-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_email", "Email Kandidat")}</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder={t("hr_cand_field_email_ph", "kandidat@email.com")}
                    className={inp}
                    data-testid="cand-email-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_phone", "No. HP / WhatsApp")}</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder={t("hr_emp_field_phone_ph", "08xx")}
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_division", "Divisi Tujuan")}</label>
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
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_stage", "Tahap Rekrutmen")}</label>
                  <AppSelect
                    value={form.stage}
                    onChange={(e) => setForm((p) => ({ ...p, stage: e.target.value }))}
                    className={inp}
                    data-testid="cand-stage-select"
                  >
                    {recruitmentStages.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </AppSelect>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_location", "Domisili / Lokasi")}</label>
                  <input
                    value={form.location}
                    onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                    placeholder={t("hr_cand_field_location_ph", "mis. Jakarta / Bandung")}
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_notice_exp", "Notice Period & Pengalaman")}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={form.notice_period}
                      onChange={(e) => setForm((p) => ({ ...p, notice_period: e.target.value }))}
                      placeholder={t("hr_cand_field_notice_ph", "1 Bulan / Segera")}
                      className={inp}
                    />
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={form.experience_years}
                      onChange={(e) => setForm((p) => ({ ...p, experience_years: e.target.value }))}
                      placeholder={t("hr_cand_field_exp_ph", "Thn exp")}
                      className={`${inp} tabular-nums`}
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_skills", "Keahlian / Skills (pisahkan dengan koma)")}</label>
                  <input
                    value={form.skillsText}
                    onChange={(e) => setForm((p) => ({ ...p, skillsText: e.target.value }))}
                    placeholder={t("hr_cand_field_skills_ph", "mis. React, TypeScript, UI/UX, Leadership, SQL")}
                    className={inp}
                  />
                </div>
              </div>
            </section>

            {/* Salary Benchmark & CV */}
            <section className="border-t border-border pt-4 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                {t("hr_cand_sec_comp_cv", "Kompensasi & Lampiran CV")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_prev_salary", "Gaji Sebelumnya (Rp / bln)")}</label>
                  <IdrCurrencyInput
                    value={form.previous_salary || ""}
                    onValueChange={(val) => setForm((p) => ({ ...p, previous_salary: Number(val || 0) }))}
                    placeholder="0"
                    className={`${inp} tabular-nums font-semibold`}
                    data-testid="cand-prev-salary-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_field_exp_salary", "Ekspektasi Gaji (Rp / bln)")}</label>
                  <IdrCurrencyInput
                    value={form.expected_salary || ""}
                    onValueChange={(val) => setForm((p) => ({ ...p, expected_salary: Number(val || 0) }))}
                    placeholder="0"
                    className={`${inp} tabular-nums font-semibold`}
                    data-testid="cand-exp-salary-input"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface2/40 px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Paperclip size={15} className="text-sub shrink-0" />
                  {form.cv_attachment ? (
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink">{form.cv_attachment.name}</p>
                      <button
                        type="button"
                        onClick={() => openDocumentPreview(form.cv_attachment)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline cursor-pointer"
                      >
                        <FileText size={11} />
                        <span>{t("hr_cand_cv_preview", "Pratinjau / Unduh CV")}</span>
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-sub">{t("hr_cand_cv_empty", "Belum ada CV atau Portofolio terlampir")}</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {form.cv_attachment && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, cv_attachment: null }))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-sub hover:text-rose-600 cursor-pointer"
                      title={t("hr_cand_cv_remove_tip", "Hapus CV")}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 whitespace-nowrap">
                    {uploadingCv ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                    <span>{uploadingCv ? t("hr_cand_cv_uploading", "Mengunggah...") : form.cv_attachment ? t("hr_cand_cv_replace", "Ganti CV") : t("hr_cand_cv_upload", "Upload CV")}</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                      hidden
                      disabled={uploadingCv}
                      onChange={handleUploadCv}
                    />
                  </label>
                </div>
              </div>
            </section>

            {/* Scoring */}
            <section className="border-t border-border pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sub">{t("hr_cand_sec_score", "Skor Penilaian (1 – 5)")}</p>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-ink tabular-nums">
                  <Star size={13} className="text-amber-500 fill-amber-500" />
                  {t("hr_cand_score_avg_prefix", "Rata-rata:")} {avgScore ? `${avgScore} / 5` : t("hr_cand_score_none", "Belum dinilai")}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <ScoreSelector
                  label={t("hr_cand_score_tech", "Kompetensi Teknis / Skill")}
                  value={form.scores.technical}
                  onChange={(v) => setForm((p) => ({ ...p, scores: { ...p.scores, technical: v } }))}
                />
                <ScoreSelector
                  label={t("hr_cand_score_comm", "Komunikasi & Sikap")}
                  value={form.scores.communication}
                  onChange={(v) => setForm((p) => ({ ...p, scores: { ...p.scores, communication: v } }))}
                />
                <ScoreSelector
                  label={t("hr_cand_score_culture", "Culture Fit & Motivasi")}
                  value={form.scores.culture_fit}
                  onChange={(v) => setForm((p) => ({ ...p, scores: { ...p.scores, culture_fit: v } }))}
                />
              </div>
            </section>

            {/* Interview MOM Notes */}
            <section className="border-t border-border pt-4 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                {t("hr_cand_sec_mom", "Risalah Interview (MOM — Minutes of Meeting)")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_mom_date", "Tanggal Interview")}</label>
                  <DatePicker
                    showQuickPresets={false}
                    value={form.mom.interview_date}
                    onChange={(val) => setForm((p) => ({ ...p, mom: { ...p.mom, interview_date: val } }))}
                    placeholder={t("hr_cand_mom_date_ph", "Pilih tanggal")}
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_mom_interviewers", "Pewawancara (Interviewer)")}</label>
                  <input
                    value={form.mom.interviewers}
                    onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, interviewers: e.target.value } }))}
                    placeholder={t("hr_cand_mom_interviewers_ph", "mis. Rina (HR), Budi (Lead)")}
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_mom_rec", "Rekomendasi")}</label>
                  <AppSelect
                    value={form.mom.recommendation}
                    onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, recommendation: e.target.value } }))}
                    className={inp}
                  >
                    {recommendations.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </AppSelect>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_mom_summary", "Ringkasan Hasil Interview")}</label>
                <textarea
                  rows={2}
                  value={form.mom.summary}
                  onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, summary: e.target.value } }))}
                  placeholder={t("hr_cand_mom_summary_ph", "Ringkasan latar belakang pengalaman, portofolio, dan kecocokan posisi...")}
                  className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_mom_strengths", "Kelebihan (Strengths)")}</label>
                  <textarea
                    rows={3}
                    value={form.mom.strengths}
                    onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, strengths: e.target.value } }))}
                    placeholder={t("hr_cand_mom_strengths_ph", "Poin positif yang menonjol saat interview...")}
                    className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_mom_concerns", "Catatan / Risiko (Concerns)")}</label>
                  <textarea
                    rows={3}
                    value={form.mom.concerns}
                    onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, concerns: e.target.value } }))}
                    placeholder={t("hr_cand_mom_concerns_ph", "Area yang perlu perhatian atau klarifikasi lanjutan...")}
                    className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">{t("hr_cand_mom_notes", "Catatan Detail / Tindak Lanjut MOM")}</label>
                <textarea
                  rows={3}
                  value={form.mom.notes}
                  onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, notes: e.target.value } }))}
                  placeholder={t("hr_cand_mom_notes_ph", "Detail diskusi ekspektasi benefit, jadwal test, atau kesepakatan lainnya...")}
                  className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                />
              </div>
            </section>
          </div>

          <div className="border-t border-border bg-surface px-6 py-3.5 flex flex-wrap items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="h-10 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
            >
              {t("common_cancel", "Batal")}
            </button>
            <button
              type="submit"
              disabled={saving || creatingOnboarding}
              className="btn-accent inline-flex h-10 items-center gap-1.5 px-5 text-xs font-bold whitespace-nowrap"
              data-testid="cand-save-btn"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              <span>{isEdit ? t("hr_cand_save_edit_btn", "Simpan Perubahan MOM") : t("hr_cand_save_add_btn", "Simpan Kandidat & MOM")}</span>
            </button>
            <button
              type="button"
              disabled={saving || creatingOnboarding}
              onClick={handleOpenOnboardingDialog}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              data-testid="cand-onboarding-btn"
            >
              <CalendarCheck size={14} />
              <span>{t("hr_cand_onboarding_btn", "Onboarding")}</span>
            </button>
          </div>
        </form>
      </SheetContent>

      {/* Standardized Onboarding Date Picker & Task Generator Dialog */}
      <Dialog open={onboardingOpen} onOpenChange={(v) => !creatingOnboarding && setOnboardingOpen(v)}>
        <DialogContent
          className="max-w-md p-0 bg-surface rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden"
          data-testid="cand-onboarding-dialog"
        >
          <DialogHeader className="px-5 pt-5 pb-3 border-b text-left pr-10">
            <DialogTitle className="text-base font-extrabold text-ink flex items-center gap-2">
              <CalendarCheck size={17} className="text-emerald-600 shrink-0" />
              <span>{t("hr_cand_onboarding_modal_title", "Jadwalkan Onboarding Kandidat")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-sub">
              {t(
                "hr_cand_onboarding_modal_desc",
                "Pilih tanggal onboarding untuk otomatis membuat card tugas bagi PIC HR lengkap dengan checkpoint persiapan."
              )}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmOnboardingTask} className="p-5 space-y-4">
            <div className="rounded-xl border border-border bg-surface2/60 p-3 text-xs space-y-1">
              <p className="font-bold text-ink truncate">{form.name.trim() || candidate?.name}</p>
              <p className="text-[11px] text-sub truncate">
                {form.position.trim() || candidate?.position || "-"}
                {form.department ? ` · Divisi ${form.department}` : ""}
              </p>
            </div>

            {candidate?.onboarding_task_id && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/60 dark:bg-emerald-950/30 px-3 py-2 text-xs">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                  {t("hr_cand_onboarding_existing", "Tugas onboarding sudah dibuat")}
                  {candidate.onboarding_task_key ? ` (${candidate.onboarding_task_key})` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOnboardingOpen(false);
                    onOpenChange(false);
                    navigate(withRoom(`/tasks?task=${candidate.onboarding_task_id}`));
                  }}
                  className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0 cursor-pointer"
                >
                  <span>{t("hr_cand_open_task_btn", "Buka Tugas")}</span>
                  <ExternalLink size={12} />
                </button>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-bold text-ink">
                {t("hr_cand_onboarding_date_lbl", "Tanggal Onboarding")} <span className="text-rose-500">*</span>
              </label>
              <DatePicker
                value={onboardingDate}
                onChange={(val) => setOnboardingDate(val)}
                placeholder={t("hr_cand_onboarding_date_ph", "Pilih tanggal onboarding")}
                showQuickPresets={true}
                className={inp}
                data-testid="cand-onboarding-date-picker"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-ink">
                {t("hr_cand_onboarding_pic_lbl", "PIC HR Penanggung Jawab")}
              </label>
              <AppSelect
                value={onboardingPicId}
                onChange={(e) => setOnboardingPicId(e.target.value)}
                className={inp}
                data-testid="cand-onboarding-pic-select"
              >
                {hrPicOptions.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.name}
                    {u.department ? ` (${u.department})` : ""}
                  </option>
                ))}
              </AppSelect>
            </div>

            <div className="rounded-xl border border-border bg-surface2/40 p-3 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                {t("hr_cand_onboarding_cp_title", "Checkpoint Tugas Otomatis")}
              </p>
              <ul className="space-y-1.5 text-xs text-ink">
                {["Onboarding", "Email Kantor", "Akses Gedung"].map((cp, idx) => (
                  <li key={cp} className="flex items-center gap-2 font-medium">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[10px] font-bold text-brand tabular-nums">
                      {idx + 1}
                    </span>
                    <span>{cp}</span>
                  </li>
                ))}
              </ul>
            </div>

            <DialogFooter className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                disabled={creatingOnboarding}
                onClick={() => setOnboardingOpen(false)}
                className="h-9 rounded-xl border border-border bg-surface px-4 text-xs font-bold text-sub hover:text-ink cursor-pointer"
              >
                {t("common_cancel", "Batal")}
              </button>
              <button
                type="submit"
                disabled={creatingOnboarding || !onboardingDate}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                data-testid="confirm-cand-onboarding-btn"
              >
                {creatingOnboarding ? <Loader2 size={13} className="animate-spin" /> : <CalendarCheck size={13} />}
                <span>
                  {creatingOnboarding
                    ? t("hr_cand_onboarding_saving", "Membuat Tugas...")
                    : candidate?.onboarding_task_id
                    ? t("hr_cand_onboarding_update_btn", "Perbarui Jadwal Onboarding")
                    : t("hr_cand_onboarding_submit_btn", "Buat Tugas Onboarding")}
                </span>
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={shareMomOpen} onOpenChange={setShareMomOpen}>
        <DialogContent className="max-w-md p-0 bg-surface rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <DialogHeader className="px-5 pt-5 pb-3 border-b text-left pr-10">
            <DialogTitle className="text-base font-extrabold text-ink">
              {t("hr_mom_share_title", "Kirim Risalah Interview (MOM)")}
            </DialogTitle>
            <DialogDescription className="text-xs text-sub">
              {t("hr_mom_share_desc_prefix", "Bagikan ringkasan MOM & penilaian")} {form.name || t("hr_mom_cand_fallback", "kandidat")} {t("hr_mom_share_desc_suffix", "ke grup tim atau langsung ke chat personal.")}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmSendMom} className="p-5 space-y-4">
            <div className="rounded-xl border bg-surface2/60 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2 font-bold text-ink">
                <span className="truncate">{form.name || t("hr_mom_cand_title_fallback", "Kandidat")}</span>
                {avgScore > 0 && (
                  <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                    {avgScore}/5
                  </span>
                )}
              </div>
              <p className="text-[11px] text-sub truncate">
                {form.position || t("hr_mom_pos_empty", "Posisi belum diisi")}
                {form.mom.recommendation ? ` · ${form.mom.recommendation}` : ""}
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1 rounded-xl border bg-surface2 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setShareTargetType("group");
                    setShareSearch("");
                  }}
                  className={`flex h-8 items-center justify-center gap-1.5 rounded-lg transition-colors cursor-pointer ${
                    shareTargetType === "group"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-sub hover:text-ink"
                  }`}
                  data-testid="mom-send-tab-group"
                >
                  <Users size={13} />
                  <span>{t("hr_mom_tab_group", "Grup")} ({groupsList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShareTargetType("personal");
                    setShareSearch("");
                    if (!shareUserId && personalUsers[0]?.user_id) {
                      setShareUserId(personalUsers[0].user_id);
                    }
                  }}
                  className={`flex h-8 items-center justify-center gap-1.5 rounded-lg transition-colors cursor-pointer ${
                    shareTargetType === "personal"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-sub hover:text-ink"
                  }`}
                  data-testid="mom-send-tab-personal"
                >
                  <User size={13} />
                  <span>{t("hr_mom_tab_personal", "Personal")} ({personalUsers.length})</span>
                </button>
              </div>

              <div className="relative">
                <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
                <input
                  value={shareSearch}
                  onChange={(e) => setShareSearch(e.target.value)}
                  placeholder={shareTargetType === "group" ? t("hr_mom_search_group_ph", "Cari grup...") : t("hr_mom_search_personal_ph", "Cari rekan kerja atau divisi...")}
                  className="h-9 w-full rounded-xl border bg-surface2 pl-8 pr-3 text-xs outline-none focus:border-brand"
                />
              </div>

              {shareTargetType === "group" ? (
                filteredGroups.length === 0 ? (
                  <p className="rounded-xl border border-dashed p-3 text-xs text-sub text-center">
                    {groupsList.length === 0 ? t("hr_mom_no_groups", "Anda belum tergabung di grup mana pun.") : t("hr_mom_no_match_groups", "Tidak ada grup yang cocok.")}
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto scroll-thin space-y-1.5">
                    {filteredGroups.map((grp) => {
                      const active = shareGroupId === grp.id;
                      return (
                        <button
                          key={grp.id}
                          type="button"
                          onClick={() => setShareGroupId(grp.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
                            active ? "border-brand bg-brand/8 text-ink" : "bg-surface2/40 text-sub hover:text-ink"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Users size={13} className="shrink-0 text-brand" />
                            <span className="truncate">#{grp.name}</span>
                          </span>
                          <span className="text-[10.5px] font-semibold text-sub shrink-0">
                            {grp.group_type === "department" ? t("hr_mom_group_div", "Divisi") : t("hr_mom_tab_group", "Grup")}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : filteredPersonalUsers.length === 0 ? (
                <p className="rounded-xl border border-dashed p-3 text-xs text-sub text-center">
                  {t("hr_mom_no_match_users", "Tidak ada rekan yang cocok.")}
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto scroll-thin space-y-1.5">
                  {filteredPersonalUsers.map((u) => {
                    const active = shareUserId === u.user_id;
                    return (
                      <button
                        key={u.user_id}
                        type="button"
                        onClick={() => setShareUserId(u.user_id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
                          active ? "border-brand bg-brand/8 text-ink" : "bg-surface2/40 text-sub hover:text-ink"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Avatar user={u} size={22} showStatus={false} />
                          <span className="truncate">{u.name}</span>
                        </span>
                        {(u.department || u.job_title) && (
                          <span className="text-[10.5px] font-semibold text-sub truncate max-w-[120px] shrink-0">
                            {u.department || u.job_title}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-ink">{t("hr_mom_extra_note_lbl", "Catatan Pengirim (Opsional)")}</label>
              <input
                value={shareExtraNote}
                onChange={(e) => setShareExtraNote(e.target.value)}
                placeholder={t("hr_mom_extra_note_ph", "Mis. Mohon review untuk lanjut ke tahap offering")}
                className="h-9 w-full rounded-xl border bg-surface2 px-3 text-xs outline-none focus:border-brand"
              />
            </div>

            <DialogFooter className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShareMomOpen(false)}
                className="h-9 rounded-xl border bg-surface px-4 text-xs font-bold text-sub cursor-pointer"
              >
                {t("common_cancel", "Batal")}
              </button>
              <button
                type="submit"
                disabled={sendingMom || (shareTargetType === "group" ? !shareGroupId : !shareUserId)}
                className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                data-testid="confirm-send-mom-btn"
              >
                <Send size={13} />
                <span>
                  {sendingMom
                    ? t("hr_mom_sending", "Mengirim...")
                    : shareTargetType === "personal"
                    ? t("hr_mom_send_personal_btn", "Kirim ke Personal")
                    : t("hr_mom_send_group_btn", "Kirim ke Grup")}
                </span>
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}
