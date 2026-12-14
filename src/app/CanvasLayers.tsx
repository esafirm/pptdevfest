import { useLayoutEffect, useRef } from "react"
import type { CSSProperties, ReactNode, RefObject } from "react"
import { canvasImageUrl, fontStack, nodeAt, sameSelection, useCanvasDoc, useCanvasUi } from "./canvas"
import type { Layer } from "./canvas"

const cq = (value: number) => `${value}cqw`

/**
 * New elements added on top of a slide in Edit canvas. Drawn in the deck, presenter view and thumbnails.
 * Copies of the slide's own elements ("clone" layers) are live copies of the element in the slide; when the copy
 * comes from another slide, that slide is rendered here, hidden, to copy from.
 */
export function CanvasLayers({ slide, animate = false, renderSource }: { slide: string; animate?: boolean; renderSource?: (slide: string) => ReactNode }) {
  const doc = useCanvasDoc(slide)
  const { editing } = useCanvasUi()
  const box = useRef<HTMLDivElement>(null)
  if (doc.layers.length === 0) return null
  const sources = [...new Set(doc.layers.filter((layer) => layer.kind === "clone" && layer.from && layer.from !== slide).map((layer) => layer.from!))]
  return (
    <div ref={box} data-canvas-layers={slide} className={`pointer-events-none absolute inset-0 z-[25] ${animate ? "slide-enter" : ""}`}>
      {renderSource &&
        sources.map((from) => (
          <div key={from} data-canvas-source={from} aria-hidden="true" inert className="absolute inset-0" style={{ visibility: "hidden" }}>
            {renderSource(from)}
          </div>
        ))}
      {doc.layers.map((layer) =>
        layer.kind === "clone" ? (
          <CloneView key={layer.id} layer={layer} slide={slide} container={box} />
        ) : (
          <LayerView key={layer.id} layer={layer} typing={sameSelection(editing, { kind: "layer", id: layer.id })} />
        ),
      )}
    </div>
  )
}

const INHERITED = ["font-family", "font-weight", "font-style", "color", "-webkit-text-fill-color", "text-align", "text-transform", "white-space", "word-spacing", "font-feature-settings", "font-variant-numeric"]

/** A live copy of one of a slide's own elements, scaled to the layer's box. */
function CloneView({ layer, slide, container }: { layer: Layer; slide: string; container: RefObject<HTMLDivElement | null> }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const target = host.current
    // Not container.current: a parent's ref is attached after its children's layout effects run.
    const box = target?.closest<HTMLElement>("[data-canvas-layers]") ?? container.current
    if (!target || !box || !layer.path || !layer.from) return
    const findRoot = () =>
      layer.from === slide
        ? box.parentElement?.querySelector<HTMLElement>(`:scope > [data-canvas-source="${CSS.escape(slide)}"]`)
        : box.querySelector<HTMLElement>(`[data-canvas-source="${CSS.escape(layer.from!)}"]`)
    let frame = 0
    const render = () => {
      const root = findRoot()
      const source = root ? nodeAt(root, layer.path!) : null
      if (!source || source.tagName.toLowerCase() !== layer.tag) {
        target.replaceChildren()
        return
      }
      const unit = (box.parentElement?.clientWidth || 1000) / 100
      const computed = getComputedStyle(source)
      const copy = source.cloneNode(true) as HTMLElement
      for (const prop of INHERITED) copy.style.setProperty(prop, computed.getPropertyValue(prop))
      // Lengths in slide units, so the copy scales with the slide like everything else.
      const toUnits = (value: string) => (value.endsWith("px") ? `${parseFloat(value) / unit}cqw` : value)
      copy.style.fontSize = toUnits(computed.fontSize)
      copy.style.lineHeight = toUnits(computed.lineHeight)
      copy.style.letterSpacing = toUnits(computed.letterSpacing)
      for (const prop of ["translate", "rotate", "scale", "visibility", "opacity"]) copy.style.removeProperty(prop)
      Object.assign(copy.style, { position: "absolute", left: "0", top: "0", right: "auto", bottom: "auto", margin: "0", width: `${layer.sw}cqw`, height: `${layer.sh}cqw`, translate: "none", rotate: "none", scale: "none", transform: "none" })
      copy.removeAttribute("id")
      copy.querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"))
      target.replaceChildren(copy)
    }
    render()
    const root = findRoot()
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(render)
    })
    if (root) observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [layer.from, layer.path, layer.tag, layer.sw, layer.sh, slide, container])
  const sw = layer.sw || layer.w
  const sh = layer.sh || layer.h
  return (
    <div
      data-layer={layer.id}
      style={{ position: "absolute", left: cq(layer.x), top: cq(layer.y), width: cq(layer.w), height: cq(layer.h), rotate: layer.r ? `${layer.r}deg` : undefined, opacity: layer.o ?? 1 }}
    >
      <div
        ref={host}
        inert
        aria-hidden="true"
        style={{ position: "absolute", left: 0, top: 0, width: cq(sw), height: cq(sh), transform: `scale(${layer.w / sw}, ${layer.h / sh})`, transformOrigin: "0 0" }}
      />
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
          letterSpacing: layer.track != null ? `${layer.track}em` : (layer.size ?? 3) > 4 ? "-0.02em" : undefined,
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
