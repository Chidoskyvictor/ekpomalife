import { apiUrl } from './api'
import type { Challenge } from './ict-api'

/** A challenge as the site's own server sees it, for the link preview. Null when it's gone or the API is down. */
export async function previewChallenge(code: string): Promise<Challenge | null> {
  if (!/^[a-z]{7}$/.test(code)) return null
  try {
    const res = await fetch(`${apiUrl()}/ict/c/${code}`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
    const body = (await res.json()) as { ok: boolean; challenge?: Challenge }
    return body.ok ? (body.challenge ?? null) : null
  } catch {
    return null
  }
}
