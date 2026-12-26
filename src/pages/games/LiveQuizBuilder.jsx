import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  GripVertical,
  Image as ImageIcon,
  Play,
  Plus,
  Save,
  Settings2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import {
  QUESTION_TYPE_META,
  QUIZ_CATEGORIES,
  createBlankQuestion,
} from "./liveQuizHelpers";

const DEFAULT_SCORING = {
  speed_bonus: true,
  streak_bonus: true,
  streak_step: 100,
  max_streak_bonus: 500,
  multiplier: 1,
  multi_select_mode: "exact",
};

function QuizPreviewModal({ open, onClose, quiz, startIndex = 0 }) {
  const [idx, setIdx] = useState(startIndex);
  const [picked, setPicked] = useState([]);
  const [typed, setTyped] = useState("");
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (open) {
      setIdx(startIndex);
      setPicked([]);
      setTyped("");
      setRevealed(false);
    }
  }, [open, startIndex]);

  if (!open) return null;
  const questions = quiz.questions || [];
  const q = questions[idx];

  const go = (nextIdx) => {
    setIdx(nextIdx);
    setPicked([]);
    setTyped("");
    setRevealed(false);
  };

  const portalTarget =
    typeof document !== "undefined" ? document.fullscreenElement || document.body : null;
  if (!portalTarget) return null;

  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-xs text-sub">
              Preview Kuis · Pertanyaan {questions.length ? idx + 1 : 0} dari {questions.length}
            </p>
            <h3 className="truncate text-base font-bold text-ink">{quiz.title || "Kuis Tanpa Judul"}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
            aria-label="Tutup preview"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {!q ? (
            <p className="py-12 text-center text-sm text-sub">Belum ada pertanyaan untuk ditampilkan.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sub tabular-nums">
                <span>{QUESTION_TYPE_META[q.question_type]?.label || q.question_type}</span>
                <span>
                  Timer {q.timer_duration} dtk · {q.points} poin
                </span>
              </div>

              <h4 className="text-xl sm:text-2xl font-bold text-ink leading-snug">
                {q.question_text || "(Teks pertanyaan belum diisi)"}
              </h4>

              {q.image_url && (
                <img
                  src={q.image_url}
                  alt="Ilustrasi pertanyaan"
                  referrerPolicy="no-referrer"
                  className="max-h-56 w-full rounded-2xl border border-border object-contain bg-surface2"
                />
              )}

              {q.question_type === "type_answer" ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder="Ketik jawaban simulasi peserta..."
                    className="h-12 w-full rounded-2xl border border-border bg-surface2 px-4 text-sm font-medium text-ink focus:border-brand"
                  />
                  {revealed && (
                    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
                      <strong>Jawaban diterima:</strong>{" "}
                      {(q.accepted_answers || []).filter(Boolean).join(", ") || "—"}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(q.answers || []).map((opt, aIdx) => {
                    const letter = String.fromCharCode(65 + aIdx);
                    const selected = picked.includes(opt.id);
                    const toggle = () => {
                      if (q.question_type === "multiple_select") {
                        setPicked((prev) =>
                          prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id]
                        );
                      } else {
                        setPicked([opt.id]);
                      }
                    };
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={toggle}
                        className={`flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition-all cursor-pointer ${
                          revealed
                            ? opt.is_correct
                              ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 text-ink"
                              : "border-border bg-surface opacity-60 text-sub"
                            : selected
                            ? "border-brand bg-brand/8 text-ink"
                            : "border-border bg-surface hover:bg-surface2 text-ink"
                        }`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface2 text-xs font-extrabold text-sub">
                          {letter}
                        </span>
                        <span className="flex-1 text-sm font-bold">
                          {opt.answer_text || `Pilihan ${letter}`}
                        </span>
                        {revealed && opt.is_correct && (
                          <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {revealed && q.explanation && (
                <div className="rounded-2xl border border-border bg-surface2/60 p-3.5 text-xs text-sub">
                  <strong className="text-ink">Penjelasan:</strong> {q.explanation}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3.5">
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
          >
            <Eye size={14} />
            {revealed ? "Sembunyikan Kunci" : "Lihat Kunci Jawaban"}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={idx <= 0}
              onClick={() => go(idx - 1)}
              className="inline-flex h-9 items-center rounded-xl border border-border px-3.5 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={idx >= questions.length - 1}
              onClick={() => go(idx + 1)}
              className="inline-flex h-9 items-center rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-hover disabled:opacity-40 cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>
    </div>,
    portalTarget
  );
}

export default function LiveQuizBuilder({
  initialQuiz,
  users = [],
  compact = false,
  onSaved,
  onBack,
  onStartLive,
}) {
  const [quizId, setQuizId] = useState(initialQuiz?.id || null);
  const [title, setTitle] = useState(initialQuiz?.title || "");
  const [description, setDescription] = useState(initialQuiz?.description || "");
  const [coverImage, setCoverImage] = useState(initialQuiz?.cover_image || "");
  const [category, setCategory] = useState(initialQuiz?.category || "Onboarding");
  const [status, setStatus] = useState(initialQuiz?.status || "draft");
  const [visibility, setVisibility] = useState(initialQuiz?.visibility || "organization");
  const [sharedWith, setSharedWith] = useState(initialQuiz?.shared_with || []);
  const [isTemplate, setIsTemplate] = useState(Boolean(initialQuiz?.is_template));
  const [defaultTimer, setDefaultTimer] = useState(initialQuiz?.default_timer || 20);
  const [defaultPoints, setDefaultPoints] = useState(initialQuiz?.default_points || 1000);
  const [scoringConfig, setScoringConfig] = useState({
    ...DEFAULT_SCORING,
    ...(initialQuiz?.scoring_config || {}),
  });
  const [randomizeQuestions, setRandomizeQuestions] = useState(Boolean(initialQuiz?.randomize_questions));
  const [randomizeAnswers, setRandomizeAnswers] = useState(Boolean(initialQuiz?.randomize_answers));
  const [questions, setQuestions] = useState(() =>
    Array.isArray(initialQuiz?.questions) && initialQuiz.questions.length > 0
      ? initialQuiz.questions
      : [createBlankQuestion(0, 20, 1000, "multiple_choice")]
  );

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewState, setPreviewState] = useState({ open: false, startIndex: 0 });
  const [saving, setSaving] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingQImg, setUploadingQImg] = useState(false);
  const [dragIdx, setDragIdx] = useState(null);
  const [sharedSearch, setSharedSearch] = useState("");

  const dirtyRef = useRef(false);
  const autosaveTimerRef = useRef(null);

  const activeQuestion = questions[selectedIdx] || questions[0] || null;

  const markDirty = () => {
    dirtyRef.current = true;
    setAutosaveStatus("Belum disimpan");
  };

  const buildPayload = (overrideStatus) => ({
    title: title.trim() || "Kuis Tanpa Judul",
    description: description.trim(),
    cover_image: coverImage.trim(),
    category,
    status: overrideStatus || status,
    visibility,
    shared_with: sharedWith,
    is_template: isTemplate,
    default_timer: Number(defaultTimer) || 20,
    default_points: Number(defaultPoints) || 1000,
    scoring_config: scoringConfig,
    randomize_questions: randomizeQuestions,
    randomize_answers: randomizeAnswers,
    questions: questions.map((q, idx) => ({ ...q, question_order: idx })),
  });

  const persistQuiz = async ({ silent = false, overrideStatus = null } = {}) => {
    if (!title.trim()) {
      if (!silent) toast.error("Judul kuis wajib diisi terlebih dahulu.");
      return null;
    }
    if (!silent) setSaving(true);
    setAutosaveStatus("Menyimpan...");
    try {
      const payload = buildPayload(overrideStatus);
      const res = quizId
        ? await api.put(`/live-quiz/quizzes/${quizId}`, payload)
        : await api.post("/live-quiz/quizzes", payload);
      const saved = res.data?.quiz;
      if (saved) {
        setQuizId(saved.id);
        setStatus(saved.status);
        dirtyRef.current = false;
        const hhmm = new Intl.DateTimeFormat("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date());
        setAutosaveStatus(`Tersimpan ${hhmm}`);
        onSaved?.(saved);
        if (!silent) {
          toast.success(
            overrideStatus === "published"
              ? "Kuis berhasil dipublikasikan!"
              : "Perubahan kuis tersimpan."
          );
        }
        return saved;
      }
      return null;
    } catch (err) {
      setAutosaveStatus("Gagal menyimpan");
      if (!silent) toast.error(errMsg(err, "Gagal menyimpan kuis."));
      return null;
    } finally {
      if (!silent) setSaving(false);
    }
  };

  // Debounced autosave for existing quizzes with a valid title
  useEffect(() => {
    if (!dirtyRef.current || !quizId || !title.trim()) return undefined;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      persistQuiz({ silent: true });
    }, 2200);
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [
    title,
    description,
    coverImage,
    category,
    visibility,
    sharedWith,
    isTemplate,
    defaultTimer,
    defaultPoints,
    scoringConfig,
    randomizeQuestions,
    randomizeAnswers,
    questions,
  ]);

  const updateQuestion = (idx, updater) => {
    markDirty();
    setQuestions((prev) =>
      prev.map((q, i) => (i === idx ? (typeof updater === "function" ? updater(q) : { ...q, ...updater }) : q))
    );
  };

  const handleChangeQuestionType = (nextType) => {
    if (!activeQuestion) return;
    const fresh = createBlankQuestion(selectedIdx, activeQuestion.timer_duration || defaultTimer, activeQuestion.points || defaultPoints, nextType);
    updateQuestion(selectedIdx, {
      ...fresh,
      id: activeQuestion.id,
      question_text: activeQuestion.question_text,
      image_url: activeQuestion.image_url,
      explanation: activeQuestion.explanation,
    });
  };

  const addQuestion = (type = "multiple_choice") => {
    markDirty();
    const nextQ = createBlankQuestion(questions.length, defaultTimer, defaultPoints, type);
    setQuestions((prev) => [...prev, nextQ]);
    setSelectedIdx(questions.length);
  };

  const duplicateQuestion = (idx) => {
    markDirty();
    const src = questions[idx];
    if (!src) return;
    const copyId = `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const clone = {
      ...JSON.parse(JSON.stringify(src)),
      id: copyId,
      answers: (src.answers || []).map((a, aIdx) => ({ ...a, id: `${copyId}_a${aIdx}` })),
    };
    const next = [...questions];
    next.splice(idx + 1, 0, clone);
    setQuestions(next);
    setSelectedIdx(idx + 1);
  };

  const deleteQuestion = (idx) => {
    if (questions.length <= 1) {
      toast.error("Minimal harus ada 1 pertanyaan di dalam kuis.");
      return;
    }
    markDirty();
    const next = questions.filter((_, i) => i !== idx);
    setQuestions(next);
    setSelectedIdx(Math.max(0, Math.min(idx, next.length - 1)));
  };

  const moveQuestion = (fromIdx, toIdx) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= questions.length) return;
    markDirty();
    const next = [...questions];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setQuestions(next);
    setSelectedIdx(toIdx);
  };

  const handleUploadImage = async (file, target) => {
    if (!file) return;
    if (target === "cover") setUploadingCover(true);
    else setUploadingQImg(true);
    try {
      const uploaded = await uploadFile(file);
      const url = uploaded?.id ? fileUrl(uploaded.id) : uploaded?.url || "";
      if (!url) throw new Error("URL gambar tidak tersedia");
      markDirty();
      if (target === "cover") setCoverImage(url);
      else updateQuestion(selectedIdx, { image_url: url });
      toast.success("Gambar berhasil diunggah.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunggah gambar."));
    } finally {
      if (target === "cover") setUploadingCover(false);
      else setUploadingQImg(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = sharedSearch.trim().toLowerCase();
    return (users || [])
      .filter((u) => u && u.user_id && !u.is_bot && u.status !== "deleted")
      .filter((u) => !q || String(u.name || "").toLowerCase().includes(q) || String(u.email || "").toLowerCase().includes(q))
      .slice(0, 30);
  }, [users, sharedSearch]);

  const estimatedTotalSec = useMemo(
    () => questions.reduce((sum, q) => sum + (Number(q.timer_duration) || 20), 0),
    [questions]
  );

  return (
    <div className="space-y-3.5" data-testid="live-quiz-builder">
      {/* Clean 2-Row Full-Width Toolbar — Zero Clipped Title */}
      <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-2xs space-y-2.5">
        {/* Row 1: Back + Unclipped Full-Width Quiz Title + Status */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
            aria-label="Kembali ke daftar kuis"
          >
            <ArrowLeft size={16} />
          </button>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              markDirty();
              setTitle(e.target.value);
            }}
            placeholder="Ketik judul kuis atau kuisioner Anda di sini..."
            data-testid="quiz-builder-title-input"
            className="h-10 min-w-[180px] flex-1 rounded-xl border border-border/80 bg-surface2/60 px-3.5 text-sm sm:text-base font-bold text-ink placeholder:font-medium placeholder:text-sub outline-none focus:border-brand focus:bg-surface"
          />
          <div className="hidden md:flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-sub tabular-nums whitespace-nowrap">
            <span>{questions.length} soal</span>
            <span>·</span>
            <span>{status === "published" ? "Published" : status === "archived" ? "Archived" : "Draft"}</span>
            {autosaveStatus && (
              <>
                <span>·</span>
                <span>{autosaveStatus}</span>
              </>
            )}
          </div>
        </div>

        {/* Row 2: Category + Builder Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <AppSelect
              value={category}
              onValueChange={(val) => {
                markDirty();
                setCategory(val);
              }}
              className="w-36 sm:w-40 h-9"
              options={QUIZ_CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                settingsOpen
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border bg-surface text-ink hover:bg-surface2"
              }`}
              data-testid="quiz-builder-settings-btn"
            >
              <Settings2 size={14} />
              Pengaturan
            </button>
            <button
              type="button"
              onClick={() => setPreviewState({ open: true, startIndex: selectedIdx })}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer whitespace-nowrap"
            >
              <Eye size={14} />
              Preview
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => persistQuiz({ silent: false })}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              data-testid="quiz-builder-save-draft-btn"
            >
              <Save size={14} />
              Simpan
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                const saved = await persistQuiz({ silent: false, overrideStatus: "published" });
                if (saved && onStartLive) {
                  onStartLive(saved);
                }
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-xs hover:bg-brand-hover disabled:opacity-50 cursor-pointer whitespace-nowrap"
              data-testid="quiz-builder-publish-start-btn"
            >
              <Play size={13} className="fill-current" />
              Simpan &amp; Mulai Live
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Quiz Settings & Scoring Drawer */}
      {settingsOpen && (
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">Informasi, Visibilitas &amp; Sistem Skor Kuis</h3>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="text-xs font-semibold text-sub hover:text-ink cursor-pointer"
            >
              Tutup
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">Deskripsi Kuis</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => {
                    markDirty();
                    setDescription(e.target.value);
                  }}
                  placeholder="Jelaskan topik dan tujuan kuis ini..."
                  className="w-full rounded-xl border border-border bg-surface2 px-3 py-2 text-xs text-ink outline-none focus:border-brand"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-sub">Kategori</label>
                  <AppSelect
                    value={category}
                    onValueChange={(val) => {
                      markDirty();
                      setCategory(val);
                    }}
                    className="w-full h-10"
                    options={QUIZ_CATEGORIES.map((c) => ({ value: c, label: c }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-sub">Visibilitas</label>
                  <AppSelect
                    value={visibility}
                    onValueChange={(val) => {
                      markDirty();
                      setVisibility(val);
                    }}
                    className="w-full h-10"
                    options={[
                      { value: "organization", label: "Organisasi (Semua Anggota Room)" },
                      { value: "private", label: "Privat (Hanya Saya)" },
                      { value: "shared", label: "Shared (Pilih Anggota)" },
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-sub">Status</label>
                  <AppSelect
                    value={status}
                    onValueChange={(val) => {
                      markDirty();
                      setStatus(val);
                    }}
                    className="w-full h-10"
                    options={[
                      { value: "draft", label: "Draft" },
                      { value: "published", label: "Published" },
                      { value: "archived", label: "Archived" },
                    ]}
                  />
                </div>
              </div>
            </div>

            {/* Cover Image Upload */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-sub">Cover Kuis (Opsional)</label>
              <div className="relative flex h-28 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-surface2">
                {coverImage ? (
                  <>
                    <img
                      src={coverImage}
                      alt="Cover kuis"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        markDirty();
                        setCoverImage("");
                      }}
                      className="absolute top-2 right-2 rounded-lg bg-slate-900/75 p-1 text-white hover:bg-rose-600 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </>
                ) : (
                  <label className="flex cursor-pointer flex-col items-center gap-1 text-xs text-sub hover:text-ink">
                    <Upload size={18} />
                    <span>{uploadingCover ? "Mengunggah..." : "Upload Cover"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadImage(e.target.files?.[0], "cover")}
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          {visibility === "shared" && (
            <div className="rounded-xl border border-border bg-surface2/50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">Bagikan ke Anggota Tertentu ({sharedWith.length} dipilih)</span>
                <input
                  type="text"
                  value={sharedSearch}
                  onChange={(e) => setSharedSearch(e.target.value)}
                  placeholder="Cari nama anggota..."
                  className="h-8 rounded-lg border border-border bg-surface px-2.5 text-xs text-ink outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {filteredUsers.map((u) => {
                  const active = sharedWith.includes(u.user_id);
                  return (
                    <button
                      key={u.user_id}
                      type="button"
                      onClick={() => {
                        markDirty();
                        setSharedWith((prev) =>
                          prev.includes(u.user_id)
                            ? prev.filter((id) => id !== u.user_id)
                            : [...prev, u.user_id]
                        );
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        active
                          ? "border-brand bg-brand text-white"
                          : "border-border bg-surface text-ink hover:bg-surface2"
                      }`}
                    >
                      {u.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Scoring & Randomization */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-t border-border/70 pt-4">
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Timer Default (detik)</label>
              <input
                type="number"
                min={5}
                max={180}
                value={defaultTimer}
                onChange={(e) => {
                  markDirty();
                  setDefaultTimer(Number(e.target.value) || 20);
                }}
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs font-bold text-ink tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">Poin Default</label>
              <input
                type="number"
                min={0}
                max={10000}
                step={100}
                value={defaultPoints}
                onChange={(e) => {
                  markDirty();
                  setDefaultPoints(Number(e.target.value) || 1000);
                }}
                className="h-9 w-full rounded-xl border border-border bg-surface2 px-3 text-xs font-bold text-ink tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-sub">Multiplier Poin</label>
              <AppSelect
                value={String(scoringConfig.multiplier)}
                onValueChange={(val) => {
                  markDirty();
                  setScoringConfig((s) => ({ ...s, multiplier: Number(val) }));
                }}
                className="w-full h-10"
                options={[
                  { value: "1", label: "1x Standar" },
                  { value: "1.5", label: "1.5x Tantangan" },
                  { value: "2", label: "2x Double Points" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-sub">Penilaian Multi Pilih</label>
              <AppSelect
                value={scoringConfig.multi_select_mode}
                onValueChange={(val) => {
                  markDirty();
                  setScoringConfig((s) => ({ ...s, multi_select_mode: val }));
                }}
                className="w-full h-10"
                options={[
                  { value: "exact", label: "Semua Benar (Default)" },
                  { value: "partial", label: "Skor Parsial" },
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-ink">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={scoringConfig.speed_bonus}
                onChange={(e) => {
                  markDirty();
                  setScoringConfig((s) => ({ ...s, speed_bonus: e.target.checked }));
                }}
              />
              Skor berbasis kecepatan respon
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={scoringConfig.streak_bonus}
                onChange={(e) => {
                  markDirty();
                  setScoringConfig((s) => ({ ...s, streak_bonus: e.target.checked }));
                }}
              />
              Bonus streak berturut-turut (+{scoringConfig.streak_step}/streak)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={randomizeQuestions}
                onChange={(e) => {
                  markDirty();
                  setRandomizeQuestions(e.target.checked);
                }}
              />
              Acak urutan pertanyaan
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={randomizeAnswers}
                onChange={(e) => {
                  markDirty();
                  setRandomizeAnswers(e.target.checked);
                }}
              />
              Acak urutan jawaban
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isTemplate}
                onChange={(e) => {
                  markDirty();
                  setIsTemplate(e.target.checked);
                }}
              />
              Simpan sebagai Template Reusable
            </label>
          </div>
        </div>
      )}

      {/* Compact Embedded Mode: Horizontal Question Strip + Full-Width Editor (Zero Clipping) */}
      {/* Fullscreen/Standalone Mode: Spacious Split 12-Col Layout */}
      <div className={compact ? "space-y-3.5" : "grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"}>
        {/* Question List Rail / Compact Strip */}
        <aside
          className={
            compact
              ? "rounded-2xl border border-border bg-surface p-3 space-y-2.5"
              : "lg:col-span-4 flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5"
          }
        >
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-ink whitespace-nowrap">
                  Daftar Pertanyaan ({questions.length})
                </span>
                {compact && (
                  <span className="text-[11px] font-medium text-sub tabular-nums whitespace-nowrap">
                    · ~{Math.max(1, Math.ceil(estimatedTotalSec / 60))} mnt
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => addQuestion("multiple_choice")}
                data-testid="quiz-builder-add-question-btn"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 text-xs font-bold text-white hover:bg-brand-hover cursor-pointer whitespace-nowrap"
              >
                <Plus size={13} />
                Tambah
              </button>
            </div>

            <div
              className={
                compact
                  ? "flex items-stretch gap-2 overflow-x-auto pb-1"
                  : "space-y-2 max-h-[340px] overflow-y-auto pr-0.5"
              }
            >
              {questions.map((q, idx) => {
                const active = idx === selectedIdx;
                return (
                  <div
                    key={q.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null && dragIdx !== idx) {
                        moveQuestion(dragIdx, idx);
                      }
                      setDragIdx(null);
                    }}
                    onClick={() => setSelectedIdx(idx)}
                    className={`group flex items-start gap-2 rounded-xl border p-2.5 transition-colors cursor-pointer ${
                      compact ? "w-[220px] shrink-0" : "min-w-0"
                    } ${
                      active
                        ? "border-brand bg-brand/8"
                        : "border-border bg-surface hover:bg-surface2/70"
                    }`}
                  >
                    <span className="mt-0.5 text-sub cursor-grab shrink-0" title="Tarik untuk ubah urutan">
                      <GripVertical size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1 text-[11px] text-sub tabular-nums">
                        <span className={`truncate font-bold ${active ? "text-brand" : "text-ink"}`}>
                          #{idx + 1} · {QUESTION_TYPE_META[q.question_type]?.short}
                        </span>
                        <span className="shrink-0">{q.timer_duration}s</span>
                      </div>
                      <p className="mt-0.5 truncate text-xs font-medium text-ink">
                        {q.question_text || "(Pertanyaan belum diisi)"}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveQuestion(idx, idx - 1);
                        }}
                        className="p-1 text-sub hover:text-ink disabled:opacity-25 cursor-pointer"
                        aria-label="Naikkan pertanyaan"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === questions.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveQuestion(idx, idx + 1);
                        }}
                        className="p-1 text-sub hover:text-ink disabled:opacity-25 cursor-pointer"
                        aria-label="Turunkan pertanyaan"
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateQuestion(idx);
                        }}
                        className="p-1 text-sub hover:text-ink cursor-pointer"
                        aria-label="Duplikasi pertanyaan"
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteQuestion(idx);
                        }}
                        className="p-1 text-sub hover:text-rose-600 cursor-pointer"
                        aria-label="Hapus pertanyaan"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {!compact && (
              <button
                type="button"
                onClick={() => addQuestion("multiple_choice")}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface2/40 text-xs font-semibold text-sub transition-colors hover:border-brand hover:bg-brand/5 hover:text-brand cursor-pointer"
              >
                <Plus size={14} />
                Tambah Pertanyaan Baru
              </button>
            )}
          </div>

          {/* Quick Quiz Summary & Toggles */}
          <div
            className={
              compact
                ? "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-border/80 bg-surface2/45 px-3 py-2 text-xs text-ink"
                : "rounded-xl border border-border/80 bg-surface2/45 p-3 space-y-2.5"
            }
          >
            {!compact && (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-ink">Ringkasan Cepat</span>
                <span className="font-semibold text-sub tabular-nums whitespace-nowrap">
                  ~{Math.max(1, Math.ceil(estimatedTotalSec / 60))} mnt · {questions.length} soal
                </span>
              </div>
            )}
            <div className={compact ? "flex flex-wrap items-center gap-x-4 gap-y-1.5" : "space-y-1.5 text-xs text-ink"}>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scoringConfig.speed_bonus}
                  onChange={(e) => {
                    markDirty();
                    setScoringConfig((s) => ({ ...s, speed_bonus: e.target.checked }));
                  }}
                />
                <span>Bonus poin kecepatan jawab</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={randomizeQuestions}
                  onChange={(e) => {
                    markDirty();
                    setRandomizeQuestions(e.target.checked);
                  }}
                />
                <span>Acak urutan pertanyaan</span>
              </label>
            </div>
          </div>
        </aside>

        {/* Active Question Workspace — Full Width in Compact Mode */}
        {activeQuestion && (
          <div
            className={`${
              compact ? "w-full p-4 space-y-4" : "lg:col-span-8 p-4 sm:p-5 space-y-4"
            } min-w-0 rounded-2xl border border-border bg-surface`}
          >
            {/* Type, Timer, Points Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-sub">Tipe Pertanyaan</label>
                <AppSelect
                  value={activeQuestion.question_type}
                  onValueChange={(val) => handleChangeQuestionType(val)}
                  data-testid="quiz-builder-question-type"
                  className="w-full h-9"
                  options={Object.values(QUESTION_TYPE_META).map((m) => ({
                    value: m.id,
                    label: m.label,
                  }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-sub">Durasi Timer</label>
                <AppSelect
                  value={String(activeQuestion.timer_duration)}
                  onValueChange={(val) =>
                    updateQuestion(selectedIdx, { timer_duration: Number(val) })
                  }
                  className="w-full h-9 tabular-nums"
                  options={[5, 10, 15, 20, 30, 45, 60, 90, 120].map((sec) => ({
                    value: String(sec),
                    label: `${sec} detik`,
                  }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-sub">Poin Maksimal</label>
                <AppSelect
                  value={String(activeQuestion.points)}
                  onValueChange={(val) =>
                    updateQuestion(selectedIdx, { points: Number(val) })
                  }
                  className="w-full h-9 tabular-nums"
                  options={[0, 500, 1000, 1500, 2000].map((pt) => ({
                    value: String(pt),
                    label: `${pt.toLocaleString("id-ID")} poin`,
                  }))}
                />
              </div>
            </div>

            {/* Question Text + Optional Media Inline */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-sub">
                  Pertanyaan #{selectedIdx + 1}
                </label>
                {!activeQuestion.image_url && (
                  <label className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-dashed border-border bg-surface2/60 px-2.5 text-[11px] font-semibold text-sub hover:border-brand hover:text-ink cursor-pointer">
                    <ImageIcon size={12} />
                    {uploadingQImg ? "Mengunggah..." : "Tambah Gambar"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadImage(e.target.files?.[0], "question")}
                    />
                  </label>
                )}
              </div>
              <textarea
                rows={2}
                value={activeQuestion.question_text}
                onChange={(e) =>
                  updateQuestion(selectedIdx, { question_text: e.target.value })
                }
                placeholder="Tulis pertanyaan yang jelas dan menarik untuk peserta..."
                data-testid="quiz-builder-question-text"
                className="w-full rounded-2xl border border-border bg-surface2 px-3.5 py-2.5 text-sm sm:text-base font-semibold text-ink placeholder:font-normal placeholder:text-sub outline-none focus:border-brand"
              />
              {activeQuestion.image_url && (
                <div className="relative inline-block overflow-hidden rounded-xl border border-border bg-surface2">
                  <img
                    src={activeQuestion.image_url}
                    alt="Media pertanyaan"
                    referrerPolicy="no-referrer"
                    className="h-24 w-44 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => updateQuestion(selectedIdx, { image_url: "" })}
                    className="absolute top-1.5 right-1.5 rounded-lg bg-slate-900/80 p-1 text-white hover:bg-rose-600 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                </div>
              )}
            </div>

            {/* Answer Editor by Question Type */}
            {activeQuestion.question_type === "type_answer" ? (
              <div className="space-y-3 rounded-2xl border border-border bg-surface2/40 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-ink">Daftar Jawaban yang Diterima</p>
                    <p className="text-[11px] text-sub">
                      Tambahkan variasi ejaan atau singkatan yang dianggap benar.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestion(selectedIdx, (q) => ({
                        ...q,
                        accepted_answers: [...(q.accepted_answers || []), ""],
                      }))
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                  >
                    <Plus size={12} /> Tambah Variasi
                  </button>
                </div>

                <div className="space-y-2">
                  {(activeQuestion.accepted_answers?.length ? activeQuestion.accepted_answers : [""]).map(
                    (ans, aIdx) => (
                      <div key={aIdx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={ans}
                          onChange={(e) => {
                            const nextArr = [...(activeQuestion.accepted_answers || [""])];
                            nextArr[aIdx] = e.target.value;
                            updateQuestion(selectedIdx, { accepted_answers: nextArr });
                          }}
                          placeholder={`Jawaban benar #${aIdx + 1}`}
                          className="h-10 flex-1 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-ink outline-none focus:border-brand"
                        />
                        {(activeQuestion.accepted_answers || []).length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextArr = (activeQuestion.accepted_answers || []).filter((_, i) => i !== aIdx);
                              updateQuestion(selectedIdx, { accepted_answers: nextArr });
                            }}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-sub hover:bg-surface hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    )
                  )}
                </div>

                <div className="flex flex-wrap gap-5 pt-1 text-xs text-ink">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!activeQuestion.case_sensitive}
                      onChange={(e) =>
                        updateQuestion(selectedIdx, { case_sensitive: !e.target.checked })
                      }
                    />
                    Abaikan huruf besar/kecil (case-insensitive)
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeQuestion.normalize_whitespace !== false}
                      onChange={(e) =>
                        updateQuestion(selectedIdx, { normalize_whitespace: e.target.checked })
                      }
                    />
                    Normalisasi spasi ekstra
                  </label>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    Opsi Jawaban{" "}
                    <span className="font-normal text-sub">
                      (
                      {activeQuestion.question_type === "multiple_select"
                        ? "centang semua jawaban benar"
                        : "klik centang untuk menandai 1 jawaban benar"}
                      )
                    </span>
                  </span>
                  {activeQuestion.question_type !== "true_false" &&
                    (activeQuestion.answers || []).length < 4 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextOrder = (activeQuestion.answers || []).length;
                          updateQuestion(selectedIdx, (q) => ({
                            ...q,
                            answers: [
                              ...(q.answers || []),
                              {
                                id: `${q.id}_a${Date.now().toString(36)}`,
                                answer_text: "",
                                is_correct: false,
                                answer_order: nextOrder,
                              },
                            ],
                          }));
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                      >
                        <Plus size={12} /> Tambah Opsi
                      </button>
                    )}
                </div>

                <div className={`grid gap-2.5 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 md:grid-cols-2"}`}>
                  {(activeQuestion.answers || []).map((opt, aIdx) => {
                    const letter = String.fromCharCode(65 + aIdx);
                    const toggleCorrect = () => {
                      updateQuestion(selectedIdx, (q) => ({
                        ...q,
                        answers: (q.answers || []).map((a, i) => {
                          if (q.question_type === "multiple_select") {
                            return i === aIdx ? { ...a, is_correct: !a.is_correct } : a;
                          }
                          return { ...a, is_correct: i === aIdx };
                        }),
                      }));
                    };
                    return (
                      <div
                        key={opt.id}
                        className={`flex min-w-0 items-center gap-2 rounded-2xl border-2 px-3 py-2 transition-colors ${
                          opt.is_correct
                            ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/12"
                            : "border-border bg-surface"
                        }`}
                      >
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                            opt.is_correct
                              ? "bg-emerald-500 text-white"
                              : "bg-surface2 text-sub"
                          }`}
                        >
                          {letter}
                        </span>
                        <input
                          type="text"
                          value={opt.answer_text}
                          readOnly={activeQuestion.question_type === "true_false"}
                          onChange={(e) =>
                            updateQuestion(selectedIdx, (q) => ({
                              ...q,
                              answers: (q.answers || []).map((a, i) =>
                                i === aIdx ? { ...a, answer_text: e.target.value } : a
                              ),
                            }))
                          }
                          placeholder={`Pilihan ${letter}...`}
                          className="h-9 min-w-0 flex-1 bg-transparent text-xs sm:text-sm font-semibold text-ink placeholder:font-normal placeholder:text-sub outline-none"
                        />
                        <button
                          type="button"
                          onClick={toggleCorrect}
                          title={opt.is_correct ? "Jawaban benar" : "Tandai sebagai benar"}
                          className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            opt.is_correct
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-border bg-surface2/70 text-sub hover:border-emerald-500 hover:text-emerald-600"
                          }`}
                        >
                          <Check size={13} strokeWidth={2.8} />
                          <span>{opt.is_correct ? "Benar" : "Tandai"}</span>
                        </button>
                        {activeQuestion.question_type !== "true_false" &&
                          (activeQuestion.answers || []).length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion(selectedIdx, (q) => ({
                                  ...q,
                                  answers: (q.answers || []).filter((_, i) => i !== aIdx),
                                }))
                              }
                              className="p-1 text-sub hover:text-rose-600 cursor-pointer"
                              aria-label="Hapus opsi"
                            >
                              <X size={13} />
                            </button>
                          )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional Explanation */}
            <div className="space-y-1.5 border-t border-border/70 pt-4">
              <label className="block text-xs font-semibold text-sub">
                Penjelasan Jawaban (Opsional — tampil saat kunci jawaban dibuka)
              </label>
              <input
                type="text"
                value={activeQuestion.explanation || ""}
                onChange={(e) =>
                  updateQuestion(selectedIdx, { explanation: e.target.value })
                }
                placeholder="Tambahkan ringkasan singkat kenapa jawaban tersebut benar..."
                className="h-10 w-full rounded-xl border border-border bg-surface2 px-3.5 text-xs text-ink placeholder:text-sub outline-none focus:border-brand"
              />
            </div>
          </div>
        )}
      </div>

      <QuizPreviewModal
        open={previewState.open}
        startIndex={previewState.startIndex}
        quiz={buildPayload()}
        onClose={() => setPreviewState({ open: false, startIndex: 0 })}
      />
    </div>
  );
}
