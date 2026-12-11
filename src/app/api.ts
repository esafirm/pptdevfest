/** Base URL of the comments API Worker (see /api). */
export const REVIEW_API =
  (import.meta.env.VITE_COMMENTS_API as string | undefined)?.replace(/\/$/, "") ||
  "https://vibe-product-engineering-api.thingsbyryoo.workers.dev"

export const readLocal = (key: string) => {
  try {
    return localStorage.getItem(key) ?? ""
  } catch {
    return ""
  }
}

export const writeLocal = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage blocked: the value lasts for this visit only.
  }
}

/** This browser's id: it lets the API know which comments are yours. */
export function clientId() {
  let id = readLocal("vpe-review-client")
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    id = crypto.randomUUID()
    writeLocal("vpe-review-client", id)
  }
  return id
}

/** The name you comment as (also used for edits to notes and slides). */
export const reviewerName = () => readLocal("vpe-review-name").trim()

/** The reviewer's name for the API's email digests ("who changed what"). */
export const nameHeader = (): Record<string, string> => {
  const name = reviewerName()
  return name ? { "x-review-name": encodeURIComponent(name) } : {}
}

/** One write to the API from anywhere in the deck (notes, added slides). */
export async function apiCall<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const key = readLocal("vpe-review-key")
  const response = await fetch(REVIEW_API + path, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-client-id": clientId(),
      ...(key ? { "x-review-key": key } : {}),
      ...nameHeader(),
    },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`)
  return data as T
}
