import { REVIEW_API, apiCall, clientId, nameHeader, readLocal, reviewerName, writeLocal } from "./api"
import { setBundledImages, setCustomSlides, slideImageUrl } from "./deck"
import type { CustomSlide, Speaker } from "./deck"
import { setOverrides } from "./overrides"
import type { Override } from "./overrides"

/*
 * Edits made from the deck itself, saved in the API for everyone:
 *   - added slides ("Add slide"), merged into the slide list (deck.tsx)
 *   - speaker notes (stored as a "note" override for the deck's own slides,
 *     or on the added slide itself)
 * Added slides are cached in this browser so they still show offline, and shared
 * with the presenter window. Every open deck refetches when the API signals a change.
 */

const CACHE = "vpe-slides"
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("vpe-slides")

function readCache(): CustomSlide[] {
  try {
    const parsed = JSON.parse(readLocal(CACHE) || "[]")
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** The fields the slide editor sends. */
export type SlideFields = Pick<CustomSlide, "layout" | "kicker" | "title" | "body" | "note" | "speaker">

let current: CustomSlide[] = []

export function applySlides(list: CustomSlide[], broadcast = true) {
  if (JSON.stringify(list) === JSON.stringify(current)) return
  current = list
  setCustomSlides(list)
  writeLocal(CACHE, JSON.stringify(list))
  if (broadcast) channel?.postMessage(list)
  // Fetch photos now, so they are cached before the venue wifi has a say.
  for (const item of list) {
    const url = slideImageUrl(item)
    if (url && typeof Image !== "undefined") new Image().src = url
  }
}

channel?.addEventListener("message", (event) => {
  if (Array.isArray(event.data)) applySlides(event.data, false)
})

// Before the first render: show the slides this browser already knows.
applySlides(readCache(), false)

// The artifact preview cannot reach the API, so it carries a snapshot of the live deck's
// added slides, their photos and the live text fixes (src/app/preview-snapshot.json, not in
// the repo). Only the preview build loads it; the real deck never includes it.
if (import.meta.env.VITE_CANVAS_LOCAL === "1") {
  type Snapshot = { slides: CustomSlide[]; overrides: Override[]; images: Record<string, string> }
  const found = import.meta.glob<{ default: Snapshot }>("./preview-snapshot.json")
  const load = Object.values(found)[0]
  void load?.().then(({ default: snapshot }) => {
    setBundledImages(snapshot.images)
    applySlides(snapshot.slides, false)
    setOverrides(snapshot.overrides, false)
  })
}

let inFlight: Promise<void> | null = null
export function refreshSlides() {
  inFlight ??= fetch(`${REVIEW_API}/slides`)
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (data && Array.isArray(data.slides)) applySlides(data.slides)
    })
    .catch(() => {
      // Offline: keep the cached slides.
    })
    .finally(() => {
      inFlight = null
    })
  return inFlight
}

const by = () => reviewerName() || "Someone"

export async function addSlide(after: string, fields: SlideFields) {
  const data = await apiCall<{ slide: CustomSlide; slides: CustomSlide[] }>("/slides", {
    method: "POST",
    body: JSON.stringify({ after, ...fields, by: by() }),
  })
  applySlides(data.slides)
  return data.slide
}

export async function updateSlide(id: string, fields: Partial<SlideFields>) {
  const data = await apiCall<{ slides: CustomSlide[] }>(`/slides/${id}`, { method: "PATCH", body: JSON.stringify(fields) })
  applySlides(data.slides)
}

export async function deleteSlide(id: string) {
  const data = await apiCall<{ slides: CustomSlide[] }>(`/slides/${id}`, { method: "DELETE" })
  applySlides(data.slides)
}

/**
 * Shrink a photo before upload: longest side 1400 px, JPEG (keeps it well under the API's
 * 900 KB limit). Transparent PNGs get a white background.
 */
export async function preparePhoto(file: Blob): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (JPG, PNG or WebP).")
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error("That image could not be opened. Try a JPG or PNG."))
      element.src = url
    })
    const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext("2d")
    if (!context) throw new Error("This browser can't resize images.")
    context.fillStyle = "#FFFFFF"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.85, 0.75, 0.6]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality))
      if (blob && blob.size <= 880_000) return blob
    }
    throw new Error("The photo is still too large after resizing.")
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Upload (or replace) an added slide's photo for everyone. */
export async function uploadSlideImage(id: string, photo: Blob) {
  const key = readLocal("vpe-review-key")
  const response = await fetch(`${REVIEW_API}/slides/${id}/image`, {
    method: "POST",
    headers: {
      "content-type": photo.type || "image/jpeg",
      "x-client-id": clientId(),
      ...(key ? { "x-review-key": key } : {}),
      ...nameHeader(),
    },
    body: photo,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Upload failed (${response.status}).`)
  applySlides(data.slides)
}

export async function deleteSlideImage(id: string) {
  const data = await apiCall<{ slides: CustomSlide[] }>(`/slides/${id}/image`, { method: "DELETE" })
  applySlides(data.slides)
}

/** Save a slide's speaker notes for everyone. */
export async function saveNote(slide: { id: string; custom?: CustomSlide }, note: string) {
  if (slide.custom) return updateSlide(slide.id, { note })
  const data = await apiCall<{ overrides: Override[] }>("/overrides", {
    method: "POST",
    body: JSON.stringify({ slide: slide.id, edits: [], note, by: by() }),
  })
  setOverrides(data.overrides)
}

/** Back to the notes written in the deck's source. */
export async function resetNote(override: Override) {
  const query = new URLSearchParams({ id: override.id, by: by() })
  const data = await apiCall<{ overrides: Override[] }>(`/overrides?${query}`, { method: "DELETE" })
  setOverrides(data.overrides)
}

export const SPEAKERS: Speaker[] = ["Ryo", "Esa", "Ryo + Esa"]
