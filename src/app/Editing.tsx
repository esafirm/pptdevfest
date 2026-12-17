import { useEffect, useRef, useState } from "react"
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react"
import { CustomSlideView, Icon, SlideBox, slideImageUrl, slides, speakerColor } from "./deck"
import type { Slide } from "./deck"
import { readLocal, writeLocal } from "./api"
import { SPEAKERS, addSlide, deleteSlide, deleteSlideImage, preparePhoto, resetNote, saveNote, updateSlide, uploadSlideImage } from "./edits"
import type { SlideFields } from "./edits"
import { noteFor, useOverrideState } from "./overrides"

const errorText = (failure: unknown, fallback: string) => (failure instanceof Error ? failure.message : fallback)

const pill =
  "inline-flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-[#DCDCDC] transition-colors hover:border-white/40 hover:bg-white/5 hover:text-white disabled:opacity-40"
const primary =
  "rounded-md bg-[#0D99FF] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#3AAEFF] disabled:opacity-40"
const field =
  "w-full rounded-md border border-white/15 bg-[#111111] px-3 py-2 text-sm text-[#F2F2F2] outline-none transition-colors placeholder:text-[#6F6F6F] focus:border-[#0D99FF]"

/* ------------------------------------------------------------ speaker notes */

/**
 * A slide's speaker notes, with Edit → Save for everyone. Saved notes show at once in
 * every open deck and presenter view.
 */
export function NotesBlock({
  slide,
  editable,
  className,
}: {
  slide: Slide
  editable: boolean
  className: string
}) {
  const overrides = useOverrideState()
  const note = noteFor(overrides, slide.id, slide.note)
  const edited = slide.custom ? undefined : overrides.overrides.find((item) => item.slide === slide.id && item.kind === "note")
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState("")
  const area = useRef<HTMLTextAreaElement>(null)

  // Another slide: drop an unsaved edit.
  useEffect(() => {
    setDraft(null)
    setProblem("")
  }, [slide.id])
  useEffect(() => {
    if (draft === null) return
    const element = area.current
    if (element && document.activeElement !== element) {
      element.focus()
      element.setSelectionRange(element.value.length, element.value.length)
    }
  }, [draft])

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true)
    setProblem("")
    try {
      await task()
      setDraft(null)
    } catch (failure) {
      setProblem(errorText(failure, "Could not save the notes."))
    } finally {
      setBusy(false)
    }
  }
  const save = () => {
    if (draft === null) return
    const text = draft.trim()
    if (text === note.trim()) return setDraft(null)
    void run(() => saveNote(slide, text))
  }
  const canSave = draft !== null && (slide.custom ? true : draft.trim().length > 0)
  const at = slides.findIndex((item) => item.id === slide.id)
  const next = at >= 0 ? slides[at + 1] : undefined
  const handoff = next && next.speaker !== slide.speaker ? next.speaker : null

  if (draft !== null)
    return (
      <div>
        <textarea
          ref={area}
          aria-label={`Speaker notes for ${slide.title}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation()
              setDraft(null)
            }
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && canSave) save()
          }}
          rows={9}
          maxLength={4000}
          className={`${field} resize-y text-base leading-relaxed`}
        />
        {problem && <p className="mt-2 text-xs text-[#FF7A6B]">{problem}</p>}
        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#8A8A8A]">Saved for everyone, live in the presenter view. ⌘↵ to save.</span>
          <div className="flex shrink-0 gap-1.5">
            <button onClick={() => setDraft(null)} className={pill}>
              Cancel
            </button>
            <button onClick={save} disabled={busy || !canSave} className={primary}>
              {busy ? "Saving…" : "Save notes"}
            </button>
          </div>
        </div>
      </div>
    )

  return (
    <div>
      <SpeakerTag speaker={slide.speaker} />
      {note && <p className={`whitespace-pre-line ${className}`}>{note}</p>}
      {handoff && <SpeakerTag speaker={handoff} next />}
      {editable && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-[#8A8A8A]">
          <button onClick={() => setDraft(note)} className={pill}>
            <Icon name="edit" className="size-3.5" />
            Edit notes
          </button>
          {edited && (
            <span className="flex items-center gap-2">
              Edited from the deck
              <button
                disabled={busy}
                onClick={() => void run(() => resetNote(edited))}
                className="text-[#BDBDBD] underline underline-offset-2 hover:text-white"
              >
                Reset to original
              </button>
            </span>
          )}
          {problem && <span className="text-[#FF7A6B]">{problem}</span>}
        </div>
      )}
    </div>
  )
}

/** Who talks on this slide (“● Ryo”), or with `next`, who takes the next slide (“→ Esa”). */
function SpeakerTag({ speaker, next }: { speaker: Slide["speaker"]; next?: boolean }) {
  return (
    <p className={`flex items-center gap-1.5 text-xs font-semibold text-[#DCDCDC] ${next ? "mt-3" : "mb-2"}`}>
      {next && <span className="text-[#8A8A8A]">→</span>}
      <span className="size-2 rounded-full" style={{ background: speakerColor[speaker] }} />
      {speaker}
    </p>
  )
}

/* ------------------------------------------------------------ add / edit slide */

export type EditorMode = { mode: "add"; after: Slide } | { mode: "edit"; slide: Slide }

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-md border border-white/10 bg-[#111111] p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs transition-colors ${
            value === option.value ? "bg-[#2C2C2C] text-white" : "text-[#9A9A9A] hover:text-white"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** A labelled input. `group`: the child labels itself (a radio group), so no <label>. */
function Field({ label, hint, group = false, children }: { label: string; hint?: string; group?: boolean; children: ReactNode }) {
  const Tag = group ? "div" : "label"
  return (
    <Tag className="block">
      <span className="mb-1.5 flex items-baseline justify-between text-xs text-[#BDBDBD]">
        {label}
        {hint && <span className="text-[11px] text-[#7E7E7E]">{hint}</span>}
      </span>
      {children}
    </Tag>
  )
}

/**
 * Add a slide after the current one (or change an added slide), from the deck's own
 * templates, with a live preview. Saved in the API: every open deck gets it at once.
 */
export function SlideEditor({
  editor,
  comments,
  close,
  onSaved,
}: {
  editor: EditorMode
  /** Comments on the slide being edited (deleting the slide removes them). */
  comments: number
  close: () => void
  onSaved: (id: string | null) => void
}) {
  const editing = editor.mode === "edit" ? editor.slide : null
  const anchor = editor.mode === "add" ? editor.after : null
  const overrides = useOverrideState()
  const [fields, setFields] = useState<SlideFields>(() =>
    editing?.custom
      ? {
          layout: editing.custom.layout,
          kicker: editing.custom.kicker,
          title: editing.custom.title,
          body: editing.custom.body,
          note: noteFor(overrides, editing.id, editing.custom.note),
          speaker: editing.custom.speaker,
        }
      : { layout: "points", kicker: "", title: "", body: "", note: "", speaker: anchor?.speaker ?? "Ryo + Esa" },
  )
  // Each layout keeps its own text, so switching layouts back and forth loses nothing.
  const [texts, setTexts] = useState(() => ({
    statement: fields.layout === "statement" ? fields.body : "",
    points: fields.layout === "points" ? fields.body : "",
  }))
  const body = texts[fields.layout]
  const setBody = (value: string) => setTexts((current) => ({ ...current, [fields.layout]: value }))
  const slide = { ...fields, body }
  const [name, setName] = useState(() => readLocal("vpe-review-name"))
  // Photo: keep what is saved, a new resized one waiting to upload, or removed.
  const saved = editing?.custom ? slideImageUrl(editing.custom) : null
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | "removed" | null>(null)
  const photoUrl = photo === "removed" ? null : photo ? photo.url : saved
  const [photoBusy, setPhotoBusy] = useState(false)
  useEffect(() => () => {
    if (photo && photo !== "removed") URL.revokeObjectURL(photo.url)
  }, [photo])
  const pickPhoto = async (file?: File) => {
    if (!file) return
    setPhotoBusy(true)
    setProblem("")
    try {
      const blob = await preparePhoto(file)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
    } catch (failure) {
      setProblem(errorText(failure, "Could not use that photo."))
    } finally {
      setPhotoBusy(false)
    }
  }
  const [busy, setBusy] = useState<"save" | "delete" | null>(null)
  const [problem, setProblem] = useState("")
  const [confirming, setConfirming] = useState(false)
  const dialog = useRef<HTMLDivElement>(null)
  const set = <K extends keyof SlideFields>(key: K, value: SlideFields[K]) => setFields((current) => ({ ...current, [key]: value }))

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLTextAreaElement>("#slide-title")?.focus()
    return () => previous?.focus()
  }, [])

  const points = texts.points.split("\n").filter((line) => line.trim()).length
  const position = editing ? slides.findIndex((item) => item.id === editing.id) : slides.findIndex((item) => item.id === anchor?.id) + 1
  const chapter = editing?.chapter ?? anchor?.chapter ?? ""
  const tooMany = fields.layout === "points" && points > 6
  const ready = fields.title.trim().length > 0 && !tooMany && name.trim().length > 0

  const save = async () => {
    if (!ready || busy) return
    setBusy("save")
    setProblem("")
    try {
      writeLocal("vpe-review-name", name.trim())
      const id = editing ? (await updateSlide(editing.id, slide), editing.id) : anchor ? (await addSlide(anchor.id, slide)).id : null
      if (id && photo && photo !== "removed") await uploadSlideImage(id, photo.blob)
      if (id && photo === "removed" && saved) await deleteSlideImage(id)
      onSaved(id)
    } catch (failure) {
      setProblem(errorText(failure, "Could not save the slide."))
      setBusy(null)
    }
  }
  const remove = async () => {
    if (!editing) return
    setBusy("delete")
    setProblem("")
    try {
      await deleteSlide(editing.id)
      onSaved(null)
    } catch (failure) {
      setProblem(errorText(failure, "Could not delete the slide."))
      setBusy(null)
    }
  }
  const keys = (event: ReactKeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation()
      close()
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void save()
    if (event.key === "Tab") {
      const items = dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input, textarea")
      if (!items?.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-8" onClick={close}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="slide-editor-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={keys}
        className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#1A1A1A] font-sans text-[#F2F2F2] shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 id="slide-editor-title" className="text-base font-semibold">
              {editing ? "Edit slide" : "Add slide"}
            </h2>
            <p className="mt-1 text-xs text-[#8A8A8A]">
              {editing
                ? `Slide ${position + 1} · added by ${editing.custom?.author ?? "someone"} · changes show for everyone`
                : `After slide ${position} · ${anchor?.title} · shows for everyone once added`}
            </p>
          </div>
          <button onClick={close} aria-label="Close" className="rounded p-2 hover:bg-white/10">
            <Icon name="close" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[360px_minmax(0,1fr)]">
          <div className="space-y-5 border-white/10 p-6 md:border-r">
            <Field label="Layout" group>
              <Segmented
                label="Layout"
                value={fields.layout}
                onChange={(value) => set("layout", value)}
                options={[
                  { value: "statement", label: "Statement" },
                  { value: "points", label: "Title + points" },
                ]}
              />
            </Field>
            <Field label="Label" hint="optional, small text on top">
              <input
                value={fields.kicker}
                maxLength={120}
                onChange={(event) => set("kicker", event.target.value)}
                placeholder="e.g. What we learned"
                className={field}
              />
            </Field>
            <Field label="Headline" hint={`${fields.title.length}/140`}>
              <textarea
                id="slide-title"
                value={fields.title}
                maxLength={140}
                rows={2}
                onChange={(event) => set("title", event.target.value.replace(/\n/g, " "))}
                placeholder="One clear sentence."
                className={`${field} resize-none`}
              />
            </Field>
            {fields.layout === "points" ? (
              <Field label="Points" hint={tooMany ? "max 6 points" : `one per line · ${points}/6`}>
                <textarea
                  value={body}
                  rows={6}
                  maxLength={1200}
                  onChange={(event) => setBody(event.target.value)}
                  placeholder={"Design and code in one loop\nAI drafts, people decide\nShip the boring version first"}
                  className={`${field} resize-y ${tooMany ? "border-[#F24822]" : ""}`}
                />
              </Field>
            ) : (
              <Field label="Line under the headline" hint="optional">
                <textarea
                  value={body}
                  rows={2}
                  maxLength={300}
                  onChange={(event) => setBody(event.target.value.replace(/\n/g, " "))}
                  placeholder="A short follow-up."
                  className={`${field} resize-none`}
                />
              </Field>
            )}
            <Field label="Photo" hint="optional · JPG, PNG or WebP, resized for you" group>
              <div className="flex items-center gap-3">
                {photoUrl ? (
                  <img src={photoUrl} alt="Slide photo" className="size-14 shrink-0 rounded object-cover" />
                ) : (
                  <span className="flex size-14 shrink-0 items-center justify-center rounded border border-dashed border-white/15 text-[10px] text-[#6F6F6F]">
                    None
                  </span>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <label className={`${pill} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-[#0D99FF]`}>
                    <Icon name="upload" className="size-3.5" />
                    {photoBusy ? "Resizing…" : photoUrl ? "Replace photo" : "Add photo"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(event) => {
                        void pickPhoto(event.target.files?.[0])
                        event.target.value = ""
                      }}
                    />
                  </label>
                  {photoUrl && (
                    <button type="button" onClick={() => setPhoto("removed")} className={pill}>
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </Field>
            <Field label="Who speaks" group>
              <Segmented
                label="Who speaks"
                value={fields.speaker}
                onChange={(value) => set("speaker", value)}
                options={SPEAKERS.map((speaker) => ({
                  value: speaker,
                  label: (
                    <>
                      <span className="size-2 rounded-full" style={{ background: speakerColor[speaker] }} />
                      {speaker}
                    </>
                  ),
                }))}
              />
            </Field>
            <Field label="Speaker notes" hint="optional">
              <textarea
                value={fields.note}
                rows={4}
                maxLength={4000}
                onChange={(event) => set("note", event.target.value)}
                placeholder="What to say on this slide."
                className={`${field} resize-y`}
              />
            </Field>
            {!readLocal("vpe-review-name") && (
              <Field label="Your name">
                <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} className={field} />
              </Field>
            )}
          </div>
          <div className="bg-[#141414] p-6">
            <p className="mb-3 text-xs text-[#8A8A8A]">Preview</p>
            <div className="overflow-hidden border border-white/10">
              <SlideBox>
                <CustomSlideView slide={slide} chapter={chapter} image={photoUrl} />
              </SlideBox>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-[#7E7E7E]">
              Uses the deck’s own frame and type, so it sits with the other slides. Comments, Fix now and speaker notes work on
              it like on any slide. Claude can fold it into the deck’s source before the talk.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/10 px-6 py-4">
          <div className="flex items-center gap-2 text-xs">
            {editing &&
              (confirming ? (
                <>
                  <span className="text-[#BDBDBD]">
                    Delete this slide{comments > 0 ? ` and its ${comments} comment${comments === 1 ? "" : "s"}` : ""}?
                  </span>
                  <button
                    onClick={() => void remove()}
                    disabled={busy !== null}
                    className="rounded-md bg-[#F24822] px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                  >
                    {busy === "delete" ? "Deleting…" : "Delete"}
                  </button>
                  <button onClick={() => setConfirming(false)} className={pill}>
                    Keep
                  </button>
                </>
              ) : (
                <button onClick={() => setConfirming(true)} className={`${pill} hover:border-[#F24822] hover:text-[#FF7A6B]`}>
                  Delete slide
                </button>
              ))}
          </div>
          <div className="flex items-center gap-2">
            {problem && <span className="max-w-[320px] text-xs text-[#FF7A6B]">{problem}</span>}
            <button onClick={close} className={pill}>
              Cancel
            </button>
            <button onClick={() => void save()} disabled={!ready || busy !== null || photoBusy} className={primary}>
              {busy === "save" ? "Saving…" : editing ? "Save changes" : "Add slide"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
