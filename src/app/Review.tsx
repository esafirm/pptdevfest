import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from "react"
import { CustomSlideView, Icon, SlideBox, slides } from "./deck"
import { authorColor, timeAgo } from "./review"
import type { Review, ReviewComment, Suggestion } from "./review"
import { noteFor, setPreview, slideTexts, useOverrideState } from "./overrides"

export type Draft = { x: number; y: number } | null

/** Top-level threads of one slide, oldest first, numbered the way the pins are. */
export function threadsFor(comments: ReviewComment[], slide: string) {
  return comments.filter((item) => item.slide === slide && !item.parent)
}

/** "Esa commented on slide 7": shown when someone else's comment arrives. */
export function IncomingToast({
  review,
  onView,
}: {
  review: Review
  onView: (comment: ReviewComment) => void
}) {
  const incoming = review.incoming
  const { dismissIncoming } = review
  useEffect(() => {
    if (!incoming) return
    const timer = window.setTimeout(dismissIncoming, 10_000)
    return () => window.clearTimeout(timer)
  }, [incoming, dismissIncoming])
  if (!incoming) return null
  const { comment, count } = incoming
  const at = slides.findIndex((item) => item.id === comment.slide) + 1
  const color = authorColor(comment.author)
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-5 top-[72px] z-50 flex w-[320px] items-start gap-3 rounded-lg border border-white/10 bg-[#2C2C2C] p-3 text-xs text-[#E6E6E6] shadow-[0_10px_40px_rgba(0,0,0,0.45)] sm:right-8"
    >
      <span
        className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full rounded-bl-none text-[10px] font-semibold text-white"
        style={{ background: color }}
        aria-hidden
      >
        {comment.author.trim().charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[#A8A8A8]">
          <strong className="font-semibold text-white">{comment.author}</strong>{" "}
          {comment.parent ? "replied" : "commented"} on slide {at}
          {count > 1 ? ` · +${count - 1} more` : ""}
        </span>
        <span className="mt-1 line-clamp-2 block break-words text-[13px] leading-snug text-[#DCDCDC]">
          {comment.body}
        </span>
        <button
          onClick={() => {
            onView(comment)
            dismissIncoming()
          }}
          className="mt-2 font-semibold text-[#0D99FF] hover:underline"
        >
          View
        </button>
      </span>
      <button
        onClick={dismissIncoming}
        aria-label="Dismiss"
        className="rounded p-0.5 text-[#8A8A8A] hover:bg-white/10 hover:text-white"
      >
        <Icon name="close" className="size-3.5" />
      </button>
    </div>
  )
}

function Pin({
  number,
  color,
  active,
  resolved,
  onClick,
}: {
  number: number
  color: string
  active: boolean
  resolved: boolean
  onClick?: () => void
}) {
  return (
    <button
      onClick={onClick}
      aria-label={`Comment ${number}`}
      className={`flex size-7 items-center justify-center rounded-full rounded-bl-none text-[11px] font-semibold text-white shadow-[0_2px_8px_rgba(0,0,0,0.3)] transition-transform ${
        active ? "scale-110 ring-2 ring-white" : ""
      } ${resolved ? "opacity-50" : ""}`}
      style={{ background: color }}
    >
      {number}
    </button>
  )
}

/** Pins, the click-to-place layer and the composer, drawn over the slide. */
export function ReviewLayer({
  review,
  slide,
  draft,
  setDraft,
  active,
  setActive,
  showResolved,
}: {
  review: Review
  slide: string
  draft: Draft
  setDraft: (draft: Draft) => void
  active: string | null
  setActive: (id: string | null) => void
  showResolved: boolean
}) {
  const threads = threadsFor(review.comments, slide)
  const [autoFix, setAutoFix] = useState<string | null>(null)
  const openAt = active ? threads.findIndex((item) => item.id === active) : -1
  const open = openAt >= 0 && threads[openAt].x !== null && threads[openAt].y !== null ? threads[openAt] : null
  return (
    <>
      <button
        aria-label="Click anywhere on the slide to add a comment"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          setActive(null)
          setDraft({
            x: (event.clientX - rect.left) / rect.width,
            y: (event.clientY - rect.top) / rect.height,
          })
        }}
        className="absolute inset-0 z-30 cursor-crosshair"
      />
      {threads.map((thread, at) =>
        thread.x === null || thread.y === null || (thread.resolved && !showResolved) ? null : (
          <div
            key={thread.id}
            className="absolute z-40 -translate-y-full"
            style={{ left: `${thread.x * 100}%`, top: `${thread.y * 100}%` }}
          >
            <Pin
              number={at + 1}
              color={authorColor(thread.author)}
              active={active === thread.id}
              resolved={Boolean(thread.resolved)}
              onClick={() => {
                setDraft(null)
                setActive(active === thread.id ? null : thread.id)
              }}
            />
          </div>
        ),
      )}
      {open && !draft && (
        <ThreadPopover
          review={review}
          thread={open}
          number={openAt + 1}
          close={() => setActive(null)}
          autoFix={autoFix === open.id}
          onAutoFixDone={() => setAutoFix(null)}
        />
      )}
      {draft && (
        <Composer
          review={review}
          slide={slide}
          draft={draft}
          close={() => setDraft(null)}
          onPosted={(id, fixIt) => {
            if (fixIt) setAutoFix(id)
            setActive(id)
          }}
        />
      )}
    </>
  )
}

/** The open thread, shown right on the slide next to its pin (like the composer). */
function ThreadPopover({
  review,
  thread,
  number,
  close,
  autoFix,
  onAutoFixDone,
}: {
  review: Review
  thread: ReviewComment
  number: number
  close: () => void
  autoFix: boolean
  onAutoFixDone: () => void
}) {
  const x = thread.x ?? 0
  const y = thread.y ?? 0
  const left = x > 0.55
  const replies = review.comments.filter((item) => item.parent === thread.id)
  // Sit next to the pin, but slide up or down so the whole card (and its buttons) stays on the slide.
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState<number | null>(null)
  useLayoutEffect(() => {
    const element = box.current
    const stage = element?.offsetParent as HTMLElement | null
    if (!element || !stage) return
    const place = () => {
      const height = stage.clientHeight
      setTop(Math.max(8, Math.min(y * height - 36, height - element.offsetHeight - 8)))
    }
    place()
    const watcher = new ResizeObserver(place)
    watcher.observe(element)
    watcher.observe(stage)
    return () => watcher.disconnect()
  }, [y])
  return (
    <div
      ref={box}
      className="absolute z-50 flex w-[330px]"
      style={{
        left: `${x * 100}%`,
        top: top === null ? `${y * 100}%` : `${top}px`,
        visibility: top === null ? "hidden" : undefined,
        transform: `translateX(${left ? "calc(-100% - 12px)" : "40px"})`,
        maxHeight: "calc(100% - 16px)",
      }}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Escape") close()
      }}
    >
      <div className="flex min-h-0 w-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#1E1E1E] font-sans text-[#E6E6E6] shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-3 py-2 text-xs">
          <span className="text-[#BDBDBD]">Comment {number}</span>
          <button onClick={close} aria-label="Close comment" className="rounded p-1 text-[#9A9A9A] hover:bg-white/10 hover:text-white">
            <Icon name="close" className="size-3.5" />
          </button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto p-2">
          <Thread
            review={review}
            thread={thread}
            number={number}
            replies={replies}
            active
            floating
            onSelect={() => undefined}
            onCurrentSlide
            autoFix={autoFix}
            onAutoFixDone={onAutoFixDone}
          />
        </ul>
      </div>
    </div>
  )
}

function NameField({ review }: { review: Review }) {
  const [value, setValue] = useState(review.name)
  // Saved on Enter and when the field loses focus, so typing a name and then
  // clicking the slide just works. (A div, not a form: this also renders inside
  // the composer's form.)
  const save = () => {
    if (value.trim()) review.setName(value.trim().slice(0, 40))
  }
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="review-name" className="text-xs text-[#555]">
        Your name, shown on your comments
      </label>
      <div className="flex gap-2">
        {["Ryo", "Esa"].map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => review.setName(option)}
            className="rounded-md border border-black/10 px-2.5 py-1.5 text-xs hover:bg-black/5"
          >
            {option}
          </button>
        ))}
        <input
          id="review-name"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            save()
          }}
          placeholder="Other name"
          maxLength={40}
          className="min-w-0 flex-1 rounded-md border border-black/15 px-2 py-1.5 text-xs outline-none focus:border-[#0D99FF]"
        />
      </div>
    </div>
  )
}

function Composer({
  review,
  slide,
  draft,
  close,
  onPosted,
}: {
  review: Review
  slide: string
  draft: { x: number; y: number }
  close: () => void
  /** fixIt: run Fix now on the new thread right away. */
  onPosted: (id: string, fixIt: boolean) => void
}) {
  const [body, setBody] = useState("")
  const [busy, setBusy] = useState<"post" | "fix" | null>(null)
  const [problem, setProblem] = useState("")
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => area.current?.focus(), [review.name])

  const submit = async (event?: FormEvent, fixIt = false) => {
    event?.preventDefault()
    if (!body.trim() || busy) return
    setBusy(fixIt ? "fix" : "post")
    setProblem("")
    try {
      const comment = await review.add({ slide, body: body.trim(), x: draft.x, y: draft.y })
      onPosted(comment.id, fixIt)
      close()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : "Could not post the comment.")
    } finally {
      setBusy(null)
    }
  }

  const keys = (event: ReactKeyboardEvent) => {
    if (event.key === "Escape") close()
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void submit()
  }

  return (
    <div
      className="absolute z-50"
      style={{
        left: `${draft.x * 100}%`,
        top: `${draft.y * 100}%`,
        transform: `translate(${draft.x > 0.68 ? "calc(-100% - 8px)" : "8px"}, ${draft.y > 0.55 ? "calc(-100% - 8px)" : "8px"})`,
      }}
      onClick={(event) => event.stopPropagation()}
    >
      <span
        className="absolute size-3 rounded-full border-2 border-white bg-[#0D99FF]"
        style={{
          left: draft.x > 0.68 ? "calc(100% + 2px)" : "-14px",
          top: draft.y > 0.55 ? "calc(100% + 2px)" : "-14px",
        }}
      />
      <form
        onSubmit={submit}
        onKeyDown={keys}
        className="flex w-72 flex-col gap-2.5 rounded-xl bg-white p-3 font-sans text-[#141414] shadow-[0_8px_30px_rgba(0,0,0,0.25)]"
      >
        {!review.name ? (
          <NameField review={review} />
        ) : (
          <>
            <textarea
              id="review-new-comment"
              ref={area}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={2000}
              rows={3}
              placeholder={`Comment on slide ${slides.findIndex((item) => item.id === slide) + 1}…`}
              className="resize-none rounded-md border border-black/15 px-2.5 py-2 text-sm outline-none focus:border-[#0D99FF]"
            />
            {problem && <p className="text-xs text-[#C5221F]">{problem}</p>}
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#888]">
                as <strong style={{ color: authorColor(review.name) }}>{review.name}</strong>
              </span>
              <div className="flex gap-1.5">
                <button type="button" onClick={close} className="rounded-md px-2 py-1.5 text-xs text-[#555] hover:bg-black/5">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!body.trim() || Boolean(busy)}
                  className="rounded-md border border-black/15 px-2.5 py-1.5 text-xs font-semibold text-[#141414] hover:bg-black/5 disabled:opacity-40"
                >
                  {busy === "post" ? "Posting…" : "Post"}
                </button>
                <button
                  type="button"
                  disabled={!body.trim() || Boolean(busy)}
                  onClick={() => void submit(undefined, true)}
                  title="Post, then AI fixes the text or adds the slides you asked for right away (you approve before it changes for everyone)"
                  className="rounded-md bg-[#0D99FF] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3AAEFF] disabled:opacity-40"
                >
                  {busy === "fix" ? "Posting…" : "Post & fix"}
                </button>
              </div>
            </div>
          </>
        )}
      </form>
    </div>
  )
}

/** The text under a comment's pin, so "change this" has something to point at. */
function pinnedText(root: Element, thread: ReviewComment) {
  if (thread.x === null || thread.y === null) return ""
  const rect = root.getBoundingClientRect()
  const x = rect.left + thread.x * rect.width
  const y = rect.top + thread.y * rect.height
  for (const element of document.elementsFromPoint(x, y)) {
    if (!root.contains(element) || element === root) continue
    const text = (element as HTMLElement).innerText?.trim()
    if (text && text.length <= 300) return text
  }
  return ""
}

function Thread({
  review,
  thread,
  number,
  replies,
  active,
  onSelect,
  slideLabel,
  onCurrentSlide,
  floating = false,
  autoFix = false,
  onAutoFixDone,
}: {
  review: Review
  thread: ReviewComment
  number: number
  replies: ReviewComment[]
  active: boolean
  onSelect: () => void
  slideLabel?: string
  /** "Fix now" reads the slide on screen, so it only works on the current slide. */
  onCurrentSlide: boolean
  /** Shown in the popover on the slide instead of the side panel. */
  floating?: boolean
  /** Run Fix now as soon as this mounts ("Post & fix"). */
  autoFix?: boolean
  onAutoFixDone?: () => void
}) {
  const item = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (active && !floating) item.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [active, floating, thread.fix, thread.resolved, replies.length])
  const [reply, setReply] = useState("")
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const overrides = useOverrideState()
  const applied = overrides.overrides.filter((item) => item.thread === thread.id)
  const addedSlides = slides.filter((item) => item.custom?.thread === thread.id)
  const [fix, setFixState] = useState<
    { status: "thinking" } | { status: "ready"; result: Suggestion } | { status: "error"; message: string } | null
  >(null)
  const previewing = fix?.status === "ready" && fix.result.can_fix
  // A suggestion previews on this screen only; drop it when the thread goes away.
  useEffect(() => {
    if (!previewing) return
    return () => setPreview(null)
  }, [previewing])

  const fixNow = async (auto = false) => {
    const root = document.querySelector(`[data-slide-root="${thread.slide}"]`)
    const slideData = slides.find((item) => item.id === thread.slide)
    if (!root || !slideData) return
    setPreview(null)
    setFixState({ status: "thinking" })
    try {
      const pairs = slideTexts(root)
      const result = await review.suggestFix({
        thread: thread.id,
        texts: [...pairs.keys()],
        note: noteFor(overrides, thread.slide, slideData.note),
        title: slideData.title,
        pinned: pinnedText(root, thread),
      })
      // The AI edits what viewers see; store the fix against the slide's original string.
      const edits = result.edits.map((edit) => ({ from: pairs.get(edit.from) ?? edit.from, to: edit.to, shown: edit.from }))
      const ready = { ...result, edits }
      setFixState({ status: "ready", result: ready })
      if (ready.can_fix) setPreview({ slide: thread.slide, edits, note: ready.note })
      // "Post & fix" on something that isn't a text change: hand it to Claude straight away.
      else if (auto && !thread.fix) await review.setFix(thread.id, "queued")
    } catch (failure) {
      setFixState({ status: "error", message: failure instanceof Error ? failure.message : "Could not get a fix." })
    }
  }

  const apply = (result: Suggestion) =>
    act(async () => {
      await review.applyFix({
        slide: thread.slide,
        thread: thread.id,
        edits: result.edits.map(({ from, to }) => ({ from, to })),
        note: result.note,
        summary: result.summary,
        slides: result.slides,
      })
      setPreview(null)
      setFixState(null)
    })

  const discard = () => {
    setPreview(null)
    setFixState(null)
  }

  const autoStarted = useRef(false)
  useEffect(() => {
    if (!autoFix || autoStarted.current || !onCurrentSlide) return
    autoStarted.current = true
    onAutoFixDone?.()
    void fixNow(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFix, onCurrentSlide])

  const pill =
    "rounded-md border border-white/15 px-2 py-1 text-[11px] text-[#DCDCDC] transition-colors hover:border-white/35 hover:bg-white/10 hover:text-white disabled:opacity-40"
  const primary = "rounded-md bg-[#0D99FF] px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#3AAEFF] disabled:opacity-40"
  const act = async (task: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await task()
    } catch (failure) {
      review.setError(failure instanceof Error ? failure.message : "Something went wrong.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <li
      ref={item}
      className={`rounded-lg p-3 transition-colors ${
        floating ? "" : active ? "border border-[#0D99FF] bg-[#0D99FF]/[0.07]" : "border border-white/[0.08] hover:border-white/20"
      }`}
    >
      <button onClick={onSelect} className={`flex w-full items-start gap-2.5 text-left ${thread.resolved ? "opacity-60" : ""}`}>
        <span
          className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full rounded-bl-none text-[10px] font-semibold text-white"
          style={{ background: authorColor(thread.author) }}
        >
          {number}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2 text-xs">
            <strong className="font-semibold text-white">{thread.author}</strong>
            <span className="shrink-0 text-[#8A8A8A]">
              {slideLabel ? `${slideLabel} · ` : ""}
              {timeAgo(thread.created_at)}
            </span>
          </span>
          <span className="mt-1 block whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[#DCDCDC]">
            {thread.body}
          </span>
          {thread.fix === "queued" && (
            <span className="mt-1.5 inline-flex items-center gap-1.5 rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-[#BDBDBD]">
              <span className="size-1.5 rounded-full bg-[#FFA629]" />
              Queued for Claude
            </span>
          )}
          {thread.fix === "done" && (
            <span className="mt-1.5 inline-flex items-center gap-1.5 rounded border border-[#14AE5C]/40 px-1.5 py-0.5 text-[10px] text-[#5BD08D]">
              <span className="size-1.5 rounded-full bg-[#14AE5C]" />
              Fixed by Claude
            </span>
          )}
        </span>
      </button>
      {replies.length > 0 && (
        <ul className="ml-[34px] mt-2.5 space-y-2 border-l border-white/10 pl-3">
          {replies.map((item) => (
            <li key={item.id} className="text-xs">
              <span className="flex items-baseline justify-between gap-2">
                <strong style={{ color: authorColor(item.author) }}>{item.author}</strong>
                <span className="flex items-center gap-2 text-[#8A8A8A]">
                  {timeAgo(item.created_at)}
                  {item.mine && (
                    <button
                      disabled={busy}
                      onClick={() => void act(() => review.remove(item.id))}
                      className="hover:text-white"
                    >
                      Delete
                    </button>
                  )}
                </span>
              </span>
              <span className="mt-0.5 block whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[#DCDCDC]">
                {item.body}
              </span>
            </li>
          ))}
        </ul>
      )}
      {active && (
        <form
          className="ml-[34px] mt-2.5 flex gap-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            const text = reply.trim()
            if (!text || !review.name) return
            void act(async () => {
              await review.add({ slide: thread.slide, body: text, parent: thread.id })
              setReply("")
            })
          }}
        >
          <input
            id={`reply-${thread.id}`}
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            placeholder={review.name ? "Reply…" : "Set your name first"}
            disabled={!review.name}
            maxLength={2000}
            className="min-w-0 flex-1 rounded-md border border-white/15 bg-white/5 px-2 py-1.5 text-xs text-white outline-none placeholder:text-[#777] focus:border-[#0D99FF]"
          />
          <button
            disabled={!reply.trim() || busy}
            className="rounded-md bg-[#0D99FF] px-2.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            Reply
          </button>
        </form>
      )}
      {fix?.status === "thinking" && (
        <p className="ml-[34px] mt-2.5 flex items-center gap-2 text-xs text-[#9CCBFF]">
          <span className="size-1.5 animate-pulse rounded-full bg-[#0D99FF]" />
          Reading the thread and the slide…
        </p>
      )}
      {fix?.status === "error" && (
        <p className="ml-[34px] mt-2.5 text-xs text-[#FFB4A3]">
          {fix.message}{" "}
          <button className="underline" onClick={() => setFixState(null)}>
            OK
          </button>
        </p>
      )}
      {fix?.status === "ready" && !fix.result.can_fix && (
        <div className="ml-[34px] mt-2.5 rounded-md border border-white/10 p-2.5 text-xs">
          <p className="text-[#DCDCDC]">Needs Claude: {fix.result.reason}</p>
          {thread.fix === "queued" && (
            <p className="mt-1 text-[#BDBDBD]">Queued for Claude: it gets fixed in the deck’s source, then Claude replies here.</p>
          )}
          <div className="mt-2 flex gap-1.5">
            {!thread.fix && (
              <button
                disabled={busy}
                className={primary}
                onClick={() =>
                  void act(async () => {
                    await review.setFix(thread.id, "queued")
                    setFixState(null)
                  })
                }
              >
                Ask Claude to fix
              </button>
            )}
            <button className={pill} onClick={() => setFixState(null)}>
              Close
            </button>
          </div>
        </div>
      )}
      {fix?.status === "ready" && fix.result.can_fix && (
        <div className="ml-[34px] mt-2.5 rounded-md border border-[#0D99FF]/40 bg-[#0D99FF]/[0.07] p-2.5 text-xs">
          <p className="text-[11px] text-[#9CCBFF]">
            Suggested fix{fix.result.edits.length > 0 ? " · previewing on the slide" : ""}
          </p>
          {fix.result.summary && <p className="mt-1 text-[#DCDCDC]">{fix.result.summary}</p>}
          <ul className="mt-2 space-y-2">
            {fix.result.edits.map((edit) => (
              <li key={edit.from}>
                <span className="block text-[#8A8A8A] line-through">{(edit as { shown?: string }).shown ?? edit.from}</span>
                <span className="block text-white">{edit.to || <em className="text-[#8A8A8A]">(removed)</em>}</span>
              </li>
            ))}
            {(fix.result.slides ?? []).length > 0 && (
              <li>
                <span className="block text-[#BDBDBD]">
                  Adds {fix.result.slides!.length} slide{fix.result.slides!.length === 1 ? "" : "s"} right after this one:
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {fix.result.slides!.map((item, at) => (
                    <figure key={at}>
                      <div className="pointer-events-none overflow-hidden rounded-sm border border-white/10">
                        <SlideBox>
                          <CustomSlideView slide={item} chapter={slides.find((entry) => entry.id === thread.slide)?.chapter ?? ""} />
                        </SlideBox>
                      </div>
                      <figcaption className="mt-1 line-clamp-2 text-[11px] text-[#DCDCDC]">
                        <span className="text-[#8A8A8A]">{item.speaker} · </span>
                        {item.title}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </li>
            )}
            {fix.result.note && (
              <li>
                <details>
                  <summary className="cursor-pointer text-[#BDBDBD]">Speaker notes updated</summary>
                  <p className="mt-1 whitespace-pre-wrap text-[#DCDCDC]">{fix.result.note}</p>
                </details>
              </li>
            )}
          </ul>
          <div className="mt-2.5 flex gap-1.5">
            <button
              disabled={busy}
              onClick={() => void apply(fix.result)}
              className="rounded-md bg-[#0D99FF] px-2.5 py-1 font-semibold text-white disabled:opacity-40"
            >
              {busy ? "Applying…" : "Apply for everyone"}
            </button>
            <button onClick={discard} className="rounded-md px-2.5 py-1 text-[#BDBDBD] hover:bg-white/10">
              Discard
            </button>
          </div>
        </div>
      )}
      <div className="ml-[34px] mt-2.5 flex flex-wrap gap-1.5">
        {onCurrentSlide && !fix && (
          <button
            disabled={busy}
            onClick={() => void fixNow()}
            title="AI fixes the text or adds the slides this comment asks for; you see it first, then apply it for everyone"
            className={thread.resolved ? pill : primary}
          >
            Fix now
          </button>
        )}
        <button disabled={busy} onClick={() => void act(() => review.resolve(thread.id, !thread.resolved))} className={pill}>
          {thread.resolved ? "Reopen" : "Resolve"}
        </button>
        {(applied.length > 0 || addedSlides.length > 0) && (
          <button disabled={busy} onClick={() => void act(() => review.revertFix(thread.id))} className={pill}>
            Revert fix
          </button>
        )}
        {!thread.resolved && !thread.fix && (
          <button
            disabled={busy}
            onClick={() => void act(() => review.setFix(thread.id, "queued"))}
            title="For layout or bigger changes: Claude edits the deck's source, deploys, then replies here"
            className={pill}
          >
            Ask Claude
          </button>
        )}
        {thread.fix === "queued" && (
          <button disabled={busy} onClick={() => void act(() => review.setFix(thread.id, null))} className={pill}>
            Cancel Claude
          </button>
        )}
        {thread.mine &&
          (confirming ? (
            <span className="flex items-center gap-1.5 text-[11px] text-[#BDBDBD]">
              Delete thread?
              <button className="rounded-md bg-[#F24822] px-2 py-1 font-semibold text-white" onClick={() => void act(() => review.remove(thread.id))}>
                Delete
              </button>
              <button className={pill} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </span>
          ) : (
            <button disabled={busy} onClick={() => setConfirming(true)} className={pill}>
              Delete
            </button>
          ))}
      </div>
    </li>
  )
}

/** Side panel: the current slide's threads, or every slide's. */
export function ReviewPanel({
  review,
  index,
  go,
  active,
  setActive,
  showResolved,
  setShowResolved,
}: {
  review: Review
  index: number
  go: (index: number) => void
  active: string | null
  setActive: (id: string | null) => void
  showResolved: boolean
  setShowResolved: (value: boolean) => void
}) {
  const [scope, setScope] = useState<"slide" | "all">("slide")
  const [key, setKey] = useState("")
  const slide = slides[index]
  const replies = useMemo(() => {
    const map = new Map<string, ReviewComment[]>()
    for (const item of review.comments)
      if (item.parent) map.set(item.parent, [...(map.get(item.parent) ?? []), item])
    return map
  }, [review.comments])

  const groups = (scope === "slide" ? [slide] : slides)
    .map((item) => ({
      slide: item,
      at: slides.indexOf(item),
      threads: threadsFor(review.comments, item.id),
    }))
    .map((group) => ({
      ...group,
      shown: group.threads
        .map((thread, at) => ({ thread, number: at + 1 }))
        .filter(({ thread }) => showResolved || !thread.resolved),
    }))
    .filter((group) => scope === "slide" || group.shown.length > 0)

  const open = review.comments.filter((item) => !item.parent && !item.resolved).length
  const queued = review.comments.filter((item) => !item.parent && !item.resolved && item.fix === "queued").length

  return (
    <aside className="flex w-[340px] shrink-0 flex-col self-stretch overflow-hidden rounded-xl border border-white/10 bg-[#1A1A1A]" aria-label="Comments">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Comments</h2>
          <p className="flex items-center gap-1.5 text-[11px] text-[#8A8A8A]">
            {open} open
            {queued > 0 && (
              <>
                <span aria-hidden>·</span>
                <span className="text-[#FFC470]">{queued} for Claude</span>
              </>
            )}
            <span aria-hidden>·</span>
            <span
              className="flex items-center gap-1"
              title={
                review.live === "live"
                  ? "Connected: new comments and fixes appear the moment they happen."
                  : review.live === "polling"
                    ? "Updates every few seconds. Instant updates switch on once the API is deployed with wrangler (live bridge)."
                    : "Connecting to the live bridge. Comments still update every few seconds."
              }
            >
              <span
                className={`size-1.5 rounded-full ${
                  review.live === "live" ? "bg-[#14AE5C]" : review.live === "polling" ? "bg-[#8A8A8A]" : "animate-pulse bg-[#8A8A8A]"
                }`}
              />
              {review.live === "live" ? "Live" : review.live === "polling" ? "Auto-sync" : "Connecting…"}
            </span>
          </p>
        </div>
        <button onClick={() => review.setOpen(false)} aria-label="Close comments" className="rounded p-1.5 hover:bg-white/10">
          <Icon name="close" className="size-4" />
        </button>
      </div>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2 text-xs">
        <div className="flex rounded-md bg-white/5 p-0.5">
          {(["slide", "all"] as const).map((option) => (
            <button
              key={option}
              onClick={() => setScope(option)}
              className={`rounded px-2.5 py-1 ${scope === option ? "bg-white/15 text-white" : "text-[#9A9A9A]"}`}
            >
              {option === "slide" ? `Slide ${index + 1}` : "All slides"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-[#9A9A9A]">
          <input
            id="review-show-resolved"
            type="checkbox"
            checked={showResolved}
            onChange={(event) => setShowResolved(event.target.checked)}
            className="accent-[#0D99FF]"
          />
          Resolved
        </label>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {!review.name && (
          <div className="rounded-lg bg-white p-3 text-[#141414]">
            <NameField review={review} />
          </div>
        )}
        {review.status === "locked" && (
          <form
            className="space-y-2 rounded-lg border border-white/10 p-3 text-xs"
            onSubmit={(event) => {
              event.preventDefault()
              if (key.trim()) review.setKey(key.trim())
            }}
          >
            <label htmlFor="review-key" className="block text-[#DCDCDC]">
              These comments are private. Enter the review key you got from Ryo.
            </label>
            <div className="flex gap-1.5">
              <input
                id="review-key"
                type="password"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                className="min-w-0 flex-1 rounded-md border border-white/15 bg-white/5 px-2 py-1.5 text-white outline-none focus:border-[#0D99FF]"
              />
              <button className="rounded-md bg-[#0D99FF] px-2.5 font-semibold text-white">Open</button>
            </div>
          </form>
        )}
        {review.error && review.status !== "locked" && (
          <p className="rounded-md bg-[#F24822]/15 px-3 py-2 text-xs text-[#FFB4A3]">
            {review.error}{" "}
            <button className="underline" onClick={() => void review.reload()}>
              Try again
            </button>
          </p>
        )}
        {review.status === "loading" && review.comments.length === 0 && (
          <p className="text-xs text-[#8A8A8A]">Loading comments…</p>
        )}

        {groups.map((group) => (
          <section key={group.slide.id} className="space-y-2">
            {scope === "all" && (
              <button
                onClick={() => {
                  go(group.at)
                  setScope("slide")
                }}
                className="text-left text-[11px] text-[#8A8A8A] hover:text-white"
              >
                Slide {group.at + 1} · {group.slide.title}
              </button>
            )}
            {group.shown.length === 0 ? (
              review.status === "ready" && (
                <p className="text-xs leading-relaxed text-[#8A8A8A]">
                  No comments on this slide yet. Click anywhere on the slide to pin one there.
                </p>
              )
            ) : (
              <ul className="space-y-2">
                {group.shown.map(({ thread, number }) => (
                  <Thread
                    key={thread.id}
                    review={review}
                    thread={thread}
                    number={number}
                    replies={replies.get(thread.id) ?? []}
                    active={active === thread.id}
                    onCurrentSlide={thread.slide === slide.id}
                    onSelect={() => {
                      if (scope === "all") {
                        go(group.at)
                        setScope("slide")
                      }
                      setActive(active === thread.id ? null : thread.id)
                    }}
                  />
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      <p className="border-t border-white/10 px-4 py-2.5 text-[11px] leading-relaxed text-[#7E7E7E]">
        Click the slide to pin a comment · C to show or hide · comments never show in Present
      </p>
    </aside>
  )
}
