import { useEffect, useState } from "react";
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
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "../../components/ui/sheet";
import { AppSelect } from "../../components/ui/select";
import { DatePicker } from "../../components/ui/date-picker";
import {
  RECRUITMENT_STAGES,
  parseCurrencyInput,
  formatRupiah,
} from "../../lib/hrUtils";

const inp =
  "h-10 w-full rounded-xl border border-border bg-surface2/70 px-3 text-sm text-ink outline-none focus:border-brand";

const RECOMMENDATIONS = [
  ["", "Pilih rekomendasi"],
  ["Strong Hire", "Strong Hire (Sangat Direkomendasikan)"],
  ["Hire", "Hire (Direkomendasikan)"],
  ["Hold", "Hold (Pertimbangkan / Cadangan)"],
  ["No Hire", "No Hire (Belum Sesuai)"],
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

export default function CandidateMomDrawer({
  open,
  onOpenChange,
  candidate = null,
  divisions = [],
  onSaved,
  onOpenOffering,
  onOpenConvert,
}) {
  const isEdit = Boolean(candidate?.id);
  const [saving, setSaving] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    position: "",
    department: divisions[0] || "General",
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
  });

  useEffect(() => {
    if (!open) return;
    if (candidate) {
      setForm({
        name: candidate.name || "",
        email: candidate.email || "",
        phone: candidate.phone || "",
        position: candidate.position || "",
        department: candidate.department || divisions[0] || "General",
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
      });
    } else {
      setForm({
        name: "",
        email: "",
        phone: "",
        position: "",
        department: divisions[0] || "General",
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
      });
    }
  }, [open, candidate, divisions]);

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
      toast.success("Lampiran CV berhasil diunggah.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah CV."));
    } finally {
      setUploadingCv(false);
      e.target.value = "";
    }
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!form.name.trim()) return toast.error("Nama kandidat wajib diisi.");
    if (!form.position.trim()) return toast.error("Posisi yang dilamar wajib diisi.");

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        position: form.position.trim(),
        department: form.department || "General",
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
      };
      if (isEdit) {
        await api.patch(`/hr/candidates/${candidate.id}`, payload);
        toast.success("Profil kandidat & MOM interview berhasil disimpan.");
      } else {
        await api.post("/hr/candidates", payload);
        toast.success("Kandidat baru & MOM interview berhasil ditambahkan.");
      }
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menyimpan data kandidat."));
    } finally {
      setSaving(false);
    }
  };

  const avgScore = (() => {
    const vals = [form.scores.technical, form.scores.communication, form.scores.culture_fit].filter((v) => v > 0);
    if (!vals.length) return 0;
    return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  })();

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
                <span>{isEdit ? `MOM & Profil: ${candidate.name}` : "Tambah Kandidat & MOM Interview"}</span>
              </SheetTitle>
              <SheetDescription className="text-xs text-sub mt-0.5">
                Catat detail kandidat, keahlian, ekspektasi gaji, skor penilaian, CV, dan risalah interview (MOM).
              </SheetDescription>
            </div>
          </div>
          {isEdit && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => onOpenOffering?.(candidate)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand/40 bg-brand/[0.06] px-3 text-xs font-semibold text-brand hover:bg-brand hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Calculator size={13} />
                <span>Buat / Kirim Offering Gaji</span>
              </button>
              {!candidate.converted_user_id && (
                <button
                  type="button"
                  onClick={() => onOpenConvert?.(candidate)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserPlus size={13} />
                  <span>Konversi ke Karyawan Aktif</span>
                </button>
              )}
              {candidate.converted_user_id && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 size={13} />
                  Sudah Menjadi Karyawan Aktif
                </span>
              )}
            </div>
          )}
        </SheetHeader>

        <form onSubmit={handleSave} className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* Candidate Identity */}
            <section className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sub">Identitas & Pipeline</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Nama Kandidat <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Nama lengkap kandidat"
                    className={inp}
                    data-testid="cand-name-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">
                    Posisi Dilamar <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={form.position}
                    onChange={(e) => setForm((p) => ({ ...p, position: e.target.value }))}
                    placeholder="mis. Frontend Engineer"
                    className={inp}
                    data-testid="cand-position-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Email Kandidat</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="kandidat@email.com"
                    className={inp}
                    data-testid="cand-email-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">No. HP / WhatsApp</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="08xx"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Divisi Tujuan</label>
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
                  <label className="mb-1 block text-xs font-semibold text-sub">Tahap Rekrutmen</label>
                  <AppSelect
                    value={form.stage}
                    onChange={(e) => setForm((p) => ({ ...p, stage: e.target.value }))}
                    className={inp}
                    data-testid="cand-stage-select"
                  >
                    {RECRUITMENT_STAGES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </AppSelect>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Domisili / Lokasi</label>
                  <input
                    value={form.location}
                    onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                    placeholder="mis. Jakarta / Bandung"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Notice Period & Pengalaman</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={form.notice_period}
                      onChange={(e) => setForm((p) => ({ ...p, notice_period: e.target.value }))}
                      placeholder="1 Bulan / Segera"
                      className={inp}
                    />
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={form.experience_years}
                      onChange={(e) => setForm((p) => ({ ...p, experience_years: e.target.value }))}
                      placeholder="Thn exp"
                      className={`${inp} tabular-nums`}
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-sub">Keahlian / Skills (pisahkan dengan koma)</label>
                  <input
                    value={form.skillsText}
                    onChange={(e) => setForm((p) => ({ ...p, skillsText: e.target.value }))}
                    placeholder="mis. React, TypeScript, UI/UX, Leadership, SQL"
                    className={inp}
                  />
                </div>
              </div>
            </section>

            {/* Salary Benchmark & CV */}
            <section className="border-t border-border pt-4 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                Kompensasi & Lampiran CV
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Gaji Sebelumnya (Rp / bln)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.previous_salary ? Number(form.previous_salary).toLocaleString("id-ID") : ""}
                    onChange={(e) => setForm((p) => ({ ...p, previous_salary: parseCurrencyInput(e.target.value) }))}
                    placeholder="0"
                    className={`${inp} tabular-nums font-semibold`}
                    data-testid="cand-prev-salary-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Ekspektasi Gaji (Rp / bln)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.expected_salary ? Number(form.expected_salary).toLocaleString("id-ID") : ""}
                    onChange={(e) => setForm((p) => ({ ...p, expected_salary: parseCurrencyInput(e.target.value) }))}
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
                      <a
                        href={fileUrl(form.cv_attachment.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                      >
                        <Download size={11} />
                        <span>Unduh / Lihat CV</span>
                      </a>
                    </div>
                  ) : (
                    <span className="text-xs text-sub">Belum ada CV atau Portofolio terlampir</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {form.cv_attachment && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, cv_attachment: null }))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-sub hover:text-rose-600 cursor-pointer"
                      title="Hapus CV"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 whitespace-nowrap">
                    {uploadingCv ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                    <span>{uploadingCv ? "Mengunggah..." : form.cv_attachment ? "Ganti CV" : "Upload CV"}</span>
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
                <p className="text-[11px] font-bold uppercase tracking-wider text-sub">Skor Penilaian (1 – 5)</p>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-ink tabular-nums">
                  <Star size={13} className="text-amber-500 fill-amber-500" />
                  Rata-rata: {avgScore ? `${avgScore} / 5` : "Belum dinilai"}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <ScoreSelector
                  label="Kompetensi Teknis / Skill"
                  value={form.scores.technical}
                  onChange={(v) => setForm((p) => ({ ...p, scores: { ...p.scores, technical: v } }))}
                />
                <ScoreSelector
                  label="Komunikasi & Sikap"
                  value={form.scores.communication}
                  onChange={(v) => setForm((p) => ({ ...p, scores: { ...p.scores, communication: v } }))}
                />
                <ScoreSelector
                  label="Culture Fit & Motivasi"
                  value={form.scores.culture_fit}
                  onChange={(v) => setForm((p) => ({ ...p, scores: { ...p.scores, culture_fit: v } }))}
                />
              </div>
            </section>

            {/* Interview MOM Notes */}
            <section className="border-t border-border pt-4 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                Risalah Interview (MOM — Minutes of Meeting)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Tanggal Interview</label>
                  <DatePicker
                    showQuickPresets={false}
                    value={form.mom.interview_date}
                    onChange={(val) => setForm((p) => ({ ...p, mom: { ...p.mom, interview_date: val } }))}
                    placeholder="Pilih tanggal"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Pewawancara (Interviewer)</label>
                  <input
                    value={form.mom.interviewers}
                    onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, interviewers: e.target.value } }))}
                    placeholder="mis. Rina (HR), Budi (Lead)"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Rekomendasi</label>
                  <AppSelect
                    value={form.mom.recommendation}
                    onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, recommendation: e.target.value } }))}
                    className={inp}
                  >
                    {RECOMMENDATIONS.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </AppSelect>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Ringkasan Hasil Interview</label>
                <textarea
                  rows={2}
                  value={form.mom.summary}
                  onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, summary: e.target.value } }))}
                  placeholder="Ringkasan latar belakang pengalaman, portofolio, dan kecocokan posisi..."
                  className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Kelebihan (Strengths)</label>
                  <textarea
                    rows={3}
                    value={form.mom.strengths}
                    onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, strengths: e.target.value } }))}
                    placeholder="Poin positif yang menonjol saat interview..."
                    className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-sub">Catatan / Risiko (Concerns)</label>
                  <textarea
                    rows={3}
                    value={form.mom.concerns}
                    onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, concerns: e.target.value } }))}
                    placeholder="Area yang perlu perhatian atau klarifikasi lanjutan..."
                    className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-sub">Catatan Detail / Tindak Lanjut MOM</label>
                <textarea
                  rows={3}
                  value={form.mom.notes}
                  onChange={(e) => setForm((p) => ({ ...p, mom: { ...p.mom, notes: e.target.value } }))}
                  placeholder="Detail diskusi ekspektasi benefit, jadwal test, atau kesepakatan lainnya..."
                  className="w-full rounded-xl border border-border bg-surface2/70 p-3 text-xs text-ink outline-none focus:border-brand resize-none"
                />
              </div>
            </section>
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
              data-testid="cand-save-btn"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              <span>{isEdit ? "Simpan Perubahan MOM" : "Simpan Kandidat & MOM"}</span>
            </button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
