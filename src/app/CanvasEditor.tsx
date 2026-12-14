import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { CSSProperties, DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react"
import { Icon } from "./deck"
import type { Slide } from "./deck"
import {
  CANVAS_LOCAL,
  DECK_FONTS,
  GOOGLE_FONTS,
  PX,
  SLIDE_H,
  SLIDE_W,
  addGoogleFont,
  addLayer,
  canRedo,
  canUndo,
  canvasDoc,
  canvasUi,
  familyFromFile,
  flushCanvas,
  fontStack,
  isTextElement,
  moveLayer,
  newLayerId,
  nodeAt,
  pathOf,
  previewGoogleFont,
  redo,
  remember,
  removeFont,
  removeLayer,
  resetNode,
  resetSlide,
  sameSelection,
  setDoc,
  setUi,
  undo,
  updateLayer,
  updateNode,
  uploadCanvasImage,
  uploadFont,
  useCanvas,
  useCanvasDoc,
  useCanvasUi,
} from "./canvas"
import type { Layer, NodeEdit, Selection } from "./canvas"

/*
 * Edit canvas: a Canva / Figma-style editor on top of the slide that is open.
 *   click            select (layers first, then the slide's own elements)
 *   drag             move, with smart guides (hold Cmd/Ctrl to move freely)
 *   handles          resize layers, scale the slide's own elements, rotate (round handle)
 *   double-click     type over text
 *   drop / paste     an image: fills a placeholder, replaces an image, or adds a new one
 *   T R O            add text, rectangle, ellipse · Delete · arrows nudge · Cmd+D · Cmd+Z
 * Everything lands in canvas.ts and is saved for everyone.
 */

const BLUE = "#0D99FF"
const GUIDE = "#F24822"
const SNAP_PX = 5

type Box = { cx: number; cy: number; w: number; h: number; r: number }
type Guides = { x: number[]; y: number[] }

const round = (value: number, places = 2) => Math.round(value * 10 ** places) / 10 ** places
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const rotate = (x: number, y: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) }
}
const errorText = (failure: unknown, fallback: string) => (failure instanceof Error ? failure.message : fallback)
const typingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select, [contenteditable="true"]')

/* ------------------------------------------------------------ DOM lookups */

function frameOf(stage: HTMLElement | null, slide: string) {
  return stage?.querySelector<HTMLElement>(`[data-slide-frame="${CSS.escape(slide)}"]`) ?? null
}
function rootOf(frame: HTMLElement | null) {
  return frame?.querySelector<HTMLElement>("[data-slide-root]") ?? null
}
function layerElement(frame: HTMLElement | null, id: string) {
  return frame?.querySelector<HTMLElement>(`[data-layer="${CSS.escape(id)}"]`) ?? null
}

/** Where a selection sits, in px from the slide's top-left corner. */
function boxOf(frame: HTMLElement | null, slide: string, selection: Selection | null): Box | null {
  if (!frame || !selection) return null
  if (selection.kind === "layer") {
    const element = layerElement(frame, selection.id)
    const layer = canvasDoc(slide).layers.find((item) => item.id === selection.id)
    if (!element || !layer) return null
    const w = element.offsetWidth
    const h = element.offsetHeight
    return { cx: element.offsetLeft + w / 2, cy: element.offsetTop + h / 2, w, h, r: layer.r || 0 }
  }
  const root = rootOf(frame)
  const element = root && nodeAt(root, selection.path)
  if (!element) return null
  const rect = element.getBoundingClientRect()
  const base = frame.getBoundingClientRect()
  return { cx: rect.left - base.left + rect.width / 2, cy: rect.top - base.top + rect.height / 2, w: rect.width, h: rect.height, r: 0 }
}

/** The element under a point: the slide's own deepest block, ignoring full-slide backgrounds. */
function hitNode(frame: HTMLElement, x: number, y: number): HTMLElement | null {
  const root = rootOf(frame)
  if (!root) return null
  const slideRect = frame.getBoundingClientRect()
  let best: Element | null = null
  let bestDepth = -1
  const walk = (element: Element, depth: number) => {
    for (const child of element.children) {
      const rect = child.getBoundingClientRect()
      const inside = rect.width > 0 && rect.height > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
      if (inside && depth >= bestDepth) {
        best = child
        bestDepth = depth
      }
      if (!(child instanceof SVGElement)) walk(child, depth + 1)
    }
  }
  walk(root, 0)
  let found = best as Element | null
  // Inline bits of a sentence select the sentence.
  while (found && found !== root && found.parentElement !== root && getComputedStyle(found).display === "inline") found = found.parentElement
  if (!found || found === root || !("style" in found)) return null
  const rect = found.getBoundingClientRect()
  if (rect.width >= slideRect.width * 0.94 && rect.height >= slideRect.height * 0.94) return null
  if (getComputedStyle(found).visibility === "hidden") return null
  return found as HTMLElement
}

function hitLayer(frame: HTMLElement, slide: string, x: number, y: number): string | null {
  const base = frame.getBoundingClientRect()
  const layers = canvasDoc(slide).layers
  for (let at = layers.length - 1; at >= 0; at -= 1) {
    const box = boxOf(frame, slide, { kind: "layer", id: layers[at].id })
    if (!box) continue
    const local = rotate(x - base.left - box.cx, y - base.top - box.cy, -box.r)
    if (Math.abs(local.x) <= box.w / 2 + 2 && Math.abs(local.y) <= box.h / 2 + 2) return layers[at].id
  }
  return null
}

function hitTest(frame: HTMLElement | null, slide: string, x: number, y: number): Selection | null {
  if (!frame) return null
  const layer = hitLayer(frame, slide, x, y)
  if (layer) return { kind: "layer", id: layer }
  const root = rootOf(frame)
  const node = hitNode(frame, x, y)
  const path = node && root && pathOf(node, root)
  return path ? { kind: "node", path } : null
}

/** Readable name for a slide element in the panel. */
function describe(element: HTMLElement | null) {
  if (!element) return "Element"
  if (element instanceof HTMLImageElement) return "Image"
  if (element instanceof SVGElement) return "Icon"
  const text = element.innerText?.trim().replace(/\s+/g, " ")
  if (text && isTextElement(element)) return `Text · “${text.length > 26 ? `${text.slice(0, 26)}…` : text}”`
  if (text) return `Group · “${text.length > 22 ? `${text.slice(0, 22)}…` : text}”`
  return "Shape"
}

/* ------------------------------------------------------------ new layers */

function newText(x = 35, y = 24): Layer {
  return { id: newLayerId(), kind: "text", x, y, w: 30, h: 6, r: 0, text: "Type something", font: "Funnel Sans", size: 3, weight: 600, color: "#141414", align: "left", line: 1.15 }
}
function newImage(x = 35, y = 14, w = 30, h = 22.5): Layer {
  return { id: newLayerId(), kind: "image", x, y, w, h, r: 0, image: null, fit: "cover", label: "Image", radius: 0.3 }
}
function newShape(ellipse: boolean): Layer {
  return { id: newLayerId(), kind: "shape", x: 40, y: 20, w: ellipse ? 14 : 20, h: ellipse ? 14 : 12, r: 0, fill: BLUE, radius: ellipse ? 0 : 0.4, ellipse }
}

/** Add a layer, select it, and (for text) start typing. */
function insert(slide: string, layer: Layer) {
  remember(slide, true)
  // Don't stack a new element exactly on top of the last one.
  const taken = canvasDoc(slide).layers
  while (taken.some((item) => Math.abs(item.x - layer.x) < 0.5 && Math.abs(item.y - layer.y) < 0.5)) {
    layer = { ...layer, x: round(layer.x + 2), y: round(layer.y + 2) }
  }
  addLayer(slide, layer)
  const selection: Selection = { kind: "layer", id: layer.id }
  setUi({ selection, editing: layer.kind === "text" ? selection : null })
}

/** An image file dropped or pasted: into the placeholder/image under it, or as a new image. */
async function placeImage(slide: string, file: File, target: Selection | null, at?: { x: number; y: number }) {
  const { id, width, height } = await uploadCanvasImage(file)
  remember(slide, true)
  const doc = canvasDoc(slide)
  if (target?.kind === "layer") {
    const layer = doc.layers.find((item) => item.id === target.id)
    if (layer?.kind === "image") {
      updateLayer(slide, layer.id, { image: id })
      setUi({ selection: target })
      return
    }
  }
  if (target?.kind === "node") {
    const frame = document.querySelector<HTMLElement>(`[data-slide-frame="${CSS.escape(slide)}"]`)
    const root = rootOf(frame)
    const element = root && nodeAt(root, target.path)
    if (element instanceof HTMLImageElement) {
      updateNode(slide, target.path, "img", { src: id })
      setUi({ selection: target })
      return
    }
  }
  const w = clamp(30 * Math.min(1, width / height / 0.75), 12, 40)
  const h = Math.min(SLIDE_H - 4, w * (height / width))
  const center = at ?? { x: SLIDE_W / 2, y: SLIDE_H / 2 }
  const layer = { ...newImage(round(center.x - w / 2), round(center.y - h / 2), round(w), round(h)), image: id, radius: 0 }
  addLayer(slide, layer)
  setUi({ selection: { kind: "layer", id: layer.id } })
}

/* ------------------------------------------------------------ overlay on the slide */

type Drag =
  | { mode: "move"; selection: Selection; tag: string; startX: number; startY: number; origin: { x: number; y: number }; box: Box; moved: boolean }
  | { mode: "resize"; id: string; handle: [number, number]; startX: number; startY: number; start: Layer & { mh: number }; unit: number; keep: boolean }
  | { mode: "scale"; path: string; tag: string; cx: number; cy: number; distance: number; s: number }
  | { mode: "rotate"; selection: Selection; tag: string; cx: number; cy: number; angle: number; r: number }

const HANDLES: [number, number][] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
]

export function CanvasOverlay({
  slide,
  stage,
  onExit,
  onError,
}: {
  slide: Slide
  stage: RefObject<HTMLDivElement | null>
  onExit: () => void
  onError: (message: string) => void
}) {
  const id = slide.id
  const doc = useCanvasDoc(id)
  const { selection, editing } = useCanvasUi()
  const overlay = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [hover, setHover] = useState<Selection | null>(null)
  const [guides, setGuides] = useState<Guides>({ x: [], y: [] })
  const [dropping, setDropping] = useState(false)
  const [, redraw] = useState(0)
  const frame = () => frameOf(stage.current, id)

  // Keep the boxes on the elements when the window or slide resizes, and after fonts load.
  useEffect(() => {
    const element = frame()
    if (!element) return
    const observer = new ResizeObserver(() => redraw((value) => value + 1))
    observer.observe(element)
    const timer = window.setTimeout(() => redraw((value) => value + 1), 400)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // Another slide: nothing selected there yet.
  useEffect(() => {
    setUi({ selection: null, editing: null })
    setHover(null)
  }, [id])

  const tagOf = useCallback(
    (selection: Selection) => {
      if (selection.kind === "layer") return ""
      const root = rootOf(frameOf(stage.current, id))
      return (root && nodeAt(root, selection.path)?.tagName.toLowerCase()) || ""
    },
    [id, stage],
  )

  const point = (event: { clientX: number; clientY: number }) => {
    const base = frame()?.getBoundingClientRect()
    if (!base) return { x: 0, y: 0, unit: 1 }
    const unit = base.width / SLIDE_W
    return { x: (event.clientX - base.left) / unit, y: (event.clientY - base.top) / unit, unit }
  }

  const startText = useCallback(
    (selection: Selection) => {
      if (selection.kind === "layer") {
        const layer = canvasDoc(id).layers.find((item) => item.id === selection.id)
        if (layer?.kind === "text") setUi({ selection, editing: selection })
        return
      }
      const root = rootOf(frameOf(stage.current, id))
      const element = root && nodeAt(root, selection.path)
      if (element && isTextElement(element)) setUi({ selection, editing: selection })
    },
    [id, stage],
  )

  /* -------------------------------------------------- pointer */

  const onPointerDown = (event: ReactPointerEvent) => {
    if (event.button !== 0 || editing) return
    // Clicking the slide leaves a panel field, so shortcuts (⌘Z, Delete, T…) reach the canvas.
    const active = document.activeElement
    if (active instanceof HTMLElement && typingTarget(active)) active.blur()
    const target = event.target as HTMLElement
    const handle = target.closest<HTMLElement>("[data-handle]")
    const element = frame()
    if (!element) return
    const base = element.getBoundingClientRect()
    if (handle && selection) {
      event.preventDefault()
      overlay.current?.setPointerCapture(event.pointerId)
      const box = boxOf(element, id, selection)
      if (!box) return
      const cx = base.left + box.cx
      const cy = base.top + box.cy
      const kind = handle.dataset.handle!
      const tag = tagOf(selection)
      if (kind === "rotate") {
        const current = selection.kind === "layer" ? canvasDoc(id).layers.find((item) => item.id === selection.id)?.r ?? 0 : canvasDoc(id).nodes[selection.path]?.r ?? 0
        remember(id, true)
        drag.current = { mode: "rotate", selection, tag, cx, cy, angle: (Math.atan2(event.clientY - cy, event.clientX - cx) * 180) / Math.PI, r: current }
        return
      }
      const [hx, hy] = kind.split(",").map(Number) as [number, number]
      remember(id, true)
      if (selection.kind === "layer") {
        const layer = canvasDoc(id).layers.find((item) => item.id === selection.id)
        if (!layer) return
        const unit = base.width / SLIDE_W
        drag.current = {
          mode: "resize",
          id: layer.id,
          handle: [hx, hy],
          startX: event.clientX,
          startY: event.clientY,
          start: { ...layer, mh: box.h / unit },
          unit,
          keep: layer.kind === "image",
        }
      } else {
        drag.current = { mode: "scale", path: selection.path, tag, cx, cy, distance: Math.hypot(event.clientX - cx, event.clientY - cy) || 1, s: canvasDoc(id).nodes[selection.path]?.s ?? 1 }
      }
      return
    }
    const hit = hitTest(element, id, event.clientX, event.clientY)
    setUi({ selection: hit, editing: null })
    if (!hit) return
    const box = boxOf(element, id, hit)
    if (!box) return
    const current = hit.kind === "layer" ? canvasDoc(id).layers.find((item) => item.id === hit.id) : canvasDoc(id).nodes[hit.path]
    overlay.current?.setPointerCapture(event.pointerId)
    drag.current = {
      mode: "move",
      selection: hit,
      tag: tagOf(hit),
      startX: event.clientX,
      startY: event.clientY,
      origin: { x: current?.x ?? 0, y: current?.y ?? 0 },
      box,
      moved: false,
    }
  }

  const hoverFrame = useRef(0)
  const onPointerMove = (event: ReactPointerEvent) => {
    const active = drag.current
    const element = frame()
    if (!element) return
    if (!active) {
      if (editing) return
      const { clientX, clientY } = event
      cancelAnimationFrame(hoverFrame.current)
      hoverFrame.current = requestAnimationFrame(() => {
        const hit = hitTest(frame(), id, clientX, clientY)
        setHover((current) => (sameSelection(current, hit) || current === hit ? current : hit))
      })
      return
    }
    const base = element.getBoundingClientRect()
    const unit = base.width / SLIDE_W
    if (active.mode === "move") {
      let dx = event.clientX - active.startX
      let dy = event.clientY - active.startY
      if (!active.moved && Math.hypot(dx, dy) < 3) return
      if (!active.moved) {
        active.moved = true
        remember(id, true)
      }
      if (event.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0
        else dx = 0
      }
      const found: Guides = { x: [], y: [] }
      if (!event.metaKey && !event.ctrlKey) {
        const lines = snapLines(element, id, active.selection)
        const box = active.box
        const xs = [box.cx - box.w / 2, box.cx, box.cx + box.w / 2].map((value) => value + dx)
        const ys = [box.cy - box.h / 2, box.cy, box.cy + box.h / 2].map((value) => value + dy)
        const snapX = closest(xs, lines.x)
        const snapY = closest(ys, lines.y)
        if (snapX) {
          dx += snapX.shift
          found.x = [snapX.line]
        }
        if (snapY) {
          dy += snapY.shift
          found.y = [snapY.line]
        }
      }
      setGuides(found)
      const x = round(active.origin.x + dx / unit)
      const y = round(active.origin.y + dy / unit)
      if (active.selection.kind === "layer") updateLayer(id, active.selection.id, { x, y })
      else updateNode(id, active.selection.path, active.tag, { x: x || undefined, y: y || undefined })
      return
    }
    if (active.mode === "rotate") {
      let angle = active.r + ((Math.atan2(event.clientY - active.cy, event.clientX - active.cx) * 180) / Math.PI - active.angle)
      angle = ((((angle + 180) % 360) + 360) % 360) - 180
      if (event.shiftKey) angle = Math.round(angle / 15) * 15
      else {
        const nearest = Math.round(angle / 90) * 90
        if (Math.abs(angle - nearest) < 3) angle = nearest
      }
      angle = round(angle, 1)
      if (active.selection.kind === "layer") updateLayer(id, active.selection.id, { r: angle === -180 ? 180 : angle })
      else updateNode(id, active.selection.path, active.tag, { r: angle || undefined })
      return
    }
    if (active.mode === "scale") {
      const s = clamp(round(active.s * (Math.hypot(event.clientX - active.cx, event.clientY - active.cy) / active.distance), 3), 0.1, 8)
      updateNode(id, active.path, active.tag, { s: Math.abs(s - 1) < 0.01 ? undefined : s })
      return
    }
    // Resize a layer, keeping the opposite side (or corner) where it was.
    const { start, handle, keep } = active
    const [hx, hy] = handle
    const local = rotate(event.clientX - active.startX, event.clientY - active.startY, -start.r)
    const dxl = local.x / active.unit
    const dyl = local.y / active.unit
    const height = start.kind === "text" ? start.mh : start.h
    let w = start.w + hx * dxl
    let h = height + hy * dyl
    const corner = hx !== 0 && hy !== 0
    if (corner && (keep || event.shiftKey || start.kind === "text")) {
      const factor = Math.max(w / start.w, h / height)
      w = start.w * factor
      h = height * factor
    }
    w = Math.max(1.5, w)
    h = Math.max(1.5, h)
    const shift = rotate((hx * (w - start.w)) / 2, (hy * (h - height)) / 2, start.r)
    const cx = start.x + start.w / 2 + shift.x
    const cy = start.y + height / 2 + shift.y
    const patch: Partial<Layer> = { x: round(cx - w / 2), y: round(cy - h / 2), w: round(w) }
    if (start.kind === "text") {
      if (corner) patch.size = round(clamp((start.size ?? 3) * (w / start.w), 0.4, 20), 2)
      else patch.y = start.y
    } else patch.h = round(h)
    updateLayer(id, active.id, patch)
  }

  const onPointerUp = (event: ReactPointerEvent) => {
    overlay.current?.releasePointerCapture?.(event.pointerId)
    drag.current = null
    setGuides({ x: [], y: [] })
  }

  /* -------------------------------------------------- keys, paste */

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const { selection, editing } = canvasUi()
      if (editing || typingTarget(event.target)) return
      const mod = event.metaKey || event.ctrlKey
      const key = event.key
      const stop = () => {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      if (mod && key.toLowerCase() === "z") {
        stop()
        if (event.shiftKey) redo(id)
        else undo(id)
        return
      }
      if (mod && key.toLowerCase() === "y") {
        stop()
        redo(id)
        return
      }
      if (key === "Escape") {
        stop()
        if (selection) setUi({ selection: null })
        else onExit()
        return
      }
      if (!mod && !event.altKey) {
        if (key.toLowerCase() === "t") return void (stop(), insert(id, newText()))
        if (key.toLowerCase() === "r") return void (stop(), insert(id, newShape(false)))
        if (key.toLowerCase() === "o") return void (stop(), insert(id, newShape(true)))
        if (key.toLowerCase() === "e") return void (stop(), onExit())
      }
      if (!selection) {
        if (key === "Delete" || key === "Backspace") stop()
        return
      }
      const doc = canvasDoc(id)
      const tag = tagOf(selection)
      if (key === "Enter") {
        stop()
        if (event.shiftKey && selection.kind === "node") {
          const parent = selection.path.split(".").slice(0, -1).join(".")
          if (parent) setUi({ selection: { kind: "node", path: parent } })
        } else startText(selection)
        return
      }
      if (key === "Delete" || key === "Backspace") {
        stop()
        remember(id, true)
        if (selection.kind === "layer") removeLayer(id, selection.id)
        else updateNode(id, selection.path, tag, { hide: true })
        setUi({ selection: null })
        return
      }
      if (key.startsWith("Arrow")) {
        stop()
        const step = event.shiftKey ? 1 : 0.1
        const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0
        const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0
        remember(id)
        if (selection.kind === "layer") {
          const layer = doc.layers.find((item) => item.id === selection.id)
          if (layer) updateLayer(id, layer.id, { x: round(layer.x + dx), y: round(layer.y + dy) })
        } else {
          const edit = doc.nodes[selection.path]
          updateNode(id, selection.path, tag, { x: round((edit?.x ?? 0) + dx) || undefined, y: round((edit?.y ?? 0) + dy) || undefined })
        }
        return
      }
      if (selection.kind === "layer") {
        if (mod && key.toLowerCase() === "d") {
          stop()
          const layer = doc.layers.find((item) => item.id === selection.id)
          if (layer) insert(id, { ...layer, id: newLayerId(), x: round(layer.x + 2), y: round(layer.y + 2) })
          setUi({ editing: null })
          return
        }
        if (key === "]" || key === "[") {
          stop()
          remember(id, true)
          moveLayer(id, selection.id, key === "]" ? 1 : -1)
        }
      }
    }
    const paste = (event: ClipboardEvent) => {
      if (typingTarget(event.target)) return
      const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/"))
      if (!file) return
      event.preventDefault()
      placeImage(id, file, canvasUi().selection).catch((failure) => onError(errorText(failure, "Could not add that image.")))
    }
    window.addEventListener("keydown", handle, true)
    window.addEventListener("paste", paste)
    return () => {
      window.removeEventListener("keydown", handle, true)
      window.removeEventListener("paste", paste)
    }
  }, [id, onExit, onError, startText, tagOf])

  /* -------------------------------------------------- drop files */

  const onDrop = (event: ReactDragEvent) => {
    event.preventDefault()
    setDropping(false)
    const files = [...event.dataTransfer.files]
    const font = files.find((file) => /\.(woff2?|ttf|otf)$/i.test(file.name))
    if (font) {
      uploadFont(font)
        .then((family) => {
          const { selection } = canvasUi()
          if (selection) applyFont(id, selection, tagOf(selection), family)
        })
        .catch((failure) => onError(errorText(failure, "Could not add that font.")))
      return
    }
    const image = files.find((file) => file.type.startsWith("image/"))
    if (!image) return
    const target = hitTest(frame(), id, event.clientX, event.clientY)
    const at = point(event)
    placeImage(id, image, target, at).catch((failure) => onError(errorText(failure, "Could not add that image.")))
  }

  /* -------------------------------------------------- drawing */

  const element = frame()
  const overlayRect = overlay.current?.getBoundingClientRect()
  const frameRect = element?.getBoundingClientRect()
  const offset = overlayRect && frameRect ? { x: frameRect.left - overlayRect.left, y: frameRect.top - overlayRect.top } : { x: 0, y: 0 }
  const selected = boxOf(element, id, selection)
  const hovered = hover && !sameSelection(hover, selection) ? boxOf(element, id, hover) : null
  const selectedLayer = selection?.kind === "layer" ? doc.layers.find((item) => item.id === selection.id) : undefined
  const unit = frameRect ? frameRect.width / SLIDE_W : 1
  const handles = selection?.kind === "layer" ? (selectedLayer?.kind === "text" ? HANDLES.filter(([hx]) => hx !== 0) : HANDLES) : HANDLES.filter(([hx, hy]) => hx && hy)

  return (
    <div
      ref={overlay}
      data-canvas-overlay
      className="absolute inset-0 z-[45] select-none"
      style={{ cursor: hover ? "move" : "default", touchAction: "none" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => !drag.current && setHover(null)}
      onDoubleClick={(event) => {
        const hit = hitTest(frame(), id, event.clientX, event.clientY)
        if (hit) startText(hit)
      }}
      onDragOver={(event) => {
        if (![...event.dataTransfer.types].includes("Files")) return
        event.preventDefault()
        setDropping(true)
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={onDrop}
    >
      {hovered && <Outline box={hovered} offset={offset} thin />}
      {selected && !editing && (
        <Outline box={selected} offset={offset}>
          {handles.map(([hx, hy]) => (
            <span
              key={`${hx},${hy}`}
              data-handle={`${hx},${hy}`}
              className="absolute size-[9px] rounded-[2px] border-[1.5px] bg-white"
              style={{
                borderColor: BLUE,
                left: `calc(${(hx + 1) * 50}% - 4.5px)`,
                top: `calc(${(hy + 1) * 50}% - 4.5px)`,
                cursor: hx === 0 ? "ns-resize" : hy === 0 ? "ew-resize" : hx === hy ? "nwse-resize" : "nesw-resize",
              }}
            />
          ))}
          <span
            data-handle="rotate"
            title="Rotate (Shift: 15° steps)"
            className="absolute left-1/2 flex size-[18px] -translate-x-1/2 items-center justify-center rounded-full border-[1.5px] bg-white text-[#0D99FF]"
            style={{ borderColor: BLUE, top: "calc(100% + 14px)", cursor: "grab" }}
          >
            <svg viewBox="0 0 24 24" className="pointer-events-none size-[11px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" />
            </svg>
          </span>
          {selectedLayer && (
            <span
              className="pointer-events-none absolute left-1/2 top-[calc(100%+38px)] -translate-x-1/2 whitespace-nowrap rounded px-1.5 py-0.5 font-sans text-[10px] font-medium tabular-nums text-white"
              style={{ background: BLUE, rotate: `${-(selectedLayer.r || 0)}deg` }}
            >
              {Math.round(selected.w / unit * PX)} × {Math.round(selected.h / unit * PX)}
            </span>
          )}
        </Outline>
      )}
      {guides.x.map((x) => (
        <span key={`gx${x}`} className="pointer-events-none absolute inset-y-0 w-px" style={{ left: offset.x + x, background: GUIDE }} />
      ))}
      {guides.y.map((y) => (
        <span key={`gy${y}`} className="pointer-events-none absolute inset-x-0 h-px" style={{ top: offset.y + y, background: GUIDE }} />
      ))}
      {editing && <TextEditor key={JSON.stringify(editing)} slide={id} selection={editing} frame={element} offset={offset} />}
      {dropping && (
        <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-lg border-2 border-dashed border-[#0D99FF] bg-[#0D99FF]/10 font-sans text-sm font-semibold text-[#0D99FF]">
          Drop an image (or a font file)
        </div>
      )}
    </div>
  )
}

function Outline({ box, offset, thin = false, children }: { box: Box; offset: { x: number; y: number }; thin?: boolean; children?: ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute [&_[data-handle]]:pointer-events-auto"
      style={{
        left: offset.x + box.cx - box.w / 2,
        top: offset.y + box.cy - box.h / 2,
        width: box.w,
        height: box.h,
        rotate: box.r ? `${box.r}deg` : undefined,
        outline: `${thin ? 1 : 1.5}px solid ${BLUE}`,
      }}
    >
      {children}
    </div>
  )
}

/** Lines a moving box snaps to: the slide's edges and middle, and every other layer. */
function snapLines(frame: HTMLElement, slide: string, moving: Selection) {
  const width = frame.clientWidth
  const height = frame.clientHeight
  const x = [0, width / 2, width]
  const y = [0, height / 2, height]
  for (const layer of canvasDoc(slide).layers) {
    if (moving.kind === "layer" && moving.id === layer.id) continue
    const box = boxOf(frame, slide, { kind: "layer", id: layer.id })
    if (!box) continue
    x.push(box.cx - box.w / 2, box.cx, box.cx + box.w / 2)
    y.push(box.cy - box.h / 2, box.cy, box.cy + box.h / 2)
  }
  return { x, y }
}

function closest(edges: number[], lines: number[]) {
  let best: { shift: number; line: number } | null = null
  for (const edge of edges)
    for (const line of lines) {
      const shift = line - edge
      if (Math.abs(shift) <= SNAP_PX && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, line }
    }
  return best
}

/* ------------------------------------------------------------ typing over text */

function TextEditor({ slide, selection, frame, offset }: { slide: string; selection: Selection; frame: HTMLElement | null; offset: { x: number; y: number } }) {
  const area = useRef<HTMLTextAreaElement>(null)
  const [style, setStyle] = useState<CSSProperties | null>(null)
  const original = useRef("")
  const target = useRef<HTMLElement | null>(null)
  const [value, setValue] = useState("")

  useLayoutEffect(() => {
    if (!frame) return
    let element: HTMLElement | null = null
    let text = ""
    if (selection.kind === "layer") {
      const layer = canvasDoc(slide).layers.find((item) => item.id === selection.id)
      element = layerElement(frame, selection.id)
      text = layer?.text ?? ""
    } else {
      const root = rootOf(frame)
      element = root && nodeAt(root, selection.path)
      text = element?.innerText ?? ""
      if (element) element.style.opacity = "0"
    }
    target.current = element
    original.current = text
    setValue(text)
    if (!element) return
    const computed = getComputedStyle(element)
    const box = boxOf(frame, slide, selection)
    if (!box) return
    setStyle({
      left: offset.x + box.cx - box.w / 2,
      top: offset.y + box.cy - box.h / 2,
      width: Math.max(box.w, 40),
      minHeight: box.h,
      rotate: box.r ? `${box.r}deg` : undefined,
      fontFamily: computed.fontFamily,
      fontSize: computed.fontSize,
      fontWeight: computed.fontWeight as CSSProperties["fontWeight"],
      fontStyle: computed.fontStyle,
      lineHeight: computed.lineHeight,
      letterSpacing: computed.letterSpacing,
      color: computed.color === "rgba(0, 0, 0, 0)" ? "#141414" : computed.color,
      textAlign: computed.textAlign as CSSProperties["textAlign"],
      textTransform: computed.textTransform as CSSProperties["textTransform"],
    })
    return () => {
      if (selection.kind === "node" && element) element.style.removeProperty("opacity")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const element = area.current
    if (!element || !style) return
    element.focus()
    element.select()
  }, [style])

  // Grow with the text.
  useLayoutEffect(() => {
    const element = area.current
    if (!element) return
    element.style.height = "auto"
    element.style.height = `${element.scrollHeight}px`
  }, [value, style])

  const done = () => {
    const text = value.replace(/\s+$/, "")
    if (text !== original.current) {
      remember(slide, true)
      if (selection.kind === "layer") updateLayer(slide, selection.id, { text })
      else {
        const tag = target.current?.tagName.toLowerCase() ?? ""
        updateNode(slide, selection.path, tag, { text })
      }
    }
    setUi({ editing: null, selection })
  }

  if (!style) return null
  return (
    <textarea
      ref={area}
      aria-label="Text"
      value={value}
      spellCheck={false}
      onChange={(event) => {
        setValue(event.target.value)
        if (selection.kind === "layer") updateLayer(slide, selection.id, { text: event.target.value })
      }}
      onBlur={done}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === "Escape" || (event.key === "Enter" && (event.metaKey || event.ctrlKey))) {
          event.preventDefault()
          area.current?.blur()
        }
      }}
      className="absolute z-10 resize-none overflow-hidden whitespace-pre-wrap bg-transparent p-0 outline outline-[1.5px] outline-[#0D99FF] [overflow-wrap:break-word]"
      style={{ ...style, transformOrigin: "center" }}
    />
  )
}

/* ------------------------------------------------------------ fonts */

function applyFont(slide: string, selection: Selection, tag: string, family: string) {
  remember(slide, true)
  if (selection.kind === "layer") updateLayer(slide, selection.id, { font: family })
  else updateNode(slide, selection.path, tag, { font: family })
}

function FontPicker({ value, onPick, onError }: { value: string; onPick: (family: string) => void; onError: (message: string) => void }) {
  const { fonts } = useCanvas()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!open) return
    GOOGLE_FONTS.forEach(previewGoogleFont)
    const close = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open])
  const q = query.trim().toLowerCase()
  const match = (family: string) => !q || family.toLowerCase().includes(q)
  const uploaded = fonts.filter((font) => font.source === "upload")
  const added = fonts.filter((font) => font.source === "google").map((font) => font.family)
  const google = GOOGLE_FONTS.filter((family) => !added.includes(family))
  const typed = query.trim().replace(/\s+/g, " ")
  const known = [...DECK_FONTS, ...added, ...GOOGLE_FONTS, ...uploaded.map((font) => font.family)].some((family) => family.toLowerCase() === typed.toLowerCase())

  const pick = async (family: string, google: boolean) => {
    setOpen(false)
    setQuery("")
    if (!google) return onPick(family)
    setBusy(true)
    try {
      onPick(await addGoogleFont(family))
    } catch (failure) {
      onError(errorText(failure, "Could not add that font."))
    } finally {
      setBusy(false)
    }
  }
  const option = (family: string, google: boolean, extra?: ReactNode) => (
    <li key={`${google}-${family}`} className="flex items-center">
      <button
        type="button"
        onClick={() => void pick(family, google)}
        className={`flex-1 truncate rounded px-2 py-1.5 text-left text-[13px] hover:bg-white/10 ${family === value ? "text-[#0D99FF]" : "text-[#E6E6E6]"}`}
        style={{ fontFamily: fontStack(family) }}
      >
        {family}
      </button>
      {extra}
    </li>
  )
  const heading = (text: string) => <li className="px-2 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7E7E7E]">{text}</li>

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-md border border-white/15 bg-[#111111] px-2.5 py-1.5 text-left text-[13px] text-[#F2F2F2] hover:border-white/30"
      >
        <span className="truncate" style={{ fontFamily: fontStack(value) }}>
          {busy ? "Adding font…" : value}
        </span>
        <span className="text-[#7E7E7E]">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 rounded-lg border border-white/10 bg-[#222222] p-1.5 shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && typed) {
                event.preventDefault()
                void pick(typed, !DECK_FONTS.includes(typed) && !uploaded.some((font) => font.family === typed))
              }
              if (event.key === "Escape") setOpen(false)
            }}
            placeholder="Search or type any Google Font"
            className="mb-1 w-full rounded-md border border-white/10 bg-[#111111] px-2.5 py-1.5 text-[13px] text-white outline-none placeholder:text-[#6F6F6F] focus:border-[#0D99FF]"
          />
          <ul className="max-h-[280px] overflow-y-auto">
            {typed && !known && (
              <li>
                <button type="button" onClick={() => void pick(typed, true)} className="w-full rounded px-2 py-1.5 text-left text-[13px] text-[#0D99FF] hover:bg-white/10">
                  Use “{typed}” from Google Fonts
                </button>
              </li>
            )}
            {DECK_FONTS.some(match) && heading("In the deck")}
            {DECK_FONTS.filter(match).map((family) => option(family, false))}
            {uploaded.some((font) => match(font.family)) && heading("Uploaded")}
            {uploaded
              .filter((font) => match(font.family))
              .map((font) =>
                option(
                  font.family,
                  false,
                  <button
                    type="button"
                    title={`Remove ${font.family} for everyone`}
                    aria-label={`Remove ${font.family}`}
                    onClick={() => removeFont(font.id).catch((failure) => onError(errorText(failure, "Could not remove the font.")))}
                    className="rounded p-1 text-[#7E7E7E] hover:bg-white/10 hover:text-white"
                  >
                    <Icon name="close" className="size-3" />
                  </button>,
                ),
              )}
            {added.some(match) && heading("Added")}
            {added.filter(match).map((family) => option(family, false))}
            {google.some(match) && heading("Google Fonts")}
            {google.filter(match).map((family) => option(family, true))}
          </ul>
          <button
            type="button"
            onClick={() => file.current?.click()}
            className="mt-1 flex w-full items-center gap-2 rounded-md border-t border-white/10 px-2 pb-1 pt-2 text-left text-[12px] text-[#D8D8D8] hover:text-white"
          >
            <Icon name="upload" className="size-3.5" /> Upload font file (.woff2, .ttf, .otf)
          </button>
          <input
            ref={file}
            type="file"
            accept=".woff2,.woff,.ttf,.otf"
            className="sr-only"
            onChange={(event) => {
              const chosen = event.target.files?.[0]
              event.target.value = ""
              if (!chosen) return
              setOpen(false)
              setBusy(true)
              uploadFont(chosen, familyFromFile(chosen.name))
                .then(onPick)
                .catch((failure) => onError(errorText(failure, "Could not upload the font.")))
                .finally(() => setBusy(false))
            }}
          />
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------ the side panel */

const pill =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-[#DCDCDC] transition-colors hover:border-white/40 hover:bg-white/5 hover:text-white disabled:pointer-events-none disabled:opacity-35"
const label = "mb-1 block text-[11px] text-[#8A8A8A]"
const WEIGHTS = [
  [300, "Light"],
  [400, "Regular"],
  [500, "Medium"],
  [600, "Semibold"],
  [700, "Bold"],
  [800, "Extra bold"],
] as const
const SWATCHES = ["#141414", "#FFFFFF", "#6B6B6B", "#E5E5E5", "#0D99FF", "#F24822", "#E0338F", "#14AE5C", "#FFC700", "#7C3AED"]

function NumberField({ name, value, onChange, step = 1, suffix }: { name: string; value: number; onChange: (value: number) => void; step?: number; suffix?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="flex items-center gap-1.5 rounded-md border border-white/10 bg-[#111111] px-2 focus-within:border-[#0D99FF]">
      {name && <span className="shrink-0 text-[11px] text-[#7E7E7E]">{name}</span>}
      <input
        type="number"
        step={step}
        value={draft ?? String(Math.round(value * 100) / 100)}
        onChange={(event) => {
          setDraft(event.target.value)
          const number = Number(event.target.value)
          if (event.target.value !== "" && Number.isFinite(number)) onChange(number)
        }}
        onBlur={() => setDraft(null)}
        className="w-full min-w-0 bg-transparent py-1.5 text-[12px] tabular-nums text-[#F2F2F2] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      {suffix && <span className="text-[11px] text-[#7E7E7E]">{suffix}</span>}
    </label>
  )
}

function ColorField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#141414"
  return (
    <div>
      <div className="flex items-center gap-2">
        <input type="color" value={hex} onChange={(event) => onChange(event.target.value.toUpperCase())} className="size-7 shrink-0 cursor-pointer rounded border border-white/15 bg-transparent p-0.5" aria-label="Colour" />
        <input
          value={value}
          onChange={(event) => /^#[0-9a-f]{6}$/i.test(event.target.value) && onChange(event.target.value.toUpperCase())}
          className="w-full rounded-md border border-white/10 bg-[#111111] px-2 py-1.5 font-mono text-[12px] uppercase text-[#F2F2F2] outline-none focus:border-[#0D99FF]"
          aria-label="Hex colour"
        />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            onClick={() => onChange(swatch)}
            aria-label={swatch}
            className={`size-5 rounded-full border ${swatch.toUpperCase() === value.toUpperCase() ? "border-[#0D99FF] ring-1 ring-[#0D99FF]" : "border-white/20"}`}
            style={{ background: swatch }}
          />
        ))}
      </div>
    </div>
  )
}

const rgbToHex = (color: string) => {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!match) return color.startsWith("#") ? color : "#141414"
  return `#${match
    .slice(1, 4)
    .map((part) => Number(part).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase()
}
const firstFamily = (stack: string) => stack.split(",")[0]?.replace(/["']/g, "").trim() || "Inter"

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-white/10 px-4 py-3.5">
      <h3 className="mb-2.5 text-[11px] font-semibold text-[#BDBDBD]">{title}</h3>
      {children}
    </section>
  )
}

export function CanvasPanel({ slide, stage, onExit }: { slide: Slide; stage: RefObject<HTMLDivElement | null>; onExit: () => void }) {
  const id = slide.id
  const doc = useCanvasDoc(id)
  const store = useCanvas()
  const { selection } = useCanvasUi()
  const [error, setError] = useState("")
  const [confirmReset, setConfirmReset] = useState(false)
  const imageInput = useRef<HTMLInputElement>(null)

  useEffect(() => setConfirmReset(false), [id])
  useEffect(() => {
    if (!error) return
    const timer = window.setTimeout(() => setError(""), 6000)
    return () => window.clearTimeout(timer)
  }, [error])

  const frame = frameOf(stage.current, id)
  const root = rootOf(frame)
  const layer = selection?.kind === "layer" ? doc.layers.find((item) => item.id === selection.id) : undefined
  const element = selection?.kind === "node" && root ? nodeAt(root, selection.path) : null
  const tag = element?.tagName.toLowerCase() ?? ""
  const edit: NodeEdit | undefined = selection?.kind === "node" ? doc.nodes[selection.path] : undefined
  const computed = element ? getComputedStyle(element) : null
  const textual = layer?.kind === "text" || Boolean(element && isTextElement(element))
  const image = layer?.kind === "image" || element instanceof HTMLImageElement
  const hidden = Object.values(doc.nodes).filter((item) => item.hide).length
  const changes = doc.layers.length + Object.keys(doc.nodes).length
  const unitToPx = (value: number) => value * PX
  const pxToUnit = (value: number) => value / PX

  const setLayer = (patch: Partial<Layer>) => {
    if (!layer) return
    remember(id)
    updateLayer(id, layer.id, patch)
  }
  const setNode = (patch: Partial<NodeEdit>) => {
    if (selection?.kind !== "node" || !tag) return
    remember(id)
    updateNode(id, selection.path, tag, patch)
  }
  const set = (patch: Partial<Layer> & Partial<NodeEdit>) => (layer ? setLayer(patch) : setNode(patch))

  const uploadInto = (file: File | undefined) => {
    if (!file || !selection) return
    placeImage(id, file, selection).catch((failure) => setError(errorText(failure, "Could not add that image.")))
  }

  const font = layer ? layer.font || "Funnel Sans" : edit?.font || (computed ? firstFamily(computed.fontFamily) : "Inter")
  const size = layer ? layer.size ?? 3 : edit?.size ?? (computed && frame ? parseFloat(computed.fontSize) / (frame.clientWidth / SLIDE_W) : 2)
  const weight = layer ? layer.weight ?? 500 : edit?.weight ?? (computed ? Number(computed.fontWeight) || 400 : 400)
  const color = layer ? layer.color ?? "#141414" : edit?.color ?? (computed ? rgbToHex(computed.color) : "#141414")

  return (
    <aside
      className="flex w-[300px] shrink-0 flex-col self-stretch overflow-hidden rounded-xl border border-white/10 bg-[#1A1A1A]"
      aria-label="Edit canvas"
      onKeyDown={(event) => {
        // Esc in a field: back to the canvas (a second Esc deselects).
        if (event.key === "Escape" && typingTarget(event.target) && !(event.target as HTMLElement).closest("[aria-expanded]")) {
          event.preventDefault()
          ;(event.target as HTMLElement).blur()
        }
      }}
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Edit canvas</h2>
          <p className="truncate text-[11px] text-[#8A8A8A]">
            {CANVAS_LOCAL ? "Preview · saved in this browser" : store.error ? <span className="text-[#F24822]">{store.error}</span> : store.saving ? "Saving…" : "Saved for everyone"}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="rounded p-1.5 text-[#BDBDBD] hover:bg-white/10 hover:text-white disabled:opacity-30" disabled={!canUndo(id)} onClick={() => undo(id)} title="Undo (⌘Z)" aria-label="Undo">
            <Icon name="reset" className="size-4" />
          </button>
          <button type="button" className="rounded p-1.5 text-[#BDBDBD] hover:bg-white/10 hover:text-white disabled:opacity-30 [&_svg]:-scale-x-100" disabled={!canRedo(id)} onClick={() => redo(id)} title="Redo (⇧⌘Z)" aria-label="Redo">
            <Icon name="reset" className="size-4" />
          </button>
          <button type="button" onClick={onExit} className="ml-1 rounded-md bg-[#0D99FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3AAEFF]">
            Done
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <Section title="Add">
          <div className="grid grid-cols-3 gap-1.5">
            <button type="button" className={pill} onClick={() => insert(id, newText())} title="Text (T)">
              <span className="font-display text-[13px] font-semibold leading-none">T</span> Text
            </button>
            <button type="button" className={pill} onClick={() => insert(id, newImage())} title="Image placeholder: drop or upload a picture into it later">
              <Icon name="upload" className="size-3.5" /> Image
            </button>
            <button type="button" className={pill} onClick={() => insert(id, newShape(false))} title="Rectangle (R)">
              <span className="size-3 rounded-[2px] border border-current" /> Shape
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[#7E7E7E]">Image adds a placeholder. Drop a photo on the slide or paste one (⌘V) to fill it.</p>
        </Section>

        {!selection && (
          <Section title="Slide">
            <p className="text-[12px] leading-relaxed text-[#A3A3A3]">
              Click anything on the slide to move, resize or restyle it. Double-click text to type. Drop a font file to add it for everyone.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {hidden > 0 && (
                <button
                  type="button"
                  className={pill}
                  onClick={() => {
                    remember(id, true)
                    const nodes: Record<string, NodeEdit> = {}
                    for (const [path, item] of Object.entries(doc.nodes)) {
                      const { hide: _hide, ...rest } = item
                      if (Object.keys(rest).length > 1) nodes[path] = rest
                    }
                    setDoc(id, { ...doc, nodes })
                  }}
                >
                  Show {hidden} hidden
                </button>
              )}
              <button
                type="button"
                disabled={changes === 0}
                className={`${pill} ${confirmReset ? "border-[#F24822] text-[#F24822] hover:border-[#F24822] hover:text-[#F24822]" : ""}`}
                onClick={() => {
                  if (!confirmReset) return setConfirmReset(true)
                  remember(id, true)
                  resetSlide(id)
                  setConfirmReset(false)
                }}
              >
                <Icon name="reset" className="size-3.5" />
                {confirmReset ? "Click again to reset" : "Reset slide to original"}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-[#7E7E7E]">{changes === 0 ? "No canvas edits on this slide." : `${changes} edit${changes === 1 ? "" : "s"} on this slide.`}</p>
          </Section>
        )}

        {selection && (
          <>
            <Section title={layer ? (layer.kind === "text" ? "Text box" : layer.kind === "image" ? (layer.image ? "Image" : "Image placeholder") : layer.ellipse ? "Ellipse" : "Rectangle") : describe(element)}>
              {layer ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <NumberField name="X" value={unitToPx(layer.x)} onChange={(value) => setLayer({ x: round(pxToUnit(value)) })} />
                  <NumberField name="Y" value={unitToPx(layer.y)} onChange={(value) => setLayer({ y: round(pxToUnit(value)) })} />
                  <NumberField name="W" value={unitToPx(layer.w)} onChange={(value) => setLayer({ w: round(Math.max(1, pxToUnit(value))) })} />
                  {layer.kind !== "text" && <NumberField name="H" value={unitToPx(layer.h)} onChange={(value) => setLayer({ h: round(Math.max(1, pxToUnit(value))) })} />}
                  <NumberField name="Rotate" value={layer.r} onChange={(value) => setLayer({ r: clamp(value, -180, 180) })} suffix="°" />
                  <NumberField name="Opacity" value={Math.round((layer.o ?? 1) * 100)} onChange={(value) => setLayer({ o: clamp(value, 0, 100) / 100 })} suffix="%" />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <NumberField name="X" value={unitToPx(edit?.x ?? 0)} onChange={(value) => setNode({ x: round(pxToUnit(value)) || undefined })} suffix="Δ" />
                  <NumberField name="Y" value={unitToPx(edit?.y ?? 0)} onChange={(value) => setNode({ y: round(pxToUnit(value)) || undefined })} suffix="Δ" />
                  <NumberField name="Scale" value={Math.round((edit?.s ?? 1) * 100)} onChange={(value) => setNode({ s: clamp(value, 10, 800) / 100 === 1 ? undefined : clamp(value, 10, 800) / 100 })} suffix="%" />
                  <NumberField name="Rotate" value={edit?.r ?? 0} onChange={(value) => setNode({ r: clamp(value, -180, 180) || undefined })} suffix="°" />
                </div>
              )}
              {selection.kind === "node" && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selection.path.includes(".") && (
                    <button type="button" className={pill} onClick={() => setUi({ selection: { kind: "node", path: selection.path.split(".").slice(0, -1).join(".") } })} title="Select the group around it (⇧Enter)">
                      Select group
                    </button>
                  )}
                  {element && element.children.length > 0 && !isTextElement(element) && (
                    <button type="button" className={pill} onClick={() => setUi({ selection: { kind: "node", path: `${selection.path}.0` } })} title="Select inside (Enter)">
                      Select inside
                    </button>
                  )}
                </div>
              )}
            </Section>

            {textual && (
              <Section title="Text">
                <div className="space-y-2.5">
                  <FontPicker value={font} onError={setError} onPick={(family) => applyFont(id, selection, tag, family)} />
                  <div className="grid grid-cols-[1fr_1.3fr] gap-1.5">
                    <NumberField name="Size" value={Math.round(size * PX)} onChange={(value) => set({ size: round(clamp(value, 6, 400) / PX, 3) })} suffix="px" />
                    <select
                      value={String(WEIGHTS.reduce((best, [w]) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), 400 as number))}
                      onChange={(event) => set({ weight: Number(event.target.value) })}
                      className="rounded-md border border-white/10 bg-[#111111] px-2 py-1.5 text-[12px] text-[#F2F2F2] outline-none focus:border-[#0D99FF]"
                      aria-label="Weight"
                    >
                      {WEIGHTS.map(([value, name]) => (
                        <option key={value} value={value}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {layer && (
                    <div className="grid grid-cols-[auto_1fr] items-center gap-1.5">
                      <div className="flex rounded-md border border-white/10 bg-[#111111] p-0.5" role="radiogroup" aria-label="Align">
                        {(["left", "center", "right"] as const).map((align) => (
                          <button
                            key={align}
                            type="button"
                            role="radio"
                            aria-checked={(layer.align ?? "left") === align}
                            onClick={() => setLayer({ align })}
                            className={`rounded px-2 py-1 text-[11px] ${(layer.align ?? "left") === align ? "bg-[#2C2C2C] text-white" : "text-[#8A8A8A] hover:text-white"}`}
                          >
                            {align === "left" ? "Left" : align === "center" ? "Center" : "Right"}
                          </button>
                        ))}
                      </div>
                      <NumberField name="Line" value={layer.line ?? 1.15} step={0.05} onChange={(value) => setLayer({ line: clamp(value, 0.7, 3) })} />
                    </div>
                  )}
                  <div>
                    <span className={label}>Colour</span>
                    <ColorField value={color} onChange={(value) => set({ color: value })} />
                  </div>
                  <button type="button" className={`${pill} w-full`} onClick={() => setUi({ editing: selection })}>
                    <Icon name="edit" className="size-3.5" /> Edit text
                  </button>
                </div>
              </Section>
            )}

            {image && (
              <Section title="Image">
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={pill} onClick={() => imageInput.current?.click()}>
                    <Icon name="upload" className="size-3.5" /> {layer?.image || edit?.src || element ? "Replace image" : "Upload image"}
                  </button>
                  {layer?.image && (
                    <button type="button" className={pill} onClick={() => setLayer({ image: null })}>
                      Back to placeholder
                    </button>
                  )}
                  {edit?.src && (
                    <button type="button" className={pill} onClick={() => setNode({ src: undefined })}>
                      Original image
                    </button>
                  )}
                </div>
                <input ref={imageInput} type="file" accept="image/*" className="sr-only" onChange={(event) => { uploadInto(event.target.files?.[0]); event.target.value = "" }} />
                {layer && (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex rounded-md border border-white/10 bg-[#111111] p-0.5" role="radiogroup" aria-label="Fit">
                      {(["cover", "contain"] as const).map((fit) => (
                        <button
                          key={fit}
                          type="button"
                          role="radio"
                          aria-checked={(layer.fit ?? "cover") === fit}
                          onClick={() => setLayer({ fit })}
                          className={`flex-1 rounded px-2 py-1 text-[11px] ${(layer.fit ?? "cover") === fit ? "bg-[#2C2C2C] text-white" : "text-[#8A8A8A] hover:text-white"}`}
                        >
                          {fit === "cover" ? "Fill (crop)" : "Fit (whole image)"}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <NumberField name="Corner" value={unitToPx(layer.radius ?? 0)} onChange={(value) => setLayer({ radius: round(Math.max(0, pxToUnit(value))) })} suffix="px" />
                      {!layer.image && (
                        <input
                          value={layer.label ?? ""}
                          onChange={(event) => setLayer({ label: event.target.value.slice(0, 40) })}
                          placeholder="Label"
                          aria-label="Placeholder label"
                          className="min-w-0 rounded-md border border-white/10 bg-[#111111] px-2 py-1.5 text-[12px] text-[#F2F2F2] outline-none focus:border-[#0D99FF]"
                        />
                      )}
                    </div>
                  </div>
                )}
              </Section>
            )}

            {layer?.kind === "shape" && (
              <Section title="Fill">
                <ColorField value={layer.fill ?? BLUE} onChange={(value) => setLayer({ fill: value })} />
                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  {!layer.ellipse && <NumberField name="Corner" value={unitToPx(layer.radius ?? 0)} onChange={(value) => setLayer({ radius: round(Math.max(0, pxToUnit(value))) })} suffix="px" />}
                  <button type="button" className={pill} onClick={() => setLayer({ ellipse: !layer.ellipse })}>
                    {layer.ellipse ? "Make rectangle" : "Make ellipse"}
                  </button>
                </div>
              </Section>
            )}

            <Section title="Arrange">
              <div className="flex flex-wrap gap-1.5">
                {layer && (
                  <>
                    <button type="button" className={pill} onClick={() => (remember(id, true), moveLayer(id, layer.id, 1))} title="Bring forward (])">
                      Forward
                    </button>
                    <button type="button" className={pill} onClick={() => (remember(id, true), moveLayer(id, layer.id, -1))} title="Send backward ([)">
                      Backward
                    </button>
                    <button
                      type="button"
                      className={pill}
                      onClick={() => {
                        remember(id, true)
                        const copy = { ...layer, id: newLayerId(), x: round(layer.x + 2), y: round(layer.y + 2) }
                        addLayer(id, copy)
                        setUi({ selection: { kind: "layer", id: copy.id } })
                      }}
                      title="Duplicate (⌘D)"
                    >
                      Duplicate
                    </button>
                    <button type="button" className={`${pill} hover:border-[#F24822] hover:text-[#F24822]`} onClick={() => (remember(id, true), removeLayer(id, layer.id), setUi({ selection: null }))} title="Delete">
                      Delete
                    </button>
                  </>
                )}
                {selection.kind === "node" && (
                  <>
                    <button type="button" className={pill} onClick={() => (remember(id, true), updateNode(id, selection.path, tag, { hide: true }), setUi({ selection: null }))} title="Hide it (Delete). Bring it back from Slide → Show hidden.">
                      Hide
                    </button>
                    <button type="button" className={pill} disabled={!edit} onClick={() => (remember(id, true), resetNode(id, selection.path))} title="Undo every canvas edit on this element">
                      <Icon name="reset" className="size-3.5" /> Original
                    </button>
                  </>
                )}
              </div>
            </Section>
          </>
        )}

        {doc.layers.length > 0 && (
          <Section title="Added on this slide">
            <ul className="-mx-1 space-y-0.5">
              {[...doc.layers].reverse().map((item) => {
                const active = selection?.kind === "layer" && selection.id === item.id
                const name =
                  item.kind === "text"
                    ? `“${(item.text || "Text").replace(/\s+/g, " ").slice(0, 28)}”`
                    : item.kind === "image"
                      ? item.image
                        ? "Image"
                        : `Placeholder · ${item.label || "Image"}`
                      : item.ellipse
                        ? "Ellipse"
                        : "Rectangle"
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setUi({ selection: { kind: "layer", id: item.id }, editing: null })}
                      className={`flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[12px] ${active ? "bg-[#0D99FF]/20 text-white" : "text-[#BDBDBD] hover:bg-white/5 hover:text-white"}`}
                    >
                      <span className="w-3 text-center text-[11px] text-[#7E7E7E]">{item.kind === "text" ? "T" : item.kind === "image" ? "▣" : item.ellipse ? "○" : "□"}</span>
                      <span className="truncate">{name}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Section>
        )}

        <section className="px-4 py-3.5 text-[11px] leading-relaxed text-[#7E7E7E]">
          <p>
            <kbd className="text-[#BDBDBD]">T</kbd> text · <kbd className="text-[#BDBDBD]">R</kbd> rectangle · <kbd className="text-[#BDBDBD]">O</kbd> ellipse · arrows nudge (⇧ ×10) · ⌘D duplicate · ⌘Z undo · ⇧ while moving: straight · ⌘ while moving: no snapping · Esc deselect / done.
          </p>
          <p className="mt-2">The slide underneath stays as it was designed; edits sit on top and can be reset any time.</p>
        </section>
      </div>
      {error && (
        <p role="alert" className="border-t border-[#F24822]/40 bg-[#F24822]/10 px-4 py-2.5 text-[12px] text-[#FFB4A6]">
          {error}
        </p>
      )}
    </aside>
  )
}

/** Leaving edit mode: save what is pending and clear the selection. */
export function leaveCanvas() {
  flushCanvas()
  setUi({ selection: null, editing: null })
}

