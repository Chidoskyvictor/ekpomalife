'use client'

import NumberFlow from '@number-flow/react'
import { useEffect, useRef, useState } from 'react'
import {
  DATA_BUNDLES,
  WALLPAPERS,
  type DataBundleId,
  type PhoneState,
  type WallpaperId,
} from '@/lib/game/phone'
import { fetchChatSettings, saveChatSettings } from '@/lib/game/hostels-api'
import { EMAIL_REWARD_EVENT } from '@/components/hud/email-reward'
import { fetchIctAccount, naira } from '@/lib/game/ict-api'
import { fetchFamily, saveHideStatus } from '@/lib/game/family-api'
import { notificationsSupported, setNotifications, useNotificationsOn } from '@/lib/notify'
import { replayTour } from '@/lib/game/coach-api'
import { setThemePref, useThemePref, type ThemePref } from '@/lib/theme'
import phoneStyles from '../phone.module.css'
import styles from './settings-app.module.css'

export function SettingsApp({
  phone,
  cash,
  placeId,
  onWallpaper,
  onBuyData,
  onCharge,
}: {
  phone: PhoneState
  cash: number
  placeId: string | null
  onWallpaper: (id: WallpaperId) => Promise<void>
  onBuyData: (id: DataBundleId) => Promise<{ ok: boolean; error?: string; message?: string }>
  onCharge: (action: 'start' | 'stop') => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const pendingKey = useRef<string | null>(null)

  return (
    <div>
      <EmailToConfirm />
      <h3 className={phoneStyles.sectionTitle}>Wallpaper</h3>
      <div className={styles.swatchRow}>
        {(Object.keys(WALLPAPERS) as WallpaperId[]).map((id) => (
          <button
            key={id}
            type="button"
            className={`${styles.swatch} ${phone.wallpaper === id ? styles.swatchActive : ''}`}
            style={{ background: WALLPAPERS[id].css }}
            aria-label={WALLPAPERS[id].label}
            disabled={busy}
            onClick={() => {
              void (async () => {
                setBusy(true)
                await onWallpaper(id)
                setBusy(false)
              })()
            }}
          />
        ))}
      </div>

      <h3 className={phoneStyles.sectionTitle}>
        Data · <NumberFlow value={phone.dataMb} suffix="MB" />
      </h3>
      <ul className={phoneStyles.list}>
        {DATA_BUNDLES.map((bundle) => (
          <li key={bundle.id} className={phoneStyles.listItem}>
            <div>
              <p className={phoneStyles.promoTitle} style={{ color: 'var(--ink)', margin: 0 }}>
                {bundle.label}
              </p>
              <p className={phoneStyles.listMeta}>₦{bundle.price}</p>
            </div>
            <button
              type="button"
              className={phoneStyles.smallPill}
              disabled={busy}
              onClick={() => {
                void (async () => {
                  setBusy(true)
                  pendingKey.current = bundle.id
                  const res = await onBuyData(bundle.id)
                  setMsg(res.ok ? (res.message ?? 'Data loaded.') : (res.error ?? 'Could not buy data.'))
                  setBusy(false)
                })()
              }}
            >
              Buy
            </button>
          </li>
        ))}
      </ul>
      <p className={phoneStyles.listMeta}>
        Cash <NumberFlow value={cash} prefix="₦" format={{ maximumFractionDigits: 0 }} />
      </p>

      <h3 className={phoneStyles.sectionTitle}>Notifications</h3>
      <NotificationsToggle onMessage={setMsg} />

      <h3 className={phoneStyles.sectionTitle}>Help</h3>
      <ReplayTutorial onMessage={setMsg} />

      <h3 className={phoneStyles.sectionTitle}>Privacy</h3>
      <ReadReceiptsToggle onMessage={setMsg} />
      <HideStatusToggle onMessage={setMsg} />

      {msg ? <p className={phoneStyles.listMeta}>{msg}</p> : null}

      <h3 className={phoneStyles.sectionTitle}>Credits</h3>
      <p className={phoneStyles.listMeta}>
        Ride distances and times use map data ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          OpenStreetMap contributors
        </a>
        . App icons: Fluent Emoji by Microsoft.
      </p>
    </div>
  )
}

/** Light / Dark / Auto (follows the device). Saved on this device only. */
/** Only there while an ICT reward waits on your email. */
function EmailToConfirm() {
  const [waiting, setWaiting] = useState(0)
  useEffect(() => {
    let stale = false
    void fetchIctAccount().then((res) => (res.ok && !res.confirmed && !stale ? setWaiting(res.waiting) : undefined))
    return () => {
      stale = true
    }
  }, [])
  if (!waiting) return null
  return (
    <>
      <h3 className={phoneStyles.sectionTitle}>Email</h3>
      <button type="button" className={phoneStyles.smallPill} onClick={() => window.dispatchEvent(new Event(EMAIL_REWARD_EVENT))}>
        Confirm it to unlock {naira(waiting)}
      </button>
    </>
  )
}

function ThemeChoice() {
  const pref = useThemePref()
  const options: { id: ThemePref; label: string }[] = [
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'auto', label: 'Auto' },
  ]
  return (
    <div role="radiogroup" aria-label="Theme" className={styles.themeRow}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={pref === o.id}
          className={`${styles.themeBtn} ${pref === o.id ? styles.themeBtnOn : ''}`}
          onClick={() => setThemePref(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Settings → Replay tutorial: the tour starts again (and shows when the phone closes). */
function ReplayTutorial({ onMessage }: { onMessage: (msg: string | null) => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <ul className={phoneStyles.list}>
      <li className={phoneStyles.listItem}>
        <div>
          <p className={phoneStyles.promoTitle} style={{ color: 'var(--ink)', margin: 0 }}>
            Replay tutorial
          </p>
          <p className={phoneStyles.listMeta}>Show the quick tour again</p>
        </div>
        <button
          type="button"
          className={phoneStyles.smallPill}
          disabled={busy}
          onClick={() => {
            void (async () => {
              setBusy(true)
              const ok = await replayTour()
              onMessage(ok ? 'Close the phone to start the tour.' : 'Could not start the tour. Try again.')
              setBusy(false)
            })()
          }}
        >
          Replay
        </button>
      </li>
    </ul>
  )
}

/** Background notifications (new chats, challenges). The permission prompt only follows this tap. */
function NotificationsToggle({ onMessage }: { onMessage: (msg: string | null) => void }) {
  const on = useNotificationsOn()
  const [busy, setBusy] = useState(false)
  if (!notificationsSupported()) return <p className={phoneStyles.listMeta}>This browser can&apos;t show notifications.</p>
  return (
    <ul className={phoneStyles.list}>
      <li className={phoneStyles.listItem}>
        <div>
          <p className={phoneStyles.promoTitle} style={{ color: 'var(--ink)', margin: 0 }}>
            Background notifications
          </p>
          <p className={phoneStyles.listMeta}>New messages and challenges while the game is minimised</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          className={phoneStyles.smallPill}
          disabled={busy}
          onClick={() => {
            void (async () => {
              setBusy(true)
              onMessage(await setNotifications(!on))
              setBusy(false)
            })()
          }}
        >
          {on ? 'On' : 'Off'}
        </button>
      </li>
    </ul>
  )
}

/** Blue ticks in Messages. Off = nobody sees when you read, and you don't see when they read yours. Saved on the server. */
function ReadReceiptsToggle({ onMessage }: { onMessage: (msg: string | null) => void }) {
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let cancelled = false
    void fetchChatSettings().then((res) => {
      if (!cancelled) setOn(res.ok ? res.readReceipts : true)
    })
    return () => {
      cancelled = true
    }
  }, [])
  return (
    <ul className={phoneStyles.list}>
      <li className={phoneStyles.listItem}>
        <div>
          <p className={phoneStyles.promoTitle} style={{ color: 'var(--ink)', margin: 0 }}>
            Read receipts
          </p>
          <p className={phoneStyles.listMeta}>If off, you won’t send or see blue ticks. Delivered still shows.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on ?? true}
          className={phoneStyles.smallPill}
          disabled={busy || on === null}
          onClick={() => {
            void (async () => {
              const next = !(on ?? true)
              setBusy(true)
              const res = await saveChatSettings(next)
              if (res.ok) setOn(res.readReceipts)
              else onMessage(res.error)
              setBusy(false)
            })()
          }}
        >
          {on === null ? '…' : on ? 'On' : 'Off'}
        </button>
      </li>
    </ul>
  )
}

/** Hide “In a relationship / Single” on your player card. Saved on the server. */
function HideStatusToggle({ onMessage }: { onMessage: (msg: string | null) => void }) {
  const [hidden, setHidden] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let cancelled = false
    void fetchFamily().then((res) => {
      if (!cancelled) setHidden(res.ok ? res.hideStatus : false)
    })
    return () => {
      cancelled = true
    }
  }, [])
  return (
    <ul className={phoneStyles.list}>
      <li className={phoneStyles.listItem}>
        <div>
          <p className={phoneStyles.promoTitle} style={{ color: 'var(--ink)', margin: 0 }}>
            Hide relationship status
          </p>
          <p className={phoneStyles.listMeta}>If on, your card won’t say “In a relationship” or “Single”.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={hidden ?? false}
          className={phoneStyles.smallPill}
          disabled={busy || hidden === null}
          onClick={() => {
            void (async () => {
              setBusy(true)
              const res = await saveHideStatus(!(hidden ?? false))
              if (res.ok) setHidden(res.hideStatus)
              else onMessage(res.error)
              setBusy(false)
            })()
          }}
        >
          {hidden === null ? '…' : hidden ? 'On' : 'Off'}
        </button>
      </li>
    </ul>
  )
}
