import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { applyTexts, textMap, useOverrideState } from "./overrides"
import { REVIEW_API } from "./api"
import { applyNodeEdits, useCanvasDoc } from "./canvas"
import type { Touched } from "./canvas"
import { CanvasLayers } from "./CanvasLayers"
import type { ReactNode } from "react"
import {
  C,
  Canvas,
  Caret,
  Cursor,
  Frame,
  Measure,
  NV,
  NvPrompt,
  Nvim,
  NvimBuffer,
  Prompt,
  Selected,
  Terminal,
  Window,
  err,
  ok,
  warn,
} from "./ui"

export const EVENT = "DevFest Bandung 2026"
export const TALK_MINUTES = 30

export type Kind = "canvas" | "editor" | "split"
export type Speaker = "Ryo" | "Esa" | "Ryo + Esa"
export type Slide = {
  /** Stable key: comments and links point here, so keep it when a title changes. */
  id: string
  title: string
  kind: Kind
  speaker: Speaker
  chapter: string
  note: string
  /** Set on slides added from the deck ("Add slide"), stored in the API. */
  custom?: CustomSlide
  /** A build step of the slide before it: same picture underneath, so no slide transition, only its own animation. */
  build?: boolean
}

/** A slide added from the deck: one of two templates, saved in the API for everyone. */
export type CustomSlide = {
  id: string
  /** The slide it was added after. */
  after_id: string
  layout: "statement" | "points"
  kicker: string
  title: string
  /** Statement: the line under the headline. Points: one point per line. */
  body: string
  note: string
  speaker: Speaker
  author: string
  created_at: string
  updated_at: string
  /** Set when a "Fix now" on this comment thread added the slide (Revert removes it). */
  thread?: string | null
  /** When the slide's photo was last changed; null without a photo. */
  image_at?: string | null
}
export const speakerOf = (slide: Slide) => slide.speaker
export const speakerColor: Record<Speaker, string> = {
  Ryo: C.ryo,
  Esa: C.esa,
  "Ryo + Esa": "#F5F5F5",
}

const pantun = [
  ["Ryo", "Ke Lembang naik kuda,"],
  ["Esa", "Pulangnya naik taksi."],
  ["Ryo", "Katanya AI bisa semua,"],
  ["Esa", "Coba suruh ambil konsumsi."],
] as const
const pantunNotes = pantun.map(([name, line]) => `${name}: ${line}`)

/** The talk as written in this file. Added slides are merged in below. */
const baseSlides: Slide[] = [
  {
    id: "cover",
    title: "Vibe Product Engineering",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Opening",
    note: "- Hi everyone! We are Ryo and Esa.\n- Look at the title. It is in two places: Ryo’s design file and Esa’s editor.\n- The name comes from “vibe coding” by Andrej Karpathy, Feb 2025: say what you want, AI builds it, you check the result.\n- We tried it on the whole product. Not only code, design too.\n- Disclaimer: this is our experiment, not a prediction.",
  },
  {
    id: "hi-ryo",
    title: "Hi, I'm Ryo.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Opening",
    note: "",
  },
  {
    id: "hi-esa",
    title: "Hi, I'm Esa.",
    kind: "canvas",
    speaker: "Esa",
    chapter: "Opening",
    note: "",
  },
  {
    id: "two-people",
    title: "Two people. Two jobs.",
    kind: "split",
    speaker: "Ryo",
    chapter: "Opening",
    note: "",
  },
  {
    id: "since-october",
    title: "We’ve been preparing this since October.",
    kind: "canvas",
    speaker: "Esa",
    chapter: "Opening",
    note: "- Fun fact: we have prepared this talk since October.\n- [short story: how it started, how many times we redid it, max 30 seconds]\n- The problem: AI moves faster than us. Tools and models changed halfway.\n- [click to “Then AI happened.”]",
  },
  {
    id: "then-ai",
    title: "Then AI happened.",
    kind: "canvas",
    speaker: "Esa",
    chapter: "Opening",
    note: "- Before: a straight line. Designer makes it, hands it to the engineer, done.\n- Now, with AI, both of us can touch design and code. The line starts to cross.\n- Our roles overlap. So what now?",
  },
  {
    id: "feeling",
    title: "I start with the feeling.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "- [point at the three frame versions]\n- Design is a series of decisions.\n- And I usually start with… the feeling.\n- [click for the joke]",
  },
  {
    id: "feeling-prompt",
    title: "I start with the context and the prompt.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    build: true,
    note: "- [click: “the feeling” is crossed out, a new paper drops]\n- “I start with the context and the prompt.”\n- [pause, wait for the laugh]\n- If building a product is this easy, where is the designer’s advantage?",
  },
  {
    id: "starting-advantage",
    title: "Our starting advantage",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "- Our starting advantage as designers: we understand users, interaction, visual hierarchy (urutan visual), product experience, and taste (selera).\n- [point at the hierarchy, spacing, and redline on this slide]\n- Taste is not only making things pretty. You can’t just export it.",
  },
  {
    id: "build-button",
    title: "AI gave me a suspicious new button.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "- Before, my work was a design file, at most a prototype. “Run” only played a Figma prototype.\n- Now “Run” gives a real product: it makes code, connects APIs, adds logic.\n- Have an idea? Just ask AI.\n- I feel like a product builder. But I don’t get system understanding for free.",
  },
  {
    id: "mcp",
    title: "Then it plugged into everything.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "- AI is no longer only in a chat box. It connects to my daily tools: Figma, browser, Google Docs, code repo.\n- Example: I made the WFC Riung Connect poster straight into Figma this way.\n- My reach grows. My understanding does not always grow with it.\n- [MCP is the technical part. Explain only if someone asks]",
  },
  {
    id: "working-code",
    title: "Working code ≠ system understanding",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "- A reminder for myself.\n- The prototype runs fine… until the console turns red, or the app suddenly gets slow and nobody knows why.\n- Re-render (gambar ulang layar), long task (proses lama), N+1 query (database dipanggil berulang untuk tiap item): this is engineering knowledge. I usually don’t think of it.\n- Code that works is not the same as understanding the system.",
  },
  {
    id: "hello-designer",
    title: "Hello, designer.",
    kind: "editor",
    speaker: "Esa",
    chapter: "Engineer POV",
    note: "- From the engineer side, it is a similar story. Different tools.\n- My instinct goes to architecture, system limits, and implementation.\n- What matters: how to make it all really work.",
  },
  {
    id: "access-to-design",
    title: "AI gave me access to design.",
    kind: "editor",
    speaker: "Esa",
    chapter: "Engineer POV",
    note: "- Before, when I needed design, I was blocked waiting for a designer. Now? Just prompt.\n- [read the prompt on screen out loud: it gets more and more silly, AI still says “done”]\n- AI gives me access to design: UI exploration, fast prototypes. But not design judgment (penilaian desain).\n- That is why the last line says: designers are still needed.",
  },
  {
    id: "i-have-something",
    title: "Now: “I have something.”",
    kind: "editor",
    speaker: "Esa",
    chapter: "Engineer POV",
    note: "- My position now: “I have something.” Designer, please tell me why this is bad.\n- This is the opposite of Ryo’s slide. His console was red. My app runs fine.\n- This is my real app, Duet. Repo: github.com/esafirm/devfest-bandung-2026-personal-finance.\n- To my eyes it looks fine. That is the problem: making is one skill, judging is another.\n- [Ryo can jump in and point at what makes a designer raise an eyebrow]",
  },
  {
    id: "the-problem",
    title: "The problem?",
    kind: "editor",
    speaker: "Esa",
    chapter: "Engineer POV",
    note: "- I can generate design myself, but honestly I can’t tell if it is good.\n- Being able to make is not the same as understanding.\n- So my wall is the same as Ryo’s, just in a different field. It is not about who matters more.",
  },
  {
    id: "experiment",
    title: "So we tried something.",
    kind: "split",
    speaker: "Esa",
    chapter: "The experiment",
    note: "- So we ran an experiment. Same brief: a finance app for couples. One shared balance, one shared savings goal.\n- We kept it simple on purpose, so the difference is how we work, not how complex the app is.\n- We start from the same point: an empty frame, an empty file.",
  },
  {
    id: "experiment-note",
    title: "Well, this is not how we do it.",
    kind: "split",
    speaker: "Esa",
    chapter: "The experiment",
    build: true,
    note: "- [click, point at the empty frame and file]\n- “Well, this is not how we do it.”\n- Honestly, in real life we don’t start from empty. We start from a prompt and a few references.",
  },
  {
    id: "references",
    title: "We start from a prompt.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "The experiment",
    note: "- Now we both start from a prompt, not an empty canvas.\n- Results are much better with references. Give a screen, a color palette, or a flow we like, instead of explaining with words.\n- Austin Kleon, Steal Like an Artist (2012): all creative work is built on earlier work. Not copying. Study it, give credit, remix it.\n- Same with AI: we add the references, but we still choose.",
  },
  {
    id: "outputs",
    title: "The outputs",
    kind: "split",
    speaker: "Ryo",
    chapter: "The experiment",
    note: "- These are our real results, side by side.\n- [don’t score them or say which is better]\n- The quote on screen is where our talk name comes from: Karpathy introduced “vibe coding” on X, 2 Feb 2025.\n- We tried the same idea from two sides.",
  },
  {
    id: "both-hit-a-wall",
    title: "And both hit the same wall.",
    kind: "split",
    speaker: "Ryo",
    chapter: "The experiment",
    note: "- AI closed our knowledge gap. Both of us built a real product.\n- Funny thing: errors were not the wall. I just copy-paste the terminal error to the agent and it is fixed.\n- The real wall is judgment (penilaian). I am not sure the fix is correct, safe, and strong enough to scale (dipakai banyak orang). Esa is not sure which design is right.\n- Same wall.",
  },
  {
    id: "ai-slop",
    title: "AI slop.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "The experiment",
    note: "- OK, the app is done and Esa is ready to release.\n- Have you heard “AI slop”? [ask the audience]\n- Merriam-Webster chose “slop” as Word of the Year 2025: low-quality digital content made in bulk with AI (sampah buatan AI). It can be design, code, or writing.\n- In design it is easy to see. These four examples have different prompts, same result: Inter font, purple gradient, sparkle.\n- Anthropic wrote that without direction, an LLM almost always goes to Inter and purple gradient.\n- So for now, AI has no taste (selera). The taste is ours.\n- [keep for the debate: Simon Willison says not all AI content is slop, only content made carelessly and pushed to people who didn’t ask]",
  },
  {
    id: "capability",
    title: "Capability ≠ Expertise",
    kind: "canvas",
    speaker: "Esa",
    chapter: "The overlap",
    note: "- Capability (kemampuan) means I can make it. Expertise (keahlian) means I know whether the result is right.\n- Execution is very cheap now. Screen, code, copy: a few minutes.\n- But judgment (penilaian) is not cheap. Deciding what to build, what is right, and what to throw away still needs years of experience.\n- The cheaper the execution, the more valuable the judgment.\n- [finish the point first, then click]",
  },
  {
    id: "at-least-for-now",
    title: "At least for now.",
    kind: "canvas",
    speaker: "Esa",
    chapter: "The overlap",
    build: true,
    note: "- [click, Esa’s note appears, with a grin]\n- “At least for now.”\n- AI models keep getting better. Honestly, nobody knows where the line moves next year.\n- [wait for the laugh, then continue]",
  },
  {
    id: "expertise-matter",
    title: "Does expertise even matter?",
    kind: "canvas",
    speaker: "Esa",
    chapter: "The debate",
    note: "- So… does expertise really still matter?\n- [run it like a casual debate, not a lecture]\n- We said expertise is for judging results. But if the user doesn’t notice a problem, is it really a problem?\n- [ask the audience to raise hands: think of an app that is not perfect but still used a lot]",
  },
  {
    id: "perf-critique",
    title: "Your app has performance issues.",
    kind: "editor",
    speaker: "Ryo + Esa",
    chapter: "The debate",
    note: "- [Esa to Ryo, play the dialog on the slide]\n- The code on the slide is an illustration: Home waits for the whole transaction history before showing anything, so the first load can take more than 1 second.\n- [use real numbers if you measured Ryo’s demo. Don’t claim numbers you didn’t measure]",
  },
  {
    id: "slop-critique",
    title: "Your design looks like AI slop.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "The debate",
    note: "- [reversed: Ryo to Esa, play the dialog on the slide]\n- Gradient balance card, four pastel tiles, very “fintech template” feel.\n- [only if we both agree Esa’s app really feels like that]",
  },
  {
    id: "user-or-ego",
    title: "Are we solving the user's problem or our professional ego?",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "The debate",
    note: "- Sometimes a problem itches us as experts only because we can see the flaw. Not because it changes anything for the user.\n- So here is an uncomfortable question: are we solving the user’s problem, or feeding our professional ego (harga diri profesi)?\n- Honestly, we both get caught by this often.",
  },
  {
    id: "worth-solving",
    title: "Not every problem is worth solving.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "The debate",
    note: "- Careful: this does not mean “users don’t care, so quality doesn’t matter”.\n- Quality has many sides. Choosing the trade-off (pilihan untung-rugi) needs judgment (penilaian).\n- What the user can’t see may still matter. Slow on a cheap phone hurts retention (pengguna bertahan). Also accessibility (aksesibilitas), security, and trust.\n- So weigh: the evidence, the context, how bad it is, and the cost to fix it.",
  },
  {
    id: "expertise-tool",
    title: "Expertise is not the goal. It's a tool.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "What matters",
    note: "- [lower the tension]\n- The goal is not the most beautiful screen or the best implementation.\n- The goal is a product that is useful and responsible.\n- Expertise (keahlian) is a tool to get there. Not the finish line.",
  },
  {
    id: "what-matters",
    title: "Knowing what matters might be the real expertise.",
    kind: "canvas",
    speaker: "Esa",
    chapter: "What matters",
    note: "- Four things we need to know: what to fix, what to leave for now, which risks we must not ignore, and how to balance quality and speed.\n- [slowly, so it sticks]\n- You don’t need to be an expert to start making something. But you need judgment (penilaian) to know what really matters.",
  },
  {
    id: "thirty-percent",
    title: "What makes the 20% valuable?",
    kind: "canvas",
    speaker: "Esa",
    chapter: "What matters",
    note: "- Think of Pareto 80:20. It is an example, not a statistic.\n- If AI lets anyone do 80% of another role’s work, what keeps the other 20% expensive?\n- Kent Beck, creator of Extreme Programming, April 2023 after trying ChatGPT: 90% of his skills dropped to $0 in value, but the other 10% got 1000x more leverage (daya ungkit).\n- That 20% is: taste (selera), judgment (penilaian), experience, domain knowledge (pengetahuan bidang), trade-offs, and the instinct to know when something is wrong.",
  },
  {
    id: "petuah",
    title: "Petuah Gen Z™",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Petuah Gen Z™",
    note: "- Three pieces of advice from us.\n- One: crossing roles is fine, cosplaying as an expert (pura-pura jadi ahli) is not.\n- Two: [point at the two redlines] AI adds range (jangkauan) to us. It does not fake depth (kedalaman).\n- Three: when AI says “Done”, check again. [click the toast: generated vs tested vs reviewed. It is an illustration, not a real test runner]\n- Close with Greg Brockman’s quote on X, 16 Feb 2026: taste is the new core skill.",
  },
  {
    id: "outcomes",
    title: "Possible outcomes for designers and SWEs",
    kind: "canvas",
    speaker: "Esa",
    chapter: "Closing",
    note: "- Three possible outcomes. Again, not a prediction.\n- One: roles stay, but the seats change. Like Jevons paradox (1865): engines got more efficient, yet coal use went up. Cheaper products means more products, so we may need more designers and engineers.\n- Two: designer and SWE merge into a product engineer.\n- Three: roles disappear, because taste, judgment, and domain knowledge can also be trained into AI.\n- [don’t pick one, the answer is on the next slide]",
  },
  {
    id: "interesting-part",
    title: "Maybe that's the interesting part.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Closing",
    note: "- So what happens to our roles? Honestly, we don’t know. Maybe that is the interesting part.\n- [point at the three cursors in one file]\n- Next is not Designer vs Engineer. It is Designer + Engineer + AI, working together.",
  },
  {
    id: "thank-you",
    title: "Thank you.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Closing",
    note: `${pantunNotes.map((line) => `- ${line}`).join("\n")}\n- [wait for the laugh]\n- Thank you, everyone! Now we open Q&A.`,
  },
]

/**
 * Every slide in order: the ones above plus the added ones. The array is updated in
 * place when added slides change, so every module sees the same list; components
 * re-render through useDeckVersion().
 */
export const slides: Slide[] = [...baseSlides]

/** Chapters in slide order, each starting at its first slide. */
export const chapters: { label: string; start: number }[] = []

function computeChapters() {
  const list = slides.reduce<{ label: string; start: number }[]>(
    (found, slide, at) =>
      found.some((chapter) => chapter.label === slide.chapter) ? found : [...found, { label: slide.chapter, start: at }],
    [],
  )
  chapters.splice(0, chapters.length, ...list)
}
computeChapters()

/**
 * Added slides that were moved into this file (added slide → its slide here). The added copy is
 * hidden; anything added after it follows the slide here instead.
 */
const BAKED: Record<string, string> = { "new-cd2c4907": "hi-ryo", "new-ca84cb34": "hi-esa", "new-99f03465": "ai-slop" }

/**
 * Each added slide goes right after the slide it was added after (oldest first, so a
 * slide added later sits closer to its anchor), in that slide's chapter. One whose
 * anchor is gone goes at the end.
 */
function mergeSlides(added: CustomSlide[]) {
  const list = [...baseSlides]
  const pending = added
    .filter((item) => !BAKED[item.id])
    .map((item) => (BAKED[item.after_id] ? { ...item, after_id: BAKED[item.after_id] } : item))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  let progress = true
  while (pending.length && progress) {
    progress = false
    for (const item of [...pending]) {
      const at = list.findIndex((slide) => slide.id === item.after_id)
      if (at < 0) continue
      list.splice(at + 1, 0, asSlide(item, list[at].chapter))
      pending.splice(pending.indexOf(item), 1)
      progress = true
    }
  }
  for (const item of pending) list.push(asSlide(item, list[list.length - 1].chapter))
  return list
}

const asSlide = (item: CustomSlide, chapter: string): Slide => ({
  id: item.id,
  title: item.title,
  kind: "canvas",
  speaker: item.speaker,
  chapter,
  note: item.note,
  custom: item,
})

let deckVersion = 0
const deckListeners = new Set<() => void>()

export function setCustomSlides(added: CustomSlide[]) {
  slides.splice(0, slides.length, ...mergeSlides(added))
  computeChapters()
  deckVersion += 1
  for (const listener of deckListeners) listener()
}

/** Re-renders when slides are added, changed or removed. */
export function useDeckVersion() {
  return useSyncExternalStore(
    (listener) => {
      deckListeners.add(listener)
      return () => deckListeners.delete(listener)
    },
    () => deckVersion,
  )
}

/** Slide that takes the two real output screenshots. */
export const outputsIndex = () => slides.findIndex((slide) => slide.id === "outputs")

/* ----------------------------------------------------------- app icons */

export function Icon({
  name,
  className = "size-4",
}: {
  name: string
  className?: string
}) {
  const paths: Record<string, ReactNode> = {
    left: <path d="m14 6-6 6 6 6" />,
    right: <path d="m10 6 6 6-6 6" />,
    fullscreen: <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />,
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    notes: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    keyboard: (
      <>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 15h10" />
      </>
    ),
    play: <path d="m8 5 11 7-11 7Z" />,
    upload: <path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5" />,
    presenter: (
      <>
        <rect x="2" y="4" width="13" height="10" rx="1.5" />
        <path d="M18 7h4M18 11h4M18 15h4M5 20h7M8.5 14v6" />
      </>
    ),
    pause: <path d="M8 5v14M16 5v14" />,
    comment: <path d="M4 5h16v11H9l-5 4v-4H4Z" />,
    plus: <path d="M12 5v14M5 12h14" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </>
    ),
    edit: <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />,
    reset: <path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4" />,
  }
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

/* ----------------------------------------------------------- slide parts */

const cq = (value: number) => `${value}cqw`

function Display({
  size,
  className = "",
  children,
}: {
  size: number
  className?: string
  children: ReactNode
}) {
  return (
    <h2
      className={`font-display font-semibold leading-[1.02] tracking-[-0.035em] ${className}`}
      style={{ fontSize: cq(size) }}
    >
      {children}
    </h2>
  )
}

function Text({
  size,
  className = "",
  children,
}: {
  size: number
  className?: string
  children: ReactNode
}) {
  return (
    <p className={`font-display leading-[1.35] ${className}`} style={{ fontSize: cq(size) }}>
      {children}
    </p>
  )
}

/** Absolutely placed block inside a frame (coordinates in cqw). */
function At({
  x,
  y,
  w,
  right,
  children,
  className = "",
}: {
  x?: number
  y: number
  w?: number
  right?: number
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={`absolute ${className}`}
      style={{
        left: x === undefined ? undefined : cq(x),
        right: right === undefined ? undefined : cq(right),
        top: cq(y),
        width: w === undefined ? undefined : cq(w),
      }}
    >
      {children}
    </div>
  )
}

/** Headline that sits across a light/dark split and inverts itself on each side. */
function Across({
  y,
  size,
  children,
  sub,
}: {
  y: number
  size: number
  children: ReactNode
  sub?: ReactNode
}) {
  return (
    <div
      className="pointer-events-none absolute left-[4cqw] right-[4cqw] z-10 text-white mix-blend-difference"
      style={{ top: cq(y) }}
    >
      {sub && (
        <p className="mb-[0.8cqw] font-display text-[1.45cqw] opacity-80">{sub}</p>
      )}
      <Display size={size}>{children}</Display>
    </div>
  )
}

/**
 * Ryo + AI's real output (the couples' money app), redrawn in code: a phone-width column, so it
 * reads as the mobile web app in a desktop browser window.
 */
function RyoAppMock() {
  return (
    <div className="h-full bg-[#F6F5F1] font-sans text-[#141414]">
      <div className="mx-auto flex h-full w-full max-w-[24cqw] flex-col px-[1.4cqw] py-[1.1cqw]">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[0.6cqw] text-[#8A8A8A]">Senin, 14 Desember</p>
            <p className="text-[0.95cqw] font-semibold tracking-[-0.01em]">Pagi, Ryo &amp; Listi 👋</p>
          </div>
          <span className="flex">
            <span className="flex size-[1.5cqw] items-center justify-center rounded-full bg-[#141414] text-[0.6cqw] font-semibold text-white">R</span>
            <span className="-ml-[0.4cqw] flex size-[1.5cqw] items-center justify-center rounded-full border-[0.12cqw] border-[#F6F5F1] bg-[#1F6B4F] text-[0.6cqw] font-semibold text-white">
              L
            </span>
          </span>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center">
          <p className="text-[0.66cqw] text-[#7A7A7A]">Total uang berdua</p>
          <p className="mt-[0.25cqw] flex items-start gap-[0.3cqw] font-semibold leading-none tracking-[-0.03em]">
            <span className="text-[0.9cqw] text-[#8A8A8A]">Rp</span>
            <span className="text-[2.6cqw]">48.750.000</span>
          </p>
          <span className="mt-[0.55cqw] rounded-full bg-[#DDEFE6] px-[0.6cqw] py-[0.15cqw] text-[0.58cqw] font-medium text-[#1F6B4F]">
            ↑ Rp 3.250.000 bulan ini
          </span>
        </div>
        <div className="rounded-[0.7cqw] bg-white px-[0.9cqw] py-[0.6cqw]">
          <p className="text-[0.55cqw] text-[#8A8A8A]">🏝️ Tabungan jalan-jalan · Bali, Jun 2027</p>
          <p className="text-[0.75cqw] font-semibold">Kurang Rp 6.400.000</p>
          <div className="mt-[0.35cqw] h-[0.25cqw] rounded-full bg-[#ECEAE5]">
            <div className="h-full w-[68%] rounded-full bg-[#1F6B4F]" />
          </div>
        </div>
      </div>
    </div>
  )
}

/** Esa + AI's real output, redrawn in code. Only a fallback: the shipped screenshot is used when present. */
function EsaAppMock() {
  const actions: [string, string, string][] = [
    ["↗", "Transfer", "#E9EDFF"],
    ["▭", "Payment", "#FFF0E3"],
    ["↙", "Income", "#E3F5EC"],
    ["▦", "Others", "#FFFFFF"],
  ]
  return (
    <div className="h-full overflow-hidden bg-[#F4F6F4] px-[1cqw] py-[1.1cqw] font-sans text-[#10231B]">
      <div className="flex items-center gap-[0.5cqw]">
        <span className="flex">
          <span className="size-[1.4cqw] rounded-full bg-[#4F63E8]" />
          <span className="-ml-[0.4cqw] size-[1.4cqw] rounded-full bg-[#E8892F]" />
        </span>
        <span>
          <span className="block text-[0.55cqw] text-[#5B6B63]">Good morning</span>
          <span className="block text-[0.85cqw] font-semibold">Esa &amp; Sasksia</span>
        </span>
      </div>
      <div className="mt-[0.8cqw] rounded-[0.9cqw] bg-gradient-to-br from-[#1E6B4A] to-[#0F3D2B] p-[0.9cqw] text-white">
        <p className="text-[0.55cqw] opacity-80">Joint household balance</p>
        <p className="text-[1.6cqw] font-bold leading-tight tracking-[-0.02em]">$14,820.50</p>
        <span className="mt-[0.3cqw] inline-block rounded-full bg-white/15 px-[0.45cqw] text-[0.5cqw] text-[#9FF0C4]">↗ +$1,240 this month</span>
        <div className="mt-[0.6cqw] flex h-[0.25cqw] gap-[0.15cqw]">
          <span className="w-[54%] rounded-full bg-[#6C80F0]" />
          <span className="flex-1 rounded-full bg-[#F2A54A]" />
        </div>
      </div>
      <div className="mt-[0.7cqw] grid grid-cols-4 gap-[0.4cqw] text-center text-[0.5cqw]">
        {actions.map(([icon, label, tone]) => (
          <span key={label}>
            <span className="mx-auto flex size-[2cqw] items-center justify-center rounded-[0.5cqw] text-[0.8cqw]" style={{ background: tone }}>
              {icon}
            </span>
            <span className="mt-[0.2cqw] block">{label}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function Bubble({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div
      className="absolute z-20 max-w-[16cqw] rounded-[0.8cqw] rounded-bl-[0.15cqw] bg-white px-[0.9cqw] py-[0.55cqw] font-sans text-[0.95cqw] leading-[1.35] text-[#141414] shadow-[0_0.15cqw_0.8cqw_rgba(0,0,0,0.25)]"
      style={{ left: cq(x), top: cq(y) }}
    >
      {children}
    </div>
  )
}

/** A FigJam-style poll card for a show of hands (no votes counted on screen). */
function Poll({ question, options }: { question: string; options: string[] }) {
  return (
    <div className="rounded-[0.8cqw] border-[0.08cqw] border-[#E2E2E2] bg-white p-[1.3cqw] font-sans shadow-[0_0.2cqw_1cqw_rgba(0,0,0,0.08)]">
      <p className="text-[0.8cqw] uppercase tracking-[0.08em] text-[#8A8A8A]">Show of hands</p>
      <p className="mt-[0.5cqw] text-[1.25cqw] font-semibold leading-[1.3]">{question}</p>
      <div className="mt-[1cqw] space-y-[0.6cqw]">
        {options.map((option) => (
          <div key={option} className="flex items-center justify-between rounded-[0.5cqw] border-[0.08cqw] border-[#E2E2E2] px-[0.9cqw] py-[0.6cqw] text-[1.05cqw]">
            <span>{option}</span>
            <span aria-hidden="true">✋</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** One comment in a review thread: dark for the code editor, light for the design canvas. */
function ReviewNote({
  name,
  color,
  dark = false,
  reply = false,
  compact = false,
  children,
}: {
  name: string
  color: string
  dark?: boolean
  reply?: boolean
  /** Tighter, for a longer thread. */
  compact?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={`rounded-[0.6cqw] border-[0.08cqw] font-sans ${compact ? "px-[1cqw] py-[0.75cqw]" : "p-[1cqw]"} ${reply ? "ml-[2.4cqw]" : ""} ${
        dark ? "border-[#3B4261] bg-[#1F2335] text-[#C0CAF5]" : "border-[#E2E2E2] bg-white text-[#141414] shadow-[0_0.15cqw_0.8cqw_rgba(0,0,0,0.08)]"
      }`}
    >
      <p className="flex items-center gap-[0.6cqw] text-[0.9cqw]">
        <span className="flex size-[1.5cqw] items-center justify-center rounded-full text-[0.75cqw] font-semibold text-white" style={{ background: color }}>
          {name[0]}
        </span>
        <span className="font-semibold">{name}</span>
        <span className={dark ? "text-[#565F89]" : "text-[#9A9A9A]"}>{reply ? "replied" : "commented"}</span>
      </p>
      <p className={`${compact ? "mt-[0.4cqw] text-[1.2cqw]" : "mt-[0.6cqw] text-[1.3cqw]"} leading-[1.35]`}>{children}</p>
    </div>
  )
}

/** "Not every problem is worth solving": what users notice × how much it matters. */
function Triage() {
  const quadrants: { title: string; hint: string; notes: string[]; tone: string; x: number; y: number }[] = [
    { title: "Fix now", hint: "they notice · it matters", notes: ["Can’t find how to add an expense", "Balance is wrong"], tone: "#FFD9D9", x: 50, y: 8.4 },
    { title: "Fix anyway", hint: "they don’t notice · it matters", notes: ["Slow on low-end phones", "Accessibility barriers", "Security & privacy"], tone: "#FFE9B8", x: 72, y: 8.4 },
    { title: "Fix when cheap", hint: "they notice · it barely matters", notes: ["Odd spacing", "Generic gradients"], tone: "#DCEBFF", x: 50, y: 25.4 },
    { title: "Leave it", hint: "they don’t notice · it barely matters", notes: ["2px redlines", "Micro-optimizations"], tone: "#E6F4EA", x: 72, y: 25.4 },
  ]
  return (
    <>
      {quadrants.map((quadrant) => (
        <div
          key={quadrant.title}
          className="absolute rounded-[0.6cqw] border-[0.08cqw] border-[#D9D9D9] bg-white p-[1.1cqw] font-sans"
          style={{ left: cq(quadrant.x), top: cq(quadrant.y), width: cq(20.6), height: cq(15.6) }}
        >
          <p className="text-[1.35cqw] font-semibold">{quadrant.title}</p>
          <p className="text-[0.85cqw] text-[#8A8A8A]">{quadrant.hint}</p>
          <div className="mt-[0.9cqw] flex flex-wrap gap-[0.6cqw]">
            {quadrant.notes.map((note) => (
              <span key={note} className="rounded-[0.25cqw] px-[0.7cqw] py-[0.55cqw] text-[0.95cqw] leading-[1.25] shadow-[0_0.1cqw_0.3cqw_rgba(0,0,0,0.12)]" style={{ background: quadrant.tone }}>
                {note}
              </span>
            ))}
          </div>
        </div>
      ))}
    </>
  )
}

/* ----------------------------------------------------------- intros */

const LOGOS = import.meta.glob("/src/imports/logos/*.{svg,webp,png,jpg}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>
const PEOPLE = import.meta.glob("/src/imports/people/*.{jpg,jpeg,webp,png}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>
const REFS = import.meta.glob("/src/imports/refs/*.{jpg,jpeg,webp,png}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>
/** A file in src/imports/<folder>/ by name, whatever its extension. */
const asset = (files: Record<string, string>, name: string) =>
  Object.entries(files).find(([path]) => path.split("/").pop()?.split(".")[0] === name)?.[1]

type Affiliation = {
  org: string
  /** File name in src/imports/logos/ (without extension). Without the file, the name is set in type. */
  logo: string
  /** Logo height in cqw. */
  height?: number
  /** The mark alone: the name is set next to it. */
  mark?: boolean
  role: string
  activity?: string
}

const INTROS: Record<string, { name: string; kicker: string; photo: string; color: string; onWhite?: boolean; roles: Affiliation[] }> = {
  "hi-ryo": {
    name: "Ryo",
    kicker: "Designer",
    photo: "ryo",
    color: C.ryo,
    onWhite: true,
    roles: [
      { org: "ND Studio Asia", logo: "nd-studio", mark: true, height: 2.3, role: "UI/UX Designer" },
      { org: "Riung Connect", logo: "riung-connect", height: 1.9, role: "Co-founder & Lead Creative", activity: "Ngariung for connecting people, Bandung" },
      { org: "Find ur Spark", logo: "find-ur-spark", height: 4.2, role: "Co-founder", activity: "Fun activities community, Bandung" },
    ],
  },
  "hi-esa": {
    name: "Esa",
    kicker: "Engineer",
    photo: "esa-mn",
    color: C.esa,
    roles: [
      { org: "Menolak Ngantor", logo: "menolak-ngantor-wordmark", height: 4.1, role: "Founder", activity: "Work, money, and life" },
      { org: "BandLab", logo: "bandlab", height: 2.75, role: "Staff Software Engineer", activity: "A platform for making and sharing music" },
    ],
  },
}

/** "Hi, I'm …": name, then each place with its logo and what the speaker does there, and a photo. */
function Intro({ id }: { id: string }) {
  const intro = INTROS[id]
  const photo = asset(PEOPLE, intro.photo)
  return (
    <Canvas page="Opening" zoom={false}>
      <Frame name={`Hi, I’m ${intro.name}.`} x={6} y={8} w={88} h={41}>
        <At x={4} y={3.6} w={44}>
          <Text size={1.5} className="text-[#6B6B6B]">
            {intro.kicker}
          </Text>
          <Display size={6.4} className="mt-[0.4cqw] leading-[1]">
            Hi, I’m {intro.name}.
          </Display>
        </At>
        <At x={4} y={17.2} w={44}>
          <div className="space-y-[1.5cqw] font-sans">
            {intro.roles.map((item) => {
              const file = asset(LOGOS, item.logo)
              return (
                <div key={item.org} className="flex items-center gap-[2cqw] border-t-[0.08cqw] border-[#E6E6E6] pt-[1.5cqw]">
                  <span className={`flex w-[13cqw] shrink-0 items-center gap-[0.7cqw] ${id === "hi-esa" ? "h-[5.2cqw]" : "h-[3.8cqw]"}`}>
                    {file && <img src={file} alt={item.mark ? "" : item.org} className="w-auto max-w-full object-contain object-left" style={{ height: cq(item.height ?? 2.4) }} />}
                    {(!file || item.mark) && <span className="whitespace-nowrap text-[1.3cqw] font-semibold tracking-[-0.01em]">{item.org}</span>}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[1.45cqw] font-semibold leading-[1.25] tracking-[-0.01em]">{item.role}</span>
                    {item.activity && <span className="mt-[0.15cqw] block text-[1.05cqw] leading-[1.35] text-[#7A7A7A]">{item.activity}</span>}
                  </span>
                </div>
              )
            })}
          </div>
        </At>
        <At right={3.6} y={3.6} w={33.8}>
          <div className={`aspect-square overflow-hidden ${intro.onWhite ? "bg-[#EDEDED]" : "bg-[#E6E6E6]"}`}>
            {photo && (
              <img
                src={photo}
                alt={`Photo of ${intro.name}`}
                className={`size-full object-cover ${intro.onWhite ? "mix-blend-multiply" : ""}`}
              />
            )}
          </div>
        </At>
      </Frame>
      <Cursor x={56.4} y={44.6} name={intro.name} color={intro.color} />
    </Canvas>
  )
}

/* ----------------------------------------------------------- slides */

function SlideContent({
  index,
  images,
  preview,
}: {
  index: number
  images: (string | null)[]
  preview: boolean
}) {
  const added = slides[index].custom
  if (added) return <CustomSlideView slide={added} chapter={slides[index].chapter} image={slideImageUrl(added)} />
  switch (slides[index].id) {
    case "cover":
      return (
        <Canvas page="Cover · DevFest Bandung 2026">
          <Frame name="Cover" x={6} y={8.5} w={56} h={37}>
            <div className="flex h-full flex-col justify-between p-[3.6cqw]">
              <div>
                <Selected size="1075 × 246">
                  <Display size={6.4} className="leading-[0.96]">
                    Vibe Product
                    <br />
                    Engineering
                  </Display>
                </Selected>
                <Text size={1.65} className="mt-[2.8cqw] text-[#6B6B6B]">
                  Somehow, we’re doing each other’s jobs.
                </Text>
              </div>
              <div className="flex gap-[3cqw] font-display text-[1.2cqw]">
                <span>
                  Ryo <span className="text-[#8A8A8A]">· Designer</span>
                </span>
                <span>
                  Esa <span className="text-[#8A8A8A]">· Engineer</span>
                </span>
              </div>
            </div>
          </Frame>
          <Window dark title="esa@macbook: ~/talk — nvim cover.tsx" x={55} y={28} w={39} h={17} style={{ background: NV.bg }}>
            <div className="pt-[1.1cqw]">
              <NvimBuffer
                size={1.2}
                current={2}
                filler={false}
                lines={[
                  "<Talk",
                  '  title="Vibe Product Engineering"',
                  '  speakers={["Ryo", "Esa"]}',
                  '  at="DevFest Bandung 2026"',
                  "/>",
                ]}
              />
            </div>
          </Window>
          <At x={64} y={8.5} w={30}>
            <div className="rounded-[0.5cqw] border-[0.1cqw] border-[#0D99FF] bg-white p-[1.2cqw] font-sans shadow-[0_0.3cqw_1.2cqw_rgba(0,0,0,0.08)]">
              <p className="flex items-center gap-[0.45cqw] text-[0.8cqw] font-semibold text-[#0D99FF]">
                <svg viewBox="0 0 12 12" className="size-[0.85cqw]" aria-hidden="true">
                  <path d="M2 2h8v6H6L3.5 10.5V8H2Z" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                </svg>
                Annotation · “Vibe”
              </p>
              <p className="mt-[0.6cqw] text-[1.15cqw] leading-[1.4] text-[#141414]">
                From <span className="font-semibold">vibe coding</span> (Karpathy, 2025): describe what you want, let AI build it, judge what comes back.
              </p>
              <p className="mt-[0.5cqw] text-[1.15cqw] leading-[1.4] text-[#6B6B6B]">
                We tried it on the whole product. Design and code.
              </p>
            </div>
          </At>
          <Cursor x={47} y={20} name="Ryo" color={C.ryo} />
          <Cursor x={84} y={37.5} name="Esa" color={C.esa} />
        </Canvas>
      )

    case "hi-ryo":
    case "hi-esa":
      return <Intro id={slides[index].id} />

    case "two-people":
      return (
        <>
          <Canvas page="Ryo · Designer" zoom={false} style={{ right: "50%" }}>
            <Frame name="Ryo" x={4} y={8} w={42} h={40}>
              <div className="p-[3.2cqw]">
                <Display size={5.4} className="leading-[0.98]">
                  Design
                  <br />
                  with taste.
                </Display>
                <div className="mt-[4cqw] flex items-stretch font-sans">
                  <span className="rounded-full border-[0.1cqw] border-[#141414] px-[1.4cqw] py-[0.6cqw] text-[1cqw]">
                    Back
                  </span>
                  <span className="relative w-[1.6cqw]">
                    <Measure x={0} y={1.3} length={1.6} label="2" />
                  </span>
                  <span className="rounded-full bg-[#141414] px-[1.4cqw] py-[0.6cqw] text-[1cqw] text-white">
                    Continue
                  </span>
                </div>
              </div>
            </Frame>
            <Cursor x={14.2} y={29.4} name="Ryo" color={C.ryo} chat="Can we move this 2px?" />
          </Canvas>
          <Nvim
            title="esa@macbook: ~/talk — nvim esa.ts"
            buffers={["esa.ts"]}
            status={{ mode: "NORMAL", branch: "main", file: "esa.ts", right: ["Esa · Engineer", "typescript", "3:1"] }}
            split={
              <div className="font-mono text-[1.1cqw] leading-[1.6]">
                <p>
                  <NvPrompt>npm run dev</NvPrompt>
                </p>
                <p style={{ color: NV.green }}>✓ works on my machine</p>
              </div>
            }
            splitStatus={{ mode: "TERMINAL", file: "term://~/talk//zsh", right: ["zsh", "2:1"] }}
            splitHeight={6.4}
            cmdline={<span style={{ color: NV.dim }}>"esa.ts" 7L, 132B written</span>}
            style={{ left: "50%" }}
          >
            <div className="pt-[2cqw]">
              <NvimBuffer
                size={1.75}
                current={3}
                lines={[
                  "// Esa — Engineer",
                  "",
                  'const job = "make it work"',
                  "",
                  "function review(bug: Bug) {",
                  '  return "it’s a feature"',
                  "}",
                ]}
              />
            </div>
          </Nvim>
        </>
      )

    case "since-october":
      return (
        <Canvas page="Opening" zoom={false}>
          <Frame name="Fun fact" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.6} w={50}>
              <p className="mb-[0.8cqw] font-sans text-[1.1cqw] text-[#0D99FF]">Fun fact</p>
              <Display size={5.6} className="leading-[1.02]">
                We’ve been preparing this since October.
              </Display>
            </At>
            <At x={4} y={28.4} w={50}>
              <div className="border-l-[0.3cqw] border-[#141414] pl-[1.6cqw]">
                <Text size={2.4}>But it turns out AI moves that fast.</Text>
              </div>
            </At>
            <At right={4} y={6.4} w={28}>
              <div className="rounded-[0.8cqw] border-[0.08cqw] border-[#E2E2E2] bg-white p-[1.6cqw] font-sans shadow-[0_0.2cqw_1cqw_rgba(0,0,0,0.08)]">
                <p className="text-[0.8cqw] uppercase tracking-[0.08em] text-[#8A8A8A]">This talk</p>
                <div className="relative mt-[1.4cqw] pl-[2.2cqw]">
                  <span className="absolute bottom-[2.3cqw] left-[0.52cqw] top-[0.95cqw] border-l-[0.16cqw] border-dashed border-[#C9C9C9]" />
                  <div className="relative">
                    <span className="absolute -left-[2.2cqw] top-[0.35cqw] size-[1.2cqw] rounded-full border-[0.2cqw] border-white bg-[#0D99FF] shadow-[0_0_0_0.08cqw_#0D99FF]" />
                    <p className="text-[1.6cqw] font-semibold leading-[1.2]">October</p>
                    <p className="text-[1cqw] text-[#6B6B6B]">We start preparing</p>
                  </div>
                  <div className="relative mt-[5.2cqw]">
                    <span className="absolute -left-[2.2cqw] top-[0.35cqw] size-[1.2cqw] rounded-full bg-[#141414]" />
                    <p className="text-[1.6cqw] font-semibold leading-[1.2]">Today</p>
                    <p className="text-[1cqw] text-[#6B6B6B]">{EVENT}</p>
                  </div>
                </div>
              </div>
            </At>
          </Frame>
          <Cursor x={31.6} y={27.2} name="Ryo" color={C.ryo} />
          <Cursor x={78} y={30.2} name="Esa" color={C.esa} />
        </Canvas>
      )

    case "then-ai":
      return (
        <Canvas page="Opening">
          <Frame name="Then AI happened" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.4}>
              <div className="flex items-center gap-[0.9cqw] font-sans text-[1cqw] text-[#A3A3A3]">
                <span className="mr-[0.6cqw] text-[#8A8A8A]">The old handoff</span>
                {["Idea", "Design", "Engineering", "Product"].map((step, at) => (
                  <span key={step} className="flex items-center gap-[0.9cqw]">
                    <span className="rounded-[0.35cqw] border-[0.08cqw] border-[#D4D4D4] px-[0.8cqw] py-[0.3cqw]">
                      {step}
                    </span>
                    {at < 3 && <span className="h-[0.08cqw] w-[1.6cqw] bg-[#D4D4D4]" />}
                  </span>
                ))}
              </div>
            </At>
            <At x={4} y={9}>
              <Display size={5.6}>Then AI happened.</Display>
            </At>
            <At x={4} y={19.5}>
              <Handoff />
            </At>
            <At x={4} y={33.5}>
              <Text size={1.45} className="text-[#6B6B6B]">
                The roles are starting to overlap. So… what now?
              </Text>
            </At>
          </Frame>
        </Canvas>
      )

    case "feeling":
      return <Feeling />

    case "feeling-prompt":
      // Build on "I start with the feeling.": the line gets crossed out, then a new paper drops in.
      return (
        <>
          <Feeling cursor={false} />
          <svg
            viewBox="0 0 360 34"
            className="absolute overflow-visible"
            style={{ left: cq(42.4), top: cq(38.4), width: cq(36), height: cq(3.4) }}
            aria-hidden="true"
          >
            <path
              d="M4 21 C 70 16, 150 23, 222 16 S 322 17, 356 10"
              pathLength={100}
              fill="none"
              stroke={C.ryo}
              strokeWidth={7.5}
              strokeLinecap="round"
              className={preview ? "" : "strike-draw"}
            />
          </svg>
          <div className="absolute rotate-[-2.5deg]" style={{ left: cq(3.2), top: cq(9.6), width: cq(37.6) }}>
            <div className={preview ? "" : "build-pop"} style={preview ? undefined : { animationDelay: "620ms" }}>
              <p className="mb-[0.35cqw] whitespace-nowrap font-sans text-[0.76cqw] text-[#0D99FF]">feeling — v4 (for real)</p>
              <div className="relative bg-white p-[2.6cqw] text-[#141414] shadow-[0_1.2cqw_3cqw_rgba(0,0,0,0.22),0_0.15cqw_0.4cqw_rgba(0,0,0,0.1)]">
                <span className="pointer-events-none absolute inset-0 border-[0.1cqw] border-[#0D99FF]" />
                <Display size={4.6} className="leading-[0.98]">
                  I start with
                  <br />
                  the context
                  <br />
                  and the prompt.
                </Display>
              </div>
            </div>
          </div>
          <div className={preview ? "" : "build-pop-late"} style={preview ? undefined : { animationDelay: "1150ms" }}>
            <Cursor x={39} y={33.6} name="Ryo" color={C.ryo} chat="Okay. Not anymore." />
          </div>
        </>
      )

    case "ai-slop":
      return (
        <Canvas page="Experiment · Ryo">
          <At x={5.6} y={6.2} w={40}>
            <p className="font-sans text-[1.1cqw] text-[#0D99FF]">Ever heard of it?</p>
            <Display size={6} className="mt-[0.3cqw] leading-[1]">
              AI slop.
            </Display>
            <div className="mt-[1.5cqw]">
              <Quote size={1.5} by="Merriam-Webster" source="“slop”, 2025 Word of the Year">
                Digital content of low quality that is produced usually in quantity by means of artificial intelligence.
              </Quote>
            </div>
            <Text size={1.55} className="mt-[1.5cqw] text-[#3F3F3F]">
              It feels generic. Like you’ve seen it somewhere before. No&nbsp;soul.
            </Text>
            <div className="mt-[1.6cqw] border-l-[0.3cqw] border-[#141414] pl-[1.4cqw]">
              <Text size={2.1}>For now, AI has no taste.</Text>
              <Text size={1.5} className="mt-[0.4cqw] text-[#6B6B6B]">
                The taste is us: how we judge what AI gives back.
              </Text>
            </div>
          </At>
          {SLOP_SHOTS.map(([prompt, Shot], at) => (
            <Frame key={prompt} name={`prompt: “${prompt}”`} x={50.4 + (at % 2) * 22.6} y={6.8 + Math.floor(at / 2) * 17.4} w={21.6} h={14.8}>
              <Shot />
            </Frame>
          ))}
          <At x={50.4} y={41.4} w={44.2}>
            <Quote size={1.12} by="Anthropic" source="the company behind Claude · “Improving frontend design through Skills”, Nov 2025">
              …when you ask an LLM to build a landing page without guidance, it will almost always conform to Inter fonts,
              purple gradients on white backgrounds, and minimal animations.
            </Quote>
          </At>
          <Cursor x={75} y={17.3} name="Ryo" color={C.ryo} chat="Four prompts. One look." />
        </Canvas>
      )

    case "starting-advantage":
      return (
        <Canvas page="Designer POV · Ryo">
          <Frame name="Our starting advantage" x={6} y={8} w={88} h={41}>
            <At right={5} y={3.6} w={34}>
              <Text size={1.55} className="text-right text-[#6B6B6B]">
                Making a product is easy now.
                <br />
                <span className="text-[#141414]">So what’s a designer’s advantage?</span>
              </Text>
            </At>
            <At x={4} y={2.6}>
              <Display size={8}>Users</Display>
            </At>
            <Measure x={14} y={11} length={3.4} vertical label="48" />
            <At x={4} y={14.6}>
              <Display size={4.2}>Interaction</Display>
            </At>
            <Measure x={14} y={19.2} length={2} vertical label="24" />
            <At x={4} y={21.4}>
              <Text size={2.4}>Visual hierarchy</Text>
              <Text size={2.4} className="text-[#8A8A8A]">
                Product experience
              </Text>
            </At>
            <At x={4} y={33.6}>
              <Text size={1.35} className="text-[#6B6B6B]">
                Knowing what feels right. And noticing what doesn’t.
              </Text>
            </At>
            <At right={5} y={19}>
              <Selected size="Taste · not exportable">
                <Display size={9}>& taste.</Display>
              </Selected>
            </At>
          </Frame>
        </Canvas>
      )

    case "build-button":
      return (
        <Canvas page="Designer POV · Ryo">
          <Frame name="Prototype" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.4}>
              <Display size={3}>AI gave me a suspicious new button.</Display>
            </At>
            <At x={4} y={9.6}>
              <div className="flex overflow-hidden rounded-[1cqw] bg-[#141414] font-display text-white">
                <span className="flex items-center gap-[1.3cqw] px-[3cqw] py-[1cqw] text-[4.4cqw] font-semibold leading-none tracking-[-0.03em]">
                  <svg viewBox="0 0 24 24" className="size-[2.9cqw]" fill="currentColor" aria-hidden="true">
                    <path d="M7 4.6v14.8a1 1 0 0 0 1.53.85l11.6-7.4a1 1 0 0 0 0-1.7L8.53 3.75A1 1 0 0 0 7 4.6Z" />
                  </svg>
                  Run
                </span>
                <span className="flex w-[4.4cqw] items-center justify-center border-l border-white/15 bg-[#2A2A2A]">
                  <svg viewBox="0 0 24 24" className="size-[1.6cqw]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </span>
              </div>
            </At>
            <At x={4} y={17.8}>
              <div className="w-[21cqw] rounded-[0.6cqw] bg-[#1E1E1E] p-[0.45cqw] font-sans text-[1.15cqw] text-white shadow-[0_0.4cqw_1.4cqw_rgba(0,0,0,0.25)]">
                {["Generate code", "Connect APIs", "Add real application logic"].map((item, at) => (
                  <div
                    key={item}
                    className={`rounded-[0.35cqw] px-[0.9cqw] py-[0.55cqw] ${at === 0 ? "bg-[#0D99FF]" : ""}`}
                  >
                    {item}
                  </div>
                ))}
              </div>
            </At>
            <At x={52} y={6.6}>
              <p className="font-sans text-[1cqw] text-[#8A8A8A]">Before</p>
              <Text size={2.4} className="mt-[0.3cqw] text-[#B5B5B5]">
                “Here’s the design.”
              </Text>
              <p className="mt-[1.8cqw] font-sans text-[1cqw] text-[#8A8A8A]">Then</p>
              <Text size={2.4} className="mt-[0.3cqw] text-[#8A8A8A]">
                “Here’s the prototype.”
              </Text>
              <p className="mt-[1.8cqw] font-sans text-[1cqw] text-[#8A8A8A]">Now</p>
              <Text size={2.4} className="mt-[0.3cqw]">
                “Here’s the product. I built it.”
              </Text>
              <div className="mt-[2.6cqw] flex items-center gap-[0.8cqw] font-display text-[1.35cqw]">
                <span className="rounded-[0.4cqw] border-[0.1cqw] border-[#141414] px-[0.8cqw] py-[0.35cqw]">Designer</span>
                <svg viewBox="0 0 24 12" className="h-[1cqw] w-[2cqw]" fill="none" stroke={C.select} strokeWidth="1.6" aria-hidden="true">
                  <path d="M1 6h21m-5-4 5 4-5 4" />
                </svg>
                <span className="rounded-[0.4cqw] bg-[#141414] px-[0.8cqw] py-[0.35cqw] text-white">Product builder</span>
              </div>
            </At>
          </Frame>
          <Cursor x={27.6} y={27.6} name="Ryo" color={C.ryo} chat="Hmm. Should I?" />
        </Canvas>
      )

    case "mcp":
      return (
        <Canvas page="Designer POV · Ryo">
          <Frame name="Plugged in" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.4}>
              <Display size={3.4}>Then it plugged into everything.</Display>
              <Text size={1.45} className="mt-[0.9cqw] text-[#6B6B6B]">
                AI now works inside the tools I already use.
              </Text>
            </At>
            <At x={4} y={13.4}>
              <PluggedIn />
            </At>
            <At x={4} y={36}>
              <Text size={1.4}>
                More reach. <span className="text-[#8A8A8A]">Not automatically more understanding.</span>
              </Text>
            </At>
          </Frame>
          <Cursor x={66.8} y={20.6} name="Ryo" color={C.ryo} chat="Riung Connect’s posters? Made this way." />
        </Canvas>
      )

    case "working-code":
      return (
        <Canvas page="Designer POV · Ryo">
          <Frame name="Note to self" x={6} y={8} w={38} h={41}>
            <div className="flex h-full flex-col justify-between p-[3cqw]">
              <Display size={4.3} className="leading-[1.04]">
                Working code.
                <br />
                <span className="text-[#9A9A9A]">
                  Not necessarily
                  <br />
                  system
                  <br />
                  understanding.
                </span>
              </Display>
              <Text size={1.25} className="text-[#6B6B6B]">
                Feels amazing. Until the console speaks in tongues, or it gets slow and nobody knows why.
              </Text>
            </div>
          </Frame>
          <Window url="localhost:5173" x={47.5} y={8} w={46.5} h={41}>
            <div className="flex h-full flex-col">
              <div className="h-[42%] overflow-hidden">
                <RyoAppMock />
              </div>
              <Console />
            </div>
          </Window>
          <Cursor x={84} y={33} name="Ryo" color={C.ryo} chat="…what?" />
        </Canvas>
      )

    case "hello-designer":
      return (
        <Nvim
          title="esa@macbook: ~/talk — nvim esa.ts"
          buffers={["esa.ts", "README.md"]}
          status={{ mode: "NORMAL", branch: "main", file: "esa.ts", right: ["utf-8", "typescript", "2:1"] }}
          split={
            <div className="font-mono text-[1.25cqw] leading-[1.65]">
              <p>
                <NvPrompt>npx tsx esa.ts</NvPrompt>
              </p>
              <p>Hello, designer.</p>
              <p>
                <NvPrompt />
              </p>
            </div>
          }
          splitStatus={{ mode: "TERMINAL", file: "term://~/talk//zsh", right: ["zsh", "3:1"] }}
          splitHeight={8.4}
          cmdline={<span style={{ color: NV.dim }}>"esa.ts" 8L, 214B written</span>}
        >
          <div className="pt-[1.2cqw]">
            <NvimBuffer
              size={2.1}
              current={2}
              lines={[
                "// Engineer POV — Esa",
                'console.log("Hello, designer.")',
                "",
                "export const esa = {",
                '  skills: ["architecture", "constraints",',
                '           "systems", "implementation"],',
                '  objective: "make things actually work",',
                "}",
              ]}
            />
          </div>
        </Nvim>
      )

    case "access-to-design":
      return (
        <Nvim
          title="esa@macbook: ~/esa — nvim"
          buffers={["engineer-pov.md", "Dashboard.tsx"]}
          status={{ mode: "NORMAL", branch: "main", file: "engineer-pov.md", right: ["markdown", "1:1"] }}
          focus="split"
          split={
            <div className="font-mono text-[1.3cqw] leading-[1.65]">
              <p><NvPrompt cwd="~/esa">agent "make me a dashboard UI"</NvPrompt></p>
              <p style={{ color: NV.green }}>✓ Dashboard.tsx created</p>
              <p><NvPrompt cwd="~/esa">agent "make it look like a designer made it"</NvPrompt></p>
              <p style={{ color: NV.green }}>✓ added gradients</p>
              <p><NvPrompt cwd="~/esa">agent "a good designer"</NvPrompt></p>
              <p style={{ color: NV.green }}>✓ added more gradients ✨</p>
              <p><NvPrompt cwd="~/esa">agent "clean. modern. minimal. but make it pop"</NvPrompt></p>
              <p style={{ color: NV.green }}>✓ done. it pops, minimally 🎉</p>
              <p style={{ color: NV.yellow }}>⚠ peer designer@"*" is still required</p>
            </div>
          }
          splitStatus={{ mode: "TERMINAL", file: "term://~/esa//zsh", right: ["zsh", "9:1"] }}
          splitHeight={26}
          cmdline={<span className="font-semibold">-- TERMINAL --</span>}
        >
          <div className="pt-[1.2cqw]">
            <NvimBuffer
              size={1.5}
              current={1}
              lines={[
                { text: "# Engineer POV", color: NV.blue, bold: true },
                "",
                { text: "AI gave me access to design.", color: NV.fg, bold: true, scale: 2.5 },
              ]}
            />
          </div>
        </Nvim>
      )

    case "i-have-something":
      // Mirrors Ryo's "Working code" slide: the statement on the left, the running app on the right.
      // The app is Esa's real one (Duet, github.com/esafirm/devfest-bandung-2026-personal-finance).
      return (
        <>
          <Nvim
            title="esa@macbook: ~/duet — nvim app.js"
            buffers={["app.js", "index.html", "styles.css"]}
            status={{ mode: "NORMAL", branch: "main", file: "app.js", right: ["utf-8", "javascript", "2:1"] }}
            cmdline=":!open http://localhost:8000"
          >
            <div className="pt-[2cqw]">
              <NvimBuffer
                size={1.75}
                current={2}
                filler={false}
                lines={[
                  { text: "// Now:", color: "#8B93B8" },
                  { text: "“I have something.”", color: NV.fg, bold: true, scale: 2.5 },
                  "",
                  { text: "Designer, please tell me", color: "#C0CAF5", scale: 1.35 },
                  { text: "why this is terrible.", color: "#C0CAF5", scale: 1.35 },
                ]}
              />
              <div
                className="ml-[6.3cqw] mt-[3.6cqw] w-[44cqw] rounded-[0.5cqw] border-[0.08cqw] px-[1.5cqw] py-[1.3cqw] font-mono text-[1.3cqw] leading-[1.75]"
                style={{ background: NV.bar, borderColor: NV.gutter }}
              >
                <p>
                  <NvPrompt cwd="~/duet">python3 -m http.server 8000</NvPrompt>
                </p>
                <p style={{ color: NV.dim }}>Serving HTTP on port 8000 …</p>
                <p>
                  <NvPrompt cwd="~/duet">open http://localhost:8000</NvPrompt>
                </p>
                <p style={{ color: NV.green }}>✓ it works</p>
              </div>
            </div>
          </Nvim>
          {images[1] ? (
            <img
              src={images[1]}
              alt="Esa's app, Duet, on an iPhone"
              className="absolute max-w-none object-contain"
              style={{ left: cq(67.4), top: cq(4.6), height: cq(47), width: cq(47 * 0.4836), filter: "drop-shadow(0 1cqw 2cqw rgba(0,0,0,0.45))" }}
            />
          ) : (
            <div
              className="absolute overflow-hidden rounded-[3cqw] border-[0.6cqw] border-[#0A0A0B]"
              style={{ left: cq(67.4), top: cq(4.6), height: cq(47), width: cq(47 * 0.4836) }}
            >
              <EsaAppMock />
            </div>
          )}
        </>
      )

    case "the-problem":
      return (
        <Nvim
          title="esa@macbook: ~/esa — nvim notes/the-problem.md"
          buffers={["the-problem.md", "Dashboard.tsx"]}
          status={{ mode: "NORMAL", branch: "main", file: "notes/the-problem.md", right: ["markdown", "1:1"] }}
          cmdline={<span style={{ color: NV.dim }}>"notes/the-problem.md" 6L, 128B</span>}
        >
          <div className="pt-[1.6cqw]">
            <NvimBuffer
              size={1.6}
              current={1}
              lines={[
                { text: "# The problem?", color: NV.blue, bold: true },
                "",
                { text: "I can generate a design.", color: NV.fg, bold: true, scale: 2.6 },
                { text: "I can’t tell you if it’s good.", color: NV.dim, bold: true, scale: 2.6 },
                "",
                { text: "> making it ≠ understanding it. Same wall as Ryo’s.", color: NV.green, italic: true },
              ]}
            />
          </div>
        </Nvim>
      )

    case "experiment":
    case "experiment-note":
      return (
        <>
          <Canvas page="Experiment · Ryo" zoom={false} style={{ right: "50%" }}>
            <Frame name="Money app for two · Home" x={19} y={6} w={12} h={24.6} selected size="393 × 852">
              <div className="flex h-full items-center justify-center px-[1cqw] text-center font-sans text-[1cqw] text-[#B5B5B5]">
                No finished design
              </div>
            </Frame>
          </Canvas>
          <Nvim
            title="esa@macbook: ~/duet — nvim"
            buffers={["[No Name]"]}
            status={{ mode: "INSERT", branch: "main", file: "[No Name]", right: ["Esa", "3:1"] }}
            cmdline={<span className="font-semibold">-- INSERT --</span>}
            style={{ left: "50%" }}
          >
            <div className="pt-[1.4cqw]">
              <NvimBuffer
                size={1.5}
                current={3}
                lines={["// brief: a money app for couples", "// one shared balance → one shared goal", ""]}
              />
            </div>
          </Nvim>
          <Across y={38.5} size={6} sub="Same brief: a money app for couples. Same empty start.">
            So we tried
            <br />
            something.
          </Across>
          {slides[index].id === "experiment-note" && (
            <FloatingNote preview={preview} centered>
              Well, this is not
              <br />
              how we do it.
            </FloatingNote>
          )}
        </>
      )

    case "references": {
      const cover = asset(REFS, "steal-like-an-artist")
      const thumbs: [string, string[]][] = [
        ["ref-home.png", ["#111827", "#E5E7EB", "#E5E7EB"]],
        ["ref-budget.png", ["#2563EB", "#DBEAFE", "#E5E7EB"]],
        ["palette.png", ["#EA580C", "#059669", "#7C3AED"]],
      ]
      return (
        <Canvas page="The experiment" zoom={false}>
          <Frame name="Prompt" x={6} y={8} w={54} h={41}>
            <At x={4} y={3.4} w={46}>
              <p className="font-sans text-[1.1cqw] text-[#0D99FF]">Now</p>
              <Display size={4.8} className="mt-[0.5cqw] leading-[1.02]">
                We start from
                <br />a prompt.
              </Display>
              <div className="mt-[1.4cqw] border-l-[0.3cqw] border-[#141414] pl-[1.4cqw]">
                <Text size={2.1}>It gets better with references.</Text>
              </div>
            </At>
            <At x={4} y={21.4} w={46}>
              <div className="rounded-[0.9cqw] border-[0.08cqw] border-[#DADADA] bg-white p-[1.2cqw] font-sans shadow-[0_0.3cqw_1.2cqw_rgba(0,0,0,0.06)]">
                <div className="flex gap-[0.8cqw]">
                  {thumbs.map(([name, colors]) => (
                    <span key={name} className="w-[6.4cqw]">
                      <span className="flex h-[4.4cqw] flex-col gap-[0.35cqw] rounded-[0.5cqw] border-[0.06cqw] border-[#E5E7EB] bg-[#F6F7F9] p-[0.6cqw]">
                        <span className="h-[0.7cqw] w-[70%] rounded-[0.15cqw]" style={{ background: colors[0] }} />
                        <span className="h-[0.45cqw] w-full rounded-[0.15cqw]" style={{ background: colors[1] }} />
                        <span className="h-[0.45cqw] w-[85%] rounded-[0.15cqw]" style={{ background: colors[2] }} />
                      </span>
                      <span className="mt-[0.3cqw] block truncate text-[0.68cqw] text-[#6B6B6B]">{name}</span>
                    </span>
                  ))}
                </div>
                <p className="mt-[0.9cqw] text-[1.25cqw] leading-[1.4] text-[#141414]">
                  Make a money app for couples: one shared balance, one shared goal. Use these as references.
                </p>
                <div className="mt-[0.9cqw] flex items-center justify-between">
                  <span className="rounded-full border-[0.08cqw] border-[#DADADA] px-[0.8cqw] py-[0.3cqw] text-[0.8cqw] text-[#6B6B6B]">+ Add reference</span>
                  <span className="flex size-[2.2cqw] items-center justify-center rounded-full bg-[#141414] text-white">
                    <svg viewBox="0 0 24 24" className="size-[1.1cqw]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 19V5m-6 6 6-6 6 6" />
                    </svg>
                  </span>
                </div>
              </div>
            </At>
          </Frame>
          {cover && (
            <img
              src={cover}
              alt="Cover of Steal Like an Artist by Austin Kleon"
              className="absolute rotate-[-2deg] rounded-[0.3cqw] object-cover shadow-[0_0.8cqw_2cqw_rgba(0,0,0,0.28)]"
              style={{ left: cq(67), top: cq(7.4), width: cq(19), height: cq(19 * (685 / 720)) }}
            />
          )}
          <At x={64} y={28.6} w={30}>
            <Quote size={1.6} by="Austin Kleon" source="Steal Like an Artist (2012)">
              All creative work builds on what came before. Nothing is completely original.
            </Quote>
          </At>
          <Cursor x={33.4} y={27.2} name="Ryo" color={C.ryo} chat="Show it. Don’t just describe it." />
        </Canvas>
      )
    }

    case "outputs": {
      // Both real outputs, cut out of their backgrounds and shown at the same height, big enough
      // to read the app itself. Ryo's tool on the left, Esa's on the right.
      const phone = { top: cq(4.2), height: cq(47), width: cq(47 * 0.479) }
      const shadow = "drop-shadow(0 0.8cqw 1.6cqw rgba(0,0,0,0.28))"
      return (
        <>
          <Canvas page="Experiment · Ryo" zoom={false} style={{ right: "50%" }}>
            <span />
          </Canvas>
          <Nvim
            title="esa@macbook: ~/duet — nvim"
            buffers={["esa-ai-output"]}
            status={{ mode: "NORMAL", branch: "main", file: "esa-ai-output", right: ["Esa + AI"] }}
            style={{ left: "50%" }}
          >
            <div className="pt-[1cqw]">
              <NvimBuffer size={1.2} lines={[""]} />
            </div>
          </Nvim>
          <At x={4} y={11} w={19}>
            <Text size={1.5} className="text-[#6B6B6B]">
              The experiment
            </Text>
            <Display size={3.6} className="mt-[0.8cqw] leading-[1.02] text-[#141414]">
              Same brief. Two real attempts.
            </Display>
          </At>
          {images[0] ? (
            <img
              src={images[0]}
              alt="Ryo's AI-assisted product output"
              className="absolute object-contain"
              style={{ ...phone, left: cq(47.5 - 47 * 0.479), filter: shadow }}
            />
          ) : (
            <div className="absolute overflow-hidden rounded-[2.4cqw] border-[0.8cqw] border-[#141414]" style={{ ...phone, left: cq(47.5 - 47 * 0.479) }}>
              <RyoAppMock />
            </div>
          )}
          {images[1] ? (
            <img
              src={images[1]}
              alt="Esa's AI-assisted product output"
              className="absolute object-contain"
              style={{ ...phone, left: cq(52.5), filter: shadow }}
            />
          ) : (
            <div className="absolute overflow-hidden rounded-[2.4cqw] border-[0.8cqw] border-[#141414]" style={{ ...phone, left: cq(52.5) }}>
              <EsaAppMock />
            </div>
          )}
          <Cursor x={21.4} y={45} name="Ryo + AI" color={C.ryo} />
          <Cursor x={76.4} y={45} name="Esa + AI" color={C.esa} />
          <At x={78} y={10.5} w={18.5}>
            <Quote size={1.15} by="Andrej Karpathy" source="X, 2 Feb 2025 — the post that named “vibe coding”">
              There’s a new kind of coding I call ‘vibe coding’, where you fully give in to the vibes,
              embrace exponentials, and forget that the code even exists.
            </Quote>
          </At>
        </>
      )
    }

    case "both-hit-a-wall":
      return (
        <>
          <Canvas page="Experiment · Ryo" zoom={false} style={{ right: "50%" }}>
            <Frame name="Ryo + AI" x={4} y={8} w={42} h={27}>
              <div className="flex h-full flex-col justify-between p-[1.8cqw]">
                <div className="rounded-[0.5cqw] bg-[#181818] p-[1.2cqw]">
                  <Terminal
                    size={1.1}
                    lines={[
                      <Prompt cwd="~/ryo">npm run dev</Prompt>,
                      <span style={{ color: err }}>✕ connect ECONNREFUSED 127.0.0.1:5432</span>,
                      <span style={{ color: err }}>✕ 401 Unauthorized /api/transactions</span>,
                      <Prompt cwd="~/ryo">agent "fix these"</Prompt>,
                      <span style={{ color: ok }}>✓ fixed · 4 files changed</span>,
                    ]}
                  />
                </div>
                <div>
                  <Text size={1.7}>
                    Ryo’s wall: <span className="text-[#8A8A8A]">system judgment</span>
                  </Text>
                  <p className="mt-[0.3cqw] font-sans text-[1cqw] text-[#8A8A8A]">Was that the right fix? Is it safe? Will it scale?</p>
                </div>
              </div>
            </Frame>
          </Canvas>
          <Nvim
            title="esa@macbook: ~/duet — nvim"
            buffers={["review"]}
            status={{ mode: "NORMAL", branch: "main", file: "review", right: ["Esa + AI"] }}
            style={{ left: "50%" }}
          >
            <div className="pt-[1cqw]">
              <NvimBuffer size={1.2} lines={[""]} />
            </div>
          </Nvim>
          <Window title="Design review — Home" x={54} y={8} w={42} h={27}>
            <div className="relative h-full">
              <div className="relative h-[72%] overflow-hidden bg-[#EEF1EE]">
                {images[1] ? (
                  <img
                    src={images[1]}
                    alt="Esa's AI-assisted output"
                    className="absolute left-[4cqw] top-[1.2cqw] w-[14cqw] max-w-none"
                    style={{ filter: "drop-shadow(0 0.4cqw 0.8cqw rgba(0,0,0,0.18))" }}
                  />
                ) : (
                  <div className="absolute left-[4cqw] top-[1.2cqw] h-[29cqw] w-[14cqw] overflow-hidden rounded-[1.8cqw] border-[0.5cqw] border-[#141414]">
                    <EsaAppMock />
                  </div>
                )}
              </div>
              <div className="flex h-[28%] items-center px-[1.8cqw]">
                <Text size={1.7}>
                  Esa’s wall: <span className="text-[#8A8A8A]">design judgment</span>
                </Text>
              </div>
              <Bubble x={11.9} y={6}>What’s the hero here?</Bubble>
              <Bubble x={16.6} y={9.6}>Why the gradient?</Bubble>
              <Bubble x={16.6} y={13.4}>Four colors, four buttons?</Bubble>
            </div>
          </Window>
          <Cursor x={64} y={36.2} name="Esa" color={C.esa} chat="This looks good, I will ship this!" />
          <Across y={38.6} size={5.2} sub="Errors weren’t the wall. AI fixes those.">
            And both hit
            <br />
            the same wall.
          </Across>
        </>
      )

    case "capability":
      return <Capability />

    case "at-least-for-now":
      // A build on top of Capability: the same slide underneath, Esa's note pops in over it.
      return (
        <>
          <Capability />
          <FloatingNote preview={preview}>
            At least
            <br />
            for now.
          </FloatingNote>
        </>
      )

    case "expertise-matter":
      return (
        <Canvas page="The debate" zoom={false}>
          <Frame name="Does expertise even matter?" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.4}>
              <Text size={1.5} className="text-[#6B6B6B]">
                We just said expertise judges the output. So…
              </Text>
              <Display size={6.6} className="mt-[0.8cqw] leading-[1]">
                Does expertise
                <br />
                even matter?
              </Display>
            </At>
            <At x={4} y={31.6} w={44}>
              <Text size={2}>If users don’t notice, is it really a problem?</Text>
            </At>
            <At right={4} y={20.4} w={26}>
              <Poll question="Does it matter if nobody notices?" options={["Yes, still a problem", "No, ship it"]} />
            </At>
          </Frame>
        </Canvas>
      )

    case "perf-critique":
      return (
        <Nvim
          title="esa@macbook: ~/uang-berdua — nvim src/Beranda.tsx"
          buffers={["Beranda.tsx", "api.ts"]}
          status={{ mode: "NORMAL", branch: "main", file: "src/Beranda.tsx", right: ["Review · Esa → Ryo", "typescriptreact", "13:21"] }}
          cmdline={<span style={{ color: NV.dim }}>4 comments · ]c next</span>}
        >
          <div className="px-[3.4cqw] pt-[2.4cqw]">
            <p className="font-mono text-[1.3cqw]" style={{ color: NV.dim }}>
              // review: Ryo’s app
            </p>
            <p className="mt-[0.8cqw] font-mono text-[3.5cqw] font-bold leading-[1.1] tracking-[-0.03em]" style={{ color: NV.fg }}>
              “Your app has performance issues.”
            </p>
          </div>
          <div className="mt-[2.2cqw] grid grid-cols-[minmax(0,1fr)_30cqw] gap-[2.4cqw] pr-[3.4cqw]">
            <NvimBuffer
              size={1.25}
              start={12}
              current={13}
              filler={false}
              lines={[
                "export default function Beranda() {",
                '  const { data } = useQuery(["transactions"], fetchAllTransactions)',
                "  if (!data) return <Splash />",
                "  const total = data.reduce((sum, t) => sum + t.amount, 0)",
                "  return <TotalBerdua total={total} />",
                "}",
              ]}
            />
            <div className="space-y-[0.7cqw]">
              <ReviewNote name="Esa" color={C.esa} dark compact>
                Ini TTID-nya slow, bisa lebih dari 1s!
              </ReviewNote>
              <ReviewNote name="Ryo" color={C.ryo} dark reply compact>
                Apaan TTID?
              </ReviewNote>
              <ReviewNote name="Esa" color={C.esa} dark reply compact>
                Time to initial display, itu loh loading awalan.
              </ReviewNote>
              <ReviewNote name="Ryo" color={C.ryo} dark reply compact>
                Emang user bilang 1 detik itu lambat????
              </ReviewNote>
            </div>
          </div>
        </Nvim>
      )

    case "slop-critique":
      return (
        <Canvas page="The debate" zoom={false}>
          <At x={6} y={6.4} w={40}>
            <Text size={1.3} className="text-[#6B6B6B]">
              Review: Esa’s design
            </Text>
            <Display size={4.3} className="mt-[0.6cqw] leading-[1.04]">
              “Your design looks like AI slop.”
            </Display>
          </At>
          <p className="absolute font-sans text-[0.76cqw] text-[#8A8A8A]" style={{ left: cq(63), top: cq(3.3) }}>
            Esa · Home
          </p>
          {images[1] ? (
            <img
              src={images[1]}
              alt="Esa's AI-assisted output"
              className="absolute max-w-none object-contain"
              style={{ left: cq(63), top: cq(4.6), height: cq(47), width: cq(47 * 0.4769), filter: "drop-shadow(0 0.8cqw 1.6cqw rgba(0,0,0,0.22))" }}
            />
          ) : (
            <div
              className="absolute overflow-hidden rounded-[2.4cqw] border-[0.8cqw] border-[#141414]"
              style={{ left: cq(63), top: cq(4.6), height: cq(47), width: cq(47 * 0.4769) }}
            >
              <EsaAppMock />
            </div>
          )}
          <span
            className="absolute z-20 flex size-[2cqw] items-center justify-center rounded-full rounded-bl-none border-[0.15cqw] border-white font-sans text-[0.9cqw] font-semibold text-white shadow-[0_0.1cqw_0.4cqw_rgba(0,0,0,0.2)]"
            style={{ left: cq(76), top: cq(17.4), background: C.ryo }}
          >
            R
          </span>
          <At x={6} y={24} w={38}>
            <div className="space-y-[0.9cqw]">
              <ReviewNote name="Ryo" color={C.ryo}>
                Ini desainnya AI banget, nggak punya identity.
              </ReviewNote>
              <ReviewNote name="Esa" color={C.esa} reply>
                Tapi orang paham cara pakainya, kan? Emang mereka peduli?
              </ReviewNote>
            </div>
          </At>
        </Canvas>
      )

    case "user-or-ego":
      return (
        <Canvas page="The debate" zoom={false}>
          <Frame name="The uncomfortable question" x={6} y={8} w={88} h={41}>
            <At x={4} y={4.6} w={80}>
              <Display size={5.4} className="leading-[1.04]">
                Are we solving the <span className="whitespace-nowrap">user’s problem</span>
                <br />
                <span className="text-[#9A9A9A]">or our</span> professional ego?
              </Display>
            </At>
            <At x={4} y={30} w={56}>
              <Text size={1.7} className="text-[#6B6B6B]">
                Sometimes a problem bothers experts because they can see it, not because it changes the outcome.
              </Text>
            </At>
          </Frame>
          <Cursor x={62} y={24.4} name="Ryo" color={C.ryo} chat="guilty" />
          <Cursor x={70.4} y={26.2} name="Esa" color={C.esa} chat="same" />
        </Canvas>
      )

    case "worth-solving":
      return (
        <Canvas page="The debate" zoom={false}>
          <At x={6} y={5.4} w={40}>
            <Display size={4.4} className="leading-[1.02]">
              Not every problem is worth solving.
            </Display>
            <Text size={1.6} className="mt-[1.4cqw] text-[#6B6B6B]">
              But not noticed ≠ no impact.
            </Text>
            <Text size={1.15} className="mt-[3cqw] text-[#6B6B6B]">
              Weigh the evidence, the context, how bad it is, and what it costs to fix.
            </Text>
          </At>
          <Triage />
        </Canvas>
      )

    case "expertise-tool":
      return (
        <Canvas page="What matters" zoom={false}>
          <Frame name="Expertise" x={6} y={8} w={88} h={41}>
            <At x={4} y={4.4}>
              <Display size={6.2} className="leading-[1.02]">
                <span className="text-[#9A9A9A]">Expertise is not the goal.</span>
                <br />
                It’s a tool.
              </Display>
            </At>
            <At x={4} y={27.6} w={36}>
              <Text size={1.35} className="text-[#6B6B6B]">
                Not the most beautiful screen. Not the most optimized implementation.
              </Text>
            </At>
            <At x={48} y={27.2}>
              <p className="mb-[0.5cqw] font-sans text-[0.9cqw] text-[#0D99FF]">The goal</p>
              <Selected size="Hug × Hug">
                <Display size={2.6}>A valuable, responsible product.</Display>
              </Selected>
            </At>
          </Frame>
        </Canvas>
      )

    case "what-matters":
      return (
        <Canvas page="What matters" zoom={false}>
          <Frame name="The real expertise" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.4} w={46}>
              <Display size={4.2} className="leading-[1.04]">
                Knowing what matters might be the real expertise.
              </Display>
            </At>
            <At x={54} y={3.6} w={30}>
              <ul className="space-y-[1.15cqw]">
                {[
                  "What to improve",
                  "What to leave as it is",
                  "Which risks you can’t ignore",
                  "How to balance quality and speed",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-[1cqw] border-b-[0.08cqw] border-[#EDEDED] pb-[1.15cqw]">
                    <span className="flex size-[1.5cqw] shrink-0 items-center justify-center rounded-[0.3cqw] bg-[#0D99FF] text-white">
                      <svg viewBox="0 0 24 24" className="size-[1.1cqw]" aria-hidden="true">
                        <path d="m5 12.5 4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                    <Text size={1.55}>{item}</Text>
                  </li>
                ))}
              </ul>
            </At>
            <At x={4} y={28.6} w={80}>
              <div className="border-l-[0.3cqw] border-[#141414] pl-[1.6cqw]">
                <Text size={1.9}>
                  You don’t need to be an expert to start building.
                  <br />
                  <span className="text-[#6B6B6B]">But you still need judgment to know what matters.</span>
                </Text>
              </div>
            </At>
          </Frame>
        </Canvas>
      )

    case "thirty-percent":
      return (
        <Canvas page="The overlap" zoom={false}>
          <Frame name="Pareto · 80:20" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.4}>
              <Text size={1.5} className="text-[#6B6B6B]">
                If everyone can do 80% of everyone else’s job…
              </Text>
              <Display size={4.2} className="mt-[0.6cqw]">
                What makes the 20% valuable?
              </Display>
            </At>
            <Measure x={68} y={15.6} length={16} label="20%" />
            <At x={4} y={17.4} w={80}>
              <div className="flex h-[3.4cqw] overflow-hidden rounded-[0.5cqw] border-[0.12cqw] border-[#141414]">
                <div className="flex w-[80%] items-center bg-[#141414] px-[1.2cqw] font-sans text-[1.05cqw] text-white">
                  80% · generated in seconds
                </div>
                <div className="flex-1 bg-[repeating-linear-gradient(135deg,#fff_0_0.5cqw,#F0F0F0_0.5cqw_1cqw)]" />
              </div>
            </At>
            <At x={4} y={24.2} w={50}>
              <Quote size={1.55} by="Kent Beck" source="creator of Extreme Programming · “90% of My Skills Are Now Worth $0”, 19 Apr 2023">
                The value of 90% of my skills just dropped to $0. The leverage for the remaining 10% went up 1000x.
              </Quote>
            </At>
            <At x={60} y={23.2} w={24}>
              <Display size={2.9} className="leading-[1.1]">
                Taste.
                <br />
                Judgment.
              </Display>
              <Text size={1.2} className="mt-[1cqw] text-[#6B6B6B]">
                Experience. Domain knowledge. Understanding trade-offs. Knowing when something is wrong.
              </Text>
            </At>
          </Frame>
        </Canvas>
      )

    case "petuah":
      return <Petuah preview={preview} />

    case "outcomes":
      return (
        <Canvas page="Closing" zoom={false}>
          <Frame name="Possible outcomes" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.2}>
              <Text size={1.45} className="text-[#6B6B6B]">
                Three ways this could go. None of them is a prediction.
              </Text>
              <Display size={3.9} className="mt-[0.5cqw]">
                Possible outcomes for designers and SWEs.
              </Display>
            </At>
            <At x={4} y={13.6} w={80}>
              <Outcomes />
            </At>
          </Frame>
        </Canvas>
      )

    case "interesting-part":
      return (
        <Canvas page="Closing" zoom={false}>
          <Frame name="What happens to our roles?" x={6} y={8} w={88} h={41}>
            <At x={4} y={3.4}>
              <Text size={1.6} className="text-[#6B6B6B]">
                What happens to our roles? We don’t know either.
              </Text>
              <Display size={5} className="mt-[0.8cqw] leading-[1]">
                Maybe that’s the
                <br />
                interesting part.
              </Display>
            </At>
            <At x={4} y={22.4}>
              <div className="grid grid-cols-[6cqw_auto] items-baseline gap-y-[1cqw]">
                <span className="font-sans text-[1.1cqw] text-[#8A8A8A]">Less</span>
                <Text size={2.5} className="text-[#9A9A9A] line-through decoration-[0.15cqw]">
                  Designer vs Engineer
                </Text>
                <span className="font-sans text-[1.1cqw] text-[#8A8A8A]">More</span>
                <Display size={5}>Designer + Engineer + AI</Display>
              </div>
            </At>
          </Frame>
          <Cursor x={25} y={40.6} name="Ryo" color={C.ryo} />
          <Cursor x={50} y={40.6} name="Esa" color={C.esa} />
          <Cursor x={63.6} y={40.6} name="AI" color={C.ai} />
        </Canvas>
      )

    case "thank-you":
      return (
        <Canvas page="Closing" zoom={false}>
          <Frame name="Thank you" x={6} y={8} w={56} h={41}>
            <div className="flex h-full flex-col justify-between p-[3.6cqw]">
              <Display size={9.6} className="leading-[0.95]">
                Thank
                <br />
                you.
              </Display>
              <div className="flex gap-[3cqw] font-display text-[1.25cqw]">
                <span>
                  Ryo <span className="text-[#8A8A8A]">· Designer</span>
                </span>
                <span>
                  Esa <span className="text-[#8A8A8A]">· Engineer</span>
                </span>
              </div>
            </div>
          </Frame>
          <Window dark title="zsh — devfest" x={43} y={12} w={51} h={33}>
            <div className="p-[2cqw]">
              <Terminal
                size={2}
                lines={[
                  <Prompt cwd="~/devfest">cat pantun.txt</Prompt>,
                  "",
                  ...pantun.map(([name, line]) => (
                    <span lang="id" className="text-[#F5F5F5]">
                      <span className="font-semibold" style={{ color: speakerColor[name] }}>{name}</span>
                      {"  "}{line}
                    </span>
                  )),
                  <span className="text-[1.35cqw] text-[#ADADAD]"># Slide generated by Astra 6.3 (Extra High)</span>,
                  <span>
                    <Prompt cwd="~/devfest">questions?</Prompt>
                    <Caret color="#E5E5E5" />
                  </span>,
                ]}
              />
            </div>
          </Window>
          <Cursor x={37.5} y={17.5} name="Ryo" color={C.ryo} />
          <Cursor x={29} y={30.5} name="Esa" color={C.esa} />
        </Canvas>
      )

    default:
      return null
  }
}

/* ----------------------------------------------------------- slide helpers */

function FloatingNote({ preview, centered = false, children }: { preview: boolean; centered?: boolean; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-20">
      <div className={`absolute inset-0 bg-[#111111]/15 ${preview ? "" : "build-dim"}`} />
      <div className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-[-3deg] ${centered ? "left-1/2 w-[44cqw]" : "left-[68%] w-[42cqw]"}`}>
        <div
          className={`rounded-[0.4cqw] bg-[#CFF3DD] p-[2.6cqw] shadow-[0_1.4cqw_3.2cqw_rgba(0,0,0,0.28),0_0.2cqw_0.5cqw_rgba(0,0,0,0.12)] ${preview ? "" : "build-pop"}`}
        >
          <Display size={centered ? 5 : 7.6} className="leading-[0.95] text-[#0E2A1B]">
            {children}
          </Display>
          <p className={`text-right font-sans text-[1cqw] font-semibold text-[#2F5E44] ${centered ? "" : "mt-[1.8cqw]"}`}>Esa</p>
        </div>
        <div className={`absolute top-full ${preview ? "" : "build-pop-late"}`}>
          <Cursor x={centered ? 37 : 2.5} y={-1} name="Esa" color={C.esa} />
        </div>
      </div>
    </div>
  )
}

/** "I start with the feeling.": three versions of the same frame. Also the picture under its build step. */
function Feeling({ cursor = true }: { cursor?: boolean }) {
  return (
    <Canvas page="Designer POV · Ryo">
      <Frame name="feeling — v1" x={-5.5} y={13} w={18} h={28}>
        <div className="flex h-full items-center justify-center p-[1.4cqw] text-center font-sans text-[1.4cqw] font-extrabold uppercase leading-[1.1] tracking-[0.04em]">
          I start with the feeling
        </div>
      </Frame>
      <Frame name="feeling — v2" x={16} y={13} w={20} h={28}>
        <div className="flex h-full flex-col justify-end p-[1.6cqw] font-display text-[1.6cqw] font-light leading-[1.2] text-[#6B6B6B]">
          i start with the feeling…
        </div>
      </Frame>
      <Frame name="feeling — v3 final" x={40} y={8.5} w={54} h={38} selected size="1037 × 730">
        <div className="flex h-full flex-col justify-end p-[3.4cqw]">
          <Display size={7.2} className="leading-[0.94]">
            I start with
            <br />
            the feeling.
          </Display>
        </div>
      </Frame>
      {cursor && <Cursor x={74} y={19} name="Ryo" color={C.ryo} chat="Hi. I usually live here." />}
    </Canvas>
  )
}

/** One of the near-identical apps AI keeps generating: the same template, a different name. */
/* AI slop examples: four different prompts, one look. On purpose: Inter, purple-to-pink gradients,
   sparkles and emoji, soft purple shadows, generic copy. */
const SLOP_GRAD = "bg-gradient-to-r from-[#7C3AED] to-[#DB2777]"
const SLOP_TEXT = "bg-gradient-to-r from-[#7C3AED] to-[#DB2777] bg-clip-text text-transparent"
const SLOP_SHADOW = "shadow-[0_0.25cqw_0.9cqw_rgba(124,58,237,0.18)]"

function SlopLanding() {
  return (
    <div className="relative h-full overflow-hidden bg-white font-sans text-[#0F0A2E]">
      <div className="absolute -left-[3cqw] -top-[4cqw] h-[10cqw] w-[10cqw] rounded-full bg-[#C4B5FD] opacity-60 blur-[2cqw]" />
      <div className="absolute -right-[3cqw] top-[3cqw] h-[9cqw] w-[9cqw] rounded-full bg-[#F9A8D4] opacity-50 blur-[2cqw]" />
      <div className="relative flex items-center justify-between px-[0.9cqw] pt-[0.7cqw]">
        <span className="flex items-center gap-[0.3cqw] text-[0.62cqw] font-bold">
          <span className={`h-[0.7cqw] w-[0.7cqw] rounded-[0.2cqw] ${SLOP_GRAD}`} />
          Nexora
        </span>
        <span className="flex gap-[0.7cqw] text-[0.42cqw] text-[#6B7280]">
          <span>Features</span>
          <span>Pricing</span>
          <span>About</span>
        </span>
        <span className={`rounded-full px-[0.55cqw] py-[0.2cqw] text-[0.42cqw] font-semibold text-white ${SLOP_GRAD}`}>Get started</span>
      </div>
      <div className="relative mt-[1.3cqw] flex flex-col items-center px-[1cqw] text-center">
        <span className="rounded-full border border-[#DDD6FE] bg-[#F5F3FF]/80 px-[0.55cqw] py-[0.15cqw] text-[0.42cqw] font-medium text-[#6D28D9]">
          ✨ Introducing Nexora AI →
        </span>
        <p className="mt-[0.6cqw] text-[1.4cqw] font-extrabold leading-[1.05] tracking-[-0.03em]">
          Supercharge your
          <br />
          <span className={SLOP_TEXT}>workflow</span>
        </p>
        <p className="mt-[0.45cqw] text-[0.5cqw] leading-[1.35] text-[#6B7280]">
          The all-in-one platform to build, ship
          <br />
          and scale faster than ever.
        </p>
        <div className="mt-[0.7cqw] flex gap-[0.4cqw]">
          <span className={`rounded-full px-[0.7cqw] py-[0.3cqw] text-[0.46cqw] font-semibold text-white ${SLOP_GRAD} ${SLOP_SHADOW}`}>
            Get started free →
          </span>
          <span className="rounded-full border border-[#E5E7EB] bg-white px-[0.7cqw] py-[0.3cqw] text-[0.46cqw] font-semibold">▶ Watch demo</span>
        </div>
        <p className="mt-[0.7cqw] text-[0.4cqw] text-[#9CA3AF]">⭐⭐⭐⭐⭐ Loved by 10,000+ teams</p>
      </div>
    </div>
  )
}

function SlopDashboard() {
  const stats: [string, string, string, string][] = [
    ["💰", "Balance", "$12,480", "+12.5%"],
    ["📈", "Income", "$4,820", "+8.2%"],
    ["🎯", "Goals", "76%", "+23%"],
  ]
  return (
    <div className="flex h-full overflow-hidden bg-[#F8F7FF] font-sans text-[#0F0A2E]">
      <div className="flex w-[2.2cqw] flex-col items-center gap-[0.5cqw] bg-white py-[0.7cqw]">
        <span className={`h-[0.9cqw] w-[0.9cqw] rounded-[0.25cqw] ${SLOP_GRAD}`} />
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`h-[0.55cqw] w-[0.55cqw] rounded-[0.15cqw] ${i === 0 ? "bg-[#EDE9FE]" : "bg-[#F3F4F6]"}`} />
        ))}
      </div>
      <div className="flex-1 p-[0.8cqw]">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[0.82cqw] font-bold leading-[1.15]">Good morning, Alex 👋</p>
            <p className="text-[0.44cqw] text-[#6B7280]">Here’s what’s happening with your money today.</p>
          </div>
          <span className="flex items-center gap-[0.15cqw] rounded-full bg-[#DCFCE7] px-[0.35cqw] py-[0.1cqw] text-[0.38cqw] font-semibold text-[#15803D]">
            <span className="h-[0.25cqw] w-[0.25cqw] rounded-full bg-[#22C55E]" /> Live
          </span>
        </div>
        <div className="mt-[0.55cqw] grid grid-cols-3 gap-[0.4cqw]">
          {stats.map(([icon, label, value, delta]) => (
            <div key={label} className={`rounded-[0.55cqw] bg-white p-[0.4cqw] ${SLOP_SHADOW}`}>
              <div className="flex items-center justify-between">
                <span className="text-[0.55cqw]">{icon}</span>
                <span className="rounded-full bg-[#DCFCE7] px-[0.2cqw] text-[0.36cqw] font-semibold text-[#15803D]">{delta}</span>
              </div>
              <p className="mt-[0.2cqw] text-[0.4cqw] text-[#6B7280]">{label}</p>
              <p className="text-[0.72cqw] font-bold leading-[1.1]">{value}</p>
            </div>
          ))}
        </div>
        <div className={`mt-[0.45cqw] rounded-[0.55cqw] bg-white p-[0.4cqw] ${SLOP_SHADOW}`}>
          <p className="text-[0.42cqw] font-semibold">Spending overview ✨</p>
          <svg viewBox="0 0 200 44" className="mt-[0.2cqw] block h-[2.6cqw] w-full" preserveAspectRatio="none">
            <defs>
              <linearGradient id="slop-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#8B5CF6" stopOpacity="0.45" />
                <stop offset="1" stopColor="#EC4899" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d="M0 34 C 20 30, 30 18, 50 22 S 85 36, 105 20 S 150 6, 170 14 S 192 8, 200 4 L200 44 L0 44Z" fill="url(#slop-area)" />
            <path d="M0 34 C 20 30, 30 18, 50 22 S 85 36, 105 20 S 150 6, 170 14 S 192 8, 200 4" fill="none" stroke="#8B5CF6" strokeWidth="2" />
          </svg>
        </div>
      </div>
    </div>
  )
}

function SlopPricing() {
  const plans: [string, string, string, boolean][] = [
    ["Starter", "$0", "Get started", false],
    ["Pro", "$29", "Upgrade now ✨", true],
    ["Enterprise", "Custom", "Contact sales", false],
  ]
  return (
    <div className="h-full overflow-hidden bg-gradient-to-b from-[#F5F3FF] to-white px-[0.8cqw] pt-[0.8cqw] font-sans text-[#0F0A2E]">
      <p className="text-center text-[0.95cqw] font-extrabold leading-[1.1] tracking-[-0.02em]">
        Simple, <span className={SLOP_TEXT}>transparent</span> pricing
      </p>
      <p className="mt-[0.2cqw] text-center text-[0.44cqw] text-[#6B7280]">No hidden fees. Cancel anytime. 🚀</p>
      <div className="mt-[0.8cqw] grid grid-cols-3 items-end gap-[0.45cqw]">
        {plans.map(([name, price, cta, hot]) => (
          <div
            key={name}
            className={`relative rounded-[0.6cqw] bg-white p-[0.5cqw] ${hot ? `${SLOP_SHADOW} outline outline-[0.12cqw] outline-[#A78BFA]` : "border border-[#EEF0F4]"}`}
          >
            {hot && (
              <span className={`absolute -top-[0.45cqw] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-[0.35cqw] py-[0.08cqw] text-[0.34cqw] font-semibold text-white ${SLOP_GRAD}`}>
                Most popular 🔥
              </span>
            )}
            <p className="text-[0.44cqw] font-semibold text-[#6B7280]">{name}</p>
            <p className="text-[0.95cqw] font-extrabold leading-[1.2]">
              {price}
              {price.startsWith("$") && <span className="text-[0.4cqw] font-medium text-[#9CA3AF]">/mo</span>}
            </p>
            <div className="mt-[0.25cqw] space-y-[0.12cqw] text-[0.36cqw] text-[#4B5563]">
              <p>✓ Unlimited projects</p>
              <p>✓ AI-powered insights</p>
              {hot && <p>✓ Priority support</p>}
            </div>
            <p
              className={`mt-[0.4cqw] rounded-full py-[0.18cqw] text-center text-[0.38cqw] font-semibold ${hot ? `text-white ${SLOP_GRAD}` : "bg-[#F3F4F6]"}`}
            >
              {cta}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

function SlopHabit() {
  const habits: [string, string, boolean][] = [
    ["💧", "Drink water", true],
    ["🧘", "Meditate", true],
    ["📚", "Read 10 pages", false],
  ]
  return (
    <div className="flex h-full justify-center overflow-hidden bg-[#EDE9FE] pt-[0.7cqw] font-sans text-[#0F0A2E]">
      <div className="w-[8.6cqw] rounded-t-[1cqw] bg-white px-[0.55cqw] pt-[0.6cqw] shadow-[0_0.3cqw_1.2cqw_rgba(124,58,237,0.22)]">
        <div className="flex items-center justify-between">
          <p className="text-[0.6cqw] font-bold">Hi, Sarah ✨</p>
          <span className={`h-[0.7cqw] w-[0.7cqw] rounded-full ${SLOP_GRAD}`} />
        </div>
        <div className={`mt-[0.45cqw] flex items-center justify-between rounded-[0.55cqw] p-[0.5cqw] text-white ${SLOP_GRAD}`}>
          <div>
            <p className="text-[0.4cqw] opacity-90">You’re on fire 🔥</p>
            <p className="text-[0.72cqw] font-extrabold leading-[1.1]">12-day streak</p>
          </div>
          <svg viewBox="0 0 36 36" className="h-[1.6cqw] w-[1.6cqw]">
            <circle cx="18" cy="18" r="14" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="4" />
            <circle cx="18" cy="18" r="14" fill="none" stroke="white" strokeWidth="4" strokeDasharray="66 88" strokeLinecap="round" transform="rotate(-90 18 18)" />
            <text x="18" y="21.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="white">75%</text>
          </svg>
        </div>
        <p className="mt-[0.5cqw] text-[0.44cqw] font-semibold">Today’s habits</p>
        <div className="mt-[0.25cqw] space-y-[0.25cqw]">
          {habits.map(([icon, label, done]) => (
            <div key={label} className="flex items-center gap-[0.3cqw] rounded-[0.4cqw] bg-[#F8F7FF] px-[0.35cqw] py-[0.25cqw]">
              <span className="text-[0.5cqw]">{icon}</span>
              <span className="flex-1 text-[0.42cqw]">{label}</span>
              <span
                className={`flex h-[0.5cqw] w-[0.5cqw] items-center justify-center rounded-full text-[0.32cqw] text-white ${done ? SLOP_GRAD : "border border-[#C4B5FD] bg-white"}`}
              >
                {done ? "✓" : ""}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const SLOP_SHOTS: [string, () => ReactNode][] = [
  ["landing page", SlopLanding],
  ["finance dashboard", SlopDashboard],
  ["pricing page", SlopPricing],
  ["habit tracker app", SlopHabit],
]

/** "Capability ≠ Expertise", also the picture under its build step "At least for now." */
function Capability() {
  return (
    <Canvas page="The overlap" zoom={false}>
      <Frame name="Capability ≠ Expertise" x={6} y={8} w={88} h={41}>
        <div className="flex h-full flex-col justify-between p-[3.4cqw]">
          <div className="self-start">
            <Selected size="Text · 2 lines">
              <Display size={7.6} className="leading-[1]">
                Capability
                <br />≠ Expertise
              </Display>
            </Selected>
          </div>
          <Text size={2.2} className="text-[#6B6B6B]">
            Execution is getting cheaper.
            <br />
            <span className="text-[#141414]">Judgment is not.</span>
          </Text>
        </div>
      </Frame>
    </Canvas>
  )
}

/** A quote from a real person, styled like a pinned comment on the canvas. */
function Quote({
  by,
  source,
  size = 1.6,
  children,
}: {
  by: string
  source: string
  size?: number
  children: ReactNode
}) {
  return (
    <figure className="rounded-[0.9cqw] rounded-bl-[0.2cqw] bg-white px-[1.4cqw] py-[1.1cqw] shadow-[0_0.2cqw_1.2cqw_rgba(0,0,0,0.14),0_0_0_0.06cqw_rgba(0,0,0,0.07)]">
      <blockquote
        className="font-display font-medium leading-[1.32] tracking-[-0.01em] text-[#141414]"
        style={{ fontSize: cq(size) }}
      >
        “{children}”
      </blockquote>
      <figcaption className="mt-[0.7cqw] font-sans text-[0.8cqw] leading-[1.4] text-[#6B6B6B]">
        <span className="font-semibold text-[#141414]">{by}</span> · {source}
      </figcaption>
    </figure>
  )
}

function PluggedIn() {
  // One AI, plugged into the tools Ryo actually connects it to.
  const tools: [string, string][] = [
    ["Figma", "draws the posters"],
    ["Browser", "clicks through the prototype"],
    ["Google Docs", "edits the doc"],
    ["Code repo", "writes the code"],
  ]
  const rows = tools.map((_, at) => 2.3 + at * 5.7)
  return (
    <div className="relative h-[21.4cqw] w-[56cqw]">
      <svg viewBox="0 0 56 21.4" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        {rows.map((to, at) => (
          <g key={at}>
            <path d={`M16 10.8 C24 10.8 24 ${to} 31.6 ${to}`} fill="none" stroke={C.select} strokeWidth="0.14" />
            <path d={`M31 ${to - 0.45} L31.7 ${to} L31 ${to + 0.45}`} fill="none" stroke={C.select} strokeWidth="0.14" />
          </g>
        ))}
        <circle cx="16" cy="10.8" r="0.32" fill="#fff" stroke={C.select} strokeWidth="0.14" />
      </svg>
      <span className="absolute left-0 top-[8.4cqw] flex h-[4.8cqw] w-[16cqw] flex-col justify-center rounded-[0.6cqw] bg-[#141414] px-[1.3cqw] text-white">
        <span className="font-display text-[1.6cqw] font-semibold leading-[1.1]">AI</span>
        <span className="font-sans text-[0.85cqw] text-white/60">Claude · Codex</span>
      </span>
      {tools.map(([name, verb], at) => (
        <span
          key={name}
          className="absolute left-[32cqw] flex h-[4.6cqw] w-[24cqw] flex-col justify-center rounded-[0.6cqw] border-[0.1cqw] border-[#141414] bg-white px-[1.2cqw]"
          style={{ top: cq(rows[at] - 2.3) }}
        >
          <span className="font-display text-[1.45cqw] font-semibold leading-[1.1]">{name}</span>
          <span className="font-sans text-[0.9cqw] text-[#6B6B6B]">{verb}</span>
        </span>
      ))}
    </div>
  )
}

function RangeDepth() {
  // AI widens what you can produce (range). The depth column is yours.
  return (
    <div className="relative h-[10cqw] w-[36cqw]">
      <Measure x={3} y={0.9} length={33} label="range" />
      <Measure x={1.2} y={2.6} length={7.4} vertical label="depth" />
      <div className="absolute left-[3cqw] top-[2.6cqw] flex h-[7.4cqw] w-[33cqw] bg-[repeating-linear-gradient(135deg,#F6F6F6_0_0.5cqw,#EAEAEA_0.5cqw_1cqw)] font-sans text-[0.85cqw]">
        <span className="flex w-[9.5cqw] items-end bg-[#141414] p-[0.7cqw] leading-[1.25] text-white">
          skill kamu
        </span>
        <span className="flex flex-1 items-end p-[0.7cqw] text-[#6B6B6B]">+ yang dibantu AI</span>
      </div>
    </div>
  )
}

function Variant({
  name,
  title,
  children,
  visual,
}: {
  name: string
  title: string
  children: ReactNode
  visual: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col bg-white p-[1.3cqw]">
      <p className="font-sans text-[0.75cqw] text-[#9747FF]">Outcome={name}</p>
      <div className="mt-[0.8cqw] flex h-[9cqw] items-center">{visual}</div>
      <Display size={1.85} className="mt-[0.9cqw] leading-[1.15]">
        {title}
      </Display>
      <Text size={1.12} className="mt-[0.5cqw] text-[#6B6B6B]">
        {children}
      </Text>
    </div>
  )
}

function Outcomes() {
  const seat = "size-[1.5cqw] rounded-[0.25cqw]"
  return (
    <div className="relative">
      <p className="absolute bottom-full left-0 mb-[0.35cqw] flex items-center gap-[0.35cqw] font-sans text-[0.76cqw] text-[#9747FF]">
        <svg viewBox="0 0 12 12" className="size-[0.75cqw]" aria-hidden="true">
          <path d="M6 1 11 6 6 11 1 6Z" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
        Our role
      </p>
      <div className="grid grid-cols-3 gap-[1.4cqw] rounded-[0.4cqw] border-[0.12cqw] border-dashed border-[#9747FF] bg-[#F7F2FF] p-[1.4cqw]">
        <Variant
          name="Different seats"
          title="Same roles, different seats."
          visual={
            <div className="flex items-center gap-[1.4cqw]">
              <div className="grid grid-cols-6 gap-[0.45cqw]">
                {Array.from({ length: 12 }, (_, at) => (
                  <span
                    key={at}
                    className={`${seat} ${
                      at % 3 === 0
                        ? "bg-[#141414]"
                        : at % 3 === 1
                          ? "bg-[#0D99FF]"
                          : "border-[0.1cqw] border-dashed border-[#B5B5B5]"
                    }`}
                  />
                ))}
              </div>
              <span className="font-sans text-[0.85cqw] leading-[1.3] text-[#6B6B6B]">
                Jevons:
                <br />
                cheaper → more built
              </span>
            </div>
          }
        >
          The roles stay, the seats change. Cheaper building means more gets built, so demand could even go up.
        </Variant>
        <Variant
          name="Product engineer"
          title="Roles merge into one."
          visual={
            <div className="relative h-[7.4cqw] w-[21cqw]">
              <svg viewBox="0 0 21 7.4" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
                {[1.5, 5.9].map((from) => (
                  <path key={from} d={`M8 ${from} C10.5 ${from} 10.5 3.7 12.6 3.7`} fill="none" stroke={C.select} strokeWidth="0.12" />
                ))}
                <path d="M12.1 3.3 L12.7 3.7 L12.1 4.1" fill="none" stroke={C.select} strokeWidth="0.12" />
              </svg>
              {[
                ["Designer", "top-0"],
                ["SWE", "top-[4.4cqw]"],
              ].map(([role, top]) => (
                <span
                  key={role}
                  className={`absolute left-0 ${top} flex h-[3cqw] w-[8cqw] items-center rounded-[0.4cqw] border-[0.1cqw] border-[#141414] px-[0.7cqw] font-display text-[1.05cqw]`}
                >
                  {role}
                </span>
              ))}
              <span className="absolute left-[12.8cqw] top-[2.2cqw] flex h-[3cqw] items-center whitespace-nowrap rounded-[0.4cqw] bg-[#141414] px-[0.7cqw] font-display text-[0.95cqw] text-white">
                Product engineer
              </span>
            </div>
          }
        >
          Designer and SWE become one role: the product engineer.
        </Variant>
        <Variant
          name="Not needed"
          title="The roles disappear."
          visual={
            <div className="w-full rounded-[0.4cqw] border-[0.08cqw] border-[#E3E3E3] py-[0.3cqw] font-sans text-[0.95cqw]">
              {[
                ["AI", true],
                ["SWE", false],
                ["Designer", false],
              ].map(([layer, visible]) => (
                <div
                  key={String(layer)}
                  className={`flex items-center justify-between px-[0.8cqw] py-[0.45cqw] ${visible ? "bg-[#E5F4FF]" : "text-[#A8A8A8]"}`}
                >
                  <span>{layer}</span>
                  <svg viewBox="0 0 24 24" className="size-[1cqw]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-label={visible ? "visible" : "hidden"}>
                    <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="2.6" />
                    {!visible && <path d="M4 20 20 4" />}
                  </svg>
                </div>
              ))}
            </div>
          }
        >
          Taste can be trained. So can judgment, domain knowledge and trade-offs. Then nobody needs us.
        </Variant>
      </div>
    </div>
  )
}

function Handoff() {
  // Two people + AI, each now reaching both design and implementation.
  const node =
    "absolute flex h-[3.4cqw] items-center rounded-[0.5cqw] px-[1.2cqw] font-display text-[1.7cqw]"
  return (
    <div className="relative h-[10.2cqw] w-[62cqw]">
      <svg viewBox="0 0 62 10.2" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        {[
          [1.7, 1.7],
          [1.7, 8.5],
          [8.5, 1.7],
          [8.5, 8.5],
        ].map(([from, to], at) => (
          <g key={at}>
            <path
              d={`M17.5 ${from} C29 ${from} 29 ${to} 40.5 ${to}`}
              fill="none"
              stroke={C.select}
              strokeWidth="0.14"
            />
            <circle cx="17.5" cy={from} r="0.32" fill="#fff" stroke={C.select} strokeWidth="0.14" />
            <path d={`M39.9 ${to - 0.45} L40.6 ${to} L39.9 ${to + 0.45}`} fill="none" stroke={C.select} strokeWidth="0.14" />
          </g>
        ))}
      </svg>
      <span className={`${node} left-0 top-0 w-[17.5cqw] border-[0.1cqw] border-[#141414]`}>Designer + AI</span>
      <span className={`${node} left-0 top-[6.8cqw] w-[17.5cqw] border-[0.1cqw] border-[#141414]`}>Engineer + AI</span>
      <span className={`${node} left-[40.8cqw] top-0 bg-[#141414] text-white`}>Design</span>
      <span className={`${node} left-[40.8cqw] top-[6.8cqw] bg-[#141414] text-white`}>Implementation</span>
    </div>
  )
}

function Console() {
  const row = "flex items-start gap-[0.6cqw] border-b px-[1cqw] py-[0.45cqw]"
  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-[#D0D0D0] bg-white font-sans text-[0.82cqw]">
      <div className="flex gap-[1.3cqw] border-b border-[#E3E3E3] bg-[#F3F3F3] px-[1cqw] py-[0.4cqw] text-[0.72cqw] text-[#5F6368]">
        <span>Elements</span>
        <span className="border-b-[0.12cqw] border-[#1A73E8] text-[#1F1F1F]">Console</span>
        <span>Sources</span>
        <span>Network</span>
      </div>
      <div className="font-mono text-[0.8cqw]">
        <div className={`${row} border-[#F9D6D5] bg-[#FCEBEB] text-[#C5221F]`}>
          <span>✕</span>
          <span className="flex-1">
            Uncaught TypeError: Cannot read properties of undefined (reading 'map')
            <br />
            <span className="text-[#9A6A6A]">&nbsp;&nbsp;at Beranda (App.tsx:42:17)</span>
          </span>
          <span className="rounded-full bg-[#C5221F] px-[0.45cqw] text-[0.65cqw] text-white">37</span>
        </div>
        <div className={`${row} border-[#F9D6D5] bg-[#FCEBEB] text-[#C5221F]`}>
          <span>✕</span>
          <span className="flex-1">GET /api/transactions 401 (Unauthorized)</span>
        </div>
        <div className={`${row} border-[#F9D6D5] bg-[#FCEBEB] text-[#C5221F]`}>
          <span>✕</span>
          <span className="flex-1">Failed to compile: ./lib/auth.ts — Module not found</span>
        </div>
        <div className={`${row} border-[#F6E3A8] bg-[#FEF7E0] text-[#7A5D00]`}>
          <span>▲</span>
          <span className="flex-1">[Violation] 'click' handler took 1840ms</span>
        </div>
        <div className={`${row} border-[#F6E3A8] bg-[#FEF7E0] text-[#7A5D00]`}>
          <span>▲</span>
          <span className="flex-1">&lt;Riwayat&gt; re-rendered 1,204 times</span>
        </div>
      </div>
    </div>
  )
}

function Petuah({ preview }: { preview: boolean }) {
  const [checked, setChecked] = useState(false)
  const Toast = preview ? "div" : "button"
  return (
    <Canvas page="Petuah Gen Z™" zoom={false}>
      <Frame name="Petuah Gen Z™" x={6} y={8} w={88} h={41}>
        <At x={4} y={3}>
          <p className="font-sans text-[1cqw] text-[#8A8A8A]">Petuah Gen Z™ · berlaku buat designer dan engineer</p>
          <Display size={5.2} className="mt-[0.7cqw] leading-[1.03]">
            Nyebrang role boleh.
            <br />
            Cosplay jadi expert jangan.
          </Display>
        </At>
        <div className="absolute left-[4cqw] right-[4cqw] top-[19.8cqw] h-[0.08cqw] bg-[#E3E3E3]" />
        <At x={4} y={22.2} w={38}>
          <RangeDepth />
          <Text size={1.75} className="mt-[1.2cqw] leading-[1.28]">
            AI buat nambah range,
            <br />
            <span className="text-[#8A8A8A]">bukan buat nge-fake depth.</span>
          </Text>
        </At>
        <At x={47} y={22.2} w={37}>
          <Text size={1.75} className="leading-[1.28]">
            Kalau AI bilang “Done”, cek lagi.
          </Text>
          <Toast
            {...(preview
              ? {}
              : {
                  onClick: () => setChecked((value) => !value),
                  "aria-pressed": checked,
                  "data-slide-interaction": true,
                })}
            className="mt-[1cqw] flex w-full items-center justify-between rounded-[0.6cqw] bg-[#1E1E1E] px-[1.2cqw] py-[0.85cqw] text-left font-sans text-[1.1cqw] text-white shadow-[0_0.3cqw_1cqw_rgba(0,0,0,0.2)]"
          >
            {checked ? (
              <span className="font-mono text-[0.95cqw]">
                generated <span style={{ color: ok }}>✓</span>
                {"  "}tested <span style={{ color: err }}>✕</span>
                {"  "}reviewed <span style={{ color: err }}>✕</span>
              </span>
            ) : (
              <span>
                <span style={{ color: ok }}>✓</span> Done! All tasks completed.
              </span>
            )}
            <span className="text-[0.9cqw] text-[#8AB4F8]">{checked ? "Hide" : "Check"}</span>
          </Toast>
          <div className="mt-[1.5cqw]">
            <Quote size={1.5} by="Greg Brockman" source="OpenAI co-founder · X, 16 Feb 2026">
              Taste is a new core skill.
            </Quote>
          </div>
        </At>
      </Frame>
      <Cursor x={89.2} y={35.2} name="AI" color={C.ai} />
    </Canvas>
  )
}

/* ----------------------------------------------------------- frame */

export function SlideFrame({
  index,
  images,
  preview = false,
}: {
  index: number
  images: (string | null)[]
  preview?: boolean
}) {
  // Live text fixes: swap exact strings in the rendered slide, and keep them swapped
  // when React re-renders (interactive slides) or the fixes change.
  const root = useRef<HTMLDivElement>(null)
  const overrides = useOverrideState()
  const id = slides[index]?.id ?? ""
  const map = useMemo(() => textMap(overrides, id), [overrides, id])
  // Edit canvas: moves, text, fonts… on the slide's own elements (see canvas.ts).
  const canvas = useCanvasDoc(id)
  const touched = useRef<Touched>(new Map())
  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    const options = { childList: true, subtree: true, characterData: true }
    const observer = new MutationObserver(() => run())
    const run = () => {
      observer.disconnect()
      applyTexts(element, map)
      applyNodeEdits(element, canvas.nodes, touched.current)
      observer.observe(element, options)
    }
    run()
    return () => observer.disconnect()
  }, [map, index, canvas])

  return (
    <div className="relative aspect-video w-full overflow-hidden bg-[#E5E5E5] @container" data-slide-frame={preview ? undefined : id}>
      <div
        ref={root}
        data-slide-root={preview ? undefined : id}
        data-canvas-source={id}
        className={`absolute inset-0 ${preview || slides[index]?.build ? "" : "slide-enter"}`}
        key={index}
      >
        <SlideContent index={index} images={images} preview={preview} />
      </div>
      <CanvasLayers
        key={`layers-${index}`}
        slide={id}
        animate={!preview}
        renderSource={(from) => {
          const at = slides.findIndex((item) => item.id === from)
          return at >= 0 ? <SlideContent index={at} images={images} preview /> : null
        }}
      />
    </div>
  )
}

/* ----------------------------------------------------------- added slides */

/** An added slide, drawn with the deck's own canvas, frame and type. With a photo, text keeps the left half. */
export function CustomSlideView({
  slide,
  chapter,
  image = null,
}: {
  slide: Pick<CustomSlide, "layout" | "kicker" | "title" | "body">
  chapter: string
  image?: string | null
}) {
  const lines = slide.body
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
  const title = slide.title.trim() || "Untitled slide"
  const width = image ? 42 : 80
  return (
    <Canvas page={chapter} zoom={false}>
      <Frame name={title} x={6} y={8} w={88} h={41}>
        {slide.layout === "statement" ? (
          <>
            {slide.kicker && (
              <At x={4} y={3.4} w={width}>
                <Text size={1.45} className="text-[#6B6B6B]">
                  {slide.kicker}
                </Text>
              </At>
            )}
            <At x={4} y={slide.kicker ? 9 : 5} w={image ? 42 : 76}>
              <Display size={image ? (title.length > 36 ? 3.9 : 5.2) : title.length > 60 ? 4.4 : 5.6}>{title}</Display>
            </At>
            {lines.length > 0 && (
              <At x={4} y={33.5} w={image ? 42 : 70}>
                <Text size={1.45} className="text-[#6B6B6B]">
                  {lines.join(" ")}
                </Text>
              </At>
            )}
          </>
        ) : (
          <>
            <At x={4} y={3.2} w={width}>
              {slide.kicker && (
                <Text size={1.45} className="text-[#6B6B6B]">
                  {slide.kicker}
                </Text>
              )}
              <Display size={title.length > (image ? 30 : 48) ? 3.2 : 3.9} className="mt-[0.5cqw]">
                {title}
              </Display>
            </At>
            <At x={4} y={slide.kicker ? 15 : 12.5} w={width}>
              <ol className={`grid gap-x-[3cqw] gap-y-[1.4cqw] ${lines.length > 3 && !image ? "grid-cols-2" : "grid-cols-1"}`}>
                {lines.slice(0, 6).map((line, at) => (
                  <li key={at} className="flex gap-[1.4cqw] border-t-[0.08cqw] border-[#E5E5E5] pt-[1.1cqw]">
                    <span className="pt-[0.3cqw] font-mono text-[1cqw] tabular-nums text-[#A3A3A3]">
                      {String(at + 1).padStart(2, "0")}
                    </span>
                    <Text size={lines.length > 3 ? 1.5 : 1.7}>{line}</Text>
                  </li>
                ))}
              </ol>
            </At>
          </>
        )}
        {image && (
          // A soft tile; multiply lets cut-out portraits (white background) sit on it instead of floating.
          <div className="absolute overflow-hidden rounded-[0.3cqw] bg-[#EDEDED]" style={{ left: cq(50), top: cq(3.4), width: cq(34), height: cq(34) }}>
            <img src={image} alt="" className="size-full object-cover mix-blend-multiply" draggable={false} />
          </div>
        )}
      </Frame>
    </Canvas>
  )
}

/** Photos bundled with the artifact preview (it cannot reach the API). */
const bundledImages: Record<string, string> = {}
export function setBundledImages(images: Record<string, string>) {
  Object.assign(bundledImages, images)
}

/** Where an added slide's photo is served (the version keeps caches honest). */
export const slideImageUrl = (slide: Pick<CustomSlide, "id" | "image_at">) =>
  bundledImages[slide.id] ?? (slide.image_at ? `${REVIEW_API}/slides/${slide.id}/image?v=${encodeURIComponent(slide.image_at)}` : null)

/** A slide-sized box for previews outside SlideFrame (the slide editor). */
export function SlideBox({ children }: { children: ReactNode }) {
  return <div className="relative aspect-video w-full overflow-hidden bg-[#E5E5E5] @container">{children}</div>
}
