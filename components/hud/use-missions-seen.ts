'use client'

import { useEffect, useState } from 'react'
import type { MissionsView } from '@/lib/game/missions-api'

const KEY = 'ekpoma-missions-seen'

/** True while today's missions are still unfinished and have not been opened on this device (the yellow dot). */
export function useMissionsSeen(view: MissionsView | null, looking: boolean) {
  const day = view?.day ?? null
  const [seen, setSeen] = useState<number | null>(null)

  useEffect(() => {
    try {
      setSeen(Number(window.localStorage.getItem(KEY)) || null)
    } catch {
      /* storage blocked: the dot goes once it has been opened */
    }
  }, [])

  useEffect(() => {
    if (!looking || day == null) return
    setSeen(day)
    try {
      window.localStorage.setItem(KEY, String(day))
    } catch {
      /* ignore */
    }
  }, [looking, day])

  return Boolean(view && view.doneCount < view.missions.length && seen !== day)
}
