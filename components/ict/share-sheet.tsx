'use client'

import { Check, Copy, Download, MessageCircle, Share2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { hapticTap } from '@/components/hud/haptic'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { challengeUrl, naira, shareExam, trackIct, type ExamResult, type LinkStats, type Shared } from '@/lib/game/ict-api'
import { drawScoreCard, type CardShape } from '@/lib/game/ict-card'
import styles from './challenge.module.css'

/** "3 friends tried it · 1 joined · Ada beat you with 17/20" */
export function linkStatsText(s: LinkStats): string | null {
  if (!s.tried) return null
  return [
    `${s.tried} ${s.tried === 1 ? 'friend has' : 'friends have'} tried`,
    s.joined ? `${s.joined} joined` : null,
    s.best ? `${s.best.name ?? 'someone'} beat you with ${s.best.score}/${s.best.total}` : 'nobody has beaten you yet',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Your score card and the ways to send it. The card is drawn here, on the phone. */
export function ShareSheet({ result, onClose }: { result: Pick<ExamResult, 'id' | 'course' | 'score' | 'total' | 'seconds' | 'place' | 'week'>; onClose: () => void }) {
  const [shared, setShared] = useState<Shared | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shape, setShape] = useState<CardShape>('square')
  const [cards, setCards] = useState<Partial<Record<CardShape, { blob: Blob; url: string }>>>({})
  const [copied, setCopied] = useState(false)
  const { id, course, score, total, seconds, place, week } = result

  const ask = () => {
    setError(null)
    void shareExam(id).then((res) => (res.ok ? setShared(res) : setError(res.error)))
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per result
  useEffect(ask, [id])

  const url = shared ? challengeUrl(shared.code) : ''
  useEffect(() => {
    if (!shared || cards[shape]) return
    let stale = false
    void drawScoreCard(shape, { name: shared.name, course, score, total, seconds, place, week, code: shared.code, address: url.replace(/^https?:\/\//, '') })
      .then((blob) => (stale ? undefined : setCards((all) => ({ ...all, [shape]: { blob, url: URL.createObjectURL(blob) } }))))
      // No picture on this phone: the link still works
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [shared, shape, cards, url, course, score, total, seconds, place, week])

  const text = `I scored ${score}/${total} in ${course}. Think you can beat me? ${url}`
  const card = cards[shape]
  const file = card ? new File([card.blob], `ekpoma-life-${course.toLowerCase()}.jpg`, { type: 'image/jpeg' }) : null

  const copy = async () => {
    if (!shared) return
    trackIct('share_tapped', shared.code, 'copy')
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Your browser blocked copying. The link is written above.')
    }
  }
  const share = async () => {
    if (!shared) return
    hapticTap()
    if (!navigator.share) return whatsapp()
    trackIct('share_tapped', shared.code, 'share')
    try {
      await navigator.share(file && navigator.canShare?.({ files: [file] }) ? { text, files: [file] } : { text })
    } catch {
      /* closed without sending */
    }
  }
  const whatsapp = () => {
    if (!shared) return
    trackIct('share_tapped', shared.code, 'whatsapp')
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }
  const stats = shared ? linkStatsText(shared.stats) : null

  return (
    <BottomSheet open modal onTop startExpanded desktopCard onClose={onClose} title="Challenge your friends" subtitle={shared ? `You both get ${naira(shared.reward)}` : 'Making your link…'} className={styles.sheet}>
      <div className={styles.preview} data-shape={shape}>
        {card ? <img src={card.url} alt={`Your card: ${score}/${total} in ${course}`} /> : <span className={styles.drawing}>{error ? 'No card yet' : 'Drawing your card…'}</span>}
      </div>
      <div className={styles.shapes} role="radiogroup" aria-label="Card shape">
        {(['square', 'story'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={shape === s} onClick={() => setShape(s)}>
            {s === 'square' ? 'Chat' : 'Status'}
          </button>
        ))}
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}{' '}
          {shared ? null : (
            <button type="button" className={styles.link} onClick={ask}>
              Try again
            </button>
          )}
        </p>
      ) : null}
      {shared ? <p className={styles.address}>{url.replace(/^https?:\/\//, '')}</p> : null}
      <button type="button" className={styles.primary} disabled={!shared} onClick={() => void share()}>
        <Share2 size={18} aria-hidden="true" /> Share
      </button>
      <div className={styles.ways}>
        <button type="button" disabled={!shared} onClick={whatsapp}>
          <MessageCircle size={18} aria-hidden="true" /> WhatsApp
        </button>
        <button type="button" disabled={!shared} onClick={() => void copy()}>
          {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copied ? 'Copied' : 'Copy link'}
        </button>
        <a
          href={card?.url}
          download={file?.name}
          aria-disabled={!card}
          onClick={() => {
            if (shared) trackIct('share_tapped', shared.code, 'save')
          }}
        >
          <Download size={18} aria-hidden="true" /> Picture
        </a>
      </div>
      <p className={styles.small}>{stats ?? 'For each new friend who joins and confirms their email, up to 5 a day.'}</p>
    </BottomSheet>
  )
}
