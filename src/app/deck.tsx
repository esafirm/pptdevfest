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
  CodeLines,
  Cursor,
  Editor,
  Frame,
  Measure,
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

/** The talk as written in this file. Added slides are merged in below. */
const baseSlides: Slide[] = [
  {
    id: "cover",
    title: "Vibe Product Engineering",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Opening",
    note: "Ryo + Esa. The same title lives in two tools: a frame in Ryo's design file and a component in Esa's editor. That is the whole talk in one picture. Why \"vibe\": it comes from vibe coding, Andrej Karpathy's name (Feb 2025) for building by describing what you want, letting AI write it, and judging what comes back. We tried that on the whole product, design and code, not just the code. Hence vibe PRODUCT engineering. Set the tone: this is an experiment, not a prediction.",
  },
  {
    id: "two-people",
    title: "Two people. Two jobs.",
    kind: "split",
    speaker: "Ryo + Esa",
    chapter: "Opening",
    note: "Introduce yourselves. Left is where Ryo lives, right is where Esa lives. Let the two tools do the talking: 2px redlines on one side, 'it's a feature' on the other. Both worlds are competent; neither is the punchline.",
  },
  {
    id: "then-ai",
    title: "Then AI happened.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Opening",
    note: "The old handoff was a straight line. Now both of us + AI can reach design and implementation, so the lines cross. The roles are starting to overlap. So… what now?",
  },
  {
    id: "feeling",
    title: "I start with the feeling.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "Ryo takes over. Point at the three versions: design is a series of decisions, and the feeling comes first. Users, interaction, hierarchy and taste are the instincts designers bring to the experiment.",
  },
  {
    id: "starting-advantage",
    title: "Our starting advantage",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "The slide is its own example: hierarchy, spacing, redlines. Users, interaction, visual hierarchy, product experience — and taste, which is not just making things pretty, and cannot be exported.",
  },
  {
    id: "build-button",
    title: "AI gave me a suspicious new button.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "Handing over a prototype was always designer work. What changed: with the Build button a designer can ship the product itself, generate code, connect APIs, add real logic, and turn into a product builder, more than a designer. But not with automatic system knowledge.",
  },
  {
    id: "mcp",
    title: "Then it plugged into everything.",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "AI is not stuck in one chat anymore. It works inside the tools I already use: Figma, the browser, Google Docs, the code repo. Example: I made Riung Connect's WFC posters straight into Figma this way. How it connects (MCP) is an implementation detail; only mention it if someone asks. More reach, but not automatically more understanding, which is the next slide.",
  },
  {
    id: "working-code",
    title: "Working code ≠ system understanding",
    kind: "canvas",
    speaker: "Ryo",
    chapter: "Designer POV",
    note: "The prototype works, until the console starts speaking in tongues. Or until it gets slow and nobody knows why: performance is niche engineering knowledge (re-renders, long tasks, N+1 queries) that a vibe product engineer most likely doesn't know to look for. Generating working code is not the same as understanding the system behind it.",
  },
  {
    id: "hello-designer",
    title: "Hello, designer.",
    kind: "editor",
    speaker: "Esa",
    chapter: "Engineer POV",
    note: "Esa takes over. Same story, different tool. Architecture, constraints, systems and implementation are the engineer's instincts. Objective: make things actually work.",
  },
  {
    id: "access-to-design",
    title: "AI gave me access to design.",
    kind: "editor",
    speaker: "Esa",
    chapter: "Engineer POV",
    note: "Before: 'I need a design', and I was blocked. Now I just prompt. Read the prompts out loud: each one is vaguer than the last, and the AI says done every time. That's the joke and the point: AI gave me access to design (UI exploration, visual direction, rapid prototypes, alternatives), not design judgment. Last line: the designer is still a peer dependency.",
  },
  {
    id: "i-have-something",
    title: "Now: “I have something.”",
    kind: "editor",
    speaker: "Esa",
    chapter: "Engineer POV",
    note: "I have something. Designer, please tell me why this is terrible. The result is surprisingly decent, but evaluating it is another skill.",
  },
  {
    id: "the-problem",
    title: "The problem?",
    kind: "editor",
    speaker: "Esa",
    chapter: "Engineer POV",
    note: "Say it plainly: I can generate a design, but I can't tell you if it's a good one. Being able to make it is not the same as understanding it. Same wall as Ryo's, different discipline. Do not rank the disciplines.",
  },
  {
    id: "experiment",
    title: "So we tried something.",
    kind: "split",
    speaker: "Ryo + Esa",
    chapter: "The experiment",
    note: "The brief: a tiny product tracker, ideas, in progress, shipped. Simple on purpose, so the difference is the people, not the app. Same starting point for both: an empty frame and an empty file. No finished design, no implementation.",
  },
  {
    id: "outputs",
    title: "The outputs",
    kind: "split",
    speaker: "Ryo + Esa",
    chapter: "The experiment",
    note: "Show the real outputs side by side. Do not judge or rank either output. The quote is where the talk's name comes from: Karpathy coined 'vibe coding' on X (2 Feb 2025) — we tried the same thing from both sides. Before the talk: upload both screenshots here (they stay in this browser), or put ryo.png and esa.png in src/imports/outputs/ so they ship with the build.",
  },
  {
    id: "both-hit-a-wall",
    title: "And both hit the same wall.",
    kind: "split",
    speaker: "Ryo + Esa",
    chapter: "The experiment",
    note: "AI filled the knowledge gaps and both of us produced something real. Errors are not the wall: Ryo pasted the terminal errors back to the agent and it fixed them. The wall was judgment. Ryo couldn't tell if the fix was the right one (safe? will it scale?), Esa couldn't tell which design was right. Same wall, both sides.",
  },
  {
    id: "capability",
    title: "Capability ≠ Expertise",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "The overlap",
    note: "Capability is not expertise. Capability: I can make it. Expertise: I know whether it's right. Execution is getting cheaper: producing screens, code and copy now takes minutes and almost no money, because AI does most of the typing. Judgment is not: deciding what to build, which option is right, what to cut, whether it's safe or feels right still costs years of experience, and AI can't hand that to you. The cheaper execution gets, the more the judgment is what people pay for.",
  },
  {
    id: "expertise-matter",
    title: "Does expertise even matter?",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "The debate",
    note: "The main debate, not a lecture. We just said expertise is what judges the output. So: does it even matter? If users don't notice, is it really a problem? Ask the room for a quick show of hands: does it matter if nobody notices? Then ask them to think of apps that are technically or visually imperfect but still useful.",
  },
  {
    id: "perf-critique",
    title: "Your app has performance issues.",
    kind: "editor",
    speaker: "Ryo + Esa",
    chapter: "The debate",
    note: "Esa critiques Ryo's app, only if the demo really shows it (jank, slow loading, a wasteful render). The code is illustrative: votes are counted again for every café on every render. Esa: 'Ada dropped frames, performance issue.' Ryo: 'Tapi user bisa voting, kan? Emang mereka notice?' Swap in the real trace from Ryo's demo if you have one; don't claim measured numbers otherwise.",
  },
  {
    id: "slop-critique",
    title: "Your design looks like AI slop.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "The debate",
    note: "Ryo critiques Esa's design, only if the output really looks like it: generic cards, gradients, emoji icons, two primary buttons, an AI-template look. Ryo: 'Ini desainnya AI banget, nggak punya identity.' Esa: 'Tapi orang paham cara pakainya, kan? Emang mereka peduli?' Same move as the last slide, other direction.",
  },
  {
    id: "user-or-ego",
    title: "Are we solving the user's problem or our professional ego?",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "The debate",
    note: "Sometimes a problem bothers experts because they can see it, not because it changes the outcome. The uncomfortable question: are we optimizing for what users need, or for our own professional standards? Both of us are guilty.",
  },
  {
    id: "worth-solving",
    title: "Not every problem is worth solving.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "The debate",
    note: "Don't argue 'users don't care, so quality doesn't matter.' Argue 'quality has many dimensions, and the trade-offs need judgment.' Some problems are low priority; others are invisible but consequential. Not noticed is not the same as no impact: performance on low-end phones affects retention, and accessibility, security and trust matter before people can explain why. Weigh evidence, context, severity and the cost of fixing.",
  },
  {
    id: "expertise-tool",
    title: "Expertise is not the goal. It's a tool.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "What matters",
    note: "Resolve the tension. The goal isn't the most beautiful screen or the most optimized implementation. It's a valuable, responsible product. Expertise is how we get there, not the finish line.",
  },
  {
    id: "what-matters",
    title: "Knowing what matters might be the real expertise.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "What matters",
    note: "Four things: what to improve, what to leave as it is, which risks you can't ignore, and how to balance quality with speed. Central line, say it slowly: you don't need to be an expert to start building, but you still need judgment to know what matters.",
  },
  {
    id: "thirty-percent",
    title: "What makes the 20% valuable?",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "What matters",
    note: "Pareto's 80:20: if AI lets everyone do 80% of another role, what makes the remaining 20% valuable? A hypothetical, not a statistic. Kent Beck (creator of Extreme Programming) said it in April 2023 after trying ChatGPT: 90% of his skills dropped to $0, the remaining 10% got 1000x more leverage. Taste, judgment, experience, domain knowledge, trade-offs, and knowing when something is wrong.",
  },
  {
    id: "petuah",
    title: "Petuah Gen Z™",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Petuah Gen Z™",
    note: "Three petuah: crossing roles is fine; cosplaying expertise is not. AI extends your range (width), it can't fake your depth (height) — point at the two redlines. When AI says Done, check again: click the toast to show generated vs tested vs reviewed (illustrative, not a real test runner). Close with Greg Brockman: taste is a new core skill (X, 16 Feb 2026).",
  },
  {
    id: "outcomes",
    title: "Possible outcomes for designers and SWEs",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Closing",
    note: "Three ways this could go, none of them a prediction. One: the roles stay, but the seats change. Jevons paradox: when something gets cheaper to make, we end up making more of it (Jevons saw it with coal in 1865: more efficient engines, more coal burned). Cheaper building means more products get built, so demand for designers and engineers could even go up, in different seats. Two: designer and SWE merge into one role, the product engineer. Three: the roles disappear, because taste can be trained, and so can judgment, experience, domain knowledge, trade-offs, and knowing when something is wrong. Do not pick one here; the next slide is the answer: we don't know either.",
  },
  {
    id: "interesting-part",
    title: "Maybe that's the interesting part.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Closing",
    note: "What happens to our roles? We do not really know. Three cursors in one file: less Designer vs Engineer, more Designer + Engineer + AI.",
  },
  {
    id: "thank-you",
    title: "Thank you.",
    kind: "canvas",
    speaker: "Ryo + Esa",
    chapter: "Closing",
    note: "Pamit. Mau ke Kopdes dulu. Thank the audience and open the conversation — the terminal is waiting for questions.",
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
 * Each added slide goes right after the slide it was added after (oldest first, so a
 * slide added later sits closer to its anchor), in that slide's chapter. One whose
 * anchor is gone goes at the end.
 */
function mergeSlides(added: CustomSlide[]) {
  const list = [...baseSlides]
  const pending = [...added].sort((a, b) => a.created_at.localeCompare(b.created_at))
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

function DesignerMock() {
  return (
    <div className="flex h-full flex-col bg-[#FBFAF8] font-sans text-[#141414]">
      <div className="flex h-[2.2cqw] items-center justify-between border-b border-[#ECEAE5] px-[1.2cqw] text-[0.62cqw] text-[#8A8A8A]">
        <span className="font-display text-[0.85cqw] font-semibold text-[#141414]">Little things</span>
        <span>Overview · Projects · Activity</span>
      </div>
      <div className="flex-1 p-[1.6cqw]">
        <p className="text-[0.6cqw] text-[#8A8A8A]">Your workspace</p>
        <p className="mt-[0.3cqw] font-display text-[1.9cqw] font-semibold tracking-[-0.03em]">
          Make room for good work.
        </p>
        <div className="mt-[1.2cqw] grid grid-cols-3 gap-[0.7cqw]">
          {[
            ["Ideas", "08"],
            ["In progress", "03"],
            ["Shipped", "12"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-[0.4cqw] bg-white p-[0.9cqw] shadow-[0_0_0_0.05cqw_#ECEAE5]">
              <p className="text-[0.6cqw] text-[#8A8A8A]">{label}</p>
              <p className="mt-[0.3cqw] font-display text-[1.8cqw] font-semibold">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-[1.2cqw] flex items-center justify-between border-t border-[#ECEAE5] pt-[0.9cqw]">
          <span className="text-[0.75cqw]">Your next good idea</span>
          <span className="rounded-full bg-[#141414] px-[0.9cqw] py-[0.4cqw] text-[0.62cqw] text-white">
            Let’s build it
          </span>
        </div>
      </div>
    </div>
  )
}

function EngineerMock() {
  // Esa + AI's output: it works and looks fine at a glance, but anyone who does
  // design reads it as AI-generated (purple gradients, emoji icons, two primaries).
  const stats: [string, string, string, string][] = [
    ["💡", "Ideas", "08", "+12%"],
    ["🚀", "In progress", "03", "+5%"],
    ["✅", "Shipped", "12", "+23%"],
  ]
  return (
    <div className="h-full overflow-hidden bg-[#F5F3FF] font-sans text-[#1E1B4B]">
      <div className="flex items-center justify-between bg-gradient-to-r from-[#7C3AED] to-[#4F46E5] px-[1.2cqw] py-[0.7cqw] text-white">
        <strong className="text-[1cqw]">✨ ProductPulse</strong>
        <span className="flex gap-[0.9cqw] text-[0.65cqw] opacity-90">
          <span>Dashboard</span>
          <span>Analytics</span>
          <span>Settings</span>
        </span>
      </div>
      <div className="p-[1.1cqw]">
        <p className="bg-gradient-to-r from-[#7C3AED] to-[#DB2777] bg-clip-text text-[1.45cqw] font-bold leading-[1.2] text-transparent">
          Welcome back, Esa! 👋
        </p>
        <p className="text-[0.7cqw] text-[#6B7280]">Here’s what’s happening with your products today.</p>
        <div className="mt-[0.8cqw] grid grid-cols-3 gap-[0.7cqw]">
          {stats.map(([icon, label, value, delta]) => (
            <div key={label} className="rounded-[0.8cqw] bg-white p-[0.7cqw] shadow-[0_0.3cqw_1cqw_rgba(124,58,237,0.15)]">
              <div className="flex items-center justify-between">
                <span className="flex size-[1.6cqw] items-center justify-center rounded-[0.5cqw] bg-gradient-to-br from-[#EDE9FE] to-[#E0E7FF] text-[0.85cqw]">
                  {icon}
                </span>
                <span className="rounded-full bg-[#DCFCE7] px-[0.4cqw] text-[0.55cqw] font-semibold text-[#15803D]">{delta}</span>
              </div>
              <p className="mt-[0.4cqw] text-[0.6cqw] text-[#6B7280]">{label}</p>
              <p className="text-[1.45cqw] font-bold leading-[1.15]">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-[0.8cqw] flex gap-[0.5cqw]">
          <span className="rounded-full bg-gradient-to-r from-[#7C3AED] to-[#4F46E5] px-[0.9cqw] py-[0.4cqw] text-[0.65cqw] font-semibold text-white">
            Get Started →
          </span>
          <span className="rounded-full bg-gradient-to-r from-[#DB2777] to-[#7C3AED] px-[0.9cqw] py-[0.4cqw] text-[0.65cqw] font-semibold text-white">
            Unlock Insights ✨
          </span>
        </div>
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

const editorStatus = (right: string) => ({ left: "main", right })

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
  children,
}: {
  name: string
  color: string
  dark?: boolean
  reply?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={`rounded-[0.6cqw] border-[0.08cqw] p-[1cqw] font-sans ${reply ? "ml-[2.4cqw]" : ""} ${
        dark ? "border-white/10 bg-[#252526] text-[#E6E6E6]" : "border-[#E2E2E2] bg-white text-[#141414] shadow-[0_0.15cqw_0.8cqw_rgba(0,0,0,0.08)]"
      }`}
    >
      <p className="flex items-center gap-[0.6cqw] text-[0.9cqw]">
        <span className="flex size-[1.5cqw] items-center justify-center rounded-full text-[0.75cqw] font-semibold text-white" style={{ background: color }}>
          {name[0]}
        </span>
        <span className="font-semibold">{name}</span>
        <span className={dark ? "text-[#8A8A8A]" : "text-[#9A9A9A]"}>{reply ? "replied" : "commented"}</span>
      </p>
      <p className="mt-[0.6cqw] text-[1.3cqw] leading-[1.35]">{children}</p>
    </div>
  )
}

/** "Not every problem is worth solving": what users notice × how much it matters. */
function Triage() {
  const quadrants: { title: string; hint: string; notes: string[]; tone: string; x: number; y: number }[] = [
    { title: "Fix now", hint: "they notice · it matters", notes: ["Can’t find where to vote", "Result is wrong"], tone: "#FFD9D9", x: 50, y: 8.4 },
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
          <Window dark title="cover.tsx" x={55} y={28} w={39} h={17}>
            <div className="pt-[1.1cqw]">
              <CodeLines
                size={1.2}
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

    case "two-people":
      return (
        <>
          <Canvas page="Ryo · Designer" toolbar={false} zoom={false} style={{ right: "50%" }}>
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
          <Editor
            tabs={["esa.ts"]}
            crumbs="talk/esa.ts"
            activity={false}
            status={editorStatus("Esa · Engineer")}
            panel={
              <Terminal
                size={1.1}
                lines={[
                  <Prompt>npm run dev</Prompt>,
                  <span style={{ color: ok }}>✓ works on my machine</span>,
                ]}
              />
            }
            panelHeight={9}
            style={{ left: "50%" }}
          >
            <div className="pt-[2cqw]">
              <CodeLines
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
          </Editor>
        </>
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
          <Cursor x={74} y={19} name="Ryo" color={C.ryo} chat="Hi. I usually live here." />
        </Canvas>
      )

    case "starting-advantage":
      return (
        <Canvas page="Designer POV · Ryo">
          <Frame name="Our starting advantage" x={6} y={8} w={88} h={41}>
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
                <span className="px-[3cqw] py-[1cqw] text-[4.4cqw] font-semibold leading-none tracking-[-0.03em]">
                  Build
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
            <At x={52} y={10}>
              <p className="font-sans text-[1cqw] text-[#8A8A8A]">Before</p>
              <Text size={2.4} className="mt-[0.3cqw] text-[#8A8A8A]">
                “Here’s the prototype.”
              </Text>
              <p className="mt-[2.4cqw] font-sans text-[1cqw] text-[#8A8A8A]">Now</p>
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
                <DesignerMock />
              </div>
              <Console />
            </div>
          </Window>
          <Cursor x={84} y={33} name="Ryo" color={C.ryo} chat="…what?" />
        </Canvas>
      )

    case "hello-designer":
      return (
        <Editor
          tabs={["esa.ts", "README.md"]}
          crumbs="talk/engineer-pov/esa.ts"
          status={editorStatus("Esa · Engineer POV   Ln 2, Col 31   TypeScript")}
          panel={
            <Terminal
              size={1.25}
              lines={[<Prompt>npx tsx esa.ts</Prompt>, "Hello, designer."]}
            />
          }
          panelHeight={9.5}
        >
          <div className="pt-[2cqw]">
            <CodeLines
              size={2.15}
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
        </Editor>
      )

    case "access-to-design":
      return (
        <Editor
          tabs={["Dashboard.tsx"]}
          crumbs="esa/src/Dashboard.tsx"
          status={editorStatus("Esa · Engineer POV   agent")}
          panel={
            <Terminal
              size={1.3}
              lines={[
                <Prompt cwd="~/esa">agent "make me a dashboard UI"</Prompt>,
                <span style={{ color: ok }}>✓ Dashboard.tsx created</span>,
                <Prompt cwd="~/esa">agent "make it look like a designer made it"</Prompt>,
                <span style={{ color: ok }}>✓ added gradients</span>,
                <Prompt cwd="~/esa">agent "a good designer"</Prompt>,
                <span style={{ color: ok }}>✓ added more gradients ✨</span>,
                <Prompt cwd="~/esa">agent "clean. modern. minimal. but make it pop"</Prompt>,
                <span style={{ color: ok }}>✓ done. it pops, minimally 🎉</span>,
                <span style={{ color: warn }}>⚠ peer designer@"*" is still required</span>,
              ]}
            />
          }
          panelHeight={29}
        >
          <div className="px-[3.4cqw] pt-[2.2cqw] font-mono">
            <p className="text-[1.3cqw] text-[#569CD6]"># Engineer POV</p>
            <p className="mt-[0.9cqw] font-display text-[4.4cqw] font-semibold leading-[1.06] tracking-[-0.03em] text-white">
              AI gave me access to design.
            </p>
          </div>
        </Editor>
      )

    case "i-have-something":
      return (
        <>
          <Editor
            tabs={["Dashboard.tsx"]}
            crumbs="esa/src/Dashboard.tsx"
            status={editorStatus("Esa · Engineer POV   localhost:5173")}
          >
            <div className="pt-[1.8cqw]">
              <CodeLines
                size={1.9}
                current={1}
                lines={[
                  "// Now: “I have something.”",
                  "// Designer, please tell me why this is terrible.",
                  "",
                  "export default function Dashboard() {",
                  '  return <Layout buttons="blue" />',
                  "}",
                ]}
              />
            </div>
          </Editor>
          <Window url="localhost:5173" x={37} y={25} w={57} h={27.5}>
            <EngineerMock />
          </Window>
        </>
      )

    case "the-problem":
      return (
        <Editor
          tabs={["the-problem.md"]}
          crumbs="esa/notes/the-problem.md"
          status={editorStatus("Esa · Engineer POV")}
        >
          <div className="px-[3.4cqw] pt-[3.2cqw] font-mono">
            <p className="text-[1.6cqw] text-[#569CD6]"># The problem?</p>
            <p className="mt-[3cqw] font-display text-[4.6cqw] font-semibold leading-[1.08] tracking-[-0.03em] text-white">
              I can generate a design.
            </p>
            <p className="font-display text-[4.6cqw] font-semibold leading-[1.08] tracking-[-0.03em] text-[#8A8A8A]">
              I can’t tell you if it’s good.
            </p>
            <p className="mt-[3.4cqw] text-[1.5cqw] text-[#6A9955]">// making it ≠ understanding it. Same wall as Ryo’s.</p>
          </div>
        </Editor>
      )

    case "experiment":
      return (
        <>
          <Canvas page="Experiment · Ryo" toolbar={false} zoom={false} style={{ right: "50%" }}>
            <Frame name="Product tracker" x={4} y={8} w={42} h={22} selected size="1440 × 1024">
              <div className="flex h-full items-center justify-center font-sans text-[1cqw] text-[#B5B5B5]">
                No finished design
              </div>
            </Frame>
          </Canvas>
          <Editor
            tabs={["untitled.tsx"]}
            activity={false}
            status={editorStatus("Esa   Ln 3, Col 1")}
            style={{ left: "50%" }}
          >
            <div className="pt-[1.4cqw]">
              <CodeLines
                size={1.5}
                current={3}
                lines={[
                  { text: "// brief: a tiny product tracker", tone: "dim" },
                  { text: "// ideas → in progress → shipped", tone: "dim" },
                  { text: "", caret: true },
                ]}
              />
            </div>
          </Editor>
          <Across y={34.4} size={6} sub="Same brief: a tiny product tracker. Same empty start.">
            So we tried
            <br />
            something.
          </Across>
        </>
      )

    case "outputs":
      return (
        <>
          <Canvas page="Experiment · Ryo" toolbar={false} zoom={false} style={{ right: "50%" }}>
            <Frame name="Ryo + AI — output" x={4} y={8} w={42} h={29}>
              {images[0] ? (
                <img
                  src={images[0]}
                  alt="Ryo's AI-assisted product output"
                  className="h-full w-full object-cover object-left-top"
                />
              ) : (
                <DesignerMock />
              )}
            </Frame>
          </Canvas>
          <Editor tabs={["esa-ai-output"]} activity={false} status={editorStatus("Esa + AI")} style={{ left: "50%" }}>
            <span />
          </Editor>
          <Window url="localhost:5173" x={54} y={8} w={42} h={29}>
            {images[1] ? (
              <img
                src={images[1]}
                alt="Esa's AI-assisted product output"
                className="h-full w-full object-cover object-left-top"
              />
            ) : (
              <EngineerMock />
            )}
          </Window>
          <Across y={42.2} size={3} sub="The experiment">
            Same brief. Two real attempts.
          </Across>
          <At x={54} y={40.4} w={42}>
            <Quote size={1.2} by="Andrej Karpathy" source="X, 2 Feb 2025 — the post that named “vibe coding”">
              There’s a new kind of coding I call ‘vibe coding’, where you fully give in to the vibes,
              embrace exponentials, and forget that the code even exists.
            </Quote>
          </At>
        </>
      )

    case "both-hit-a-wall":
      return (
        <>
          <Canvas page="Experiment · Ryo" toolbar={false} zoom={false} style={{ right: "50%" }}>
            <Frame name="Ryo + AI" x={4} y={8} w={42} h={27}>
              <div className="flex h-full flex-col justify-between p-[1.8cqw]">
                <div className="rounded-[0.5cqw] bg-[#181818] p-[1.2cqw]">
                  <Terminal
                    size={1.1}
                    lines={[
                      <Prompt cwd="~/ryo">npm run dev</Prompt>,
                      <span style={{ color: err }}>✕ connect ECONNREFUSED 127.0.0.1:5432</span>,
                      <span style={{ color: err }}>✕ 401 Unauthorized /api/projects</span>,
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
          <Editor tabs={["review"]} activity={false} status={editorStatus("Esa + AI")} style={{ left: "50%" }}>
            <span />
          </Editor>
          <Window title="Design review — Dashboard" x={54} y={8} w={42} h={27}>
            <div className="relative h-full">
              <div className="h-[72%] overflow-hidden">
                <EngineerMock />
              </div>
              <div className="flex h-[28%] items-center px-[1.8cqw]">
                <Text size={1.7}>
                  Esa’s wall: <span className="text-[#8A8A8A]">design judgment</span>
                </Text>
              </div>
              <Bubble x={12.5} y={0.5}>Why is everything purple?</Bubble>
              <Bubble x={26.5} y={5}>Emoji as icons?</Bubble>
              <Bubble x={16.5} y={13.9}>Which one is primary?</Bubble>
            </div>
          </Window>
          <Across y={38.6} size={5.2} sub="Errors weren’t the wall. AI fixes those.">
            And both hit
            <br />
            the same wall.
          </Across>
        </>
      )

    case "capability":
      return (
        <Canvas page="The overlap" toolbar={false} zoom={false}>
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

    case "expertise-matter":
      return (
        <Canvas page="The debate" toolbar={false} zoom={false}>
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
        <Editor tabs={["VoteList.tsx"]} crumbs="ngopi/src/VoteList.tsx" status={editorStatus("Review · Esa → Ryo")}>
          <div className="px-[3.4cqw] pt-[2.6cqw]">
            <p className="font-mono text-[1.3cqw] text-[#6A9955]">// review: Ryo’s app</p>
            <p className="mt-[0.8cqw] font-display text-[4.3cqw] font-semibold leading-[1.06] tracking-[-0.03em] text-white">
              “Your app has performance issues.”
            </p>
          </div>
          <div className="mt-[2.4cqw] grid grid-cols-[minmax(0,1fr)_30cqw] gap-[2.4cqw] pr-[3.4cqw]">
            <CodeLines
              size={1.25}
              start={12}
              current={14}
              lines={[
                "export function VoteList({ cafes, votes }) {",
                "  return cafes.map((cafe) => {",
                "    const count = votes.filter((v) => v.cafe === cafe.id).length",
                "    return <CafeCard key={cafe.id} cafe={cafe} count={count} />",
                "  })",
                "}",
              ]}
            />
            <div className="space-y-[0.9cqw]">
              <ReviewNote name="Esa" color={C.esa} dark>
                Ada dropped frames, performance issue.
              </ReviewNote>
              <ReviewNote name="Ryo" color={C.ryo} dark reply>
                Tapi user bisa voting, kan? Emang mereka notice?
              </ReviewNote>
            </div>
          </div>
        </Editor>
      )

    case "slop-critique":
      return (
        <Canvas page="The debate" toolbar={false} zoom={false}>
          <At x={6} y={6.4} w={40}>
            <Text size={1.3} className="text-[#6B6B6B]">
              Review: Esa’s design
            </Text>
            <Display size={4.3} className="mt-[0.6cqw] leading-[1.04]">
              “Your design looks like AI slop.”
            </Display>
          </At>
          <Frame name="Esa · Dashboard" x={50} y={6.4} w={44} h={19.6}>
            <EngineerMock />
          </Frame>
          <span
            className="absolute z-20 flex size-[2cqw] items-center justify-center rounded-full rounded-bl-none border-[0.15cqw] border-white font-sans text-[0.9cqw] font-semibold text-white shadow-[0_0.1cqw_0.4cqw_rgba(0,0,0,0.2)]"
            style={{ left: cq(66.8), top: cq(20.8), background: C.ryo }}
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
        <Canvas page="The debate" toolbar={false} zoom={false}>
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
        <Canvas page="The debate" toolbar={false} zoom={false}>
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
        <Canvas page="What matters" toolbar={false} zoom={false}>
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
        <Canvas page="What matters" toolbar={false} zoom={false}>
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
        <Canvas page="The overlap" toolbar={false} zoom={false}>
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
        <Canvas page="Closing" toolbar={false} zoom={false}>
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
        <Canvas page="Closing" toolbar={false} zoom={false}>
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
        <Canvas page="Closing" toolbar={false} zoom={false}>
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
          <Window dark title="zsh — devfest" x={54} y={24} w={40} h={21}>
            <div className="p-[1.4cqw]">
              <Terminal
                size={1.3}
                lines={[
                  <Prompt cwd="~/devfest">exit</Prompt>,
                  "Pamit. Mau ke Kopdes dulu.",
                  "",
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
            <span className="text-[#9A6A6A]">&nbsp;&nbsp;at Dashboard (App.tsx:42:17)</span>
          </span>
          <span className="rounded-full bg-[#C5221F] px-[0.45cqw] text-[0.65cqw] text-white">37</span>
        </div>
        <div className={`${row} border-[#F9D6D5] bg-[#FCEBEB] text-[#C5221F]`}>
          <span>✕</span>
          <span className="flex-1">GET /api/projects 401 (Unauthorized)</span>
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
          <span className="flex-1">&lt;ProjectList&gt; re-rendered 1,204 times</span>
        </div>
      </div>
    </div>
  )
}

function Petuah({ preview }: { preview: boolean }) {
  const [checked, setChecked] = useState(false)
  const Toast = preview ? "div" : "button"
  return (
    <Canvas page="Petuah Gen Z™" toolbar={false} zoom={false}>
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
        className={`absolute inset-0 ${preview ? "" : "slide-enter"}`}
        key={index}
      >
        <SlideContent index={index} images={images} preview={preview} />
      </div>
      <CanvasLayers key={`layers-${index}`} slide={id} animate={!preview} />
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
    <Canvas page={chapter} toolbar={false} zoom={false}>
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

/** Where an added slide's photo is served (the version keeps caches honest). */
export const slideImageUrl = (slide: Pick<CustomSlide, "id" | "image_at">) =>
  slide.image_at ? `${REVIEW_API}/slides/${slide.id}/image?v=${encodeURIComponent(slide.image_at)}` : null

/** A slide-sized box for previews outside SlideFrame (the slide editor). */
export function SlideBox({ children }: { children: ReactNode }) {
  return <div className="relative aspect-video w-full overflow-hidden bg-[#E5E5E5] @container">{children}</div>
}
