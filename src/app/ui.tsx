import type { CSSProperties, ReactNode } from "react"

/*
 * Visual language: every slide is a screenshot of a tool.
 *  - Canvas  = Ryo's design file (grey canvas, white frames, selection, redlines)
 *  - Editor  = Esa's code editor + terminal
 *  - Split   = both side by side
 * All sizes are in cqw of the 16:9 slide (100cqw × 56.25cqw), so a slide
 * scales identically on stage, in the presenter view and in thumbnails.
 */

export const C = {
  canvas: "#E5E5E5",
  ink: "#141414",
  muted: "#7B7B7B",
  select: "#0D99FF",
  measure: "#F24822",
  ryo: "#E0338F",
  esa: "#14AE5C",
  ai: "#1E1E1E",
  editor: "#1F1F1F",
  editorBar: "#181818",
  editorLine: "#2B2B2B",
  text: "#CCCCCC",
  gutter: "#6E7681",
}

const cq = (value: number) => `${value}cqw`

type Place = { x: number; y: number; w?: number; h?: number }
const place = ({ x, y, w, h }: Place): CSSProperties => ({
  left: cq(x),
  top: cq(y),
  width: w === undefined ? undefined : cq(w),
  height: h === undefined ? undefined : cq(h),
})

/* ----------------------------------------------------------------- canvas */

const floating =
  "rounded-[0.6cqw] bg-white shadow-[0_0.08cqw_0.5cqw_rgba(0,0,0,0.12),0_0_0_0.05cqw_rgba(0,0,0,0.06)]"

/** `page` names the canvas page for readers of the source; it is not drawn. */
export function Canvas({
  zoom = true,
  style,
  children,
}: {
  page: string
  zoom?: boolean
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <div
      className="absolute inset-0 overflow-hidden font-sans text-[#1E1E1E]"
      style={{ background: C.canvas, ...style }}
    >
      {children}
      {zoom && (
        <div
          className={`absolute right-[1.2cqw] top-[1.2cqw] z-20 px-[0.8cqw] py-[0.55cqw] text-[0.72cqw] text-[#555] ${floating}`}
        >
          100%
        </div>
      )}
    </div>
  )
}

function Handles() {
  return (
    <>
      {[
        "-left-[0.3cqw] -top-[0.3cqw]",
        "-right-[0.3cqw] -top-[0.3cqw]",
        "-left-[0.3cqw] -bottom-[0.3cqw]",
        "-right-[0.3cqw] -bottom-[0.3cqw]",
      ].map((spot) => (
        <span
          key={spot}
          className={`absolute ${spot} size-[0.6cqw] border-[0.1cqw] border-[#0D99FF] bg-white`}
        />
      ))}
    </>
  )
}

function SizePill({ children, color = C.select }: { children: ReactNode; color?: string }) {
  return (
    <span
      className="whitespace-nowrap rounded-[0.2cqw] px-[0.4cqw] py-[0.12cqw] font-sans text-[0.72cqw] font-medium leading-[1.4] tracking-normal text-white"
      style={{ background: color }}
    >
      {children}
    </span>
  )
}

/** A frame on the canvas, with its name above it like in a design file. */
export function Frame({
  name,
  selected = false,
  size,
  className = "",
  style,
  children,
  ...box
}: Place & {
  name: string
  selected?: boolean
  size?: string
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  return (
    <div className="absolute" style={place(box)}>
      <p
        className="absolute bottom-full left-0 mb-[0.35cqw] whitespace-nowrap text-[0.76cqw]"
        style={{ color: selected ? C.select : "#8A8A8A" }}
      >
        {name}
      </p>
      <div
        className={`relative h-full w-full overflow-hidden bg-white text-[#141414] ${className}`}
        style={style}
      >
        {children}
      </div>
      {selected && (
        <>
          <span className="pointer-events-none absolute inset-0 border-[0.1cqw] border-[#0D99FF]" />
          <Handles />
          {size && (
            <span className="absolute left-1/2 top-full mt-[0.5cqw] -translate-x-1/2">
              <SizePill>{size}</SizePill>
            </span>
          )}
        </>
      )}
    </div>
  )
}

/** Selection box around inline content. */
export function Selected({
  children,
  size,
  className = "",
  pill = "below",
}: {
  children: ReactNode
  size?: string
  className?: string
  pill?: "below" | "right"
}) {
  return (
    <div className={`relative inline-block ${className}`}>
      {children}
      <span className="pointer-events-none absolute -inset-x-[0.45cqw] -inset-y-[0.2cqw] border-[0.1cqw] border-[#0D99FF]">
        <Handles />
        {size && (
          <span
            className={
              pill === "below"
                ? "absolute left-1/2 top-full mt-[0.5cqw] -translate-x-1/2 leading-none"
                : "absolute left-full top-1/2 ml-[0.6cqw] -translate-y-1/2 leading-none"
            }
          >
            <SizePill>{size}</SizePill>
          </span>
        )}
      </span>
    </div>
  )
}

/** Red spacing redline, positioned inside a relative parent. */
export function Measure({
  x,
  y,
  length,
  vertical = false,
  label,
}: {
  x: number
  y: number
  length: number
  vertical?: boolean
  label: string
}) {
  return (
    <span
      className="pointer-events-none absolute z-10 flex items-center justify-center"
      style={{
        left: cq(x),
        top: cq(y),
        width: vertical ? cq(0.9) : cq(length),
        height: vertical ? cq(length) : cq(0.9),
        transform: vertical ? "translateX(-50%)" : "translateY(-50%)",
      }}
    >
      <span
        className="absolute"
        style={{
          background: C.measure,
          ...(vertical
            ? { width: "0.1cqw", top: 0, bottom: 0 }
            : { height: "0.1cqw", left: 0, right: 0 }),
        }}
      />
      {(vertical ? ["top-0", "bottom-0"] : ["left-0", "right-0"]).map((end) => (
        <span
          key={end}
          className={`absolute ${end}`}
          style={{
            background: C.measure,
            ...(vertical
              ? { height: "0.1cqw", width: "0.9cqw" }
              : { width: "0.1cqw", height: "0.9cqw" }),
          }}
        />
      ))}
      <span className="relative">
        <SizePill color={C.measure}>{label}</SizePill>
      </span>
    </span>
  )
}

/** A multiplayer cursor with a name tag, optionally typing a cursor chat. */
export function Cursor({
  x,
  y,
  name,
  color,
  chat,
}: {
  x: number
  y: number
  name: string
  color: string
  chat?: ReactNode
}) {
  return (
    <div
      className="pointer-events-none absolute z-30 font-sans"
      style={{ left: cq(x), top: cq(y) }}
    >
      <svg viewBox="0 0 24 24" className="size-[1.7cqw]" aria-hidden="true">
        <path
          d="M5 3.5v15.2l4.1-3.9 2.8 6.1 2.6-1.2-2.8-6h5.8Z"
          fill={color}
          stroke="#fff"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
      {chat ? (
        <div
          className="absolute left-[1.25cqw] top-[1.25cqw] whitespace-nowrap rounded-[1.2cqw] rounded-tl-[0.25cqw] px-[1cqw] py-[0.55cqw] text-white shadow-[0_0.1cqw_0.4cqw_rgba(0,0,0,0.15)]"
          style={{ background: color }}
        >
          <p className="text-[0.62cqw] font-semibold opacity-80">{name}</p>
          <p className="text-[1.15cqw] font-medium leading-[1.3]">{chat}</p>
        </div>
      ) : (
        <span
          className="absolute left-[1.25cqw] top-[1.3cqw] whitespace-nowrap rounded-[0.3cqw] px-[0.45cqw] py-[0.15cqw] text-[0.75cqw] font-semibold text-white"
          style={{ background: color }}
        >
          {name}
        </span>
      )}
    </div>
  )
}

/* ----------------------------------------------------------------- code */

const TOKEN =
  /(\/\/.*$|\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(<\/?[A-Za-z][\w.]*|\/?>)|\b(import|export|from|return|default|if|else|await|async)\b|\b(const|let|var|function|new|type|interface|true|false|null|undefined)\b|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)(?=\()|\b([A-Za-z_$][\w$-]*)(?=\??\s*[:=](?![=]))|\b([A-Za-z_$][\w$]*)\b/g

type Syntax = {
  text: string
  comment: string
  string: string
  key: string
  component: string
  tag: string
  control: string
  storage: string
  num: string
  fn: string
  prop: string
}
/** VS Code's default dark theme. */
const VSCODE: Syntax = {
  text: C.text,
  comment: "#6A9955",
  string: "#CE9178",
  key: "#9CDCFE",
  component: "#4EC9B0",
  tag: "#808080",
  control: "#C586C0",
  storage: "#569CD6",
  num: "#B5CEA8",
  fn: "#DCDCAA",
  prop: "#9CDCFE",
}

/** Tiny TS/JSX/JSON highlighter (VS Code's default dark palette unless told otherwise). */
export function highlight(line: string, syntax: Syntax = VSCODE): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const match of line.matchAll(TOKEN)) {
    const at = match.index ?? 0
    if (at > last) out.push(line.slice(last, at))
    const [text, comment, string, tag, control, storage, num, fn, prop, ident] = match
    let color = syntax.text
    if (comment) color = syntax.comment
    else if (string) color = /^\s*:/.test(line.slice(at + text.length)) ? syntax.key : syntax.string
    else if (tag) color = /^<\/?[A-Z]/.test(text) ? syntax.component : syntax.tag
    else if (control) color = syntax.control
    else if (storage) color = syntax.storage
    else if (num) color = syntax.num
    else if (fn) color = syntax.fn
    else if (prop) color = syntax.prop
    else if (ident) color = /^[A-Z]/.test(text) ? syntax.component : syntax.prop
    out.push(
      <span key={at} style={{ color }}>
        {text}
      </span>,
    )
    last = at + text.length
  }
  if (last < line.length) out.push(line.slice(last))
  return out
}

export type Line =
  | string
  | {
      text: string
      diff?: "+" | "-"
      tone?: "plain" | "dim"
      scale?: number
      caret?: boolean
    }

function FileIcon({ name }: { name: string }) {
  const ext = name.split(".").pop()
  const [label, color] =
    ext === "json"
      ? ["{}", "#CBCB41"]
      : ext === "md"
        ? ["M", "#519ABA"]
        : ext === "css"
          ? ["#", "#519ABA"]
          : ["TS", "#3178C6"]
  return (
    <span
      className="font-mono text-[0.62cqw] font-semibold"
      style={{ color }}
    >
      {label}
    </span>
  )
}

function ActivityBar() {
  const icons = [
    <path key="f" d="M6 3h8l4 4v14H6Z M14 3v4h4" />,
    <path key="s" d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm4.8 11.3L20 20" />,
    <path key="g" d="M7 4v12m0 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm10-8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm0 0c0 5-10 3-10 8" />,
    <path key="e" d="M4 4h7v7H4Zm9 9h7v7h-7Zm-9 0h7v7H4Zm11-11 5 5-5 5-5-5Z" />,
  ]
  return (
    <div className="flex w-[2.8cqw] shrink-0 flex-col items-center gap-[1.2cqw] border-r border-[#2B2B2B] bg-[#181818] pt-[1cqw]">
      {icons.map((icon, at) => (
        <svg
          key={at}
          viewBox="0 0 24 24"
          className="size-[1.35cqw]"
          fill="none"
          stroke={at === 0 ? "#D7D7D7" : "#868686"}
          strokeWidth="1.5"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {icon}
        </svg>
      ))}
    </div>
  )
}

export function CodeLines({
  lines,
  size,
  start = 1,
  current,
}: {
  lines: Line[]
  size: number
  start?: number
  current?: number
}) {
  return (
    <div className="font-mono" style={{ fontSize: cq(size), lineHeight: 1.6 }}>
      {lines.map((raw, at) => {
        const line = typeof raw === "string" ? { text: raw } : raw
        const number = start + at
        const bg =
          line.diff === "+"
            ? "rgba(46,160,67,0.16)"
            : line.diff === "-"
              ? "rgba(248,81,73,0.16)"
              : number === current
                ? "rgba(255,255,255,0.04)"
                : undefined
        return (
          <div key={at} className="flex" style={{ background: bg }}>
            <span
              className="w-[3.4em] shrink-0 select-none pr-[1.2em] text-right"
              style={{ color: number === current ? C.text : C.gutter, fontSize: "0.82em" }}
            >
              {number}
            </span>
            <span
              className="w-[1.2em] shrink-0 select-none"
              style={{
                color: line.diff === "+" ? "#3FB950" : line.diff === "-" ? "#F85149" : "transparent",
              }}
            >
              {line.diff ?? " "}
            </span>
            <span
              className="whitespace-pre"
              style={{
                fontSize: line.scale ? `${line.scale}em` : undefined,
                opacity: line.tone === "dim" ? 0.45 : 1,
                color: C.text,
              }}
            >
              {line.tone === "plain" ? line.text : highlight(line.text)}
              {line.caret && <Caret />}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function Caret({ color = "#AEAFAD" }: { color?: string }) {
  return (
    <span
      className="caret ml-[0.05em] inline-block h-[1.1em] w-[0.08em] align-[-0.2em]"
      style={{ background: color }}
    />
  )
}

/** Terminal text helpers. */
export const Prompt = ({ cwd = "~/talk", children }: { cwd?: string; children?: ReactNode }) => (
  <>
    <span style={{ color: "#4FC1FF" }}>{cwd}</span>
    <span style={{ color: C.text }}> $ </span>
    <span style={{ color: "#E5E5E5" }}>{children}</span>
  </>
)
export const ok = "#23D18B"
export const err = "#F14C4C"
export const warn = "#E5C07B"

export function Terminal({
  lines,
  size = 1.15,
  className = "",
}: {
  lines: ReactNode[]
  size?: number
  className?: string
}) {
  return (
    <div
      className={`font-mono text-[#CCCCCC] ${className}`}
      style={{ fontSize: cq(size), lineHeight: 1.65 }}
    >
      {lines.map((line, at) => (
        <div key={at} className="min-h-[1.65em] whitespace-pre-wrap">
          {line}
        </div>
      ))}
    </div>
  )
}

export function Editor({
  tabs,
  active = 0,
  crumbs,
  status,
  activity = true,
  sidebar,
  panel,
  panelHeight = 12,
  style,
  children,
}: {
  tabs: string[]
  active?: number
  crumbs?: string
  status: { left: string; right: string }
  activity?: boolean
  sidebar?: ReactNode
  panel?: ReactNode
  panelHeight?: number
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <div
      className="absolute inset-0 flex flex-col overflow-hidden font-sans"
      style={{ background: C.editor, color: C.text, ...style }}
    >
      <div className="flex min-h-0 flex-1">
        {activity && <ActivityBar />}
        {sidebar && (
          <div className="w-[22cqw] shrink-0 border-r border-[#2B2B2B] bg-[#181818]">
            {sidebar}
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-[2.4cqw] shrink-0 bg-[#181818]">
            {tabs.map((tab, at) => (
              <div
                key={tab}
                className={`flex items-center gap-[0.5cqw] border-r border-[#2B2B2B] px-[1cqw] text-[0.78cqw] ${
                  at === active
                    ? "border-t-[0.1cqw] border-t-[#0078D4] bg-[#1F1F1F] text-white"
                    : "border-t-[0.1cqw] border-t-transparent text-[#9D9D9D]"
                }`}
              >
                <FileIcon name={tab} />
                {tab}
              </div>
            ))}
            <div className="flex-1 border-b border-[#2B2B2B]" />
          </div>
          {crumbs && (
            <div className="flex h-[1.7cqw] shrink-0 items-center px-[1.2cqw] text-[0.7cqw] text-[#9D9D9D]">
              {crumbs.split("/").map((part, at, all) => (
                <span key={at}>
                  {part}
                  {at < all.length - 1 && <span className="mx-[0.5cqw] text-[#6E6E6E]">›</span>}
                </span>
              ))}
            </div>
          )}
          <div className="relative min-h-0 flex-1 overflow-hidden">{children}</div>
          {panel && (
            <div
              className="shrink-0 border-t border-[#2B2B2B] bg-[#181818] px-[1.4cqw]"
              style={{ height: cq(panelHeight) }}
            >
              <div className="flex gap-[1.6cqw] pt-[0.55cqw] text-[0.72cqw] text-[#9D9D9D]">
                <span>Problems</span>
                <span>Output</span>
                <span className="border-b-[0.1cqw] border-[#E7E7E7] pb-[0.25cqw] text-[#E7E7E7]">
                  Terminal
                </span>
              </div>
              <div className="pt-[0.8cqw]">{panel}</div>
            </div>
          )}
        </div>
      </div>
      <div className="flex h-[1.8cqw] shrink-0 items-center justify-between border-t border-[#2B2B2B] bg-[#181818] px-[1cqw] text-[0.7cqw] text-[#9D9D9D]">
        <span className="flex items-center gap-[0.5cqw]">
          <svg viewBox="0 0 24 24" className="size-[0.95cqw]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M7 4v12m0 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm10-8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm0 0c0 5-10 3-10 8" />
          </svg>
          {status.left}
        </span>
        <span>{status.right}</span>
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------- windows */

export function Window({
  title,
  url,
  dark = false,
  className = "",
  style,
  children,
  ...box
}: Place & {
  title?: string
  url?: string
  dark?: boolean
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <div
      className={`absolute flex flex-col overflow-hidden rounded-[0.7cqw] font-sans ${dark ? "text-[#CCCCCC]" : "text-[#141414]"} shadow-[0_0.6cqw_2.4cqw_rgba(0,0,0,0.28),0_0_0_0.06cqw_rgba(0,0,0,0.25)] ${className}`}
      style={{ ...place(box), background: dark ? "#181818" : "#FFFFFF", ...style }}
    >
      <div
        className={`flex h-[2.3cqw] shrink-0 items-center gap-[0.8cqw] px-[0.9cqw] ${
          dark ? "border-b border-[#2B2B2B] bg-[#202020]" : "border-b border-[#DADADA] bg-[#ECECEC]"
        }`}
      >
        <span className="flex gap-[0.42cqw]">
          {["#FF5F57", "#FEBC2E", "#28C840"].map((color) => (
            <span key={color} className="size-[0.72cqw] rounded-full" style={{ background: color }} />
          ))}
        </span>
        {url ? (
          <span className="mx-auto flex h-[1.45cqw] w-[55%] items-center justify-center rounded-[0.4cqw] bg-white text-[0.72cqw] text-[#5F6368] shadow-[0_0_0_0.05cqw_#D5D5D5]">
            {url}
          </span>
        ) : (
          <span className={`mx-auto text-[0.72cqw] ${dark ? "text-[#9D9D9D]" : "text-[#5F6368]"}`}>
            {title}
          </span>
        )}
        <span className="w-[2.6cqw]" />
      </div>
      <div className="relative min-h-0 flex-1">{children}</div>
    </div>
  )
}

/* ----------------------------------------------------------------- terminal + Neovim (Esa) */

/** A Tokyo Night-style palette, the kind of theme a Neovim setup ships with. */
export const NV = {
  bg: "#1A1B26",
  bar: "#16161E",
  panel: "#1F2335",
  fg: "#C0CAF5",
  dim: "#565F89",
  gutter: "#3B4261",
  cursorLine: "#24283B",
  lineNr: "#FF9E64",
  blue: "#7AA2F7",
  cyan: "#7DCFFF",
  teal: "#73DACA",
  green: "#9ECE6A",
  purple: "#BB9AF7",
  orange: "#FF9E64",
  yellow: "#E0AF68",
  red: "#F7768E",
}

const NVIM_SYNTAX: Syntax = {
  text: NV.fg,
  comment: NV.dim,
  string: NV.green,
  key: NV.teal,
  component: "#2AC3DE",
  tag: NV.red,
  control: NV.purple,
  storage: NV.purple,
  num: NV.orange,
  fn: NV.blue,
  prop: NV.teal,
}

export type NvimLine =
  | string
  | {
      text: string
      /** Plain text in one colour (markdown, prose); otherwise highlighted as code. */
      color?: string
      bold?: boolean
      italic?: boolean
      scale?: number
    }

/**
 * A Neovim buffer: number + relativenumber (the cursor line shows its absolute number),
 * the cursor line, a block cursor, and "~" past the end of the file.
 */
export function NvimBuffer({
  lines,
  size,
  current = 1,
  start = 1,
  filler = true,
}: {
  lines: NvimLine[]
  size: number
  /** The cursor line, in file line numbers (so counted from `start`). */
  current?: number
  /** File line number of the first line shown. */
  start?: number
  /** Draw Neovim's "~" lines below the end of the buffer. */
  filler?: boolean
}) {
  return (
    <div className="font-mono" style={{ fontSize: cq(size), lineHeight: 1.55 }}>
      {lines.map((raw, at) => {
        const line = typeof raw === "string" ? { text: raw } : raw
        const number = start + at
        const here = number === current
        return (
          <div key={at} className="flex items-baseline" style={{ background: here ? NV.cursorLine : undefined }}>
            <span
              className={`w-[3.6em] shrink-0 select-none pr-[1.1em] ${here ? "text-left font-semibold" : "text-right"}`}
              style={{ color: here ? NV.lineNr : NV.gutter, fontSize: "0.8em", paddingLeft: here ? "0.9em" : undefined }}
            >
              {here ? number : Math.abs(number - current)}
            </span>
            <span
              className="relative whitespace-pre"
              style={{
                fontSize: line.scale ? `${line.scale}em` : undefined,
                lineHeight: line.scale ? 1.12 : undefined,
                color: line.color ?? NV.fg,
                fontWeight: line.bold ? 700 : undefined,
                fontStyle: line.italic ? "italic" : undefined,
                letterSpacing: line.scale ? "-0.03em" : undefined,
              }}
            >
              {line.color ? line.text : highlight(line.text, NVIM_SYNTAX)}
              {here && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-[0.08em] h-[1.25em] w-[1ch] bg-[#E4F2FF] mix-blend-difference"
                  style={{ left: `${line.text.length - line.text.trimStart().length}ch` }}
                />
              )}
              {!line.text && " "}
            </span>
          </div>
        )
      })}
      {Array.from({ length: filler ? 40 : 0 }, (_, at) => (
        <div key={`tilde-${at}`} className="select-none pl-[0.4em]" style={{ color: NV.gutter }}>
          ~
        </div>
      ))}
    </div>
  )
}

type Status = { mode: "NORMAL" | "INSERT" | "TERMINAL"; file: string; branch?: string; right: string[] }

const MODE_COLOR = { NORMAL: NV.blue, INSERT: NV.green, TERMINAL: NV.green }

/** A lualine-style status line; inactive windows get the quiet version. */
function Statusline({ status, active }: { status: Status; active: boolean }) {
  if (!active)
    return (
      <div className="flex h-[1.7cqw] shrink-0 items-center justify-between px-[1cqw] font-mono text-[0.72cqw]" style={{ background: NV.bar, color: NV.dim }}>
        <span>{status.file}</span>
        <span>{status.right[status.right.length - 1]}</span>
      </div>
    )
  const mode = MODE_COLOR[status.mode]
  return (
    <div className="flex h-[1.7cqw] shrink-0 items-stretch justify-between font-mono text-[0.72cqw]" style={{ background: NV.panel, color: NV.fg }}>
      <span className="flex items-stretch">
        <span className="flex items-center px-[0.9cqw] font-bold" style={{ background: mode, color: NV.bar }}>
          {status.mode}
        </span>
        {status.branch && (
          <span className="flex items-center px-[0.9cqw]" style={{ background: NV.gutter, color: mode }}>
            {status.branch}
          </span>
        )}
        <span className="flex items-center px-[0.9cqw]">{status.file}</span>
      </span>
      <span className="flex items-stretch">
        {status.right.map((part, at) => (
          <span
            key={part}
            className="flex items-center px-[0.9cqw]"
            style={
              at === status.right.length - 1
                ? { background: mode, color: NV.bar, fontWeight: 700 }
                : at === status.right.length - 2
                  ? { background: NV.gutter, color: mode }
                  : { color: NV.dim }
            }
          >
            {part}
          </span>
        ))}
      </span>
    </div>
  )
}

/** A terminal running Neovim, full slide: title bar, buffer line, windows, status lines, command line. */
export function Nvim({
  title,
  buffers,
  active = 0,
  status,
  split,
  splitStatus,
  splitHeight = 12,
  focus = "main",
  cmdline = "",
  style,
  children,
}: {
  title: string
  buffers: string[]
  active?: number
  status: Status
  /** A second window below (usually :terminal). */
  split?: ReactNode
  splitStatus?: Status
  splitHeight?: number
  focus?: "main" | "split"
  cmdline?: ReactNode
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <div className="absolute inset-0 flex flex-col overflow-hidden font-mono" style={{ background: NV.bg, color: NV.fg, ...style }}>
      <div className="relative flex h-[2.2cqw] shrink-0 items-center justify-center" style={{ background: "#101014" }}>
        <span className="absolute left-[1cqw] flex gap-[0.42cqw]">
          {["#FF5F57", "#FEBC2E", "#28C840"].map((color) => (
            <span key={color} className="size-[0.72cqw] rounded-full" style={{ background: color }} />
          ))}
        </span>
        <span className="font-sans text-[0.72cqw]" style={{ color: "#8A8FA3" }}>
          {title}
        </span>
      </div>
      <div className="flex h-[1.8cqw] shrink-0 items-stretch text-[0.74cqw]" style={{ background: NV.bar }}>
        {buffers.map((name, at) => (
          <span
            key={name}
            className="flex items-center gap-[0.5cqw] border-r px-[1cqw]"
            style={{
              borderColor: NV.bg,
              background: at === active ? NV.bg : undefined,
              color: at === active ? NV.fg : NV.dim,
              boxShadow: at === active ? `inset 0 0.12cqw 0 ${NV.blue}` : undefined,
            }}
          >
            <span style={{ color: at === active ? NV.blue : NV.gutter }}>{at + 1}</span>
            {name}
          </span>
        ))}
        <span className="flex-1" />
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">{children}</div>
      <Statusline status={status} active={!split || focus === "main"} />
      {split && splitStatus && (
        <>
          <div className="relative shrink-0 overflow-hidden px-[1cqw] pt-[0.6cqw]" style={{ height: cq(splitHeight) }}>
            {split}
          </div>
          <Statusline status={splitStatus} active={focus === "split"} />
        </>
      )}
      <div className="flex h-[1.7cqw] shrink-0 items-center px-[1cqw] text-[0.78cqw]" style={{ color: NV.fg }}>
        {cmdline}
      </div>
    </div>
  )
}

/** Shell prompt inside Neovim's :terminal. */
export const NvPrompt = ({ cwd = "~/talk", children }: { cwd?: string; children?: ReactNode }) => (
  <>
    <span style={{ color: NV.blue }}>{cwd}</span>
    <span style={{ color: NV.purple }}> ❯ </span>
    <span style={{ color: NV.fg }}>{children}</span>
  </>
)
