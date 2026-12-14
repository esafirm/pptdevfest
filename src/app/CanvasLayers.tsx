import type { CSSProperties } from "react"
import { canvasImageUrl, fontStack, sameSelection, useCanvasDoc, useCanvasUi } from "./canvas"
import type { Layer } from "./canvas"

const cq = (value: number) => `${value}cqw`

/** New elements added on top of a slide in Edit canvas. Drawn in the deck, presenter view and thumbnails. */
export function CanvasLayers({ slide, animate = false }: { slide: string; animate?: boolean }) {
  const doc = useCanvasDoc(slide)
  const { editing } = useCanvasUi()
  if (doc.layers.length === 0) return null
  return (
    <div data-canvas-layers={slide} className={`pointer-events-none absolute inset-0 z-[25] ${animate ? "slide-enter" : ""}`}>
      {doc.layers.map((layer) => (
        <LayerView key={layer.id} layer={layer} typing={sameSelection(editing, { kind: "layer", id: layer.id })} />
      ))}
    </div>
  )
}

function LayerView({ layer, typing }: { layer: Layer; typing: boolean }) {
  const box: CSSProperties = {
    position: "absolute",
    left: cq(layer.x),
    top: cq(layer.y),
    width: cq(layer.w),
    height: layer.kind === "text" ? "auto" : cq(layer.h),
    rotate: layer.r ? `${layer.r}deg` : undefined,
    opacity: layer.o ?? 1,
  }
  if (layer.kind === "text")
    return (
      <div
        data-layer={layer.id}
        style={{
          ...box,
          fontFamily: fontStack(layer.font || "Funnel Sans"),
          fontSize: cq(layer.size ?? 3),
          fontWeight: layer.weight ?? 500,
          color: layer.color ?? "#141414",
          textAlign: layer.align ?? "left",
          lineHeight: layer.line ?? 1.15,
          letterSpacing: (layer.size ?? 3) > 4 ? "-0.02em" : undefined,
          whiteSpace: "pre-wrap",
          overflowWrap: "break-word",
          visibility: typing ? "hidden" : undefined,
        }}
      >
        {layer.text || " "}
      </div>
    )
  if (layer.kind === "shape")
    return (
      <div
        data-layer={layer.id}
        style={{
          ...box,
          background: layer.fill ?? "#0D99FF",
          borderRadius: layer.ellipse ? "50%" : cq(layer.radius ?? 0),
        }}
      />
    )
  const url = canvasImageUrl(layer.image)
  return (
    <div data-layer={layer.id} style={{ ...box, borderRadius: cq(layer.radius ?? 0), overflow: "hidden" }}>
      {url ? (
        <img src={url} alt="" draggable={false} className="size-full" style={{ objectFit: layer.fit ?? "cover" }} />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-[0.6cqw] bg-[#EDEDED] font-sans text-[#8A8A8A] [border:0.12cqw_dashed_#BDBDBD]" style={{ borderRadius: "inherit" }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ width: cq(Math.min(4, layer.w / 5)), height: cq(Math.min(4, layer.w / 5)) }} aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="9" cy="10" r="1.8" />
            <path d="m4 18 5.5-5.5 4 4L16 14l4 4" />
          </svg>
          {layer.w > 12 && <span style={{ fontSize: cq(Math.min(1.1, layer.w / 22)) }}>{layer.label || "Image"}</span>}
        </div>
      )}
    </div>
  )
}
