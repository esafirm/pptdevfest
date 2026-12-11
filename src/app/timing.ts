import { useCallback, useSyncExternalStore } from "react"
import { readLocal, writeLocal } from "./api"

/*
 * How long the talk will take, estimated per slide from what is said and what is shown:
 *   speaking   words in the speaker notes ÷ pace × notes style
 *              (notes are usually cues: you say more than what is written)
 *   reading    + 0.2 s per word on the slide, at most 30 s (the room reads before you talk over it)
 *   pictures   + 8 s per image (screenshots get looked at)
 *   change     + 5 s to move to the slide
 * Words on each slide are counted from the rendered slide (SlideMeter), so edited text,
 * edited notes and added slides all count.
 */

export const PACES = [
  { wpm: 120, label: "Calm" },
  { wpm: 140, label: "Normal" },
  { wpm: 160, label: "Fast" },
] as const
export const STYLES = [
  { factor: 1, label: "Script", hint: "you say the notes as written" },
  { factor: 2, label: "Cues", hint: "you expand each note" },
  { factor: 3, label: "Keywords", hint: "notes are just prompts" },
] as const

export const READ_PER_WORD = 0.2
export const READ_MAX = 30
export const PER_IMAGE = 8
export const TRANSITION = 5

export type TimingSettings = { wpm: number; factor: number }
export type SlideStats = { words: number; images: number }
export type Estimate = { seconds: number; speak: number; read: number; images: number; change: number; noteWords: number; slideWords: number }

export const countWords = (text: string) => (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? []).length

export function estimateSlide(note: string, stats: SlideStats | undefined, settings: TimingSettings): Estimate {
  const noteWords = countWords(note)
  const slideWords = stats?.words ?? 0
  const speak = (noteWords / settings.wpm) * 60 * settings.factor
  const read = Math.min(READ_MAX, slideWords * READ_PER_WORD)
  const images = (stats?.images ?? 0) * PER_IMAGE
  return { seconds: speak + read + images + TRANSITION, speak, read, images, change: TRANSITION, noteWords, slideWords }
}

/** 75 → "1:15"; negative numbers keep their sign. */
export function clock(seconds: number) {
  const sign = seconds < 0 ? "-" : ""
  const total = Math.round(Math.abs(seconds))
  return `${sign}${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

/* ------------------------------------------------------------ settings (per browser) */

const SETTINGS_KEY = "vpe-timing"
const DEFAULT_SETTINGS: TimingSettings = { wpm: 140, factor: 2 }

function readSettings(): TimingSettings {
  try {
    const parsed = JSON.parse(readLocal(SETTINGS_KEY) || "{}")
    const wpm = PACES.some((pace) => pace.wpm === parsed.wpm) ? parsed.wpm : DEFAULT_SETTINGS.wpm
    const factor = STYLES.some((style) => style.factor === parsed.factor) ? parsed.factor : DEFAULT_SETTINGS.factor
    return { wpm, factor }
  } catch {
    return DEFAULT_SETTINGS
  }
}

let settings = readSettings()
const settingsListeners = new Set<() => void>()
const subscribeSettings = (listener: () => void) => {
  settingsListeners.add(listener)
  return () => settingsListeners.delete(listener)
}

// The presenter window follows changes made in the deck window.
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.key !== SETTINGS_KEY) return
    settings = readSettings()
    for (const listener of settingsListeners) listener()
  })

export function useTimingSettings() {
  const current = useSyncExternalStore(subscribeSettings, () => settings)
  const update = useCallback((next: Partial<TimingSettings>) => {
    settings = { ...settings, ...next }
    writeLocal(SETTINGS_KEY, JSON.stringify(settings))
    for (const listener of settingsListeners) listener()
  }, [])
  return [current, update] as const
}

/* ------------------------------------------------------------ words on each slide */

let stats = new Map<string, SlideStats>()
const statsListeners = new Set<() => void>()

export function setSlideStats(next: Map<string, SlideStats>) {
  stats = next
  for (const listener of statsListeners) listener()
}

export function useSlideStats() {
  return useSyncExternalStore(
    (listener) => {
      statsListeners.add(listener)
      return () => statsListeners.delete(listener)
    },
    () => stats,
  )
}
