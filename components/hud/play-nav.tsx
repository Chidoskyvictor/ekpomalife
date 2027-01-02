'use client'

import { Armchair, House, Map } from 'lucide-react'
import styles from './play-nav.module.css'

export type PlayTab = 'home' | 'buy' | 'map' | 'phone'

const TABS = [
  { id: 'home', label: 'Home', Icon: House },
  { id: 'buy', label: 'Buy', Icon: Armchair },
  { id: 'map', label: 'Map', Icon: Map },
] as const

/** Low-poly handset: flat faces, no gradient. */
function Handset({ lowBattery }: { lowBattery?: boolean }) {
  return (
    <svg className={styles.handset} viewBox="0 0 30 38" aria-hidden="true">
      <path d="M8 1h16l3 3v30l-3 3H8l-3-3V4z" fill="#0d1729" />
      <path d="M7.5 5.5h17v26h-17z" fill="#2f6bf0" />
      <path d="M7.5 5.5h17L7.5 24z" fill="#5bc8f0" />
      <path d="M11 13h10v7h-5l-3 3v-3h-2z" fill={lowBattery ? '#ff6b5e' : '#ffc23a'} />
      <path d="M13 34h6" stroke="#a9b6cc" strokeWidth="1.5" />
    </svg>
  )
}

/**
 * The bottom bar: Home, Buy and Map in a slim pill (only the current one shows its name) and the phone
 * on its own circle. The avatar from me-card.tsx sits in the space kept free on the left.
 */
export function PlayNav({
  value,
  onValueChange,
  badges,
  phoneBatteryLow,
}: {
  value: PlayTab
  onValueChange: (value: PlayTab) => void
  badges?: Partial<Record<PlayTab, number>>
  phoneBatteryLow?: boolean
}) {
  const unread = badges?.phone ?? 0
  return (
    <nav className={styles.nav} aria-label="Play">
      <div className={styles.bar}>
        {TABS.map(({ id, Icon, label }) => {
          const active = value === id
          return (
            <button
              key={id}
              type="button"
              data-coach={`nav-${id}`}
              aria-current={active ? 'page' : undefined}
              aria-label={label}
              className={`${styles.tab} ${active ? styles.active : ''}`}
              onClick={() => onValueChange(id)}
            >
              <Icon aria-hidden="true" strokeWidth={2.2} />
              {active ? <span className={styles.label}>{label}</span> : null}
            </button>
          )
        })}
      </div>
      <button
        type="button"
        data-coach="nav-phone"
        aria-label={unread > 0 ? `Phone, ${unread} new` : 'Phone'}
        aria-expanded={value === 'phone'}
        className={`${styles.phone} ${value === 'phone' ? styles.phoneOpen : ''}`}
        onClick={() => onValueChange('phone')}
      >
        <Handset lowBattery={phoneBatteryLow} />
        {unread > 0 ? (
          <span className={styles.badge} aria-hidden="true">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>
    </nav>
  )
}
