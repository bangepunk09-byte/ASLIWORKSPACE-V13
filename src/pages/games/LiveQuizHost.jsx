import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import QRCode from "qrcode";
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Info,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Rocket,
  Send,
  Share2,
  SkipForward,
  Square,
  Trophy,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, getAuthToken, uploadFile } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import {
  QUESTION_TYPE_META,
  buildJoinUrl,
  buildLiveQuizWsUrl,
  formatGamePin,
} from "./liveQuizHelpers";
import { playQuizSfx, setQuizBgmMood, stopQuizBgm, unlockQuizAudio } from "./liveQuizAudio";
import LiveQuizAudioControl from "./LiveQuizAudioControl";
import {
  AnswerFeedbackPopup,
  JoinAnnouncementBanner,
  LeaderboardPodiumStage,
  LiveStandingStrip,
  QuizCurvedStageBackdrop,
  RadarWaitingStage,
} from "./LiveQuizVisuals";
import { generatePodiumShareFile } from "./podiumShareCard";
import HoldToConfirmButton from "../../components/ui/HoldToConfirmButton";

function formatClockMmSs(ms) {
  const totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function LiveQuizHost({
  sessionId: propSessionId = null,
  onExit = null,
  onTestJoin = null,
  embedded = false,
  controlledFullscreen = undefined,
  onToggleFullscreen = null,
}) {
  const params = useParams();
  const sessionId = propSessionId || params.sessionId;
  const { currentRoomSlug, me, platformNotices } = useApp();
  const gameBranding = platformNotices?.login_branding || {};
  const gameLogoUrl = gameBranding.game_logo_url || "";
  const gameMascotUrl = gameBranding.game_mascot_url || "";
  const gamePlanetUrl = gameBranding.game_planet_url || "";
  const gameJoinBaseUrl = gameBranding.game_join_base_url || "";
  const gameJoinPath = gameBranding.game_join_path || "/play";
  const navigate = useNavigate();

  const roomSlug = params.slug || currentRoomSlug || "asli-workspace";
  const studioPath = `/w/${roomSlug}/games/live-quiz`;

  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [wsConnected, setWsConnected] = useState(false);
  const [actionBusy, setActionBusy] = useState("");
  const [showAllLeaderboard, setShowAllLeaderboard] = useState(false);
  const [leaderboardTab, setLeaderboardTab] = useState("individual");
  const [confirmStartOpen, setConfirmStartOpen] = useState(false);
  const [localFullscreen, setLocalFullscreen] = useState(false);
  const isFullscreen =
    typeof controlledFullscreen === "boolean" ? controlledFullscreen : localFullscreen;
  const [displayRemainingMs, setDisplayRemainingMs] = useState(0);
  const [newJoinIds, setNewJoinIds] = useState(() => new Set());
  const [latestJoinNotice, setLatestJoinNotice] = useState(null);
  const [sharingBeranda, setSharingBeranda] = useState(false);
  const [sharedBeranda, setSharedBeranda] = useState(false);
  const [revealSecLeft, setRevealSecLeft] = useState(0);

  // Host direct play / solo test mode so clicking A/B/C/D options actually answers the quiz
  const [hostPlayToken, setHostPlayToken] = useState("");
  const [hostPlayOptIn, setHostPlayOptIn] = useState(false);
  const [hostAnswerBusy, setHostAnswerBusy] = useState(false);
  const [hostMyAnswerByQ, setHostMyAnswerByQ] = useState({});
  const [hostMultiIds, setHostMultiIds] = useState([]);
  const [hostTypedAnswer, setHostTypedAnswer] = useState("");
  const [answerFeedback, setAnswerFeedback] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const joinNoticeTimerRef = useRef(null);
  const joinNoticeSeqRef = useRef(0);
  const clockOffsetRef = useRef(0);
  const lastTickSecRef = useRef(-1);
  const lastHostRevealQRef = useRef(null);
  const feedbackSeqRef = useRef(0);

  const joinUrl = useMemo(
    () => buildJoinUrl(state?.game_pin, { baseUrl: gameJoinBaseUrl, path: gameJoinPath }),
    [state?.game_pin, gameJoinBaseUrl, gameJoinPath]
  );

  const applyServerState = useCallback((nextState, eventType = "sync") => {
    if (!nextState) return;
    if (typeof nextState.server_now_ms === "number") {
      clockOffsetRef.current = nextState.server_now_ms - Date.now();
    }
    setState(nextState);
    setDisplayRemainingMs(Math.max(0, Number(nextState.remaining_ms) || 0));

    if (eventType === "participant_joined") {
      playQuizSfx("join");
    } else if (eventType === "game_started" || eventType === "question_started") {
      lastTickSecRef.current = -1;
      setAnswerFeedback(null);
      playQuizSfx("start");
    } else if (eventType === "question_ended") {
      playQuizSfx("reveal");
    }
  }, []);

  const fetchHostState = useCallback(async () => {
    if (!sessionId) return;
    try {
      const { data } = await api.get(`/live-quiz/sessions/${sessionId}`, { noCache: true });
      if (data?.session) applyServerState(data.session, "sync");
    } catch (err) {
      toast.error(errMsg(err, "Gagal memuat sesi host Live Quiz."));
    } finally {
      setLoading(false);
    }
  }, [sessionId, applyServerState]);

  useEffect(() => {
    setLoading(true);
    fetchHostState();
  }, [sessionId, fetchHostState]);

  // Adaptive background music synchronized to live phase (pauses briefly for snare-drum podium reveal)
  useEffect(() => {
    const status = state?.session_status;
    if (!status) return undefined;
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

  // Generate high-contrast scannable QR code whenever PIN or custom domain changes
  useEffect(() => {
    if (!state?.game_pin) return;
    QRCode.toDataURL(
      buildJoinUrl(state.game_pin, { baseUrl: gameJoinBaseUrl, path: gameJoinPath }),
      {
        width: 420,
        margin: 2,
        color: { dark: "#0F172A", light: "#FFFFFF" },
      }
    )
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [state?.game_pin, gameJoinBaseUrl, gameJoinPath]);

  // Authoritative WebSocket connection with automatic reconnect
  useEffect(() => {
    if (!sessionId) return undefined;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      const wsUrl = buildLiveQuizWsUrl({
        role: "host",
        sessionId,
        room: roomSlug,
        token: getAuthToken() || "",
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
          if (msg.type === "participant_joined" && msg.participant?.id) {
            const pid = msg.participant.id;
            setNewJoinIds((prev) => {
              const next = new Set(prev);
              next.add(pid);
              return next;
            });
            setTimeout(() => {
              setNewJoinIds((prev) => {
                const next = new Set(prev);
                next.delete(pid);
                return next;
              });
            }, 1500);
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
          if (msg.state) {
            applyServerState(msg.state, msg.type || "sync");
          }
        } catch {}
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        reconnectTimerRef.current = setTimeout(() => {
          fetchHostState();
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
  }, [sessionId, roomSlug, applyServerState, fetchHostState]);

  // Smooth server-synced countdown timer
  useEffect(() => {
    if (!state || state.session_status !== "question") {
      setDisplayRemainingMs(Math.max(0, Number(state?.remaining_ms) || 0));
      return undefined;
    }
    const baseRemaining = Math.max(0, Number(state.remaining_ms) || 0);
    const syncedAtLocal = Date.now();
    const id = setInterval(() => {
      const elapsed = Date.now() - syncedAtLocal;
      const next = Math.max(0, baseRemaining - elapsed);
      setDisplayRemainingMs(next);
      const secLeft = Math.ceil(next / 1000);
      if (secLeft > 0 && secLeft <= 5 && secLeft !== lastTickSecRef.current) {
        lastTickSecRef.current = secLeft;
        playQuizSfx("tick");
      }
    }, 100);
    return () => clearInterval(id);
  }, [state?.session_status, state?.current_question_index, state?.remaining_ms, state?.server_now_ms]);

  // Smooth countdown for automatic advance after timer ends
  useEffect(() => {
    if (!state || state.session_status !== "answer_reveal" || !state.reveal_ends_at_ms) {
      setRevealSecLeft(0);
      return undefined;
    }
    const update = () => {
      const serverNow = Date.now() + clockOffsetRef.current;
      const msLeft = Math.max(0, state.reveal_ends_at_ms - serverNow);
      setRevealSecLeft(Math.ceil(msLeft / 1000));
    };
    update();
    const id = setInterval(update, 200);
    return () => clearInterval(id);
  }, [state?.session_status, state?.reveal_ends_at_ms]);

  // Reset local multi-select / typed draft whenever question changes
  useEffect(() => {
    setHostMultiIds([]);
    setHostTypedAnswer("");
  }, [state?.current_question?.id]);

  // Reveal Host's graded correctness + emoji popup + SFX strictly when timer ends (answer_reveal)
  useEffect(() => {
    const qId = state?.current_question?.id;
    if (
      state?.session_status !== "answer_reveal" ||
      !qId ||
      !hostPlayToken ||
      !state?.id ||
      lastHostRevealQRef.current === qId
    ) {
      return;
    }
    lastHostRevealQRef.current = qId;
    let cancelled = false;
    api
      .get(`/live-quiz/public/sessions/${state.id}/state`, {
        headers: { "x-participant-token": hostPlayToken },
        noCache: true,
      })
      .then(({ data }) => {
        if (cancelled) return;
        const ans = data?.state?.my_answer;
        if (!ans || typeof ans.is_correct !== "boolean") return;
        setHostMyAnswerByQ((prev) => ({ ...prev, [qId]: ans }));
        const totalPts = (ans.points_earned || 0) + (ans.streak_bonus || 0);
        const streakCount = Number(ans.streak || data?.state?.participant?.streak || 0);
        if (ans.is_correct) {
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
          isCorrect: Boolean(ans.is_correct),
          pointsEarned: totalPts,
          streak: streakCount,
          doublePointsApplied: Boolean(ans.double_points_applied),
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [state?.session_status, state?.current_question?.id, state?.id, hostPlayToken]);

  // Fullscreen & Escape listener (only when uncontrolled)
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
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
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
    } catch {
      // Safe fallback inside sandboxed iframes — fixed viewport fullscreen still works seamlessly!
    }
  };

  const handleBack = () => {
    stopQuizBgm();
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (typeof onExit === "function") {
      onExit();
    } else {
      navigate(studioPath);
    }
  };

  const runHostAction = async (endpoint, label) => {
    unlockQuizAudio();
    playQuizSfx("click");
    setActionBusy(endpoint);
    try {
      const { data } = await api.post(`/live-quiz/sessions/${sessionId}/${endpoint}`);
      if (data?.session) applyServerState(data.session, endpoint);
    } catch (err) {
      toast.error(errMsg(err, `Gagal menjalankan aksi ${label}.`));
    } finally {
      setActionBusy("");
    }
  };

  const handleStartGame = () => {
    if (state?.settings?.confirm_before_start && !confirmStartOpen) {
      setConfirmStartOpen(true);
      return;
    }
    setConfirmStartOpen(false);
    runHostAction("start", "mulai permainan");
  };

  const ensureHostParticipantToken = async () => {
    if (hostPlayToken) return hostPlayToken;
    if (!state?.game_pin) return "";
    const hostDisplayName = String(me?.name || state.host_name || "Host").trim();
    const { data } = await api.post("/live-quiz/public/join", {
      pin: state.game_pin,
      display_name: hostDisplayName,
      use_profile: true,
    });
    const tok = data?.participant_token || "";
    if (tok) {
      setHostPlayToken(tok);
      setHostPlayOptIn(true);
    }
    return tok;
  };

  const handleEnableHostPlay = async () => {
    if (hostAnswerBusy || hostPlayToken) {
      setHostPlayOptIn(true);
      return;
    }
    unlockQuizAudio();
    playQuizSfx("click");
    setHostAnswerBusy(true);
    try {
      await ensureHostParticipantToken();
      await fetchHostState();
      toast.success("Kamu sekarang ikut bermain di layar ini!");
    } catch (err) {
      toast.error(errMsg(err, "Gagal masuk sebagai peserta."));
    } finally {
      setHostAnswerBusy(false);
    }
  };

  const handleHostSubmitAnswer = async (selectedValue) => {
    if (
      !state?.id ||
      !state?.current_question?.id ||
      state.session_status !== "question" ||
      hostAnswerBusy
    ) {
      return;
    }
    unlockQuizAudio();
    const qId = state.current_question.id;
    setHostAnswerBusy(true);
    try {
      const tok = await ensureHostParticipantToken();
      if (!tok) throw new Error("Token peserta gagal dibuat.");
      const { data } = await api.post(
        `/live-quiz/public/sessions/${state.id}/answer`,
        {
          question_id: qId,
          selected_answer: selectedValue,
        },
        {
          headers: { "x-participant-token": tok },
        }
      );
      const ans = data?.state?.my_answer;
      if (ans) {
        setHostMyAnswerByQ((prev) => ({ ...prev, [qId]: ans }));
      }
      // Subtle selection sound only — correctness popup & SFX fire when timer ends!
      playQuizSfx("click");
      await fetchHostState();
    } catch (err) {
      toast.error(errMsg(err, "Gagal mengirim jawaban."));
    } finally {
      setHostAnswerBusy(false);
    }
  };

  const handleShareToBeranda = async () => {
    if (sharingBeranda || sharedBeranda || !state) return;
    unlockQuizAudio();
    playQuizSfx("click");
    setSharingBeranda(true);
    try {
      const allEntries = state.leaderboard || [];
      const topEntries = allEntries.slice(0, 3);
      const medals = ["🥇", "🥈", "🥉"];
      const podiumLines =
        topEntries.length > 0
          ? topEntries
              .map(
                (p, idx) =>
                  `${medals[idx]} ${p.display_name} — ${Number(p.total_score || 0).toLocaleString("id-ID")} poin`
              )
              .join("\n")
          : "Belum ada skor peserta yang tercatat.";

      const totalPlayers = state.summary?.total_participants ?? (state.participants || []).length;
      const avgAccuracy = state.summary?.average_accuracy ?? 0;
      const fastest = state.summary?.fastest_responder
        ? `⚡ Respon tercepat: ${state.summary.fastest_responder.display_name} (${(
            state.summary.fastest_responder.average_response_time_ms / 1000
          ).toFixed(1)} dtk)`
        : "";

      const lines = [
        `🏆 Hasil Live Quiz: ${state.quiz_title}`,
        "",
        podiumLines,
        "",
        `👥 ${totalPlayers} peserta · 🎯 Akurasi rata-rata ${avgAccuracy}%`,
        fastest,
      ].filter((line, i, arr) => line !== "" || (i > 0 && arr[i - 1] !== ""));

      // Render high-resolution Podium Winner PNG & upload as Beranda post image
      let uploadedAttachment = null;
      try {
        const podiumFile = await generatePodiumShareFile({
          quizTitle: state.quiz_title,
          entries: allEntries,
          summary: state.summary,
        });
        if (podiumFile) {
          uploadedAttachment = await uploadFile(podiumFile);
        }
      } catch {
        // Fallback to text-only post if canvas image generation fails
      }

      await api.post("/posts", {
        text: lines.join("\n"),
        topic: "LiveQuiz",
        attachments: uploadedAttachment?.id ? [{ id: uploadedAttachment.id }] : [],
      });
      setSharedBeranda(true);
      playQuizSfx("correct");
      toast.success(
        uploadedAttachment?.id
          ? "Gambar Podium & hasil kuis berhasil dibagikan ke Beranda!"
          : "Hasil Podium berhasil dibagikan ke Beranda!"
      );
    } catch (err) {
      toast.error(errMsg(err, "Gagal membagikan hasil ke Beranda."));
    } finally {
      setSharingBeranda(false);
    }
  };

  const copyText = (text, label) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        playQuizSfx("click");
        toast.success(`${label} berhasil disalin.`);
      })
      .catch(() => toast.error("Gagal menyalin ke clipboard."));
  };

  const status = state?.session_status || "lobby";
  const currentQuestion = state?.current_question || null;
  const totalQ = state?.total_questions || 0;
  const qNumber = (state?.current_question_index ?? 0) + 1;
  const participants = state?.participants || [];
  const leaderboard = state?.leaderboard || [];
  const teamRankings = state?.team_rankings || [];
  const remainingSec = Math.ceil(displayRemainingMs / 1000);
  const progressPct =
    state?.question_duration_ms > 0
      ? Math.max(0, Math.min(100, (displayRemainingMs / state.question_duration_ms) * 100))
      : 0;

  const shellClass =
    typeof controlledFullscreen === "boolean"
      ? "flex min-h-full w-full flex-1 flex-col bg-background text-ink"
      : isFullscreen
      ? "fixed inset-0 z-[120] flex h-dvh w-screen flex-col overflow-y-auto bg-background text-ink"
      : embedded
      ? "flex min-h-[620px] w-full flex-col bg-background text-ink"
      : "flex min-h-screen w-full flex-col bg-background text-ink";

  if (loading) {
    return (
      <div className={`${shellClass} items-center justify-center p-6`}>
        <div className="lq-card-enter space-y-2 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-brand/20 border-t-brand" />
          <p className="text-sm font-bold text-ink">Menyiapkan layar Host Live Quiz...</p>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className={`${shellClass} items-center justify-center p-6 text-center`}>
        <div className="max-w-md space-y-3 rounded-3xl border border-border bg-surface p-6 shadow-sm">
          <p className="text-base font-bold text-ink">Sesi Live Quiz tidak ditemukan</p>
          <p className="text-xs text-sub">
            Sesi mungkin sudah dihapus atau Anda tidak memiliki izin host untuk ruangan ini.
          </p>
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-xs font-bold text-white cursor-pointer"
          >
            <ArrowLeft size={14} /> Kembali ke Studio
          </button>
        </div>
      </div>
    );
  }

  const isArenaBrandStage = status === "question" || status === "answer_reveal" || status === "paused";
  const isLobbyPhase = status === "lobby" || status === "scheduled";
  const isNavyStage = true;
  const compactHost = embedded && !isFullscreen;

  return (
    <div
      className={`${shellClass} relative overflow-x-clip text-white`}
      data-testid="live-quiz-host-screen"
    >
      <QuizCurvedStageBackdrop
        showMascot={isLobbyPhase}
        showPlanet={isLobbyPhase}
        mascotUrl={gameMascotUrl}
        planetUrl={gamePlanetUrl}
      />
      {/* Cosmic Header matching reference image */}
      <header className="sticky top-0 z-30 flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-white/12 bg-[#0B1538]/40 px-3.5 text-white backdrop-blur-md sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="group inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/12 text-white ring-1 ring-white/20 transition-all hover:bg-white/22 cursor-pointer"
            title="Kembali ke Studio Live Quiz"
            aria-label="Kembali ke Studio"
          >
            {gameLogoUrl ? (
              <img
                src={gameLogoUrl}
                alt="Game Logo"
                referrerPolicy="no-referrer"
                className="h-6 w-6 object-contain group-hover:hidden"
              />
            ) : (
              <Rocket size={18} className="group-hover:hidden" />
            )}
            <ArrowLeft size={18} className="hidden group-hover:block" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold tracking-tight text-white sm:text-[15px]">
              {state.quiz_title}
            </p>
            <p className="flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-sky-100/75 sm:text-xs">
              <span>PIN {formatGamePin(state.game_pin)}</span>
              <span aria-hidden="true">•</span>
              <span>{participants.length} peserta</span>
              <span aria-hidden="true">•</span>
              <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                <span
                  className={`h-2 w-2 rounded-full ${
                    wsConnected ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                {wsConnected ? "Live" : "Sync..."}
              </span>
            </p>
          </div>
        </div>

        {/* Center Question Counter when in Question/Reveal/Paused */}
        {isArenaBrandStage && totalQ > 0 && (
          <div className="hidden sm:flex items-center gap-2 text-sm font-extrabold tracking-tight text-white tabular-nums">
            <span>
              {String(qNumber).padStart(2, "0")} dari {String(totalQ).padStart(2, "0")}
            </span>
          </div>
        )}

        {/* Right Controls: Timer + Audio + Fullscreen/Minimize + Coral Akhiri */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isArenaBrandStage && (
            <div
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs sm:text-sm font-extrabold tabular-nums transition-colors ${
                remainingSec <= 5 && status === "question"
                  ? "bg-amber-400 text-slate-950 animate-pulse"
                  : "bg-white/15 text-white"
              }`}
              data-testid="host-timer-readout"
            >
              <Clock size={14} />
              <span>{formatClockMmSs(displayRemainingMs)}</span>
            </div>
          )}

          <LiveQuizAudioControl variant="brand" compact={compactHost} />

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/12 px-3 sm:px-3.5 text-xs font-bold text-white transition-colors hover:bg-white/22 cursor-pointer"
            title={isFullscreen ? "Perkecil Tampilan" : "Layar Penuh"}
            data-testid="host-fullscreen-btn"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="hidden md:inline">{isFullscreen ? "Perkecil" : "Layar Penuh"}</span>
          </button>

          {status !== "finished" && (
            <HoldToConfirmButton
              tone="danger"
              holdDurationMs={850}
              busy={Boolean(actionBusy)}
              disabled={Boolean(actionBusy)}
              onConfirm={() => runHostAction("end", "akhiri permainan")}
              holdLabel="Tahan..."
              title="Akhiri sesi kuis sekarang"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-rose-500 px-3.5 sm:px-4 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-rose-600 disabled:opacity-50 cursor-pointer"
              data-testid="host-end-game-btn"
            >
              <Square size={11} className="fill-current" />
              <span className="hidden sm:inline">Akhiri</span>
            </HoldToConfirmButton>
          )}
        </div>
      </header>

      {/* ===================================================================== */}
      {/* PHASE 1: WAITING LOBBY — COSMIC NAVY RADAR + WHITE QR JOIN CARD       */}
      {/* Identical layout & proportions in BOTH minimized & fullscreen modes   */}
      {/* ===================================================================== */}
      {isLobbyPhase && (
        <main
          className={`relative z-10 mx-auto grid w-full flex-1 grid-cols-1 items-center transition-all duration-500 ease-out md:grid-cols-12 ${
            compactHost
              ? "max-w-[1160px] gap-4 px-4 py-5 sm:px-6"
              : "max-w-[1460px] gap-7 px-6 py-6 sm:px-10 lg:gap-12"
          }`}
        >
          {/* Left: Frameless Cosmic Concentric Radar */}
          <div className="md:col-span-7 flex flex-col items-center justify-center">
            <RadarWaitingStage
              frameless
              compact={compactHost}
              participants={participants}
              totalCount={participants.length}
              newJoinIds={newJoinIds}
              centerLabel={String(participants.length)}
              centerSub="Peserta"
              footer={
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <p className="inline-flex items-center justify-center gap-2 text-sm font-extrabold text-white sm:text-base">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]" />
                      <span>Radar aktif — menunggu peserta bergabung</span>
                    </p>
                    <p className="text-xs font-medium text-sky-100/75 sm:text-[13px]">
                      Scan QR code dari HP atau masukkan Game PIN langsung dari ASLISPACE.
                    </p>
                  </div>

                  {status === "scheduled" ? (
                    <button
                      type="button"
                      onClick={() => runHostAction("open-lobby", "buka lobi")}
                      disabled={Boolean(actionBusy)}
                      className="mt-1 flex h-12 sm:h-14 w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-500 px-8 text-sm sm:text-base font-extrabold text-white shadow-[0_10px_28px_rgba(16,185,129,0.42)] transition-all hover:from-emerald-300 hover:to-emerald-500 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                    >
                      <Play size={17} className="fill-current" />
                      Buka Ruang Tunggu Sekarang
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartGame}
                      disabled={Boolean(actionBusy)}
                      data-testid="host-start-game-btn"
                      className="mt-1 flex h-12 sm:h-14 w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-500 px-8 text-sm sm:text-base font-extrabold text-white shadow-[0_10px_28px_rgba(16,185,129,0.42)] transition-all hover:from-emerald-300 hover:to-emerald-500 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                    >
                      <Play size={17} className="fill-current" />
                      {actionBusy === "start"
                        ? "Memulai Kuis..."
                        : participants.length > 0
                        ? `Mulai Kuis (${participants.length} Peserta Siap)`
                        : "Mulai Kuis Sekarang"}
                    </button>
                  )}

                  <p className="text-center text-[11px] font-medium text-sky-100/60">
                    Kuis dimulai setelah Anda menekan tombol Mulai Kuis.
                  </p>
                </div>
              }
            />
          </div>

          {/* Right: Crisp Pure White QR Join Card — Scales Up Smoothly in Fullscreen */}
          <section
            className={`md:col-span-5 mx-auto flex w-full flex-col justify-between rounded-[32px] bg-white text-slate-900 shadow-[0_24px_65px_rgba(2,6,23,0.48)] transition-all duration-500 ease-out ${
              compactHost
                ? "max-w-[420px] p-5 sm:p-6"
                : "max-w-[510px] p-7 sm:p-8 lg:p-9"
            }`}
          >
            <div className={compactHost ? "space-y-4 text-center" : "space-y-5 text-center"}>
              <div className="flex flex-col items-center">
                <span className="inline-flex rounded-full bg-rose-100 px-3.5 py-1 text-[10px] font-extrabold tracking-[0.08em] text-rose-500 uppercase">
                  SCAN QR CODE TO JOIN
                </span>
                <h1
                  className={`mt-2.5 font-black tracking-tight text-slate-900 ${
                    compactHost ? "text-xl sm:text-2xl" : "text-2xl sm:text-3xl"
                  }`}
                >
                  Gabung ke Ruang Kuis
                </h1>
              </div>

              <div className="mx-auto inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs transition-all duration-500 ease-out">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Code Game PIN ${state.game_pin}`}
                    className={`transition-all duration-500 ease-out ${
                      compactHost
                        ? "h-40 w-40 sm:h-44 sm:w-44"
                        : "h-56 w-56 sm:h-60 sm:w-60 lg:h-[268px] lg:w-[268px]"
                    }`}
                    data-testid="host-lobby-qr-img"
                  />
                ) : (
                  <div
                    className={`flex items-center justify-center text-xs text-slate-400 ${
                      compactHost ? "h-40 w-40" : "h-56 w-56 lg:h-[268px] lg:w-[268px]"
                    }`}
                  >
                    Membuat QR Code...
                  </div>
                )}
              </div>

              {/* Cool-Blue GAME PIN Box */}
              <div className={`rounded-2xl bg-[#EEF2F9] ${compactHost ? "px-4 py-3" : "px-5 py-4"}`}>
                <p className="text-[10px] font-extrabold tracking-[0.12em] text-slate-600 uppercase">
                  GAME PIN
                </p>
                <div className="mt-1 flex items-center justify-center gap-3">
                  <span
                    className={`font-black tracking-[0.1em] text-slate-900 tabular-nums transition-all duration-500 ${
                      compactHost ? "text-3xl" : "text-4xl lg:text-[46px]"
                    }`}
                    data-testid="host-lobby-pin"
                  >
                    {formatGamePin(state.game_pin)}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(state.game_pin, "Game PIN")}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 cursor-pointer"
                    title="Salin Game PIN"
                  >
                    <Copy size={15} />
                  </button>
                </div>
              </div>

              {/* Join URL Row with Salin + Coral Test Button */}
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-left">
                <span className="truncate text-xs font-medium text-slate-700">{joinUrl}</span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(joinUrl, "Link Gabung")}
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <Copy size={12} /> Salin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof onTestJoin === "function") {
                        onTestJoin(state.game_pin);
                      } else {
                        navigate(
                          params.slug
                            ? `/w/${roomSlug}/games/join/${state.game_pin}`
                            : `/games/join/${state.game_pin}`
                        );
                      }
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-rose-100 text-rose-500 transition-colors hover:bg-rose-200 cursor-pointer"
                    title="Uji sebagai peserta"
                    aria-label="Uji sebagai peserta"
                  >
                    <ExternalLink size={14} />
                  </button>
                </div>
              </div>

              {/* Divider + Soft Blue Cara Bergabung Info Box */}
              <div className="border-t border-slate-200/80 pt-3.5 text-left">
                <div className="flex items-start gap-2.5 rounded-2xl border border-blue-100 bg-[#EFF6FF] px-3.5 py-3">
                  <Info size={16} className="mt-0.5 shrink-0 text-blue-500" />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900">Cara Bergabung</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                      Scan QR code di atas atau masukkan Game PIN langsung dari ASLISPACE.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-slate-500">
              <span>{totalQ} pertanyaan</span>
              <span aria-hidden="true">•</span>
              <span>{state.settings?.mode === "team" ? "Mode tim" : "Mode individu"}</span>
              <span aria-hidden="true">•</span>
              <span>
                {state.settings?.game_flow === "automatic"
                  ? "Otomatis setelah waktu habis"
                  : "Kontrol manual"}
              </span>
            </div>
          </section>
        </main>
      )}

      {/* ===================================================================== */}
      {/* PHASE 2 & 3: LIVE QUESTION, PAUSED & REVEAL (Reference Image 1 Style) */}
      {/* ===================================================================== */}
      {isArenaBrandStage && currentQuestion && (
        <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col justify-between gap-5 px-4 py-5 sm:px-6 sm:py-7">
          {/* Top Progress Bar + Real-Time Live Standing Strip */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-white/85">
              <span>
                Pertanyaan {qNumber} dari {totalQ}
              </span>
              <span className="tabular-nums">
                {state.answered_count || 0} / {participants.length} sudah menjawab
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-black/25 p-0.5">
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
            <LiveStandingStrip entries={leaderboard} maxItems={5} />
          </div>

          {/* Floating Question Card with Smooth Question Transition */}
          <div key={currentQuestion.id} className="lq-question-transition relative">
            {/* Stacked subtle deck shadow behind card */}
            <div
              className="pointer-events-none absolute -bottom-3 inset-x-5 h-10 rounded-[24px] bg-white/25 dark:bg-white/10"
              aria-hidden="true"
            />

            <div className="relative rounded-[28px] border border-border bg-surface p-5 text-ink shadow-2xl sm:p-7">
              {/* Eyebrow Category + Type + Points */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-sub">
                <span>
                  {state.quiz_category || "Live Quiz"} ·{" "}
                  {QUESTION_TYPE_META[currentQuestion.question_type]?.label || "Pilihan Ganda"}
                </span>
                <span className="font-bold text-brand tabular-nums">
                  {currentQuestion.points} poin
                </span>
              </div>

              {/* Bold Question Headline */}
              <h1 className="mt-2.5 text-xl font-extrabold leading-snug tracking-tight text-ink sm:text-3xl text-balance">
                {currentQuestion.question_text}
              </h1>

              {currentQuestion.image_url && (
                <div className="mt-4 flex justify-center">
                  <img
                    src={currentQuestion.image_url}
                    alt="Ilustrasi pertanyaan"
                    referrerPolicy="no-referrer"
                    className="max-h-52 rounded-2xl border border-border object-contain"
                  />
                </div>
              )}

              {/* Clear Mode Strip: Solo direct play (0 participants) OR Host Monitor with opt-in Ikut Jawab */}
              {(() => {
                const qId = currentQuestion.id;
                const myHostAns = hostMyAnswerByQ[qId] || null;
                const isHostGraded =
                  status === "answer_reveal" && typeof myHostAns?.is_correct === "boolean";
                // Allow revising choice freely while question timer is active!
                const canClickToAnswer =
                  status === "question" &&
                  (hostPlayOptIn || Boolean(hostPlayToken) || participants.length === 0);

                return (
                  <>
                    {status === "question" && (
                      <div
                        className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
                          canClickToAnswer
                            ? "border-emerald-400/40 bg-emerald-500/8 text-emerald-800 dark:text-emerald-200"
                            : "border-border bg-surface2/70 text-sub"
                        }`}
                      >
                        <span className="font-semibold">
                          {canClickToAnswer
                            ? myHostAns
                              ? "Pilihanmu tersimpan — masih bisa ganti jawaban sebelum waktu habis."
                              : participants.length === 0
                              ? "Mode Main Langsung — klik langsung pilihan jawaban di bawah."
                              : "Mode Ikut Bermain — klik pilihan jawabanmu di bawah."
                            : "Layar Host — peserta menjawab dari HP (scan QR) atau tab Gabung."}
                        </span>
                        {!canClickToAnswer && !myHostAns && (
                          <button
                            type="button"
                            onClick={handleEnableHostPlay}
                            disabled={hostAnswerBusy}
                            className="inline-flex h-7 shrink-0 items-center rounded-lg bg-brand px-2.5 text-[11px] font-bold text-white hover:bg-brand-hover cursor-pointer disabled:opacity-50"
                          >
                            Ikut Jawab
                          </button>
                        )}
                      </div>
                    )}

                    {/* Reveal Checkmark / Cross Banner ONLY after timer expires */}
                    {isHostGraded && (
                      <div
                        data-testid="host-play-instant-feedback"
                        className={`lq-pop-in mt-3.5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                          myHostAns.is_correct
                            ? "border-emerald-400/70 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                            : "border-rose-300/80 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white ${
                              myHostAns.is_correct ? "bg-emerald-500" : "bg-rose-500"
                            }`}
                          >
                            {myHostAns.is_correct ? (
                              <Check size={15} strokeWidth={3.2} />
                            ) : (
                              <X size={15} strokeWidth={3} />
                            )}
                          </span>
                          <span className="text-sm font-extrabold">
                            {myHostAns.is_correct ? "Jawaban Benar!" : "Kurang Tepat"}
                          </span>
                        </div>
                        {myHostAns.is_correct && (
                          <span className="text-base font-black tabular-nums">
                            +{(myHostAns.points_earned || 0) + (myHostAns.streak_bonus || 0)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Answer Options List */}
                    {currentQuestion.question_type === "type_answer" ? (
                      <div className="mt-4 rounded-2xl border border-border bg-surface2/60 p-5 text-center">
                        {status === "answer_reveal" ? (
                          <div className="space-y-1.5">
                            <p className="text-sm font-extrabold text-ink">
                              Waktu habis — jawaban dikunci
                            </p>
                            {state.current_question_stats && (
                              <p className="text-xs text-sub tabular-nums">
                                {state.current_question_stats.correct_count || 0} benar ·{" "}
                                {state.current_question_stats.incorrect_count || 0} kurang tepat
                              </p>
                            )}
                          </div>
                        ) : canClickToAnswer ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (hostTypedAnswer.trim()) {
                                handleHostSubmitAnswer(hostTypedAnswer.trim());
                              }
                            }}
                            className="flex flex-col sm:flex-row gap-2.5"
                          >
                            <input
                              type="text"
                              value={hostTypedAnswer}
                              onChange={(e) => setHostTypedAnswer(e.target.value)}
                              placeholder="Ketik jawaban Anda..."
                              className="h-12 flex-1 rounded-xl border-2 border-border bg-surface px-4 text-sm font-bold text-ink outline-none focus:border-brand"
                            />
                            <button
                              type="submit"
                              disabled={!hostTypedAnswer.trim() || hostAnswerBusy}
                              className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-5 text-sm font-extrabold text-white hover:bg-emerald-600 disabled:opacity-50 cursor-pointer"
                            >
                              <Send size={14} /> Kirim
                            </button>
                          </form>
                        ) : (
                          <p className="text-sm font-semibold text-sub">
                            {myHostAns
                              ? `Jawaban terkirim: "${String(myHostAns.selected_answer)}"`
                              : "Peserta sedang mengetikkan jawaban di perangkat masing-masing..."}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="mt-4 space-y-2.5">
                        {(currentQuestion.answers || []).map((ans, idx) => {
                          const letter = String.fromCharCode(65 + idx);
                          const distList =
                            state.current_question_stats?.distribution ||
                            state.distribution?.options ||
                            [];
                          const distItem = distList.find((o) => o.id === ans.id);
                          const count = distItem?.count || 0;
                          const pct = distItem?.percentage || 0;
                          const isReveal = status === "answer_reveal";
                          const isMulti = currentQuestion.question_type === "multiple_select";
                          const isCheckedMulti = isMulti && hostMultiIds.includes(ans.id);
                          const mySelList = myHostAns
                            ? Array.isArray(myHostAns.selected_answer)
                              ? myHostAns.selected_answer
                              : [myHostAns.selected_answer]
                            : [];
                          const isPickedByHost = mySelList.includes(ans.id);

                          const hostPickedCorrect = Boolean(
                            isHostGraded && isPickedByHost && myHostAns?.is_correct
                          );
                          const hostPickedWrong = Boolean(
                            isHostGraded && isPickedByHost && myHostAns && !myHostAns.is_correct
                          );
                          const hostDraftPicked = Boolean(
                            status === "question" && !isMulti && isPickedByHost
                          );

                          let rowStyle = canClickToAnswer
                            ? "border-border bg-surface hover:border-brand hover:bg-surface2/50 text-ink cursor-pointer active:scale-[0.99]"
                            : "border-border bg-surface text-ink cursor-default";
                          if (hostPickedCorrect) {
                            rowStyle =
                              "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-ink shadow-xs cursor-default";
                          } else if (hostPickedWrong) {
                            rowStyle =
                              "border-rose-400 bg-rose-50 dark:bg-rose-500/15 text-ink cursor-default";
                          } else if (hostDraftPicked) {
                            rowStyle =
                              "border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-ink shadow-xs ring-2 ring-sky-500/20 cursor-pointer";
                          } else if (isReveal) {
                            rowStyle =
                              "border-border/75 bg-surface text-ink/75 cursor-default";
                          } else if (isCheckedMulti) {
                            rowStyle =
                              "border-brand bg-brand/8 text-ink shadow-2xs cursor-pointer";
                          }

                          const handleOptionClick = () => {
                            if (!canClickToAnswer || hostAnswerBusy) return;
                            if (isMulti) {
                              playQuizSfx("click");
                              setHostMultiIds((prev) =>
                                prev.includes(ans.id)
                                  ? prev.filter((id) => id !== ans.id)
                                  : [...prev, ans.id]
                              );
                            } else {
                              handleHostSubmitAnswer(ans.id);
                            }
                          };

                          return (
                            <button
                              key={ans.id}
                              type="button"
                              disabled={!canClickToAnswer || hostAnswerBusy}
                              onClick={handleOptionClick}
                              data-testid={`host-option-${idx}`}
                              className={`relative w-full overflow-hidden rounded-2xl border-2 px-4 py-3.5 text-left transition-all duration-200 sm:px-5 sm:py-4 ${rowStyle}`}
                            >
                              {/* Neutral vote distribution bar on reveal (does not leak answer key) */}
                              {status === "answer_reveal" && pct > 0 && (
                                <div
                                  className="pointer-events-none absolute inset-y-0 left-0 bg-sky-500/14 transition-all duration-500"
                                  style={{ width: `${pct}%` }}
                                />
                              )}

                              <div className="relative z-10 flex items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3.5">
                                  <span
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                                      hostPickedCorrect
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : hostPickedWrong
                                        ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                        : hostDraftPicked
                                        ? "bg-sky-500 text-white"
                                        : isCheckedMulti
                                        ? "bg-brand text-white"
                                        : "bg-surface2 text-sub"
                                    }`}
                                  >
                                    {letter}
                                  </span>
                                  <span className="text-base font-bold leading-snug sm:text-lg">
                                    {ans.answer_text}
                                  </span>
                                </div>

                                <div className="flex shrink-0 items-center gap-2.5">
                                  {status === "answer_reveal" && (
                                    <span className="text-xs font-extrabold tabular-nums text-sub">
                                      {count} ({pct}%)
                                    </span>
                                  )}
                                  {hostPickedCorrect && (
                                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xs">
                                      <Check size={16} strokeWidth={3} />
                                    </span>
                                  )}
                                  {hostPickedWrong && (
                                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500 text-white shadow-xs">
                                      <X size={15} strokeWidth={3} />
                                    </span>
                                  )}
                                  {hostDraftPicked && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-500 px-2.5 py-0.5 text-[11px] font-bold text-white">
                                      <Check size={12} strokeWidth={3} /> Dipilih
                                    </span>
                                  )}
                                  {!isReveal && isCheckedMulti && (
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-white">
                                      <Check size={14} strokeWidth={3} />
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}

                        {currentQuestion.question_type === "multiple_select" &&
                          canClickToAnswer && (
                            <button
                              type="button"
                              disabled={hostMultiIds.length === 0 || hostAnswerBusy}
                              onClick={() => handleHostSubmitAnswer(hostMultiIds)}
                              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-5 text-sm font-extrabold text-white shadow-md hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                            >
                              <Check size={16} /> Kunci {hostMultiIds.length} Pilihan
                            </button>
                          )}
                      </div>
                    )}
                  </>
                );
              })()}

              {/* Answer key explanation intentionally hidden during live play */}

              {/* Paused banner inside card */}
              {status === "paused" && (
                <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
                  <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    Permainan dijeda — timer peserta dihentikan sementara.
                  </p>
                  <button
                    type="button"
                    onClick={() => runHostAction("resume", "lanjutkan")}
                    disabled={Boolean(actionBusy)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-white hover:bg-emerald-600 cursor-pointer"
                  >
                    <Play size={13} className="fill-current" /> Lanjutkan
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Tactile Controls (Reference Image 1 primary CTA + Host utilities) */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2">
              {status === "question" && (
                <button
                  type="button"
                  onClick={() => runHostAction("pause", "jeda")}
                  disabled={Boolean(actionBusy)}
                  className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white/15 px-4 text-xs font-bold text-white backdrop-blur-xs hover:bg-white/25 disabled:opacity-50 cursor-pointer"
                  data-testid="host-pause-btn"
                >
                  <Pause size={15} /> Jeda
                </button>
              )}
              {status === "paused" && (
                <button
                  type="button"
                  onClick={() => runHostAction("resume", "lanjutkan")}
                  disabled={Boolean(actionBusy)}
                  className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white/20 px-4 text-xs font-bold text-white backdrop-blur-xs hover:bg-white/30 disabled:opacity-50 cursor-pointer"
                  data-testid="host-resume-btn"
                >
                  <Play size={15} className="fill-current" /> Lanjutkan
                </button>
              )}
              <button
                type="button"
                onClick={() => runHostAction("skip", "lewati soal")}
                disabled={Boolean(actionBusy)}
                className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white/15 px-4 text-xs font-bold text-white backdrop-blur-xs hover:bg-white/25 disabled:opacity-50 cursor-pointer"
                data-testid="host-skip-btn"
              >
                <SkipForward size={15} /> Lewati
              </button>
            </div>

            {status === "question" ? (
              <div className="text-xs font-semibold text-sky-200/80 tabular-nums">
                Menunggu waktu habis ({remainingSec} dtk)...
              </div>
            ) : (
              <button
                type="button"
                onClick={() => runHostAction("next", "lanjut")}
                disabled={Boolean(actionBusy)}
                data-testid="host-next-btn"
                className="inline-flex h-14 min-w-[230px] items-center justify-center gap-2 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-500 px-6 text-sm font-extrabold text-white shadow-[0_10px_28px_rgba(16,185,129,0.4)] transition-all hover:from-emerald-300 hover:to-emerald-500 active:scale-[0.98] disabled:opacity-50 cursor-pointer tabular-nums"
              >
                {qNumber >= totalQ
                  ? revealSecLeft > 0
                    ? `Buka Podium (${revealSecLeft} dtk)`
                    : "Buka Podium Pemenang"
                  : revealSecLeft > 0
                  ? `Pertanyaan Berikutnya (${revealSecLeft} dtk)`
                  : "Pertanyaan Berikutnya"}
              </button>
            )}
          </div>
        </main>
      )}

      {/* ===================================================================== */}
      {/* PHASE 4: LIVE LEADERBOARD — 3D SUNBURST PODIUM (Reference Image 2)    */}
      {/* ===================================================================== */}
      {status === "leaderboard" && (
        <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 p-4 sm:p-6">
          {state.settings?.mode === "team" && teamRankings.length > 0 && (
            <div className="mx-auto inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 p-1 backdrop-blur-xs">
              <button
                type="button"
                onClick={() => setLeaderboardTab("individual")}
                className={`rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
                  leaderboardTab === "individual"
                    ? "bg-white text-[#0F1B4C]"
                    : "text-sky-100/80 hover:text-white"
                }`}
              >
                Individu
              </button>
              <button
                type="button"
                onClick={() => setLeaderboardTab("team")}
                className={`rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
                  leaderboardTab === "team" ? "bg-white text-[#0F1B4C]" : "text-sky-100/80 hover:text-white"
                }`}
              >
                Peringkat Tim
              </button>
            </div>
          )}

          {leaderboardTab === "team" && teamRankings.length > 0 ? (
            <div
              className="rounded-[32px] border border-sky-300/20 p-6 text-white shadow-2xl space-y-3 sm:p-8"
              style={{
                background:
                  "radial-gradient(ellipse at 50% 24%, #1C3378 0%, #122154 48%, #0B1538 100%)",
              }}
            >
              <div className="text-center">
                <h2 className="text-2xl font-black text-white">Peringkat Tim</h2>
                <p className="text-xs text-sky-200/80">
                  Setelah Pertanyaan {qNumber} dari {totalQ}
                </p>
              </div>
              <div className="mx-auto max-w-xl space-y-2.5 pt-2">
                {teamRankings.map((team) => (
                  <div
                    key={team.team_name}
                    className="flex items-center justify-between rounded-2xl border border-white/12 bg-white/[0.08] px-4 py-3.5 backdrop-blur-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/20 text-sm font-black text-amber-300 tabular-nums">
                        #{team.rank}
                      </span>
                      <div>
                        <p className="text-sm font-extrabold text-white">{team.team_name}</p>
                        <p className="text-xs text-sky-200/75">
                          {team.members_count} anggota · rata-rata{" "}
                          {team.average_score.toLocaleString("id-ID")} poin
                        </p>
                      </div>
                    </div>
                    <p className="text-lg font-black tabular-nums text-white">
                      {team.total_score.toLocaleString("id-ID")}
                    </p>
                  </div>
                ))}
              </div>
              <div className="pt-4 text-center">
                <button
                  type="button"
                  onClick={() => runHostAction("next", "pertanyaan berikutnya")}
                  disabled={Boolean(actionBusy)}
                  data-testid="host-next-question-btn"
                  className="inline-flex h-14 min-w-[230px] items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-6 text-sm font-extrabold text-white shadow-lg transition-all hover:bg-emerald-400 active:translate-y-0.5 active:border-b-0 cursor-pointer"
                >
                  {qNumber >= totalQ ? "Tampilkan Podium Akhir" : "Pertanyaan Berikutnya"}
                </button>
              </div>
            </div>
          ) : (
            <LeaderboardPodiumStage
              title="Leaderboard"
              subtitle={`Setelah Pertanyaan ${qNumber} dari ${totalQ} · ${state.quiz_title}`}
              entries={leaderboard}
              showAll={showAllLeaderboard}
              onToggleShowAll={() => setShowAllLeaderboard((v) => !v)}
              footer={
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => runHostAction("next", "pertanyaan berikutnya")}
                    disabled={Boolean(actionBusy)}
                    data-testid="host-next-question-btn"
                    className="inline-flex h-14 min-w-[240px] items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 px-6 text-sm font-extrabold text-white shadow-lg transition-all hover:bg-emerald-400 active:translate-y-0.5 active:border-b-0 disabled:opacity-50 cursor-pointer"
                  >
                    {qNumber >= totalQ ? "Tampilkan Podium Akhir" : "Pertanyaan Berikutnya"}
                  </button>
                </div>
              }
            />
          )}
        </main>
      )}

      {/* ===================================================================== */}
      {/* PHASE 5: FINAL WINNER PODIUM & SUMMARY (Reference Image 2 Celebratory) */}
      {/* ===================================================================== */}
      {status === "finished" && (
        <main
          className={`relative z-10 flex w-full flex-1 flex-col transition-all duration-500 ease-out ${
            compactHost ? "mx-auto max-w-4xl gap-5 p-4 sm:p-6" : "p-0"
          }`}
        >
          <LeaderboardPodiumStage
            fullscreen={!compactHost}
            title="Podium Pemenang"
            subtitle={`${state.quiz_title} · Kuis Selesai`}
            entries={leaderboard}
            celebrate
            showAll={showAllLeaderboard}
            onToggleShowAll={() => setShowAllLeaderboard((v) => !v)}
            footer={
              <div className="space-y-4">
                {state.summary && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-3.5 text-center backdrop-blur-xs">
                      <p className="text-[11px] font-semibold text-sky-200/80">Total Peserta</p>
                      <p className="mt-1 text-xl font-black tabular-nums text-white">
                        {state.summary.total_participants}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-3.5 text-center backdrop-blur-xs">
                      <p className="text-[11px] font-semibold text-sky-200/80">Akurasi Rata-rata</p>
                      <p className="mt-1 text-xl font-black tabular-nums text-emerald-300">
                        {state.summary.average_accuracy}%
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-3.5 text-center backdrop-blur-xs">
                      <p className="text-[11px] font-semibold text-sky-200/80">Soal Tersulit</p>
                      <p className="mt-1 truncate text-xs font-bold text-white">
                        {state.summary.hardest_question
                          ? `Q${state.summary.hardest_question.question_index + 1} (${state.summary.hardest_question.accuracy}%)`
                          : "-"}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-3.5 text-center backdrop-blur-xs">
                      <p className="text-[11px] font-semibold text-sky-200/80">Respon Tercepat</p>
                      <p className="mt-1 truncate text-xs font-bold text-white">
                        {state.summary.fastest_responder
                          ? `${state.summary.fastest_responder.display_name} (${(
                              state.summary.fastest_responder.average_response_time_ms / 1000
                            ).toFixed(1)}s)`
                          : "-"}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  {sharedBeranda ? (
                    <button
                      type="button"
                      onClick={() => {
                        stopQuizBgm();
                        if (document.fullscreenElement) {
                          document.exitFullscreen?.().catch(() => {});
                        }
                        navigate(`/w/${roomSlug}/beranda`);
                      }}
                      data-testid="host-open-beranda-btn"
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-emerald-500 px-6 text-xs font-extrabold text-white shadow-md hover:bg-emerald-400 cursor-pointer"
                    >
                      <Check size={15} /> Dibagikan · Lihat di Beranda
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleShareToBeranda}
                      disabled={sharingBeranda}
                      data-testid="host-share-beranda-btn"
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-rose-500 px-6 text-xs font-extrabold text-white shadow-md hover:bg-rose-600 disabled:opacity-60 cursor-pointer"
                    >
                      <Share2 size={15} />
                      {sharingBeranda ? "Membagikan..." : "Share ke Beranda"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleBack}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-6 text-xs font-bold text-white backdrop-blur-xs hover:bg-white/20 cursor-pointer"
                  >
                    <Trophy size={15} /> Kembali ke Daftar Kuis
                  </button>
                </div>
              </div>
            }
          />
        </main>
      )}

      {/* Live Bottom-Center Join Announcement Banner */}
      {isLobbyPhase && <JoinAnnouncementBanner notice={latestJoinNotice} />}

      {/* Celebratory / Playful Emoji Feedback Popup (Auto-dismisses after 2s) */}
      <AnswerFeedbackPopup feedback={answerFeedback} onClose={() => setAnswerFeedback(null)} />

      {/* Optional Start Confirmation Modal (Portaled outside stage bounds) */}
      {confirmStartOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-6 text-ink shadow-2xl space-y-4">
              <h3 className="text-base font-extrabold">Mulai Permainan Sekarang?</h3>
              <p className="text-xs text-sub leading-relaxed">
                Saat ini ada <strong className="text-ink">{participants.length} peserta</strong> di
                ruang tunggu. Pertanyaan pertama akan segera tampil di semua perangkat peserta.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmStartOpen(false)}
                  className="inline-flex h-10 items-center rounded-xl border border-border px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleStartGame}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-white hover:bg-emerald-600 cursor-pointer"
                >
                  <Play size={14} className="fill-current" /> Ya, Mulai
                </button>
              </div>
            </div>
          </div>,
          document.fullscreenElement || document.body
        )}
    </div>
  );
}
