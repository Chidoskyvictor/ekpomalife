'use client'

import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react'
import { useEffect, type RefObject } from 'react'
import { hapticTap } from '@/components/hud/haptic'
import { nearbyVoice, useNearbyVoice } from '@/components/hud/nearby-voice-store'
import { PlayerFace } from '@/components/look/player-face'
import { useGame } from '@/hooks/use-game'
import type { Peer } from '@/lib/game/club-live'
import styles from './desk-voice.module.css'

/**
 * Talking at the computers: your mic, and whether you hear the people near you (off = nobody, so you can focus).
 * Whoever is speaking shows up beside the buttons. Both off until you tap: the microphone is never opened for you.
 */
export function DeskVoice({ peers, inline = false }: { peers: RefObject<Map<string, Peer>>; /** In the full page's header. */ inline?: boolean }) {
  const { state, notifyToast } = useGame()
  const v = useNearbyVoice()
  const on = Boolean(v.seat)
  const me = state?.username

  // The voice stays up while this is on screen
  useEffect(() => {
    nearbyVoice.shownChange(1)
    return () => nearbyVoice.shownChange(-1)
  }, [])
  useEffect(() => {
    if (on) return
    const look = () => void nearbyVoice.refreshCount()
    look()
    const id = window.setInterval(look, 15_000)
    return () => window.clearInterval(id)
  }, [on])

  const err = (text: string) => notifyToast(text, false)
  const mic = () => {
    hapticTap()
    if (on) void nearbyVoice.toggleMic()
    else void nearbyVoice.join(err, undefined, true)
  }
  const hear = () => {
    hapticTap()
    if (on) nearbyVoice.leave()
    else void nearbyVoice.join(err)
  }
  const speaking = v.speaking.slice(0, 3)

  return (
    <div className={inline ? `${styles.dock} ${styles.inline}` : styles.dock}>
      <div className={styles.buttons} role="group" aria-label="Voice">
        <button type="button" className={styles.button} data-on={v.micOn} aria-pressed={v.micOn} disabled={v.busy} aria-label={v.micOn ? 'Turn your mic off' : 'Turn your mic on'} title={v.micOn ? 'Mic on' : 'Mic off'} onClick={mic}>
          {v.micOn ? <Mic size={20} aria-hidden="true" /> : <MicOff size={20} aria-hidden="true" />}
        </button>
        <button type="button" className={styles.button} data-hear={on} aria-pressed={on} disabled={v.busy} aria-label={on ? 'Stop hearing people near you' : 'Hear people near you'} title={on ? 'You hear people near you' : 'You hear nobody'} onClick={hear}>
          {on ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
          {!on && v.count ? <span className={styles.badge}>{v.count > 9 ? '9+' : v.count}</span> : null}
        </button>
      </div>
      <div className={styles.speaking} aria-live="off">
        {speaking.map((p) => {
          const you = p.name === me
          return (
            <span key={p.id} className={styles.speaker} title={you ? 'You' : p.name}>
              <PlayerFace look={you ? state?.appearance : peers.current.get(p.id)?.appearance} color="#1f55c4" label={p.name} size={28} />
              <span className={styles.name}>{you ? 'You' : p.name}</span>
              <span className={styles.bars} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </span>
          )
        })}
      </div>
    </div>
  )
}
