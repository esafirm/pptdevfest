import { useSyncExternalStore } from "react"
import { REVIEW_API } from "./api"

/*
 * Live text fixes ("Fix now"). Each override swaps one exact visible string on a
 * slide for a new one (kind "text"), or replaces a slide's speaker notes (kind
 * "note"). They come from the API, apply to every open deck at once, and are
 * cached in this browser so the deck still shows them if the venue wifi drops.
 * Claude later folds them into the source (deck.tsx) and clears them.
 */

export type Override = {
  id: string
  slide: string
  kind: "text" | "note"
  from_text: string
  to_text: string
  thread: string | null
  created_at: string
}

export type Edit = { from: string; to: string }

/** A suggestion being looked at: shown on this screen only, until Apply. */
export type Preview = { slide: string; edits: Edit[]; note: string | null } | null

const CACHE = "vpe-overrides"
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("vpe-overrides")

const readCache = (): Override[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE) || "[]")
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

let state: { overrides: Override[]; preview: Preview } = { overrides: readCache(), preview: null }
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function setState(next: Partial<typeof state>) {
  state = { ...state, ...next }
  emit()
}

export function setOverrides(list: Override[], broadcast = true) {
  setState({ overrides: list })
  try {
    localStorage.setItem(CACHE, JSON.stringify(list))
  } catch {
    // Storage blocked: the fixes still show until the page is closed.
  }
  if (broadcast) channel?.postMessage(list)
}

channel?.addEventListener("message", (event) => {
  if (Array.isArray(event.data)) setOverrides(event.data, false)
})

export function setPreview(preview: Preview) {
  setState({ preview })
}

let inFlight: Promise<void> | null = null
export function refreshOverrides() {
  inFlight ??= fetch(`${REVIEW_API}/overrides`, { headers: { "content-type": "application/json" } })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (data && Array.isArray(data.overrides)) setOverrides(data.overrides)
    })
    .catch(() => {
      // Offline: keep the cached fixes.
    })
    .finally(() => {
      inFlight = null
    })
  return inFlight
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOverrideState() {
  return useSyncExternalStore(subscribe, () => state)
}

/** exact original string -> replacement, for one slide (a preview wins over saved fixes). */
export function textMap(current: typeof state, slide: string) {
  const map = new Map<string, string>()
  for (const item of current.overrides) if (item.slide === slide && item.kind === "text") map.set(item.from_text, item.to_text)
  if (current.preview?.slide === slide) for (const edit of current.preview.edits) map.set(edit.from, edit.to)
  return map
}

export function noteFor(current: typeof state, slide: string, fallback: string) {
  if (current.preview?.slide === slide && current.preview.note) return current.preview.note
  return current.overrides.find((item) => item.slide === slide && item.kind === "note")?.to_text ?? fallback
}

/* ------------------------------------------------------------ DOM side */

// Per text node: the text React rendered, and what we last wrote, so a fix can be
// undone and React's own updates (interactive slides) are picked up again.
const originals = new WeakMap<Text, string>()
const written = new WeakMap<Text, string>()

function textNodes(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text)
  return nodes
}

function originalOf(node: Text) {
  const current = node.nodeValue ?? ""
  if (!originals.has(node) || written.get(node) !== current) originals.set(node, current)
  return originals.get(node) as string
}

export function applyTexts(root: Element, map: Map<string, string>) {
  for (const node of textNodes(root)) {
    const original = originalOf(node)
    const key = original.trim()
    const to = key ? map.get(key) : undefined
    const desired = to === undefined ? original : original.replace(key, to)
    if (node.nodeValue !== desired) node.nodeValue = desired
    written.set(node, desired)
  }
}

/** The slide's strings as viewers see them now -> the original string they came from. */
export function slideTexts(root: Element) {
  const pairs = new Map<string, string>()
  for (const node of textNodes(root)) {
    const original = originalOf(node).trim()
    const visible = (node.nodeValue ?? "").trim()
    if (visible.length >= 2 && /\p{L}/u.test(visible) && !pairs.has(visible)) pairs.set(visible, original)
  }
  return pairs
}
