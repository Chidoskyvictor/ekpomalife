'use client'

import { COMPACT_FROM, compactNaira } from '@/lib/game/live'
import NumberFlow from '@number-flow/react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { TextShimmer } from '@/components/arc/text-shimmer/text-shimmer'
import {
  calendarForDay,
  PERIOD_CLOCK,
} from '@/lib/game/needs'
import { useWatClock } from '@/lib/game/wat-clock'
import type { GameState } from '@/lib/game/types'
import hudStyles from './life-hud.module.css'
import { SettingsMenu } from './settings-menu'
import { SiteStats } from './site-stats'
import { SkyDisc } from './sky-disc'
import styles from './top-bar.module.css'

const spring = { type: 'spring' as const, stiffness: 400, damping: 32 }

export function StatusBar({
  state,
  cashLoading,
  onShop,
  onRetry,
  panel,
}: {
  /** Null while waiting on GET /game/state — chrome still paints. */
  state: GameState | null
  /** True while balance is still coming from the server. */
  cashLoading?: boolean
  onShop: () => void
  onRetry?: () => void
  /** Phones: the middle piece opens the drop-down panel; `fresh` puts the yellow dot on it. */
  panel: { open: boolean; fresh: boolean; onToggle: () => void }
}) {
  const reduced = useReducedMotion() ?? false
  // Last balance shown (null until the real one arrives, so loading it never reads as a gain)
  const prev = useRef<number | null>(cashLoading ? null : (state?.cash ?? null))
  const [delta, setDelta] = useState<number | null>(null)
  // The ±₦ float sits outside the bar, placed over the money chip
  const stackRef = useRef<HTMLDivElement>(null)
  const chipRef = useRef<HTMLDivElement>(null)
  const [deltaPos, setDeltaPos] = useState<{ left: number; top: number; above: boolean } | null>(null)
  const autoRetried = useRef(false)

  // Real WAT time, ticking on the device (dev: ?time=21:30 previews another hour)
  const wat = useWatClock()
  const period = wat.period
  const clock = PERIOD_CLOCK[period]
  const cal = calendarForDay(state?.day ?? 1)
  const [clockText, half] = wat.timeLabel.split(' ')
  const waitingOnCash = Boolean(cashLoading) || !state
  const cashLabel =
    state != null ? compactNaira(state.cash) : '₦·····'

  useEffect(() => {
    if (state == null || cashLoading) return
    if (prev.current == null) {
      prev.current = state.cash
      return
    }
    const change = state.cash - prev.current
    prev.current = state.cash
    if (!change) return
    setDelta(change)
    const stack = stackRef.current?.getBoundingClientRect()
    const chip = chipRef.current?.getBoundingClientRect()
    if (stack && chip) {
      // Above the chip when there is room on screen, else just under it; never over the digits
      const above = chip.top >= 22
      setDeltaPos({
        left: chip.left - stack.left + chip.width / 2,
        top: (above ? chip.top - 4 : chip.bottom + 4) - stack.top,
        above,
      })
    }
    const timer = window.setTimeout(() => setDelta(null), 1600)
    return () => window.clearTimeout(timer)
  }, [state, cashLoading])

  // Balance failed: retry once on its own after 3s (the Retry button stays for more tries)
  const loadFailed = Boolean(onRetry) && !cashLoading && !state
  useEffect(() => {
    if (state) autoRetried.current = false
    if (!loadFailed || autoRetried.current || !onRetry) return
    const timer = window.setTimeout(() => {
      autoRetried.current = true
      onRetry()
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [loadFailed, onRetry, state])

  const onPlus = () => {
    // Stay visually active; top-up sheet only opens once life state is ready.
    if (!state || cashLoading) return
    onShop()
  }

  return (
    <div className={hudStyles.statusStack} ref={stackRef}>
      <header className={styles.bar} data-rich={(state?.cash ?? 0) >= 10_000_000} aria-label="Status">
        <span className={`${styles.pill} ${styles.sky}`}>
          <SkyDisc sky={clock.sky} />
          <span className={styles.date}>{cal.label}</span>
          <strong>
            {clockText}
            <span className={styles.half}> {half}</span>
          </strong>
        </span>

        <SiteStats panel={panel} />

        <div className={`${styles.pill} ${styles.money}`} ref={chipRef}>
          {loadFailed ? (
            <button type="button" className={styles.retry} aria-label="Couldn't load your money. Retry" onClick={onRetry}>
              Retry ₦
            </button>
          ) : waitingOnCash ? (
            <span aria-label={state ? 'Confirming balance' : 'Loading balance'}>
              <TextShimmer active className={styles.shimmer}>
                {cashLabel}
              </TextShimmer>
            </span>
          ) : state ? (
            <NumberFlow
              value={state.cash}
              prefix="₦"
              format={
                state.cash >= COMPACT_FROM
                  ? { notation: 'compact', maximumFractionDigits: 1 }
                  : { maximumFractionDigits: 0 }
              }
              locales="en-NG"
              className={styles.cash}
            />
          ) : null}
          <button type="button" className={styles.plus} aria-label="Open top-up" onClick={onPlus}>
            <Plus size={18} strokeWidth={2.6} aria-hidden="true" />
          </button>
        </div>

        {/* Desktop only: on phones these are in the drop-down panel */}
        <span className={styles.desk}>
          <SettingsMenu />
        </span>
      </header>

      <AnimatePresence>
        {delta !== null && state && deltaPos ? (
          <motion.span
            key={`${delta}-${state.cash}`}
            className={`${hudStyles.cashDelta} ${delta > 0 ? hudStyles.cashUp : hudStyles.cashDown}`}
            style={{
              left: deltaPos.left,
              top: deltaPos.top,
              translate: deltaPos.above ? '-50% -100%' : '-50% 0',
            }}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: deltaPos.above ? 6 : -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: deltaPos.above ? -10 : 10 }}
            transition={reduced ? { duration: 0 } : spring}
          >
            {delta > 0 ? '+' : '−'}{compactNaira(Math.abs(delta))}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
