import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Clock,
  Diamond,
  Flame,
  Hash,
  Maximize2,
  Minimize2,
  Pause,
  Scissors,
  Send,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { buildLiveQuizWsUrl, formatGamePin } from "./liveQuizHelpers";
import { playQuizSfx, setQuizBgmMood, stopQuizBgm, unlockQuizAudio } from "./liveQuizAudio";
import LiveQuizAudioControl from "./LiveQuizAudioControl";
import {
  AVATAR_PRESETS,
  AnswerFeedbackPopup,
  JoinAnnouncementBanner,
  LeaderboardPodiumStage,
  LiveStandingStrip,
  QuizCurvedStageBackdrop,
  QuizPlayerAvatar,
  RadarWaitingStage,
} from "./LiveQuizVisuals";

function resolveProfileAvatarUrl(rawVal) {
  const str = String(rawVal || "").trim();
  if (!str) return null;
  if (
    str.startsWith("http://") ||
    str.startsWith("https://") ||
    str.startsWith("/") ||
    str.startsWith("data:") ||
    str.startsWith("blob:")
  ) {
    return str;
  }
  return fileUrl(str);
}

const PARTICIPANT_SESSION_KEY = "asli_live_quiz_participant_v1";

function readSavedParticipantSession(pin) {
  try {
    const raw = sessionStorage.getItem(`${PARTICIPANT_SESSION_KEY}:${pin}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSavedParticipantSession(pin, data) {
  try {
    sessionStorage.setItem(`${PARTICIPANT_SESSION_KEY}:${pin}`, JSON.stringify(data));
  } catch {}
}

function formatClockMmSs(ms) {
  const totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function LiveQuizJoin({
  embedded = false,
  useAccountProfile = false,
  initialPin = "",
  onExit = null,
  controlledFullscreen = undefined,
  onToggleFullscreen = null,
}) {
  const { pin: paramPin, slug } = useParams();
  const navigate = useNavigate();
  const appCtx = useApp();
  const accountUser = appCtx?.me || null;
  const gameBranding = appCtx?.platformNotices?.login_branding || {};
  const gameName = gameBranding.game_name || "ASLISPACE LIVE QUIZ";
  const gameMascotUrl = gameBranding.game_mascot_url || "";
  const gamePlanetUrl = gameBranding.game_planet_url || "";

  const accountName = useMemo(
    () => String(accountUser?.name || accountUser?.full_name || "").trim(),
    [accountUser?.name, accountUser?.full_name]
  );
  const accountAvatarUrl = useMemo(
    () => resolveProfileAvatarUrl(accountUser?.avatar || accountUser?.picture),
    [accountUser?.avatar, accountUser?.picture]
  );
  // Join via ASLISPACE PIN skips avatar/name picker and auto-joins using profile
  const isAutoProfileMode = Boolean((embedded || useAccountProfile) && accountName);

  const [pinInput, setPinInput] = useState(() =>
    String(initialPin || paramPin || "").replace(/\D+/g, "").slice(0, 6)
  );
  const [lookupLoading, setLookupLoading] = useState(false);
  const [sessionMeta, setSessionMeta] = useState(null);
  const [displayName, setDisplayName] = useState("");
  const [selectedAvatarId, setSelectedAvatarId] = useState(() =>
    Math.floor(Math.random() * AVATAR_PRESETS.length)
  );
  const [selectedTeam, setSelectedTeam] = useState("");
  const [joining, setJoining] = useState(false);

  const [participantToken, setParticipantToken] = useState("");
  const [state, setState] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [displayRemainingMs, setDisplayRemainingMs] = useState(0);
  const [localFullscreen, setLocalFullscreen] = useState(false);
  const isFullscreen =
    typeof controlledFullscreen === "boolean" ? controlledFullscreen : localFullscreen;

  // Local answer inputs for current question
  const [selectedMultiIds, setSelectedMultiIds] = useState([]);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [powerupBusy, setPowerupBusy] = useState("");
  const [revealSecLeft, setRevealSecLeft] = useState(0);
  const [answerFeedback, setAnswerFeedback] = useState(null);
  const [latestJoinNotice, setLatestJoinNotice] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const joinNoticeTimerRef = useRef(null);
  const joinNoticeSeqRef = useRef(0);
  const lastQuestionIdRef = useRef(null);
  const lastRevealIdRef = useRef(null);
  const lastImmediateFeedbackQRef = useRef(null);
  const lastTickSecRef = useRef(-1);
  const feedbackSeqRef = useRef(0);

  const cleanPin = useMemo(() => pinInput.replace(/\D+/g, "").slice(0, 6), [pinInput]);

  useEffect(() => {
    if (initialPin) {
      const cleaned = String(initialPin).replace(/\D+/g, "").slice(0, 6);
      if (cleaned) setPinInput(cleaned);
    }
  }, [initialPin]);

  const applyParticipantState = useCallback((nextState) => {
    if (!nextState) return;
    setState(nextState);
    setDisplayRemainingMs(Math.max(0, Number(nextState.remaining_ms) || 0));

    const qId = nextState.current_question?.id || null;
    if (qId && qId !== lastQuestionIdRef.current) {
      lastQuestionIdRef.current = qId;
      lastTickSecRef.current = -1;
      setSelectedMultiIds([]);
      setTypedAnswer("");
      setAnswerFeedback(null);
      if (nextState.session_status === "question") {
        playQuizSfx("start");
      }
    }

    if (
      nextState.session_status === "answer_reveal" &&
      qId &&
      qId !== lastRevealIdRef.current
    ) {
      lastRevealIdRef.current = qId;
      const myAns = nextState.my_answer;
      if (typeof myAns?.is_correct === "boolean") {
        const totalPts = (myAns.points_earned || 0) + (myAns.streak_bonus || 0);
        const streakCount = Number(nextState.participant?.streak || 0);
        if (myAns.is_correct) {
          playQuizSfx("correct");
          if (streakCount >= 2) {
            setTimeout(() => playQuizSfx("streak"), 190);
          }
        } else {
          playQuizSfx("wrong");
        }
        feedbackSeqRef.current += 1;
        setAnswerFeedback({
          id: feedbackSeqRef.current,
          isCorrect: Boolean(myAns.is_correct),
          pointsEarned: totalPts,
          streak: streakCount,
          doublePointsApplied: Boolean(myAns.double_points_applied),
        });
      } else {
        playQuizSfx("wrong");
        feedbackSeqRef.current += 1;
        setAnswerFeedback({
          id: feedbackSeqRef.current,
          isCorrect: false,
          emoji: "⏰",
          headline: "WAKTU HABIS!",
          subtext: "Belum sempat memilih jawaban. Siap untuk soal berikutnya!",
        });
      }
    }
  }, []);

  // Adaptive background music synchronized to live participant phase (pauses briefly for snare-drum podium reveal)
  useEffect(() => {
    const status = state?.session_status;
    if (!status) {
      setQuizBgmMood(null);
      return undefined;
    }
    if (status === "lobby" || status === "scheduled") {
      setQuizBgmMood("lobby");
      return undefined;
    }
    if (status === "question") {
      setQuizBgmMood(displayRemainingMs <= 5200 && displayRemainingMs > 0 ? "urgent" : "question");
      return undefined;
    }
    if (status === "paused") {
      setQuizBgmMood(null);
      return undefined;
    }
    if (status === "leaderboard") {
      setQuizBgmMood("podium");
      return undefined;
    }
    if (status === "finished") {
      setQuizBgmMood(null);
      const t = setTimeout(() => setQuizBgmMood("podium"), 4400);
      return () => clearTimeout(t);
    }
    if (status === "answer_reveal") {
      setQuizBgmMood("lobby");
    }
    return undefined;
  }, [state?.session_status, displayRemainingMs <= 5200]);

  useEffect(() => () => stopQuizBgm(), []);

  // Auto-lookup PIN, reconnect existing participant, or auto-join immediately via ASLISPACE profile
  useEffect(() => {
    if (cleanPin.length !== 6 || state) return undefined;
    let cancelled = false;

    const runLookup = async () => {
      setLookupLoading(true);
      try {
        const saved = readSavedParticipantSession(cleanPin);
        if (saved?.token) {
          try {
            const { data } = await api.post("/live-quiz/public/join", {
              pin: cleanPin,
              participant_token: saved.token,
            });
            if (!cancelled && data?.participant_token && data?.state) {
              setParticipantToken(data.participant_token);
              applyParticipantState(data.state);
              setLookupLoading(false);
              return;
            }
          } catch {
            // Fall back to fresh lookup if old session ended
          }
        }

        const { data } = await api.get(`/live-quiz/public/pin/${cleanPin}`, { noCache: true });
        if (cancelled) return;
        setSessionMeta(data);
        if (data?.mode === "team" && Array.isArray(data.team_names) && data.team_names.length > 0) {
          setSelectedTeam((prev) => prev || data.team_names[0]);
        }

        // Method 2: Direct inside ASLISPACE -> auto-join immediately using user's ASLISPACE profile
        if (isAutoProfileMode && data && data.mode !== "team") {
          setJoining(true);
          try {
            const joinRes = await api.post("/live-quiz/public/join", {
              pin: cleanPin,
              display_name: accountName,
              avatar_id: selectedAvatarId,
              avatar_url: accountAvatarUrl || undefined,
              use_profile: true,
            });
            if (!cancelled && joinRes.data?.participant_token && joinRes.data?.state) {
              writeSavedParticipantSession(cleanPin, {
                token: joinRes.data.participant_token,
                sessionId: joinRes.data.state.session_id,
              });
              setParticipantToken(joinRes.data.participant_token);
              applyParticipantState(joinRes.data.state);
              playQuizSfx("join");
            }
          } catch (joinErr) {
            if (!cancelled) {
              toast.error(errMsg(joinErr, "Gagal bergabung otomatis ke ruang kuis."));
            }
          } finally {
            if (!cancelled) setJoining(false);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setSessionMeta(null);
          if (paramPin) toast.error(errMsg(err, "Game PIN tidak ditemukan."));
        }
      } finally {
        if (!cancelled) setLookupLoading(false);
      }
    };

    runLookup();
    return () => {
      cancelled = true;
    };
  }, [
    cleanPin,
    paramPin,
    state,
    applyParticipantState,
    isAutoProfileMode,
    accountName,
    accountAvatarUrl,
    selectedAvatarId,
  ]);

  const handleJoin = async (e) => {
    e.preventDefault();
    unlockQuizAudio();
    if (!cleanPin) return;
    const effectiveName = isAutoProfileMode ? accountName : displayName.trim();
    if (!isAutoProfileMode && sessionMeta?.require_name && !sessionMeta?.randomize_names && !effectiveName) {
      toast.error("Silakan masukkan nama Anda.");
      return;
    }
    setJoining(true);
    try {
      const { data } = await api.post("/live-quiz/public/join", {
        pin: cleanPin,
        display_name: effectiveName,
        avatar_id: selectedAvatarId,
        avatar_url: isAutoProfileMode ? accountAvatarUrl || undefined : undefined,
        use_profile: isAutoProfileMode,
        team_name: sessionMeta?.mode === "team" ? selectedTeam : undefined,
      });
      if (data?.participant_token && data?.state) {
        writeSavedParticipantSession(cleanPin, {
          token: data.participant_token,
          sessionId: data.state.session_id,
        });
        setParticipantToken(data.participant_token);
        applyParticipantState(data.state);
        playQuizSfx("join");
      }
    } catch (err) {
      toast.error(errMsg(err, "Gagal bergabung ke sesi kuis."));
    } finally {
      setJoining(false);
    }
  };

  // Realtime WebSocket for participant with automatic reconnect & state sync
  useEffect(() => {
    if (!state?.session_id || !participantToken) return undefined;
    const sessionId = state.session_id;
    let cancelled = false;

    const refreshStateFallback = async () => {
      try {
        const { data } = await api.get(`/live-quiz/public/sessions/${sessionId}/state`, {
          noCache: true,
          headers: { "x-participant-token": participantToken },
        });
        if (!cancelled && data?.state) applyParticipantState(data.state);
      } catch {}
    };

    const connect = () => {
      if (cancelled) return;
      const wsUrl = buildLiveQuizWsUrl({
        role: "participant",
        sessionId,
        participantToken,
      });
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === "participant_joined") {
            playQuizSfx("join");
            if (msg.participant?.display_name) {
              joinNoticeSeqRef.current += 1;
              setLatestJoinNotice({
                id: joinNoticeSeqRef.current,
                name: msg.participant.display_name,
                avatarId: typeof msg.participant.avatar_id === "number" ? msg.participant.avatar_id : null,
                avatarUrl: msg.participant.avatar_url || null,
              });
              if (joinNoticeTimerRef.current) clearTimeout(joinNoticeTimerRef.current);
              joinNoticeTimerRef.current = setTimeout(() => {
                setLatestJoinNotice(null);
              }, 3200);
            }
          }
          if (msg.state) applyParticipantState(msg.state);
        } catch {}
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        reconnectTimerRef.current = setTimeout(() => {
          refreshStateFallback();
          connect();
        }, 1800);
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }
    };
  }, [state?.session_id, participantToken, applyParticipantState]);

  // Smooth countdown synced to server state
  useEffect(() => {
    if (!state || state.session_status !== "question") {
      setDisplayRemainingMs(Math.max(0, Number(state?.remaining_ms) || 0));
      return undefined;
    }
    const base = Math.max(0, Number(state.remaining_ms) || 0);
    const syncedAt = Date.now();
    const id = setInterval(() => {
      const next = Math.max(0, base - (Date.now() - syncedAt));
      setDisplayRemainingMs(next);
      const secLeft = Math.ceil(next / 1000);
      if (secLeft > 0 && secLeft <= 5 && secLeft !== lastTickSecRef.current) {
        lastTickSecRef.current = secLeft;
        playQuizSfx("tick");
      }
    }, 100);
    return () => clearInterval(id);
  }, [state?.session_status, state?.current_question_index, state?.remaining_ms, state?.server_now_ms]);

  // Smooth countdown for automatic advance after question timer ends
  useEffect(() => {
    if (!state || state.session_status !== "answer_reveal" || !state.reveal_ends_at_ms) {
      setRevealSecLeft(0);
      return undefined;
    }
    const clockDiff =
      typeof state.server_now_ms === "number" ? state.server_now_ms - Date.now() : 0;
    const update = () => {
      const serverNow = Date.now() + clockDiff;
      const msLeft = Math.max(0, state.reveal_ends_at_ms - serverNow);
      setRevealSecLeft(Math.ceil(msLeft / 1000));
    };
    update();
    const id = setInterval(update, 200);
    return () => clearInterval(id);
  }, [state?.session_status, state?.reveal_ends_at_ms, state?.server_now_ms]);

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

  const handleExit = () => {
    stopQuizBgm();
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (typeof onExit === "function") {
      onExit();
    } else if (slug) {
      navigate(`/w/${slug}/games`);
    } else {
      navigate("/games");
    }
  };

  const submitAnswer = async (payloadValue) => {
    if (
      !state?.current_question?.id ||
      !participantToken ||
      submitting ||
      state.session_status !== "question"
    ) {
      return;
    }
    unlockQuizAudio();
    const submittedQId = state.current_question.id;
    setSubmitting(true);
    try {
      const { data } = await api.post(
        `/live-quiz/public/sessions/${state.session_id}/answer`,
        {
          question_id: submittedQId,
          selected_answer: payloadValue,
        },
        {
          headers: { "x-participant-token": participantToken },
        }
      );
      if (data?.state) {
        // Subtle selection click only — correctness reveal + emoji popup fire strictly when timer ends!
        playQuizSfx("click");
        applyParticipantState(data.state);
      }
    } catch (err) {
      toast.error(errMsg(err, "Jawaban gagal dikirim."));
    } finally {
      setSubmitting(false);
    }
  };

  const activatePowerup = async (type) => {
    if (!state?.current_question?.id || !participantToken || powerupBusy) return;
    if (state.session_status !== "question") return;
    unlockQuizAudio();
    setPowerupBusy(type);
    try {
      const { data } = await api.post(
        `/live-quiz/public/sessions/${state.session_id}/powerup`,
        {
          type,
          question_id: state.current_question.id,
        },
        {
          headers: { "x-participant-token": participantToken },
        }
      );
      if (data?.state) {
        playQuizSfx(type === "double_points" ? "powerup" : "fifty_fifty");
        applyParticipantState(data.state);
        toast.success(
          type === "double_points"
            ? "2× Poin aktif! Jawaban benar pada soal ini bernilai ganda."
            : "50:50 aktif! Opsi salah telah dieliminasi."
        );
      }
    } catch (err) {
      toast.error(errMsg(err, "Power-up gagal diaktifkan."));
    } finally {
      setPowerupBusy("");
    }
  };

  const toggleMultiOption = (optionId) => {
    if (state?.my_answer || submitting) return;
    unlockQuizAudio();
    playQuizSfx("click");
    setSelectedMultiIds((prev) =>
      prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
    );
  };

  const shellClass =
    typeof controlledFullscreen === "boolean"
      ? "flex min-h-full w-full flex-1 flex-col"
      : isFullscreen
      ? "fixed inset-0 z-[120] flex h-dvh w-screen flex-col overflow-y-auto"
      : embedded
      ? "flex min-h-[620px] w-full flex-col"
      : "flex min-h-dvh w-full flex-col";

  // =========================================================================
  // STEP 1: PIN ENTRY & PARTICIPANT REGISTRATION SCREEN (ZERO ACCOUNT NEEDED)
  // =========================================================================
  if (!state) {
    return (
      <div
        className={`${shellClass} relative items-center justify-center overflow-x-clip px-4 py-7 sm:p-8 text-ink`}
        data-testid="participant-join-screen"
      >
        <QuizCurvedStageBackdrop mascotUrl={gameMascotUrl} planetUrl={gamePlanetUrl} />
        <div className="lq-card-enter relative z-10 w-full max-w-md">
          <div
            className="pointer-events-none absolute -bottom-3 inset-x-4 h-10 rounded-[26px] bg-white/30 dark:bg-white/10"
            aria-hidden="true"
          />
          <div className="relative space-y-6 rounded-[28px] border border-border/80 bg-surface p-6 shadow-2xl sm:p-8">
            <div className="flex items-center justify-between gap-3">
              {embedded ? (
                <button
                  type="button"
                  onClick={handleExit}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
                >
                  <ArrowLeft size={14} /> Kembali
                </button>
              ) : (
                <span className="text-xs font-extrabold tracking-wider text-brand">
                  {gameName}
                </span>
              )}
              <div className="flex items-center gap-2">
                <LiveQuizAudioControl compact />
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-sub hover:bg-surface2 hover:text-ink transition-colors cursor-pointer"
                  title={isFullscreen ? "Perkecil" : "Layar Penuh"}
                >
                  {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>
              </div>
            </div>

            <div className="space-y-2 text-center">
              <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-[26px]">
                Gabung ke Kuis Live
              </h1>
              <p className="text-xs sm:text-sm text-sub leading-relaxed">
                {isAutoProfileMode
                  ? "Masukkan 6 digit Game PIN — kamu otomatis masuk menggunakan profil ASLISPACE tanpa perlu memilih nama atau avatar."
                  : "Tanpa perlu login — masukkan 6 digit Game PIN, pilih avatar bulat favoritmu, dan ketik nama untuk masuk ke radar ruang tunggu."}
              </p>
            </div>

            {isAutoProfileMode && (
              <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface2/70 px-3.5 py-2.5">
                <QuizPlayerAvatar
                  name={accountName}
                  avatarUrl={accountAvatarUrl}
                  avatarId={selectedAvatarId}
                  size="sm"
                  highlight
                />
                <div className="min-w-0 flex-1 text-left">
                  <p className="text-[11px] font-semibold text-sub">Masuk otomatis sebagai</p>
                  <p className="truncate text-sm font-extrabold text-ink">{accountName}</p>
                </div>
              </div>
            )}

          <form onSubmit={handleJoin} className="space-y-5">
            <div className="space-y-2">
              <label htmlFor="participant-pin-input" className="block text-xs font-bold text-ink">
                Game PIN
              </label>
              <div className="flex h-14 items-center gap-2.5 rounded-2xl border-2 border-border bg-surface2 px-4 focus-within:border-brand transition-colors">
                <Hash size={18} className="text-sub shrink-0" />
                <input
                  id="participant-pin-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  value={pinInput}
                  onChange={(e) => {
                    setSessionMeta(null);
                    setPinInput(e.target.value.replace(/[^\d\s]/g, "").slice(0, 7));
                  }}
                  placeholder="829 451"
                  data-testid="participant-pin-input"
                  className="h-full w-full bg-transparent text-center text-2xl font-black tracking-[0.22em] text-ink placeholder:font-semibold placeholder:tracking-normal placeholder:text-sub outline-none tabular-nums"
                />
              </div>
              {(lookupLoading || (isAutoProfileMode && joining)) && (
                <p className="pt-1 text-center text-xs font-semibold text-sub">
                  {joining ? "Menghubungkan dengan profil ASLISPACE..." : "Mencari ruang kuis..."}
                </p>
              )}
            </div>

            {sessionMeta && (!isAutoProfileMode || sessionMeta.mode === "team") && (
              <div className="lq-pop-in space-y-5 rounded-2xl border border-brand/25 bg-brand/5 p-5">
                <div className="space-y-1 text-center">
                  <p className="text-base font-extrabold text-ink">{sessionMeta.quiz_title}</p>
                  <p className="text-xs text-sub tabular-nums">
                    Host: {sessionMeta.host_name} · {sessionMeta.participants_count} peserta siap
                  </p>
                </div>

                {/* Guest QR Mode: Interactive Circular Avatar Picker + Name Input */}
                {!isAutoProfileMode && (
                  <>
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-ink">Pilih Avatar Kamu</span>
                        <span className="text-[11px] font-semibold text-brand">
                          {AVATAR_PRESETS[selectedAvatarId]?.label || "Ceria"}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2.5" role="radiogroup" aria-label="Pilih avatar">
                        {AVATAR_PRESETS.map((preset) => {
                          const active = selectedAvatarId === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                unlockQuizAudio();
                                playQuizSfx("click");
                                setSelectedAvatarId(preset.id);
                              }}
                              data-testid={`participant-avatar-${preset.id}`}
                              className={`group flex flex-col items-center gap-1.5 rounded-2xl border-2 p-2 transition-all cursor-pointer ${
                                active
                                  ? "border-brand bg-surface shadow-sm scale-[1.03]"
                                  : "border-transparent bg-surface/75 hover:border-border hover:bg-surface"
                              }`}
                            >
                              <QuizPlayerAvatar
                                name={displayName || preset.label}
                                avatarId={preset.id}
                                size="sm"
                                highlight={active}
                              />
                              <span
                                className={`text-[10px] font-bold leading-none ${
                                  active ? "text-brand" : "text-sub"
                                }`}
                              >
                                {preset.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {!sessionMeta.randomize_names && (
                      <div className="space-y-2">
                        <label htmlFor="participant-name-input" className="block text-xs font-bold text-ink">
                          Nama Tampilan
                        </label>
                        <input
                          id="participant-name-input"
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Contoh: Andi Pratama"
                          maxLength={32}
                          required={sessionMeta.require_name}
                          data-testid="participant-name-input"
                          className="h-12 w-full rounded-xl border border-border bg-surface px-4 text-sm font-bold text-ink placeholder:font-medium placeholder:text-sub outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                        />
                      </div>
                    )}

                    {sessionMeta.randomize_names && (
                      <p className="text-center text-xs text-sub leading-relaxed">
                        Nama tampilan akan dibuat otomatis oleh Host saat Anda masuk.
                      </p>
                    )}
                  </>
                )}

                {sessionMeta.mode === "team" && Array.isArray(sessionMeta.team_names) && (
                  <div className="space-y-2">
                    <span className="block text-xs font-bold text-ink">Pilih Tim</span>
                    <div className="grid grid-cols-2 gap-2.5">
                      {sessionMeta.team_names.map((team) => (
                        <button
                          key={team}
                          type="button"
                          onClick={() => {
                            playQuizSfx("click");
                            setSelectedTeam(team);
                          }}
                          className={`h-11 rounded-xl border-2 px-3 text-xs font-bold transition-all cursor-pointer ${
                            selectedTeam === team
                              ? "border-brand bg-brand text-white"
                              : "border-border bg-surface text-ink hover:bg-surface2"
                          }`}
                        >
                          {team}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={joining}
                  data-testid="participant-join-submit-btn"
                  className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-5 text-sm font-extrabold text-white shadow-md transition-all hover:bg-emerald-400 active:translate-y-0.5 active:border-b-0 disabled:opacity-60 cursor-pointer"
                >
                  {joining ? "Bergabung..." : "Gabung ke Ruang Kuis"}
                </button>
              </div>
            )}

            {!sessionMeta && cleanPin.length === 6 && !lookupLoading && (
              <p className="text-center text-xs font-semibold text-rose-500">
                Sesi dengan PIN {formatGamePin(cleanPin)} tidak ditemukan atau sudah berakhir.
              </p>
            )}
          </form>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // JOINED PARTICIPANT CONTROLLER (WAITING RADAR / QUESTION / REVEAL / PODIUM)
  // =========================================================================
  const status = state.session_status;
  const me = state.participant;
  const q = state.current_question;
  const myAnswer = state.my_answer;
  const totalQ = state.total_questions || 0;
  const qNumber = (state.current_question_index ?? 0) + 1;
  const remainingSec = Math.ceil(displayRemainingMs / 1000);
  const progressPct =
    state.question_duration_ms > 0
      ? Math.max(0, Math.min(100, (displayRemainingMs / state.question_duration_ms) * 100))
      : 0;

  const isBrandCanvas = true;

  const lobbyParticipants =
    Array.isArray(state.lobby_participants) && state.lobby_participants.length > 0
      ? state.lobby_participants
      : me
      ? [
          {
            id: me.id,
            display_name: me.display_name,
            avatar_id: me.avatar_id,
            avatar_url: me.avatar_url || null,
            team_name: me.team_name,
            connection_status: "READY",
          },
        ]
      : [];

  const liveStandings = state.live_standings || state.top_leaderboard || [];
  const showInstantResult = status === "answer_reveal";
  const powerups = state.powerups || {};
  const eliminatedIds = Array.isArray(powerups.eliminated_option_ids)
    ? powerups.eliminated_option_ids
    : [];
  const canUseFiftyFifty =
    Boolean(powerups.fifty_fifty_available) &&
    q?.question_type === "multiple_choice" &&
    Array.isArray(q?.answers) &&
    q.answers.length >= 3;

  const isQuestionPhase =
    status === "question" || status === "answer_reveal" || status === "paused";

  return (
    <div
      className={`${shellClass} relative overflow-x-clip ${
        isBrandCanvas ? "text-white" : "bg-background text-ink"
      }`}
      data-testid="participant-game-screen"
    >
      <QuizCurvedStageBackdrop
        showMascot={status === "lobby" || status === "scheduled"}
        showPlanet={status === "lobby" || status === "scheduled"}
        mascotUrl={gameMascotUrl}
        planetUrl={gamePlanetUrl}
      />

      {/* Mobile-First 3-Zone Top Bar matching reference (Back | 02 dari 10 | Timer + Controls) */}
      <header
        className={`sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 px-4 sm:px-6 ${
          isBrandCanvas
            ? "bg-transparent text-white"
            : "border-b border-border bg-surface/95 text-ink backdrop-blur-md"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={handleExit}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl transition-colors cursor-pointer shrink-0 ${
              isBrandCanvas
                ? "bg-white/15 text-white hover:bg-white/25 backdrop-blur-xs"
                : "border border-border bg-surface text-sub hover:text-ink"
            }`}
            title="Keluar Ruang Kuis"
            aria-label="Keluar"
          >
            <ArrowLeft size={18} />
          </button>

          {/* Show player name & score cleanly on Lobby / Leaderboard, keep Question header ultra-clean on mobile */}
          {!isQuestionPhase && (
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold sm:text-sm">
                {status === "lobby" || status === "scheduled"
                  ? "Ruang Tunggu"
                  : me?.display_name || "Peserta"}
              </p>
              <p
                className={`flex items-center gap-1.5 text-[11px] font-medium tabular-nums ${
                  isBrandCanvas ? "text-white/80" : "text-sub"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    wsConnected ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                <span>
                  {me?.team_name ? `${me.team_name} · ` : ""}
                  {Number(me?.total_score || 0).toLocaleString("id-ID")} poin
                </span>
              </p>
            </div>
          )}
        </div>

        {/* Center Question Counter (Exact reference rhythm: 02 dari 10) */}
        {isQuestionPhase && totalQ > 0 && (
          <div className="text-center">
            <span className="text-sm font-extrabold tracking-tight text-white tabular-nums sm:text-base">
              {String(qNumber).padStart(2, "0")} dari {String(totalQ).padStart(2, "0")}
            </span>
          </div>
        )}

        {/* Right Controls: Clock Timer Pill + Compact Audio + Fullscreen */}
        <div className="flex shrink-0 items-center gap-1.5">
          {isQuestionPhase && (
            <div
              className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold tabular-nums shadow-xs transition-colors sm:text-sm ${
                remainingSec <= 5 && status === "question"
                  ? "bg-amber-400 text-slate-950 animate-pulse"
                  : "bg-white/20 text-white backdrop-blur-xs"
              }`}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-brand">
                <Clock size={12} strokeWidth={2.8} />
              </span>
              <span>{formatClockMmSs(displayRemainingMs)}</span>
            </div>
          )}
          <LiveQuizAudioControl variant={isBrandCanvas ? "brand" : "surface"} compact />
          <button
            type="button"
            onClick={toggleFullscreen}
            className={`hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-2xl transition-colors cursor-pointer ${
              isBrandCanvas
                ? "bg-white/15 text-white hover:bg-white/25 backdrop-blur-xs"
                : "border border-border bg-surface text-sub hover:text-ink"
            }`}
            title={isFullscreen ? "Perkecil" : "Layar Penuh"}
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* PARTICIPANT WAITING ROOM — FRAMELESS FULL-CANVAS NAVY RADAR           */}
      {/* ===================================================================== */}
      {(status === "lobby" || status === "scheduled") && (
        <main
          className="relative z-10 flex w-full flex-1 flex-col justify-between px-4 pb-5 pt-1 sm:px-6"
          data-testid="participant-waiting-screen"
        >
          <div className="text-center">
            <p className="text-xs font-semibold text-white/80 tabular-nums">
              PIN {formatGamePin(state.game_pin)} · {state.quiz_title}
            </p>
            <h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              Kamu Sudah Bergabung!
            </h1>
          </div>

          <RadarWaitingStage
            frameless
            participants={lobbyParticipants}
            totalCount={state.participants_count || lobbyParticipants.length}
            selfId={me?.id}
            centerLabel="Vs."
            footer={
              <div className="mx-auto flex h-13 w-full max-w-md items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-5 py-3 text-sm font-extrabold text-white shadow-lg">
                <Users size={16} />
                <span>Menunggu Host Memulai Kuis...</span>
              </div>
            }
          />
        </main>
      )}

      {/* ===================================================================== */}
      {/* PARTICIPANT ACTIVE QUESTION & INSTANT CHECKMARK FEEDBACK              */}
      {/* ===================================================================== */}
      {isQuestionPhase && q && (
        <main className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col justify-between gap-3.5 px-4 pb-5 pt-2 sm:px-6">
          {/* Sleek Slim Emerald Progress Bar + Real-Time Live Standing Strip */}
          <div className="space-y-2.5">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/25">
              <div
                className={`h-full rounded-full transition-all duration-150 ${
                  status === "answer_reveal"
                    ? "bg-emerald-400"
                    : remainingSec <= 5
                    ? "bg-amber-300"
                    : "bg-emerald-400"
                }`}
                style={{ width: `${status === "answer_reveal" ? 100 : progressPct}%` }}
              />
            </div>
            <LiveStandingStrip entries={liveStandings} selfId={me?.id} maxItems={5} />
          </div>

          {/* Floating Elevated White/Surface Question Card with Smooth Question Transition */}
          <div key={q.id} className="lq-question-transition relative my-auto">
            <div
              className="pointer-events-none absolute -bottom-3 inset-x-4 h-10 rounded-[26px] bg-white/25 dark:bg-white/10"
              aria-hidden="true"
            />
            <div className="relative rounded-[28px] border border-border/80 bg-surface p-5 text-ink shadow-2xl sm:p-6">
              {/* Quiet Category Kicker + Points */}
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-sub">
                <span className="truncate">{state.quiz_category || state.quiz_title}</span>
                <span className="font-bold text-brand tabular-nums shrink-0">{q.points} poin</span>
              </div>

              {/* Bold High-Legibility Question Text */}
              <h2 className="mt-2 text-lg font-extrabold leading-snug tracking-tight text-ink sm:text-[22px] text-balance">
                {q.question_text}
              </h2>

              {q.image_url && (
                <div className="mt-3.5 flex justify-center">
                  <img
                    src={q.image_url}
                    alt="Ilustrasi soal"
                    referrerPolicy="no-referrer"
                    className="max-h-44 rounded-2xl border border-border object-contain"
                  />
                </div>
              )}

              {/* Paused State */}
              {status === "paused" && (
                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <Pause size={15} /> Permainan dijeda sementara oleh Host.
                </div>
              )}

              {/* Instant Checkmark / Result Feedback Banner (appears IMMEDIATELY after answering or on reveal) */}
              {showInstantResult && (
                <div
                  data-testid="participant-instant-feedback"
                  className={`lq-pop-in mt-3.5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                    myAnswer?.is_correct
                      ? "border-emerald-400/70 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                      : "border-rose-300/80 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white shadow-sm ${
                        myAnswer?.is_correct ? "bg-emerald-500" : "bg-rose-500"
                      }`}
                    >
                      {myAnswer?.is_correct ? (
                        <Check size={17} strokeWidth={3.2} />
                      ) : (
                        <X size={16} strokeWidth={3} />
                      )}
                    </span>
                    <div>
                      <p className="text-sm font-extrabold leading-tight">
                        {myAnswer?.is_correct
                          ? "Jawaban Benar!"
                          : myAnswer
                          ? "Kurang Tepat"
                          : "Waktu Habis"}
                      </p>
                      <p className="text-[11px] font-medium opacity-85 tabular-nums">
                        Peringkat #{me?.current_rank || 1}
                        {me?.streak >= 2 && ` · Streak ${me.streak}x`}
                        {status === "question" ? " · Menunggu lanjut..." : ""}
                      </p>
                    </div>
                  </div>
                  {myAnswer?.is_correct && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {myAnswer.double_points_applied && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                          <Zap size={10} className="fill-current" /> 2×
                        </span>
                      )}
                      <span className="text-base font-black tabular-nums">
                        +{(myAnswer.points_earned || 0) + (myAnswer.streak_bonus || 0)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Draft Selection Notice while Timer Runs (Allows Revising Answer!) */}
              {status === "question" && myAnswer && (
                <div
                  data-testid="participant-draft-saved-banner"
                  className="lq-pop-in mt-3.5 flex items-center justify-between gap-2 rounded-2xl border border-sky-400/50 bg-sky-50/90 dark:bg-sky-500/15 px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-100"
                >
                  <span className="font-bold">
                    Pilihanmu tersimpan — masih bisa ganti jawaban sebelum waktu habis ({remainingSec} dtk).
                  </span>
                </div>
              )}

              {/* Strategic Power-Ups Bar (1x use per session, anytime before timer ends) */}
              {status === "question" && (
                <div
                  className="mt-3.5 flex flex-wrap items-center gap-2"
                  data-testid="participant-powerups-bar"
                >
                  <button
                    type="button"
                    onClick={() => activatePowerup("double_points")}
                    disabled={!powerups.double_points_available || Boolean(powerupBusy)}
                    data-testid="powerup-double-btn"
                    className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition-all cursor-pointer disabled:cursor-default ${
                      powerups.double_points_active
                        ? "border-amber-400 bg-amber-400 text-slate-950 shadow-sm ring-2 ring-amber-400/35"
                        : powerups.double_points_available
                        ? "border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-500/20"
                        : "border-border bg-surface2/60 text-sub opacity-55"
                    }`}
                  >
                    <Zap
                      size={13}
                      className={
                        powerups.double_points_active || powerups.double_points_available
                          ? "fill-current"
                          : ""
                      }
                    />
                    <span>
                      {powerups.double_points_active
                        ? "2× Poin Aktif"
                        : powerups.double_points_available
                        ? "2× Poin"
                        : "2× Terpakai"}
                    </span>
                  </button>

                  {q.question_type === "multiple_choice" && q.answers?.length >= 3 && (
                    <button
                      type="button"
                      onClick={() => activatePowerup("fifty_fifty")}
                      disabled={!canUseFiftyFifty || Boolean(powerupBusy)}
                      data-testid="powerup-fifty-btn"
                      className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition-all cursor-pointer disabled:cursor-default ${
                        canUseFiftyFifty
                          ? "border-sky-300 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-500/20"
                          : "border-border bg-surface2/60 text-sub opacity-55"
                      }`}
                    >
                      <Scissors size={13} />
                      <span>{powerups.fifty_fifty_available ? "50:50" : "50:50 Terpakai"}</span>
                    </button>
                  )}

                  {powerups.double_points_active && (
                    <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300">
                      Skor benar digandakan!
                    </span>
                  )}
                </div>
              )}

              {/* Clean Reference-Style Answer Options */}
              {q.question_type === "type_answer" ? (
                <div className="mt-4 space-y-3">
                  {showInstantResult ? (
                    <div
                      className={`rounded-2xl border-2 p-4 text-center ${
                        myAnswer?.is_correct
                          ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-500/15"
                          : "border-rose-300 bg-rose-50 dark:bg-rose-500/15"
                      }`}
                    >
                      <p
                        className={`text-xs font-bold ${
                          myAnswer?.is_correct
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {myAnswer
                          ? myAnswer.is_correct
                            ? "Jawabanmu Benar!"
                            : "Jawabanmu Kurang Tepat"
                          : "Waktu Habis"}
                      </p>
                      {myAnswer?.selected_answer && (
                        <p className="mt-1 text-sm font-extrabold text-ink">
                          {String(myAnswer.selected_answer)}
                        </p>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (typedAnswer.trim()) submitAnswer(typedAnswer.trim());
                      }}
                      className="space-y-3"
                    >
                      <input
                        type="text"
                        value={typedAnswer}
                        onChange={(e) => setTypedAnswer(e.target.value)}
                        placeholder="Ketik jawaban singkat Anda..."
                        disabled={status !== "question" || submitting}
                        data-testid="participant-type-answer-input"
                        className="h-14 w-full rounded-2xl border-2 border-border bg-surface2 px-4 text-base font-bold text-ink outline-none focus:border-brand"
                      />
                      <button
                        type="submit"
                        disabled={!typedAnswer.trim() || submitting || status !== "question"}
                        data-testid="participant-submit-answer-btn"
                        className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-5 text-sm font-extrabold text-white shadow-md transition-all hover:bg-emerald-400 active:translate-y-0.5 active:border-b-0 disabled:opacity-50 cursor-pointer"
                      >
                        <Send size={15} /> {myAnswer ? "Perbarui Jawaban" : "Simpan Jawaban"}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {(q.answers || []).map((ans, idx) => {
                    const isMulti = q.question_type === "multiple_select";
                    const mySelList = Array.isArray(myAnswer?.selected_answer)
                      ? myAnswer.selected_answer
                      : myAnswer?.selected_answer
                      ? [myAnswer.selected_answer]
                      : [];
                    const isSubmittedThis = mySelList.includes(ans.id);
                    const isCheckedMulti = isMulti && selectedMultiIds.includes(ans.id);
                    const isEliminated = !showInstantResult && eliminatedIds.includes(ans.id);
                    const pickedCorrect = Boolean(
                      showInstantResult && isSubmittedThis && myAnswer?.is_correct
                    );
                    const pickedWrong = Boolean(
                      showInstantResult && isSubmittedThis && myAnswer && !myAnswer.is_correct
                    );
                    const draftSelected = Boolean(
                      !showInstantResult && !isMulti && isSubmittedThis
                    );

                    let btnStyle =
                      "border-border bg-surface text-ink hover:border-brand/55 hover:bg-surface2/50";
                    if (pickedCorrect) {
                      btnStyle =
                        "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-ink shadow-xs";
                    } else if (pickedWrong) {
                      btnStyle = "border-rose-400 bg-rose-50 dark:bg-rose-500/15 text-ink";
                    } else if (draftSelected) {
                      btnStyle =
                        "border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-ink shadow-xs ring-2 ring-sky-500/20";
                    } else if (showInstantResult) {
                      btnStyle = "border-border/75 bg-surface text-ink/60";
                    } else if (isEliminated) {
                      btnStyle = "border-border/50 bg-surface2/45 text-sub/55 line-through opacity-50";
                    } else if (isCheckedMulti) {
                      btnStyle = "border-brand bg-brand/8 text-ink shadow-2xs";
                    }

                    return (
                      <button
                        key={ans.id}
                        type="button"
                        disabled={submitting || status !== "question" || isEliminated}
                        onClick={() => {
                          if (isMulti) {
                            toggleMultiOption(ans.id);
                          } else {
                            submitAnswer(ans.id);
                          }
                        }}
                        data-testid={`participant-option-${idx}`}
                        className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-all active:scale-[0.99] disabled:cursor-default cursor-pointer ${btnStyle}`}
                      >
                        <span className="text-[15px] font-bold leading-snug sm:text-base">
                          {ans.answer_text}
                        </span>

                        <div className="shrink-0">
                          {pickedCorrect && (
                            <span className="lq-pop-in flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xs">
                              <Check size={16} strokeWidth={3.2} />
                            </span>
                          )}
                          {pickedWrong && (
                            <span className="lq-pop-in flex h-7 w-7 items-center justify-center rounded-full bg-rose-500 text-white shadow-xs">
                              <X size={15} strokeWidth={3} />
                            </span>
                          )}
                          {draftSelected && (
                            <span className="lq-pop-in inline-flex items-center gap-1 rounded-full bg-sky-500 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                              <Check size={12} strokeWidth={3} /> Dipilih
                            </span>
                          )}
                          {!showInstantResult && isEliminated && (
                            <span className="text-[10px] font-bold uppercase tracking-wide text-sub/70">
                              50:50
                            </span>
                          )}
                          {!showInstantResult && !isEliminated && isCheckedMulti && (
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-white">
                              <Check size={14} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {/* Multi-select submit / update CTA */}
                  {q.question_type === "multiple_select" && status === "question" && (
                    <button
                      type="button"
                      disabled={selectedMultiIds.length === 0 || submitting}
                      onClick={() => submitAnswer(selectedMultiIds)}
                      data-testid="participant-submit-multi-btn"
                      className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-5 text-sm font-extrabold text-white shadow-md transition-all hover:bg-emerald-400 active:translate-y-0.5 active:border-b-0 disabled:opacity-50 cursor-pointer"
                    >
                      <Check size={16} />{" "}
                      {myAnswer
                        ? `Perbarui ${selectedMultiIds.length} Pilihan`
                        : `Simpan ${selectedMultiIds.length} Pilihan`}
                    </button>
                  )}
                </div>
              )}

              {/* Answer key explanation intentionally hidden during live play */}
            </div>
          </div>

          {/* Bottom Tactile Status / Score Footer */}
          <div className="pt-1 text-center">
            {showInstantResult ? (
              <div
                className="mx-auto inline-flex h-11 min-w-[240px] items-center justify-center rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-6 text-xs sm:text-sm font-extrabold text-white shadow-lg tabular-nums"
                data-testid="participant-answer-locked"
              >
                {status === "answer_reveal" && revealSecLeft > 0
                  ? qNumber >= totalQ
                    ? `Menuju podium dalam ${revealSecLeft} dtk...`
                    : `Otomatis lanjut dalam ${revealSecLeft} dtk...`
                  : qNumber >= totalQ
                  ? "Bersiap Masuk ke Podium..."
                  : "Menuju Pertanyaan Berikutnya..."}
              </div>
            ) : myAnswer && status === "question" ? (
              <div
                className="mx-auto inline-flex h-11 min-w-[240px] items-center justify-center rounded-2xl border border-sky-300/45 bg-sky-500/20 px-5 text-xs sm:text-sm font-bold text-white backdrop-blur-xs shadow-md tabular-nums"
                data-testid="participant-draft-countdown"
              >
                Hasil dibuka saat waktu habis ({remainingSec} dtk) · masih bisa ubah
              </div>
            ) : (
              <p className="text-xs font-semibold text-white/85 tabular-nums">
                {me?.display_name} · {Number(me?.total_score || 0).toLocaleString("id-ID")} poin · Jawab cepat untuk bonus skor
              </p>
            )}
          </div>
        </main>
      )}

      {/* ===================================================================== */}
      {/* PARTICIPANT LEADERBOARD & FINAL PODIUM (Reference Image 2 Style)      */}
      {/* ===================================================================== */}
      {(status === "leaderboard" || status === "finished") && (
        <main
          className={`relative z-10 flex w-full flex-1 flex-col transition-all duration-500 ease-out ${
            !embedded || isFullscreen ? "p-0" : "mx-auto max-w-2xl gap-4 p-4 sm:p-6"
          }`}
        >
          <LeaderboardPodiumStage
            fullscreen={!embedded || isFullscreen}
            title={status === "finished" ? "Podium Akhir" : "Leaderboard"}
            subtitle={
              status === "finished"
                ? `${state.quiz_title} · Selesai`
                : `Setelah Pertanyaan ${qNumber} dari ${totalQ}`
            }
            entries={state.top_leaderboard || []}
            selfId={me?.id}
            celebrate={status === "finished"}
            footer={
              <div className="space-y-4">
                {/* Personal Rank Summary Strip (Cosmic Glass) */}
                {me && (
                  <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-white/15 bg-white/[0.08] p-3.5 text-center backdrop-blur-xs">
                    <div>
                      <p className="text-[11px] font-semibold text-sky-200/80">Peringkat Kamu</p>
                      <p className="mt-0.5 text-lg font-black tabular-nums text-amber-300">
                        #{me.current_rank}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-sky-200/80">Total Skor</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-lg font-black tabular-nums text-white">
                        <Diamond size={14} className="fill-sky-300 text-sky-200" />
                        {Number(me.total_score || 0).toLocaleString("id-ID")}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-sky-200/80">Benar / Streak</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-lg font-black tabular-nums text-emerald-300">
                        {me.correct_answers}
                        {me.streak >= 2 && (
                          <span className="inline-flex items-center text-xs text-amber-300">
                            <Flame size={13} />
                            {me.streak}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                )}

                {status === "finished" && Array.isArray(state.my_answers_history) && state.my_answers_history.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-white">Ringkasan Jawaban Kamu</p>
                    <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                      {state.my_answers_history.map((item) => (
                        <div
                          key={item.question_index}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-white/[0.08] px-3 py-2 text-xs backdrop-blur-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${
                                item.is_correct ? "bg-emerald-500" : "bg-rose-500"
                              }`}
                            >
                              {item.is_correct ? <Check size={11} strokeWidth={3} /> : <X size={11} strokeWidth={3} />}
                            </span>
                            <span className="truncate font-semibold text-white">
                              Q{item.question_index + 1}. {item.question_text}
                            </span>
                          </div>
                          <span className="shrink-0 font-bold tabular-nums text-sky-200">
                            +{item.points_earned}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {status === "finished" && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setState(null);
                        setSessionMeta(null);
                        setParticipantToken("");
                        setPinInput("");
                      }}
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-rose-500 px-6 text-xs font-extrabold text-white shadow-md hover:bg-rose-600 cursor-pointer"
                    >
                      <Trophy size={14} /> Gabung Kuis Lain
                    </button>
                  </div>
                )}
              </div>
            }
          />
        </main>
      )}

      {/* Live Bottom-Center Join Announcement Banner in Lobby */}
      {(status === "lobby" || status === "scheduled") && (
        <JoinAnnouncementBanner notice={latestJoinNotice} />
      )}

      {/* Celebratory / Playful Emoji Feedback Popup (Auto-dismisses after 2s) */}
      <AnswerFeedbackPopup feedback={answerFeedback} onClose={() => setAnswerFeedback(null)} />
    </div>
  );
}
