'use client'

import { ChevronDown, MapPin, Music, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { SOUND_EVENT, setMusic, useMusicSettings } from '@/lib/audio/music'
import { useShowMapLabels } from '@/lib/game/map-labels'
import { useGfxPref, type GfxPref } from '@/lib/game/gfx-quality'
import styles from './settings-menu.module.css'

const MUTED_KEY = 'ekpoma-life-muted'

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTED_KEY) === '1'
  } catch {
    return false
  }
}

function useMuted(): [boolean, (v: boolean) => void] {
  const muted = useSyncExternalStore(
    (fn) => {
      window.addEventListener(SOUND_EVENT, fn)
      return () => window.removeEventListener(SOUND_EVENT, fn)
    },
    readMuted,
    () => false,
  )
  const set = (v: boolean) => {
    try {
      window.localStorage.setItem(MUTED_KEY, v ? '1' : '0')
    } catch {
      /* storage blocked */
    }
    window.dispatchEvent(new Event(SOUND_EVENT))
  }
  return [muted, set]
}

const GFX_NEXT: Record<GfxPref, GfxPref> = { auto: 'low', low: 'medium', medium: 'high', high: 'auto' }
const GFX_LABEL: Record<GfxPref, string> = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' }

function Tile({
  icon,
  label,
  value,
  on,
  onClick,
}: {
  icon: ReactNode
  label: string
  /** Shown instead of on/off, for a tile that steps through choices. */
  value?: string
  on: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`${styles.tile} ${on ? styles.on : ''}`}
      {...(value ? { 'aria-label': `${label}: ${value}. Tap to change` } : { role: 'switch', 'aria-checked': on, 'aria-label': label })}
      onClick={onClick}
    >
      {icon}
      <span className={styles.name}>{label}</span>
      <span className={styles.value}>{value ?? (on ? 'On' : 'Off')}</span>
    </button>
  )
}

/** Music, sound, map labels and home graphics as tiles: yellow when on (saved on this device). */
export function QuickControls() {
  const music = useMusicSettings()
  const [muted, setMuted] = useMuted()
  const [showLabels, setShowLabels] = useShowMapLabels()
  const [gfx, setGfx] = useGfxPref()
  const icon = { size: 20, strokeWidth: 2.2, 'aria-hidden': true } as const
  return (
    <div className={styles.tiles} role="group" aria-label="Quick controls">
      <Tile icon={<Music {...icon} />} label="Music" on={music.on} onClick={() => setMusic({ on: !music.on })} />
      <Tile icon={muted ? <VolumeX {...icon} /> : <Volume2 {...icon} />} label="Sound" on={!muted} onClick={() => setMuted(!muted)} />
      <Tile icon={<MapPin {...icon} />} label="Labels" on={showLabels} onClick={() => setShowLabels(!showLabels)} />
      <Tile icon={<Sparkles {...icon} />} label="Graphics" value={GFX_LABEL[gfx]} on={false} onClick={() => setGfx(GFX_NEXT[gfx])} />
    </div>
  )
}

/** Desktop: the arrow at the end of the top bar drops the same tiles down. Phones have them in top-panel.tsx. */
export function SettingsMenu() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  // Tap anywhere outside closes it
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Taps inside never reach the map underneath
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()

  return (
    <div ref={root} className={styles.root} onPointerDown={stop} onPointerUp={stop} onClick={stop}>
      <button
        type="button"
        className={styles.trigger}
        aria-label="Quick controls"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronDown size={18} strokeWidth={2.6} aria-hidden="true" />
      </button>
      {open ? (
        <div className={styles.menu}>
          <QuickControls />
        </div>
      ) : null}
    </div>
  )
}
