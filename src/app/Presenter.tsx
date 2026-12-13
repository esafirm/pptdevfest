import { useCallback, useEffect, useRef, useState } from "react"
import {
  EVENT,
  Icon,
  SlideFrame,
  TALK_MINUTES,
  slides,
  speakerColor,
  speakerOf,
  useDeckVersion,
} from "./deck"
import { NotesBlock } from "./Editing"
import { SLOT, SlideMeter, projectedFinish, useTalkPlan } from "./Timing.tsx"
import { clock as short } from "./timing"
import { refreshSlides } from "./edits"
import { refreshCanvas } from "./canvas"
import { useOutputs } from "./outputs"
import { useDeck } from "./sync"
import { refreshOverrides } from "./overrides"

const clock = (ms: number) => {
  const total = Math.floor(Math.abs(ms) / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

const slideCount = () => slides.length

export default function Presenter() {
  useDeckVersion()
  const deck = useDeck(slideCount)
  const { go, step } = deck
  const index = Math.min(deck.index, slides.length - 1)
  const { images } = useOutputs()
  const [running, setRunning] = useState(false)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [banked, setBanked] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const everStarted = useRef(false)

  const start = useCallback(() => {
    everStarted.current = true
    setStartedAt(Date.now())
    setRunning(true)
  }, [])
  const pause = useCallback(() => {
    setBanked((value) => value + (startedAt ? Date.now() - startedAt : 0))
    setStartedAt(null)
    setRunning(false)
  }, [startedAt])
  const reset = () => {
    setBanked(0)
    setStartedAt(running ? Date.now() : null)
  }

  // Start the clock automatically the first time the talk moves past the title.
  useEffect(() => {
    if (index > 0 && !everStarted.current) start()
  }, [index, start])

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(tick)
  }, [])

  useEffect(() => {
    document.title = `Presenter · ${slides[index].title}`
  }, [index])

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      // Leave browser shortcuts (Cmd+F, Ctrl+P, …) alone.
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // Typing in the notes editor.
      if ((event.target as HTMLElement).matches("input, textarea, [contenteditable='true']")) return
      if ((event.target as HTMLElement).closest("button") && event.key === " ")
        return
      if (["ArrowRight", " ", "PageDown"].includes(event.key)) {
        event.preventDefault()
        step(1)
      }
      if (["ArrowLeft", "PageUp", "Backspace"].includes(event.key)) {
        event.preventDefault()
        step(-1)
      }
      if (event.key === "Home") go(0)
      if (event.key === "End") go(slides.length - 1)
      if (event.key.toLowerCase() === "t") running ? pause() : start()
    }
    window.addEventListener("keydown", handle)
    return () => window.removeEventListener("keydown", handle)
  }, [go, step, pause, running, start])

  // Time on the current slide (only while the talk timer runs).
  const [slideClock, setSlideClock] = useState({ banked: 0, since: Date.now() })
  useEffect(() => {
    setSlideClock({ banked: 0, since: Date.now() })
  }, [index])
  useEffect(() => {
    setSlideClock((current) =>
      running
        ? { banked: current.banked, since: Date.now() }
        : { banked: current.banked + Math.max(0, Date.now() - current.since), since: Date.now() },
    )
  }, [running])
  const onSlide = (slideClock.banked + (running ? now - slideClock.since : 0)) / 1000

  const elapsed = banked + (running && startedAt ? now - startedAt : 0)
  const remaining = TALK_MINUTES * 60_000 - elapsed
  // The main window shares changes over BroadcastChannel; this catches up on open
  // and every 20 s, in case the presenter window runs on its own.
  useEffect(() => {
    const refresh = () => {
      void refreshOverrides()
      void refreshSlides()
      void refreshCanvas()
    }
    refresh()
    const timer = window.setInterval(refresh, 20_000)
    return () => window.clearInterval(timer)
  }, [])
  const slide = slides[index]
  const nextSlide = slides[index + 1]
  const plan = useTalkPlan()
  const planned = plan.rows[index]?.estimate.seconds ?? 0
  const finish = projectedFinish(plan, index, elapsed / 1000, onSlide)
  const speaker = speakerOf(slide)
  const nextSpeaker = nextSlide ? speakerOf(nextSlide) : null
  const handoff = nextSpeaker && nextSpeaker !== speaker

  return (
    <div className="flex h-dvh flex-col bg-[#111111] font-sans text-[#F2F2F2]">
      <header className="flex shrink-0 items-center justify-between gap-6 border-b border-white/[0.07] px-6 py-4">
        <div className="flex items-baseline gap-4">
          <span className="text-sm font-semibold">Presenter view</span>
          <span className="flex items-center gap-2 text-sm text-[#A9A9A9]">
            <span className="size-2 rounded-full" style={{ background: speakerColor[speaker] }} />
            Now speaking <strong className="font-semibold text-white">{speaker}</strong>
          </span>
        </div>
        <div className="flex items-center gap-5">
          <div className="text-right">
            <p
              className="font-mono text-3xl tabular-nums tracking-tight"
              aria-label="Elapsed time"
            >
              {clock(elapsed)}
            </p>
            <p
              className={`font-mono text-[11px] ${
                remaining < 0
                  ? "text-[#F24822]"
                  : remaining < 5 * 60_000
                    ? "text-[#E5C07B]"
                    : "text-[#8A8A8A]"
              }`}
            >
              {remaining < 0
                ? `${clock(remaining)} over`
                : `${clock(remaining)} left of ${TALK_MINUTES}:00`}
            </p>
            {plan.measured && (
              <p
                title="Elapsed time + what is left of this slide's estimate + the estimates of the slides after it"
                className={`font-mono text-[11px] ${
                  finish > SLOT ? "text-[#F24822]" : finish > SLOT - 60 ? "text-[#E5C07B]" : "text-[#1BC47D]"
                }`}
              >
                finish ≈ {short(finish)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={running ? pause : start}
              aria-label={running ? "Pause timer (T)" : "Start timer (T)"}
              title={running ? "Pause timer (T)" : "Start timer (T)"}
              className="rounded p-2 text-[#c1c1b9] hover:bg-white/5 hover:text-white"
            >
              <Icon name={running ? "pause" : "play"} />
            </button>
            <button
              onClick={reset}
              aria-label="Reset timer"
              title="Reset timer"
              className="rounded p-2 text-[#c1c1b9] hover:bg-white/5 hover:text-white"
            >
              <Icon name="reset" />
            </button>
          </div>
          <span className="h-8 w-px bg-white/10" />
          <p className="font-mono text-sm tabular-nums text-[#8A8A8A]">
            {new Date(now).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-6 p-6">
        <section className="flex min-h-0 flex-col" aria-label="Current slide">
          <div className="overflow-hidden border border-white/10">
            <SlideFrame index={index} images={images} preview />
          </div>
          <div className="mt-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#8A8A8A]">
                {slide.chapter}
                {plan.measured && (
                  <span
                    className={`ml-3 font-mono tabular-nums ${onSlide > planned + 15 ? "text-[#E5C07B]" : "text-[#8A8A8A]"}`}
                    title="Time on this slide / estimated time for it"
                  >
                    {short(onSlide)} / ≈{short(planned)}
                  </span>
                )}
              </p>
              <p className="mt-1 text-lg">{slide.title}</p>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => step(-1)}
                disabled={index === 0}
                aria-label="Previous slide"
                className="rounded p-3 text-[#c1c1b9] hover:bg-white/5 disabled:opacity-25"
              >
                <Icon name="left" className="size-5" />
              </button>
              <span className="min-w-20 text-center font-mono text-sm">
                {String(index + 1).padStart(2, "0")}
                <span className="mx-1.5 text-[#555]">/</span>
                <span className="text-[#8A8A8A]">{slides.length}</span>
              </span>
              <button
                onClick={() => step(1)}
                disabled={index === slides.length - 1}
                aria-label="Next slide"
                className="rounded p-3 text-[#c1c1b9] hover:bg-white/5 disabled:opacity-25"
              >
                <Icon name="right" className="size-5" />
              </button>
            </div>
          </div>
        </section>

        <aside className="flex min-h-0 flex-col gap-5">
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <p className="text-xs text-[#8A8A8A]">Next</p>
              {handoff && (
                <p className="flex items-center gap-2 text-xs text-[#A9A9A9]">
                  <span className="size-2 rounded-full" style={{ background: speakerColor[nextSpeaker!] }} />
                  Hand over to <strong className="font-semibold text-white">{nextSpeaker}</strong>
                </p>
              )}
            </div>
            {nextSlide ? (
              <div className="overflow-hidden border border-white/10 opacity-80">
                <SlideFrame index={index + 1} images={images} preview />
              </div>
            ) : (
              <div className="flex aspect-video items-center justify-center border border-dashed border-white/10 text-sm text-[#8A8A8A]">
                End of deck. Open the floor.
              </div>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-white/[0.07] pt-4">
            <p className="mb-2 text-xs text-[#8A8A8A]">Notes</p>
            <NotesBlock
              slide={slide}
              editable
              className="text-[clamp(16px,1.45vw,22px)] leading-relaxed text-[#DCDCDC]"
            />
          </div>
        </aside>
      </main>

      <SlideMeter images={images} />
      <footer className="flex shrink-0 items-center justify-between border-t border-white/[0.07] px-6 py-3 text-[11px] text-[#777]">
        <span>{EVENT}</span>
        <span>← → navigate · T timer · keep this window on your laptop screen</span>
      </footer>
    </div>
  )
}
