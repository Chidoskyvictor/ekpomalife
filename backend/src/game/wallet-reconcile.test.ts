import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Fake database and env: no real DB or Paystack is touched.
const query = vi.fn()
const clientQuery = vi.fn()
vi.mock('../db.js', () => ({
  pool: {
    query: (...a: unknown[]) => query(...a),
    connect: async () => ({ query: (...a: unknown[]) => clientQuery(...a), release: () => {} }),
  },
}))
vi.mock('../env.js', () => ({ env: { PAYSTACK_SECRET_KEY: 'sk_test_x', FRONTEND_URL: 'http://localhost:3000' } }))
vi.mock('./game-state.js', () => ({ ensureGameState: async () => {}, applyCash: async () => ({ ok: true }) }))

const { reconcilePendingTopups } = await import('./wallet-topup.js')

const HOUR = 3600_000
const row = (reference: string, ageMs: number) => ({
  id: reference,
  user_id: 'u1',
  pack_id: 'big_boy',
  amount_kobo: 500000,
  game_money: 1000,
  reference,
  status: 'pending',
  created_at: new Date(Date.now() - ageMs),
  paid_at: null,
})

function paystackSays(byRef: Record<string, { status: boolean; data?: unknown }>) {
  vi.stubGlobal('fetch', async (url: string) => {
    const ref = decodeURIComponent(url.split('/').pop() ?? '')
    return { status: 200, json: async () => byRef[ref] ?? { status: false, message: 'Transaction reference not found' } }
  })
}

beforeEach(() => {
  query.mockReset()
  clientQuery.mockReset()
})
afterEach(() => vi.unstubAllGlobals())

describe('reconcilePendingTopups', () => {
  it('credits a pending top-up Paystack says was paid', async () => {
    query.mockResolvedValueOnce({ rows: [row('paid1', 3 * HOUR)] })
    paystackSays({ paid1: { status: true, data: { status: 'success', amount: 500000, currency: 'NGN', reference: 'paid1' } } })
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.includes("SET status = 'success'")) return { rows: [row('paid1', 3 * HOUR)] }
      if (sql.includes('FROM characters')) return { rows: [{ id: 'c1', cash: 0, lodging_id: null }] }
      return { rows: [] }
    })
    const r = await reconcilePendingTopups()
    expect(r).toEqual({ checked: 1, credited: 1, closed: 0 })
    expect(clientQuery.mock.calls.some(([sql]) => String(sql).includes("SET status = 'success'"))).toBe(true)
  })

  it('does not credit when the paid amount does not match', async () => {
    query.mockResolvedValueOnce({ rows: [row('short', 3 * HOUR)] })
    paystackSays({ short: { status: true, data: { status: 'success', amount: 100, currency: 'NGN' } } })
    const r = await reconcilePendingTopups()
    expect(r.credited).toBe(0)
    expect(clientQuery).not.toHaveBeenCalled()
  })

  it('closes a checkout left unpaid for over 2 days', async () => {
    query.mockResolvedValueOnce({ rows: [row('old', 72 * HOUR)] }).mockResolvedValueOnce({ rowCount: 1 })
    paystackSays({ old: { status: true, data: { status: 'abandoned' } } })
    const r = await reconcilePendingTopups()
    expect(r).toEqual({ checked: 1, credited: 0, closed: 1 })
    expect(String(query.mock.calls[1][0])).toContain("SET status = 'failed'")
  })

  it('leaves a recent unpaid checkout pending (the player may still pay)', async () => {
    query.mockResolvedValueOnce({ rows: [row('fresh', 1 * HOUR)] })
    paystackSays({ fresh: { status: true, data: { status: 'abandoned' } } })
    const r = await reconcilePendingTopups()
    expect(r).toEqual({ checked: 1, credited: 0, closed: 0 })
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('marks a payment Paystack reports as failed', async () => {
    query.mockResolvedValueOnce({ rows: [row('bad', 1 * HOUR)] }).mockResolvedValueOnce({ rowCount: 1 })
    paystackSays({ bad: { status: true, data: { status: 'failed' } } })
    const r = await reconcilePendingTopups()
    expect(r.closed).toBe(1)
  })
})
