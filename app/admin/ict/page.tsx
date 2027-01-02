'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { adminDecideIctReward, fetchIctOverview, type IctOverview } from '@/lib/game/admin-api'
import { naira } from '@/lib/game/ict-api'

/** In the order people go through them. */
const STEPS: [string, string][] = [
  ['exam_finished', 'Exams finished'],
  ['share_tapped', 'Share tapped'],
  ['link_opened', 'Links opened'],
  ['challenge_started', 'Challenges started'],
  ['challenge_finished', 'Challenges finished'],
  ['guest_saved', 'Guests who saved'],
  ['reward_paid', 'Rewards paid'],
  ['returned_day_1', 'New friends back after 1 day'],
  ['returned_day_7', 'New friends back after 7 days'],
]

/** ICT challenges: how sharing is going, and payouts that looked odd. Admins only. */
export default function AdminIctPage() {
  const [data, setData] = useState<IctOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await fetchIctOverview()
    if (res.ok) setData(res)
    else setError(res.status === 403 ? 'Admins only.' : res.status === 401 ? 'Log in first.' : res.error)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const decide = async (friendId: string, pay: boolean) => {
    setBusy(true)
    setError(null)
    const res = await adminDecideIctReward(friendId, pay)
    setBusy(false)
    if (!res.ok) setError(res.error)
    await load()
  }

  return (
    <main className="app-wash mx-auto min-h-dvh w-full max-w-lg overflow-x-hidden px-4 py-10 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <Link href="/admin" className="inline-flex min-h-11 items-center text-sm text-neutral-600">
        Back to admin
      </Link>
      <h1 className="mt-4 text-[clamp(1.35rem,5vw,1.5rem)] font-medium">ICT challenges</h1>
      {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
      {!data && !error ? <p className="mt-3 text-sm text-neutral-500">Loading…</p> : null}
      {data ? (
        <>
          <table className="mt-4 w-full rounded-2xl bg-white/80 text-sm shadow-sm">
            <thead>
              <tr className="text-left text-neutral-500">
                <th className="p-3 font-medium">Step</th>
                <th className="p-3 text-right font-medium">7 days</th>
                <th className="p-3 text-right font-medium">All time</th>
              </tr>
            </thead>
            <tbody>
              {STEPS.map(([name, label]) => {
                const row = data.events.find((e) => e.name === name)
                return (
                  <tr key={name} className="border-t border-neutral-100">
                    <td className="p-3">{label}</td>
                    <td className="p-3 text-right tabular-nums">{row?.week ?? 0}</td>
                    <td className="p-3 text-right tabular-nums">{row?.total ?? 0}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="mt-2 text-sm text-neutral-600">{naira(data.paid)} paid out so far (in-game money).</p>

          <h2 className="mt-6 text-base font-semibold">Payouts to check</h2>
          {data.held.length === 0 ? <p className="mt-2 text-sm text-neutral-500">None waiting.</p> : null}
          <ul className="mt-2 flex flex-col gap-3">
            {data.held.map((h) => (
              <li key={h.friendId} className="rounded-2xl bg-white/80 p-3 text-sm break-words shadow-sm">
                <p className="font-semibold">
                  @{h.friend}
                  {h.sharer ? ` · shared by @${h.sharer}` : ''}
                </p>
                <p className="text-neutral-600">{h.reason}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" disabled={busy} onClick={() => void decide(h.friendId, true)} className="min-h-11 rounded-full bg-[#1a6fb0] px-4 font-semibold text-white disabled:opacity-50">
                    Pay {naira(h.amount)}
                    {h.sharer ? ' each' : ''}
                  </button>
                  <button type="button" disabled={busy} onClick={() => void decide(h.friendId, false)} className="min-h-11 rounded-full border border-neutral-300 px-4 font-semibold disabled:opacity-50">
                    Refuse
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </main>
  )
}
