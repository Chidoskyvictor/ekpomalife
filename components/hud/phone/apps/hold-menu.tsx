'use client'

import { ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import styles from './hold-menu.module.css'

export type HoldItem = {
  label: string
  icon?: ReactNode
  danger?: boolean
  /** Opens another page of the menu in the same place (a confirm, a list of reasons)… */
  next?: HoldPage
  /** …or does it and closes. */
  run?: () => void
}
export type HoldPage = { title?: string; note?: string; items: HoldItem[] }

const HOLD_MS = 420

/** Press and hold (or right-click) on a row. A scroll or a swipe cancels it, and the tap that follows a hold is swallowed. */
export function useHold(onHold: (el: HTMLElement) => void) {
  const st = useRef({ timer: 0, x: 0, y: 0, held: false })
  useEffect(() => () => window.clearTimeout(st.current.timer), [])
  const cancel = () => window.clearTimeout(st.current.timer)
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      const cur = st.current
      cur.held = false
      if (e.pointerType === 'mouse') return
      const el = e.currentTarget
      cur.x = e.clientX
      cur.y = e.clientY
      cancel()
      cur.timer = window.setTimeout(() => {
        cur.held = true
        navigator.vibrate?.(12)
        onHold(el)
      }, HOLD_MS)
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      if (Math.abs(e.clientX - st.current.x) > 8 || Math.abs(e.clientY - st.current.y) > 8) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: ReactMouseEvent<HTMLElement>) => {
      e.preventDefault()
      cancel()
      if (!st.current.held) onHold(e.currentTarget)
    },
    onClickCapture: (e: ReactMouseEvent<HTMLElement>) => {
      if (!st.current.held) return
      st.current.held = false
      e.stopPropagation()
      e.preventDefault()
    },
  }
}

/**
 * What you held lifts off the page with its menu: reactions above, actions below, the rest dimmed.
 * Lives inside the phone's screen (its parent must be positioned). Tap outside or Escape closes it.
 */
export function HoldMenu({
  anchor,
  side,
  label,
  row = false,
  page,
  emojis,
  picked,
  onEmoji,
  onClose,
}: {
  anchor: HTMLElement
  /** Which edge the menu lines up with. */
  side: 'left' | 'right'
  label: string
  /** A row of a list (no background of its own): lift it as a full-width card. */
  row?: boolean
  page: HoldPage
  emojis?: readonly string[]
  /** The reaction you already gave (tapping it again takes it back). */
  picked?: string
  onEmoji?: (emoji: string) => void
  onClose: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const lifted = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const openedAt = useRef(0)
  const [shown, setShown] = useState<HoldPage>(page)
  const [top, setTop] = useState<number | null>(null)
  const close = useRef(onClose)
  close.current = onClose

  // A still copy of what was held, drawn exactly where it is
  useLayoutEffect(() => {
    const box = lifted.current
    if (!box) return
    const copy = anchor.cloneNode(true) as HTMLElement
    copy.removeAttribute('data-mid')
    copy.style.width = row ? '100%' : `${Math.ceil(anchor.getBoundingClientRect().width)}px`
    copy.style.maxWidth = '100%'
    copy.style.transform = ''
    box.replaceChildren(copy)
    openedAt.current = performance.now()
  }, [anchor, row])

  // As close to its own place as fits: everything stays on the screen, above the message box
  useLayoutEffect(() => {
    const host = root.current
    if (!host || !lifted.current || !panel.current) return
    const screen = host.getBoundingClientRect()
    const from = anchor.getBoundingClientRect()
    const above = bar.current ? bar.current.offsetHeight + 8 : 0
    const below = panel.current.offsetHeight + 8
    const room = screen.height - 20
    lifted.current.style.maxHeight = `${Math.max(60, room - above - below)}px`
    const all = above + lifted.current.offsetHeight + below
    setTop(Math.max(10, Math.min(from.top - screen.top - above, screen.height - all - 10)))
  }, [anchor, shown])

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    panel.current?.querySelector('button')?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation() // the phone closes on Escape too
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  return (
    <div ref={root} className={styles.layer} role="dialog" aria-modal="true" aria-label={label}>
      <button
        type="button"
        className={styles.dim}
        aria-label="Close"
        tabIndex={-1}
        onClick={() => {
          // The finger that held may lift on top of this: not a tap outside
          if (performance.now() - openedAt.current > 300) onClose()
        }}
      />
      <div className={`${styles.stack} ${side === 'right' ? styles.right : ''}`} style={{ top: top ?? 0, visibility: top == null ? 'hidden' : undefined }}>
        {emojis && onEmoji ? (
          <div ref={bar} className={styles.emojis} role="group" aria-label="React">
            {emojis.map((emoji, i) => (
              <button
                key={emoji}
                type="button"
                className={`${styles.emoji} ${picked === emoji ? styles.emojiOn : ''}`}
                style={{ animationDelay: `${i * 22}ms` }}
                aria-label={picked === emoji ? `Take back ${emoji}` : `React ${emoji}`}
                aria-pressed={picked === emoji}
                onClick={() => {
                  navigator.vibrate?.(8)
                  onEmoji(emoji)
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        ) : null}
        <div ref={lifted} className={`${styles.lifted} ${row ? styles.liftedRow : ''}`} aria-hidden="true" inert />
        <div ref={panel} className={styles.panel} role="menu">
          {shown.title ? <p className={styles.title}>{shown.title}</p> : null}
          {shown.note ? <p className={styles.note}>{shown.note}</p> : null}
          {shown.items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`${styles.item} ${item.danger ? styles.danger : ''}`}
              onClick={() => {
                if (item.next) setShown(item.next)
                else {
                  onClose()
                  item.run?.()
                }
              }}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.next ? <ChevronRight className={styles.more} size={16} aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
