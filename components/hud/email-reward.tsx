'use client'

import { useEffect, useState } from 'react'
import { EmailCode } from '@/components/ict/email-code'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { useGame } from '@/hooks/use-game'
import { fetchIctAccount, naira, type IctAccount } from '@/lib/game/ict-api'

/** Reopens the sheet from Phone > Settings. */
export const EMAIL_REWARD_EVENT = 'ekpoma:email-reward'

/** An ICT challenge reward still waiting on your email: asked once per game load, until it's confirmed. */
export function EmailReward() {
  const { state, isGuest, notifyToast } = useGame()
  const [account, setAccount] = useState<IctAccount | null>(null)
  const [open, setOpen] = useState(false)
  const ready = Boolean(state) && !isGuest

  useEffect(() => {
    if (!ready) return
    let stale = false
    let wait = 0
    void fetchIctAccount().then((res) => {
      if (stale || !res.ok || !res.waiting || res.confirmed || !res.email) return
      setAccount(res)
      // One thing at a time: after the streak card, a gift, or anything else on screen
      wait = window.setInterval(() => {
        if (document.querySelector('[role="dialog"]')) return
        window.clearInterval(wait)
        setOpen(true)
      }, 1200)
    })
    const show = () => setOpen(true)
    window.addEventListener(EMAIL_REWARD_EVENT, show)
    return () => {
      stale = true
      window.clearInterval(wait)
      window.removeEventListener(EMAIL_REWARD_EVENT, show)
    }
  }, [ready])

  if (!account?.email || !open) return null
  return (
    <BottomSheet open modal onTop startExpanded desktopCard onClose={() => setOpen(false)} title={`${naira(account.waiting)} is waiting for you`} subtitle="Confirm your email to unlock it">
      <EmailCode
        email={account.email}
        amount={account.waiting}
        sent={false}
        onDone={(message) => {
          setAccount(null)
          notifyToast(message, true)
        }}
      />
    </BottomSheet>
  )
}
