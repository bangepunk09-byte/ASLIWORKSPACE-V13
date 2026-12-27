import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { WebSocket, WebSocketServer } from "ws";
import * as XLSX from "xlsx";

export type QuizStatus = "draft" | "published" | "archived";
export type QuizVisibility = "private" | "organization" | "shared";
export type QuestionType = "multiple_choice" | "true_false" | "multiple_select" | "type_answer";
export type SessionStatus =
  | "scheduled"
  | "lobby"
  | "question"
  | "answer_reveal"
  | "leaderboard"
  | "paused"
  | "finished";
export type ParticipantConnectionStatus = "JOINING" | "READY" | "DISCONNECTED" | "RECONNECTED";

export interface LiveQuizAnswerOption {
  id: string;
  answer_text: string;
  is_correct: boolean;
  answer_order: number;
}

export interface LiveQuizQuestion {
  id: string;
  question_text: string;
  question_type: QuestionType;
  points: number;
  timer_duration: number;
  image_url: string;
  explanation: string;
  question_order: number;
  answers: LiveQuizAnswerOption[];
  accepted_answers: string[];
  case_sensitive: boolean;
  normalize_whitespace: boolean;
}

export interface LiveQuizScoringConfig {
  speed_bonus: boolean;
  streak_bonus: boolean;
  streak_step: number;
  max_streak_bonus: number;
  multiplier: number;
  multi_select_mode: "exact" | "partial";
}

export interface LiveQuiz {
  id: string;
  tenant_id: string;
  title: string;
  description: string;
  cover_image: string;
  category: string;
  status: QuizStatus;
  visibility: QuizVisibility;
  shared_with: string[];
  is_template: boolean;
  default_timer: number;
  default_points: number;
  scoring_config: LiveQuizScoringConfig;
  randomize_questions: boolean;
  randomize_answers: boolean;
  questions: LiveQuizQuestion[];
  created_by: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface LiveQuizSessionSettings {
  allow_late_join: boolean;
  require_name: boolean;
  randomize_names: boolean;
  max_participants: number;
  mode: "individual" | "team";
  team_names: string[];
  game_flow: "manual" | "automatic";
  auto_reveal_seconds: number;
  auto_leaderboard_seconds: number;
  show_leaderboard: boolean;
  confirm_before_start: boolean;
  blocked_nicknames: string[];
}

export interface LiveQuizParticipant {
  id: string;
  token: string;
  user_id: string | null;
  display_name: string;
  avatar_id?: number | null;
  avatar_url?: string | null;
  team_name: string | null;
  total_score: number;
  current_rank: number;
  previous_rank: number;
  rank_delta: number;
  streak: number;
  max_streak?: number;
  correct_answers: number;
  incorrect_answers: number;
  unanswered_questions: number;
  total_response_time_ms: number;
  average_response_time_ms: number;
  connection_status: ParticipantConnectionStatus;
  joined_at: string;
  last_seen_at: string;
  last_question_points: number;
  last_question_correct: boolean | null;
  powerups_used?: {
    double_points?: boolean;
    fifty_fifty?: boolean;
  };
  active_double_points_question_id?: string | null;
  fifty_fifty_eliminated?: Record<string, string[]>;
}

export interface LiveQuizParticipantAnswer {
  id: string;
  session_id: string;
  participant_id: string;
  question_id: string;
  selected_answer: string | string[];
  is_correct: boolean;
  response_time_ms: number;
  points_earned: number;
  streak_bonus: number;
  double_points_applied?: boolean;
  submitted_at: string;
}

export type LiveQuizBadgeId =
  | "champion"
  | "podium"
  | "sharpshooter"
  | "speedster"
  | "streak_master";

export interface LiveQuizUserBadgeRecord {
  id: string;
  session_id: string;
  quiz_id: string;
  quiz_title: string;
  user_id: string;
  badge_id: LiveQuizBadgeId;
  month: string;
  score: number;
  rank: number;
  awarded_at: string;
}

export interface LiveQuizSession {
  id: string;
  tenant_id: string;
  quiz_id: string;
  quiz_title: string;
  quiz_category: string;
  host_id: string;
  host_name: string;
  game_pin: string;
  session_status: SessionStatus;
  phase_before_pause: SessionStatus | null;
  scheduled_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
  settings: LiveQuizSessionSettings;
  scoring_config: LiveQuizScoringConfig;
  questions_snapshot: LiveQuizQuestion[];
  current_question_index: number;
  question_started_at_ms: number | null;
  question_duration_ms: number;
  reveal_ends_at_ms?: number | null;
  paused_at_ms: number | null;
  remaining_ms_on_pause: number | null;
  participants: LiveQuizParticipant[];
  answers: LiveQuizParticipantAnswer[];
  summary: Record<string, any> | null;
}

export interface LiveQuizDeps {
  db: Record<string, any>;
  getReqUser: (req: Request) => any;
  saveDbToFile: () => void;
  getActiveRoomSlug: () => string;
  getAllRoomSlugs: () => string[];
  getRoomDb: (slug: string) => Record<string, any> | undefined;
  runInRoom: <T>(slug: string, fn: () => T) => T;
  verifyAuthenticatedUserFromToken: (token: string | null) => any;
  parseCookies: (cookieHeader?: string) => Record<string, string>;
  liveQuizWss: WebSocketServer;
}

const VALID_STATUSES = new Set<QuizStatus>(["draft", "published", "archived"]);
const VALID_VISIBILITIES = new Set<QuizVisibility>(["private", "organization", "shared"]);
const VALID_Q_TYPES = new Set<QuestionType>([
  "multiple_choice",
  "true_false",
  "multiple_select",
  "type_answer",
]);

const DEFAULT_SCORING_CONFIG: LiveQuizScoringConfig = {
  speed_bonus: true,
  streak_bonus: true,
  streak_step: 100,
  max_streak_bonus: 500,
  multiplier: 1,
  multi_select_mode: "exact",
};

const DEFAULT_SESSION_SETTINGS: LiveQuizSessionSettings = {
  allow_late_join: true,
  require_name: true,
  randomize_names: false,
  max_participants: 100,
  mode: "individual",
  team_names: ["Tim Merah", "Tim Biru", "Tim Hijau", "Tim Kuning"],
  game_flow: "automatic",
  auto_reveal_seconds: 3,
  auto_leaderboard_seconds: 5,
  show_leaderboard: true,
  confirm_before_start: false,
  blocked_nicknames: [],
};

export const LIVE_QUIZ_BADGE_CATALOG: Record<
  LiveQuizBadgeId,
  { id: LiveQuizBadgeId; label: string; description: string; tone: string }
> = {
  champion: {
    id: "champion",
    label: "Juara #1",
    description: "Meraih peringkat pertama di podium Live Quiz.",
    tone: "amber",
  },
  podium: {
    id: "podium",
    label: "Top 3 Podium",
    description: "Finis di 3 besar podium Live Quiz.",
    tone: "sky",
  },
  sharpshooter: {
    id: "sharpshooter",
    label: "Akurasi 100%",
    description: "Menjawab semua pertanyaan dengan benar tanpa salah (min. 3 soal).",
    tone: "emerald",
  },
  speedster: {
    id: "speedster",
    label: "Kilat",
    description: "Rata-rata waktu jawab ≤ 3,5 detik dengan jawaban benar.",
    tone: "violet",
  },
  streak_master: {
    id: "streak_master",
    label: "Hot Streak",
    description: "Menjawab benar 3 kali atau lebih berturut-turut.",
    tone: "rose",
  },
};

const RANDOM_ADJECTIVES = [
  "Cerdas", "Kilat", "Tangguh", "Cepat", "Brilian", "Gesit", "Sigap", "Hebat",
  "Kreatif", "Lincah", "Berani", "Fokus", "Juara", "Santai", "Muda", "Gagah",
];
const RANDOM_NOUNS = [
  "Elang", "Harimau", "Lumba", "Garuda", "Kijang", "Rajawali", "Komodo", "Naga",
  "Rubah", "Serigala", "Merpati", "Kancil", "Singa", "Macan", "Paus", "Panda",
];

function sanitizeSafeUrl(raw: any): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (s.startsWith("/api/files/") || s.startsWith("/assets/") || s.startsWith("/src/assets/")) {
    if (s.includes("..") || s.includes("\\")) return "";
    return s;
  }
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {
    return "";
  }
  return "";
}

function clampNum(raw: any, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function isAdminUser(user: any): boolean {
  const role = String(user?.role || "").toLowerCase();
  return role === "admin" || role === "super_admin";
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeScoringConfig(raw: any): LiveQuizScoringConfig {
  const r = raw && typeof raw === "object" ? raw : {};
  return {
    speed_bonus: r.speed_bonus !== false,
    streak_bonus: r.streak_bonus !== false,
    streak_step: clampNum(r.streak_step, 0, 500, DEFAULT_SCORING_CONFIG.streak_step),
    max_streak_bonus: clampNum(r.max_streak_bonus, 0, 2000, DEFAULT_SCORING_CONFIG.max_streak_bonus),
    multiplier: Math.max(0.5, Math.min(3, Number(r.multiplier) || 1)),
    multi_select_mode: r.multi_select_mode === "partial" ? "partial" : "exact",
  };
}

function normalizeSessionSettings(raw: any): LiveQuizSessionSettings {
  const r = raw && typeof raw === "object" ? raw : {};
  const rawTeams = Array.isArray(r.team_names)
    ? r.team_names.map((t: any) => String(t || "").trim().slice(0, 32)).filter(Boolean).slice(0, 8)
    : [];
  const rawBlocked = Array.isArray(r.blocked_nicknames)
    ? r.blocked_nicknames.map((b: any) => String(b || "").trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 50)
    : [];
  return {
    allow_late_join: r.allow_late_join !== false,
    require_name: r.require_name !== false,
    randomize_names: r.randomize_names === true,
    max_participants: clampNum(r.max_participants, 2, 500, DEFAULT_SESSION_SETTINGS.max_participants),
    mode: r.mode === "team" ? "team" : "individual",
    team_names: rawTeams.length >= 2 ? rawTeams : [...DEFAULT_SESSION_SETTINGS.team_names],
    game_flow: r.game_flow === "automatic" ? "automatic" : "manual",
    auto_reveal_seconds: clampNum(r.auto_reveal_seconds, 2, 15, DEFAULT_SESSION_SETTINGS.auto_reveal_seconds),
    auto_leaderboard_seconds: clampNum(r.auto_leaderboard_seconds, 3, 20, DEFAULT_SESSION_SETTINGS.auto_leaderboard_seconds),
    show_leaderboard: r.show_leaderboard !== false,
    confirm_before_start: r.confirm_before_start === true,
    blocked_nicknames: rawBlocked,
  };
}

function normalizeQuestion(raw: any, index: number, defaultTimer = 20, defaultPoints = 1000): LiveQuizQuestion {
  const qType: QuestionType = VALID_Q_TYPES.has(raw?.question_type)
    ? raw.question_type
    : "multiple_choice";
  const qId = String(raw?.id || "").trim() || generateId("q");
  let answers: LiveQuizAnswerOption[] = [];

  if (qType === "true_false") {
    const rawAns = Array.isArray(raw?.answers) ? raw.answers : [];
    const trueOpt = rawAns[0];
    const falseOpt = rawAns[1];
    const trueCorrect = trueOpt ? Boolean(trueOpt.is_correct) : true;
    const falseCorrect = !trueCorrect && Boolean(falseOpt?.is_correct);
    answers = [
      {
        id: String(trueOpt?.id || "").trim() || `${qId}_true`,
        answer_text: String(trueOpt?.answer_text || "Benar").trim().slice(0, 120) || "Benar",
        is_correct: trueCorrect || (!trueCorrect && !falseCorrect),
        answer_order: 0,
      },
      {
        id: String(falseOpt?.id || "").trim() || `${qId}_false`,
        answer_text: String(falseOpt?.answer_text || "Salah").trim().slice(0, 120) || "Salah",
        is_correct: falseCorrect,
        answer_order: 1,
      },
    ];
  } else if (qType === "type_answer") {
    answers = [];
  } else {
    const rawAns = Array.isArray(raw?.answers) ? raw.answers : [];
    answers = rawAns.slice(0, 4).map((a: any, aIdx: number) => ({
      id: String(a?.id || "").trim() || `${qId}_a${aIdx}`,
      answer_text: String(a?.answer_text ?? "").trim().slice(0, 180),
      is_correct: Boolean(a?.is_correct),
      answer_order: aIdx,
    }));
    while (answers.length < 2) {
      const aIdx = answers.length;
      answers.push({
        id: `${qId}_a${aIdx}`,
        answer_text: `Pilihan ${aIdx + 1}`,
        is_correct: aIdx === 0,
        answer_order: aIdx,
      });
    }
    if (!answers.some((a) => a.is_correct)) {
      answers[0].is_correct = true;
    }
    if (qType === "multiple_choice") {
      let seenCorrect = false;
      answers = answers.map((a) => {
        if (a.is_correct && !seenCorrect) {
          seenCorrect = true;
          return a;
        }
        return { ...a, is_correct: false };
      });
    }
  }

  const acceptedAnswers = Array.isArray(raw?.accepted_answers)
    ? raw.accepted_answers
        .map((s: any) => String(s ?? "").trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 20)
    : [];

  return {
    id: qId,
    question_text: String(raw?.question_text ?? "").trim().slice(0, 400),
    question_type: qType,
    points: clampNum(raw?.points, 0, 10000, defaultPoints),
    timer_duration: clampNum(raw?.timer_duration, 5, 180, defaultTimer),
    image_url: sanitizeSafeUrl(raw?.image_url),
    explanation: String(raw?.explanation ?? "").trim().slice(0, 400),
    question_order: index,
    answers,
    accepted_answers: qType === "type_answer" ? acceptedAnswers : [],
    case_sensitive: Boolean(raw?.case_sensitive),
    normalize_whitespace: raw?.normalize_whitespace !== false,
  };
}

function buildStarterTemplateQuiz(tenantId: string): LiveQuiz {
  const now = new Date().toISOString();
  return {
    id: `quiz_starter_${tenantId.replace(/[^a-z0-9]/gi, "").slice(0, 12)}`,
    tenant_id: tenantId,
    title: "Kuis Pengenalan & Budaya Tim ASLISPACE",
    description:
      "Template kuis interaktif siap pakai untuk sesi onboarding, company gathering, atau ice breaking lintas divisi.",
    cover_image: "",
    category: "Onboarding",
    status: "published",
    visibility: "organization",
    shared_with: [],
    is_template: true,
    default_timer: 20,
    default_points: 1000,
    scoring_config: { ...DEFAULT_SCORING_CONFIG },
    randomize_questions: false,
    randomize_answers: false,
    created_by: "system",
    created_by_name: "ASLISPACE Templates",
    created_at: now,
    updated_at: now,
    questions: [
      {
        id: "q_starter_1",
        question_text: "Apa kunci utama kolaborasi tim yang efektif dalam project lintas divisi?",
        question_type: "multiple_choice",
        points: 1000,
        timer_duration: 20,
        image_url: "",
        explanation: "Komunikasi transparan dan pembagian tanggung jawab yang jelas mempercepat eksekusi tim.",
        question_order: 0,
        answers: [
          { id: "q1_a", answer_text: "Komunikasi transparan & target jelas", is_correct: true, answer_order: 0 },
          { id: "q1_b", answer_text: "Bekerja sendiri tanpa update progres", is_correct: false, answer_order: 1 },
          { id: "q1_c", answer_text: "Menunda feedback hingga akhir tahun", is_correct: false, answer_order: 2 },
          { id: "q1_d", answer_text: "Menghindari dokumentasi project", is_correct: false, answer_order: 3 },
        ],
        accepted_answers: [],
        case_sensitive: false,
        normalize_whitespace: true,
      },
      {
        id: "q_starter_2",
        question_text: "Benar atau Salah: Semakin cepat peserta menjawab dengan benar di LIVE QUIZ, semakin tinggi poin yang diperoleh.",
        question_type: "true_false",
        points: 1000,
        timer_duration: 15,
        image_url: "",
        explanation: "Sistem skor LIVE QUIZ memperhitungkan ketepatan jawaban sekaligus kecepatan respon berbasis waktu server.",
        question_order: 1,
        answers: [
          { id: "q2_true", answer_text: "Benar", is_correct: true, answer_order: 0 },
          { id: "q2_false", answer_text: "Salah", is_correct: false, answer_order: 1 },
        ],
        accepted_answers: [],
        case_sensitive: false,
        normalize_whitespace: true,
      },
      {
        id: "q_starter_3",
        question_text: "Pilih SEMUA cara yang bisa digunakan peserta untuk masuk ke ruang LIVE QUIZ:",
        question_type: "multiple_select",
        points: 1200,
        timer_duration: 25,
        image_url: "",
        explanation: "Peserta bisa scan QR Code, memasukkan 6 digit Game PIN, atau membuka tautan langsung.",
        question_order: 2,
        answers: [
          { id: "q3_a", answer_text: "Scan QR Code dari layar Host", is_correct: true, answer_order: 0 },
          { id: "q3_b", answer_text: "Masukkan 6 digit Game PIN", is_correct: true, answer_order: 1 },
          { id: "q3_c", answer_text: "Mengirim surat pos ke kantor", is_correct: false, answer_order: 2 },
          { id: "q3_d", answer_text: "Membuka URL Join langsung", is_correct: true, answer_order: 3 },
        ],
        accepted_answers: [],
        case_sensitive: false,
        normalize_whitespace: true,
      },
      {
        id: "q_starter_4",
        question_text: "Ketik nama platform kolaborasi ruang kerja kita saat ini (1 kata):",
        question_type: "type_answer",
        points: 1000,
        timer_duration: 25,
        image_url: "",
        explanation: "Platform kolaborasi kita bernama ASLISPACE.",
        question_order: 3,
        answers: [],
        accepted_answers: ["aslispace", "asli space", "asli"],
        case_sensitive: false,
        normalize_whitespace: true,
      },
    ],
  };
}

export function ensureLiveQuizCollections(db: Record<string, any>, tenantId: string) {
  if (!Array.isArray(db.live_quizzes)) {
    db.live_quizzes = [buildStarterTemplateQuiz(tenantId)];
  }
  if (!Array.isArray(db.live_quiz_sessions)) {
    db.live_quiz_sessions = [];
  }
  if (!Array.isArray(db.live_quiz_badges)) {
    db.live_quiz_badges = [];
  }
  return {
    quizzes: db.live_quizzes as LiveQuiz[],
    sessions: db.live_quiz_sessions as LiveQuizSession[],
    badges: db.live_quiz_badges as LiveQuizUserBadgeRecord[],
  };
}

function getSessionMonth(session: LiveQuizSession): string {
  const iso = String(session.ended_at || session.updated_at || session.created_at || new Date().toISOString());
  return /^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : new Date().toISOString().slice(0, 7);
}

function computeParticipantEarnedBadges(session: LiveQuizSession, p: LiveQuizParticipant): LiveQuizBadgeId[] {
  const out: LiveQuizBadgeId[] = [];
  const totalQ = session.questions_snapshot.length;
  const answeredCount = p.correct_answers + p.incorrect_answers;
  if (answeredCount === 0 && p.total_score <= 0) return out;

  if (p.current_rank === 1 && p.total_score > 0) out.push("champion");
  else if ((p.current_rank === 2 || p.current_rank === 3) && p.total_score > 0) out.push("podium");

  if (totalQ >= 3 && p.correct_answers === totalQ && p.incorrect_answers === 0 && p.unanswered_questions === 0) {
    out.push("sharpshooter");
  }
  const avgMs = answeredCount > 0 ? p.total_response_time_ms / answeredCount : 999999;
  if (p.correct_answers >= 1 && avgMs <= 3500) {
    out.push("speedster");
  }
  if ((p.max_streak ?? p.streak ?? 0) >= 3) {
    out.push("streak_master");
  }
  return out;
}

function awardSessionBadges(db: Record<string, any>, session: LiveQuizSession) {
  if (!Array.isArray(db.live_quiz_badges)) db.live_quiz_badges = [];
  const store = db.live_quiz_badges as LiveQuizUserBadgeRecord[];
  const existingKeys = new Set(store.map((b) => `${b.session_id}::${b.user_id}::${b.badge_id}`));
  const month = getSessionMonth(session);
  const awardedAt = session.ended_at || new Date().toISOString();

  for (const p of session.participants) {
    if (!p.user_id) continue;
    const earned = computeParticipantEarnedBadges(session, p);
    for (const badgeId of earned) {
      const key = `${session.id}::${p.user_id}::${badgeId}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      store.push({
        id: generateId("bdg"),
        session_id: session.id,
        quiz_id: session.quiz_id,
        quiz_title: session.quiz_title,
        user_id: p.user_id,
        badge_id: badgeId,
        month,
        score: p.total_score,
        rank: p.current_rank,
        awarded_at: awardedAt,
      });
    }
  }
}

function canUserViewQuiz(quiz: LiveQuiz, user: any): boolean {
  if (!quiz || !user) return false;
  if (isAdminUser(user)) return true;
  if (quiz.created_by === user.user_id) return true;
  if (quiz.visibility === "organization") return true;
  if (quiz.visibility === "shared" && Array.isArray(quiz.shared_with) && quiz.shared_with.includes(user.user_id)) {
    return true;
  }
  return false;
}

function canUserEditQuiz(quiz: LiveQuiz, user: any): boolean {
  if (!quiz || !user) return false;
  if (isAdminUser(user)) return true;
  return quiz.created_by === user.user_id;
}

function canUserControlSession(session: LiveQuizSession, user: any): boolean {
  if (!session || !user) return false;
  if (isAdminUser(user)) return true;
  return session.host_id === user.user_id;
}

function normalizeTypedAnswer(val: string, caseSensitive: boolean, normalizeWhitespace: boolean): string {
  let out = String(val ?? "");
  if (normalizeWhitespace) {
    out = out.trim().replace(/\s+/g, " ");
  }
  if (!caseSensitive) {
    out = out.toLowerCase();
  }
  return out;
}

function evaluateAnswer(
  question: LiveQuizQuestion,
  selectedAnswer: string | string[],
  scoring: LiveQuizScoringConfig
): { isCorrect: boolean; ratio: number } {
  if (question.question_type === "multiple_choice" || question.question_type === "true_false") {
    const picked = Array.isArray(selectedAnswer) ? String(selectedAnswer[0] || "") : String(selectedAnswer || "");
    const correctOpt = question.answers.find((a) => a.is_correct);
    const ok = Boolean(correctOpt && picked && correctOpt.id === picked);
    return { isCorrect: ok, ratio: ok ? 1 : 0 };
  }

  if (question.question_type === "multiple_select") {
    const pickedArr = Array.isArray(selectedAnswer)
      ? Array.from(new Set(selectedAnswer.map((v) => String(v || "")).filter(Boolean)))
      : selectedAnswer
      ? [String(selectedAnswer)]
      : [];
    const correctIds = question.answers.filter((a) => a.is_correct).map((a) => a.id);
    if (correctIds.length === 0) return { isCorrect: false, ratio: 0 };
    const correctSet = new Set(correctIds);
    const matched = pickedArr.filter((id) => correctSet.has(id)).length;
    const wrongPicked = pickedArr.filter((id) => !correctSet.has(id)).length;
    if (scoring.multi_select_mode === "partial") {
      if (wrongPicked > 0 || matched === 0) return { isCorrect: false, ratio: 0 };
      const ratio = matched / correctIds.length;
      return { isCorrect: matched === correctIds.length, ratio };
    }
    const exactOk = matched === correctIds.length && wrongPicked === 0;
    return { isCorrect: exactOk, ratio: exactOk ? 1 : 0 };
  }

  if (question.question_type === "type_answer") {
    const rawText = Array.isArray(selectedAnswer) ? String(selectedAnswer[0] || "") : String(selectedAnswer || "");
    const normalized = normalizeTypedAnswer(rawText, question.case_sensitive, question.normalize_whitespace);
    if (!normalized) return { isCorrect: false, ratio: 0 };
    const accepted = (question.accepted_answers || [])
      .map((a) => normalizeTypedAnswer(a, question.case_sensitive, question.normalize_whitespace))
      .filter(Boolean);
    const ok = accepted.includes(normalized);
    return { isCorrect: ok, ratio: ok ? 1 : 0 };
  }

  return { isCorrect: false, ratio: 0 };
}

function computePoints(
  question: LiveQuizQuestion,
  scoring: LiveQuizScoringConfig,
  correctnessRatio: number,
  responseTimeMs: number,
  nextStreak: number
): { points: number; streakBonus: number } {
  if (correctnessRatio <= 0) return { points: 0, streakBonus: 0 };
  const totalMs = Math.max(1000, question.timer_duration * 1000);
  const clampedResponse = Math.max(0, Math.min(totalMs, responseTimeMs));
  const remainingRatio = Math.max(0, (totalMs - clampedResponse) / totalMs);
  const basePoints = Math.max(0, Number(question.points) || 0) * (scoring.multiplier || 1);

  const rawPoints = scoring.speed_bonus
    ? Math.round(basePoints * remainingRatio * correctnessRatio)
    : Math.round(basePoints * correctnessRatio);

  let streakBonus = 0;
  if (scoring.streak_bonus && correctnessRatio >= 1 && nextStreak >= 2 && scoring.streak_step > 0) {
    streakBonus = Math.min(scoring.max_streak_bonus, (nextStreak - 1) * scoring.streak_step);
  }
  return { points: Math.max(0, rawPoints), streakBonus };
}

function recomputeSessionRankings(session: LiveQuizSession, updatePrevious = false) {
  const sorted = [...session.participants].sort((a, b) => {
    if (b.total_score !== a.total_score) return b.total_score - a.total_score;
    if (a.total_response_time_ms !== b.total_response_time_ms) {
      return a.total_response_time_ms - b.total_response_time_ms;
    }
    return String(a.joined_at).localeCompare(String(b.joined_at));
  });

  sorted.forEach((p, idx) => {
    const newRank = idx + 1;
    if (updatePrevious) {
      p.previous_rank = p.current_rank || newRank;
    }
    p.current_rank = newRank;
    p.rank_delta = p.previous_rank > 0 ? p.previous_rank - newRank : 0;
    const answeredCount = p.correct_answers + p.incorrect_answers;
    p.average_response_time_ms =
      answeredCount > 0 ? Math.round(p.total_response_time_ms / answeredCount) : 0;
  });
}

function computeTeamRankings(session: LiveQuizSession) {
  if (session.settings.mode !== "team") return [];
  const byTeam = new Map<string, { team_name: string; total_score: number; member_count: number; avg_score: number; members: string[] }>();
  for (const teamName of session.settings.team_names) {
    byTeam.set(teamName, { team_name: teamName, total_score: 0, member_count: 0, avg_score: 0, members: [] });
  }
  for (const p of session.participants) {
    const tn = p.team_name || session.settings.team_names[0] || "Tim 1";
    const entry = byTeam.get(tn) || { team_name: tn, total_score: 0, member_count: 0, avg_score: 0, members: [] };
    entry.total_score += p.total_score;
    entry.member_count += 1;
    entry.members.push(p.display_name);
    byTeam.set(tn, entry);
  }
  return Array.from(byTeam.values())
    .map((t) => {
      const avg = t.member_count > 0 ? Math.round(t.total_score / t.member_count) : 0;
      return {
        ...t,
        members_count: t.member_count,
        avg_score: avg,
        average_score: avg,
      };
    })
    .sort((a, b) => b.total_score - a.total_score || b.avg_score - a.avg_score)
    .map((t, i) => ({ ...t, rank: i + 1 }));
}

function buildQuestionStats(session: LiveQuizSession) {
  const totalParticipants = session.participants.length;
  return session.questions_snapshot.map((q, idx) => {
    const qAnswers = session.answers.filter((a) => a.question_id === q.id);
    const correctCount = qAnswers.filter((a) => a.is_correct).length;
    const incorrectCount = qAnswers.length - correctCount;
    const unansweredCount = Math.max(0, totalParticipants - qAnswers.length);
    const accuracy = qAnswers.length > 0 ? Math.round((correctCount / qAnswers.length) * 100) : 0;
    const avgResponseMs =
      qAnswers.length > 0
        ? Math.round(qAnswers.reduce((s, a) => s + a.response_time_ms, 0) / qAnswers.length)
        : 0;

    const distribution: Array<{ id: string; label: string; count: number; percentage: number; is_correct: boolean }> =
      q.question_type === "type_answer"
        ? (() => {
            const counts = new Map<string, { label: string; count: number; is_correct: boolean }>();
            for (const a of qAnswers) {
              const txt = String(Array.isArray(a.selected_answer) ? a.selected_answer[0] || "" : a.selected_answer || "").trim() || "(Kosong)";
              const key = txt.toLowerCase();
              const cur = counts.get(key) || { label: txt, count: 0, is_correct: a.is_correct };
              cur.count += 1;
              counts.set(key, cur);
            }
            return Array.from(counts.entries())
              .sort((a, b) => b[1].count - a[1].count)
              .slice(0, 8)
              .map(([k, v]) => ({
                id: k,
                ...v,
                percentage: qAnswers.length > 0 ? Math.round((v.count / qAnswers.length) * 100) : 0,
              }));
          })()
        : q.answers.map((opt) => {
            const cnt = qAnswers.filter((a) =>
              Array.isArray(a.selected_answer)
                ? a.selected_answer.includes(opt.id)
                : a.selected_answer === opt.id
            ).length;
            return {
              id: opt.id,
              label: opt.answer_text,
              is_correct: opt.is_correct,
              count: cnt,
              percentage: qAnswers.length > 0 ? Math.round((cnt / qAnswers.length) * 100) : 0,
            };
          });

    return {
      question_id: q.id,
      question_index: idx,
      question_text: q.question_text,
      question_type: q.question_type,
      points: q.points,
      timer_duration: q.timer_duration,
      explanation: q.explanation,
      total_answered: qAnswers.length,
      correct_count: correctCount,
      incorrect_count: incorrectCount,
      unanswered_count: unansweredCount,
      accuracy_rate: accuracy,
      avg_response_time_ms: avgResponseMs,
      distribution,
    };
  });
}

function buildFinalSummary(session: LiveQuizSession) {
  recomputeSessionRankings(session, false);
  const totalParticipants = session.participants.length;
  const totalQuestions = session.questions_snapshot.length;
  const scores = session.participants.map((p) => p.total_score);
  const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
  const averageScore =
    scores.length > 0 ? Math.round(scores.reduce((s, v) => s + v, 0) / scores.length) : 0;
  const questionStats = buildQuestionStats(session);
  const answeredQuestions = questionStats.filter((q) => q.total_answered > 0);
  const averageAccuracy =
    answeredQuestions.length > 0
      ? Math.round(
          answeredQuestions.reduce((s, q) => s + q.accuracy_rate, 0) / answeredQuestions.length
        )
      : 0;
  const sortedByDifficulty = [...answeredQuestions].sort(
    (a, b) => a.accuracy_rate - b.accuracy_rate
  );
  const hardestQuestion = sortedByDifficulty[0] || null;
  const easiestQuestion = sortedByDifficulty[sortedByDifficulty.length - 1] || null;
  const startMs = session.started_at ? new Date(session.started_at).getTime() : 0;
  const endMs = session.ended_at ? new Date(session.ended_at).getTime() : Date.now();
  const durationSeconds = startMs > 0 ? Math.max(1, Math.round((endMs - startMs) / 1000)) : 0;
  const leaderboard = getSanitizedLeaderboard(session);
  const winner = leaderboard[0] || null;
  const fastestCandidates = leaderboard
    .filter((p) => p.correct_answers > 0 && p.average_response_time_ms > 0)
    .sort((a, b) => a.average_response_time_ms - b.average_response_time_ms);
  const fastestResponder = fastestCandidates[0] || null;

  return {
    total_participants: totalParticipants,
    total_questions: totalQuestions,
    duration_seconds: durationSeconds,
    highest_score: highestScore,
    average_score: averageScore,
    average_accuracy: averageAccuracy,
    hardest_question: hardestQuestion
      ? {
          question_id: hardestQuestion.question_id,
          question_index: hardestQuestion.question_index,
          question_text: hardestQuestion.question_text,
          accuracy_rate: hardestQuestion.accuracy_rate,
          accuracy: hardestQuestion.accuracy_rate,
        }
      : null,
    easiest_question: easiestQuestion
      ? {
          question_id: easiestQuestion.question_id,
          question_index: easiestQuestion.question_index,
          question_text: easiestQuestion.question_text,
          accuracy_rate: easiestQuestion.accuracy_rate,
          accuracy: easiestQuestion.accuracy_rate,
        }
      : null,
    fastest_responder: fastestResponder
      ? {
          id: fastestResponder.id,
          display_name: fastestResponder.display_name,
          average_response_time_ms: fastestResponder.average_response_time_ms,
        }
      : null,
    winner_name: winner?.display_name || null,
    winner_score: winner?.total_score || 0,
    podium: leaderboard.slice(0, 3),
    team_rankings: computeTeamRankings(session),
    question_stats: questionStats,
  };
}

function getSanitizedParticipant(p: LiveQuizParticipant) {
  return {
    id: p.id,
    user_id: p.user_id,
    display_name: p.display_name,
    avatar_id: typeof p.avatar_id === "number" ? p.avatar_id : null,
    avatar_url: p.avatar_url || null,
    team_name: p.team_name,
    total_score: p.total_score,
    current_rank: p.current_rank,
    previous_rank: p.previous_rank,
    rank_delta: p.rank_delta,
    streak: p.streak,
    max_streak: p.max_streak ?? p.streak,
    correct_answers: p.correct_answers,
    incorrect_answers: p.incorrect_answers,
    unanswered_questions: p.unanswered_questions,
    total_response_time_ms: p.total_response_time_ms,
    average_response_time_ms: p.average_response_time_ms,
    connection_status: p.connection_status,
    joined_at: p.joined_at,
    last_question_points: p.last_question_points,
    last_question_correct: p.last_question_correct,
  };
}

function getSanitizedLeaderboard(session: LiveQuizSession) {
  return [...session.participants]
    .sort((a, b) => a.current_rank - b.current_rank)
    .map(getSanitizedParticipant);
}

function getCurrentQuestionRemainingMs(session: LiveQuizSession): number {
  if (session.session_status === "paused") {
    return Math.max(0, session.remaining_ms_on_pause ?? 0);
  }
  if (session.session_status !== "question" || !session.question_started_at_ms) {
    return 0;
  }
  const elapsed = Date.now() - session.question_started_at_ms;
  return Math.max(0, session.question_duration_ms - elapsed);
}

function buildHostStatePayload(session: LiveQuizSession) {
  const q =
    session.current_question_index >= 0 &&
    session.current_question_index < session.questions_snapshot.length
      ? session.questions_snapshot[session.current_question_index]
      : null;
  const answeredIds = q
    ? new Set(session.answers.filter((a) => a.question_id === q.id).map((a) => a.participant_id))
    : new Set<string>();
  const qStats = q ? buildQuestionStats(session)[session.current_question_index] : null;
  const leaderboard = getSanitizedLeaderboard(session);

  return {
    id: session.id,
    tenant_id: session.tenant_id,
    quiz_id: session.quiz_id,
    quiz_title: session.quiz_title,
    quiz_category: session.quiz_category,
    host_id: session.host_id,
    host_name: session.host_name,
    game_pin: session.game_pin,
    session_status: session.session_status,
    phase_before_pause: session.phase_before_pause,
    scheduled_at: session.scheduled_at,
    started_at: session.started_at,
    ended_at: session.ended_at,
    created_at: session.created_at,
    settings: session.settings,
    scoring_config: session.scoring_config,
    total_questions: session.questions_snapshot.length,
    current_question_index: session.current_question_index,
    question_started_at_ms: session.question_started_at_ms,
    question_duration_ms: session.question_duration_ms,
    remaining_ms: getCurrentQuestionRemainingMs(session),
    reveal_ends_at_ms: session.session_status === "answer_reveal" ? (session.reveal_ends_at_ms ?? null) : null,
    server_now_ms: Date.now(),
    current_question: q,
    answered_count: answeredIds.size,
    current_question_stats:
      session.session_status === "answer_reveal" ||
      session.session_status === "leaderboard" ||
      session.session_status === "finished"
        ? qStats
        : null,
    // New participants appear at top in lobby
    participants: [...session.participants]
      .sort((a, b) => String(b.joined_at).localeCompare(String(a.joined_at)))
      .map(getSanitizedParticipant),
    leaderboard,
    team_rankings: computeTeamRankings(session),
    summary: session.summary || (session.session_status === "finished" ? buildFinalSummary(session) : null),
  };
}

function buildParticipantStatePayload(session: LiveQuizSession, participant: LiveQuizParticipant) {
  const q =
    session.current_question_index >= 0 &&
    session.current_question_index < session.questions_snapshot.length
      ? session.questions_snapshot[session.current_question_index]
      : null;

  const isRevealed =
    session.session_status === "answer_reveal" ||
    session.session_status === "leaderboard" ||
    session.session_status === "finished";

  const myAnswer = q
    ? session.answers.find((a) => a.question_id === q.id && a.participant_id === participant.id) || null
    : null;

  // Reveal correctness ONLY after the question timer ends (allows revising answer freely while time remains)
  const canSeeCorrectness = isRevealed;

  // Never expose correct answer flags to participant before question timer ends
  const safeQuestion = q
    ? {
        id: q.id,
        question_text: q.question_text,
        question_type: q.question_type,
        points: q.points,
        timer_duration: q.timer_duration,
        image_url: q.image_url,
        explanation: canSeeCorrectness ? q.explanation : "",
        answers: q.answers.map((a) => ({
          id: a.id,
          answer_text: a.answer_text,
          answer_order: a.answer_order,
          ...(canSeeCorrectness ? { is_correct: a.is_correct } : {}),
        })),
        ...(canSeeCorrectness && q.question_type === "type_answer"
          ? { accepted_answers: q.accepted_answers }
          : {}),
      }
    : null;

  const myAnswersHistory =
    session.session_status === "finished"
      ? session.questions_snapshot.map((sq, idx) => {
          const ans = session.answers.find(
            (a) => a.question_id === sq.id && a.participant_id === participant.id
          );
          return {
            question_index: idx,
            question_text: sq.question_text,
            is_correct: ans ? ans.is_correct : false,
            answered: Boolean(ans),
            points_earned: ans ? ans.points_earned + ans.streak_bonus : 0,
            response_time_ms: ans ? ans.response_time_ms : 0,
          };
        })
      : [];

  const lobbyParticipants =
    session.session_status === "lobby" || session.session_status === "scheduled"
      ? [...session.participants]
          .sort((a, b) => String(b.joined_at).localeCompare(String(a.joined_at)))
          .slice(0, 32)
          .map((p) => ({
            id: p.id,
            display_name: p.display_name,
            avatar_id: typeof p.avatar_id === "number" ? p.avatar_id : null,
            avatar_url: p.avatar_url || null,
            team_name: p.team_name,
            connection_status: p.connection_status,
          }))
      : [];

  const sanitizedLeaderboard = getSanitizedLeaderboard(session);

  return {
    session_id: session.id,
    quiz_title: session.quiz_title,
    quiz_category: session.quiz_category || "Umum",
    game_pin: session.game_pin,
    session_status: session.session_status,
    phase_before_pause: session.phase_before_pause,
    total_questions: session.questions_snapshot.length,
    current_question_index: session.current_question_index,
    remaining_ms: getCurrentQuestionRemainingMs(session),
    question_duration_ms: session.question_duration_ms,
    reveal_ends_at_ms: session.session_status === "answer_reveal" ? (session.reveal_ends_at_ms ?? null) : null,
    game_flow: session.settings.game_flow,
    server_now_ms: Date.now(),
    show_leaderboard: session.settings.show_leaderboard,
    mode: session.settings.mode,
    participants_count: session.participants.length,
    lobby_participants: lobbyParticipants,
    live_standings: session.settings.show_leaderboard ? sanitizedLeaderboard.slice(0, 8) : [],
    participant: getSanitizedParticipant(participant),
    current_question: safeQuestion,
    powerups: {
      double_points_available: !participant.powerups_used?.double_points,
      double_points_active: Boolean(q && participant.active_double_points_question_id === q.id),
      fifty_fifty_available: !participant.powerups_used?.fifty_fifty,
      eliminated_option_ids: q ? participant.fifty_fifty_eliminated?.[q.id] || [] : [],
    },
    my_answer: myAnswer
      ? {
          selected_answer: myAnswer.selected_answer,
          submitted_at: myAnswer.submitted_at,
          response_time_ms: myAnswer.response_time_ms,
          locked: isRevealed,
          revision_allowed: session.session_status === "question",
          ...(isRevealed
            ? {
                is_correct: myAnswer.is_correct,
                points_earned: myAnswer.points_earned,
                streak_bonus: myAnswer.streak_bonus,
                double_points_applied: Boolean(myAnswer.double_points_applied),
              }
            : {}),
        }
      : null,
    top_leaderboard:
      session.settings.show_leaderboard && isRevealed
        ? sanitizedLeaderboard.slice(0, 12)
        : [],
    team_rankings: isRevealed ? computeTeamRankings(session) : [],
    my_answers_history: myAnswersHistory,
  };
}

export function registerLiveQuizRoutes(app: Express, deps: LiveQuizDeps) {
  const { liveQuizWss } = deps;

  // Runtime server timers keyed by sessionId
  const sessionTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const sessionSockets = new Map<string, Set<WebSocket>>();

  const clearSessionTimer = (sessionId: string) => {
    const t = sessionTimers.get(sessionId);
    if (t) {
      clearTimeout(t);
      sessionTimers.delete(sessionId);
    }
  };

  const getRoomSockets = (sessionId: string) => {
    let set = sessionSockets.get(sessionId);
    if (!set) {
      set = new Set<WebSocket>();
      sessionSockets.set(sessionId, set);
    }
    return set;
  };

  const sendJson = (ws: WebSocket, payload: any) => {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {}
    }
  };

  const broadcastSessionEvent = (session: LiveQuizSession, eventType: string, extra: Record<string, any> = {}) => {
    const sockets = sessionSockets.get(session.id);
    if (!sockets || sockets.size === 0) return;
    const hostState = buildHostStatePayload(session);
    sockets.forEach((ws: any) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws._lqRole === "host") {
        sendJson(ws, { type: eventType, ...extra, state: hostState });
      } else if (ws._lqRole === "participant") {
        const participant = session.participants.find((p) => p.id === ws._lqParticipantId);
        if (participant) {
          sendJson(ws, {
            type: eventType,
            ...extra,
            state: buildParticipantStatePayload(session, participant),
          });
        }
      }
    });
  };

  const findSessionAcrossRooms = (
    predicate: (s: LiveQuizSession) => boolean
  ): { roomSlug: string; session: LiveQuizSession } | null => {
    for (const slug of deps.getAllRoomSlugs()) {
      const rDb = deps.getRoomDb(slug);
      if (!rDb) continue;
      const sessions: LiveQuizSession[] = Array.isArray(rDb.live_quiz_sessions)
        ? rDb.live_quiz_sessions
        : [];
      const found = sessions.find(predicate);
      if (found) return { roomSlug: slug, session: found };
    }
    return null;
  };

  const generateUniquePin = (): string => {
    const activePins = new Set<string>();
    for (const slug of deps.getAllRoomSlugs()) {
      const rDb = deps.getRoomDb(slug);
      const sessions: LiveQuizSession[] = Array.isArray(rDb?.live_quiz_sessions)
        ? rDb.live_quiz_sessions
        : [];
      for (const s of sessions) {
        if (s.session_status !== "finished") activePins.add(s.game_pin);
      }
    }
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const pin = String(crypto.randomInt(100000, 1000000));
      if (!activePins.has(pin)) return pin;
    }
    return String(Date.now()).slice(-6);
  };

  const finishQuestionOnServer = (roomSlug: string, sessionId: string) => {
    deps.runInRoom(roomSlug, () => {
      const { sessions } = ensureLiveQuizCollections(deps.db, roomSlug);
      const session = sessions.find((s) => s.id === sessionId);
      if (!session || session.session_status !== "question") return;
      clearSessionTimer(session.id);

      const q = session.questions_snapshot[session.current_question_index];
      if (q) {
        // Grade all final/revised answers now that the timer has expired
        for (const p of session.participants) {
          const ans = session.answers.find(
            (a) => a.question_id === q.id && a.participant_id === p.id
          );
          if (!ans) {
            p.unanswered_questions += 1;
            p.streak = 0;
            p.last_question_points = 0;
            p.last_question_correct = false;
            continue;
          }

          const { isCorrect, ratio } = evaluateAnswer(
            q,
            ans.selected_answer,
            session.scoring_config
          );
          const nextStreak = isCorrect ? p.streak + 1 : 0;
          const { points: rawPoints, streakBonus } = computePoints(
            q,
            session.scoring_config,
            ratio,
            Math.min(ans.response_time_ms, session.question_duration_ms),
            nextStreak
          );
          const doubleApplied = p.active_double_points_question_id === q.id;
          const points = doubleApplied ? rawPoints * 2 : rawPoints;
          if (doubleApplied) {
            p.active_double_points_question_id = null;
          }

          ans.is_correct = isCorrect;
          ans.points_earned = points;
          ans.streak_bonus = streakBonus;
          ans.double_points_applied = doubleApplied;

          p.total_score += points + streakBonus;
          p.streak = nextStreak;
          p.max_streak = Math.max(p.max_streak || 0, nextStreak);
          p.total_response_time_ms += ans.response_time_ms;
          if (isCorrect) {
            p.correct_answers += 1;
          } else {
            p.incorrect_answers += 1;
          }
          p.last_question_points = points + streakBonus;
          p.last_question_correct = isCorrect;
        }
      }

      recomputeSessionRankings(session, true);
      session.session_status = "answer_reveal";
      session.remaining_ms_on_pause = null;
      const isAuto = session.settings.game_flow === "automatic";
      const revealDelay = Math.max(2, Number(session.settings.auto_reveal_seconds) || 3) * 1000;
      session.reveal_ends_at_ms = isAuto ? Date.now() + revealDelay : null;
      session.updated_at = new Date().toISOString();
      deps.saveDbToFile();

      broadcastSessionEvent(session, "question_ended");
      broadcastSessionEvent(session, "leaderboard_updated");

      if (isAuto) {
        sessionTimers.set(
          session.id,
          setTimeout(() => {
            showLeaderboardOrAdvance(roomSlug, session.id);
          }, revealDelay)
        );
      }
    });
  };

  const showLeaderboardOrAdvance = (roomSlug: string, sessionId: string) => {
    deps.runInRoom(roomSlug, () => {
      const { sessions } = ensureLiveQuizCollections(deps.db, roomSlug);
      const session = sessions.find((s) => s.id === sessionId);
      if (!session || session.session_status !== "answer_reveal") return;
      clearSessionTimer(session.id);

      const hasMore = session.current_question_index + 1 < session.questions_snapshot.length;
      if (!hasMore) {
        finishSessionOnServer(roomSlug, session.id);
        return;
      }

      // Advance smoothly to the next question directly (live standings are visible in real time; final podium runs at end)
      startNextQuestionOnServer(roomSlug, session.id);
    });
  };

  const startNextQuestionOnServer = (roomSlug: string, sessionId: string) => {
    deps.runInRoom(roomSlug, () => {
      const { sessions } = ensureLiveQuizCollections(deps.db, roomSlug);
      const session = sessions.find((s) => s.id === sessionId);
      if (!session || session.session_status === "finished") return;
      clearSessionTimer(session.id);

      const nextIdx = session.current_question_index + 1;
      if (nextIdx >= session.questions_snapshot.length) {
        finishSessionOnServer(roomSlug, session.id);
        return;
      }

      const q = session.questions_snapshot[nextIdx];
      session.current_question_index = nextIdx;
      session.session_status = "question";
      session.phase_before_pause = null;
      session.question_started_at_ms = Date.now();
      session.question_duration_ms = Math.max(5, q.timer_duration) * 1000;
      session.reveal_ends_at_ms = null;
      session.paused_at_ms = null;
      session.remaining_ms_on_pause = null;
      session.updated_at = new Date().toISOString();

      for (const p of session.participants) {
        p.last_question_points = 0;
        p.last_question_correct = null;
        p.active_double_points_question_id = null;
      }
      deps.saveDbToFile();

      broadcastSessionEvent(session, "question_started", { question_index: nextIdx });

      sessionTimers.set(
        session.id,
        setTimeout(() => {
          finishQuestionOnServer(roomSlug, session.id);
        }, session.question_duration_ms)
      );
    });
  };

  const finishSessionOnServer = (roomSlug: string, sessionId: string) => {
    deps.runInRoom(roomSlug, () => {
      const { sessions } = ensureLiveQuizCollections(deps.db, roomSlug);
      const session = sessions.find((s) => s.id === sessionId);
      if (!session) return;
      clearSessionTimer(session.id);
      session.session_status = "finished";
      session.phase_before_pause = null;
      session.reveal_ends_at_ms = null;
      session.ended_at = session.ended_at || new Date().toISOString();
      session.updated_at = new Date().toISOString();
      recomputeSessionRankings(session, false);
      session.summary = buildFinalSummary(session);
      awardSessionBadges(deps.db, session);
      deps.saveDbToFile();
      broadcastSessionEvent(session, "game_finished");
    });
  };

  // =========================================================================
  // WEBSOCKET CONNECTION HANDLER (/api/live-quiz/ws)
  // =========================================================================
  liveQuizWss.on("connection", (ws: WebSocket, request: any) => {
    try {
      const reqUrl = new URL(request?.url || "", `http://${request?.headers?.host || "localhost"}`);
      const role = reqUrl.searchParams.get("role") || "participant";
      const sessionId = String(reqUrl.searchParams.get("sessionId") || "").trim();
      if (!sessionId) {
        ws.close(1008, "sessionId required");
        return;
      }

      if (role === "host") {
        const found = findSessionAcrossRooms((s) => s.id === sessionId);
        if (!found) {
          ws.close(1008, "session not found");
          return;
        }
        const queryToken = reqUrl.searchParams.get("token");
        const cookies = deps.parseCookies(request?.headers?.cookie);
        const verified = deps.runInRoom(found.roomSlug, () =>
          deps.verifyAuthenticatedUserFromToken(queryToken || cookies.circle_session || null)
        );
        if (!verified || !canUserControlSession(found.session, verified)) {
          ws.close(1008, "unauthorized host");
          return;
        }
        (ws as any)._lqRole = "host";
        (ws as any)._lqSessionId = sessionId;
        (ws as any)._lqRoomSlug = found.roomSlug;
        getRoomSockets(sessionId).add(ws);
        sendJson(ws, { type: "sync", state: buildHostStatePayload(found.session) });
      } else {
        const participantToken = String(reqUrl.searchParams.get("participantToken") || "").trim();
        const found = findSessionAcrossRooms((s) => s.id === sessionId);
        if (!found) {
          ws.close(1008, "session not found");
          return;
        }
        const participant = found.session.participants.find(
          (p) => p.token && p.token === participantToken
        );
        if (!participant) {
          ws.close(1008, "invalid participant token");
          return;
        }

        (ws as any)._lqRole = "participant";
        (ws as any)._lqSessionId = sessionId;
        (ws as any)._lqRoomSlug = found.roomSlug;
        (ws as any)._lqParticipantId = participant.id;
        getRoomSockets(sessionId).add(ws);

        const discKey = `${sessionId}:${participant.id}`;
        const pendingDisc = disconnectTimers.get(discKey);
        if (pendingDisc) {
          clearTimeout(pendingDisc);
          disconnectTimers.delete(discKey);
        }

        const wasDisconnected = participant.connection_status === "DISCONNECTED";
        participant.connection_status = "READY";
        participant.last_seen_at = new Date().toISOString();
        deps.runInRoom(found.roomSlug, () => deps.saveDbToFile());

        sendJson(ws, {
          type: "sync",
          state: buildParticipantStatePayload(found.session, participant),
        });

        if (wasDisconnected) {
          broadcastSessionEvent(found.session, "participant_reconnected", {
            participant: getSanitizedParticipant(participant),
          });
        }
      }

      ws.on("message", (rawMsg: any) => {
        try {
          const data = JSON.parse(String(rawMsg || "{}"));
          if (data?.type === "ping") {
            sendJson(ws, { type: "pong", server_now_ms: Date.now() });
          }
        } catch {}
      });

      ws.on("close", () => {
        const sId = (ws as any)._lqSessionId;
        const rSlug = (ws as any)._lqRoomSlug;
        const pId = (ws as any)._lqParticipantId;
        if (sId) {
          const set = sessionSockets.get(sId);
          if (set) {
            set.delete(ws);
            if (set.size === 0) sessionSockets.delete(sId);
          }
        }
        if ((ws as any)._lqRole === "participant" && sId && rSlug && pId) {
          const discKey = `${sId}:${pId}`;
          const prev = disconnectTimers.get(discKey);
          if (prev) clearTimeout(prev);
          disconnectTimers.set(
            discKey,
            setTimeout(() => {
              disconnectTimers.delete(discKey);
              const set = sessionSockets.get(sId);
              const stillConnected = set
                ? Array.from(set).some(
                    (c: any) =>
                      c.readyState === WebSocket.OPEN &&
                      c._lqRole === "participant" &&
                      c._lqParticipantId === pId
                  )
                : false;
              if (stillConnected) return;
              deps.runInRoom(rSlug, () => {
                const { sessions } = ensureLiveQuizCollections(deps.db, rSlug);
                const session = sessions.find((s) => s.id === sId);
                if (!session || session.session_status === "finished") return;
                const participant = session.participants.find((p) => p.id === pId);
                if (!participant) return;
                participant.connection_status = "DISCONNECTED";
                participant.last_seen_at = new Date().toISOString();
                deps.saveDbToFile();
                broadcastSessionEvent(session, "participant_disconnected", {
                  participant: getSanitizedParticipant(participant),
                });
              });
            }, 2500)
          );
        }
      });
    } catch {
      try {
        ws.close(1011, "connection error");
      } catch {}
    }
  });

  // =========================================================================
  // AUTHENTICATED OVERVIEW, QUIZ LIBRARY & QUIZ BUILDER ROUTES
  // =========================================================================
  app.get("/api/live-quiz/overview", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes, sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const admin = isAdminUser(user);

    const visibleQuizzes = quizzes.filter((q) => canUserViewQuiz(q, user));
    const myQuizzes = quizzes.filter((q) => q.created_by === user.user_id);
    const relevantSessions = admin
      ? sessions
      : sessions.filter((s) => s.host_id === user.user_id);

    const finishedSessions = relevantSessions
      .filter((s) => s.session_status === "finished")
      .sort((a, b) => String(b.ended_at || b.created_at).localeCompare(String(a.ended_at || a.created_at)));

    const activeSessions = relevantSessions
      .filter((s) => s.session_status !== "finished" && s.session_status !== "scheduled")
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    const scheduledSessions = relevantSessions
      .filter((s) => s.session_status === "scheduled")
      .sort((a, b) => String(a.scheduled_at || a.created_at).localeCompare(String(b.scheduled_at || b.created_at)));

    const totalParticipants = relevantSessions.reduce((acc, s) => acc + s.participants.length, 0);

    const recentWinners = finishedSessions
      .filter((s) => s.summary?.winner_name)
      .slice(0, 6)
      .map((s) => ({
        session_id: s.id,
        quiz_title: s.quiz_title,
        winner_name: s.summary?.winner_name,
        winner_score: s.summary?.winner_score || 0,
        participants_count: s.participants.length,
        ended_at: s.ended_at || s.updated_at,
        host_name: s.host_name,
      }));

    const recentActivities = [
      ...relevantSessions.slice(0, 8).map((s) => ({
        id: `act_s_${s.id}`,
        kind: "session",
        title: s.quiz_title,
        subtitle:
          s.session_status === "finished"
            ? `Sesi selesai · ${s.participants.length} peserta · Host ${s.host_name}`
            : s.session_status === "scheduled"
            ? `Terjadwal · PIN ${s.game_pin}`
            : `Sesi aktif · PIN ${s.game_pin} · ${s.participants.length} peserta`,
        status: s.session_status,
        at: s.updated_at || s.created_at,
        session_id: s.id,
      })),
      ...myQuizzes.slice(0, 6).map((q) => ({
        id: `act_q_${q.id}`,
        kind: "quiz",
        title: q.title,
        subtitle: `${q.questions.length} pertanyaan · ${q.status === "published" ? "Published" : q.status === "draft" ? "Draft" : "Archived"}`,
        status: q.status,
        at: q.updated_at || q.created_at,
        quiz_id: q.id,
      })),
    ]
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, 10);

    res.json({
      is_admin: admin,
      stats: {
        total_quizzes: admin ? visibleQuizzes.length : myQuizzes.length,
        published_quizzes: (admin ? visibleQuizzes : myQuizzes).filter((q) => q.status === "published").length,
        total_live_sessions: relevantSessions.length,
        active_sessions_count: activeSessions.length,
        total_participants: totalParticipants,
      },
      active_sessions: activeSessions.map((s) => ({
        id: s.id,
        quiz_id: s.quiz_id,
        quiz_title: s.quiz_title,
        game_pin: s.game_pin,
        host_id: s.host_id,
        host_name: s.host_name,
        session_status: s.session_status,
        participants_count: s.participants.length,
        total_questions: s.questions_snapshot.length,
        current_question_index: s.current_question_index,
        mode: s.settings.mode,
        created_at: s.created_at,
      })),
      scheduled_sessions: scheduledSessions.map((s) => ({
        id: s.id,
        quiz_id: s.quiz_id,
        quiz_title: s.quiz_title,
        game_pin: s.game_pin,
        host_id: s.host_id,
        host_name: s.host_name,
        scheduled_at: s.scheduled_at,
        mode: s.settings.mode,
        created_at: s.created_at,
      })),
      recent_winners: recentWinners,
      recent_activities: recentActivities,
    });
  });

  app.get("/api/live-quiz/quizzes", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes } = ensureLiveQuizCollections(deps.db, tenantId);
    const scope = String(req.query.scope || "all").toLowerCase();
    const category = String(req.query.category || "").trim().toLowerCase();
    const status = String(req.query.status || "").trim().toLowerCase();
    const qText = String(req.query.q || "").trim().toLowerCase();
    const sort = String(req.query.sort || "updated").toLowerCase();

    let list = quizzes.filter((q) => canUserViewQuiz(q, user));
    if (scope === "mine") {
      list = list.filter((q) => q.created_by === user.user_id);
    } else if (scope === "shared") {
      list = list.filter(
        (q) =>
          q.visibility === "organization" ||
          q.visibility === "shared" ||
          q.is_template === true
      );
    } else if (scope === "templates") {
      list = list.filter((q) => q.is_template === true);
    }

    if (category && category !== "all") {
      list = list.filter((q) => String(q.category || "").toLowerCase() === category);
    }
    if (status && status !== "all") {
      list = list.filter((q) => q.status === status);
    }
    if (qText) {
      list = list.filter(
        (q) =>
          q.title.toLowerCase().includes(qText) ||
          q.description.toLowerCase().includes(qText) ||
          q.category.toLowerCase().includes(qText) ||
          q.created_by_name.toLowerCase().includes(qText)
      );
    }

    list.sort((a, b) => {
      if (sort === "oldest") return String(a.created_at).localeCompare(String(b.created_at));
      if (sort === "newest") return String(b.created_at).localeCompare(String(a.created_at));
      return String(b.updated_at).localeCompare(String(a.updated_at));
    });

    res.json({
      quizzes: list.map((q) => ({
        ...q,
        question_count: q.questions.length,
        estimated_duration_seconds: q.questions.reduce((acc, item) => acc + (item.timer_duration || 20) + 6, 0),
        can_edit: canUserEditQuiz(q, user),
      })),
    });
  });

  app.get("/api/live-quiz/quizzes/:quizId", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes } = ensureLiveQuizCollections(deps.db, tenantId);
    const quiz = quizzes.find((q) => q.id === req.params.quizId);
    if (!quiz) return res.status(404).json({ detail: "Kuis tidak ditemukan." });
    if (!canUserViewQuiz(quiz, user)) {
      return res.status(403).json({ detail: "Anda tidak memiliki akses ke kuis ini." });
    }
    res.json({ quiz: { ...quiz, can_edit: canUserEditQuiz(quiz, user) } });
  });

  app.post("/api/live-quiz/quizzes", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes } = ensureLiveQuizCollections(deps.db, tenantId);

    const body = req.body || {};
    const title = String(body.title ?? "").trim().slice(0, 140);
    if (!title) return res.status(400).json({ detail: "Judul kuis wajib diisi." });

    const defaultTimer = clampNum(body.default_timer, 5, 180, 20);
    const defaultPoints = clampNum(body.default_points, 0, 10000, 1000);
    const rawQuestions = Array.isArray(body.questions) ? body.questions.slice(0, 100) : [];
    const questions = rawQuestions.map((q: any, idx: number) =>
      normalizeQuestion(q, idx, defaultTimer, defaultPoints)
    );

    const now = new Date().toISOString();
    const status: QuizStatus = VALID_STATUSES.has(body.status) ? body.status : "draft";
    const visibility: QuizVisibility = VALID_VISIBILITIES.has(body.visibility)
      ? body.visibility
      : "organization";
    const sharedWith = Array.isArray(body.shared_with)
      ? body.shared_with.map((id: any) => String(id || "").trim()).filter(Boolean).slice(0, 100)
      : [];

    const quiz: LiveQuiz = {
      id: generateId("quiz"),
      tenant_id: tenantId,
      title,
      description: String(body.description ?? "").trim().slice(0, 500),
      cover_image: sanitizeSafeUrl(body.cover_image),
      category: String(body.category ?? "Umum").trim().slice(0, 60) || "Umum",
      status,
      visibility,
      shared_with: sharedWith,
      is_template: Boolean(body.is_template),
      default_timer: defaultTimer,
      default_points: defaultPoints,
      scoring_config: normalizeScoringConfig(body.scoring_config),
      randomize_questions: Boolean(body.randomize_questions),
      randomize_answers: Boolean(body.randomize_answers),
      questions,
      created_by: user.user_id,
      created_by_name: user.name || user.email || "Pengguna",
      created_at: now,
      updated_at: now,
    };

    quizzes.unshift(quiz);
    deps.saveDbToFile();
    res.status(201).json({ quiz: { ...quiz, can_edit: true } });
  });

  app.put("/api/live-quiz/quizzes/:quizId", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes } = ensureLiveQuizCollections(deps.db, tenantId);
    const idx = quizzes.findIndex((q) => q.id === req.params.quizId);
    if (idx < 0) return res.status(404).json({ detail: "Kuis tidak ditemukan." });
    const existing = quizzes[idx];
    if (!canUserEditQuiz(existing, user)) {
      return res.status(403).json({ detail: "Hanya pembuat kuis atau Admin yang dapat mengedit kuis ini." });
    }

    const body = req.body || {};
    const title = body.title !== undefined ? String(body.title).trim().slice(0, 140) : existing.title;
    if (!title) return res.status(400).json({ detail: "Judul kuis tidak boleh kosong." });

    const defaultTimer =
      body.default_timer !== undefined ? clampNum(body.default_timer, 5, 180, existing.default_timer) : existing.default_timer;
    const defaultPoints =
      body.default_points !== undefined ? clampNum(body.default_points, 0, 10000, existing.default_points) : existing.default_points;

    const questions = Array.isArray(body.questions)
      ? body.questions.slice(0, 100).map((q: any, qIdx: number) => normalizeQuestion(q, qIdx, defaultTimer, defaultPoints))
      : existing.questions;

    const updated: LiveQuiz = {
      ...existing,
      title,
      description:
        body.description !== undefined ? String(body.description).trim().slice(0, 500) : existing.description,
      cover_image:
        body.cover_image !== undefined ? sanitizeSafeUrl(body.cover_image) : existing.cover_image,
      category:
        body.category !== undefined ? String(body.category).trim().slice(0, 60) || "Umum" : existing.category,
      status: VALID_STATUSES.has(body.status) ? body.status : existing.status,
      visibility: VALID_VISIBILITIES.has(body.visibility) ? body.visibility : existing.visibility,
      shared_with: Array.isArray(body.shared_with)
        ? body.shared_with.map((id: any) => String(id || "").trim()).filter(Boolean).slice(0, 100)
        : existing.shared_with,
      is_template: body.is_template !== undefined ? Boolean(body.is_template) : existing.is_template,
      default_timer: defaultTimer,
      default_points: defaultPoints,
      scoring_config:
        body.scoring_config !== undefined ? normalizeScoringConfig(body.scoring_config) : existing.scoring_config,
      randomize_questions:
        body.randomize_questions !== undefined ? Boolean(body.randomize_questions) : existing.randomize_questions,
      randomize_answers:
        body.randomize_answers !== undefined ? Boolean(body.randomize_answers) : existing.randomize_answers,
      questions,
      updated_at: new Date().toISOString(),
    };

    quizzes[idx] = updated;
    deps.saveDbToFile();
    res.json({ quiz: { ...updated, can_edit: true } });
  });

  app.post("/api/live-quiz/quizzes/:quizId/duplicate", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes } = ensureLiveQuizCollections(deps.db, tenantId);
    const source = quizzes.find((q) => q.id === req.params.quizId);
    if (!source) return res.status(404).json({ detail: "Kuis tidak ditemukan." });
    if (!canUserViewQuiz(source, user)) {
      return res.status(403).json({ detail: "Tidak memiliki akses untuk menduplikasi kuis ini." });
    }
    const now = new Date().toISOString();
    const clone: LiveQuiz = {
      ...JSON.parse(JSON.stringify(source)),
      id: generateId("quiz"),
      title: `${source.title} (Salinan)`.slice(0, 140),
      status: "draft",
      is_template: false,
      created_by: user.user_id,
      created_by_name: user.name || user.email || "Pengguna",
      created_at: now,
      updated_at: now,
      questions: source.questions.map((q, idx) => ({
        ...JSON.parse(JSON.stringify(q)),
        id: generateId("q"),
        question_order: idx,
      })),
    };
    quizzes.unshift(clone);
    deps.saveDbToFile();
    res.status(201).json({ quiz: { ...clone, can_edit: true } });
  });

  app.delete("/api/live-quiz/quizzes/:quizId", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes } = ensureLiveQuizCollections(deps.db, tenantId);
    const idx = quizzes.findIndex((q) => q.id === req.params.quizId);
    if (idx < 0) return res.status(404).json({ detail: "Kuis tidak ditemukan." });
    if (!canUserEditQuiz(quizzes[idx], user)) {
      return res.status(403).json({ detail: "Hanya pembuat kuis atau Admin yang dapat menghapus kuis ini." });
    }
    quizzes.splice(idx, 1);
    deps.saveDbToFile();
    res.json({ ok: true });
  });

  // =========================================================================
  // LIVE SESSION CREATION & HOST CONTROLS
  // =========================================================================
  app.post("/api/live-quiz/sessions", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes, sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const quizId = String(req.body?.quiz_id || "").trim();
    const quiz = quizzes.find((q) => q.id === quizId);
    if (!quiz) return res.status(404).json({ detail: "Kuis tidak ditemukan." });
    if (!canUserViewQuiz(quiz, user)) {
      return res.status(403).json({ detail: "Anda tidak memiliki izin untuk menghosting kuis ini." });
    }
    if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
      return res.status(400).json({ detail: "Kuis harus memiliki minimal 1 pertanyaan sebelum memulai sesi live." });
    }

    const settings = normalizeSessionSettings(req.body?.settings);
    const scheduledRaw = req.body?.scheduled_at ? String(req.body.scheduled_at).trim() : "";
    const scheduledDate = scheduledRaw ? new Date(scheduledRaw) : null;
    const isScheduled = Boolean(scheduledDate && !Number.isNaN(scheduledDate.getTime()) && scheduledDate.getTime() > Date.now());

    // Build frozen question snapshot (with optional randomization)
    let qSnap: LiveQuizQuestion[] = JSON.parse(JSON.stringify(quiz.questions));
    if (quiz.randomize_questions) {
      qSnap = shuffleArray(qSnap).map((q, idx) => ({ ...q, question_order: idx }));
    }
    if (quiz.randomize_answers) {
      qSnap = qSnap.map((q) =>
        q.question_type === "multiple_choice" || q.question_type === "multiple_select"
          ? {
              ...q,
              answers: shuffleArray(q.answers).map((a, aIdx) => ({ ...a, answer_order: aIdx })),
            }
          : q
      );
    }

    const now = new Date().toISOString();
    const session: LiveQuizSession = {
      id: generateId("lqs"),
      tenant_id: tenantId,
      quiz_id: quiz.id,
      quiz_title: quiz.title,
      quiz_category: quiz.category,
      host_id: user.user_id,
      host_name: user.name || user.email || "Host",
      game_pin: generateUniquePin(),
      session_status: isScheduled ? "scheduled" : "lobby",
      phase_before_pause: null,
      scheduled_at: isScheduled && scheduledDate ? scheduledDate.toISOString() : null,
      started_at: null,
      ended_at: null,
      created_at: now,
      updated_at: now,
      settings,
      scoring_config: normalizeScoringConfig(quiz.scoring_config),
      questions_snapshot: qSnap,
      current_question_index: -1,
      question_started_at_ms: null,
      question_duration_ms: 0,
      paused_at_ms: null,
      remaining_ms_on_pause: null,
      participants: [],
      answers: [],
      summary: null,
    };

    sessions.unshift(session);
    deps.saveDbToFile();
    res.status(201).json({ session: buildHostStatePayload(session) });
  });

  app.get("/api/live-quiz/sessions", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const admin = isAdminUser(user);
    const statusFilter = String(req.query.status || "all").toLowerCase();

    let list = admin ? sessions : sessions.filter((s) => s.host_id === user.user_id);
    if (statusFilter === "active") {
      list = list.filter((s) => s.session_status !== "finished" && s.session_status !== "scheduled");
    } else if (statusFilter === "scheduled") {
      list = list.filter((s) => s.session_status === "scheduled");
    } else if (statusFilter === "finished") {
      list = list.filter((s) => s.session_status === "finished");
    }

    list = [...list].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    res.json({
      is_admin: admin,
      sessions: list.map((s) => ({
        id: s.id,
        quiz_id: s.quiz_id,
        quiz_title: s.quiz_title,
        quiz_category: s.quiz_category,
        host_id: s.host_id,
        host_name: s.host_name,
        game_pin: s.game_pin,
        session_status: s.session_status,
        scheduled_at: s.scheduled_at,
        started_at: s.started_at,
        ended_at: s.ended_at,
        created_at: s.created_at,
        participants_count: s.participants.length,
        total_questions: s.questions_snapshot.length,
        mode: s.settings.mode,
        summary: s.summary
          ? {
              winner_name: s.summary.winner_name,
              winner_score: s.summary.winner_score,
              average_score: s.summary.average_score,
              average_accuracy: s.summary.average_accuracy,
              duration_seconds: s.summary.duration_seconds,
              highest_score: s.summary.highest_score,
            }
          : null,
      })),
    });
  });

  app.get("/api/live-quiz/sessions/:sessionId", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    let session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) {
      const across = findSessionAcrossRooms((s) => s.id === req.params.sessionId);
      if (across && across.roomSlug === tenantId) {
        session = across.session;
      }
    }
    if (!session) return res.status(404).json({ detail: "Sesi live quiz tidak ditemukan." });
    if (!canUserControlSession(session, user)) {
      return res.status(403).json({ detail: "Hanya Host atau Admin yang dapat mengakses panel kontrol sesi ini." });
    }
    res.json({ session: buildHostStatePayload(session) });
  });

  app.get("/api/live-quiz/sessions/:sessionId/results", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) {
      return res.status(403).json({ detail: "Akses hasil sesi ditolak." });
    }
    const summary = session.summary || buildFinalSummary(session);
    const participantReviews = getSanitizedLeaderboard(session).map((p) => {
      const answers = session.questions_snapshot.map((q, qIdx) => {
        const ans = session.answers.find((a) => a.question_id === q.id && a.participant_id === p.id);
        let selectedLabel = "Tidak menjawab";
        if (ans) {
          if (q.question_type === "type_answer") {
            selectedLabel = String(Array.isArray(ans.selected_answer) ? ans.selected_answer[0] || "" : ans.selected_answer || "");
          } else {
            const ids = Array.isArray(ans.selected_answer) ? ans.selected_answer : [ans.selected_answer];
            selectedLabel = ids
              .map((id) => q.answers.find((opt) => opt.id === id)?.answer_text || id)
              .join(", ");
          }
        }
        return {
          question_index: qIdx,
          question_text: q.question_text,
          selected_label: selectedLabel,
          is_correct: ans ? ans.is_correct : false,
          answered: Boolean(ans),
          response_time_ms: ans ? ans.response_time_ms : 0,
          points_earned: ans ? ans.points_earned + ans.streak_bonus : 0,
        };
      });
      return { ...p, answers };
    });

    res.json({
      session: buildHostStatePayload(session),
      summary,
      participant_reviews: participantReviews,
    });
  });

  app.get("/api/live-quiz/sessions/:sessionId/export.xlsx", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) {
      return res.status(403).json({ detail: "Akses ekspor ditolak." });
    }

    const summary = session.summary || buildFinalSummary(session);
    const leaderboard = getSanitizedLeaderboard(session);
    const wb = XLSX.utils.book_new();

    const overviewRows = [
      { Metrik: "Judul Kuis", Nilai: session.quiz_title },
      { Metrik: "Kategori", Nilai: session.quiz_category },
      { Metrik: "Host", Nilai: session.host_name },
      { Metrik: "Game PIN", Nilai: session.game_pin },
      { Metrik: "Mode", Nilai: session.settings.mode === "team" ? "Team Mode" : "Individual Mode" },
      { Metrik: "Total Peserta", Nilai: summary.total_participants },
      { Metrik: "Total Pertanyaan", Nilai: summary.total_questions },
      { Metrik: "Durasi (detik)", Nilai: summary.duration_seconds },
      { Metrik: "Skor Tertinggi", Nilai: summary.highest_score },
      { Metrik: "Rata-rata Skor", Nilai: summary.average_score },
      { Metrik: "Rata-rata Akurasi (%)", Nilai: `${summary.average_accuracy}%` },
      { Metrik: "Pemenang", Nilai: summary.winner_name || "-" },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(overviewRows), "Ringkasan");

    const participantRows = leaderboard.map((p) => ({
      Peringkat: p.current_rank,
      Nama: p.display_name,
      Tim: p.team_name || "-",
      "Total Skor": p.total_score,
      Benar: p.correct_answers,
      Salah: p.incorrect_answers,
      "Tidak Dijawab": p.unanswered_questions,
      "Rata-rata Respon (dtk)": Number((p.average_response_time_ms / 1000).toFixed(2)),
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(participantRows.length ? participantRows : [{ Info: "Belum ada peserta" }]),
      "Hasil Peserta"
    );

    const questionRows = (summary.question_stats || []).map((q: any) => ({
      No: q.question_index + 1,
      Pertanyaan: q.question_text,
      Tipe: q.question_type,
      "Total Menjawab": q.total_answered,
      Benar: q.correct_count,
      Salah: q.incorrect_count,
      "Akurasi (%)": `${q.accuracy_rate}%`,
      "Rata-rata Respon (dtk)": Number((q.avg_response_time_ms / 1000).toFixed(2)),
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(questionRows.length ? questionRows : [{ Info: "Tidak ada data" }]),
      "Analisis Pertanyaan"
    );

    if (session.settings.mode === "team" && Array.isArray(summary.team_rankings) && summary.team_rankings.length) {
      const teamRows = summary.team_rankings.map((t: any) => ({
        Peringkat: t.rank,
        Tim: t.team_name,
        Anggota: t.member_count,
        "Total Skor": t.total_score,
        "Rata-rata Skor": t.avg_score,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(teamRows), "Ranking Tim");
    }

    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    const safeFilename = session.quiz_title.replace(/[^a-z0-9_-]+/gi, "_").slice(0, 48) || "live_quiz";
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="ASLISPACE_LiveQuiz_${safeFilename}_${session.game_pin}.xlsx"`
    );
    res.send(buf);
  });

  app.post("/api/live-quiz/sessions/:sessionId/open-lobby", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) return res.status(403).json({ detail: "Forbidden" });
    if (session.session_status === "scheduled") {
      session.session_status = "lobby";
      session.updated_at = new Date().toISOString();
      deps.saveDbToFile();
    }
    res.json({ session: buildHostStatePayload(session) });
  });

  app.post("/api/live-quiz/sessions/:sessionId/start", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) return res.status(403).json({ detail: "Forbidden" });
    if (session.session_status !== "lobby" && session.session_status !== "scheduled") {
      return res.status(400).json({ detail: "Sesi sudah berjalan atau telah selesai." });
    }
    session.started_at = new Date().toISOString();
    session.current_question_index = -1;
    broadcastSessionEvent(session, "game_started");
    startNextQuestionOnServer(tenantId, session.id);
    res.json({ session: buildHostStatePayload(session) });
  });

  app.post("/api/live-quiz/sessions/:sessionId/reveal", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) return res.status(403).json({ detail: "Forbidden" });
    if (session.session_status === "question") {
      finishQuestionOnServer(tenantId, session.id);
    }
    res.json({ session: buildHostStatePayload(session) });
  });

  app.post("/api/live-quiz/sessions/:sessionId/next", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) return res.status(403).json({ detail: "Forbidden" });

    clearSessionTimer(session.id);
    if (session.session_status === "question") {
      finishQuestionOnServer(tenantId, session.id);
    } else if (session.session_status === "answer_reveal") {
      showLeaderboardOrAdvance(tenantId, session.id);
    } else if (session.session_status === "leaderboard" || session.session_status === "lobby") {
      startNextQuestionOnServer(tenantId, session.id);
    }
    res.json({ session: buildHostStatePayload(session) });
  });

  app.post("/api/live-quiz/sessions/:sessionId/skip", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) return res.status(403).json({ detail: "Forbidden" });

    clearSessionTimer(session.id);
    if (session.session_status === "finished") {
      return res.json({ session: buildHostStatePayload(session) });
    }
    startNextQuestionOnServer(tenantId, session.id);
    res.json({ session: buildHostStatePayload(session) });
  });

  app.post("/api/live-quiz/sessions/:sessionId/pause", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) return res.status(403).json({ detail: "Forbidden" });
    if (
      session.session_status === "paused" ||
      session.session_status === "finished" ||
      session.session_status === "lobby"
    ) {
      return res.json({ session: buildHostStatePayload(session) });
    }

    clearSessionTimer(session.id);
    session.remaining_ms_on_pause = getCurrentQuestionRemainingMs(session);
    session.phase_before_pause = session.session_status;
    session.paused_at_ms = Date.now();
    session.session_status = "paused";
    session.updated_at = new Date().toISOString();
    deps.saveDbToFile();
    broadcastSessionEvent(session, "game_paused");
    res.json({ session: buildHostStatePayload(session) });
  });

  app.post("/api/live-quiz/sessions/:sessionId/resume", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) return res.status(403).json({ detail: "Forbidden" });
    if (session.session_status !== "paused") {
      return res.json({ session: buildHostStatePayload(session) });
    }

    const restorePhase = session.phase_before_pause || "question";
    const remaining = Math.max(1000, session.remaining_ms_on_pause ?? 5000);
    session.session_status = restorePhase;
    session.phase_before_pause = null;
    session.paused_at_ms = null;
    session.remaining_ms_on_pause = null;
    if (restorePhase === "question") {
      session.question_started_at_ms = Date.now() - Math.max(0, session.question_duration_ms - remaining);
      sessionTimers.set(
        session.id,
        setTimeout(() => {
          finishQuestionOnServer(tenantId, session.id);
        }, remaining)
      );
    }
    session.updated_at = new Date().toISOString();
    deps.saveDbToFile();
    broadcastSessionEvent(session, "game_resumed");
    res.json({ session: buildHostStatePayload(session) });
  });

  app.post("/api/live-quiz/sessions/:sessionId/end", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const session = sessions.find((s) => s.id === req.params.sessionId);
    if (!session) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    if (!canUserControlSession(session, user)) return res.status(403).json({ detail: "Forbidden" });

    finishSessionOnServer(tenantId, session.id);
    res.json({ session: buildHostStatePayload(session) });
  });

  // =========================================================================
  // PUBLIC / PARTICIPANT ROUTES (PIN Lookup, Join, Reconnect, Submit Answer)
  // =========================================================================
  app.get("/api/live-quiz/public/pin/:pin", (req: Request, res: Response) => {
    const cleanPin = String(req.params.pin || "").replace(/\D+/g, "").slice(0, 8);
    if (!cleanPin) return res.status(400).json({ detail: "Game PIN tidak valid." });

    const found = findSessionAcrossRooms(
      (s) => s.game_pin === cleanPin && s.session_status !== "finished"
    );
    if (!found) {
      return res.status(404).json({ detail: "Game PIN tidak ditemukan atau sesi sudah berakhir." });
    }
    const { session } = found;
    if (session.session_status === "scheduled") {
      return res.status(400).json({ detail: "Sesi ini masih terjadwal dan lobi belum dibuka oleh Host." });
    }
    if (session.session_status !== "lobby" && !session.settings.allow_late_join) {
      return res.status(403).json({ detail: "Permainan sudah dimulai dan Late Join dinonaktifkan oleh Host." });
    }
    res.json({
      session_id: session.id,
      quiz_title: session.quiz_title,
      quiz_category: session.quiz_category,
      host_name: session.host_name,
      game_pin: session.game_pin,
      session_status: session.session_status,
      participants_count: session.participants.length,
      max_participants: session.settings.max_participants,
      require_name: session.settings.require_name,
      randomize_names: session.settings.randomize_names,
      mode: session.settings.mode,
      team_names: session.settings.team_names,
    });
  });

  app.post("/api/live-quiz/public/join", (req: Request, res: Response) => {
    const cleanPin = String(req.body?.pin || "").replace(/\D+/g, "").slice(0, 8);
    const existingToken = String(req.body?.participant_token || "").trim();
    if (!cleanPin) return res.status(400).json({ detail: "Game PIN wajib diisi." });

    const found = findSessionAcrossRooms((s) => s.game_pin === cleanPin);
    if (!found) {
      return res.status(404).json({ detail: "Game PIN tidak ditemukan." });
    }

    return deps.runInRoom(found.roomSlug, () => {
      const session = found.session;
      // 1. Reconnection path if existing participant token matches
      if (existingToken) {
        const existing = session.participants.find((p) => p.token === existingToken);
        if (existing) {
          existing.connection_status = "READY";
          existing.last_seen_at = new Date().toISOString();
          deps.saveDbToFile();
          broadcastSessionEvent(session, "participant_reconnected", {
            participant: getSanitizedParticipant(existing),
          });
          return res.json({
            reconnected: true,
            participant_token: existing.token,
            state: buildParticipantStatePayload(session, existing),
          });
        }
      }

      if (session.session_status === "finished") {
        return res.status(400).json({ detail: "Permainan ini sudah selesai." });
      }
      if (session.session_status === "scheduled") {
        return res.status(400).json({ detail: "Lobi belum dibuka oleh Host." });
      }
      if (session.session_status !== "lobby" && !session.settings.allow_late_join) {
        return res.status(403).json({ detail: "Permainan sudah dimulai dan tidak menerima peserta baru." });
      }
      if (session.participants.length >= session.settings.max_participants) {
        return res.status(400).json({ detail: "Kapasitas peserta sesi ini sudah penuh." });
      }

      const authUser = deps.getReqUser(req);
      const useProfile = Boolean(req.body?.use_profile && authUser);

      // If an authenticated ASLISPACE user rejoins the same session via PIN, reconnect cleanly
      if (useProfile && authUser?.user_id) {
        const existingAccountParticipant = session.participants.find(
          (p) => p.user_id && p.user_id === authUser.user_id
        );
        if (existingAccountParticipant) {
          existingAccountParticipant.connection_status = "READY";
          existingAccountParticipant.last_seen_at = new Date().toISOString();
          const requestedAvatarUrl = sanitizeSafeUrl(req.body?.avatar_url);
          if (requestedAvatarUrl) {
            existingAccountParticipant.avatar_url = requestedAvatarUrl;
          }
          deps.saveDbToFile();
          broadcastSessionEvent(session, "participant_reconnected", {
            participant: getSanitizedParticipant(existingAccountParticipant),
          });
          return res.json({
            reconnected: true,
            participant_token: existingAccountParticipant.token,
            state: buildParticipantStatePayload(session, existingAccountParticipant),
          });
        }
      }

      let displayName = String(
        req.body?.display_name ?? (useProfile ? authUser?.name || authUser?.email?.split("@")[0] || "" : "")
      )
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 36);
      if (session.settings.randomize_names || (!displayName && !session.settings.require_name)) {
        const adj = RANDOM_ADJECTIVES[crypto.randomInt(0, RANDOM_ADJECTIVES.length)];
        const noun = RANDOM_NOUNS[crypto.randomInt(0, RANDOM_NOUNS.length)];
        displayName = `${noun} ${adj} ${crypto.randomInt(10, 99)}`;
      }
      if (!displayName) {
        return res.status(400).json({ detail: "Nama peserta wajib diisi." });
      }
      const lowerName = displayName.toLowerCase();
      if (
        session.settings.blocked_nicknames.some((bad) => bad && lowerName.includes(bad.toLowerCase()))
      ) {
        return res.status(400).json({ detail: "Nama panggilan ini tidak diizinkan dalam sesi ini." });
      }

      // Ensure unique visible display name within the session
      let uniqueName = displayName;
      let suffix = 2;
      while (session.participants.some((p) => p.display_name.toLowerCase() === uniqueName.toLowerCase())) {
        uniqueName = `${displayName.slice(0, 31)} #${suffix}`;
        suffix += 1;
      }

      let teamName: string | null = null;
      if (session.settings.mode === "team") {
        const requestedTeam = String(req.body?.team_name || "").trim();
        if (requestedTeam && session.settings.team_names.includes(requestedTeam)) {
          teamName = requestedTeam;
        } else {
          // Auto-balance to team with fewest members
          const counts = session.settings.team_names.map((tn) => ({
            tn,
            cnt: session.participants.filter((p) => p.team_name === tn).length,
          }));
          counts.sort((a, b) => a.cnt - b.cnt);
          teamName = counts[0]?.tn || session.settings.team_names[0] || "Tim Merah";
        }
      }

      const now = new Date().toISOString();
      const missedCount =
        session.current_question_index > 0 ? session.current_question_index : 0;

      const rawAvatarId = req.body?.avatar_id;
      const parsedAvatarId =
        rawAvatarId !== undefined && rawAvatarId !== null && rawAvatarId !== ""
          ? clampNum(rawAvatarId, 0, 11, 0)
          : null;

      let resolvedAvatarUrl = sanitizeSafeUrl(req.body?.avatar_url);
      if (!resolvedAvatarUrl && useProfile && authUser) {
        const rawUserAvatar = String(authUser.avatar || authUser.picture || "").trim();
        if (rawUserAvatar) {
          resolvedAvatarUrl = sanitizeSafeUrl(
            !rawUserAvatar.startsWith("http") && !rawUserAvatar.startsWith("/")
              ? `/api/files/${encodeURIComponent(rawUserAvatar)}`
              : rawUserAvatar
          );
        }
      }

      const participant: LiveQuizParticipant = {
        id: generateId("p"),
        token: crypto.randomBytes(24).toString("hex"),
        user_id: authUser?.user_id || null,
        display_name: uniqueName,
        avatar_id: parsedAvatarId,
        avatar_url: resolvedAvatarUrl || null,
        team_name: teamName,
        total_score: 0,
        current_rank: session.participants.length + 1,
        previous_rank: session.participants.length + 1,
        rank_delta: 0,
        streak: 0,
        correct_answers: 0,
        incorrect_answers: 0,
        unanswered_questions: missedCount,
        total_response_time_ms: 0,
        average_response_time_ms: 0,
        connection_status: "READY",
        joined_at: now,
        last_seen_at: now,
        last_question_points: 0,
        last_question_correct: null,
      };

      session.participants.push(participant);
      recomputeSessionRankings(session, false);
      session.updated_at = now;
      deps.saveDbToFile();

      broadcastSessionEvent(session, "participant_joined", {
        participant: getSanitizedParticipant(participant),
      });

      return res.status(201).json({
        reconnected: false,
        participant_token: participant.token,
        state: buildParticipantStatePayload(session, participant),
      });
    });
  });

  app.get("/api/live-quiz/public/sessions/:sessionId/state", (req: Request, res: Response) => {
    const token = String(
      req.headers["x-participant-token"] || req.query.participant_token || ""
    ).trim();
    if (!token) return res.status(401).json({ detail: "Token peserta wajib disertakan." });
    const found = findSessionAcrossRooms((s) => s.id === req.params.sessionId);
    if (!found) return res.status(404).json({ detail: "Sesi tidak ditemukan." });
    const participant = found.session.participants.find((p) => p.token === token);
    if (!participant) return res.status(401).json({ detail: "Sesi peserta tidak valid." });

    res.json({ state: buildParticipantStatePayload(found.session, participant) });
  });

  app.post("/api/live-quiz/public/sessions/:sessionId/answer", (req: Request, res: Response) => {
    const token = String(
      req.headers["x-participant-token"] || req.body?.participant_token || ""
    ).trim();
    if (!token) return res.status(401).json({ detail: "Token peserta wajib disertakan." });

    const found = findSessionAcrossRooms((s) => s.id === req.params.sessionId);
    if (!found) return res.status(404).json({ detail: "Sesi tidak ditemukan." });

    return deps.runInRoom(found.roomSlug, () => {
      const session = found.session;
      const participant = session.participants.find((p) => p.token === token);
      if (!participant) return res.status(401).json({ detail: "Peserta tidak terdaftar di sesi ini." });

      if (session.session_status !== "question" || !session.question_started_at_ms) {
        return res.status(400).json({ detail: "Waktu menjawab sedang tidak aktif." });
      }
      const question = session.questions_snapshot[session.current_question_index];
      if (!question) {
        return res.status(400).json({ detail: "Pertanyaan aktif tidak ditemukan." });
      }
      const reqQuestionId = String(req.body?.question_id || question.id);
      if (reqQuestionId !== question.id) {
        return res.status(409).json({ detail: "Pertanyaan sudah berpindah." });
      }

      const nowMs = Date.now();
      const responseTimeMs = Math.max(0, nowMs - session.question_started_at_ms);
      if (responseTimeMs > session.question_duration_ms + 750) {
        return res.status(400).json({ detail: "Waktu menjawab telah habis." });
      }

      const rawSelected = req.body?.selected_answer;
      const selectedAnswer: string | string[] = Array.isArray(rawSelected)
        ? rawSelected.map((v: any) => String(v ?? "").slice(0, 120)).slice(0, 10)
        : String(rawSelected ?? "").slice(0, 200);

      // Allow participants to change/revise their choice while time still remains;
      // final grading & correctness reveal happen strictly when the question timer ends.
      const existing = session.answers.find(
        (a) => a.question_id === question.id && a.participant_id === participant.id
      );

      if (existing) {
        existing.selected_answer = selectedAnswer;
        existing.response_time_ms = Math.min(responseTimeMs, session.question_duration_ms);
        existing.submitted_at = new Date(nowMs).toISOString();
      } else {
        const answerRecord: LiveQuizParticipantAnswer = {
          id: generateId("ans"),
          session_id: session.id,
          participant_id: participant.id,
          question_id: question.id,
          selected_answer: selectedAnswer,
          is_correct: false,
          response_time_ms: Math.min(responseTimeMs, session.question_duration_ms),
          points_earned: 0,
          streak_bonus: 0,
          double_points_applied: false,
          submitted_at: new Date(nowMs).toISOString(),
        };
        session.answers.push(answerRecord);
      }

      participant.last_seen_at = new Date(nowMs).toISOString();
      deps.saveDbToFile();

      broadcastSessionEvent(session, "answer_submitted", {
        question_id: question.id,
        participant_id: participant.id,
        answered_count: session.answers.filter((a) => a.question_id === question.id).length,
      });

      return res.status(existing ? 200 : 201).json({
        locked: false,
        updated: Boolean(existing),
        state: buildParticipantStatePayload(session, participant),
      });
    });
  });

  app.post("/api/live-quiz/public/sessions/:sessionId/powerup", (req: Request, res: Response) => {
    const token = String(
      req.headers["x-participant-token"] || req.body?.participant_token || ""
    ).trim();
    if (!token) return res.status(401).json({ detail: "Token peserta wajib disertakan." });

    const found = findSessionAcrossRooms((s) => s.id === req.params.sessionId);
    if (!found) return res.status(404).json({ detail: "Sesi tidak ditemukan." });

    return deps.runInRoom(found.roomSlug, () => {
      const session = found.session;
      const participant = session.participants.find((p) => p.token === token);
      if (!participant) return res.status(401).json({ detail: "Peserta tidak terdaftar di sesi ini." });

      if (session.session_status !== "question") {
        return res.status(400).json({ detail: "Power-up hanya dapat digunakan saat soal sedang berlangsung." });
      }
      const question = session.questions_snapshot[session.current_question_index];
      if (!question) {
        return res.status(400).json({ detail: "Pertanyaan aktif tidak ditemukan." });
      }
      const reqQuestionId = String(req.body?.question_id || question.id);
      if (reqQuestionId !== question.id) {
        return res.status(409).json({ detail: "Pertanyaan sudah berpindah." });
      }
      // Power-ups can be activated any time while the question timer is active
      // (final grading happens when the timer expires).

      const powerupType = String(req.body?.type || "").trim();
      if (!participant.powerups_used) participant.powerups_used = {};

      if (powerupType === "double_points") {
        if (participant.powerups_used.double_points) {
          return res.status(400).json({ detail: "Power-up 2× Poin sudah pernah digunakan di sesi ini." });
        }
        participant.powerups_used.double_points = true;
        participant.active_double_points_question_id = question.id;
        deps.saveDbToFile();
        return res.json({
          ok: true,
          type: "double_points",
          state: buildParticipantStatePayload(session, participant),
        });
      }

      if (powerupType === "fifty_fifty") {
        if (participant.powerups_used.fifty_fifty) {
          return res.status(400).json({ detail: "Power-up 50:50 sudah pernah digunakan di sesi ini." });
        }
        if (question.question_type !== "multiple_choice" || question.answers.length < 3) {
          return res.status(400).json({ detail: "50:50 hanya tersedia untuk Pilihan Ganda (min. 3 opsi)." });
        }
        const wrongOpts = question.answers.filter((a) => !a.is_correct);
        const eliminateCount = Math.min(2, Math.max(0, wrongOpts.length - 1));
        if (eliminateCount <= 0) {
          return res.status(400).json({ detail: "Tidak ada opsi salah yang bisa dieliminasi." });
        }
        const eliminatedIds = shuffleArray(wrongOpts)
          .slice(0, eliminateCount)
          .map((a) => a.id);
        participant.powerups_used.fifty_fifty = true;
        if (!participant.fifty_fifty_eliminated) participant.fifty_fifty_eliminated = {};
        participant.fifty_fifty_eliminated[question.id] = eliminatedIds;
        deps.saveDbToFile();
        return res.json({
          ok: true,
          type: "fifty_fifty",
          eliminated_option_ids: eliminatedIds,
          state: buildParticipantStatePayload(session, participant),
        });
      }

      return res.status(400).json({ detail: "Jenis power-up tidak valid." });
    });
  });

  // =========================================================================
  // ANALYTICS ENDPOINT (Organization / Personal)
  // =========================================================================
  app.get("/api/live-quiz/analytics", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { quizzes, sessions } = ensureLiveQuizCollections(deps.db, tenantId);
    const admin = isAdminUser(user);

    const finished = (admin ? sessions : sessions.filter((s) => s.host_id === user.user_id))
      .filter((s) => s.session_status === "finished")
      .sort((a, b) => String(b.ended_at || b.created_at).localeCompare(String(a.ended_at || a.created_at)));

    const totalSessions = finished.length;
    const totalParticipants = finished.reduce((acc, s) => acc + s.participants.length, 0);
    const avgAccuracy =
      totalSessions > 0
        ? Math.round(
            finished.reduce((acc, s) => acc + (s.summary?.average_accuracy || 0), 0) / totalSessions
          )
        : 0;
    const avgScore =
      totalSessions > 0
        ? Math.round(
            finished.reduce((acc, s) => acc + (s.summary?.average_score || 0), 0) / totalSessions
          )
        : 0;

    // Aggregate per-quiz performance
    const byQuiz = new Map<
      string,
      {
        quiz_id: string;
        quiz_title: string;
        category: string;
        sessions_count: number;
        participants_count: number;
        avg_accuracy_sum: number;
        avg_score_sum: number;
      }
    >();
    for (const s of finished) {
      const cur = byQuiz.get(s.quiz_id) || {
        quiz_id: s.quiz_id,
        quiz_title: s.quiz_title,
        category: s.quiz_category,
        sessions_count: 0,
        participants_count: 0,
        avg_accuracy_sum: 0,
        avg_score_sum: 0,
      };
      cur.sessions_count += 1;
      cur.participants_count += s.participants.length;
      cur.avg_accuracy_sum += s.summary?.average_accuracy || 0;
      cur.avg_score_sum += s.summary?.average_score || 0;
      byQuiz.set(s.quiz_id, cur);
    }

    const quizPerformance = Array.from(byQuiz.values()).map((item) => ({
      quiz_id: item.quiz_id,
      quiz_title: item.quiz_title,
      category: item.category,
      sessions_count: item.sessions_count,
      participants_count: item.participants_count,
      avg_accuracy: item.sessions_count > 0 ? Math.round(item.avg_accuracy_sum / item.sessions_count) : 0,
      avg_score: item.sessions_count > 0 ? Math.round(item.avg_score_sum / item.sessions_count) : 0,
    }));

    // Collect hardest & easiest questions across sessions
    const allQStats = finished.flatMap((s) =>
      (s.summary?.question_stats || []).map((qs: any) => ({
        ...qs,
        quiz_title: s.quiz_title,
        session_id: s.id,
      }))
    );
    const validQStats = allQStats.filter((q) => q.total_answered > 0);
    const hardestQuestions = [...validQStats]
      .sort((a, b) => a.accuracy_rate - b.accuracy_rate)
      .slice(0, 5);
    const easiestQuestions = [...validQStats]
      .sort((a, b) => b.accuracy_rate - a.accuracy_rate)
      .slice(0, 5);

    res.json({
      is_admin: admin,
      totals: {
        total_quizzes: (admin ? quizzes : quizzes.filter((q) => q.created_by === user.user_id)).length,
        total_finished_sessions: totalSessions,
        total_participants: totalParticipants,
        average_accuracy: avgAccuracy,
        average_score: avgScore,
      },
      quiz_performance: quizPerformance,
      hardest_questions: hardestQuestions,
      easiest_questions: easiestQuestions,
      history: finished.map((s) => ({
        id: s.id,
        quiz_id: s.quiz_id,
        quiz_title: s.quiz_title,
        quiz_category: s.quiz_category,
        host_name: s.host_name,
        game_pin: s.game_pin,
        mode: s.settings.mode,
        participants_count: s.participants.length,
        total_questions: s.questions_snapshot.length,
        started_at: s.started_at,
        ended_at: s.ended_at || s.updated_at,
        duration_seconds: s.summary?.duration_seconds || 0,
        winner_name: s.summary?.winner_name || "-",
        winner_score: s.summary?.winner_score || 0,
        average_score: s.summary?.average_score || 0,
        average_accuracy: s.summary?.average_accuracy || 0,
      })),
    });
  });

  // =========================================================================
  // MONTHLY LEADERBOARD & USER CHAMPION BADGES
  // =========================================================================
  app.get("/api/live-quiz/monthly-leaderboard", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const tenantId = deps.getActiveRoomSlug();
    const { sessions, badges } = ensureLiveQuizCollections(deps.db, tenantId);

    const nowMonth = new Date().toISOString().slice(0, 7);
    const reqMonth = String(req.query.month || "").trim();
    const activeMonth = /^\d{4}-\d{2}$/.test(reqMonth) ? reqMonth : nowMonth;

    const finished = sessions.filter((s) => s.session_status === "finished");
    const monthSet = new Set<string>([nowMonth, activeMonth]);
    for (const s of finished) {
      monthSet.add(getSessionMonth(s));
    }
    const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

    const usersById = new Map<string, any>();
    for (const u of Array.isArray(deps.db.users) ? deps.db.users : []) {
      if (u?.user_id) usersById.set(String(u.user_id), u);
    }

    const monthlySessions = finished.filter((s) => getSessionMonth(s) === activeMonth);
    const statsMap = new Map<
      string,
      {
        key: string;
        user_id: string | null;
        display_name: string;
        avatar_url: string | null;
        avatar_id: number | null;
        total_score: number;
        wins: number;
        podiums: number;
        sessions_played: number;
        correct_answers: number;
        total_answered: number;
        badge_set: Set<LiveQuizBadgeId>;
      }
    >();

    for (const s of monthlySessions) {
      for (const p of s.participants) {
        const key = p.user_id ? `u:${p.user_id}` : `g:${p.display_name.trim().toLowerCase()}`;
        const profile = p.user_id ? usersById.get(p.user_id) : null;
        let row = statsMap.get(key);
        if (!row) {
          row = {
            key,
            user_id: p.user_id || null,
            display_name: profile?.name || p.display_name,
            avatar_url: profile?.avatar_url || p.avatar_url || null,
            avatar_id: typeof p.avatar_id === "number" ? p.avatar_id : null,
            total_score: 0,
            wins: 0,
            podiums: 0,
            sessions_played: 0,
            correct_answers: 0,
            total_answered: 0,
            badge_set: new Set<LiveQuizBadgeId>(),
          };
          statsMap.set(key, row);
        }
        row.total_score += p.total_score || 0;
        row.sessions_played += 1;
        row.correct_answers += p.correct_answers || 0;
        row.total_answered += (p.correct_answers || 0) + (p.incorrect_answers || 0);
        if (p.current_rank === 1 && p.total_score > 0) row.wins += 1;
        if (p.current_rank >= 1 && p.current_rank <= 3 && p.total_score > 0) row.podiums += 1;
        for (const b of computeParticipantEarnedBadges(s, p)) {
          row.badge_set.add(b);
        }
      }
    }

    // Also include badges stored explicitly for that month
    for (const b of badges) {
      if (b.month !== activeMonth) continue;
      const row = statsMap.get(`u:${b.user_id}`);
      if (row) row.badge_set.add(b.badge_id);
    }

    const leaderboard = Array.from(statsMap.values())
      .sort((a, b) => {
        if (b.total_score !== a.total_score) return b.total_score - a.total_score;
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.podiums !== a.podiums) return b.podiums - a.podiums;
        return b.correct_answers - a.correct_answers;
      })
      .map((row, idx) => ({
        rank: idx + 1,
        key: row.key,
        user_id: row.user_id,
        display_name: row.display_name,
        avatar_url: row.avatar_url,
        avatar_id: row.avatar_id,
        total_score: row.total_score,
        wins: row.wins,
        podiums: row.podiums,
        sessions_played: row.sessions_played,
        correct_answers: row.correct_answers,
        total_answered: row.total_answered,
        accuracy:
          row.total_answered > 0 ? Math.round((row.correct_answers / row.total_answered) * 100) : 0,
        badges: Array.from(row.badge_set).map((id) => LIVE_QUIZ_BADGE_CATALOG[id]).filter(Boolean),
      }));

    const myRank = leaderboard.find((item) => item.user_id === user.user_id) || null;

    res.json({
      month: activeMonth,
      available_months: availableMonths,
      total_sessions: monthlySessions.length,
      leaderboard,
      my_rank: myRank,
    });
  });

  app.get("/api/live-quiz/badges/:userId", (req: Request, res: Response) => {
    const user = deps.getReqUser(req);
    if (!user) return res.status(401).json({ detail: "Unauthorized" });
    const targetUserId = String(req.params.userId || "").trim();
    if (!targetUserId) return res.status(400).json({ detail: "userId wajib diisi." });

    const tenantId = deps.getActiveRoomSlug();
    const { sessions, badges } = ensureLiveQuizCollections(deps.db, tenantId);
    const finished = sessions.filter((s) => s.session_status === "finished");

    // Reconcile stored badges + any legacy finished sessions cleanly
    const badgeCounts = new Map<LiveQuizBadgeId, { count: number; last_awarded_at: string }>();
    const countedKeys = new Set<string>();

    const recordBadge = (sessionId: string, badgeId: LiveQuizBadgeId, awardedAt: string) => {
      const key = `${sessionId}::${badgeId}`;
      if (countedKeys.has(key)) return;
      countedKeys.add(key);
      const prev = badgeCounts.get(badgeId);
      if (!prev) {
        badgeCounts.set(badgeId, { count: 1, last_awarded_at: awardedAt });
      } else {
        badgeCounts.set(badgeId, {
          count: prev.count + 1,
          last_awarded_at: awardedAt > prev.last_awarded_at ? awardedAt : prev.last_awarded_at,
        });
      }
    };

    for (const b of badges) {
      if (b.user_id === targetUserId) {
        recordBadge(b.session_id, b.badge_id, b.awarded_at);
      }
    }

    let totalSessions = 0;
    let totalWins = 0;
    let totalPodiums = 0;
    let totalScore = 0;
    const recentWins: Array<{
      session_id: string;
      quiz_title: string;
      rank: number;
      score: number;
      ended_at: string;
    }> = [];

    for (const s of finished) {
      const p = s.participants.find((item) => item.user_id === targetUserId);
      if (!p) continue;
      totalSessions += 1;
      totalScore += p.total_score || 0;
      const endedAt = s.ended_at || s.updated_at || s.created_at;
      if (p.current_rank === 1 && p.total_score > 0) totalWins += 1;
      if (p.current_rank >= 1 && p.current_rank <= 3 && p.total_score > 0) {
        totalPodiums += 1;
        recentWins.push({
          session_id: s.id,
          quiz_title: s.quiz_title,
          rank: p.current_rank,
          score: p.total_score,
          ended_at: endedAt,
        });
      }
      for (const bid of computeParticipantEarnedBadges(s, p)) {
        recordBadge(s.id, bid, endedAt);
      }
    }

    recentWins.sort((a, b) => String(b.ended_at).localeCompare(String(a.ended_at)));

    const badgeOrder: LiveQuizBadgeId[] = [
      "champion",
      "podium",
      "sharpshooter",
      "streak_master",
      "speedster",
    ];
    const earnedBadges = badgeOrder
      .filter((id) => badgeCounts.has(id))
      .map((id) => ({
        ...LIVE_QUIZ_BADGE_CATALOG[id],
        count: badgeCounts.get(id)!.count,
        last_awarded_at: badgeCounts.get(id)!.last_awarded_at,
      }));

    res.json({
      user_id: targetUserId,
      total_sessions: totalSessions,
      total_wins: totalWins,
      total_podiums: totalPodiums,
      total_score: totalScore,
      badges: earnedBadges,
      recent_wins: recentWins.slice(0, 5),
    });
  });
}
