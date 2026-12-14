import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { REVIEW_API } from "./api"
import { refreshOverrides, setOverrides } from "./overrides"
import { applySlides, refreshSlides } from "./edits"
import { refreshCanvas } from "./canvas"
import type { SlideFields } from "./edits"
import type { CustomSlide } from "./deck"
import type { Edit, Override } from "./overrides"

/*
 * Review comments stored in our own backend: the Worker
 * "vibe-product-engineering-api" with a Cloudflare D1 database (see /api).
 * Used on the deck's own site; the claude.ai Artifact copy uses claude.ai's
 * comments instead (comments.ts).
 *
 * Live: the deck keeps a WebSocket to the API's live bridge (a Durable Object).
 * After every write the API pushes {"type":"changed"} to every open deck, which
 * refetches the list right away. No comment content travels over the socket.
 *
 * Fallback: while the socket is down (reconnecting with backoff), the deck asks
 * GET /changes, one number that goes up on every write, every 4 s (every 20 s
 * after 3 minutes without input). With the socket up it only double-checks
 * once a minute. Hidden tabs don't ask, and Present closes everything.
 */

const LIVE_EVERY = 60_000
const FALLBACK_EVERY = 4_000
const IDLE_EVERY = 20_000
const IDLE_AFTER = 3 * 60_000
const PING_EVERY = 30_000
const RECONNECT_AFTER = [1_000, 2_000, 5_000, 10_000, 20_000]
const BRIDGE_RECHECK = 5 * 60_000

/** "polling": the API has no live bridge yet, so the deck checks every few seconds. */
export type LiveState = "off" | "connecting" | "live" | "polling"

export type Incoming = { comment: ReviewComment; count: number }

export type ReviewComment = {
  id: string
  slide: string
  parent: string | null
  x: number | null
  y: number | null
  author: string
  body: string
  resolved: number
  created_at: string
  mine: boolean
  /** Threads only: "queued" = asked Claude to fix the deck, "done" = Claude fixed it. */
  fix?: FixState | null
}

export type FixState = "queued" | "done"

/** What the AI suggests for a thread ("Fix now"): text edits, new notes, and/or new slides. */
export type Suggestion = {
  can_fix: boolean
  summary: string
  reason: string
  edits: Edit[]
  note: string | null
  /** New slides to add right after the thread's slide (deck templates). */
  slides?: SlideFields[]
}

export { REVIEW_API }

const read = (key: string) => {
  try {
    return localStorage.getItem(key) ?? ""
  } catch {
    return ""
  }
}
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage blocked: the value lasts for this visit only.
  }
}

function clientId() {
  let id = read("vpe-review-client")
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    id = crypto.randomUUID()
    write("vpe-review-client", id)
  }
  return id
}

export type ReviewStatus = "idle" | "loading" | "ready" | "error" | "locked"

/** `paused` stops the checks (the deck is being presented). */
export function useReview(available: boolean, paused = false) {
  const [open, setOpen] = useState(false)
  const [comments, setComments] = useState<ReviewComment[]>([])
  const [status, setStatus] = useState<ReviewStatus>("idle")
  const [error, setError] = useState("")
  const [name, setNameState] = useState(() => read("vpe-review-name"))
  const [key, setKeyState] = useState(() => read("vpe-review-key"))
  const [incoming, setIncoming] = useState<Incoming | null>(null)
  const [live, setLive] = useState<LiveState>("off")
  const client = useMemo(clientId, [])
  const version = useRef<number | null>(null)
  const seen = useRef<Set<string> | null>(null)
  const failing = useRef(false)

  const call = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const response = await fetch(REVIEW_API + path, {
        ...init,
        headers: {
          "content-type": "application/json",
          "x-client-id": client,
          ...(key ? { "x-review-key": key } : {}),
          ...(name ? { "x-review-name": encodeURIComponent(name) } : {}),
        },
      })
      const data = await response.json().catch(() => ({}))
      if (response.status === 401) {
        setStatus("locked")
        throw new Error(data.error || "This deck's comments need a review key.")
      }
      if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`)
      return data
    },
    [client, key, name],
  )

  const failed = useCallback((failure: unknown) => {
    failing.current = true
    setStatus((current) => (current === "locked" ? current : "error"))
    setError(failure instanceof Error ? failure.message : "Could not load comments.")
  }, [])

  const load = useCallback(async () => {
    void refreshOverrides()
    void refreshSlides()
    void refreshCanvas()
    try {
      const data = await call("/comments")
      const list: ReviewComment[] = data.comments ?? []
      // Someone else's new comments since the last load (none on the first one).
      if (seen.current) {
        const known = seen.current
        const fresh = list.filter((item) => !item.mine && !known.has(item.id))
        if (fresh.length) setIncoming({ comment: fresh[fresh.length - 1], count: fresh.length })
      }
      seen.current = new Set(list.map((item) => item.id))
      failing.current = false
      setComments(list)
      setStatus("ready")
      setError("")
    } catch (failure) {
      failed(failure)
    }
  }, [call, failed])

  const check = useCallback(async () => {
    try {
      const data = await call("/changes")
      if (data.version === version.current && !failing.current) return
      version.current = data.version
      await load()
    } catch (failure) {
      failed(failure)
    }
  }, [call, load, failed])

  const locked = status === "locked"
  useEffect(() => {
    if (!available || paused || locked) return
    let stopped = false
    let lastInput = Date.now()

    // Fallback check loop.
    let checkTimer: number | undefined
    let busy = false
    const scheduleCheck = () => {
      if (stopped) return
      window.clearTimeout(checkTimer)
      const idle = Date.now() - lastInput > IDLE_AFTER
      const every = socketLive ? LIVE_EVERY : idle ? IDLE_EVERY : FALLBACK_EVERY
      checkTimer = window.setTimeout(runCheck, every)
    }
    const runCheck = async () => {
      if (busy || stopped) return
      busy = true
      if (document.visibilityState === "visible") await check()
      busy = false
      scheduleCheck()
    }
    const checkNow = () => {
      if (busy) return
      window.clearTimeout(checkTimer)
      void runCheck()
    }

    // The live bridge. Only try it when the API says it has one (GET / -> live: true);
    // otherwise stay on the fallback checks and look again every few minutes.
    let socket: WebSocket | null = null
    let socketLive = false
    let bridge = false
    let attempts = 0
    let reconnectTimer: number | undefined
    let pingTimer: number | undefined
    let bridgeTimer: number | undefined
    const findBridge = async () => {
      try {
        const health = await fetch(`${REVIEW_API}/`, { cache: "no-store" }).then((response) => response.json())
        bridge = Boolean(health && health.live)
      } catch {
        bridge = false
      }
      if (stopped) return
      if (bridge) connect()
      else {
        setLive("polling")
        bridgeTimer = window.setTimeout(findBridge, BRIDGE_RECHECK)
      }
    }
    const connect = () => {
      if (stopped || socket || !bridge) return
      window.clearTimeout(reconnectTimer)
      setLive("connecting")
      const ws = new WebSocket(REVIEW_API.replace(/^http/, "ws") + "/live")
      socket = ws
      ws.onopen = () => {
        socketLive = true
        attempts = 0
        setLive("live")
        pingTimer = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), PING_EVERY)
        checkNow() // catch anything that happened while disconnected
      }
      ws.onmessage = (event) => {
        if (event.data === "pong") return
        let message: { type?: string; version?: number | null } = {}
        try {
          message = JSON.parse(event.data)
        } catch {
          return
        }
        if (message.type !== "changed") return
        if (typeof message.version === "number" && message.version === version.current) return
        if (typeof message.version === "number") version.current = message.version
        void load()
      }
      ws.onclose = () => {
        window.clearInterval(pingTimer)
        if (socket === ws) socket = null
        socketLive = false
        if (stopped) return
        setLive("connecting")
        const wait = RECONNECT_AFTER[Math.min(attempts, RECONNECT_AFTER.length - 1)]
        attempts += 1
        reconnectTimer = window.setTimeout(connect, wait)
        checkNow() // fall back to checking while the bridge is down
      }
    }

    const onInput = () => {
      const wasIdle = Date.now() - lastInput > IDLE_AFTER
      lastInput = Date.now()
      if (wasIdle && !socketLive) checkNow()
    }
    const onVisible = () => {
      if (document.visibilityState !== "visible") return
      if (!socket && bridge) {
        attempts = 0
        connect()
      }
      checkNow()
    }

    void runCheck()
    void findBridge()
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", onVisible)
    window.addEventListener("online", onVisible)
    window.addEventListener("pointerdown", onInput, { capture: true, passive: true })
    window.addEventListener("keydown", onInput, { capture: true, passive: true })
    return () => {
      stopped = true
      window.clearTimeout(checkTimer)
      window.clearTimeout(reconnectTimer)
      window.clearTimeout(bridgeTimer)
      window.clearInterval(pingTimer)
      socket?.close(1000, "done")
      socket = null
      setLive("off")
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("focus", onVisible)
      window.removeEventListener("online", onVisible)
      window.removeEventListener("pointerdown", onInput, { capture: true })
      window.removeEventListener("keydown", onInput, { capture: true })
    }
  }, [available, paused, locked, check, load])

  const add = useCallback(
    async (input: { slide: string; body: string; x?: number; y?: number; parent?: string; fix?: boolean }) => {
      const data = await call("/comments", {
        method: "POST",
        body: JSON.stringify({ ...input, author: name }),
      })
      seen.current?.add(data.comment.id)
      setComments((current) => [...current, data.comment])
      return data.comment as ReviewComment
    },
    [call, name],
  )

  const resolve = useCallback(
    async (id: string, resolved: boolean) => {
      const data = await call(`/comments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ resolved }),
      })
      setComments((current) => current.map((item) => (item.id === id ? data.comment : item)))
    },
    [call],
  )

  const setFix = useCallback(
    async (id: string, fix: FixState | null) => {
      const data = await call(`/comments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ fix }),
      })
      setComments((current) => current.map((item) => (item.id === id ? data.comment : item)))
    },
    [call],
  )

  // "Fix now": ask, then apply for everyone, or revert.
  const suggestFix = useCallback(
    async (input: { thread: string; texts: string[]; note: string; title: string; pinned: string }) =>
      (await call("/fix", { method: "POST", body: JSON.stringify(input) })) as Suggestion,
    [call],
  )

  const applyFix = useCallback(
    async (input: { slide: string; thread: string; edits: Edit[]; note: string | null; summary: string; slides?: SlideFields[] }) => {
      const data = await call("/overrides", {
        method: "POST",
        body: JSON.stringify({ ...input, after: input.slide, by: name }),
      })
      setOverrides(data.overrides as Override[])
      if (Array.isArray(data.slides)) applySlides(data.slides as CustomSlide[])
      void load()
    },
    [call, name, load],
  )

  const revertFix = useCallback(
    async (thread: string) => {
      const query = new URLSearchParams({ thread, by: name || "Someone" })
      const data = await call(`/overrides?${query}`, { method: "DELETE" })
      setOverrides(data.overrides as Override[])
      if (Array.isArray(data.slides)) applySlides(data.slides as CustomSlide[])
      void load()
    },
    [call, name, load],
  )

  const remove = useCallback(
    async (id: string) => {
      await call(`/comments/${id}`, { method: "DELETE" })
      setComments((current) => current.filter((item) => item.id !== id && item.parent !== id))
    },
    [call],
  )

  const setName = useCallback((value: string) => {
    setNameState(value)
    write("vpe-review-name", value)
  }, [])

  const setKey = useCallback((value: string) => {
    setKeyState(value)
    write("vpe-review-key", value)
    version.current = null
    setStatus("loading")
  }, [])

  const dismissIncoming = useCallback(() => setIncoming(null), [])

  return {
    available,
    open,
    setOpen,
    comments,
    status,
    error,
    setError,
    name,
    setName,
    setKey,
    add,
    resolve,
    setFix,
    suggestFix,
    applyFix,
    revertFix,
    remove,
    reload: load,
    incoming,
    dismissIncoming,
    live,
  }
}

export type Review = ReturnType<typeof useReview>

const PALETTE = ["#0D99FF", "#9747FF", "#F24822", "#FFA629", "#1BC47D", "#7B61FF"]

/** Same colors as the deck's cursors: Ryo pink, Esa green, Claude neutral grey, everyone else from a palette. */
export function authorColor(author: string) {
  const name = author.trim().toLowerCase()
  if (name.startsWith("ryo")) return "#E0338F"
  if (name.startsWith("esa")) return "#14AE5C"
  if (name === "claude") return "#777777"
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return PALETTE[hash % PALETTE.length]
}

export function timeAgo(iso: string) {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return "just now"
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" })
}
