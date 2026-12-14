import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { SlideFrame, TALK_MINUTES, slides, speakerColor, useDeckVersion } from "./deck"
import type { Slide, Speaker } from "./deck"
import { noteFor, useOverrideState } from "./overrides"
import { useCanvasVersion } from "./canvas"
import {
  PACES,
  PER_IMAGE,
  READ_MAX,
  READ_PER_WORD,
  STYLES,
  TRANSITION,
  clock,
  countWords,
  estimateSlide,
  setSlideStats,
  useSlideStats,
  useTimingSettings,
} from "./timing"
import type { Estimate, SlideStats } from "./timing"

export const SLOT = TALK_MINUTES * 60

/**
 * Renders every slide once, off screen, to count the words and images on it, then
 * unmounts. Runs again when slides, text fixes or screenshots change.
 */
export function SlideMeter({ images }: { images: (string | null)[] }) {
  const version = useDeckVersion()
  const overrides = useOverrideState()
  const canvas = useCanvasVersion()
  const key = [
    version,
    canvas,
    overrides.overrides.map((item) => `${item.id}:${item.to_text.length}`).join(","),
    images.map((image) => (image ? 1 : 0)).join(""),
  ].join("|")
  const [measured, setMeasured] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  // Children's layout effects (SlideFrame applies text fixes) run before this one.
  useLayoutEffect(() => {
    if (measured === key || !box.current) return
    const next = new Map<string, SlideStats>()
    box.current.querySelectorAll<HTMLElement>("[data-meter-slide]").forEach((element) => {
      next.set(element.dataset.meterSlide ?? "", {
        words: countWords(element.innerText),
        images: element.querySelectorAll("img").length,
      })
    })
    setSlideStats(next)
    setMeasured(key)
  }, [key, measured])
  if (measured === key) return null
  return (
    <div
      ref={box}
      aria-hidden="true"
      inert
      className="pointer-events-none fixed left-[-40000px] top-0 w-[960px] opacity-0"
    >
      {slides.map((slide, at) => (
        <div key={slide.id} data-meter-slide={slide.id}>
          <SlideFrame index={at} images={images} preview />
        </div>
      ))}
    </div>
  )
}

export type PlanRow = { slide: Slide; at: number; start: number; estimate: Estimate }

/** Every slide's estimate, its planned start time, and the total. */
export function useTalkPlan() {
  const version = useDeckVersion()
  const overrides = useOverrideState()
  const stats = useSlideStats()
  const [settings] = useTimingSettings()
  return useMemo(() => {
    let clockAt = 0
    const rows: PlanRow[] = slides.map((slide, at) => {
      const estimate = estimateSlide(noteFor(overrides, slide.id, slide.note), stats.get(slide.id), settings)
      const row = { slide, at, start: clockAt, estimate }
      clockAt += estimate.seconds
      return row
    })
    return { rows, total: clockAt, measured: stats.size > 0, settings }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, overrides, stats, settings])
}

export type TalkPlan = ReturnType<typeof useTalkPlan>

/**
 * Where the talk will end if the rest goes as estimated: time so far, what is left of
 * the current slide's estimate, and the slides after it.
 */
export function projectedFinish(plan: TalkPlan, index: number, elapsed: number, onSlide: number) {
  const current = plan.rows[index]
  if (!current) return elapsed
  const rest = plan.rows.slice(index + 1).reduce((sum, row) => sum + row.estimate.seconds, 0)
  return elapsed + Math.max(0, current.estimate.seconds - onSlide) + rest
}

function Choice<T extends number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string; title?: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs text-[#8A8A8A]">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex rounded-md border border-white/10 bg-[#111111] p-0.5">
        {options.map((option) => (
          <button
            key={option.value}
            role="radio"
            aria-checked={value === option.value}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={`flex-1 rounded px-2.5 py-1.5 text-xs transition-colors ${
              value === option.value ? "bg-[#2C2C2C] text-white" : "text-[#9A9A9A] hover:text-white"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

const SPEAKER_ORDER: Speaker[] = ["Ryo", "Esa", "Ryo + Esa"]

/** The "Timing" panel: total against the slot, who talks how long, and every slide. */
export function TimingPanel({ index, go }: { index: number; go: (at: number) => void }) {
  const plan = useTalkPlan()
  const [settings, update] = useTimingSettings()
  const spare = SLOT - plan.total
  const scale = Math.max(plan.total, SLOT)
  const longest = Math.max(...plan.rows.map((row) => row.estimate.seconds), 1)
  const bySpeaker = SPEAKER_ORDER.map((speaker) => ({
    speaker,
    seconds: plan.rows.filter((row) => row.slide.speaker === speaker).reduce((sum, row) => sum + row.estimate.seconds, 0),
  })).filter((item) => item.seconds > 0)
  const chapters = plan.rows.reduce<{ label: string; rows: PlanRow[] }[]>((list, row) => {
    const last = list[list.length - 1]
    if (last && last.label === row.slide.chapter) last.rows.push(row)
    else list.push({ label: row.slide.chapter, rows: [row] })
    return list
  }, [])

  return (
    <div className="space-y-7">
      <section aria-label="Total">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs text-[#8A8A8A]">Estimated talk</p>
            <p className="font-mono text-4xl tabular-nums tracking-tight">{plan.measured ? clock(plan.total) : "…"}</p>
          </div>
          <div className="text-right">
            <p className={`text-sm font-semibold ${spare >= 0 ? "text-[#1BC47D]" : "text-[#F24822]"}`}>
              {spare >= 0 ? `${clock(spare)} spare` : `${clock(-spare)} over`}
            </p>
            <p className="text-xs text-[#8A8A8A]">
              of the {TALK_MINUTES}:00 slot{spare >= 60 ? " · room for Q&A or a slower pace" : spare < 0 ? " · trim or speed up" : ""}
            </p>
          </div>
        </div>
        <div className="relative mt-4 flex h-3 w-full gap-px overflow-hidden rounded-sm bg-[#1F1F1F]">
          {plan.rows.map((row) => (
            <button
              key={row.slide.id}
              onClick={() => go(row.at)}
              title={`${row.at + 1} · ${row.slide.title} · ${clock(row.estimate.seconds)}`}
              aria-label={`Slide ${row.at + 1}, ${clock(row.estimate.seconds)}`}
              className={`h-full shrink-0 transition-opacity hover:opacity-100 ${row.at === index ? "opacity-100" : "opacity-70"}`}
              style={{ width: `${(row.estimate.seconds / scale) * 100}%`, background: speakerColor[row.slide.speaker] }}
            />
          ))}
          <span
            aria-hidden="true"
            className="absolute inset-y-0 w-0.5 bg-[#0D99FF]"
            style={{ left: `calc(${(SLOT / scale) * 100}% - 1px)` }}
          />
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-[#6F6F6F]">
          <span>0:00</span>
          <span>{TALK_MINUTES}:00 slot</span>
        </div>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#BDBDBD]">
          {bySpeaker.map((item) => (
            <span key={item.speaker} className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: speakerColor[item.speaker] }} />
              {item.speaker}
              <span className="font-mono tabular-nums text-[#8A8A8A]">{clock(item.seconds)}</span>
            </span>
          ))}
        </p>
      </section>

      <section aria-label="Assumptions" className="grid gap-4 sm:grid-cols-2">
        <Choice
          label="Pace"
          value={settings.wpm}
          onChange={(wpm) => update({ wpm })}
          options={PACES.map((pace) => ({ value: pace.wpm, label: `${pace.label} · ${pace.wpm}`, title: `${pace.wpm} words per minute` }))}
        />
        <Choice
          label="Speaker notes are"
          value={settings.factor}
          onChange={(factor) => update({ factor })}
          options={STYLES.map((style) => ({ value: style.factor, label: `${style.label} ×${style.factor}`, title: style.hint }))}
        />
      </section>

      <section aria-label="Slides" className="space-y-5">
        {chapters.map((chapter) => {
          const seconds = chapter.rows.reduce((sum, row) => sum + row.estimate.seconds, 0)
          return (
            <div key={chapter.label + chapter.rows[0].at}>
              <div className="mb-1.5 flex items-baseline justify-between border-b border-white/10 pb-1.5 text-xs">
                <span className="font-semibold text-[#E6E6E6]">
                  {chapter.label}
                  <span className="ml-2 font-normal text-[#7E7E7E]">
                    {chapter.rows.length} slide{chapter.rows.length === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-[#BDBDBD]">{clock(seconds)}</span>
              </div>
              <ul>
                {chapter.rows.map((row) => {
                  const { estimate } = row
                  const long = estimate.seconds > 150
                  const thin = estimate.noteWords < 10
                  return (
                    <li key={row.slide.id}>
                      <button
                        onClick={() => go(row.at)}
                        aria-current={row.at === index ? "step" : undefined}
                        title={`Speaking ${clock(estimate.speak)} · reading ${clock(estimate.read)}${estimate.images ? ` · images ${clock(estimate.images)}` : ""} · change ${clock(estimate.change)}`}
                        className={`grid w-full grid-cols-[28px_minmax(0,1fr)_auto_44px_64px] items-center gap-3 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-white/5 ${
                          row.at === index ? "bg-[#0D99FF]/10" : ""
                        }`}
                      >
                        <span className="font-mono tabular-nums text-[#6F6F6F]">{String(row.at + 1).padStart(2, "0")}</span>
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="size-1.5 shrink-0 rounded-full" style={{ background: speakerColor[row.slide.speaker] }} />
                          <span className="truncate text-[#E6E6E6]">{row.slide.title}</span>
                          {long && <span className="shrink-0 rounded border border-[#E5C07B]/40 px-1 text-[10px] text-[#E5C07B]">Long</span>}
                          {thin && <span className="shrink-0 rounded border border-white/15 px-1 text-[10px] text-[#9A9A9A]">Thin notes</span>}
                        </span>
                        <span className="hidden font-mono text-[10px] tabular-nums text-[#7E7E7E] sm:block" title="Words in the notes / words on the slide">
                          {estimate.noteWords} / {estimate.slideWords}
                        </span>
                        <span className="text-right font-mono tabular-nums text-[#E6E6E6]">{clock(estimate.seconds)}</span>
                        <span className="h-1 rounded-full bg-white/[0.06]">
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${(estimate.seconds / longest) * 100}%`, background: speakerColor[row.slide.speaker] }}
                          />
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </section>

      <p className="border-t border-white/10 pt-4 text-xs leading-relaxed text-[#8A8A8A]">
        Per slide: words in the speaker notes ÷ pace × notes style, + {READ_PER_WORD} s per word on the slide (max {READ_MAX} s) so
        the room can read, + {PER_IMAGE} s per screenshot, + {TRANSITION} s to change slides. Edited notes, live text fixes and
        added slides count. Columns: notes words / slide words. Pace and notes style are saved in this browser and used by the
        presenter view.
      </p>
    </div>
  )
}
