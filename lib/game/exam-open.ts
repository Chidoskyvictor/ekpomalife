'use client'

import { useSyncExternalStore } from 'react'

/** Are you at an ICT computer? The HUD steps aside and story cards wait until you've left it. */
let open = false
const listeners = new Set<() => void>()

export function setExamOpenFlag(next: boolean) {
  if (next === open) return
  open = next
  listeners.forEach((l) => l())
}

export function useExamOpenFlag(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
    () => false,
  )
}
