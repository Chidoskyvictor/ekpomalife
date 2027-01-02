'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useGame } from '@/hooks/use-game'
import { playSfx } from '@/lib/audio/sfx'
import { runTimed } from '@/lib/game/activity'
import { missionAction, type MissionView } from '@/lib/game/missions-api'
import { getPlace } from '@/lib/game/places'
import { pushNavigation } from '@/lib/navigation/safe-nav'

/** Where a mission happens, in words. */
export function missionWhere(m: MissionView) {
  const anywhere = m.auto === 'bond' || m.auto === 'eat' || m.auto === 'ride' || m.auto === 'text'
  if (anywhere) return 'Anywhere'
  const name = getPlace(m.places[0])?.label ?? 'around Ekpoma'
  return m.places.length > 1 ? `${name} or nearby` : name
}

/** What the mission's button does right now: run it here, take you there, or nothing to tap. */
export function missionStep(m: MissionView, here: string): 'start' | 'go' | null {
  if (m.done || m.auto === 'bond') return null
  return m.places.includes(here) && m.auto !== 'lecture' ? 'start' : 'go'
}

/** Go, Start and swap, shared by the missions sheet and the drop-down panel. */
export function useMissionActions(onClose: () => void) {
  const router = useRouter()
  const { select, notifyToast, refreshServer } = useGame()
  const [busy, setBusy] = useState<string | null>(null)

  const go = (m: MissionView) => {
    const place = m.places[0]
    if (!place) return
    onClose()
    select(place)
    pushNavigation(router, '/')
  }

  const start = async (m: MissionView) => {
    setBusy(m.id)
    const started = await missionAction('start', m.id)
    if (!started.ok) {
      setBusy(null)
      notifyToast(started.error, false)
      return
    }
    onClose()
    await runTimed({ emoji: m.emoji, title: m.title, seconds: m.seconds }, async () => {
      const done = await missionAction('finish', m.id)
      notifyToast(done.ok ? done.message : done.error, done.ok && !done.message.startsWith('🚨'))
      if (done.ok && !done.message.startsWith('🚨')) playSfx('missionDone')
      void refreshServer()
    })
    setBusy(null)
  }

  const swap = async (m: MissionView) => {
    setBusy(m.id)
    const res = await missionAction('swap', m.id)
    setBusy(null)
    notifyToast(res.ok ? res.message : res.error, res.ok)
  }

  return { busy, go, start, swap }
}

export function untilLabel(ms: number) {
  const mins = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(mins / 60)
  return h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`
}
