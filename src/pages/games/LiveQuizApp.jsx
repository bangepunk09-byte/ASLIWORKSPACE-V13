import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Archive,
  ArrowLeft,
  BarChart3,
  CalendarClock,
  Check,
  Copy,
  Crown,
  Download,
  Edit3,
  Eye,
  Flame,
  LayoutGrid,
  List,
  Maximize2,
  Medal,
  Minimize2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Target,
  Trash2,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { api, errMsg, triggerBlobDownload } from "../../lib/api";
import { AppSelect } from "../../components/ui/select";
import LiveQuizBuilder from "./LiveQuizBuilder";
import LiveQuizAudioControl from "./LiveQuizAudioControl";
import { QuizPlayerAvatar } from "./LiveQuizVisuals";
import { playQuizSfx, unlockQuizAudio } from "./liveQuizAudio";
import {
  QUIZ_CATEGORIES,
  buildJoinUrl,
  formatDurationSeconds,
  formatGamePin,
  formatQuizDate,
} from "./liveQuizHelpers";

const NAV_TABS = [
  { id: "quizzes", label: "Daftar Kuis" },
  { id: "sessions", label: "Sesi Aktif" },
  { id: "monthly", label: "Klasemen" },
  { id: "analytics", label: "Riwayat" },
];

const BADGE_ICON_MAP = {
  champion: { Icon: Crown, cls: "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-400/40" },
  podium: { Icon: Medal, cls: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-400/40" },
  sharpshooter: { Icon: Target, cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-400/40" },
  streak_master: { Icon: Flame, cls: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-400/40" },
  speedster: { Icon: Zap, cls: "bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-400/40" },
};

function formatMonthLabel(ym) {
  if (!/^\d{4}-\d{2}$/.test(String(ym || ""))) return ym || "-";
  const [y, m] = ym.split("-");
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
}

function StartSessionModal({ open, quiz, onClose, onCreated }) {
  const [allowLateJoin, setAllowLateJoin] = useState(true);
  const [requireName, setRequireName] = useState(true);
  const [randomizeNames, setRandomizeNames] = useState(false);
  const [maxParticipants, setMaxParticipants] = useState(100);
  const [mode, setMode] = useState("individual");
  const [teamNamesRaw, setTeamNamesRaw] = useState("Tim Merah, Tim Biru, Tim Hijau, Tim Kuning");
  const [gameFlow, setGameFlow] = useState("automatic");
  const [autoRevealSec, setAutoRevealSec] = useState(3);
  const [autoLeaderboardSec, setAutoLeaderboardSec] = useState(5);
  const [showLeaderboard, setShowLeaderboard] = useState(true);
  const [confirmBeforeStart, setConfirmBeforeStart] = useState(false);
  const [blockedRaw, setBlockedRaw] = useState("");
  const [scheduleLater, setScheduleLater] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open || !quiz) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const teamNames = teamNamesRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const blocked = blockedRaw
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const payload = {
        quiz_id: quiz.id,
        scheduled_at: scheduleLater && scheduledAt ? new Date(scheduledAt).toISOString() : null,
        settings: {
          allow_late_join: allowLateJoin,
          require_name: requireName,
          randomize_names: randomizeNames,
          max_participants: Number(maxParticipants) || 100,
          mode,
          team_names: teamNames.length >= 2 ? teamNames : ["Tim Merah", "Tim Biru"],
          game_flow: gameFlow,
          auto_reveal_seconds: Number(autoRevealSec) || 3,
          auto_leaderboard_seconds: Number(autoLeaderboardSec) || 5,
          show_leaderboard: showLeaderboard,
          confirm_before_start: confirmBeforeStart,
          blocked_nicknames: blocked,
        },
      };
      const { data } = await api.post("/live-quiz/sessions", payload);
      if (data?.session) {
        onCreated(data.session, scheduleLater && Boolean(scheduledAt));
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal membuat sesi live quiz."));
    } finally {
      setSubmitting(false);
    }
  };

  const portalTarget =
    typeof document !== "undefined" ? document.fullscreenElement || document.body : null;
  if (!portalTarget) return null;

  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl"
        data-testid="start-session-modal"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs text-sub">Pengaturan Ruang Live Quiz</p>
            <h3 className="truncate text-base font-bold text-ink">{quiz.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Mode & Flow */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-ink">Mode Permainan</label>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface2 p-1">
                {[
                  { id: "individual", label: "Individual" },
                  { id: "team", label: "Team Mode" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      mode === opt.id ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-ink">Alur Pertanyaan</label>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface2 p-1">
                {[
                  { id: "automatic", label: "Otomatis (Habis Waktu)" },
                  { id: "manual", label: "Manual (Host)" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGameFlow(opt.id)}
                    className={`h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      gameFlow === opt.id ? "bg-surface text-ink shadow-xs" : "text-sub hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {mode === "team" && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-sub">
                Daftar Nama Tim (pisahkan dengan koma)
              </label>
              <input
                type="text"
                value={teamNamesRaw}
                onChange={(e) => setTeamNamesRaw(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-xs font-medium text-ink outline-none focus:border-brand"
              />
            </div>
          )}

          {gameFlow === "automatic" && (
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-surface2/40 p-3.5">
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">
                  Jeda Antar Soal (detik)
                </label>
                <input
                  type="number"
                  min={2}
                  max={15}
                  value={autoRevealSec}
                  onChange={(e) => setAutoRevealSec(Number(e.target.value) || 4)}
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-sub mb-1">
                  Durasi Leaderboard (detik)
                </label>
                <input
                  type="number"
                  min={3}
                  max={20}
                  value={autoLeaderboardSec}
                  onChange={(e) => setAutoLeaderboardSec(Number(e.target.value) || 5)}
                  className="h-9 w-full rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink tabular-nums"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">
                Maksimal Peserta (2–500)
              </label>
              <input
                type="number"
                min={2}
                max={500}
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value) || 100)}
                className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-xs font-bold text-ink tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-sub mb-1">
                Filter Kata Terlarang Nickname (opsional, koma)
              </label>
              <input
                type="text"
                value={blockedRaw}
                onChange={(e) => setBlockedRaw(e.target.value)}
                placeholder="Contoh: spam, admin"
                className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-xs text-ink outline-none focus:border-brand"
              />
            </div>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-ink">
            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface2/40 px-3 py-2.5 cursor-pointer">
              <input type="checkbox" checked={allowLateJoin} onChange={(e) => setAllowLateJoin(e.target.checked)} />
              <span>Izinkan peserta masuk terlambat (Late Join)</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface2/40 px-3 py-2.5 cursor-pointer">
              <input type="checkbox" checked={requireName} onChange={(e) => setRequireName(e.target.checked)} />
              <span>Wajibkan peserta mengisi nama</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface2/40 px-3 py-2.5 cursor-pointer">
              <input type="checkbox" checked={randomizeNames} onChange={(e) => setRandomizeNames(e.target.checked)} />
              <span>Acak nama panggilan peserta otomatis</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface2/40 px-3 py-2.5 cursor-pointer">
              <input type="checkbox" checked={showLeaderboard} onChange={(e) => setShowLeaderboard(e.target.checked)} />
              <span>Tampilkan live leaderboard antar soal</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface2/40 px-3 py-2.5 cursor-pointer">
              <input type="checkbox" checked={confirmBeforeStart} onChange={(e) => setConfirmBeforeStart(e.target.checked)} />
              <span>Konfirmasi sebelum Host menekan Start Game</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface2/40 px-3 py-2.5 cursor-pointer">
              <input type="checkbox" checked={scheduleLater} onChange={(e) => setScheduleLater(e.target.checked)} />
              <span>Jadwalkan sesi untuk waktu nanti</span>
            </label>
          </div>

          {scheduleLater && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-sub">Waktu Mulai Terjadwal</label>
              <input
                type="datetime-local"
                required={scheduleLater}
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-xs font-semibold text-ink"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-xl border border-border px-4 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            data-testid="confirm-create-session-btn"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-5 text-xs font-bold text-white hover:bg-brand-hover disabled:opacity-50 cursor-pointer"
          >
            {scheduleLater ? <CalendarClock size={15} /> : <Play size={15} className="fill-current" />}
            {submitting
              ? "Menyiapkan Ruang..."
              : scheduleLater
              ? "Simpan Jadwal Sesi"
              : "Buka Lobi & Generate QR Code"}
          </button>
        </div>
      </form>
    </div>
  );
}

function SessionResultsModal({ sessionId, onClose, onExport }) {
  const [loading, setLoading] = useState(true);
  const [resultData, setResultData] = useState(null);
  const [selectedParticipantId, setSelectedParticipantId] = useState(null);

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    setLoading(true);
    api
      .get(`/live-quiz/sessions/${sessionId}/results`, { noCache: true })
      .then((res) => {
        if (active) setResultData(res.data);
      })
      .catch((err) => {
        toast.error(errMsg(err, "Gagal memuat detail hasil sesi."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  if (!sessionId) return null;

  const summary = resultData?.summary;
  const reviews = resultData?.participant_reviews || [];
  const inspectedParticipant = reviews.find((p) => p.id === selectedParticipantId) || null;

  const portalTarget =
    typeof document !== "undefined" ? document.fullscreenElement || document.body : null;
  if (!portalTarget) return null;

  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs text-sub">Laporan &amp; Analisis Sesi</p>
            <h3 className="truncate text-base font-bold text-ink">
              {resultData?.session?.quiz_title || "Memuat..."}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onExport(sessionId)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Download size={14} />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {loading || !summary ? (
            <p className="py-12 text-center text-sm text-sub">Memuat laporan lengkap...</p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Total Peserta", val: summary.total_participants },
                  { label: "Skor Tertinggi", val: (summary.highest_score || 0).toLocaleString("id-ID") },
                  { label: "Rata-rata Akurasi", val: `${summary.average_accuracy || 0}%` },
                  { label: "Durasi Sesi", val: formatDurationSeconds(summary.duration_seconds) },
                ].map((k) => (
                  <div key={k.label} className="rounded-2xl border border-border bg-surface2/45 p-3.5">
                    <p className="text-[11px] font-medium text-sub">{k.label}</p>
                    <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">{k.val}</p>
                  </div>
                ))}
              </div>

              {/* Question Accuracy Chart */}
              {(summary.question_stats || []).length > 0 && (
                <div className="rounded-2xl border border-border p-4 space-y-3">
                  <h4 className="text-xs font-bold text-ink">Akurasi per Pertanyaan (%)</h4>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={summary.question_stats.map((q) => ({
                          name: `Q${q.question_index + 1}`,
                          akurasi: q.accuracy_rate,
                          benar: q.correct_count,
                          salah: q.incorrect_count,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="akurasi" name="Akurasi (%)" fill="#E11D48" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Participant Table + Answer Inspector */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-surface2/60 text-sub">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">#</th>
                        <th className="px-3 py-2.5 font-semibold">Peserta</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Skor</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Benar/Salah</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Respon</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {reviews.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => setSelectedParticipantId(p.id)}
                          className={`cursor-pointer transition-colors ${
                            selectedParticipantId === p.id ? "bg-brand/8" : "hover:bg-surface2/50"
                          }`}
                        >
                          <td className="px-3 py-2.5 font-bold text-ink tabular-nums">{p.current_rank}</td>
                          <td className="px-3 py-2.5">
                            <p className="font-bold text-ink">{p.display_name}</p>
                            {p.team_name && <p className="text-[11px] text-sub">{p.team_name}</p>}
                          </td>
                          <td className="px-3 py-2.5 text-right font-extrabold text-ink tabular-nums">
                            {Number(p.total_score || 0).toLocaleString("id-ID")}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-sub">
                            <span className="font-semibold text-emerald-600">{p.correct_answers ?? 0}</span> /{" "}
                            <span className="font-semibold text-rose-600">{p.incorrect_answers ?? 0}</span>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-sub">
                            {(Number(p.average_response_time_ms || 0) / 1000).toFixed(1)}s
                          </td>
                        </tr>
                      ))}
                      {reviews.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-8 text-center text-sub">
                            Belum ada data peserta pada sesi ini.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-border bg-surface2/35 p-4 space-y-3">
                  <h4 className="text-xs font-bold text-ink">
                    {inspectedParticipant
                      ? `Detail Jawaban: ${inspectedParticipant.display_name}`
                      : "Klik nama peserta untuk meninjau jawaban per soal"}
                  </h4>
                  {inspectedParticipant ? (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {inspectedParticipant.answers.map((ans) => (
                        <div
                          key={ans.question_index}
                          className="rounded-xl border border-border bg-surface p-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-ink">Soal #{ans.question_index + 1}</span>
                            <span
                              className={`font-bold tabular-nums ${
                                ans.is_correct ? "text-emerald-600" : "text-rose-600"
                              }`}
                            >
                              {ans.is_correct ? `+${Number(ans.points_earned || 0)}` : "0 pts"} ·{" "}
                              {(Number(ans.response_time_ms || 0) / 1000).toFixed(1)}s
                            </span>
                          </div>
                          <p className="text-[11px] text-sub line-clamp-1">{ans.question_text}</p>
                          <p className="text-[11px] font-medium text-ink">Jawaban: {ans.selected_label}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-sub leading-relaxed">
                      Anda dapat memeriksa akurasi, waktu respon, dan pilihan setiap peserta per pertanyaan.
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    portalTarget
  );
}

const liveQuizStudioCache = new Map();
const STUDIO_CACHE_STORAGE_PREFIX = "asli_live_quiz_studio_v1:";

function sanitizeStudioCache(rawObj) {
  if (!rawObj || typeof rawObj !== "object") return null;
  return {
    ...rawObj,
    quizzes: Array.isArray(rawObj.quizzes) ? rawObj.quizzes.filter(Boolean) : undefined,
    sessions: Array.isArray(rawObj.sessions) ? rawObj.sessions.filter(Boolean) : undefined,
  };
}

function readStudioCache(roomSlug) {
  if (!roomSlug) return null;
  const mem = liveQuizStudioCache.get(roomSlug);
  if (mem) return sanitizeStudioCache(mem);
  try {
    const raw = sessionStorage.getItem(`${STUDIO_CACHE_STORAGE_PREFIX}${roomSlug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeStudioCache(parsed);
    if (sanitized) {
      liveQuizStudioCache.set(roomSlug, sanitized);
      return sanitized;
    }
  } catch {}
  return null;
}

function writeStudioCache(roomSlug, patch) {
  if (!roomSlug || !patch) return;
  const prev = liveQuizStudioCache.get(roomSlug) || {};
  const next = { ...prev, ...patch };
  liveQuizStudioCache.set(roomSlug, next);
  try {
    sessionStorage.setItem(`${STUDIO_CACHE_STORAGE_PREFIX}${roomSlug}`, JSON.stringify(next));
  } catch {}
}

export default function LiveQuizApp({
  embedded = false,
  initialOverview = null,
  initialOpenBuilder = false,
  onBackToCover = null,
  onLaunchHost = null,
  onOpenJoin = null,
  controlledFullscreen = undefined,
  onToggleFullscreen = null,
}) {
  const { me, users, currentRoomSlug, platformNotices } = useApp();
  const gameBranding = platformNotices?.login_branding || {};
  const gameBrandPrefix = gameBranding.game_brand_prefix || "ASLISPACE";
  const gameBrandAccent = gameBranding.game_brand_accent || "LIVE QUIZ";
  const gameLogoUrl = gameBranding.game_logo_url || "";
  const gameJoinBaseUrl = gameBranding.game_join_base_url || "";
  const gameJoinPath = gameBranding.game_join_path || "/play";
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const roomSlug = slug || currentRoomSlug || "asli-workspace";
  const cachedStudio = useMemo(() => readStudioCache(roomSlug), [roomSlug]);
  const rawTab = searchParams.get("tab") || "quizzes";
  const mappedInitialTab =
    rawTab === "sessions" || rawTab === "analytics" || rawTab === "monthly" ? rawTab : "quizzes";

  const [activeTab, setActiveTab] = useState(mappedInitialTab);
  const [quizScope, setQuizScope] = useState(
    rawTab === "my-quizzes" ? "mine" : rawTab === "shared" ? "shared" : "all"
  );
  const [builderQuiz, setBuilderQuiz] = useState(null);
  const [builderOpen, setBuilderOpen] = useState(
    Boolean(initialOpenBuilder) || rawTab === "create"
  );
  const [localFullscreen, setLocalFullscreen] = useState(false);
  const isFullscreen =
    typeof controlledFullscreen === "boolean" ? controlledFullscreen : localFullscreen;

  const [overview, setOverview] = useState(() => cachedStudio?.overview || initialOverview || null);
  const [quizzes, setQuizzes] = useState(() => cachedStudio?.quizzes || []);
  const [sessions, setSessions] = useState(() => cachedStudio?.sessions || []);
  const [analytics, setAnalytics] = useState(() => cachedStudio?.analytics || null);
  const [monthlyMonth, setMonthlyMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [monthlyData, setMonthlyData] = useState(() => cachedStudio?.monthlyData || null);
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [loading, setLoading] = useState(() => !Array.isArray(cachedStudio?.quizzes));
  const [launchingQuizId, setLaunchingQuizId] = useState("");

  // Filters
  const [searchQ, setSearchQ] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("updated");
  const [viewLayout, setViewLayout] = useState("table");

  // Modals
  const [startModalQuiz, setStartModalQuiz] = useState(null);
  const [inspectSessionId, setInspectSessionId] = useState(null);

  useEffect(() => {
    if (initialOpenBuilder) {
      setBuilderQuiz(null);
      setBuilderOpen(true);
    }
  }, [initialOpenBuilder]);

  useEffect(() => {
    if (typeof onToggleFullscreen === "function") return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && localFullscreen) {
        setLocalFullscreen(false);
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [localFullscreen, onToggleFullscreen]);

  const toggleFullscreen = async () => {
    unlockQuizAudio();
    playQuizSfx("click");
    if (typeof onToggleFullscreen === "function") {
      onToggleFullscreen();
      return;
    }
    const next = !localFullscreen;
    setLocalFullscreen(next);
    try {
      if (next && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {}
  };

  const loadAll = useCallback(async (silent = false) => {
    const hasCache = Boolean(readStudioCache(roomSlug)?.quizzes);
    if (!silent && !hasCache) setLoading(true);
    try {
      const [ovRes, qRes, sRes, anRes] = await Promise.all([
        api.get("/live-quiz/overview", { noCache: true }),
        api.get("/live-quiz/quizzes", { noCache: true }),
        api.get("/live-quiz/sessions", { noCache: true }),
        api.get("/live-quiz/analytics", { noCache: true }),
      ]);
      const nextQuizzes = Array.isArray(qRes.data?.quizzes) ? qRes.data.quizzes.filter(Boolean) : [];
      const nextSessions = Array.isArray(sRes.data?.sessions) ? sRes.data.sessions.filter(Boolean) : [];
      const nextOverview = ovRes.data && typeof ovRes.data === "object" ? ovRes.data : null;
      const nextAnalytics = anRes.data && typeof anRes.data === "object" ? anRes.data : null;
      setOverview(nextOverview);
      setQuizzes(nextQuizzes);
      setSessions(nextSessions);
      setAnalytics(nextAnalytics);
      writeStudioCache(roomSlug, {
        overview: nextOverview,
        quizzes: nextQuizzes,
        sessions: nextSessions,
        analytics: nextAnalytics,
      });
    } catch (err) {
      toast.error(errMsg(err, "Gagal memuat data ASLISPACE LIVE QUIZ."));
    } finally {
      setLoading(false);
    }
  }, [roomSlug]);

  const loadMonthlyLeaderboard = useCallback(async (monthValue) => {
    setMonthlyLoading(true);
    try {
      const { data } = await api.get(
        `/live-quiz/monthly-leaderboard?month=${encodeURIComponent(monthValue)}`,
        { noCache: true }
      );
      setMonthlyData(data);
      writeStudioCache(roomSlug, { monthlyData: data });
    } catch {
      // Quietly ignore if unavailable
    } finally {
      setMonthlyLoading(false);
    }
  }, [roomSlug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (activeTab === "monthly") {
      loadMonthlyLeaderboard(monthlyMonth);
    }
  }, [monthlyMonth, activeTab, loadMonthlyLeaderboard]);

  const switchTab = (tabId) => {
    setBuilderOpen(false);
    setBuilderQuiz(null);
    setActiveTab(tabId);
    setSearchParams({ tab: tabId }, { replace: true });
  };

  const openCreateBuilder = () => {
    setBuilderQuiz(null);
    setBuilderOpen(true);
    setSearchParams({ tab: "create" }, { replace: true });
  };

  const openEditBuilder = (quiz) => {
    setBuilderQuiz(quiz);
    setBuilderOpen(true);
  };

  const handleDuplicateQuiz = async (quiz) => {
    try {
      const { data } = await api.post(`/live-quiz/quizzes/${quiz.id}/duplicate`);
      toast.success("Kuis berhasil diduplikasi.");
      await loadAll(true);
      if (data?.quiz) openEditBuilder(data.quiz);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menduplikasi kuis."));
    }
  };

  const handleToggleStatus = async (quiz, nextStatus) => {
    try {
      await api.put(`/live-quiz/quizzes/${quiz.id}`, { status: nextStatus });
      toast.success(
        nextStatus === "published"
          ? "Kuis dipublikasikan."
          : nextStatus === "archived"
          ? "Kuis diarsipkan."
          : "Kuis dikembalikan ke Draft."
      );
      await loadAll(true);
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengubah status kuis."));
    }
  };

  const handleDeleteQuiz = async (quiz) => {
    try {
      await api.delete(`/live-quiz/quizzes/${quiz.id}`);
      toast.success("Kuis berhasil dihapus.");
      await loadAll(true);
    } catch (err) {
      toast.error(errMsg(err, "Gagal menghapus kuis."));
    }
  };

  const handleExportExcel = async (sessionId) => {
    try {
      const { data } = await api.get(`/live-quiz/sessions/${sessionId}/export.xlsx`, {
        responseType: "blob",
      });
      triggerBlobDownload(data, `ASLISPACE_LiveQuiz_${sessionId}.xlsx`);
      toast.success("Laporan Excel (.xlsx) berhasil diunduh.");
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengunduh file Excel."));
    }
  };

  const filteredQuizzes = useMemo(() => {
    let list = Array.isArray(quizzes) ? quizzes.filter(Boolean) : [];
    if (quizScope === "mine") {
      list = list.filter((q) => q.created_by === me?.user_id);
    } else if (quizScope === "shared") {
      list = list.filter(
        (q) => q.visibility === "organization" || q.visibility === "shared" || q.is_template
      );
    }
    if (categoryFilter !== "all") {
      list = list.filter((q) => q.category === categoryFilter);
    }
    if (statusFilter !== "all") {
      list = list.filter((q) => q.status === statusFilter);
    }
    const q = searchQ.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (item) =>
          String(item?.title || "").toLowerCase().includes(q) ||
          String(item?.description || "").toLowerCase().includes(q) ||
          String(item?.created_by_name || "").toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      if (sortBy === "oldest") return String(a.created_at || "").localeCompare(String(b.created_at || ""));
      if (sortBy === "newest") return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
    });
    return list;
  }, [quizzes, quizScope, me?.user_id, categoryFilter, statusFilter, searchQ, sortBy]);

  const activeSessions = useMemo(
    () =>
      (Array.isArray(sessions) ? sessions : []).filter(
        (s) => s && s.session_status !== "finished" && s.session_status !== "scheduled"
      ),
    [sessions]
  );
  const scheduledSessions = useMemo(
    () =>
      (Array.isArray(sessions) ? sessions : []).filter(
        (s) => s && s.session_status === "scheduled"
      ),
    [sessions]
  );

  const openHostScreen = (sessionId) => {
    if (!sessionId) return;
    if (typeof onLaunchHost === "function") {
      onLaunchHost(sessionId);
      return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    navigate(slug ? `/w/${roomSlug}/games/live-quiz/host/${sessionId}` : `/games/live-quiz/host/${sessionId}`);
  };

  const handleEndActiveSession = async (sessionId) => {
    if (!sessionId) return;
    try {
      await api.post(`/live-quiz/sessions/${sessionId}/end`);
      toast.success("Sesi live berhasil diakhiri.");
      await loadAll(true);
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengakhiri sesi live."));
    }
  };

  // 1-Click Instant Live Launch with smart defaults (no forced 12-option modal)
  const handleQuickStartLive = async (quiz) => {
    if (!quiz?.id || launchingQuizId) return;
    unlockQuizAudio();
    playQuizSfx("click");
    setLaunchingQuizId(quiz.id);
    try {
      const { data } = await api.post("/live-quiz/sessions", {
        quiz_id: quiz.id,
        scheduled_at: null,
        settings: {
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
        },
      });
      if (data?.session) {
        openHostScreen(data.session.id);
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal memulai ruang live quiz."));
    } finally {
      setLaunchingQuizId("");
    }
  };

  const compactWindow = embedded && !isFullscreen;

  const containerCls =
    typeof controlledFullscreen === "boolean"
      ? "flex min-h-full w-full flex-col bg-background text-ink"
      : isFullscreen
      ? "fixed inset-0 z-[120] h-dvh w-screen overflow-y-auto bg-background text-ink"
      : embedded
      ? "min-h-[580px] w-full bg-background text-ink"
      : "min-h-screen bg-background text-ink";

  return (
    <div className={`${containerCls} animate-route-enter`} data-testid="live-quiz-studio">
      {/* Clean 3-Zone Top Bar with Back, Audio Mixer & Fullscreen/Minimize */}
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md">
        <div
          className={
            compactWindow
              ? "flex h-16 w-full items-center justify-between gap-4 px-5 sm:px-7"
              : "mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-5 px-6 sm:px-8 lg:px-10"
          }
        >
          <div className="flex items-center gap-2 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (typeof onBackToCover === "function") {
                  onBackToCover();
                  return;
                }
                if (document.fullscreenElement) {
                  document.exitFullscreen?.().catch(() => {});
                }
                navigate(slug ? `/w/${roomSlug}/games` : "/games");
              }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer shrink-0"
              title="Kembali ke Cover Game"
              aria-label="Kembali ke Cover Game"
              data-testid="lq-back-to-games-btn"
            >
              <ArrowLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => switchTab("quizzes")}
              className="inline-flex min-w-0 items-center gap-2 text-sm sm:text-base font-extrabold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
            >
              {gameLogoUrl && (
                <img
                  src={gameLogoUrl}
                  alt={gameBrandPrefix}
                  referrerPolicy="no-referrer"
                  className="h-6 w-6 shrink-0 rounded-md object-contain"
                />
              )}
              <span className="truncate">
                {gameBrandPrefix} <span className="text-brand">{gameBrandAccent}</span>
              </span>
            </button>
          </div>

          <nav className={`${compactWindow ? "hidden xl:flex gap-4" : "hidden lg:flex gap-6"} items-center overflow-x-auto`}>
            {NAV_TABS.map((tab) => {
              const active = !builderOpen && activeTab === tab.id;
              const liveBadgeCount = tab.id === "sessions" ? activeSessions.length : 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  data-testid={`lq-nav-${tab.id}`}
                  className={`relative flex items-center gap-1.5 ${
                    compactWindow ? "py-4 text-xs" : "py-5 text-sm"
                  } font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? "text-brand" : "text-sub hover:text-ink"
                  }`}
                >
                  <span>{tab.label}</span>
                  {liveBadgeCount > 0 && (
                    <span className="text-[11px] font-extrabold text-brand tabular-nums">
                      ({liveBadgeCount})
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-brand" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LiveQuizAudioControl compact={compactWindow} />
            <button
              type="button"
              onClick={toggleFullscreen}
              data-testid="lq-fullscreen-toggle-btn"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 sm:px-3 text-xs font-semibold text-ink hover:bg-surface2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={isFullscreen ? "Perkecil Tampilan" : "Layar Penuh"}
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="hidden sm:inline">{isFullscreen ? "Perkecil" : "Layar Penuh"}</span>
            </button>
            {!builderOpen && (
              <button
                type="button"
                onClick={openCreateBuilder}
                data-testid="lq-create-quiz-cta"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3 sm:px-3.5 text-xs font-bold text-white hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus size={14} />
                <span>Buat Kuis</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact / Tablet / Mobile Tab Strip */}
        <div
          className={`flex ${
            compactWindow ? "xl:hidden" : "lg:hidden"
          } items-center gap-1.5 overflow-x-auto border-t border-border/60 px-5 sm:px-7 py-2`}
        >
          {NAV_TABS.map((tab) => {
            const active = !builderOpen && activeTab === tab.id;
            const liveBadgeCount = tab.id === "sessions" ? activeSessions.length : 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? "bg-brand text-white" : "text-sub hover:bg-surface2 hover:text-ink"
                }`}
              >
                <span>{tab.label}</span>
                {liveBadgeCount > 0 && (
                  <span className="tabular-nums opacity-90">({liveBadgeCount})</span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content Container — Tight Fit inside Embedded Window */}
      <main
        className={
          compactWindow
            ? "w-full px-5 py-5 sm:px-7 sm:py-6 space-y-6"
            : "mx-auto w-full max-w-[1440px] px-6 py-6 sm:px-8 sm:py-8 lg:px-10 space-y-6"
        }
      >
        {builderOpen ? (
          <LiveQuizBuilder
            initialQuiz={builderQuiz}
            users={users}
            compact={compactWindow}
            onSaved={() => loadAll(true)}
            onBack={() => switchTab("quizzes")}
            onStartLive={(savedQuiz) => {
              setBuilderOpen(false);
              handleQuickStartLive(savedQuiz);
            }}
            onOpenSessionSettings={(savedQuiz) => {
              setBuilderOpen(false);
              setStartModalQuiz(savedQuiz);
            }}
          />
        ) : activeTab === "quizzes" ? (
          /* ===================== DIRECT QUIZ LIBRARY ===================== */
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <h1 className="text-2xl font-extrabold tracking-tight text-ink">
                  Daftar Kuis
                </h1>
                <p className="text-xs sm:text-sm text-sub tabular-nums">
                  {loading
                    ? "Memuat kuis..."
                    : `${overview?.stats?.total_quizzes ?? quizzes.length} kuis · ${
                        overview?.stats?.total_live_sessions ?? 0
                      } sesi · ${overview?.stats?.total_participants ?? 0} peserta — klik "Mulai Live" untuk langsung membuka radar QR Code.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {/* Scope Filter Segmented Control */}
                <div className="flex items-center gap-1 rounded-xl border border-border bg-surface p-1">
                  {[
                    { id: "all", label: "Semua" },
                    { id: "mine", label: "Kuis Saya" },
                    { id: "shared", label: "Dibagikan" },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setQuizScope(s.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        quizScope === s.id
                          ? "bg-brand text-white shadow-2xs"
                          : "text-sub hover:text-ink"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center rounded-xl border border-border bg-surface p-1">
                  <button
                    type="button"
                    onClick={() => setViewLayout("grid")}
                    className={`rounded-lg p-1.5 cursor-pointer ${
                      viewLayout === "grid" ? "bg-surface2 text-ink" : "text-sub hover:text-ink"
                    }`}
                    aria-label="Tampilan kartu"
                  >
                    <LayoutGrid size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewLayout("table")}
                    className={`rounded-lg p-1.5 cursor-pointer ${
                      viewLayout === "table" ? "bg-surface2 text-ink" : "text-sub hover:text-ink"
                    }`}
                    aria-label="Tampilan tabel"
                  >
                    <List size={15} />
                  </button>
                </div>
              </div>
            </div>

            {/* Compact Live Active Strip if any sessions are running right now */}
            {activeSessions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/25 bg-brand/5 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-ink">
                    {activeSessions.length} sesi live sedang berjalan sekarang
                  </p>
                  <p className="truncate text-xs text-sub tabular-nums">
                    {activeSessions[0].quiz_title} · PIN {formatGamePin(activeSessions[0].game_pin)} ·{" "}
                    {activeSessions[0].participants_count} peserta
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openHostScreen(activeSessions[0].id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white hover:bg-brand-hover cursor-pointer"
                  >
                    <Play size={12} className="fill-current" /> Lanjut Host
                  </button>
                  {activeSessions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => switchTab("sessions")}
                      className="inline-flex h-9 items-center rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                    >
                      Lihat Semua
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Filters Bar */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-1 min-w-[220px] items-center gap-2 rounded-full border border-border bg-surface px-4 shadow-xs focus-within:border-brand">
                <Search size={15} className="text-sub shrink-0" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Cari judul kuis, kategori, atau pembuat..."
                  className="h-10 w-full bg-transparent text-xs sm:text-sm font-medium text-ink placeholder:text-sub outline-none"
                />
              </div>
              <AppSelect
                value={categoryFilter}
                onValueChange={setCategoryFilter}
                className="w-44 h-10"
                options={[
                  { value: "all", label: "Semua Kategori" },
                  ...QUIZ_CATEGORIES.map((c) => ({ value: c, label: c })),
                ]}
              />
              <AppSelect
                value={statusFilter}
                onValueChange={setStatusFilter}
                className="w-40 h-10"
                options={[
                  { value: "all", label: "Semua Status" },
                  { value: "published", label: "Published" },
                  { value: "draft", label: "Draft" },
                  { value: "archived", label: "Archived" },
                ]}
              />
              <AppSelect
                value={sortBy}
                onValueChange={setSortBy}
                className="w-44 h-10"
                options={[
                  { value: "updated", label: "Terakhir Diubah" },
                  { value: "newest", label: "Terbaru Dibuat" },
                  { value: "oldest", label: "Terlama" },
                ]}
              />
            </div>

            {loading && filteredQuizzes.length === 0 ? (
              <div
                className={
                  compactWindow
                    ? "grid grid-cols-1 md:grid-cols-2 gap-3.5"
                    : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
                }
                aria-hidden="true"
              >
                {[0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-2xl border border-border bg-surface"
                  >
                    <div className="h-28 w-full animate-pulse bg-surface2" />
                    <div className="p-4 space-y-2.5">
                      <div className="h-3.5 w-32 animate-pulse rounded bg-surface2" />
                      <div className="h-5 w-3/4 animate-pulse rounded bg-surface2" />
                      <div className="h-3.5 w-1/2 animate-pulse rounded bg-surface2" />
                      <div className="pt-2 flex items-center gap-2">
                        <div className="h-9 w-28 animate-pulse rounded-xl bg-surface2" />
                        <div className="h-9 w-9 animate-pulse rounded-xl bg-surface2" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredQuizzes.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border bg-surface p-12 text-center space-y-3">
                <p className="text-base font-bold text-ink">Belum ada kuis yang cocok</p>
                <p className="text-xs text-sub">
                  Buat kuis interaktif pertama Anda atau ubah filter pencarian.
                </p>
                <button
                  type="button"
                  onClick={openCreateBuilder}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-hover cursor-pointer"
                >
                  <Plus size={15} />
                  Buat Kuis Baru
                </button>
              </div>
            ) : viewLayout === "grid" ? (
              <div
                className={
                  compactWindow
                    ? "grid grid-cols-1 md:grid-cols-2 gap-3.5"
                    : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
                }
              >
                {filteredQuizzes.map((quiz) => (
                  <article
                    key={quiz.id}
                    className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface transition-shadow hover:shadow-sm"
                  >
                    <div>
                      {quiz.cover_image ? (
                        <img
                          src={quiz.cover_image}
                          alt={quiz.title}
                          referrerPolicy="no-referrer"
                          className="h-36 w-full object-cover border-b border-border"
                        />
                      ) : (
                        <div className="flex h-28 w-full items-end border-b border-border bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4">
                          <span className="text-xs font-semibold text-slate-300">
                            {quiz.category}
                            {quiz.is_template ? " · Template" : ""}
                          </span>
                        </div>
                      )}
                      <div className="p-4 space-y-2">
                        <div className="flex items-center gap-2 text-xs text-sub">
                          <span
                            className={`font-semibold ${
                              quiz.status === "published"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : quiz.status === "archived"
                                ? "text-sub"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            {quiz.status === "published"
                              ? "Published"
                              : quiz.status === "archived"
                              ? "Archived"
                              : "Draft"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{quiz.question_count} soal</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            ~{formatDurationSeconds(quiz.estimated_duration_seconds)}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-ink leading-snug line-clamp-2">
                          {quiz.title}
                        </h3>
                        {quiz.description && (
                          <p className="text-xs text-sub line-clamp-2 leading-relaxed">
                            {quiz.description}
                          </p>
                        )}
                        <p className="text-[11px] text-sub">
                          Oleh {quiz.created_by_name} · Diubah {formatQuizDate(quiz.updated_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={launchingQuizId === quiz.id}
                          onClick={() => handleQuickStartLive(quiz)}
                          data-testid={`start-live-quiz-${quiz.id}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white hover:bg-brand-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          <Play size={13} className="fill-current" />
                          {launchingQuizId === quiz.id ? "Membuka..." : "Mulai Live"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setStartModalQuiz(quiz)}
                          title="Pengaturan lanjutan sesi (Team Mode, Otomatis, Jadwal)"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                          aria-label="Pengaturan lanjutan sesi"
                        >
                          <SlidersHorizontal size={14} />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {quiz.can_edit && (
                          <button
                            type="button"
                            onClick={() => openEditBuilder(quiz)}
                            title="Edit kuis"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                          >
                            <Edit3 size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDuplicateQuiz(quiz)}
                          title="Duplikasi kuis"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                        >
                          <Copy size={14} />
                        </button>
                        {quiz.can_edit && quiz.status !== "published" && (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(quiz, "published")}
                            title="Publikasikan kuis"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-emerald-600 cursor-pointer"
                          >
                            <Send size={14} />
                          </button>
                        )}
                        {quiz.can_edit && quiz.status !== "archived" && (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(quiz, "archived")}
                            title="Arsipkan kuis"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-amber-600 cursor-pointer"
                          >
                            <Archive size={14} />
                          </button>
                        )}
                        {quiz.can_edit && (
                          <button
                            type="button"
                            onClick={() => handleDeleteQuiz(quiz)}
                            title="Hapus kuis"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:bg-surface2 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-surface2/60 text-sub">
                    <tr>
                      <th className="px-5 py-3.5 font-semibold">Judul Kuis</th>
                      <th className="px-5 py-3.5 font-semibold">Kategori</th>
                      <th className="px-5 py-3.5 font-semibold text-right">Soal</th>
                      <th className="px-5 py-3.5 font-semibold">Status</th>
                      <th className="px-5 py-3.5 font-semibold">Pembuat</th>
                      <th className="px-5 py-3.5 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredQuizzes.map((quiz) => (
                      <tr key={quiz.id} className="hover:bg-surface2/40 transition-colors">
                        <td className="px-5 py-4 font-bold text-ink">{quiz.title}</td>
                        <td className="px-5 py-4 text-sub">{quiz.category}</td>
                        <td className="px-5 py-4 text-right tabular-nums text-ink">{quiz.question_count}</td>
                        <td className="px-5 py-4 font-semibold text-ink capitalize">{quiz.status}</td>
                        <td className="px-5 py-4 text-sub">{quiz.created_by_name}</td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={launchingQuizId === quiz.id}
                              onClick={() => handleQuickStartLive(quiz)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand px-2.5 text-[11px] font-bold text-white hover:bg-brand-hover disabled:opacity-60 cursor-pointer"
                            >
                              <Play size={11} className="fill-current" /> Mulai Live
                            </button>
                            <button
                              type="button"
                              onClick={() => setStartModalQuiz(quiz)}
                              title="Pengaturan sesi"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                            >
                              <SlidersHorizontal size={12} />
                            </button>
                            {quiz.can_edit && (
                              <button
                                type="button"
                                onClick={() => openEditBuilder(quiz)}
                                className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDuplicateQuiz(quiz)}
                              className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer"
                            >
                              Duplikasi
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : activeTab === "sessions" ? (
          /* ===================== LIVE & SCHEDULED SESSIONS ===================== */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-ink">Live Sessions</h1>
                <p className="text-sm text-sub">
                  Kelola sesi yang sedang berlangsung maupun sesi terjadwal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadAll(false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
              >
                <RefreshCw size={14} /> Muat Ulang
              </button>
            </div>

            <section className="space-y-3">
              <h2 className="text-sm font-bold text-ink">Sesi Aktif ({activeSessions.length})</h2>
              {activeSessions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center text-xs text-sub">
                  Tidak ada sesi live yang sedang aktif saat ini. Pilih kuis di My Quizzes untuk mulai hosting.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeSessions.map((sess) => (
                    <div
                      key={sess.id}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-sub">
                          <span className="font-semibold text-emerald-600 uppercase">
                            {sess.session_status}
                          </span>
                          <span className="tabular-nums font-bold text-ink">
                            PIN: {formatGamePin(sess.game_pin)}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-ink">{sess.quiz_title}</h3>
                        <p className="text-xs text-sub">
                          Host {sess.host_name} · {sess.participants_count} peserta · {sess.total_questions} soal ·{" "}
                          {sess.mode === "team" ? "Team Mode" : "Individual"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openHostScreen(sess.id)}
                          data-testid={`open-host-session-${sess.id}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-hover cursor-pointer"
                        >
                          <Play size={13} className="fill-current" />
                          Buka Panel Host
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              buildJoinUrl(sess.game_pin, {
                                baseUrl: gameJoinBaseUrl,
                                path: gameJoinPath,
                              })
                            );
                            toast.success("URL join peserta disalin.");
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
                        >
                          <Copy size={13} />
                          Salin URL Join
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEndActiveSession(sess.id)}
                          className="inline-flex h-9 items-center gap-1 rounded-xl border border-border px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                        >
                          Akhiri
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-sm font-bold text-ink">Sesi Terjadwal ({scheduledSessions.length})</h2>
              {scheduledSessions.length === 0 ? (
                <p className="text-xs text-sub">Belum ada sesi kuis terjadwal mendatang.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {scheduledSessions.map((sess) => (
                    <div
                      key={sess.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-sm font-bold text-ink">{sess.quiz_title}</p>
                        <p className="text-xs text-sub tabular-nums">
                          Jadwal: {formatQuizDate(sess.scheduled_at)} · PIN {formatGamePin(sess.game_pin)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.post(`/live-quiz/sessions/${sess.id}/open-lobby`);
                            openHostScreen(sess.id);
                          } catch (err) {
                            toast.error(errMsg(err, "Gagal membuka lobi."));
                          }
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white hover:bg-brand-hover whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Buka Lobi Sekarang
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : activeTab === "analytics" ? (
          /* ===================== HISTORY & ANALYTICS ===================== */
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-ink">
                History &amp; Analytics
              </h1>
              <p className="text-sm text-sub">
                Riwayat sesi selesai, akurasi pertanyaan, performa peserta, dan ekspor Excel.
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "Sesi Selesai", val: analytics?.totals?.total_finished_sessions ?? 0 },
                { label: "Total Partisipasi", val: analytics?.totals?.total_participants ?? 0 },
                { label: "Rata-rata Akurasi", val: `${analytics?.totals?.average_accuracy ?? 0}%` },
                {
                  label: "Rata-rata Skor",
                  val: (analytics?.totals?.average_score ?? 0).toLocaleString("id-ID"),
                },
              ].map((m) => (
                <div key={m.label} className="rounded-2xl border border-border bg-surface p-4">
                  <p className="text-xs text-sub">{m.label}</p>
                  <p className="mt-1 text-2xl font-extrabold text-ink tabular-nums">{m.val}</p>
                </div>
              ))}
            </div>

            {/* Per-quiz performance chart + hardest/easiest questions */}
            {(analytics?.quiz_performance || []).length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 rounded-2xl border border-border bg-surface p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <BarChart3 size={16} className="text-brand" />
                    <h2 className="text-sm font-bold text-ink">Akurasi Rata-rata per Kuis (%)</h2>
                  </div>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.quiz_performance.slice(0, 8)}>
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                        <XAxis
                          dataKey="quiz_title"
                          tick={{ fontSize: 11 }}
                          tickFormatter={(v) => {
                            const s = String(v || "");
                            return s.length > 16 ? `${s.slice(0, 16)}…` : s;
                          }}
                        />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="avg_accuracy" name="Akurasi (%)" fill="#2563EB" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-border bg-surface p-5 space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-rose-600">Pertanyaan Tersulit</h3>
                    {(analytics?.hardest_questions || []).slice(0, 3).map((q, i) => (
                      <div key={`${q.session_id}_${q.question_id}_${i}`} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-ink">{q.question_text}</span>
                        <span className="font-bold text-rose-600 tabular-nums shrink-0">{q.accuracy_rate}%</span>
                      </div>
                    ))}
                    {(analytics?.hardest_questions || []).length === 0 && (
                      <p className="text-xs text-sub">Belum ada data jawaban.</p>
                    )}
                  </div>
                  <div className="border-t border-border/70 pt-3 space-y-2">
                    <h3 className="text-xs font-bold text-emerald-600">Pertanyaan Termudah</h3>
                    {(analytics?.easiest_questions || []).slice(0, 3).map((q, i) => (
                      <div key={`${q.session_id}_${q.question_id}_${i}`} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-ink">{q.question_text}</span>
                        <span className="font-bold text-emerald-600 tabular-nums shrink-0">{q.accuracy_rate}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Session History Table */}
            <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-surface2/60 text-sub">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Kuis</th>
                    <th className="px-5 py-3.5 font-semibold">Tanggal</th>
                    <th className="px-5 py-3.5 font-semibold">Host</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Peserta</th>
                    <th className="px-5 py-3.5 font-semibold">Pemenang</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Rata-rata</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {(analytics?.history || []).map((row) => (
                    <tr key={row.id} className="hover:bg-surface2/40 transition-colors">
                      <td className="px-5 py-4">
                        <p className="font-bold text-ink">{row.quiz_title}</p>
                        <p className="text-[11px] text-sub">
                          {row.mode === "team" ? "Team Mode" : "Individual"} · {formatDurationSeconds(row.duration_seconds)}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-sub tabular-nums whitespace-nowrap">
                        {formatQuizDate(row.ended_at)}
                      </td>
                      <td className="px-5 py-4 text-sub">{row.host_name}</td>
                      <td className="px-5 py-4 text-right font-semibold text-ink tabular-nums">
                        {row.participants_count}
                      </td>
                      <td className="px-5 py-4">
                        <span className="font-bold text-ink">{row.winner_name}</span>{" "}
                        <span className="text-sub tabular-nums">({Number(row.winner_score || 0).toLocaleString("id-ID")})</span>
                      </td>
                      <td className="px-5 py-4 text-right tabular-nums text-ink">
                        {Number(row.average_score || 0).toLocaleString("id-ID")} · {row.average_accuracy ?? 0}%
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectSessionId(row.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-semibold text-ink hover:bg-surface2 cursor-pointer"
                          >
                            <Eye size={12} /> Detail
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportExcel(row.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <Download size={12} /> Excel
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(analytics?.history || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-sub">
                        Belum ada riwayat sesi yang selesai.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* MONTHLY LEADERBOARD TAB */}
        {activeTab === "monthly" && (
          <div className="space-y-4" data-testid="live-quiz-monthly-tab">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-ink">
                  Klasemen Bulanan
                </h1>
                <p className="text-xs text-sub">
                  Akumulasi skor, kemenangan podium, dan badge juara dari sesi Live Quiz bulan ini.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-48">
                  <AppSelect
                    value={monthlyMonth}
                    onValueChange={setMonthlyMonth}
                    aria-label="Pilih bulan klasemen"
                    className="w-48 h-10"
                    options={(Array.isArray(monthlyData?.available_months) && monthlyData.available_months.length > 0
                      ? monthlyData.available_months
                      : [monthlyMonth]
                    ).map((ym) => ({ value: ym, label: formatMonthLabel(ym) }))}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => loadMonthlyLeaderboard(monthlyMonth)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink cursor-pointer"
                  title="Muat ulang klasemen"
                >
                  <RefreshCw size={14} className={monthlyLoading ? "animate-spin" : ""} />
                </button>
              </div>
            </div>

            {/* Current User Standing Strip */}
            {monthlyData?.my_rank && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/25 bg-brand/6 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-xs font-black text-white tabular-nums">
                    #{monthlyData.my_rank.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-ink">Posisi Kamu Bulan Ini</p>
                    <p className="text-[11px] text-sub tabular-nums">
                      {monthlyData.my_rank.sessions_played} sesi · {monthlyData.my_rank.wins}× Juara #1 · Akurasi {monthlyData.my_rank.accuracy}%
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-lg font-black text-brand tabular-nums">
                    {Number(monthlyData.my_rank.total_score || 0).toLocaleString("id-ID")}
                  </p>
                  <p className="text-[10px] font-semibold text-sub">total poin</p>
                </div>
              </div>
            )}

            {/* Top 3 Highlight Podium Strip */}
            {(monthlyData?.leaderboard || []).length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(monthlyData.leaderboard || []).slice(0, 3).map((entry) => {
                  const accentCls =
                    entry.rank === 1
                      ? "border-amber-400/60 bg-amber-50/70 dark:bg-amber-500/10"
                      : entry.rank === 2
                      ? "border-slate-300 dark:border-slate-600 bg-surface2/60"
                      : "border-orange-300/60 bg-orange-50/60 dark:bg-orange-500/10";
                  const rankBadge =
                    entry.rank === 1
                      ? "bg-amber-400 text-slate-950"
                      : entry.rank === 2
                      ? "bg-slate-300 text-slate-900"
                      : "bg-orange-400 text-slate-950";
                  return (
                    <div
                      key={entry.key}
                      className={`flex items-center gap-3 rounded-2xl border p-3.5 ${accentCls}`}
                    >
                      <div className="relative shrink-0">
                        <QuizPlayerAvatar
                          name={entry.display_name}
                          avatarUrl={entry.avatar_url}
                          avatarId={entry.avatar_id}
                          size="md"
                          highlight={entry.rank === 1}
                        />
                        <span
                          className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black shadow-xs ${rankBadge}`}
                        >
                          {entry.rank}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold text-ink">
                          {entry.display_name}
                        </p>
                        <p className="text-xs font-black text-brand tabular-nums">
                          {Number(entry.total_score || 0).toLocaleString("id-ID")} poin
                        </p>
                        <p className="text-[11px] text-sub tabular-nums">
                          {entry.wins}× juara · {entry.accuracy}% akurat
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Full Monthly Leaderboard Table */}
            <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-surface2/60 text-sub">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold w-14">#</th>
                    <th className="px-5 py-3.5 font-semibold">Peserta</th>
                    <th className="px-5 py-3.5 font-semibold">Badge</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Sesi</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Menang</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Akurasi</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Total Skor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {(monthlyData?.leaderboard || []).map((row) => (
                    <tr
                      key={row.key}
                      className={
                        row.user_id && row.user_id === me?.user_id
                          ? "bg-brand/6"
                          : "hover:bg-surface2/40 transition-colors"
                      }
                    >
                      <td className="px-5 py-4 font-black tabular-nums text-ink">
                        {row.rank}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <QuizPlayerAvatar
                            name={row.display_name}
                            avatarUrl={row.avatar_url}
                            avatarId={row.avatar_id}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-bold text-ink">
                              {row.display_name}
                              {row.user_id && row.user_id === me?.user_id ? " (Kamu)" : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-1">
                          {(row.badges || []).slice(0, 3).map((b) => {
                            const meta = BADGE_ICON_MAP[b.id] || BADGE_ICON_MAP.podium;
                            const BIcon = meta.Icon;
                            return (
                              <span
                                key={b.id}
                                title={b.description}
                                className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-bold ${meta.cls}`}
                              >
                                <BIcon size={10} /> {b.label}
                              </span>
                            );
                          })}
                          {(row.badges || []).length === 0 && (
                            <span className="text-[11px] text-sub">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right tabular-nums text-sub">
                        {row.sessions_played}
                      </td>
                      <td className="px-5 py-4 text-right font-bold tabular-nums text-ink">
                        {row.wins}
                      </td>
                      <td className="px-5 py-4 text-right tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                        {row.accuracy}%
                      </td>
                      <td className="px-5 py-4 text-right font-black tabular-nums text-ink">
                        {Number(row.total_score || 0).toLocaleString("id-ID")}
                      </td>
                    </tr>
                  ))}
                  {!monthlyLoading && (monthlyData?.leaderboard || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center">
                        <Trophy size={24} className="mx-auto text-sub/60 mb-2" />
                        <p className="text-sm font-bold text-ink">
                          Belum ada skor di {formatMonthLabel(monthlyMonth)}
                        </p>
                        <p className="mt-0.5 text-xs text-sub">
                          Mainkan dan selesaikan sesi Live Quiz agar klasemen & badge otomatis terisi.
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      <StartSessionModal
        open={Boolean(startModalQuiz)}
        quiz={startModalQuiz}
        onClose={() => setStartModalQuiz(null)}
        onCreated={(session, isScheduled) => {
          setStartModalQuiz(null);
          if (isScheduled) {
            toast.success(`Sesi dijadwalkan! Game PIN: ${formatGamePin(session.game_pin)}`);
            loadAll(true);
            switchTab("sessions");
          } else {
            openHostScreen(session.id);
          }
        }}
      />

      <SessionResultsModal
        sessionId={inspectSessionId}
        onClose={() => setInspectSessionId(null)}
        onExport={handleExportExcel}
      />
    </div>
  );
}
