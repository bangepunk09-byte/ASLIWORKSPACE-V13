import { createElement } from "react";
import { playQuizSfx } from "./liveQuizAudio";

export const QUIZ_CATEGORIES = [
  "Kuisioner / Survei",
  "Onboarding",
  "Training",
  "Product Knowledge",
  "Company Gathering",
  "Kompetisi Divisi",
  "Ice Breaking",
  "Umum",
];

export const QUESTION_TYPE_META = {
  multiple_choice: {
    id: "multiple_choice",
    label: "Pilihan Ganda",
    short: "Pilihan Ganda",
    hint: "2–4 opsi, satu jawaban benar",
  },
  true_false: {
    id: "true_false",
    label: "Benar / Salah",
    short: "Benar / Salah",
    hint: "Dua opsi, satu jawaban benar",
  },
  multiple_select: {
    id: "multiple_select",
    label: "Pilihan Ganda Majemuk",
    short: "Multi Pilih",
    hint: "Bisa lebih dari satu jawaban benar",
  },
  type_answer: {
    id: "type_answer",
    label: "Ketik Jawaban",
    short: "Isian Singkat",
    hint: "Peserta mengetik jawaban sendiri",
  },
};

export const ANSWER_PALETTE = [
  {
    key: "A",
    shape: "triangle",
    bg: "bg-rose-600 hover:bg-rose-700",
    solid: "#E11D48",
    soft: "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200",
    ring: "ring-rose-500",
  },
  {
    key: "B",
    shape: "diamond",
    bg: "bg-blue-600 hover:bg-blue-700",
    solid: "#2563EB",
    soft: "bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-200",
    ring: "ring-blue-500",
  },
  {
    key: "C",
    shape: "circle",
    bg: "bg-amber-600 hover:bg-amber-700",
    solid: "#D97706",
    soft: "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-200",
    ring: "ring-amber-500",
  },
  {
    key: "D",
    shape: "square",
    bg: "bg-emerald-600 hover:bg-emerald-700",
    solid: "#059669",
    soft: "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-200",
    ring: "ring-emerald-500",
  },
];

export function formatGamePin(pin) {
  const digits = String(pin || "").replace(/\D+/g, "");
  if (digits.length === 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return digits || "—";
}

export function formatDurationSeconds(seconds) {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  if (sec < 60) return `${sec} dtk`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m} mnt ${s} dtk` : `${m} mnt`;
}

export function formatQuizDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export const ALLOWED_GAME_JOIN_PATHS = ["/play", "/j", "/quiz/join"];

export function buildJoinUrl(pin, options = {}) {
  const cleanPin = String(pin || "").replace(/\D+/g, "");
  const rawBase = String(options?.baseUrl || "").trim().replace(/\/+$/, "");
  const base = rawBase || (typeof window !== "undefined" ? window.location.origin : "");
  const pathPrefix = ALLOWED_GAME_JOIN_PATHS.includes(options?.path) ? options.path : "/play";
  return cleanPin ? `${base}${pathPrefix}/${cleanPin}` : `${base}${pathPrefix}`;
}

export function buildLiveQuizWsUrl(params = {}) {
  const wsOrigin =
    typeof window !== "undefined"
      ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`
      : "";
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  });
  return `${wsOrigin}/api/live-quiz/ws?${qs.toString()}`;
}

export function createBlankQuestion(order = 0, defaultTimer = 20, defaultPoints = 1000, type = "multiple_choice") {
  const qId = `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  if (type === "true_false") {
    return {
      id: qId,
      question_text: "",
      question_type: "true_false",
      points: defaultPoints,
      timer_duration: defaultTimer,
      image_url: "",
      explanation: "",
      question_order: order,
      answers: [
        { id: `${qId}_true`, answer_text: "Benar", is_correct: true, answer_order: 0 },
        { id: `${qId}_false`, answer_text: "Salah", is_correct: false, answer_order: 1 },
      ],
      accepted_answers: [],
      case_sensitive: false,
      normalize_whitespace: true,
    };
  }
  if (type === "type_answer") {
    return {
      id: qId,
      question_text: "",
      question_type: "type_answer",
      points: defaultPoints,
      timer_duration: defaultTimer,
      image_url: "",
      explanation: "",
      question_order: order,
      answers: [],
      accepted_answers: [""],
      case_sensitive: false,
      normalize_whitespace: true,
    };
  }
  return {
    id: qId,
    question_text: "",
    question_type: type,
    points: defaultPoints,
    timer_duration: defaultTimer,
    image_url: "",
    explanation: "",
    question_order: order,
    answers: [
      { id: `${qId}_a0`, answer_text: "", is_correct: true, answer_order: 0 },
      { id: `${qId}_a1`, answer_text: "", is_correct: false, answer_order: 1 },
      { id: `${qId}_a2`, answer_text: "", is_correct: false, answer_order: 2 },
      { id: `${qId}_a3`, answer_text: "", is_correct: false, answer_order: 3 },
    ],
    accepted_answers: [],
    case_sensitive: false,
    normalize_whitespace: true,
  };
}

export function playQuizSound(kind = "join", enabled = null) {
  playQuizSfx(kind, enabled);
}

export function ShapeGlyph({ shape, className = "h-4 w-4" }) {
  const svgProps = { viewBox: "0 0 20 20", fill: "currentColor", className, "aria-hidden": "true" };
  if (shape === "triangle") {
    return createElement("svg", svgProps, createElement("path", { d: "M10 3L18 17H2L10 3Z" }));
  }
  if (shape === "diamond") {
    return createElement("svg", svgProps, createElement("path", { d: "M10 2L18 10L10 18L2 10L10 2Z" }));
  }
  if (shape === "circle") {
    return createElement("svg", svgProps, createElement("circle", { cx: "10", cy: "10", r: "7.5" }));
  }
  return createElement("svg", svgProps, createElement("rect", { x: "3", y: "3", width: "14", height: "14", rx: "2" }));
}
