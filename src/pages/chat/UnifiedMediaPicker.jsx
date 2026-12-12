import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Smile,
  Sticker as StickerIcon,
  Search,
  Clock,
  Star,
  Heart,
  Hand,
  Frown,
  Angry,
  Cake,
  Briefcase,
  Plus,
  Flame,
  Sparkles,
  X,
  Upload,
  ArrowLeft,
  Check,
  Type,
  Image as ImageIcon,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadFile } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { playSound } from "../../lib/sound";
import { fetchClientFallbackMedia } from "../../lib/mediaPickerFallback";

// Rich categorized emoji catalog with Indonesian + English search keywords
const EMOJI_CATEGORIES = [
  {
    id: "smileys",
    label: "Wajah & Ekspresi",
    icon: Smile,
    items: [
      ["😀", "senyum smile happy senang"],
      ["😄", "senyum ketawa grin happy"],
      ["😁", "nyengir grin"],
      ["😂", "ketawa ngakak laugh lol joy"],
      ["🤣", "ngakak rofl ketawa"],
      ["🥹", "terharu cute"],
      ["😊", "senyum malu blush happy"],
      ["😇", "malaikat angel baik"],
      ["🙂", "senyum tipis ok"],
      ["😉", "kedip wink"],
      ["😍", "cinta love heart eyes"],
      ["🥰", "sayang love hearts"],
      ["😘", "cium kiss love"],
      ["🤩", "kagum keren star"],
      ["😎", "keren cool kacamata"],
      ["🥳", "pesta ultah party"],
      ["😏", "smirk"],
      ["🤔", "mikir think bingung"],
      ["🫡", "siap hormat salute"],
      ["🤭", "malu oops"],
      ["🤫", "diam ssh rahasia"],
      ["😮", "kaget wow"],
      ["😱", "syok kaget panic"],
      ["😅", "keringat gugup haha"],
      ["😬", "canggung awkward"],
      ["😴", "tidur ngantuk sleep"],
      ["🥱", "menguap ngantuk yawn"],
      ["🤒", "sakit demam sick"],
      ["🤯", "pusing meledak mindblown"],
      ["😢", "sedih nangis sad cry"],
      ["😭", "nangis banget sob cry"],
      ["🥺", "mohon please sedih"],
      ["😞", "kecewa sad"],
      ["😤", "kesal kesel hmph"],
      ["😡", "marah angry kesal"],
      ["🤬", "marah banget rage"],
      ["💀", "tengkorak dead ngakak"],
      ["🤡", "badut clown"],
      ["👻", "hantu ghost"],
      ["🤖", "robot ai"],
    ],
  },
  {
    id: "gestures",
    label: "Gestur & Tangan",
    icon: Hand,
    items: [
      ["👋", "halo hai dadah wave hi hello"],
      ["🤚", "stop tunggu hand"],
      ["✋", "tangan hai stop"],
      ["👌", "oke sip mantap ok"],
      ["✌️", "damai peace victory"],
      ["🤞", "semoga luck fingers"],
      ["🤟", "love you rock"],
      ["🤙", "santuy call me"],
      ["👍", "jempol bagus ok sip setuju thumbs up"],
      ["👎", "tidak setuju thumbs down"],
      ["👏", "tepuk tangan selamat clap bravo"],
      ["🙌", "hore mantap yeay celebrate"],
      ["🫶", "cinta heart hands love"],
      ["🙏", "terima kasih makasih mohon maaf pray thanks"],
      ["🤝", "deal sepakat salam handshake"],
      ["💪", "semangat kuat otot strong"],
      ["✍️", "tulis catat write"],
      ["👀", "lihat pantau eyes"],
      ["🧠", "otak pintar ide brain"],
      ["🫂", "peluk hug"],
      ["💃", "joget tari dance"],
      ["🕺", "joget dance party"],
      ["🏃", "lari cepat otw run"],
      ["🙇", "maaf hormat bow"],
    ],
  },
  {
    id: "hearts",
    label: "Hati & Cinta",
    icon: Heart,
    items: [
      ["❤️", "hati cinta merah love red heart"],
      ["🩷", "hati pink love"],
      ["🧡", "hati oranye love"],
      ["💛", "hati kuning love"],
      ["💚", "hati hijau love"],
      ["💙", "hati biru love"],
      ["💜", "hati ungu love"],
      ["🖤", "hati hitam love"],
      ["🤍", "hati putih love"],
      ["❤️‍🔥", "cinta membara fire heart"],
      ["💖", "hati berkilau sparkling love"],
      ["💘", "panah cinta cupid"],
      ["💝", "hadiah cinta gift heart"],
      ["💕", "dua hati love"],
      ["💓", "berdebar love"],
      ["💔", "patah hati broken heart sedih"],
      ["🌹", "mawar bunga rose"],
      ["🌸", "sakura bunga flower"],
      ["💐", "buket bunga bouquet"],
      ["✨", "kilau keren sparkles"],
    ],
  },
  {
    id: "work",
    label: "Kerja & Aktivitas",
    icon: Briefcase,
    items: [
      ["🔥", "api semangat keren fire lit"],
      ["🚀", "roket launch gas cepat rocket"],
      ["💯", "seratus mantap sempurna 100"],
      ["✅", "centang selesai done check approved"],
      ["❌", "silang batal tolak no cancel"],
      ["⚠️", "peringatan warning hati-hati"],
      ["📌", "pin penting catatan"],
      ["📎", "lampiran klip clip"],
      ["📅", "kalender jadwal tanggal date"],
      ["⏰", "jam alarm deadline waktu"],
      ["💻", "laptop kerja coding"],
      ["📱", "hp telepon mobile"],
      ["📊", "grafik laporan chart data"],
      ["📈", "naik profit tumbuh growth"],
      ["💰", "uang cuan profit money"],
      ["💸", "bayar transfer uang"],
      ["📝", "catatan memo tulis"],
      ["📁", "folder berkas file"],
      ["💡", "ide lampu idea"],
      ["🎯", "target fokus goal"],
      ["📣", "pengumuman info megaphone"],
      ["🔔", "notifikasi pengingat bell"],
      ["🔒", "kunci aman lock"],
      ["🛠️", "perbaikan tools fix"],
    ],
  },
  {
    id: "party",
    label: "Pesta & Makanan",
    icon: Cake,
    items: [
      ["🎉", "selamat pesta confetti party tada"],
      ["🎊", "pesta perayaan confetti"],
      ["🎂", "kue ulang tahun ultah birthday cake"],
      ["🎈", "balon pesta balloon"],
      ["🎁", "kado hadiah gift"],
      ["🏆", "piala juara menang trophy"],
      ["🥇", "juara satu emas gold"],
      ["☕", "kopi ngopi coffee"],
      ["🧋", "boba minuman tea"],
      ["🍵", "teh hijau matcha tea"],
      ["🍜", "mie ramen makan food"],
      ["🍕", "pizza makan food"],
      ["🍔", "burger makan food"],
      ["🍟", "kentang goreng fries"],
      ["🍩", "donat snack"],
      ["🍰", "kue cake dessert"],
      ["🍽️", "makan siang lunch dinner"],
      ["🥂", "cheers selamat toast"],
      ["🎨", "desain seni art"],
      ["🎬", "video film action"],
      ["📸", "foto kamera photo"],
      ["🎵", "musik lagu music"],
      ["🌿", "daun segar alam nature"],
      ["⭐", "bintang favorit star"],
    ],
  },
];

const RECENT_EMOJIS_KEY = "asli_recent_emojis_v1";
const RECENT_STICKERS_KEY = "asli_recent_stickers_v1";
const FAVORITE_STICKERS_KEY = "asli_favorite_stickers_v1";
const STICKER_DRAFT_KEY = "circle_sticker_draft_v1";

function readJsonLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {}
  return fallback;
}

function writeJsonLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function isSafeMediaUrl(url) {
  const s = String(url || "").trim();
  if (!s) return false;
  if (s.startsWith("/api/files/") || s.startsWith("/uploads/") || s.startsWith("blob:")) return true;
  try {
    const u = new URL(s);
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

export function StickerTile({ s, size = 96, className = "" }) {
  if (!s) return null;
  const isGif = s.kind === "gif";
  const imgSrc = s.image_url && isSafeMediaUrl(s.image_url)
    ? s.image_url
    : s.file_id
    ? fileUrl(s.file_id)
    : null;

  if (imgSrc) {
    if (isGif) {
      return (
        <div className={`relative inline-block overflow-hidden rounded-2xl border border-border/60 bg-surface2 shadow-sm ${className}`}>
          <img
            src={imgSrc}
            alt={s.name || "GIF"}
            loading="lazy"
            decoding="async"
            className="block max-h-[210px] w-auto max-w-[240px] object-contain"
          />
          <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-white backdrop-blur-[2px]">
            GIF
          </span>
        </div>
      );
    }
    return (
      <img
        src={imgSrc}
        alt={s.name || "Sticker"}
        loading="lazy"
        decoding="async"
        style={{ width: size, height: size }}
        className={`object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.12)] ${className}`}
      />
    );
  }

  const isDarkBg =
    s?.bg === "#101522" ||
    s?.bg === "#1E1B4B" ||
    s?.bg === "#0F172A" ||
    String(s?.bg || "").includes("#101522") ||
    String(s?.bg || "").includes("#1E1B4B");

  return (
    <span
      className={`flex flex-col items-center justify-center rounded-3xl shadow-sm border border-black/5 select-none ${className}`}
      style={{ width: size, height: size, background: s?.bg || "#FFF0F2" }}
    >
      <span style={{ fontSize: size * 0.42, lineHeight: 1 }}>{s?.emoji || "✨"}</span>
      <span
        className={`mt-1 max-w-full truncate px-1.5 font-extrabold uppercase tracking-wide ${
          isDarkBg ? "text-white" : "text-[#20283B]"
        }`}
        style={{ fontSize: Math.max(9, size * 0.1) }}
      >
        {s?.name || "STICKER"}
      </span>
    </span>
  );
}

// Canvas helper to render a WhatsApp-style custom image sticker (with optional cutout shape, white outline, and meme text)
async function renderCustomImageStickerBlob({ imageUrl, shape, whiteBorder, caption, captionPos, captionColor }) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const S = 512;
      const canvas = document.createElement("canvas");
      canvas.width = S;
      canvas.height = S;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas tidak didukung"));

      ctx.clearRect(0, 0, S, S);

      const pad = whiteBorder ? 24 : 8;
      const inner = S - pad * 2;

      const drawShapePath = (inset) => {
        const x = inset;
        const y = inset;
        const w = S - inset * 2;
        const h = S - inset * 2;
        ctx.beginPath();
        if (shape === "circle") {
          ctx.arc(S / 2, S / 2, w / 2, 0, Math.PI * 2);
        } else if (shape === "rounded") {
          const r = 72;
          ctx.moveTo(x + r, y);
          ctx.lineTo(x + w - r, y);
          ctx.quadraticCurveTo(x + w, y, x + w, y + r);
          ctx.lineTo(x + w, y + h - r);
          ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
          ctx.lineTo(x + r, y + h);
          ctx.quadraticCurveTo(x, y + h, x, y + h - r);
          ctx.lineTo(x, y + r);
          ctx.quadraticCurveTo(x, y, x + r, y);
        } else {
          ctx.rect(x, y, w, h);
        }
        ctx.closePath();
      };

      // Optional crisp white sticker die-cut outline
      if (whiteBorder) {
        ctx.save();
        ctx.shadowColor = "rgba(15, 23, 42, 0.22)";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 4;
        drawShapePath(pad - 12);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.restore();
      }

      // Clip image to chosen sticker shape (cover fit)
      ctx.save();
      drawShapePath(pad);
      ctx.clip();

      const scale = Math.max(inner / img.width, inner / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (S - drawW) / 2;
      const dy = (S - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();

      // Optional bold WhatsApp meme caption with dark stroke
      const cleanCap = String(caption || "").trim();
      if (cleanCap) {
        ctx.save();
        const fontSize = cleanCap.length > 14 ? 44 : 54;
        ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.lineWidth = 12;
        ctx.strokeStyle = "#0F172A";
        ctx.fillStyle = captionColor || "#FFFFFF";
        const ty = captionPos === "top" ? pad + 56 : S - pad - 54;
        ctx.strokeText(cleanCap.toUpperCase(), S / 2, ty, inner - 24);
        ctx.fillText(cleanCap.toUpperCase(), S / 2, ty, inner - 24);
        ctx.restore();
      }

      canvas.toBlob(
        (blob) => {
          if (!blob) return reject(new Error("Gagal merender gambar stiker"));
          resolve(blob);
        },
        "image/png",
        0.95
      );
    };
    img.onerror = () => reject(new Error("Gagal memuat gambar"));
    img.src = imageUrl;
  });
}

export function StickerMaker({ onCreated, onClose }) {
  const { t: tr } = useApp();
  const initialDraft = readJsonLS(STICKER_DRAFT_KEY, null);
  const [tab, setTab] = useState(initialDraft?.tab || "image"); // "image" | "custom"
  const [name, setName] = useState(initialDraft?.name ?? "SIAP MANDAN");
  const [emoji, setEmoji] = useState(initialDraft?.emoji || "🫡");
  const [bg, setBg] = useState(initialDraft?.bg || "#E0F2FE");
  const [busy, setBusy] = useState(false);

  // Image Sticker Studio state
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewSrc, setPreviewSrc] = useState("");
  const [stickerTitle, setStickerTitle] = useState("");
  const [shape, setShape] = useState("rounded"); // "rounded" | "circle" | "square"
  const [whiteBorder, setWhiteBorder] = useState(true);
  const [caption, setCaption] = useState("");
  const [captionPos, setCaptionPos] = useState("bottom");
  const [captionColor, setCaptionColor] = useState("#FFFFFF");
  const fileRef = useRef(null);

  useEffect(() => {
    writeJsonLS(STICKER_DRAFT_KEY, { tab, name, emoji, bg });
  }, [tab, name, emoji, bg]);

  useEffect(() => {
    return () => {
      if (previewSrc && previewSrc.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(previewSrc);
        } catch {}
      }
    };
  }, [previewSrc]);

  const STICKER_COLORS = [
    "#E0F2FE",
    "#FEF3C7",
    "#DCFCE7",
    "#F3E8FF",
    "#FFEDD5",
    "#FEE2E2",
    "#E0E7FF",
    "#101522",
    "linear-gradient(135deg, #FF5364 0%, #FF8E53 100%)",
    "linear-gradient(135deg, #6366F1 0%, #EC4899 100%)",
  ];

  const EMOJI_LIST = [
    "🫡", "🔥", "👀", "✅", "✏️", "🚀", "🏎️", "👍", "🚨", "☕",
    "💯", "⏰", "🤝", "😭", "🎉", "💡", "⭐", "💪", "🎨", "🚢",
    "🐛", "😂", "❤️", "🙏", "🥳", "😎", "🤯", "💸",
  ];

  const handlePickImage = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error(tr("chat_sticker_err_img", "Pilih file gambar (PNG, JPG, WebP, atau GIF)"));
      return;
    }
    if (previewSrc && previewSrc.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(previewSrc);
      } catch {}
    }
    setSelectedFile(f);
    setPreviewSrc(URL.createObjectURL(f));
    setStickerTitle(f.name.replace(/\.[^.]+$/, "").slice(0, 24));
    e.target.value = "";
  };

  const handleSaveImageSticker = async () => {
    if (!selectedFile || !previewSrc) return;
    setBusy(true);
    try {
      const isAnimatedGif = selectedFile.type === "image/gif";
      const hasEdits = Boolean(caption.trim() || whiteBorder || shape !== "square");
      let fileToUpload = selectedFile;

      // Preserve animated GIFs when no static overlay is requested; otherwise render crisp 512px PNG sticker with shape/border/caption
      if (!isAnimatedGif || caption.trim()) {
        const blob = await renderCustomImageStickerBlob({
          imageUrl: previewSrc,
          shape,
          whiteBorder,
          caption,
          captionPos,
          captionColor,
        });
        fileToUpload = new File([blob], `${(stickerTitle || "sticker").replace(/[^a-z0-9_-]/gi, "_")}.png`, {
          type: "image/png",
        });
      }

      const up = await uploadFile(fileToUpload, { skipCompress: true });
      const { data } = await api.post("/stickers", {
        file_id: up.id,
        name: (caption.trim() || stickerTitle.trim() || "Custom Sticker").slice(0, 40),
        category: "Custom",
        pack_id: "pk_custom",
        animated: isAnimatedGif && !caption.trim(),
        kind: "sticker",
      });
      try {
        localStorage.removeItem(STICKER_DRAFT_KEY);
      } catch {}
      toast.success(tr("chat_sticker_img_ok", "Stiker kustom berhasil dibuat & disimpan!"));
      onCreated?.(data);
      onClose?.();
    } catch (er) {
      toast.error(errMsg(er, tr("chat_sticker_img_err", "Gagal membuat stiker gambar")));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCustomBadge = async () => {
    if (!name.trim()) return toast.error(tr("chat_sticker_err_text", "Ketik teks untuk stiker"));
    setBusy(true);
    try {
      const { data } = await api.post("/stickers", {
        name: name.trim().toUpperCase(),
        emoji,
        bg,
        category: "Custom",
        pack_id: "pk_custom",
        kind: "sticker",
      });
      try {
        localStorage.removeItem(STICKER_DRAFT_KEY);
      } catch {}
      toast.success(tr("chat_sticker_created_ok", "Stiker kustom berhasil dibuat & tersimpan!"));
      onCreated?.(data);
      onClose?.();
    } catch (e) {
      toast.error(errMsg(e, tr("chat_sticker_create_err", "Gagal membuat stiker")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-[410px] w-full animate-popover-enter" data-testid="sticker-maker-modal">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-sub hover:text-ink transition-colors cursor-pointer"
        >
          <ArrowLeft size={15} />
          <span>Kembali</span>
        </button>
        <h4 className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
          <Sparkles size={14} className="text-brand" />
          <span>{tr("chat_sticker_maker_title", "Bikin Stiker Sendiri")}</span>
        </h4>
        <div className="w-12" />
      </div>

      {/* Mode Tabs */}
      <div className="px-3 pt-2.5 shrink-0">
        <div className="flex rounded-xl bg-surface2 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab("image")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition-colors cursor-pointer ${
              tab === "image" ? "bg-surface text-brand shadow-xs" : "text-sub hover:text-ink"
            }`}
          >
            <ImageIcon size={13} />
            <span>Dari Foto / Gambar</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("custom")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition-colors cursor-pointer ${
              tab === "custom" ? "bg-surface text-brand shadow-xs" : "text-sub hover:text-ink"
            }`}
          >
            <Type size={13} />
            <span>Teks & Emoji</span>
          </button>
        </div>
      </div>

      {/* Scrollable Studio Body */}
      <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5">
        {tab === "image" ? (
          <>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={handlePickImage} />
            {!previewSrc ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-surface2/35 px-4 py-8 text-center">
                <div className="mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                  <Upload size={22} />
                </div>
                <p className="text-xs font-bold text-ink">Buat Stiker dari Foto atau GIF</p>
                <p className="mt-1 text-[11px] text-sub max-w-[240px]">
                  Bisa atur bentuk potongan, garis tepi putih khas WhatsApp, dan tambah teks meme!
                </p>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="btn-accent mt-3.5 inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold cursor-pointer"
                  data-testid="upload-image-sticker-btn"
                >
                  <Upload size={13} />
                  <span>Pilih Gambar</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Interactive Live Sticker Canvas Preview */}
                <div className="relative flex items-center justify-center rounded-2xl border border-border bg-[radial-gradient(circle,#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(circle,#334155_1px,transparent_1px)] [background-size:12px_12px] py-3.5">
                  <div
                    className={`relative h-28 w-28 overflow-hidden transition-all duration-150 ${
                      shape === "circle"
                        ? "rounded-full"
                        : shape === "rounded"
                        ? "rounded-2xl"
                        : "rounded-sm"
                    } ${whiteBorder ? "ring-[4px] ring-white shadow-lg" : "shadow-md"}`}
                  >
                    <img src={previewSrc} alt="Preview" className="h-full w-full object-cover" />
                    {caption.trim() && (
                      <div
                        className={`pointer-events-none absolute inset-x-1 text-center text-[12px] font-black uppercase leading-tight tracking-wide ${
                          captionPos === "top" ? "top-1.5" : "bottom-1.5"
                        }`}
                        style={{
                          color: captionColor,
                          textShadow:
                            "-1.5px -1.5px 0 #0f172a, 1.5px -1.5px 0 #0f172a, -1.5px 1.5px 0 #0f172a, 1.5px 1.5px 0 #0f172a",
                        }}
                      >
                        {caption}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="absolute right-2 top-2 rounded-lg border border-border bg-surface/90 px-2 py-1 text-[10px] font-bold text-sub hover:text-ink shadow-xs cursor-pointer"
                  >
                    Ganti
                  </button>
                </div>

                {/* Shape & White Border Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-xl bg-surface2 p-1 text-[11px] font-bold">
                    {[
                      { id: "rounded", label: "Rounded" },
                      { id: "circle", label: "Bulat" },
                      { id: "square", label: "Kotak" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setShape(opt.id)}
                        className={`rounded-lg px-2 py-1 transition-colors cursor-pointer ${
                          shape === opt.id ? "bg-surface text-brand shadow-xs" : "text-sub hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setWhiteBorder((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                      whiteBorder
                        ? "border-brand bg-brand/10 text-brand"
                        : "border-border bg-surface text-sub"
                    }`}
                  >
                    {whiteBorder && <Check size={12} />}
                    <span>Outline Putih</span>
                  </button>
                </div>

                {/* Optional Meme Caption Overlay */}
                <div className="grid grid-cols-1 gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      maxLength={22}
                      placeholder="Teks meme di stiker (opsional, mis. GASKEUN!)"
                      className="h-8 flex-1 rounded-xl border border-border bg-surface px-2.5 text-xs font-semibold text-ink outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={() => setCaptionPos((p) => (p === "bottom" ? "top" : "bottom"))}
                      className="h-8 shrink-0 rounded-xl border border-border bg-surface px-2 text-[10px] font-bold text-sub hover:text-ink cursor-pointer"
                      title="Posisi Teks"
                    >
                      {captionPos === "bottom" ? "Bawah" : "Atas"}
                    </button>
                  </div>
                  {caption.trim() && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-sub">Warna Teks:</span>
                      {["#FFFFFF", "#FDE047", "#FF5364", "#38BDF8", "#4ADE80"].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCaptionColor(c)}
                          className={`h-4 w-4 rounded-full border border-border cursor-pointer transition-transform ${
                            captionColor === c ? "scale-125 ring-2 ring-brand" : ""
                          }`}
                          style={{ background: c }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveImageSticker}
                  className="btn-accent w-full h-9 rounded-xl text-xs font-bold shadow-xs disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  data-testid="save-image-sticker-btn"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  <span>{busy ? "Menyimpan Stiker..." : "Simpan & Kirim Stiker"}</span>
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-col items-center justify-center p-2.5 rounded-2xl border border-border bg-surface2/40">
              <StickerTile s={{ name: name || "TEKS STIKER", emoji, bg }} size={88} />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-sub mb-1">
                {tr("chat_sticker_text_label", "Teks Stiker:")}
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr("chat_sticker_text_ph", "mis. SIAP MANDAN, REVISI, APPROVED")}
                maxLength={20}
                className="h-8 w-full rounded-xl border border-border bg-surface px-2.5 text-xs outline-none focus:border-brand font-semibold"
                data-testid="sticker-name-input"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-sub mb-1">
                {tr("chat_sticker_emoji_label", "Ikon Emoji:")}
              </label>
              <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto p-1 border border-border rounded-xl bg-surface">
                {EMOJI_LIST.map((em) => (
                  <button
                    type="button"
                    key={em}
                    onClick={() => setEmoji(em)}
                    className={`h-7 w-7 rounded-lg text-base transition-transform hover:scale-110 cursor-pointer ${
                      emoji === em ? "bg-brand/15 border border-brand" : "hover:bg-surface2"
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-sub mb-1">
                {tr("chat_sticker_bg_label", "Warna Background:")}
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {STICKER_COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => setBg(c)}
                    className={`h-6 w-6 rounded-full border border-border transition-transform cursor-pointer ${
                      bg === c ? "ring-2 ring-brand ring-offset-1 scale-110" : ""
                    }`}
                    style={{ background: c }}
                    aria-label={`${tr("chat_sticker_color_aria", "Warna")} ${c}`}
                  />
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={busy || !name.trim()}
              onClick={handleCreateCustomBadge}
              className="btn-accent w-full h-9 rounded-xl text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
              data-testid="save-custom-sticker-btn"
            >
              {busy ? tr("chat_sticker_saving", "Menyimpan...") : tr("chat_sticker_save_btn", "Simpan & Kirim Stiker")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Client-side session caches so reopening the WhatsApp-style picker is instant
let WORKSPACE_STICKERS_CACHE = readJsonLS("circle_stickers_cache", null);
const ONLINE_MEDIA_MEM_CACHE = new Map();

const STICKER_TABS = [
  { id: "recent", label: "Terbaru", icon: Clock },
  { id: "favorites", label: "Favorit", icon: Star },
  { id: "trending", label: "Populer", icon: Flame },
  { id: "love", label: "Cinta", icon: Heart },
  { id: "greetings", label: "Sapa", icon: Hand },
  { id: "happy", label: "Bahagia", icon: Smile },
  { id: "sad", label: "Sedih", icon: Frown },
  { id: "angry", label: "Marah", icon: Angry },
  { id: "party", label: "Pesta", icon: Cake },
  { id: "workspace", label: "Stiker Saya & Tim", icon: Briefcase },
];

const GIF_TABS = [
  { id: "trending", label: "Populer", icon: Flame },
  { id: "greetings", label: "Sapa", icon: Hand },
  { id: "happy", label: "Lucu", icon: Smile },
  { id: "love", label: "Cinta", icon: Heart },
  { id: "sad", label: "Sedih", icon: Frown },
  { id: "angry", label: "Marah", icon: Angry },
  { id: "party", label: "Pesta", icon: Cake },
  { id: "work", label: "Reaksi", icon: Briefcase },
];

// Memoized lightweight sticker grid tile:
// Uses tiny static vector preview for Noto stickers at rest (~2KB) and animates smoothly on hover,
// keeping memory & CPU usage minimal even across large sticker catalogs.
const OnlineStickerGridTile = memo(function OnlineStickerGridTile({
  item,
  isFav,
  onSelect,
  onToggleFavorite,
}) {
  const [hovered, setHovered] = useState(false);
  const previewSrc = item.preview_url || item.image_url;
  const activeSrc = hovered && item.source === "noto" && item.image_url ? item.image_url : previewSrc;

  return (
    <div
      className="group relative"
      style={{ contain: "layout style paint" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={() => onSelect(item)}
        title={item.name}
        className="flex h-[68px] w-full items-center justify-center rounded-xl p-1.5 transition-transform duration-150 hover:scale-110 hover:bg-surface2/70 cursor-pointer"
      >
        <img
          src={activeSrc}
          alt={item.name}
          loading="lazy"
          decoding="async"
          width={56}
          height={56}
          className="h-14 w-14 object-contain drop-shadow-[0_1px_3px_rgba(0,0,0,0.1)]"
        />
      </button>
      <button
        type="button"
        onClick={(e) => onToggleFavorite(e, item)}
        className={`absolute right-0.5 top-0.5 h-4 w-4 items-center justify-center rounded-full shadow transition-opacity cursor-pointer ${
          isFav
            ? "flex bg-amber-400 text-white"
            : "hidden group-hover:flex bg-surface/90 text-sub hover:text-amber-500 border border-border"
        }`}
        title={isFav ? "Hapus dari favorit" : "Simpan ke favorit"}
      >
        <Star size={9} className={isFav ? "fill-current" : ""} />
      </button>
    </div>
  );
});

const OnlineGifGridTile = memo(function OnlineGifGridTile({ item, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect({ ...item, kind: "gif" })}
      title={item.name}
      style={{ contain: "layout style paint" }}
      className="group relative flex h-24 w-full items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-surface2/70 p-1 transition-transform duration-150 hover:scale-[1.03] hover:border-brand/50 hover:shadow-md cursor-pointer"
    >
      <img
        src={item.preview_url || item.image_url}
        alt={item.name}
        loading="lazy"
        decoding="async"
        className="max-h-full max-w-full object-contain rounded-lg"
      />
      <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/60 px-1 py-0.5 text-[8px] font-extrabold text-white opacity-80">
        GIF
      </span>
    </button>
  );
});

export default function UnifiedMediaPicker({
  initialMode = "emoji", // "emoji" | "gif" | "sticker"
  onPickEmoji,
  onPickSticker,
  onClose,
}) {
  const { subscribe, t: tr } = useApp();
  const [mode, setMode] = useState(initialMode);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [makerOpen, setMakerOpen] = useState(false);

  // Category states per mode
  const [emojiCat, setEmojiCat] = useState("smileys");
  const [stickerCat, setStickerCat] = useState("greetings");
  const [gifCat, setGifCat] = useState("trending");

  // Local recent & favorites
  const [recentEmojis, setRecentEmojis] = useState(() => readJsonLS(RECENT_EMOJIS_KEY, []));
  const [recentStickers, setRecentStickers] = useState(() => readJsonLS(RECENT_STICKERS_KEY, []));
  const [favoriteStickers, setFavoriteStickers] = useState(() => readJsonLS(FAVORITE_STICKERS_KEY, []));

  // Workspace custom stickers
  const [workspaceData, setWorkspaceData] = useState(WORKSPACE_STICKERS_CACHE);

  // Online API stickers & GIFs
  const [onlineItems, setOnlineItems] = useState([]);
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const fetchSeqRef = useRef(0);

  // Debounce search query for live API calls
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 260);
    return () => clearTimeout(t);
  }, [search]);

  // Reset search & pagination when switching bottom mode
  const handleSwitchMode = (nextMode) => {
    playSound("pop");
    setMode(nextMode);
    setSearch("");
    setDebouncedSearch("");
    setPage(1);
  };

  // Load workspace & custom stickers
  const loadWorkspaceStickers = useCallback(() => {
    api
      .get("/stickers")
      .then((r) => {
        setWorkspaceData(r.data);
        WORKSPACE_STICKERS_CACHE = r.data;
        writeJsonLS("circle_stickers_cache", r.data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadWorkspaceStickers();
    return subscribe?.((e) => {
      if (e?.type === "stickers:changed") loadWorkspaceStickers();
    });
  }, [subscribe, loadWorkspaceStickers]);

  // Fetch online stickers / GIFs from server proxy
  useEffect(() => {
    if (mode === "emoji") return;
    if (mode === "sticker" && !debouncedSearch && ["recent", "favorites", "workspace"].includes(stickerCat)) {
      return;
    }

    const endpoint = mode === "gif" ? "/media-picker/gifs" : "/media-picker/stickers";
    const activeCat = mode === "gif" ? gifCat : stickerCat;
    const reqLimit = mode === "gif" ? 15 : 20;
    const cacheKey = `${endpoint}|${activeCat}|${debouncedSearch.toLowerCase()}|p1`;
    const cached = ONLINE_MEDIA_MEM_CACHE.get(cacheKey);
    if (cached && cached.length > 0) {
      setOnlineItems(cached);
      setLoadingOnline(false);
      setPage(1);
      return;
    }

    const seq = ++fetchSeqRef.current;
    setLoadingOnline(true);
    setPage(1);

    (async () => {
      let items = [];
      try {
        const r = await api.get(endpoint, {
          params: {
            q: debouncedSearch || undefined,
            category: activeCat,
            page: 1,
            limit: reqLimit,
          },
          noCache: true,
        });
        items = Array.isArray(r.data?.items) ? r.data.items : [];
      } catch {
        items = [];
      }

      // Deployed resilience: if server proxy failed or cloud IP was blocked/empty,
      // seamlessly fall back to browser-direct 7TV + built-in Google Noto Animated catalog
      const hasExternalGif = mode === "gif" && items.some((x) => x?.source !== "noto");
      if (items.length < 4 || (mode === "gif" && !hasExternalGif)) {
        try {
          const fallbackItems = await fetchClientFallbackMedia({
            q: debouncedSearch,
            category: activeCat,
            kind: mode === "gif" ? "gif" : "sticker",
            page: 1,
            limit: reqLimit,
          });
          if (fallbackItems.length > 0) {
            const seen = new Set(items.map((x) => x.image_url || x.id));
            items = [...items, ...fallbackItems.filter((x) => !seen.has(x.image_url || x.id))].slice(0, reqLimit);
          }
        } catch {
          // keep whatever we already have
        }
      }

      if (fetchSeqRef.current !== seq) return;
      if (items.length > 0) {
        ONLINE_MEDIA_MEM_CACHE.set(cacheKey, items);
      }
      setOnlineItems(items);
      setLoadingOnline(false);
    })();
  }, [mode, stickerCat, gifCat, debouncedSearch]);

  const handleLoadMore = async () => {
    if (loadingMore || mode === "emoji") return;
    const nextPage = page + 1;
    const endpoint = mode === "gif" ? "/media-picker/gifs" : "/media-picker/stickers";
    const activeCat = mode === "gif" ? gifCat : stickerCat;
    const reqLimit = mode === "gif" ? 15 : 20;
    setLoadingMore(true);
    try {
      let more = [];
      try {
        const r = await api.get(endpoint, {
          params: {
            q: debouncedSearch || undefined,
            category: activeCat,
            page: nextPage,
            limit: reqLimit,
          },
          noCache: true,
        });
        more = Array.isArray(r.data?.items) ? r.data.items : [];
      } catch {
        more = [];
      }
      if (more.length === 0) {
        more = await fetchClientFallbackMedia({
          q: debouncedSearch,
          category: activeCat,
          kind: mode === "gif" ? "gif" : "sticker",
          page: nextPage,
          limit: reqLimit,
        });
      }
      if (more.length > 0) {
        setOnlineItems((prev) => {
          const seen = new Set(prev.map((x) => x.image_url || x.id));
          return [...prev, ...more.filter((x) => !seen.has(x.image_url || x.id))];
        });
        setPage(nextPage);
      }
    } catch {
      // silent
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSelectEmoji = (ch) => {
    playSound("pop");
    setRecentEmojis((prev) => {
      const next = [ch, ...prev.filter((x) => x !== ch)].slice(0, 24);
      writeJsonLS(RECENT_EMOJIS_KEY, next);
      return next;
    });
    onPickEmoji?.(ch);
  };

  const handleSelectStickerOrGif = useCallback(
    (item) => {
      playSound("pop");
      const normalized = {
        id: item.id,
        name: item.name || (item.kind === "gif" ? "GIF" : "Sticker"),
        emoji: item.emoji,
        bg: item.bg,
        file_id: item.file_id || null,
        image_url: item.image_url || null,
        preview_url: item.preview_url || item.image_url || null,
        animated: Boolean(item.animated),
        kind: item.kind === "gif" || mode === "gif" ? "gif" : "sticker",
        source: item.source || (item.file_id ? "custom" : "workspace"),
        category: item.category || "Custom",
      };

      if (normalized.kind === "sticker") {
        setRecentStickers((prev) => {
          const next = [normalized, ...prev.filter((x) => x.id !== normalized.id)].slice(0, 25);
          writeJsonLS(RECENT_STICKERS_KEY, next);
          return next;
        });
      }

      onPickSticker?.(normalized);
    },
    [mode, onPickSticker]
  );

  const toggleFavoriteSticker = useCallback((e, item) => {
    e.stopPropagation();
    playSound("pop");
    setFavoriteStickers((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      const next = exists
        ? prev.filter((x) => x.id !== item.id)
        : [
            {
              id: item.id,
              name: item.name || "Sticker",
              emoji: item.emoji,
              bg: item.bg,
              file_id: item.file_id || null,
              image_url: item.image_url || null,
              preview_url: item.preview_url || item.image_url || null,
              animated: Boolean(item.animated),
              kind: "sticker",
              source: item.source || "online",
            },
            ...prev,
          ].slice(0, 40);
      writeJsonLS(FAVORITE_STICKERS_KEY, next);
      toast.success(exists ? "Dihapus dari favorit" : "Ditambahkan ke stiker favorit");
      return next;
    });
  }, []);

  const handleDeleteCustomSticker = async (e, stkId) => {
    e.stopPropagation();
    try {
      await api.delete(`/stickers/${stkId}`);
      setWorkspaceData((prev) => {
        if (!prev) return prev;
        const next = { ...prev, stickers: (prev.stickers || []).filter((s) => s.id !== stkId) };
        WORKSPACE_STICKERS_CACHE = next;
        writeJsonLS("circle_stickers_cache", next);
        return next;
      });
      setRecentStickers((prev) => {
        const next = prev.filter((s) => s.id !== stkId);
        writeJsonLS(RECENT_STICKERS_KEY, next);
        return next;
      });
      setFavoriteStickers((prev) => {
        const next = prev.filter((s) => s.id !== stkId);
        writeJsonLS(FAVORITE_STICKERS_KEY, next);
        return next;
      });
      toast.success(tr("chat_sticker_deleted_ok", "Stiker dihapus"));
      loadWorkspaceStickers();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  // Filtered Emojis
  const displayedEmojis = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      const out = [];
      const seen = new Set();
      for (const cat of EMOJI_CATEGORIES) {
        for (const [ch, kw] of cat.items) {
          if (!seen.has(ch) && (kw.includes(q) || ch === q)) {
            seen.add(ch);
            out.push(ch);
          }
        }
      }
      return out;
    }
    if (emojiCat === "recent") return recentEmojis;
    const found = EMOJI_CATEGORIES.find((c) => c.id === emojiCat) || EMOJI_CATEGORIES[0];
    return found.items.map((x) => x[0]);
  }, [search, emojiCat, recentEmojis]);

  // Filtered workspace/custom stickers (shown in workspace tab or merged on search)
  const matchingWorkspaceStickers = useMemo(() => {
    const all = workspaceData?.stickers || [];
    const q = debouncedSearch.toLowerCase();
    if (!q) return all;
    return all.filter(
      (s) =>
        String(s.name || "").toLowerCase().includes(q) ||
        String(s.category || "").toLowerCase().includes(q)
    );
  }, [workspaceData, debouncedSearch]);

  const favIdSet = useMemo(() => new Set(favoriteStickers.map((x) => x.id)), [favoriteStickers]);

  if (makerOpen) {
    return (
      <div className="w-full sm:w-[436px]">
        <StickerMaker
          onCreated={(stk) => {
            setMakerOpen(false);
            if (stk) {
              setWorkspaceData((prev) => {
                const base = prev || { packs: [], stickers: [] };
                const next = {
                  ...base,
                  stickers: [stk, ...(base.stickers || []).filter((x) => x.id !== stk.id)],
                };
                WORKSPACE_STICKERS_CACHE = next;
                writeJsonLS("circle_stickers_cache", next);
                return next;
              });
              setMode("sticker");
              setStickerCat("workspace");
              loadWorkspaceStickers();
              handleSelectStickerOrGif(stk);
            }
          }}
          onClose={() => setMakerOpen(false)}
        />
      </div>
    );
  }

  return (
    <div
      className="flex h-[440px] w-full sm:w-[436px] flex-col overflow-hidden bg-surface select-none"
      data-testid="unified-media-picker"
    >
      {/* 1. TOP CATEGORY ICON BAR (WhatsApp style — spacious with dedicated + slot) */}
      <div className="flex items-center border-b border-border/80 pl-2.5 pr-2 pt-1.5 shrink-0">
        {mode === "emoji" && (
          <div className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
            {[
              { id: "recent", label: "Terbaru", icon: Clock },
              ...EMOJI_CATEGORIES.map((c) => ({ id: c.id, label: c.label, icon: c.icon })),
            ].map((item) => {
              const Icon = item.icon;
              const active = !search && emojiCat === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setEmojiCat(item.id);
                  }}
                  title={item.label}
                  className={`relative flex h-9 flex-1 min-w-[38px] items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    active ? "text-brand" : "text-sub hover:text-ink hover:bg-surface2/60"
                  }`}
                >
                  <Icon size={17} />
                  {active && (
                    <span className="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] rounded-full bg-brand" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {mode === "gif" && (
          <div className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
            {GIF_TABS.map((item) => {
              const Icon = item.icon;
              const active = !search && gifCat === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setDebouncedSearch("");
                    setGifCat(item.id);
                  }}
                  title={item.label}
                  className={`relative flex h-9 flex-1 min-w-[38px] items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    active ? "text-brand" : "text-sub hover:text-ink hover:bg-surface2/60"
                  }`}
                >
                  <Icon size={17} />
                  {active && (
                    <span className="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] rounded-full bg-brand" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {mode === "sticker" && (
          <>
            <div className="flex flex-1 min-w-0 items-center gap-0.5 overflow-x-auto no-scrollbar pr-1.5">
              {STICKER_TABS.map((item) => {
                const Icon = item.icon;
                const active = !search && stickerCat === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setDebouncedSearch("");
                      setStickerCat(item.id);
                    }}
                    title={item.label}
                    className={`relative flex h-9 min-w-[34px] flex-1 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                      active ? "text-brand" : "text-sub hover:text-ink hover:bg-surface2/60"
                    }`}
                  >
                    <Icon size={16} />
                    {active && (
                      <span className="absolute bottom-0 left-1.5 right-1.5 h-[2.5px] rounded-full bg-brand" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex shrink-0 items-center border-l border-border/70 pl-2.5 pr-1 pb-1">
              <button
                type="button"
                onClick={() => setMakerOpen(true)}
                title="Bikin Stiker Sendiri"
                data-testid="sticker-create-btn"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/12 text-brand hover:bg-brand/22 active:scale-95 transition-all cursor-pointer"
              >
                <Plus size={16} />
              </button>
            </div>
          </>
        )}
      </div>

      {/* 2. SEARCH BAR */}
      <div className="px-2.5 pt-2 pb-1.5 shrink-0">
        <div className="flex items-center gap-2 rounded-full border border-border bg-surface2/80 px-3 py-1 transition-colors focus-within:border-brand focus-within:bg-surface">
          <Search size={14} className="text-sub shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              mode === "emoji"
                ? "Cari emoji (mis. ketawa, kopi, semangat)..."
                : mode === "gif"
                ? "Cari GIF reaksi (mis. halo, ngakak, party)..."
                : "Cari stiker animasi & kustom..."
            }
            className="h-7 flex-1 bg-transparent text-xs font-medium text-ink placeholder:text-sub outline-none"
            data-testid="media-picker-search-input"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setDebouncedSearch("");
              }}
              className="text-sub hover:text-ink cursor-pointer"
              aria-label="Hapus pencarian"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* 3. MAIN SCROLLABLE BODY */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-2 scroll-thin">
        {/* === EMOJI MODE === */}
        {mode === "emoji" && (
          <div data-testid="emoji-picker">
            {displayedEmojis.length === 0 ? (
              <div className="py-12 text-center text-xs text-sub">
                {emojiCat === "recent" && !search
                  ? "Belum ada emoji yang baru dipakai."
                  : "Emoji tidak ditemukan."}
              </div>
            ) : (
              <div className="grid grid-cols-8 gap-1 pt-0.5">
                {displayedEmojis.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => handleSelectEmoji(ch)}
                    className="flex h-9 w-full items-center justify-center rounded-xl text-[21px] transition-transform duration-100 hover:scale-125 hover:bg-surface2 active:scale-95 cursor-pointer"
                  >
                    {ch}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* === GIF MODE === */}
        {mode === "gif" && (
          <div data-testid="gif-picker">
            {loadingOnline ? (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="h-24 rounded-xl bg-surface2 animate-pulse" />
                ))}
              </div>
            ) : onlineItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-sub">
                Tidak ada GIF untuk kata kunci tersebut. Coba kata lain seperti &ldquo;halo&rdquo;, &ldquo;ketawa&rdquo;, atau &ldquo;party&rdquo;.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {onlineItems.map((item) => (
                    <OnlineGifGridTile
                      key={item.id}
                      item={item}
                      onSelect={handleSelectStickerOrGif}
                    />
                  ))}
                </div>
                {onlineItems.length >= 12 && (
                  <div className="mt-2.5 flex justify-center">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={handleLoadMore}
                      className="rounded-full border border-border bg-surface2 px-3.5 py-1 text-[11px] font-bold text-sub hover:text-ink transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {loadingMore ? "Memuat..." : "Muat lebih banyak GIF"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* === STICKER MODE === */}
        {mode === "sticker" && (
          <div data-testid="sticker-picker">
            {/* Local tabs: Recent / Favorites / Workspace & Custom */}
            {!debouncedSearch && stickerCat === "recent" && (
              recentStickers.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs font-semibold text-sub">Belum ada stiker terbaru.</p>
                  <button
                    type="button"
                    onClick={() => setStickerCat("greetings")}
                    className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/20 cursor-pointer"
                  >
                    <Sparkles size={13} /> Jelajahi Stiker Animasi
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-5 gap-1.5 pt-1">
                  {recentStickers.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectStickerOrGif(s)}
                      title={s.name}
                      className="flex h-16 w-full items-center justify-center rounded-xl p-1 transition-transform duration-150 hover:scale-110 hover:bg-surface2/70 cursor-pointer"
                    >
                      <StickerTile s={s} size={56} />
                    </button>
                  ))}
                </div>
              )
            )}

            {!debouncedSearch && stickerCat === "favorites" && (
              favoriteStickers.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <p className="text-xs font-semibold text-sub">Belum ada stiker favorit.</p>
                  <p className="text-[11px] text-sub">Arahkan kursor ke stiker lalu klik ikon ★ untuk menyimpan.</p>
                </div>
              ) : (
                <div className="grid grid-cols-5 gap-1.5 pt-1">
                  {favoriteStickers.map((s) => (
                    <div key={s.id} className="group relative">
                      <button
                        type="button"
                        onClick={() => handleSelectStickerOrGif(s)}
                        title={s.name}
                        className="flex h-16 w-full items-center justify-center rounded-xl p-1 transition-transform duration-150 hover:scale-110 hover:bg-surface2/70 cursor-pointer"
                      >
                        <StickerTile s={s} size={56} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => toggleFavoriteSticker(e, s)}
                        className="absolute -right-0.5 -top-0.5 hidden h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-white shadow group-hover:flex cursor-pointer"
                        title="Hapus dari favorit"
                      >
                        <Star size={9} className="fill-current" />
                      </button>
                    </div>
                  ))}
                </div>
              )
            )}

            {!debouncedSearch && stickerCat === "workspace" && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-sub">Stiker Kustom & Tim</span>
                  <button
                    type="button"
                    onClick={() => setMakerOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-brand/20 transition-colors cursor-pointer"
                  >
                    <Plus size={12} /> Bikin Stiker
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {/* Quick Create Tile */}
                  <button
                    type="button"
                    onClick={() => setMakerOpen(true)}
                    className="flex h-16 w-full flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-brand/40 bg-brand/5 text-brand transition-colors hover:bg-brand/10 cursor-pointer"
                    title="Bikin stiker kustom baru"
                  >
                    <Plus size={18} />
                    <span className="text-[9px] font-extrabold">Bikin</span>
                  </button>
                  {matchingWorkspaceStickers.map((s) => (
                    <div key={s.id} className="group relative">
                      <button
                        type="button"
                        onClick={() => handleSelectStickerOrGif(s)}
                        title={s.name}
                        className="flex h-16 w-full items-center justify-center rounded-xl p-1 transition-transform duration-150 hover:scale-110 hover:bg-surface2/70 cursor-pointer"
                        data-testid={`sticker-${s.id}`}
                      >
                        <StickerTile s={s} size={56} />
                      </button>
                      {(s.category === "Custom" || s.category === "Kustom") && (
                        <button
                          type="button"
                          onClick={(e) => handleDeleteCustomSticker(e, s.id)}
                          className="absolute -right-0.5 -top-0.5 hidden h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-white shadow group-hover:flex cursor-pointer"
                          title="Hapus stiker kustom"
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Online Live Animated Stickers (or live search combining custom + online) */}
            {(debouncedSearch || !["recent", "favorites", "workspace"].includes(stickerCat)) && (
              <>
                {loadingOnline ? (
                  <div className="grid grid-cols-5 gap-2 pt-1">
                    {Array.from({ length: 15 }).map((_, idx) => (
                      <div key={idx} className="h-16 rounded-xl bg-surface2 animate-pulse" />
                    ))}
                  </div>
                ) : (
                  <>
                    {debouncedSearch && matchingWorkspaceStickers.length > 0 && (
                      <div className="mb-2">
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-sub">
                          Stiker Kustom & Tim
                        </p>
                        <div className="grid grid-cols-5 gap-1.5">
                          {matchingWorkspaceStickers.slice(0, 10).map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => handleSelectStickerOrGif(s)}
                              title={s.name}
                              className="flex h-16 w-full items-center justify-center rounded-xl p-1 transition-transform duration-150 hover:scale-110 hover:bg-surface2/70 cursor-pointer"
                            >
                              <StickerTile s={s} size={56} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {onlineItems.length === 0 && (!debouncedSearch || matchingWorkspaceStickers.length === 0) ? (
                      <div className="py-10 text-center space-y-2">
                        <p className="text-xs font-semibold text-sub">Stiker tidak ditemukan.</p>
                        <button
                          type="button"
                          onClick={() => setMakerOpen(true)}
                          className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/20 cursor-pointer"
                        >
                          <Plus size={13} /> Bikin Stiker Sendiri
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-5 gap-2 pt-1">
                          {onlineItems.map((item) => (
                            <OnlineStickerGridTile
                              key={item.id}
                              item={item}
                              isFav={favIdSet.has(item.id)}
                              onSelect={handleSelectStickerOrGif}
                              onToggleFavorite={toggleFavoriteSticker}
                            />
                          ))}
                        </div>
                        {onlineItems.length >= 15 && (
                          <div className="mt-2.5 flex justify-center">
                            <button
                              type="button"
                              disabled={loadingMore}
                              onClick={handleLoadMore}
                              className="rounded-full border border-border bg-surface2 px-3.5 py-1 text-[11px] font-bold text-sub hover:text-ink transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              {loadingMore ? "Memuat..." : "Muat lebih banyak stiker"}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* 4. BOTTOM WHATSAPP-STYLE MODE SWITCHER PILL (Emoji | GIF | Sticker) */}
      <div className="flex items-center justify-center border-t border-border/80 bg-surface2/40 py-2 px-3 shrink-0">
        <div className="inline-flex items-center rounded-full border border-border bg-surface p-0.5 shadow-xs">
          <button
            type="button"
            onClick={() => handleSwitchMode("emoji")}
            aria-label="Emoji"
            data-testid="media-mode-emoji"
            className={`flex h-8 w-14 items-center justify-center rounded-full transition-all duration-150 cursor-pointer ${
              mode === "emoji"
                ? "bg-brand text-white shadow-xs"
                : "text-sub hover:text-ink hover:bg-surface2"
            }`}
          >
            <Smile size={17} />
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode("gif")}
            aria-label="GIF"
            data-testid="media-mode-gif"
            className={`flex h-8 w-14 items-center justify-center rounded-full text-[11px] font-black tracking-wider transition-all duration-150 cursor-pointer ${
              mode === "gif"
                ? "bg-brand text-white shadow-xs"
                : "text-sub hover:text-ink hover:bg-surface2"
            }`}
          >
            GIF
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode("sticker")}
            aria-label="Stiker"
            data-testid="media-mode-sticker"
            className={`flex h-8 w-14 items-center justify-center rounded-full transition-all duration-150 cursor-pointer ${
              mode === "sticker"
                ? "bg-brand text-white shadow-xs"
                : "text-sub hover:text-ink hover:bg-surface2"
            }`}
          >
            <StickerIcon size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}
