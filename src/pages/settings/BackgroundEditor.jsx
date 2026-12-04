import { useState } from "react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { BG_PRESETS, DEFAULT_BG, bgLayer, resolveMode } from "../../lib/theme";
import { errMsg, fileUrl, uploadFile } from "../../lib/api";
import { Slider } from "../../components/ui/slider";
import { AppSelect } from "../../components/ui/select";

const TYPES = [
  ["solid", "bg_type_solid", "Warna Solid"],
  ["gradient", "bg_type_gradient", "Gradien"],
  ["abstract", "bg_type_abstract", "Abstrak"],
  ["nature", "bg_type_nature", "Alam"],
  ["pattern", "bg_type_pattern", "Pola"],
  ["image", "bg_type_image", "Unggah"],
];

export default function BackgroundEditor() {
  const { prefs, savePrefs, t } = useApp();
  const [saving, setSaving] = useState(false);
  const bg = { ...DEFAULT_BG, ...(prefs?.background || {}) };
  const set = (patch) => savePrefs({ background: { ...bg, ...patch } });
  const layer = bgLayer(bg, bg.file_id ? fileUrl(bg.file_id) : null, resolveMode(prefs?.theme_mode || "light"));
  const upload = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast.error(t("bg_err_image_only", "Pilih file gambar"));
    try {
      const up = await uploadFile(f, {
        maxDim: 2560,
        quality: 0.91,
        minBytesToCompress: 450 * 1024,
        preservePngThresholdBytes: 1500 * 1024,
      });
      await set({ type: "image", file_id: up.id });
      toast.success(t("bg_upload_success", "Gambar latar berhasil diunggah & disimpan!"));
    } catch (er) {
      toast.error(errMsg(er));
    }
  };
  const handleManualSave = async () => {
    setSaving(true);
    try {
      await savePrefs({ background: bg });
      toast.success(t("bg_save_success", "Pengaturan latar dashboard berhasil disimpan!"));
    } catch (er) {
      toast.error(errMsg(er, t("bg_save_error", "Gagal menyimpan latar dashboard")));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="mt-4 space-y-5" data-testid="background-editor">
      <div className="relative h-36 overflow-hidden rounded-2xl border">
        <div className="absolute inset-0" style={layer.base} />
        <div className="absolute inset-0" style={layer.overlay} />
        <div className="absolute bottom-3 left-3 rounded-xl bg-surface px-3 py-2 text-xs font-semibold shadow">
          {t("bg_preview_card_note", "Kartu tetap jelas terbaca")}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {TYPES.map(([k, key, defLabel]) => (
          <button
            type="button"
            key={k}
            onClick={() => k !== "image" && set({ type: k, value: k === "solid" ? BG_PRESETS.solid[0] : BG_PRESETS[k][0].id })}
            className={`h-9 rounded-xl text-xs font-semibold ${bg.type === k ? "bg-brand text-white" : "bg-surface2"}`}
            data-testid={`bg-type-${k}`}
          >
            {t(key, defLabel)}
          </button>
        ))}
      </div>
      {bg.type === "solid" && (
        <div className="flex flex-wrap gap-2">
          {BG_PRESETS.solid.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => set({ value: c })}
              className={`h-9 w-9 rounded-full border ${bg.value === c ? "ring-2 ring-[var(--c-accent)] ring-offset-2" : ""}`}
              style={{ background: c }}
              aria-label={c}
            />
          ))}
          <input
            type="color"
            value={bg.value?.startsWith("#") ? bg.value : "#F5F7FB"}
            onChange={(e) => set({ value: e.target.value })}
            className="h-9 w-9"
            aria-label={t("bg_custom_color_aria", "Warna kustom")}
          />
        </div>
      )}
      {["gradient", "abstract", "nature", "pattern"].includes(bg.type) && (
        <div className="grid grid-cols-3 gap-2">
          {BG_PRESETS[bg.type].map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => set({ value: p.id })}
              className={`h-20 overflow-hidden rounded-xl border text-[10px] font-semibold ${bg.value === p.id ? "ring-2 ring-[var(--c-accent)] ring-offset-2" : ""}`}
              style={{ background: p.url ? `url(${p.url}) center/cover` : p.css }}
              data-testid={`bg-preset-${p.id}`}
            >
              <span className="rounded bg-surface px-1">{p.name}</span>
            </button>
          ))}
        </div>
      )}
      <label className="flex h-11 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed text-sm font-semibold text-sub hover:bg-surface2">
        {t("bg_upload_own", "Unggah Gambar Sendiri")}
        <input type="file" accept="image/*" hidden onChange={upload} data-testid="bg-upload-input" />
      </label>
      {[
        ["brightness", t("bg_slider_brightness", "Kecerahan"), 40, 130],
        ["blur", t("bg_slider_blur", "Blur"), 0, 20],
        ["overlay", t("bg_slider_overlay", "Opasitas Lapisan"), 0, 90],
      ].map(([k, l, min, max]) => (
        <div key={k}>
          <p className="mb-2 flex justify-between text-xs font-semibold">
            <span>{l}</span>
            <span className="text-sub">{bg[k]}</span>
          </p>
          <Slider min={min} max={max} step={1} value={[bg[k]]} onValueChange={([v]) => set({ [k]: v })} data-testid={`bg-${k}-slider`} />
        </div>
      ))}
      <div className="flex items-center justify-between text-xs font-semibold">
        <span>{t("bg_tint_label", "Nuansa Warna")}</span>
        <input type="color" value={bg.tint} onChange={(e) => set({ tint: e.target.value })} className="h-8 w-10" data-testid="bg-tint-input" />
      </div>
      <div className="flex items-center justify-between text-xs font-semibold">
        <span>{t("bg_position_label", "Posisi Gambar")}</span>
        <AppSelect
          value={bg.position}
          onChange={(e) => set({ position: e.target.value })}
          className="h-9 rounded-xl border bg-surface2 px-3 text-xs font-semibold"
          data-testid="bg-position-select"
        >
          {[
            ["center", t("bg_pos_center", "Tengah")],
            ["top", t("bg_pos_top", "Atas")],
            ["bottom", t("bg_pos_bottom", "Bawah")],
            ["left", t("bg_pos_left", "Kiri")],
            ["right", t("bg_pos_right", "Kanan")],
          ].map(([val, lbl]) => (
            <option key={val} value={val}>{lbl}</option>
          ))}
        </AppSelect>
      </div>
      <div className="flex flex-wrap gap-2 pt-2">
        <button type="button" disabled={saving} onClick={handleManualSave} className="btn-accent flex-1 h-10 text-sm font-semibold disabled:opacity-50" data-testid="bg-save-btn">
          {saving ? t("common_saving", "Menyimpan...") : t("bg_save_btn", "Simpan Latar Dashboard")}
        </button>
        <button
          type="button"
          onClick={() => {
            savePrefs({ background: DEFAULT_BG });
            toast.success(t("bg_reset_success", "Latar dashboard dikembalikan ke default"));
          }}
          className="btn-ghost h-10 border px-4 text-sm font-semibold"
          data-testid="bg-reset-btn"
        >
          {t("bg_reset_btn", "Reset ke Default")}
        </button>
      </div>
    </div>
  );
}
