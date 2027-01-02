'use client'

import {
  NEED_META,
  needsFor,
  needTone,
  needValue,
  type NeedId,
} from '@/lib/game/needs'
import type { GameState } from '@/lib/game/types'
import dynamic from 'next/dynamic'

// 3D face (three.js) loads after the page, so it isn't in every page's first JS
const AvatarPortrait = dynamic(() => import('./avatar-portrait').then((m) => m.AvatarPortrait), { ssr: false })
import { hapticTap } from './haptic'
import styles from './me-card.module.css'

/** The ring's pieces, clockwise from the top: each need keeps its own colour and turns red when it's critical. */
const NEED_COLOR = {
  hunger: '#f97316',
  energy: '#eab308',
  fun: '#ec4899',
  social: '#2f7df0',
  hygiene: '#14b8a6',
  study: '#8b5cf6',
} satisfies Partial<Record<NeedId, string>>
const RING_NEEDS = Object.keys(NEED_COLOR) as (keyof typeof NEED_COLOR)[]
/** The emoji on the avatar stands alone, so each one has to say the need without a word beside it */
const NEED_SIGN: Record<keyof typeof NEED_COLOR, string> = {
  hunger: '🍲',
  energy: '😴',
  fun: '🎉',
  social: '🤝',
  hygiene: '🧼',
  study: '📚',
}
/** Degrees left open between two pieces */
const GAP = 11

/**
 * The player's avatar at the left end of the bottom bar (play-nav.tsx keeps that space free), on every
 * screen size. Its ring is broken into one piece per need, each filled as far as that need is.
 * When a need wants attention, its emoji sits on the lower edge (amber, red when critical) and a tap opens
 * the Needs tab; otherwise a tap opens the profile.
 */
export function MeCard({
  state,
  onOpen,
  onNeeds,
}: {
  state: GameState
  onOpen: () => void
  /** Opens the profile on its Needs tab. */
  onNeeds: () => void
}) {
  const initial = (state.characterName.trim()[0] || state.username[0] || 'E').toUpperCase()
  const values = needsFor(state, RING_NEEDS).map((id) => ({ id, value: Math.max(0, Math.min(100, Math.round(needValue(state, id)))) }))
  const lowest = values.reduce((a, b) => (b.value < a.value ? b : a))
  const tone = needTone(lowest.value)
  const attention = tone !== 'good'
  const piece = 360 / values.length
  const arc = piece - GAP

  return (
    <button
      type="button"
      className={styles.meButton}
      data-coach="needs"
      onClick={() => {
        hapticTap()
        if (attention) onNeeds()
        else onOpen()
      }}
      aria-label={`Open your ${attention ? 'needs' : 'profile'}. ${values.map((n) => `${NEED_META[n.id].label} ${n.value}%`).join(', ')}`}
    >
      <span className={styles.avatar}>
        <svg className={styles.ring} viewBox="0 0 44 44" aria-hidden="true">
          {values.map(({ id, value }, i) => (
            <g key={id} transform={`rotate(${i * piece - 90 + GAP / 2} 22 22)`}>
              <circle className={styles.ringTrack} cx="22" cy="22" r="20" pathLength={360} strokeDasharray={`${arc} 360`} />
              {value > 0 ? (
                <circle
                  className={styles.ringFill}
                  cx="22"
                  cy="22"
                  r="20"
                  pathLength={360}
                  strokeDasharray={`${(arc * Math.max(value, 8)) / 100} 360`}
                  stroke={needTone(value) === 'bad' ? '#ef4444' : NEED_COLOR[id]}
                />
              ) : null}
            </g>
          ))}
        </svg>
        <span className={styles.ringInner}>
          <AvatarPortrait
            appearance={state.appearance}
            fallbackColor={state.avatarColor}
            initial={initial}
            className={styles.avatarFace}
          />
        </span>
        {attention ? (
          <span key={lowest.id} className={styles.sign} data-tone={tone}>
            {NEED_SIGN[lowest.id]}
          </span>
        ) : null}
      </span>
    </button>
  )
}
