import React from "react";
import type { UiUxTemplate } from "../uiUxKitData";

function resolveLayerBg(fill: UiUxTemplate["layers"][number]["fill"]): string {
  if (!fill) return "transparent";
  if (typeof fill === "string") return fill;
  if (fill.type === "linear") {
    return `linear-gradient(${fill.gradientAngle ?? 135}deg, ${fill.gradientFrom || fill.color}, ${fill.gradientTo || fill.color})`;
  }
  if (fill.type === "radial") {
    return `radial-gradient(circle, ${fill.gradientFrom || fill.color}, ${fill.gradientTo || fill.color})`;
  }
  return fill.color || "transparent";
}

const UiUxTemplateThumb = React.memo(function UiUxTemplateThumb({
  tpl,
  stageW = 164,
  stageH = 114,
}: {
  tpl: UiUxTemplate;
  stageW?: number;
  stageH?: number;
}) {
  const bw = Math.max(48, tpl.boxWidth);
  const bh = Math.max(36, tpl.boxHeight);
  const padX = 24; // 12px left + 12px right breathing room
  const padY = 20; // 10px top + 10px bottom breathing room
  const scale = Math.min((stageW - padX) / bw, (stageH - padY) / bh);
  const scaledW = bw * scale;
  const scaledH = bh * scale;

  return (
    <div
      className="relative flex w-full items-center justify-center overflow-hidden px-3 py-2.5"
      style={{
        height: stageH,
        backgroundColor: tpl.previewBg || "#F1F5F9",
      }}
    >
      <div
        className="pointer-events-none relative shrink-0"
        style={{
          width: scaledW,
          height: scaledH,
        }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            width: bw,
            height: bh,
            transform: `scale(${scale})`,
          }}
        >
          {tpl.layers.map((layer, idx) => {
            const commonPos: React.CSSProperties = {
              position: "absolute",
              left: layer.dx,
              top: layer.dy,
              width: layer.width,
              height: layer.height,
              opacity: layer.opacity ?? 1,
              transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
            };

            if (layer.kind === "rect") {
              return (
                <div
                  key={idx}
                  style={{
                    ...commonPos,
                    background: resolveLayerBg(layer.fill),
                    borderRadius: layer.cornerRadius ?? 0,
                    border:
                      layer.strokeWidth && layer.strokeColor
                        ? `${layer.strokeWidth}px ${layer.strokeStyle || "solid"} ${layer.strokeColor}`
                        : undefined,
                    boxShadow: layer.shadowEnabled
                      ? `${layer.shadowOffsetX ?? 0}px ${layer.shadowOffsetY ?? 8}px ${layer.shadowBlur ?? 18}px ${layer.shadowColor || "rgba(15,23,42,0.12)"}`
                      : undefined,
                  }}
                />
              );
            }

            if (layer.kind === "circle") {
              return (
                <div
                  key={idx}
                  style={{
                    ...commonPos,
                    background: resolveLayerBg(layer.fill),
                    borderRadius: "9999px",
                    border:
                      layer.strokeWidth && layer.strokeColor
                        ? `${layer.strokeWidth}px ${layer.strokeStyle || "solid"} ${layer.strokeColor}`
                        : undefined,
                  }}
                />
              );
            }

            if (layer.kind === "line") {
              const isVert = layer.height > layer.width;
              return (
                <div
                  key={idx}
                  style={{
                    ...commonPos,
                    borderTop: !isVert
                      ? `${layer.strokeWidth || 1}px ${layer.strokeStyle || "solid"} ${layer.strokeColor || "#CBD5E1"}`
                      : undefined,
                    borderLeft: isVert
                      ? `${layer.strokeWidth || 1}px ${layer.strokeStyle || "solid"} ${layer.strokeColor || "#CBD5E1"}`
                      : undefined,
                  }}
                />
              );
            }

            if (layer.kind === "image" && layer.src) {
              return (
                <img
                  key={idx}
                  src={layer.src}
                  alt={layer.name}
                  style={{
                    ...commonPos,
                    objectFit: layer.imageFit || "contain",
                    borderRadius: layer.cornerRadius ?? 0,
                  }}
                />
              );
            }

            const textColor = typeof layer.fill === "string" ? layer.fill : layer.fill?.color || "#0F172A";
            return (
              <div
                key={idx}
                style={{
                  ...commonPos,
                  fontFamily: `"${layer.fontFamily || "Plus Jakarta Sans"}", sans-serif`,
                  fontSize: layer.fontSize || 14,
                  fontWeight: layer.fontWeight || 600,
                  fontStyle: layer.fontStyle || "normal",
                  textAlign: layer.textAlign || "left",
                  lineHeight: layer.lineHeight ?? 1.25,
                  letterSpacing: layer.letterSpacing ? `${layer.letterSpacing}px` : undefined,
                  textTransform: layer.textTransform || "none",
                  color: textColor,
                  whiteSpace: "pre-wrap",
                  overflow: "visible",
                }}
              >
                {layer.text}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

export default UiUxTemplateThumb;
