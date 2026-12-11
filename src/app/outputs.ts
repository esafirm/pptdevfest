import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Screenshots for slide 13 ("The outputs").
 *
 * Two sources, in priority order:
 *  1. Uploaded in the browser — saved to IndexedDB, so they survive a reload
 *     and show up in the presenter window too.
 *  2. Shipped with the build — drop `ryo.png` / `esa.png` (or .jpg/.webp)
 *     into `src/imports/outputs/`.
 * If neither exists the slide shows the illustrative placeholder.
 */

const OWNERS = ["ryo", "esa"] as const

const shipped = import.meta.glob(
  "/src/imports/outputs/*.{png,jpg,jpeg,webp,avif}",
  { eager: true, query: "?url", import: "default" },
) as Record<string, string>

const shippedFor = (owner: (typeof OWNERS)[number]) => {
  const key = Object.keys(shipped).find((path) =>
    path.toLowerCase().includes(`/outputs/${owner}.`),
  )
  return key ? shipped[key] : null
}

const DB_NAME = "vpe-deck"
const STORE = "outputs"

function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"))
      return
    }
    const open = indexedDB.open(DB_NAME, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(STORE, mode)
      const request = run(tx.objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
      tx.oncomplete = () => db.close()
      tx.onabort = () => db.close()
    }
  })
}

export const CHANNEL = "vpe-deck"
export type DeckMessage =
  | { type: "goto"; index: number }
  | { type: "hello" }
  | { type: "outputs" }

export function openChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel(CHANNEL)
  } catch {
    return null
  }
}

export function useOutputs() {
  const [images, setImages] = useState<(string | null)[]>(
    OWNERS.map(shippedFor),
  )
  const [uploaded, setUploaded] = useState<boolean[]>([false, false])
  const urls = useRef<(string | null)[]>([null, null])
  const channel = useRef<BroadcastChannel | null>(null)

  const load = useCallback(async () => {
    const next = await Promise.all(
      OWNERS.map(async (owner, position) => {
        try {
          const blob = await withStore<Blob | undefined>("readonly", (store) =>
            store.get(owner),
          )
          if (urls.current[position]) URL.revokeObjectURL(urls.current[position]!)
          urls.current[position] = blob ? URL.createObjectURL(blob) : null
        } catch {
          // Private mode / blocked storage: fall back to shipped files.
        }
        return urls.current[position]
      }),
    )
    setUploaded(next.map(Boolean))
    setImages(next.map((url, position) => url ?? shippedFor(OWNERS[position])))
  }, [])

  useEffect(() => {
    void load()
    channel.current = openChannel()
    if (channel.current)
      channel.current.onmessage = (event: MessageEvent<DeckMessage>) => {
        if (event.data?.type === "outputs") void load()
      }
    return () => {
      channel.current?.close()
      urls.current.forEach((url) => url && URL.revokeObjectURL(url))
    }
  }, [load])

  const save = useCallback(
    async (position: number, file: File | null) => {
      const owner = OWNERS[position]
      try {
        await withStore<unknown>("readwrite", (store) =>
          file
            ? (store.put(file, owner) as IDBRequest<unknown>)
            : (store.delete(owner) as IDBRequest<unknown>),
        )
        await load()
        channel.current?.postMessage({ type: "outputs" } satisfies DeckMessage)
      } catch {
        // Storage unavailable: still show the file for this session.
        if (!file) return
        if (urls.current[position]) URL.revokeObjectURL(urls.current[position]!)
        const url = URL.createObjectURL(file)
        urls.current[position] = url
        setImages((current) =>
          current.map((existing, at) => (at === position ? url : existing)),
        )
        setUploaded((current) =>
          current.map((existing, at) => (at === position ? true : existing)),
        )
      }
    },
    [load],
  )

  return { images, uploaded, save }
}
