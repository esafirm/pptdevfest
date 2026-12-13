import { useCallback, useEffect, useRef, useState } from "react"
import {
  EVENT,
  Icon,
  SlideFrame,
  TALK_MINUTES,
  chapters,
  outputsIndex,
  slides,
  speakerColor,
  useDeckVersion,
} from "./deck"
import { NotesBlock, SlideEditor } from "./Editing"
import { SlideMeter, TimingPanel, useTalkPlan } from "./Timing.tsx"
import { clock } from "./timing"
import type { EditorMode } from "./Editing"
import { useSlideComments } from "./comments"
import { useReview } from "./review"
import { IncomingToast, ReviewLayer, ReviewPanel } from "./Review.tsx"
import type { Draft } from "./Review.tsx"
import { useOutputs } from "./outputs"
import Presenter from "./Presenter"
import { CanvasOverlay, CanvasPanel, leaveCanvas } from "./CanvasEditor"
import { CANVAS_LOCAL } from "./canvas"
import { useDeck } from "./sync"

const isPresenter =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("presenter")

/** Opened as a claude.ai Artifact (review copy): no pop-up presenter window there. */
const inArtifact =
  (typeof window !== "undefined" && typeof window.claude?.use === "function") ||
  import.meta.env.VITE_CANVAS_LOCAL === "1"

export default function App() {
  return isPresenter ? <Presenter /> : <Deck />
}

/**
 * True once a newer build of the deck is live than the one in this tab (we deploy
 * fixes during review, and a stale tab hides them). Checks on focus and every 2 min.
 */
function useNewerBuild() {
  const [newer, setNewer] = useState(false)
  useEffect(() => {
    if (inArtifact) return
    const mine = [...document.scripts].map((script) => script.src).find((src) => /\/assets\/index-[\w-]+\.js$/.test(src))
    if (!mine) return // dev server
    const check = async () => {
      try {
        const html = await fetch(`/?build=${Date.now()}`, { cache: "no-store" }).then((response) => response.text())
        const live = html.match(/assets\/index-[\w-]+\.js/)?.[0]
        if (live && !mine.endsWith(live)) setNewer(true)
      } catch {
        // Offline: keep what we have.
      }
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void check()
    }
    const timer = window.setInterval(onVisible, 120_000)
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("focus", onVisible)
    }
  }, [])
  return newer
}

const slideCount = () => slides.length

function Deck() {
  const deckVersion = useDeckVersion()
  const deck = useDeck(slideCount)
  const { go, step } = deck
  // Slides can be removed while the deck is open: never point past the end.
  const index = Math.min(deck.index, slides.length - 1)
  const [editor, setEditor] = useState<EditorMode | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [canvasEditing, setCanvasEditing] = useState(false)
  const [idle, setIdle] = useState(false)
  const [panel, setPanel] = useState<"overview" | "notes" | "help" | "timing" | null>(null)
  const { images, uploaded, save } = useOutputs()
  const [error, setError] = useState("")
  const rootRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const slideRef = useRef<HTMLDivElement>(null)
  const slideEl = useCallback(() => slideRef.current, [])
  const shell = useSlideComments(index, go, slideEl)
  const review = useReview(!inArtifact, fullscreen)
  const newerBuild = useNewerBuild()
  const [draft, setDraft] = useState<Draft>(null)
  const [activeThread, setActiveThread] = useState<string | null>(null)
  const [showResolved, setShowResolved] = useState(false)
  const reviewing = review.open && !fullscreen
  // Edit canvas (Canva-style editing on top of the slide): saved for everyone, or in this browser in the preview.
  const canCanvas = !fullscreen && (review.available || CANVAS_LOCAL)
  const exitCanvas = useCallback(() => {
    leaveCanvas()
    setCanvasEditing(false)
  }, [])
  useEffect(() => {
    if (canvasEditing && (!canCanvas || editor)) exitCanvas()
  }, [canvasEditing, canCanvas, editor, exitCanvas])
  const commentsRef = useRef(review.comments)
  commentsRef.current = review.comments
  // Changing slides closes the composer, and the open thread unless it lives on
  // the new slide (jumping to a thread from "All slides" or a notification).
  useEffect(() => {
    setDraft(null)
    setActiveThread((current) => {
      if (!current) return null
      const thread = commentsRef.current.find((item) => item.id === current)
      // Not loaded yet (opened from an email link): keep it until the comments arrive.
      if (!thread) return commentsRef.current.length ? null : current
      return thread.slide === slides[index].id ? current : null
    })
  }, [index])
  const viewComment = useCallback(
    (comment: { id: string; parent: string | null; slide: string }) => {
      const at = slides.findIndex((item) => item.id === comment.slide)
      review.setOpen(true)
      setActiveThread(comment.parent ?? comment.id)
      if (at >= 0) go(at)
    },
    [go, review],
  )
  // Someone added or removed a slide: stay on the slide you were looking at.
  const currentId = useRef(slides[index].id)
  useEffect(() => {
    const at = slides.findIndex((item) => item.id === currentId.current)
    if (at >= 0 && at !== index) go(at)
    if (at < 0) go(Math.min(index, slides.length - 1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckVersion])
  useEffect(() => {
    currentId.current = slides[index].id
  }, [index, deckVersion])
  // Links from the email digests: ?slide=<id>&thread=<id> opens that slide (and thread).
  const deepLink = useRef<{ slide: string; thread: string | null } | null>(
    (() => {
      const query = new URLSearchParams(window.location.search)
      const target = query.get("slide")
      return target && !isPresenter ? { slide: target, thread: query.get("thread") } : null
    })(),
  )
  useEffect(() => {
    const link = deepLink.current
    if (!link) return
    const at = slides.findIndex((item) => item.id === link.slide)
    if (at < 0) return // an added slide not loaded yet: try again when slides arrive
    deepLink.current = null
    currentId.current = slides[at].id
    go(at)
    if (link.thread && review.available) {
      review.setOpen(true)
      setActiveThread(link.thread)
    }
    const url = new URL(window.location.href)
    url.searchParams.delete("slide")
    url.searchParams.delete("thread")
    window.history.replaceState(null, "", url.toString())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckVersion])
  const openThreads = review.comments.filter((item) => !item.parent && !item.resolved).length
  const openPresenter = useCallback(() => {
    const url = new URL(window.location.href)
    url.searchParams.set("presenter", "")
    const win = window.open(
      url.toString(),
      "vpe-presenter",
      "popup=yes,width=1280,height=800",
    )
    if (!win)
      setError(
        "The presenter window was blocked. Allow pop-ups for this site, then press P again.",
      )
  }, [])
  const next = useCallback(() => step(1), [step])
  const previous = useCallback(() => step(-1), [step])
  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (rootRef.current?.requestFullscreen)
        await rootRef.current.requestFullscreen()
      else
        setError(
          "Fullscreen is unavailable in this browser. Try opening the preview in a new tab.",
        )
    } catch {
      setError(
        "Fullscreen was blocked. Open the preview in a new tab, then select Present again.",
      )
    }
  }, [])
  const openPanel = (value: "overview" | "notes" | "help" | "timing") => {
    triggerRef.current = (document.activeElement as HTMLElement)
    setPanel(value)
  }
  useEffect(() => {
    const handle = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", handle)
    return () => document.removeEventListener("fullscreenchange", handle)
  }, [])
  // Fetch every font weight and the slide-13 screenshots up front, so a
  // flaky venue connection can't leave a later slide in a fallback font.
  useEffect(() => {
    try {
      document.fonts?.forEach((face) => void face.load().catch(() => {}))
    } catch {
      // Older browsers: fonts still load on demand.
    }
  }, [])
  useEffect(() => {
    images.forEach((url) => {
      if (url) new Image().src = url
    })
  }, [images])
  // Hide the cursor on stage after two seconds without movement.
  useEffect(() => {
    if (!fullscreen) {
      setIdle(false)
      return
    }
    let timer = window.setTimeout(() => setIdle(true), 2000)
    const wake = () => {
      setIdle(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setIdle(true), 2000)
    }
    window.addEventListener("mousemove", wake)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("mousemove", wake)
    }
  }, [fullscreen])
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      // Leave browser shortcuts (Cmd+F, Ctrl+P, …) alone.
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (
        (event.target as HTMLElement).matches(
          'input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable="true"]',
        )
      )
        return
      if (event.key === "Escape") {
        setPanel(null)
        setError("")
        return
      }
      if (panel || editor) return
      // Space presses a focused button or ticks a focused checkbox, not "next slide".
      if (event.key === " " && (event.target as HTMLElement).closest("button, input, label"))
        return
      if (
        event.key === "ArrowRight" ||
        event.key === " " ||
        event.key === "PageDown"
      ) {
        event.preventDefault()
        next()
      }
      if (
        event.key === "ArrowLeft" ||
        event.key === "PageUp" ||
        (event.key === "Backspace" && !canvasEditing)
      ) {
        event.preventDefault()
        previous()
      }
      if (event.key === "Home") {
        event.preventDefault()
        go(0)
      }
      if (event.key === "End") {
        event.preventDefault()
        go(slides.length - 1)
      }
      if (event.key.toLowerCase() === "f") {
        event.preventDefault()
        void toggleFullscreen()
      }
      if (event.key.toLowerCase() === "g") {
        triggerRef.current = (document.activeElement as HTMLElement)
        setPanel("overview")
      }
      if (event.key.toLowerCase() === "n") {
        triggerRef.current = (document.activeElement as HTMLElement)
        setPanel("notes")
      }
      if (event.key.toLowerCase() === "t") {
        triggerRef.current = (document.activeElement as HTMLElement)
        setPanel("timing")
      }
      if (event.key === "?") {
        triggerRef.current = (document.activeElement as HTMLElement)
        setPanel("help")
      }
      if (event.key.toLowerCase() === "p") {
        event.preventDefault()
        openPresenter()
      }
      if (event.key.toLowerCase() === "c" && review.available && !document.fullscreenElement) {
        event.preventDefault()
        if (canvasEditing) exitCanvas()
        review.setOpen(!review.open)
      }
      if (event.key.toLowerCase() === "e" && canCanvas) {
        event.preventDefault()
        if (canvasEditing) exitCanvas()
        else setCanvasEditing(true)
      }
    }
    window.addEventListener("keydown", handle)
    return () => window.removeEventListener("keydown", handle)
  }, [next, previous, panel, editor, toggleFullscreen, openPresenter, review, canCanvas, canvasEditing, exitCanvas])
  useEffect(() => {
    if (!panel) return
    const previousFocus = triggerRef.current
    dialogRef.current?.querySelector<HTMLButtonElement>("button")?.focus()
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return
      const buttons = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, input, textarea, [tabindex="0"]',
      )
      if (!buttons?.length) return
      const first = buttons[0],
        last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener("keydown", trap)
    return () => {
      window.removeEventListener("keydown", trap)
      previousFocus?.focus()
    }
  }, [panel])
  const upload = (position: number, file?: File) => {
    if (!file) return
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file for the output screenshot.")
      return
    }
    void save(position, file)
  }
  const slide = slides[index]
  const canEdit = review.available && !fullscreen
  const plan = useTalkPlan()
  const slideTime = plan.rows[index]?.estimate.seconds
  // No notification when the comment is already in view (panel open on its slide) or on stage.
  const { incoming, dismissIncoming } = review
  const incomingInView = Boolean(incoming && (fullscreen || (review.open && incoming.comment.slide === slide.id)))
  useEffect(() => {
    if (incomingInView) dismissIncoming()
  }, [incomingInView, dismissIncoming])
  return (
    <div
      ref={rootRef}
      className={`flex h-dvh w-full flex-col bg-[#111111] font-sans text-[#F2F2F2] ${
        fullscreen && idle ? "cursor-none [&_*]:cursor-none" : ""
      }`}
    >
      {!fullscreen && !incomingInView && <IncomingToast review={review} onView={viewComment} />}
      {!fullscreen && newerBuild && (
        <div
          role="status"
          className="fixed left-1/2 top-[72px] z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/10 bg-[#2C2C2C] py-1.5 pl-4 pr-1.5 text-xs text-[#E6E6E6] shadow-[0_10px_40px_rgba(0,0,0,0.45)]"
        >
          The deck was updated.
          <button
            onClick={() => window.location.reload()}
            className="rounded-full bg-[#0D99FF] px-3 py-1 font-semibold text-white hover:bg-[#3AAEFF]"
          >
            Reload
          </button>
        </div>
      )}
      {!fullscreen && (
        <header className="flex h-[60px] shrink-0 items-center justify-between border-b border-white/[0.07] px-5 sm:px-8">
          <button
            onClick={() => go(0)}
            aria-label="Go to title slide"
            className="flex items-baseline gap-3 text-left"
          >
            <span className="text-[13px] font-semibold">Vibe Product Engineering</span>
            <span className="hidden text-xs text-[#8A8A8A] sm:inline">
              {EVENT} · {TALK_MINUTES} min
            </span>
          </button>
          <div className="flex items-center gap-2">
            {canCanvas && (
              <button
                onClick={() => (canvasEditing ? exitCanvas() : setCanvasEditing(true))}
                aria-pressed={canvasEditing}
                title="Edit canvas (E): move, resize and restyle anything on the slide, add text, image placeholders and shapes"
                className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs transition-colors ${
                  canvasEditing
                    ? "border-[#0D99FF] bg-[#0D99FF]/15 text-white"
                    : "border-white/15 text-[#D8D8D8] hover:border-white/40 hover:text-white"
                }`}
              >
                <Icon name="edit" className="size-3.5" />
                Edit canvas
                <kbd className="ml-1 hidden rounded border border-white/15 px-1 font-sans text-[10px] text-[#9A9A9A] sm:inline">E</kbd>
              </button>
            )}
            {shell.ready && (
              <button
                onClick={shell.composeHere}
                title="Comment on this slide. In comment mode, click anywhere on the slide to pin a comment."
                className="flex items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-xs text-[#D8D8D8] transition-colors hover:border-white/40 hover:text-white"
              >
                <Icon name="comment" className="size-3.5" />
                Comment
              </button>
            )}
            {review.available && (
              <button
                onClick={() => review.setOpen(!review.open)}
                aria-pressed={review.open}
                title="Comments (C): click the slide to pin a comment"
                className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs transition-colors ${
                  review.open
                    ? "border-[#0D99FF] bg-[#0D99FF]/15 text-white"
                    : "border-white/15 text-[#D8D8D8] hover:border-white/40 hover:text-white"
                }`}
              >
                <Icon name="comment" className="size-3.5" />
                Comments
                {openThreads > 0 && (
                  <span className="rounded-full bg-[#0D99FF] px-1.5 text-[10px] font-semibold tabular-nums text-white">
                    {openThreads}
                  </span>
                )}
              </button>
            )}
            {!inArtifact && (
              <button
                onClick={openPresenter}
                title="Presenter view: notes, next slide, timer (P)"
                className="hidden items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-xs text-[#D8D8D8] transition-colors hover:border-white/40 hover:text-white sm:flex"
              >
                <Icon name="presenter" className="size-3.5" />
                Presenter view
                <kbd className="ml-1 rounded border border-white/15 px-1 font-sans text-[10px] text-[#9A9A9A]">
                  P
                </kbd>
              </button>
            )}
            <button
              onClick={() => void toggleFullscreen()}
              className="flex items-center gap-2 rounded-md bg-[#F2F2F2] px-4 py-2 text-xs font-semibold text-[#111111] transition-colors hover:bg-white"
            >
              <Icon name="play" className="size-3.5" />
              Present
              <kbd className="ml-1 hidden rounded border border-black/15 px-1 font-sans text-[10px] text-[#666] sm:inline">
                F
              </kbd>
            </button>
          </div>
        </header>
      )}
      <main
        className={`relative flex min-h-0 flex-1 items-center justify-center gap-6 ${
          fullscreen ? "p-0" : "px-4 py-4 sm:px-8 sm:py-6"
        }`}
      >
        <div
          ref={slideRef}
          className={`relative w-full min-w-0 ${
            fullscreen
              ? "max-w-[calc(100dvh*16/9)]"
              : "max-w-[min(1500px,calc((100dvh-236px)*16/9))]"
          } overflow-hidden ${
            fullscreen
              ? ""
              : "border border-white/10 shadow-[0_20px_80px_#00000050]"
          }`}
        >
          <SlideFrame index={index} images={images} />
          {canvasEditing && <CanvasOverlay slide={slide} stage={slideRef} onExit={exitCanvas} onError={setError} />}
          {reviewing && !canvasEditing && (
            <ReviewLayer
              review={review}
              slide={slide.id}
              draft={draft}
              setDraft={setDraft}
              active={activeThread}
              setActive={setActiveThread}
              showResolved={showResolved}
            />
          )}
          {shell.commenting && !canvasEditing && (
            <button
              aria-label={`Pin a comment on slide ${index + 1}`}
              onClick={(event) => shell.composeAt(event.clientX, event.clientY)}
              className="absolute inset-0 z-40 cursor-crosshair"
            />
          )}
          <button
            onClick={previous}
            disabled={index === 0}
            aria-label="Previous slide — click left side"
            className="group absolute bottom-[12%] left-0 top-[12%] z-20 flex w-[9%] items-center justify-start px-[1.5%] opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none"
          >
            <span className="rounded-full bg-black/50 p-2 text-white">
              <Icon name="left" />
            </span>
          </button>
          <button
            onClick={next}
            disabled={index === slides.length - 1}
            aria-label="Next slide — click right side"
            className="group absolute bottom-[12%] right-0 top-[12%] z-20 flex w-[9%] items-center justify-end px-[1.5%] opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none"
          >
            <span className="rounded-full bg-black/50 p-2 text-white">
              <Icon name="right" />
            </span>
          </button>
          {index === outputsIndex() && !fullscreen && (
            <div className="absolute inset-x-[4%] top-[3.5%] z-30 flex justify-between">
              {["Ryo", "Esa"].map((name, position) => (
                <div key={name} className="flex items-center gap-1">
                  <label
                    className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#0D99FF] hover:bg-[#0D99FF] hover:text-white ${
                      position === 0
                        ? "border-black/15 bg-white text-[#333]"
                        : "border-white/15 bg-[#252525] text-[#CCCCCC]"
                    }`}
                  >
                    <Icon name="upload" className="size-3" />
                    {images[position] ? "Replace" : "Add"} {name}'s screenshot
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(event) => {
                        upload(position, event.target.files?.[0])
                        event.target.value = ""
                      }}
                    />
                  </label>
                  {uploaded[position] && (
                    <button
                      onClick={() => void save(position, null)}
                      aria-label={`Remove ${name}'s uploaded screenshot`}
                      title="Remove upload"
                      className={`rounded-md border p-1 transition-colors hover:bg-[#0D99FF] hover:text-white ${
                        position === 0
                          ? "border-black/15 bg-white text-[#333]"
                          : "border-white/15 bg-[#252525] text-[#CCCCCC]"
                      }`}
                    >
                      <Icon name="close" className="size-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        {canvasEditing && <CanvasPanel slide={slide} stage={slideRef} onExit={exitCanvas} />}
        {reviewing && !canvasEditing && (
          <ReviewPanel
            review={review}
            index={index}
            go={go}
            active={activeThread}
            setActive={setActiveThread}
            showResolved={showResolved}
            setShowResolved={setShowResolved}
          />
        )}
        {fullscreen && (
          <button
            onClick={() => void toggleFullscreen()}
            aria-label="Exit fullscreen"
            title="Exit fullscreen (Esc / F)"
            className="absolute right-3 top-3 z-30 rounded bg-black/60 p-3 text-white opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100"
          >
            <Icon name="fullscreen" />
          </button>
        )}
      </main>
      {!fullscreen && (
        <footer className="shrink-0 px-5 pb-5 sm:px-8">
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs">
              <span
                className="size-2 rounded-full"
                style={{ background: speakerColor[slide.speaker] }}
              />
              <span className="text-[#D8D8D8]">{slide.speaker}</span>
              <span className="hidden text-[#6F6F6F] sm:inline">· {slide.chapter}</span>
              {plan.measured && slideTime !== undefined && (
                <button
                  onClick={() => openPanel("timing")}
                  title={`Estimated time on this slide. Talk total ≈ ${clock(plan.total)} of ${TALK_MINUTES}:00 (T)`}
                  className="flex items-center gap-1 rounded px-1 py-0.5 font-mono tabular-nums text-[#8A8A8A] hover:bg-white/5 hover:text-white"
                >
                  <Icon name="clock" className="size-3" />≈{clock(slideTime)}
                </button>
              )}
              {slide.custom && (
                <span className="hidden items-center gap-2 text-[#6F6F6F] md:flex">
                  · Added by {slide.custom.author}
                  {canEdit && (
                    <button
                      onClick={() => setEditor({ mode: "edit", slide })}
                      className="flex items-center gap-1 rounded border border-white/15 px-1.5 py-0.5 text-[11px] text-[#D8D8D8] hover:border-white/40 hover:text-white"
                    >
                      <Icon name="edit" className="size-3" />
                      Edit slide
                    </button>
                  )}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={previous}
                disabled={index === 0}
                className="rounded p-2 text-[#c1c1b9] hover:bg-white/5 disabled:opacity-25"
                aria-label="Previous slide"
              >
                <Icon name="left" />
              </button>
              <button
                onClick={() => openPanel("overview")}
                className="min-w-20 rounded px-3 py-2 text-xs tabular-nums hover:bg-white/5"
                title="Go to slide (G)"
              >
                {String(index + 1).padStart(2, "0")}{" "}
                <span className="mx-1 text-[#555]">/</span>{" "}
                <span className="text-[#8A8A8A]">{slides.length}</span>
              </button>
              <button
                onClick={next}
                disabled={index === slides.length - 1}
                className="rounded p-2 text-[#c1c1b9] hover:bg-white/5 disabled:opacity-25"
                aria-label="Next slide"
              >
                <Icon name="right" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              {canEdit && (
                <button
                  onClick={() => setEditor({ mode: "add", after: slide })}
                  title="Add a slide after this one (saved for everyone)"
                  className="flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-[#D8D8D8] transition-colors hover:border-white/40 hover:text-white"
                >
                  <Icon name="plus" className="size-3.5" />
                  Add slide
                </button>
              )}
              <button
                onClick={openPresenter}
                title="Presenter view (P)"
                aria-label="Open presenter view"
                className="rounded p-2 text-[#8b8b85] hover:bg-white/5 hover:text-white"
              >
                <Icon name="presenter" />
              </button>
              <button
                onClick={() => openPanel("timing")}
                title="Timing estimate (T)"
                aria-label="Timing estimate"
                className="rounded p-2 text-[#8b8b85] hover:bg-white/5 hover:text-white"
              >
                <Icon name="clock" />
              </button>
              <button
                onClick={() => openPanel("notes")}
                title="Speaker notes (N)"
                aria-label="Speaker notes"
                className="rounded p-2 text-[#8b8b85] hover:bg-white/5 hover:text-white"
              >
                <Icon name="notes" />
              </button>
              <button
                onClick={() => openPanel("overview")}
                title="Slide overview (G)"
                aria-label="Slide overview"
                className="rounded p-2 text-[#8b8b85] hover:bg-white/5 hover:text-white"
              >
                <Icon name="grid" />
              </button>
              <span className="mx-2 h-4 w-px bg-white/10" />
              <button
                onClick={() => void toggleFullscreen()}
                title="Fullscreen (F)"
                aria-label="Enter fullscreen"
                className="rounded p-2 text-[#8b8b85] hover:bg-white/5 hover:text-white"
              >
                <Icon name="fullscreen" />
              </button>
            </div>
          </div>
          <div className="flex gap-1">
            {slides.map((item, position) => (
              <button
                key={item.title + position}
                aria-label={`Slide ${position + 1}: ${item.title}`}
                aria-current={position === index ? "step" : undefined}
                title={`${position + 1} · ${item.title}`}
                onClick={() => go(position)}
                className="group flex h-4 flex-1 items-center"
              >
                <span
                  className={`h-[3px] w-full rounded-full transition-colors group-hover:bg-[#F2F2F2] ${
                    position === index
                      ? "bg-[#F2F2F2]"
                      : position < index
                        ? "bg-[#5E5E5E]"
                        : "bg-[#2A2A2A]"
                  }`}
                />
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <nav
              className="flex gap-3 sm:gap-6"
              aria-label="Presentation chapters"
            >
              {chapters.map((chapter) => (
                <button
                  key={chapter.label}
                  onClick={() => go(chapter.start)}
                  className={`hidden text-[11px] transition-colors hover:text-white sm:block ${
                    slide.chapter === chapter.label
                      ? "text-[#E6E6E6]"
                      : "text-[#7E7E7E]"
                  }`}
                >
                  {chapter.label}
                </button>
              ))}
            </nav>
            <button
              onClick={() => openPanel("help")}
              className="flex items-center gap-2 text-[11px] text-[#7E7E7E] hover:text-white"
            >
              <Icon name="keyboard" className="size-3.5" />
              <span className="hidden md:block">← → to navigate</span>
              <span className="md:hidden">Shortcuts</span>
            </button>
          </div>
        </footer>
      )}
      {error && (
        <div
          role="alert"
          className="absolute bottom-5 left-1/2 z-50 flex w-[min(90%,500px)] -translate-x-1/2 items-center gap-4 rounded-lg border border-white/15 bg-[#1E1E1E] p-4 text-sm shadow-2xl"
        >
          {error}
          <button onClick={() => setError("")} aria-label="Dismiss message">
            <Icon name="close" />
          </button>
        </div>
      )}
      {panel && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-4 sm:p-8"
          onClick={() => setPanel(null)}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="panel-title"
            onClick={(event) => event.stopPropagation()}
            className={`flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#1A1A1A] shadow-2xl ${
              panel === "overview" ? "max-w-6xl" : panel === "timing" ? "max-w-3xl" : "max-w-xl"
            }`}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-5">
              <div>
                <h2 id="panel-title" className="text-base font-semibold">
                  {panel === "overview"
                    ? "All slides"
                    : panel === "notes"
                      ? "Speaker notes"
                      : panel === "timing"
                        ? "Timing"
                        : "Shortcuts"}
                </h2>
                <p className="mt-1 text-xs text-[#8A8A8A]">
                  {panel === "overview"
                    ? `${slides.length} slides · ${chapters.length} chapters`
                    : panel === "notes"
                      ? `Slide ${index + 1} · ${slide.chapter} · ${slide.speaker}`
                      : panel === "timing"
                        ? "Estimated from the speaker notes and what is on each slide"
                        : "Works in this window and in the presenter view"}
                </p>
              </div>
              <button
                onClick={() => setPanel(null)}
                aria-label="Close dialog"
                className="rounded p-2 hover:bg-white/10"
              >
                <Icon name="close" />
              </button>
            </div>
            <div className="overflow-y-auto p-6">
              {panel === "overview" ? (
                <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                  {slides.map((item, position) => (
                    <button
                      key={position}
                      onClick={() => {
                        go(position)
                        setPanel(null)
                      }}
                      className={`group overflow-hidden rounded-lg border text-left transition-colors hover:border-white/60 ${
                        position === index
                          ? "border-[#0D99FF]"
                          : "border-white/10"
                      }`}
                    >
                      <div className="pointer-events-none">
                        <SlideFrame index={position} images={images} preview />
                      </div>
                      <div className="flex gap-2 p-3 text-[11px]">
                        <span className="tabular-nums text-[#7E7E7E]">
                          {String(position + 1).padStart(2, "0")}
                        </span>
                        <span className="line-clamp-2">{item.title}</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : panel === "timing" ? (
                <TimingPanel
                  index={index}
                  go={(at) => {
                    go(at)
                    setPanel(null)
                  }}
                />
              ) : panel === "notes" ? (
                <>
                  <h3 className="mb-4 font-display text-2xl font-semibold tracking-[-0.02em]">{slide.title}</h3>
                  <NotesBlock slide={slide} editable={review.available} className="text-base leading-relaxed text-[#BDBDBD]" />
                  <div className="mt-8 flex items-center justify-between border-t border-white/10 pt-4">
                    <button
                      onClick={previous}
                      disabled={index === 0}
                      className="flex items-center gap-2 text-sm text-[#aaa] disabled:opacity-25"
                    >
                      <Icon name="left" />
                      Previous
                    </button>
                    <span className="text-xs tabular-nums text-[#777]">
                      {index + 1} / {slides.length}
                    </span>
                    <button
                      onClick={next}
                      disabled={index === slides.length - 1}
                      className="flex items-center gap-2 text-sm text-[#aaa] disabled:opacity-25"
                    >
                      Next
                      <Icon name="right" />
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  {[
                    ["Next slide", "→ / Space / Page Down"],
                    ["Previous slide", "← / Backspace / Page Up"],
                    ["Fullscreen", "F · Esc to exit"],
                    ["Presenter view (new window)", "P"],
                    ["Comments (click the slide to pin one)", "C"],
                    ["All slides", "G"],
                    ["Speaker notes (this window)", "N"],
                    ["Timing estimate", "T"],
                    ["First / last slide", "Home / End"],
                    ["Close panel", "Esc"],
                  ].map(([label, key]) => (
                    <div
                      key={label}
                      className="flex justify-between gap-4 border-b border-white/5 pb-3 text-sm"
                    >
                      <span className="text-[#BDBDBD]">{label}</span>
                      <kbd className="rounded border border-white/10 bg-white/5 px-1.5 text-[11px] text-[#E6E6E6]">
                        {key}
                      </kbd>
                    </div>
                  ))}
                  <p className="pt-3 text-sm leading-relaxed text-[#8A8A8A]">
                    On stage: press P to open the presenter view on your
                    laptop screen, then drag this window to the projector and
                    press F. Both windows stay on the same slide, and either
                    one can drive. Screenshots added on slide {outputsIndex() + 1} are
                    saved in this browser and survive a reload.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {editor && (
        <SlideEditor
          editor={editor}
          comments={editor.mode === "edit" ? review.comments.filter((item) => item.slide === editor.slide.id).length : 0}
          close={() => setEditor(null)}
          onSaved={(id) => {
            setEditor(null)
            const at = id ? slides.findIndex((item) => item.id === id) : -1
            if (at >= 0) {
              currentId.current = slides[at].id
              go(at)
            }
            void review.reload()
          }}
        />
      )}
      <SlideMeter images={images} />
      <span className="sr-only" aria-live="polite">
        Slide {index + 1} of {slides.length}: {slide.title}
      </span>
    </div>
  )
}
