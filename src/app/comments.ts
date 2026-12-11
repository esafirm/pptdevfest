import { useCallback, useEffect, useRef, useState } from "react"
import { slides } from "./deck"

/*
 * Review comments, pinned per slide.
 *
 * When the deck is opened as a claude.ai Artifact, the shell offers comment
 * threads. The deck re-renders the same DOM for every slide, so the shell's
 * own CSS-path anchors would show a slide-4 comment on slide 9 too. Instead
 * the deck names each spot itself — "Slide 07 · <title> @ 42.0%, 31.5%" — and
 * tells the shell where that pin sits on the slide that is showing.
 *
 * Anywhere else (the Cloudflare Worker, localhost) `window.claude` does not
 * exist and none of this runs.
 */

type DocPoint = { x: number; y: number }
type Thread = { id: string; anchor: string; resolved: boolean; active: boolean }
type Controller = {
  compose(anchor: string, at: DocPoint, opts?: { label?: string }): Promise<{ opened: boolean }>
  placed(map: Record<string, DocPoint | null>): void
  release(): void
}
type CommentsApi = {
  customAnchors(callbacks: {
    mode: (on: boolean) => void
    threads: (list: Thread[]) => void
    reveal: (id: string) => void
    composing?: (open: boolean) => void
  }): Promise<Controller>
}

declare global {
  interface Window {
    claude?: { use: (name: string) => Promise<unknown> }
  }
}

const ANCHOR = /^Slide (\d+) · (.*) @ (\d+(?:\.\d+)?)%, (\d+(?:\.\d+)?)%$/

export function anchorFor(index: number, x: number, y: number) {
  const title = slides[index].title.slice(0, 60)
  const number = String(index + 1).padStart(2, "0")
  return `Slide ${number} · ${title} @ ${(x * 100).toFixed(1)}%, ${(y * 100).toFixed(1)}%`
}

/** Which slide and where on it; matches the title first so pins survive reordering. */
export function parseAnchor(anchor: string) {
  const match = ANCHOR.exec(anchor)
  if (!match) return null
  const [, number, title, x, y] = match
  const byTitle = slides.findIndex((slide) => slide.title.slice(0, 60) === title)
  const slide = byTitle >= 0 ? byTitle : Number(number) - 1
  if (slide < 0 || slide >= slides.length) return null
  return { slide, x: Number(x) / 100, y: Number(y) / 100 }
}

export function useSlideComments(
  index: number,
  go: (index: number) => void,
  slideEl: () => HTMLElement | null,
) {
  const [ready, setReady] = useState(false)
  const [commenting, setCommenting] = useState(false)
  const controller = useRef<Controller | null>(null)
  const threads = useRef<Thread[]>([])
  const current = useRef(index)
  current.current = index

  const report = useCallback(() => {
    const ctrl = controller.current
    if (!ctrl) return
    const rect = slideEl()?.getBoundingClientRect()
    const map: Record<string, DocPoint | null> = {}
    for (const thread of threads.current) {
      const spot = parseAnchor(thread.anchor)
      if (!spot) continue
      map[thread.id] =
        rect && spot.slide === current.current
          ? {
              x: rect.left + window.scrollX + spot.x * rect.width,
              y: rect.top + window.scrollY + spot.y * rect.height,
            }
          : null
    }
    ctrl.placed(map)
  }, [slideEl])

  useEffect(() => {
    if (typeof window.claude?.use !== "function") return
    let cancelled = false
    let handle: Controller | null = null
    void window.claude
      .use("comments")
      .then(async (api) => {
        if (!api || cancelled) return
        handle = await (api as CommentsApi).customAnchors({
          mode: (on) => {
            setCommenting(on)
            if (!on) threads.current = []
          },
          threads: (list) => {
            threads.current = list
            report()
          },
          reveal: (id) => {
            const thread = threads.current.find((item) => item.id === id)
            const spot = thread && parseAnchor(thread.anchor)
            if (!spot) return
            go(spot.slide)
            // Wait for the slide to render before placing its pins.
            requestAnimationFrame(() => requestAnimationFrame(report))
          },
        })
        if (cancelled) {
          handle.release()
          return
        }
        controller.current = handle
        setReady(true)
        report()
      })
      .catch(() => {
        // Not granted here: the deck simply runs without page-placed pins.
      })
    return () => {
      cancelled = true
      handle?.release()
      controller.current = null
    }
  }, [go, report])

  // Pins follow the slide that is showing, and the slide's size.
  useEffect(() => {
    requestAnimationFrame(report)
  }, [index, report])
  useEffect(() => {
    const el = slideEl()
    if (!el || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => report())
    observer.observe(el)
    window.addEventListener("resize", report)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", report)
    }
  }, [ready, report, slideEl])

  /** Open the comment composer at a point on the current slide. */
  const composeAt = useCallback(
    (clientX: number, clientY: number) => {
      const ctrl = controller.current
      const rect = slideEl()?.getBoundingClientRect()
      if (!ctrl || !rect) return
      const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
      const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
      const at = current.current
      void ctrl
        .compose(
          anchorFor(at, x, y),
          { x: clientX + window.scrollX, y: clientY + window.scrollY },
          { label: `Slide ${at + 1} · ${slides[at].title}` },
        )
        .catch(() => {})
    },
    [slideEl],
  )

  /** The deck's own "Comment" button: start a thread in the middle of the slide. */
  const composeHere = useCallback(() => {
    const rect = slideEl()?.getBoundingClientRect()
    if (rect) composeAt(rect.left + rect.width / 2, rect.top + rect.height / 2)
  }, [composeAt, slideEl])

  return { ready, commenting, composeAt, composeHere }
}
