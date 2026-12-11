import { useCallback, useEffect, useRef, useState } from "react"
import { openChannel, type DeckMessage } from "./outputs"

/**
 * Slide position shared by the audience window and the presenter window.
 *
 * Only local navigation is broadcast; positions received from the other
 * window are applied without echoing back, so fast clicking in one window
 * can never pull the other one backwards. Same-origin only (BroadcastChannel):
 * open both windows from the same deployed URL.
 */
export function useDeck(count: () => number) {
  const [index, setIndex] = useState(0)
  const position = useRef(0)
  const channel = useRef<BroadcastChannel | null>(null)

  const go = useCallback(
    (target: number) => {
      // Read the length now: slides can be added or removed while the deck is open.
      const next = Math.max(0, Math.min(count() - 1, target))
      position.current = next
      setIndex(next)
      channel.current?.postMessage({ type: "goto", index: next } satisfies DeckMessage)
    },
    [count],
  )
  const step = useCallback((delta: number) => go(position.current + delta), [go])

  useEffect(() => {
    const bus = openChannel()
    channel.current = bus
    if (!bus) return
    bus.onmessage = (event: MessageEvent<DeckMessage>) => {
      const message = event.data
      if (message?.type === "goto") {
        position.current = message.index
        setIndex(message.index)
      }
      if (message?.type === "hello")
        bus.postMessage({ type: "goto", index: position.current } satisfies DeckMessage)
    }
    // A window that opens (or reloads) late asks where the talk is.
    bus.postMessage({ type: "hello" } satisfies DeckMessage)
    return () => {
      bus.close()
      channel.current = null
    }
  }, [])

  return { index, go, step }
}
