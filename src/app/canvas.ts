import { useSyncExternalStore } from "react"
import { REVIEW_API, apiCall, clientId, nameHeader, readLocal, writeLocal } from "./api"

/*
 * Canvas edits ("Edit canvas", like Canva / Figma) on any slide, saved for everyone.
 *
 * Slides stay as they are written in deck.tsx. Edits live in a separate layer per slide:
 *   nodes   changes to elements the slide already has (move, scale, rotate, hide,
 *           text, font, size, weight, colour, replaced image), keyed by the element's
 *           position in the slide's DOM ("2.0.1") and checked against its tag name
 *   layers  new elements on top of the slide: text boxes, image placeholders, shapes
 * A slide without edits renders exactly as before, and "Reset" drops the edits again.
 *
 * Units: 1 = 1% of the slide's width (the deck's cqw units). The slide is 100 × 56.25.
 * Storage: the API (D1, tables canvas / canvas_images / canvas_fonts) with a browser
 * cache, or this browser only in the preview build (VITE_CANVAS_LOCAL=1 or ?canvas=local).
 */

export const SLIDE_W = 100
export const SLIDE_H = 56.25
/** Panel numbers are shown in px of a 1920 × 1080 slide. */
export const PX = 19.2

export type NodeEdit = {
  tag: string
  x?: number
  y?: number
  s?: number
  r?: number
  hide?: boolean
  text?: string
  font?: string
  size?: number
  weight?: number
  color?: string
  src?: string
}

export type LayerKind = "text" | "image" | "shape" | "clone"

export type Layer = {
  id: string
  kind: LayerKind
  x: number
  y: number
  w: number
  h: number
  r: number
  o?: number
  text?: string
  font?: string
  size?: number
  weight?: number
  color?: string
  align?: "left" | "center" | "right"
  line?: number
  /** letter-spacing in em */
  track?: number
  image?: string | null
  fit?: "cover" | "contain"
  label?: string
  fill?: string
  radius?: number
  ellipse?: boolean
  /** clone: a live copy of one of a slide's own elements (slide id, element path, tag, natural size). */
  from?: string
  path?: string
  tag?: string
  sw?: number
  sh?: number
}

export type CanvasDoc = { nodes: Record<string, NodeEdit>; layers: Layer[] }

export type DeckFont = { id: string; family: string; source: "google" | "upload"; format?: string; updated_at?: string }

export const EMPTY_DOC: CanvasDoc = Object.freeze({ nodes: {}, layers: [] }) as CanvasDoc

export const CANVAS_LOCAL =
  import.meta.env.VITE_CANVAS_LOCAL === "1" ||
  (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("canvas") === "local")

export const isEmptyDoc = (doc: CanvasDoc | undefined) => !doc || (doc.layers.length === 0 && Object.keys(doc.nodes).length === 0)

/* ------------------------------------------------------------ fonts */

/** The deck's own self-hosted fonts. */
export const DECK_FONTS = ["Funnel Sans", "Inter", "Geist Mono"]

/** A short list to pick from; any other Google Font can be typed in. */
export const GOOGLE_FONTS = [
  "Space Grotesk",
  "DM Sans",
  "Manrope",
  "Plus Jakarta Sans",
  "Poppins",
  "Montserrat",
  "Outfit",
  "Sora",
  "Urbanist",
  "Work Sans",
  "Figtree",
  "Onest",
  "Instrument Sans",
  "Bricolage Grotesque",
  "Syne",
  "Archivo",
  "Lexend",
  "Rubik",
  "IBM Plex Sans",
  "IBM Plex Mono",
  "JetBrains Mono",
  "Space Mono",
  "Playfair Display",
  "Fraunces",
  "DM Serif Display",
  "Instrument Serif",
  "Lora",
  "Libre Baskerville",
  "Bebas Neue",
  "Anton",
  "Caveat",
  "Permanent Marker",
]

export const FONT_NAME = /^[A-Za-z0-9][A-Za-z0-9 \-]{0,47}$/

const fallbackFor = (family: string) => (/mono|code/i.test(family) ? "ui-monospace, monospace" : "system-ui, sans-serif")

/** CSS font-family for a chosen font. */
export const fontStack = (family: string) => `"${family.replace(/"/g, "")}", ${fallbackFor(family)}`

const googleUrl = (family: string, axis: string) =>
  `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}${axis}&display=swap`

const loadedGoogle = new Set<string>()
/** Adds a Google Font's stylesheet once; falls back to fewer weights when a family has fewer. */
export function loadGoogleFont(family: string) {
  if (typeof document === "undefined" || !FONT_NAME.test(family) || loadedGoogle.has(family)) return
  loadedGoogle.add(family)
  const attempts = [":wght@300;400;500;600;700;800", ":wght@400;700", ""]
  const tryAt = (at: number) => {
    const link = document.createElement("link")
    link.rel = "stylesheet"
    link.href = googleUrl(family, attempts[at])
    link.dataset.canvasFont = family
    link.onerror = () => {
      link.remove()
      if (at + 1 < attempts.length) tryAt(at + 1)
    }
    document.head.appendChild(link)
  }
  tryAt(0)
}

const previewed = new Set<string>()
/** Just enough of a Google Font to draw its own name in the picker. */
export function previewGoogleFont(family: string) {
  if (typeof document === "undefined" || !FONT_NAME.test(family) || previewed.has(family) || loadedGoogle.has(family)) return
  previewed.add(family)
  const link = document.createElement("link")
  link.rel = "stylesheet"
  link.href = `${googleUrl(family, "")}&text=${encodeURIComponent(family)}`
  link.onerror = () => link.remove()
  document.head.appendChild(link)
}

const loadedUploads = new Map<string, string>()
function loadUploadedFont(font: DeckFont) {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return
  const source = CANVAS_LOCAL ? localFonts()[font.id] : `${REVIEW_API}/canvas/fonts/${font.id}?v=${encodeURIComponent(font.updated_at ?? "")}`
  if (!source || loadedUploads.get(font.id) === source) return
  loadedUploads.set(font.id, source)
  const face = new FontFace(font.family, `url(${JSON.stringify(source)})`, { display: "swap" })
  face
    .load()
    .then((loaded) => document.fonts.add(loaded))
    .catch(() => loadedUploads.delete(font.id))
}

function ensureFonts(fonts: DeckFont[]) {
  for (const font of fonts) {
    if (font.source === "google") loadGoogleFont(font.family)
    else loadUploadedFont(font)
  }
}

/* ------------------------------------------------------------ store */

type State = { docs: Record<string, CanvasDoc>; fonts: DeckFont[]; version: number; error: string; saving: number }

const CACHE = "vpe-canvas"
const LOCAL_IMAGES = "vpe-canvas-images"
const LOCAL_FONTS = "vpe-canvas-fontdata"
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("vpe-canvas")

function readCache(): Pick<State, "docs" | "fonts"> {
  try {
    const parsed = JSON.parse(readLocal(CACHE) || "{}")
    return {
      docs: parsed && typeof parsed.docs === "object" && parsed.docs ? parsed.docs : {},
      fonts: Array.isArray(parsed?.fonts) ? parsed.fonts : [],
    }
  } catch {
    return { docs: {}, fonts: [] }
  }
}

let state: State = { ...readCache(), version: 0, error: "", saving: 0 }
const listeners = new Set<() => void>()

function setState(next: Partial<State>, broadcast = false) {
  state = { ...state, ...next, version: state.version + 1 }
  if (next.docs || next.fonts) {
    writeLocal(CACHE, JSON.stringify({ docs: state.docs, fonts: state.fonts }))
    if (broadcast) channel?.postMessage({ docs: state.docs, fonts: state.fonts })
  }
  if (next.fonts) ensureFonts(state.fonts)
  for (const listener of listeners) listener()
}

channel?.addEventListener("message", (event) => {
  const data = event.data
  if (data && typeof data.docs === "object" && Array.isArray(data.fonts)) setState({ docs: data.docs, fonts: data.fonts })
})

ensureFonts(state.fonts)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useCanvas() {
  return useSyncExternalStore(subscribe, () => state)
}

export function useCanvasDoc(slide: string) {
  return useSyncExternalStore(subscribe, () => state.docs[slide] ?? EMPTY_DOC)
}

/** Changes whenever any slide's canvas changes (for things that measure slides). */
export function useCanvasVersion() {
  return useSyncExternalStore(subscribe, () => state.version)
}

export const canvasDoc = (slide: string) => state.docs[slide] ?? EMPTY_DOC
export const canvasFonts = () => state.fonts

/* ------------------------------------------------------------ saving */

const dirty = new Map<string, number>() // slide -> time of the last local change
const timers = new Map<string, number>()
const SAVE_AFTER = 450

/** Change one slide's canvas here at once; it is saved for everyone shortly after. */
export function setDoc(slide: string, doc: CanvasDoc) {
  const docs = { ...state.docs }
  if (isEmptyDoc(doc)) delete docs[slide]
  else docs[slide] = doc
  setState({ docs }, true)
  if (CANVAS_LOCAL) return
  dirty.set(slide, Date.now())
  window.clearTimeout(timers.get(slide))
  timers.set(slide, window.setTimeout(() => void save(slide), SAVE_AFTER))
}

async function save(slide: string) {
  timers.delete(slide)
  const started = dirty.get(slide) ?? 0
  const doc = canvasDoc(slide)
  setState({ saving: state.saving + 1 })
  try {
    if (isEmptyDoc(doc)) await apiCall(`/canvas/${encodeURIComponent(slide)}`, { method: "DELETE" })
    else await apiCall(`/canvas/${encodeURIComponent(slide)}`, { method: "POST", body: JSON.stringify({ doc }) })
    if ((dirty.get(slide) ?? 0) === started) dirty.delete(slide)
    if (state.error) setState({ error: "" })
  } catch (failure) {
    setState({ error: failure instanceof Error ? failure.message : "Could not save the canvas." })
  } finally {
    setState({ saving: Math.max(0, state.saving - 1) })
  }
}

/** Saves anything still waiting (before leaving edit mode). */
export function flushCanvas() {
  for (const [slide, timer] of timers) {
    window.clearTimeout(timer)
    void save(slide)
  }
}

let inFlight: Promise<void> | null = null
/** Fetch everyone's canvas edits and fonts. Slides being edited here keep the local version. */
export function refreshCanvas() {
  if (CANVAS_LOCAL) return Promise.resolve()
  inFlight ??= fetch(`${REVIEW_API}/canvas`)
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (!data || !Array.isArray(data.docs) || !Array.isArray(data.fonts)) return
      const docs: Record<string, CanvasDoc> = {}
      for (const row of data.docs) if (row && typeof row.slide === "string" && row.doc) docs[row.slide] = row.doc
      const recent = Date.now() - 4000
      for (const [slide, at] of dirty) {
        if (at < recent && !timers.has(slide)) continue
        if (state.docs[slide]) docs[slide] = state.docs[slide]
        else delete docs[slide]
      }
      if (JSON.stringify(docs) === JSON.stringify(state.docs) && JSON.stringify(data.fonts) === JSON.stringify(state.fonts)) return
      setState({ docs, fonts: data.fonts }, true)
    })
    .catch(() => {
      // Offline: keep the cached canvas.
    })
    .finally(() => {
      inFlight = null
    })
  return inFlight
}

/* ------------------------------------------------------------ images */

function localImages(): Record<string, string> {
  try {
    return JSON.parse(readLocal(LOCAL_IMAGES) || "{}") || {}
  } catch {
    return {}
  }
}

function localFonts(): Record<string, string> {
  try {
    return JSON.parse(readLocal(LOCAL_FONTS) || "{}") || {}
  } catch {
    return {}
  }
}

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error("Could not read the file."))
    reader.readAsDataURL(blob)
  })

export const IMAGE_ID = /^(local-)?[a-z0-9]{8,32}$/

/** Where a canvas image is served from. */
export function canvasImageUrl(id: string | null | undefined) {
  if (!id || !IMAGE_ID.test(id)) return null
  if (id.startsWith("local-")) return localImages()[id] ?? null
  return `${REVIEW_API}/canvas/images/${id}`
}

/** Longest side 1600 px; PNGs stay PNG (transparency) when small enough, the rest JPEG. */
export async function prepareImage(file: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (JPG, PNG or WebP).")
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error("That image could not be opened. Try a JPG or PNG."))
      element.src = url
    })
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext("2d")
    if (!context) throw new Error("This browser can't resize images.")
    const size = { width: canvas.width, height: canvas.height }
    if (file.type === "image/png" || file.type === "image/webp" || file.type === "image/gif") {
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
      if (png && png.size <= 880_000) return { blob: png, ...size }
      context.clearRect(0, 0, canvas.width, canvas.height)
    }
    context.fillStyle = "#FFFFFF"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.86, 0.76, 0.62, 0.5]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality))
      if (blob && blob.size <= 880_000) return { blob, ...size }
    }
    throw new Error("The image is still too large after resizing.")
  } finally {
    URL.revokeObjectURL(url)
  }
}

const randomId = (length = 16) => {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return [...bytes].map((byte) => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join("")
}

export const newLayerId = () => `l${randomId(9)}`

/** Upload an image for the canvas; returns its id and pixel size. */
export async function uploadCanvasImage(file: Blob) {
  const prepared = await prepareImage(file)
  if (CANVAS_LOCAL) {
    const id = `local-${randomId(12)}`
    const images = localImages()
    images[id] = await blobToDataUrl(prepared.blob)
    try {
      localStorage.setItem(LOCAL_IMAGES, JSON.stringify(images))
    } catch {
      throw new Error("This browser's storage is full. Remove a few images from the preview.")
    }
    return { id, width: prepared.width, height: prepared.height }
  }
  const key = readLocal("vpe-review-key")
  const response = await fetch(`${REVIEW_API}/canvas/images`, {
    method: "POST",
    headers: {
      "content-type": prepared.blob.type,
      "x-client-id": clientId(),
      ...(key ? { "x-review-key": key } : {}),
      ...nameHeader(),
    },
    body: prepared.blob,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Upload failed (${response.status}).`)
  return { id: String(data.id), width: prepared.width, height: prepared.height }
}

/* ------------------------------------------------------------ fonts for everyone */

const FONT_TYPES: Record<string, string> = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" }
export const MAX_FONT_BYTES = 1_400_000

/** "brand-sans_Bold.woff2" -> "Brand Sans Bold" */
export function familyFromFile(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2")
  const clean = base.replace(/[^A-Za-z0-9 ]/g, "").replace(/\s+/g, " ").trim()
  const titled = clean.replace(/\b\w/g, (char) => char.toUpperCase())
  return (titled || "Custom Font").slice(0, 40)
}

/** Make a Google Font available on every screen (and load it here now). */
export async function addGoogleFont(family: string) {
  const name = family.trim().replace(/\s+/g, " ")
  if (!FONT_NAME.test(name)) throw new Error("Use letters, numbers, spaces or hyphens for the font name.")
  if (DECK_FONTS.includes(name) || state.fonts.some((font) => font.family.toLowerCase() === name.toLowerCase())) {
    loadGoogleFont(name)
    return name
  }
  loadGoogleFont(name)
  if (CANVAS_LOCAL) {
    setState({ fonts: [...state.fonts, { id: `g${randomId(8)}`, family: name, source: "google" }] }, true)
    return name
  }
  const data = await apiCall<{ fonts: DeckFont[] }>("/canvas/fonts", { method: "POST", body: JSON.stringify({ family: name, source: "google" }) })
  setState({ fonts: data.fonts }, true)
  return name
}

/** Upload a font file (.woff2, .woff, .ttf, .otf) for everyone; returns its family name. */
export async function uploadFont(file: File, family = familyFromFile(file.name)) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? ""
  const type = FONT_TYPES[extension]
  if (!type) throw new Error("Choose a .woff2, .woff, .ttf or .otf font file.")
  if (file.size > MAX_FONT_BYTES) throw new Error("That font file is over 1.4 MB. Use a .woff2 version.")
  const name = family.trim().replace(/\s+/g, " ")
  if (!FONT_NAME.test(name)) throw new Error("Use letters, numbers, spaces or hyphens for the font name.")
  if (CANVAS_LOCAL) {
    const id = `u${randomId(10)}`
    const fonts = localFonts()
    fonts[id] = await blobToDataUrl(new Blob([file], { type }))
    try {
      localStorage.setItem(LOCAL_FONTS, JSON.stringify(fonts))
    } catch {
      throw new Error("This browser's storage is full.")
    }
    setState({ fonts: [...state.fonts.filter((font) => font.family !== name), { id, family: name, source: "upload", format: type }] }, true)
    return name
  }
  const key = readLocal("vpe-review-key")
  const response = await fetch(`${REVIEW_API}/canvas/fonts`, {
    method: "POST",
    headers: {
      "content-type": type,
      "x-font-family": encodeURIComponent(name),
      "x-client-id": clientId(),
      ...(key ? { "x-review-key": key } : {}),
      ...nameHeader(),
    },
    body: file,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Upload failed (${response.status}).`)
  setState({ fonts: data.fonts }, true)
  return name
}

export async function removeFont(id: string) {
  if (CANVAS_LOCAL) {
    setState({ fonts: state.fonts.filter((font) => font.id !== id) }, true)
    return
  }
  const data = await apiCall<{ fonts: DeckFont[] }>(`/canvas/fonts/${encodeURIComponent(id)}`, { method: "DELETE" })
  setState({ fonts: data.fonts }, true)
}

/* ------------------------------------------------------------ editor state */

export type Selection = { kind: "layer"; id: string } | { kind: "node"; path: string }

type Ui = { selected: Selection[]; editing: Selection | null }
let ui: Ui = { selected: [], editing: null }
const uiListeners = new Set<() => void>()

/** The editor state outside React (key handlers). */
export const canvasUi = () => ui

export function setUi(next: Partial<Ui>) {
  ui = { ...ui, ...next }
  for (const listener of uiListeners) listener()
}

export function useCanvasUi() {
  return useSyncExternalStore(
    (listener) => {
      uiListeners.add(listener)
      return () => uiListeners.delete(listener)
    },
    () => ui,
  )
}

/** The element the panel shows: the last one selected. */
export const primaryOf = (selected: Selection[]) => (selected.length ? selected[selected.length - 1] : null)

export const keyOf = (item: Selection) => (item.kind === "layer" ? `l:${item.id}` : `n:${item.path}`)

/* ------------------------------------------------------------ clipboard (this browser, across slides and tabs) */

const CLIPBOARD = "vpe-canvas-clipboard"
export type Clip = { from: string; layers: Layer[] }

export function setClipboard(clip: Clip) {
  writeLocal(CLIPBOARD, JSON.stringify(clip))
}

export function readClipboard(): Clip | null {
  try {
    const parsed = JSON.parse(readLocal(CLIPBOARD) || "null")
    return parsed && Array.isArray(parsed.layers) && typeof parsed.from === "string" ? parsed : null
  } catch {
    return null
  }
}

export const sameSelection = (a: Selection | null, b: Selection | null) =>
  Boolean(a && b && a.kind === b.kind && (a.kind === "layer" ? a.id === (b as { id: string }).id : a.path === (b as { path: string }).path))

/* ------------------------------------------------------------ undo */

const past = new Map<string, string[]>()
const future = new Map<string, string[]>()
const lastPush = new Map<string, number>()

/** Remember the slide's canvas before a change (merges changes less than half a second apart). */
export function remember(slide: string, force = false) {
  const now = Date.now()
  if (!force && now - (lastPush.get(slide) ?? 0) < 500) {
    lastPush.set(slide, now)
    return
  }
  lastPush.set(slide, now)
  const stack = past.get(slide) ?? []
  stack.push(JSON.stringify(canvasDoc(slide)))
  if (stack.length > 100) stack.shift()
  past.set(slide, stack)
  future.set(slide, [])
}

export function undo(slide: string) {
  const stack = past.get(slide)
  const previous = stack?.pop()
  if (!previous) return false
  const redo = future.get(slide) ?? []
  redo.push(JSON.stringify(canvasDoc(slide)))
  future.set(slide, redo)
  lastPush.set(slide, 0)
  setDoc(slide, JSON.parse(previous))
  return true
}

export function redo(slide: string) {
  const stack = future.get(slide)
  const next = stack?.pop()
  if (!next) return false
  const undoStack = past.get(slide) ?? []
  undoStack.push(JSON.stringify(canvasDoc(slide)))
  past.set(slide, undoStack)
  lastPush.set(slide, 0)
  setDoc(slide, JSON.parse(next))
  return true
}

export const canUndo = (slide: string) => (past.get(slide)?.length ?? 0) > 0
export const canRedo = (slide: string) => (future.get(slide)?.length ?? 0) > 0

/* ------------------------------------------------------------ changing a doc */

export function updateLayer(slide: string, id: string, patch: Partial<Layer>) {
  const doc = canvasDoc(slide)
  setDoc(slide, { ...doc, layers: doc.layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)) })
}

export function updateNode(slide: string, path: string, tag: string, patch: Partial<NodeEdit>) {
  const doc = canvasDoc(slide)
  const current = doc.nodes[path] ?? { tag }
  const next: NodeEdit = { ...current, ...patch, tag }
  for (const key of Object.keys(next) as (keyof NodeEdit)[]) if (next[key] === undefined) delete next[key]
  const nodes = { ...doc.nodes }
  if (Object.keys(next).length <= 1) delete nodes[path]
  else nodes[path] = next
  setDoc(slide, { ...doc, nodes })
}

export function resetNode(slide: string, path: string) {
  const doc = canvasDoc(slide)
  const nodes = { ...doc.nodes }
  delete nodes[path]
  setDoc(slide, { ...doc, nodes })
}

export function addLayer(slide: string, layer: Layer) {
  const doc = canvasDoc(slide)
  setDoc(slide, { ...doc, layers: [...doc.layers, layer] })
}

export function addLayers(slide: string, layers: Layer[]) {
  const doc = canvasDoc(slide)
  setDoc(slide, { ...doc, layers: [...doc.layers, ...layers] })
}

export function removeLayers(slide: string, ids: string[]) {
  const doc = canvasDoc(slide)
  setDoc(slide, { ...doc, layers: doc.layers.filter((layer) => !ids.includes(layer.id)) })
}

/** Several changes at once (moving a multi-selection): one save, one undo step. */
export function patchMany(slide: string, layers: Record<string, Partial<Layer>>, nodes: Record<string, { tag: string; patch: Partial<NodeEdit> }>) {
  const doc = canvasDoc(slide)
  const nextNodes = { ...doc.nodes }
  for (const [path, { tag, patch }] of Object.entries(nodes)) {
    const next: NodeEdit = { ...(nextNodes[path] ?? { tag }), ...patch, tag }
    for (const key of Object.keys(next) as (keyof NodeEdit)[]) if (next[key] === undefined) delete next[key]
    if (Object.keys(next).length <= 1) delete nextNodes[path]
    else nextNodes[path] = next
  }
  setDoc(slide, { nodes: nextNodes, layers: doc.layers.map((layer) => (layers[layer.id] ? { ...layer, ...layers[layer.id] } : layer)) })
}

export function removeLayer(slide: string, id: string) {
  const doc = canvasDoc(slide)
  setDoc(slide, { ...doc, layers: doc.layers.filter((layer) => layer.id !== id) })
}

export function moveLayer(slide: string, id: string, by: number) {
  const doc = canvasDoc(slide)
  const at = doc.layers.findIndex((layer) => layer.id === id)
  const to = Math.max(0, Math.min(doc.layers.length - 1, by === Infinity ? doc.layers.length - 1 : by === -Infinity ? 0 : at + by))
  if (at < 0 || to === at) return
  const layers = [...doc.layers]
  const [layer] = layers.splice(at, 1)
  layers.splice(to, 0, layer)
  setDoc(slide, { ...doc, layers })
}

export function resetSlide(slide: string) {
  setDoc(slide, { nodes: {}, layers: [] })
}

/* ------------------------------------------------------------ applying node edits to a slide */

/** "2.0.1": element child indexes from the slide root down to the element. */
export function pathOf(element: Element, root: Element): string | null {
  const parts: number[] = []
  let current: Element | null = element
  while (current && current !== root) {
    const parent: Element | null = current.parentElement
    if (!parent) return null
    parts.unshift(Array.prototype.indexOf.call(parent.children, current))
    current = parent
  }
  return current === root && parts.length ? parts.join(".") : null
}

export function nodeAt(root: Element, path: string): HTMLElement | null {
  let current: Element | undefined = root
  for (const part of path.split(".")) current = current?.children[Number(part)]
  return current && "style" in current ? (current as HTMLElement) : null
}

/** An element whose words can be typed over: text, optionally with line breaks, and nothing else. */
export function isTextElement(element: Element) {
  if (element instanceof SVGElement) return false
  let text = false
  for (const child of element.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (child.textContent?.trim()) text = true
    } else if (!(child instanceof HTMLBRElement)) return false
  }
  return text
}

type Record_ = {
  props: Map<string, [string, string]>
  texts?: { node: Text; data: string }[]
  src?: { src: string | null; srcset: string | null }
  base?: { translate: string; rotate: string; scale: string }
}
export type Touched = Map<HTMLElement, Record_>

const splitPair = (value: string) => {
  if (!value || value === "none") return ["0px", "0px"]
  const parts = value.split(/\s+/)
  return [parts[0] || "0px", parts[1] || "0px"]
}

function wanted(edit: NodeEdit, base: NonNullable<Record_["base"]>) {
  const props: Record<string, string> = {}
  if (edit.x || edit.y) {
    const [bx, by] = splitPair(base.translate)
    props.translate = `calc(${bx} + ${edit.x ?? 0}cqw) calc(${by} + ${edit.y ?? 0}cqw)`
  }
  if (edit.r) props.rotate = /^-?[\d.]+deg$/.test(base.rotate) ? `calc(${base.rotate} + ${edit.r}deg)` : `${edit.r}deg`
  if (edit.s && edit.s !== 1) {
    const numbers = base.scale === "none" ? [1] : base.scale.split(/\s+/).map(Number).filter((value) => Number.isFinite(value))
    props.scale = (numbers.length ? numbers : [1]).map((value) => +(value * edit.s!).toFixed(4)).join(" ")
  }
  if (edit.hide) props.visibility = "hidden"
  if (edit.font) props["font-family"] = fontStack(edit.font)
  if (edit.size) props["font-size"] = `${edit.size}cqw`
  if (edit.weight) props["font-weight"] = String(edit.weight)
  if (edit.color) {
    props.color = edit.color
    props["-webkit-text-fill-color"] = edit.color
  }
  if (edit.text !== undefined && edit.text.includes("\n")) props["white-space"] = "pre-line"
  return props
}

function restore(element: HTMLElement, record: Record_) {
  for (const [prop, [value, priority]] of record.props) {
    if (value) element.style.setProperty(prop, value, priority)
    else element.style.removeProperty(prop)
  }
  record.props.clear()
  if (record.texts) {
    for (const item of record.texts) item.node.data = item.data
    for (const child of element.children) if (child instanceof HTMLBRElement) child.style.removeProperty("display")
  }
  record.texts = undefined
  if (record.src) {
    if (record.src.src === null) element.removeAttribute("src")
    else element.setAttribute("src", record.src.src)
    if (record.src.srcset !== null) element.setAttribute("srcset", record.src.srcset)
  }
  record.src = undefined
}

/**
 * Put a slide's node edits on its rendered DOM (and take back the ones that were removed).
 * Inline styles only; React keeps owning the elements. Safe to run again and again.
 */
export function applyNodeEdits(root: HTMLElement, nodes: Record<string, NodeEdit>, touched: Touched) {
  const want = new Map<HTMLElement, NodeEdit>()
  for (const [path, edit] of Object.entries(nodes)) {
    const element = nodeAt(root, path)
    if (element && element.tagName.toLowerCase() === edit.tag) want.set(element, edit)
  }
  for (const [element, record] of touched) {
    if (!want.has(element) || !root.contains(element)) {
      restore(element, record)
      touched.delete(element)
    }
  }
  for (const [element, edit] of want) {
    let record = touched.get(element)
    if (!record) {
      const computed = getComputedStyle(element)
      record = { props: new Map(), base: { translate: computed.translate || "none", rotate: computed.rotate || "none", scale: computed.scale || "none" } }
      touched.set(element, record)
    }
    const props = wanted(edit, record.base!)
    for (const [prop] of [...record.props]) {
      if (props[prop] !== undefined) continue
      const [value, priority] = record.props.get(prop)!
      if (value) element.style.setProperty(prop, value, priority)
      else element.style.removeProperty(prop)
      record.props.delete(prop)
    }
    for (const [prop, value] of Object.entries(props)) {
      if (!record.props.has(prop)) record.props.set(prop, [element.style.getPropertyValue(prop), element.style.getPropertyPriority(prop)])
      if (element.style.getPropertyValue(prop) !== value) element.style.setProperty(prop, value)
    }
    // Text: write into the existing text nodes so React's own nodes stay in place.
    if (edit.text !== undefined && isTextElement(element)) {
      const textNodes = [...element.childNodes].filter((child): child is Text => child.nodeType === Node.TEXT_NODE)
      if (!record.texts) record.texts = textNodes.map((node) => ({ node, data: node.data }))
      textNodes.forEach((node, at) => {
        const value = at === 0 ? edit.text! : ""
        if (node.data !== value) node.data = value
      })
      for (const child of element.children) if (child instanceof HTMLBRElement) child.style.display = "none"
    } else if (record.texts) {
      for (const item of record.texts) item.node.data = item.data
      record.texts = undefined
      for (const child of element.children) if (child instanceof HTMLBRElement) child.style.removeProperty("display")
    }
    if (edit.src && element instanceof HTMLImageElement) {
      const url = canvasImageUrl(edit.src)
      if (url) {
        if (!record.src) record.src = { src: element.getAttribute("src"), srcset: element.getAttribute("srcset") }
        if (element.getAttribute("src") !== url) element.setAttribute("src", url)
        element.removeAttribute("srcset")
      }
    } else if (record.src) {
      if (record.src.src === null) element.removeAttribute("src")
      else element.setAttribute("src", record.src.src)
      if (record.src.srcset !== null) element.setAttribute("srcset", record.src.srcset)
      record.src = undefined
    }
  }
}
