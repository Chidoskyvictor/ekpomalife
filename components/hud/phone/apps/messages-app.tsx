'use client'

import { PlayerFace } from '@/components/look/player-face'
import { Bell, Check, CheckCheck, DoorOpen, Heart, Home, MoreHorizontal, Phone, Reply, Search, Send, Smile, Plus, User, Users, X, Lock, Mic, ChevronUp, Trash2, Copy, Ban, Flag, Mail, Pin, PinOff, ShieldOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { PlayerProfilePanel } from '@/components/profile/player-profile-panel'
import { forgetChat, tickFor, useChat, type Tick } from '@/hooks/use-chat'
import { useGameOptional } from '@/hooks/use-game'
import { calls } from '@/components/hud/call-host'
import { announceFamilyChange, sendFamilyRequest } from '@/lib/game/family-api'
import { refreshChatUnread, useChatUnread } from '@/hooks/use-chat-unread'
import { useMyHostel } from '@/hooks/use-hostel'
import {
  CHAT_MESSAGE_MAX,
  REACTION_EMOJIS,
  TRANSFER_MAX,
  TRANSFER_MIN,
  clearChat,
  fetchChats,
  fetchNeighbours,
  markChatRead,
  openDirectChat,
  pinChat,
  searchPlayers,
  type ChatMessage,
  type ChatReaction,
  type ChatSender,
  type ChatSummary,
  type Neighbour,
  type PlayerCard,
} from '@/lib/game/hostels-api'
import { reportPlayer, setBlock } from '@/lib/game/interactions'
import { PHONE_APPS, type PhoneAppId } from '@/lib/game/phone'
import { STICKERS, stickerById } from '@/lib/game/stickers'
import { OPEN_CHAT_EVENT, takePendingChat } from '@/lib/game/open-chat'
import { requestOpenGames } from '@/lib/game/open-games'
import type { PhoneNotificationsResponse } from '@/lib/game/phone-api'
import { FamilyRequestCard } from './family-request-card'
import { AttachButton, AttachSheet, parsePhoto, PhotoBubble, PhotoPreview, PhotoViewer, shrinkPhoto, type PhotoDraft } from './photo-chat'
import photoStyles from './photo-chat.module.css'
import { goingTo, Screen } from './chat-motion'
import motion from './chat-motion.module.css'
import { HoldMenu, useHold, type HoldItem, type HoldPage } from './hold-menu'
import { canRecordVoice, clock, useVoiceRecorder, VoiceBubble, VOICE_MAX_MS } from './voice-note'
import { AppHeader, BackButton } from '../app-header'
import { AppError, AppLoading } from '../app-state'
import styles from './messages.module.css'

type GameNotification = PhoneNotificationsResponse['items'][number]

type View =
  | { name: 'list' }
  | { name: 'notifications' }
  | { name: 'chat'; chat: ChatSummary }
  | { name: 'neighbours'; chat: ChatSummary }
  | { name: 'profile'; userId: string; back: View }

// —— Small helpers ——

/** iMessage-style stamp: time today, "Yesterday", weekday this week, else a short date. */
function stamp(iso: string) {
  const date = new Date(iso)
  const now = new Date()
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86_400_000)
  try {
    if (days <= 0) return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
    if (days === 1) return 'Yesterday'
    if (days < 7) return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date)
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(date)
  } catch {
    return ''
  }
}

function clockTime(iso: string) {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
  } catch {
    return ''
  }
}

/** "online" within 5 minutes, else "last seen …". */
function seenLabel(iso: string | null | undefined): { online: boolean; text: string } | null {
  if (!iso) return null
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (mins < 5) return { online: true, text: 'online' }
  if (mins < 60) return { online: false, text: `last seen ${mins}m ago` }
  const hours = Math.floor(mins / 60)
  if (hours < 24) return { online: false, text: `last seen ${hours}h ago` }
  const days = Math.floor(hours / 24)
  return { online: false, text: days === 1 ? 'last seen yesterday' : `last seen ${days}d ago` }
}

/** Blue verified tick shown next to the Support account's name. */
function VerifiedTick({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="Verified" style={{ marginLeft: 4, verticalAlign: '-2px', flex: 'none' }}>
      <path d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3-1-3 2.6-1.9 1-3 3.2.1z" fill="#f5b301" />
      <path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Avatar({ person, size = 32 }: { person: ChatSender; size?: number }) {
  // The Support account has a real picture, not a character face
  if (person.avatar.image) {
    return <img className={styles.avatar} src={person.avatar.image} alt="" draggable={false} style={{ width: size, height: size, borderRadius: 999, flex: 'none', objectFit: 'cover' }} aria-hidden="true" />
  }
  // Their character's face (falls back to the coloured initial while it's drawn)
  return <PlayerFace className={styles.avatar} look={person.avatar.look} color={person.avatar.color} label={person.displayName} size={size} />
}

const SEEN_KEY = 'ekpoma-notifications-seen'

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function writeSeen(ids: string[]) {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-200)))
  } catch {
    /* ignore */
  }
}

// —— App ——

/** Phone → Messages. Hostel chat pinned on top (can't unpin); one-to-one chats by @username. */
export function MessagesApp({
  onHome,
  notifications,
  onOpenApp,
  supportMode = false,
}: {
  onHome: () => void
  notifications: GameNotification[]
  onOpenApp: (id: PhoneAppId) => void
  /** The Support inbox: no visiting or inviting (the account has no place). */
  supportMode?: boolean
}) {
  const { hostel } = useMyHostel()
  // Last list seen (this visit) shows at once on reopen; a fresh one replaces it when it lands
  const [chats, setChatsState] = useState<ChatSummary[] | null>(() => lastChats)
  const setChats = (next: ChatSummary[]) => {
    lastChats = next
    setChatsState(next)
  }
  const [view, show] = useState<View>(() => {
    const chat = takePendingChat()
    return chat ? { name: 'chat', chat } : { name: 'list' }
  })
  const depth = (v: View) => (v.name === 'list' ? 0 : v.name === 'chat' || v.name === 'notifications' ? 1 : 2)
  const setView = (next: View) => {
    goingTo(depth(next) < depth(view) ? 'back' : 'in')
    show(next)
  }
  // Asked to open a chat while Messages is already showing
  useEffect(() => {
    const onOpenChat = () => {
      const chat = takePendingChat()
      if (!chat) return
      goingTo('in')
      show({ name: 'chat', chat })
    }
    window.addEventListener(OPEN_CHAT_EVENT, onOpenChat)
    return () => window.removeEventListener(OPEN_CHAT_EVENT, onOpenChat)
  }, [])
  // One search for both: your chats, and players you haven't messaged yet
  const [filter, setFilter] = useState('')
  const [adding, setAdding] = useState(false)
  const searchBox = useRef<HTMLInputElement>(null)
  const handle = filter.trim().replace(/^@+/, '')
  const people = usePeopleSearch(handle)
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  const totalUnread = useChatUnread()

  useEffect(() => setSeen(readSeen()), [])
  const unseenNotifications = notifications.filter((n) => !seen.has(n.id)).length

  const loadChats = useCallback(async () => {
    const res = await fetchChats()
    if (res.ok) setChats(res.chats)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setChats only writes state and the module cache
  }, [])

  useEffect(() => {
    if (view.name === 'list') void loadChats()
  }, [view.name, loadChats, totalUnread, hostel?.id])

  const openChat = (chat: ChatSummary) => setView({ name: 'chat', chat })
  /** The person being held in the list, and the row to lift. */
  const [held, setHeld] = useState<{ chat: ChatSummary; el: HTMLElement } | null>(null)
  const openProfile = (userId: string) => setView({ name: 'profile', userId, back: view })

  if (view.name === 'chat') {
    return (
      <ChatView
        chat={view.chat}
        onBack={() => setView({ name: 'list' })}
        onNeighbours={() => setView({ name: 'neighbours', chat: view.chat })}
        onProfile={openProfile}
        onGone={() => {
          setChats((chats ?? []).filter((c) => c.id !== view.chat.id))
          setView({ name: 'list' })
        }}
        supportMode={supportMode}
      />
    )
  }
  if (view.name === 'neighbours') {
    return (
      <NeighboursView
        chat={view.chat}
        onBack={() => setView({ name: 'chat', chat: view.chat })}
        onProfile={openProfile}
        onMessage={async (userId) => {
          const res = await openDirectChat(userId)
          if (res.ok) openChat(res.chat)
        }}
      />
    )
  }
  if (view.name === 'profile') {
    return (
      <Screen key="profile" className={styles.screen}>
        <NavBar onBack={() => setView(view.back)} title="Profile" />
        <div className={styles.scroll}>
          <PlayerProfilePanel playerId={view.userId} compact />
        </div>
      </Screen>
    )
  }
  if (view.name === 'notifications') {
    return (
      <NotificationsView
        items={notifications}
        seen={seen}
        onBack={() => {
          const ids = [...seen, ...notifications.map((n) => n.id)]
          writeSeen(ids)
          setSeen(new Set(ids))
          setView({ name: 'list' })
        }}
        onOpenApp={onOpenApp}
      />
    )
  }

  const q = filter.trim().toLowerCase()
  const visible = (chats ?? []).filter(
    (chat) =>
      !q ||
      chat.title.toLowerCase().includes(q) ||
      chat.peer?.username.toLowerCase().includes(q.replace(/^@/, '')) ||
      chat.lastMessage?.body.toLowerCase().includes(q),
  )
  const pinned = visible.filter((chat) => chat.pinned)
  const rest = visible.filter((chat) => !chat.pinned)
  const listed = new Set(visible.map((chat) => chat.peer?.userId))
  const newPeople = people.players.filter((person) => !listed.has(person.userId))
  const message = async (person: PlayerCard) => {
    const res = await openDirectChat(person.userId)
    if (!res.ok) return toast(res.error)
    setFilter('')
    openChat(res.chat)
  }

  return (
    <Screen className={styles.screen}>
      <div className={styles.strip}>
        <BackButton onBack={onHome} label="Back to home screen" />
        <div className={styles.stripText}>
          <h2 className={styles.stripTitle}>Messages</h2>
          {totalUnread > 0 ? <span className={styles.stripSub}>{totalUnread > 99 ? '99+' : totalUnread} unread</span> : null}
        </div>
        <button
          type="button"
          className={`${styles.tool} ${unseenNotifications ? styles.toolWide : ''}`}
          aria-label={unseenNotifications ? `Notifications, ${unseenNotifications} new` : 'Notifications'}
          data-move="ring"
          onClick={() => setView({ name: 'notifications' })}
        >
          <Bell size={16} strokeWidth={1.75} aria-hidden="true" />
          {unseenNotifications > 0 ? <span className={styles.toolCount}>{unseenNotifications > 9 ? '9+' : unseenNotifications}</span> : null}
        </button>
        <button
          type="button"
          className={`${styles.tool} ${styles.toolMain}`}
          aria-label="Add someone"
          data-move="spin"
          onClick={() => {
            setAdding(true)
            searchBox.current?.focus()
          }}
        >
          <Plus size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.pane}>
        <label className={styles.searchField}>
          <Search size={16} strokeWidth={1.75} aria-hidden="true" />
          <input
            ref={searchBox}
            value={filter}
            onChange={(e) => setFilter(e.target.value.slice(0, 40))}
            onBlur={() => setAdding(false)}
            placeholder={adding ? 'Type their @username' : 'Search chats or find people'}
            aria-label="Search your chats, or find people by username"
            type="search"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          {filter ? (
            <button type="button" className={styles.searchClear} aria-label="Clear search" onClick={() => setFilter('')}>
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </label>

        <div className={styles.scroll}>
          {chats == null ? <ChatListSkeleton /> : null}

          {q && visible.length > 0 ? <h3 className={styles.listLabel}>Your chats</h3> : null}
          {pinned.map((chat) => (
            <ChatRow key={chat.id} chat={chat} onOpen={() => openChat(chat)} onHold={(el) => setHeld({ chat, el })} />
          ))}
          {rest.map((chat) => (
            <ChatRow key={chat.id} chat={chat} onOpen={() => openChat(chat)} onHold={(el) => setHeld({ chat, el })} />
          ))}

          {q ? (
            <>
              <h3 className={styles.listLabel}>People</h3>
              {newPeople.map((person) => (
                <button key={person.userId} type="button" className={`${styles.chatRow} ${motion.row}`} onClick={() => void message(person)}>
                  <Avatar person={person} size={40} />
                  <span className={styles.chatText}>
                    <span className={styles.chatTitle}>@{person.username}</span>
                  </span>
                  <span className={styles.addTag}>
                    <Plus size={13} strokeWidth={2} aria-hidden="true" /> Message
                  </span>
                </button>
              ))}
              {newPeople.length === 0 ? (
                <p className={styles.searchNote} role="status">
                  {people.error ??
                    (handle.length < 2
                      ? 'Type at least 2 letters of their username.'
                      : people.searching
                        ? 'Searching…'
                        : visible.length > 0
                          ? 'Nobody new with that name.'
                          : `No player called @${handle}. Check the spelling.`)}
                </p>
              ) : null}
            </>
          ) : null}

          {!q && chats != null && chats.length === 0 ? (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>No messages yet</p>
              <p className={styles.emptyCopy}>Find a friend by their @username and say hi.</p>
              <button
                type="button"
                className={styles.primary}
                onClick={() => {
                  setAdding(true)
                  searchBox.current?.focus()
                }}
              >
                Find someone
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {held ? (
        <HoldMenu
          anchor={held.el}
          side="left"
          row
          label={held.chat.title}
          page={personMenu(held.chat, {
            onProfile: openProfile,
            changed: (patch) => {
              setChats((chats ?? []).map((c) => (c.id === held.chat.id ? { ...c, ...patch } : c)))
              void loadChats()
            },
            gone: () => {
              if (held.chat.kind === 'direct') setChats((chats ?? []).filter((c) => c.id !== held.chat.id))
              else void loadChats()
            },
            read:
              held.chat.unread > 0 && held.chat.lastMessage
                ? () => {
                    setChats((chats ?? []).map((c) => (c.id === held.chat.id ? { ...c, unread: 0 } : c)))
                    void markChatRead(held.chat.id, held.chat.lastMessage!.id).then(() => refreshChatUnread())
                  }
                : undefined,
          })}
          onClose={() => setHeld(null)}
        />
      ) : null}
    </Screen>
  )
}

const naira = (amount: number) => `₦${amount.toLocaleString('en-NG')}`

/** One-line summary of a message for the chat list. */
function previewText(message: ChatMessage) {
  if (message.kind === 'sticker') return `${stickerById(message.body)?.emoji ?? '✨'} Sticker`
  if (message.kind === 'deleted') return message.mine ? 'You deleted this message' : 'This message was deleted'
  if (message.kind === 'invite') return message.mine ? 'You invited them over 🏠' : 'Invited you over 🏠'
  if (message.kind === 'visit') return message.mine ? 'You visited them 🚪' : 'Visited your place 🚪'
  if (message.kind === 'money') return `💸 ${message.mine ? 'Sent' : 'Received'} ${naira(Number(message.body))}`
  if (message.kind === 'game') return message.mine ? 'You sent a 🎮 challenge' : '🎮 Challenged you'
  if (message.kind === 'nudge') return nudgeLine(message)
  if (message.kind === 'bae') return '💕 Request'
  if (message.kind === 'voice') return '🎤 Voice note'
  if (message.kind === 'photo') return parsePhoto(message.body).state === 'sent' ? '📷 Photo' : '📷 Photo · Opened'
  return message.body
}

/** Quick actions done in person ("@x said Hello"), shown as a slim line in the middle of the chat. */
const NUDGE: Record<string, { emoji: string; did: string }> = {
  hello: { emoji: '👋', did: 'said Hello' },
  gist: { emoji: '💬', did: 'gisted with' },
  joke: { emoji: '😂', did: 'cracked a joke for' },
  compliment: { emoji: '🌟', did: 'complimented' },
  date: { emoji: '🍽️', did: 'took out' },
}
function nudgeLine(message: ChatMessage) {
  const n = NUDGE[message.body] ?? { emoji: '👋', did: 'said Hello' }
  const name = message.sender?.username ? `@${message.sender.username}` : 'They'
  if (message.body === 'hello') return message.mine ? `${n.emoji} You said Hello` : `${n.emoji} ${name} said Hello`
  if (message.body === 'date') return message.mine ? `${n.emoji} You took them on a date` : `${n.emoji} ${name} took you on a date`
  return message.mine ? `${n.emoji} You ${n.did} them` : `${n.emoji} ${name} ${n.did} you`
}

let lastChats: ChatSummary[] | null = null

/** Grey placeholder rows while the chat list loads. */
function ChatListSkeleton() {
  return (
    <div role="status" aria-label="Loading chats">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className={styles.skelRow} aria-hidden="true">
          <span className={`${styles.skel} ${styles.skelAvatar}`} />
          <span className={styles.skelLines}>
            <span className={`${styles.skel} ${styles.skelLine}`} style={{ width: `${45 + ((i * 17) % 30)}%` }} />
            <span className={`${styles.skel} ${styles.skelLine}`} style={{ width: `${60 + ((i * 23) % 30)}%` }} />
          </span>
        </div>
      ))}
    </div>
  )
}

/** Placeholder bubbles while a chat's messages load. */
function MessagesSkeleton() {
  const rows: { mine: boolean; w: number }[] = [
    { mine: false, w: 58 },
    { mine: false, w: 40 },
    { mine: true, w: 52 },
    { mine: false, w: 66 },
    { mine: true, w: 38 },
    { mine: true, w: 60 },
  ]
  return (
    <div role="status" aria-label="Loading messages">
      {rows.map((r, i) => (
        <div key={i} className={`${styles.skelBubbleRow} ${r.mine ? styles.skelMine : ''}`} aria-hidden="true">
          <span className={`${styles.skel} ${styles.skelBubble}`} style={{ width: `${r.w}%` }} />
        </div>
      ))}
    </div>
  )
}

const REPORT_REASONS = ['Scam or begging for money', 'Insults or bullying', 'Sexual messages', 'Spam', 'Something else']

/** What you can do with a person (or your hostel chat): the same menu from the list and from inside the chat. */
function personMenu(
  chat: ChatSummary,
  {
    onProfile,
    changed,
    gone,
    read,
  }: {
    onProfile: (userId: string) => void
    /** Pinned, blocked…: patch the chat on screen. */
    changed: (patch: Partial<ChatSummary>) => void
    /** You deleted the chat. */
    gone: () => void
    /** Offer "Mark as read" (the list, when there is something unread). */
    read?: () => void
  },
): HoldPage {
  const peer = chat.peer
  const real = peer && !peer.avatar.support ? peer : null
  const name = real ? `@${real.username}` : chat.title
  const run = async (call: Promise<{ ok: true } | { ok: false; error: string }>, said: string, then?: () => void) => {
    const res = await call
    if (res.ok) then?.()
    toast(res.ok ? said : res.error)
  }
  const block: HoldItem | null = !real
    ? null
    : chat.blocked
      ? { label: 'Unblock', icon: <ShieldOff size={18} />, run: () => void run(setBlock(real.username, false), `${name} unblocked`, () => changed({ blocked: false })) }
      : {
          label: 'Block',
          icon: <Ban size={18} />,
          danger: true,
          next: {
            title: `Block ${name}?`,
            note: 'You won’t be able to message or call each other. They aren’t told.',
            items: [
              { label: 'Block', icon: <Ban size={18} />, danger: true, run: () => void run(setBlock(real.username, true), `${name} blocked`, () => changed({ blocked: true })) },
              { label: 'Cancel' },
            ],
          },
        }
  const items: (HoldItem | null)[] = [
    read ? { label: 'Mark as read', icon: <Mail size={18} />, run: read } : null,
    chat.kind === 'direct'
      ? chat.pinned
        ? { label: 'Unpin', icon: <PinOff size={18} />, run: () => void run(pinChat(chat.id, false), 'Unpinned', () => changed({ pinned: false })) }
        : { label: 'Pin to top', icon: <Pin size={18} />, run: () => void run(pinChat(chat.id, true), 'Pinned to the top', () => changed({ pinned: true })) }
      : null,
    real ? { label: 'View profile', icon: <User size={18} />, run: () => onProfile(real.userId) } : null,
    block,
    real
      ? {
          label: 'Report',
          icon: <Flag size={18} />,
          danger: true,
          next: {
            title: `Report ${name}`,
            note: 'What is wrong? Only our team sees this.',
            items: REPORT_REASONS.map((reason) => ({ label: reason, run: () => void run(reportPlayer(real.username, `chat: ${reason}`), 'Reported. Our team will look at it.') })),
          },
        }
      : null,
    {
      label: chat.kind === 'direct' ? 'Delete chat' : 'Clear messages',
      icon: <Trash2 size={18} />,
      danger: true,
      next: {
        title: chat.kind === 'direct' ? 'Delete this chat?' : 'Clear this chat?',
        note: chat.kind === 'direct' ? `It goes from your phone only. ${name} keeps their copy.` : 'The messages go from your phone only.',
        items: [
          {
            label: chat.kind === 'direct' ? 'Delete chat' : 'Clear messages',
            icon: <Trash2 size={18} />,
            danger: true,
            run: () =>
              void run(clearChat(chat.id), chat.kind === 'direct' ? 'Chat deleted' : 'Messages cleared', () => {
                forgetChat(chat.id)
                void refreshChatUnread()
                gone()
              }),
          },
          { label: 'Cancel' },
        ],
      },
    },
  ]
  return { items: items.filter((i): i is HoldItem => i !== null) }
}

function ChatRow({ chat, onOpen, onHold }: { chat: ChatSummary; onOpen: () => void; onHold: (el: HTMLElement) => void }) {
  const hold = useHold(onHold)
  const last = chat.lastMessage
  const text = last ? previewText(last) : ''
  const preview = last
    ? last.kind === 'system'
      ? last.body
      : chat.kind === 'hostel' && !last.mine && last.sender
        ? `${last.sender.displayName}: ${text}`
        : `${last.mine && last.kind !== 'deleted' ? 'You: ' : ''}${text}`
    : chat.peer
      ? 'Say hi 👋'
      : 'Say hi to your neighbours 👋'
  const seen = chat.peer ? seenLabel(chat.peerLastSeen) : null
  const unread = chat.unread > 0
  return (
    <button type="button" className={`${styles.chatRow} ${motion.row}`} onClick={onOpen} {...hold}>
      <span className={styles.avatarWrap}>
        {chat.peer ? (
          <Avatar person={chat.peer} size={40} />
        ) : (
          <span className={styles.groupIcon} aria-hidden="true">
            🏠
          </span>
        )}
        {seen?.online ? <span className={styles.onlineDot} aria-label="Online" /> : null}
      </span>
      <span className={styles.chatText}>
        <span className={styles.chatTop}>
          <span className={`${styles.chatTitle} ${unread ? styles.chatTitleUnread : ''}`}>
            {chat.title}
            {chat.peer?.avatar.support ? <VerifiedTick /> : null}
            {chat.pinned ? <Pin className={styles.pin} size={13} aria-label="Pinned" /> : null}
            {chat.blocked ? <span className={styles.pinnedTag}>Blocked</span> : null}
          </span>
          {last ? <span className={`${styles.chatTime} ${unread ? styles.chatTimeUnread : ''}`}>{stamp(last.createdAt)}</span> : null}
        </span>
        <span className={styles.chatBottom}>
          <span className={`${styles.chatPreview} ${unread ? styles.chatPreviewUnread : ''}`}>{preview}</span>
          {unread ? <span className={`${styles.unreadBadge} ${motion.pop}`}>{chat.unread > 99 ? '99+' : chat.unread}</span> : null}
        </span>
      </span>
    </button>
  )
}

function NavBar({ title, onBack, right, backLabel = 'Back' }: { title: ReactNode; onBack: () => void; right?: ReactNode; backLabel?: string }) {
  return <AppHeader title={title} onBack={onBack} backLabel={backLabel} right={right} bar />
}

// —— Finding players by username ——

function usePeopleSearch(q: string) {
  const [found, setFound] = useState<{ q: string; players: PlayerCard[]; error: string | null }>({ q: '', players: [], error: null })
  useEffect(() => {
    if (q.length < 2) return
    let stale = false
    const timer = window.setTimeout(async () => {
      const res = await searchPlayers(q)
      if (!stale) setFound({ q, players: res.ok ? res.players : [], error: res.ok ? null : res.error })
    }, 300)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [q])
  const done = found.q === q && q.length >= 2
  return { players: done ? found.players : [], searching: q.length >= 2 && !done, error: done ? found.error : null }
}

// —— Notifications (in-game) ——

function NotificationsView({
  items,
  seen,
  onBack,
  onOpenApp,
}: {
  items: GameNotification[]
  seen: Set<string>
  onBack: () => void
  onOpenApp: (id: PhoneAppId) => void
}) {
  const appMeta = useMemo(() => new Map(PHONE_APPS.map((app) => [app.id, app])), [])
  return (
    <Screen className={styles.screen}>
      <NavBar title="Notifications" onBack={onBack} />
      <div className={styles.scroll}>
        {items.length === 0 ? <p className={styles.hint}>You’re all caught up.</p> : null}
        {items.map((item) => {
          const app = appMeta.get(item.appId)
          return (
            <button key={item.id} type="button" className={`${styles.notification} ${motion.row}`} onClick={() => onOpenApp(item.appId)}>
              <span className={styles.notifIcon} style={{ background: app?.tint ?? '#8e8e93' }} aria-hidden="true">
                {app?.emoji ?? '🔔'}
              </span>
              <span className={styles.notifText}>
                <span className={styles.notifTop}>
                  <span className={styles.notifTitle}>{item.title}</span>
                  <span className={styles.chatTime}>{stamp(item.createdAt)}</span>
                </span>
                <span className={styles.notifBody}>{item.body}</span>
              </span>
              {!seen.has(item.id) ? <span className={`${styles.dot} ${styles.dotOn}`} aria-label="New" /> : null}
            </button>
          )
        })}
      </div>
    </Screen>
  )
}

// —— Chat ——

function ChatView({
  chat,
  onBack,
  onNeighbours,
  onProfile,
  onGone,
  supportMode = false,
}: {
  chat: ChatSummary
  onBack: () => void
  onNeighbours: () => void
  onProfile: (userId: string) => void
  /** They deleted this chat from inside it. */
  onGone: () => void
  supportMode?: boolean
}) {
  const router = useRouter()
  const game = useGameOptional()
  const state = game?.state ?? null
  const refreshServer = game?.refreshServer ?? (async () => {})
  const { messages, hasMore, loading, loadingOlder, error, receipts, typing, noteTyping, loadOlder, send, sendVoice, sendPhoto, markPhotoOpened, sendMoney, report, remove, react } = useChat(
    chat.id,
    true,
    () => void refreshServer(),
  )
  const [draft, setDraft] = useState('')
  const [stickersOpen, setStickersOpen] = useState(false)
  // The newest message when the chat opened: anything after it springs in
  const [openedAt, setOpenedAt] = useState<number | null>(null)
  if (!loading && openedAt === null) setOpenedAt(Number(messages.at(-1)?.id ?? 0))
  const [attachOpen, setAttachOpen] = useState(false)
  const [photoDraft, setPhotoDraft] = useState<PhotoDraft | null>(null)
  const [photoSending, setPhotoSending] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [moneyOpen, setMoneyOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  /** The message being held, and its bubble to lift off the page. */
  const [held, setHeld] = useState<{ message: ChatMessage; el: HTMLElement } | null>(null)
  const [personHeld, setPersonHeld] = useState<HTMLElement | null>(null)
  const [blocked, setBlocked] = useState(Boolean(chat.blocked))
  const whoRow = useRef<HTMLDivElement>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [reactorsFor, setReactorsFor] = useState<string | null>(null)
  const [flashId, setFlashId] = useState<string | null>(null)
  const draftBox = useRef<HTMLTextAreaElement>(null)
  const myName = state?.username ?? ''
  const scroller = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const prevHeight = useRef(0)
  const prevFirst = useRef<string | null>(null)
  const direct = chat.kind === 'direct'
  /** The other player, when they're someone you can call or pay (not a hostel chat, not Support). */
  const person = direct && chat.peer && !chat.peer.avatar.support ? chat.peer : null

  // Stay on the newest message; hold position when older ones load above
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const first = messages[0]?.id ?? null
    if (prevFirst.current && first !== prevFirst.current && !stickToBottom.current) {
      el.scrollTop += el.scrollHeight - prevHeight.current
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight
    }
    prevFirst.current = first
    prevHeight.current = el.scrollHeight
  }, [messages, typing.length])

  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
    prevHeight.current = el.scrollHeight
    if (el.scrollTop < 40 && hasMore && !loadingOlder) void loadOlder()
  }

  const submit = async () => {
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setSendError(null)
    const res = await send(body, 'text', replyTo?.id)
    setSending(false)
    if (res.ok) {
      setDraft('')
      setReplyTo(null)
      stickToBottom.current = true
    } else {
      setSendError(res.error)
    }
  }

  const pickPhoto = async (file: File) => {
    setPhotoError(null)
    const draft = await shrinkPhoto(file)
    if (!draft) {
      setNotice('That photo can’t be used. Try another.')
      return
    }
    setPhotoDraft(draft)
  }
  const closePreview = () => {
    if (photoDraft) URL.revokeObjectURL(photoDraft.url)
    setPhotoDraft(null)
    setPhotoError(null)
  }
  const sendPickedPhoto = async () => {
    if (!photoDraft || photoSending) return
    setPhotoSending(true)
    setPhotoError(null)
    stickToBottom.current = true
    const res = await sendPhoto(photoDraft.blob, photoDraft.w, photoDraft.h)
    setPhotoSending(false)
    if (res.ok) closePreview()
    else setPhotoError(res.error)
  }

  const sendExtra = async (body: string, kind: 'sticker' | 'invite' | 'visit') => {
    setSendError(null)
    stickToBottom.current = true
    const quoted = kind === 'sticker' ? replyTo?.id : undefined
    const res = await send(body, kind, quoted)
    if (!res.ok) setSendError(res.error)
    else if (quoted) setReplyTo(null)
    return res.ok
  }

  // —— Voice notes (like WhatsApp): hold the mic to record, release to send, slide left to cancel,
  // slide up to lock and keep talking hands-free (then 🗑 deletes, ➤ sends) ——
  const holdX = useRef<number | null>(null)
  const holdY = useRef<number | null>(null)
  const [voiceHint, setVoiceHint] = useState<string | null>(null)
  const [slideCancel, setSlideCancel] = useState(false)
  const [locked, setLocked] = useState(false)
  /** How far up the finger has slid (0..1 of the way to locking), to animate the lock pill. */
  const [lift, setLift] = useState(0)
  const LOCK_PX = 70
  const finishVoice = async () => {
    holdX.current = null
    holdY.current = null
    setLocked(false)
    setLift(0)
    const take = await recorder.stop()
    if (!take) {
      setVoiceHint('Hold to record, release to send')
      return
    }
    setSending(true)
    setSendError(null)
    stickToBottom.current = true
    const res = await sendVoice(take.blob, take.ms, take.peaks, replyTo?.id)
    setSending(false)
    if (res.ok) setReplyTo(null)
    else setSendError(res.error)
  }
  const recorder = useVoiceRecorder(() => void finishVoice())
  useEffect(() => {
    if (!voiceHint) return
    const t = window.setTimeout(() => setVoiceHint(null), 2200)
    return () => window.clearTimeout(t)
  }, [voiceHint])
  const micDown = async (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    holdX.current = e.clientX
    holdY.current = e.clientY
    setSlideCancel(false)
    setLocked(false)
    setLift(0)
    setVoiceHint(null)
    setStickersOpen(false)
    const started = await recorder.start()
    if (started === 'denied') setVoiceHint('Allow the microphone to send voice notes')
  }
  const micMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (holdX.current == null || holdY.current == null || !recorder.recording || locked) return
    const up = holdY.current - e.clientY
    const left = holdX.current - e.clientX
    if (up >= LOCK_PX && left < 40) {
      // Locked: letting go no longer sends; the strip shows 🗑 and ➤ instead
      setLocked(true)
      setLift(0)
      setSlideCancel(false)
      holdX.current = null
      holdY.current = null
      if (navigator.vibrate) navigator.vibrate(15)
      return
    }
    setLift(Math.max(0, Math.min(1, up / LOCK_PX)))
    setSlideCancel(left > 90 && up < 30)
  }
  const micUp = () => {
    if (holdX.current == null) return
    holdX.current = null
    holdY.current = null
    setLift(0)
    if (slideCancel) {
      setSlideCancel(false)
      recorder.cancel()
      return
    }
    void finishVoice()
  }
  const deleteVoice = () => {
    setLocked(false)
    setSlideCancel(false)
    recorder.cancel()
  }
  const showMic = !draft.trim() && canRecordVoice()

  const startReply = (message: ChatMessage) => {
    setReplyTo(message)
    window.setTimeout(() => draftBox.current?.focus({ preventScroll: true }), 0)
  }

  // Tap a quote: scroll to the original and flash it
  const jumpTo = (id: string) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-mid="${id}"]`)
    if (!el) return
    stickToBottom.current = false
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setFlashId(null)
    window.setTimeout(() => setFlashId(id), 20)
    window.setTimeout(() => setFlashId((cur) => (cur === id ? null : cur)), 1500)
  }

  const reactTo = (message: ChatMessage, emoji: string) => {
    setReactorsFor(null)
    void react(message.id, emoji, myName)
  }

  /** Everything you can do with the message you're holding. */
  const messageMenu = (message: ChatMessage): HoldPage => {
    const say = async (call: ReturnType<typeof remove>, said: string) => {
      const res = await call
      toast(res.ok ? said : res.error)
    }
    const forMe: HoldItem = { label: 'Delete for me', icon: <Trash2 size={18} />, danger: true, run: () => void say(remove(message.id, 'me'), 'Deleted for you') }
    if (message.kind === 'deleted') return { items: [forMe] }
    // The server checks the same rule (backend chat-rules deleteForAllError)
    const forAll = message.mine && ['text', 'sticker', 'voice', 'photo'].includes(message.kind) && Date.now() - new Date(message.createdAt).getTime() < 48 * 60 * 60_000
    const items: HoldItem[] = [{ label: 'Reply', icon: <Reply size={18} />, run: () => startReply(message) }]
    if (message.kind === 'text') {
      items.push({
        label: 'Copy',
        icon: <Copy size={18} />,
        run: () => void navigator.clipboard?.writeText(message.body).then(() => toast('Copied'), () => toast('Couldn’t copy that')),
      })
    }
    if (!message.mine) {
      items.push({
        label: 'Report',
        icon: <Flag size={18} />,
        danger: true,
        next: {
          title: 'Report this message?',
          note: 'Our team will look at it, and it disappears from your chat.',
          items: [
            { label: 'Report message', icon: <Flag size={18} />, danger: true, run: () => void report(message.id).then((ok) => toast(ok ? 'Reported. Our team will look at it.' : 'Couldn’t report that. Try again.')) },
            { label: 'Cancel' },
          ],
        },
      })
    }
    items.push({
      label: 'Delete',
      icon: <Trash2 size={18} />,
      danger: true,
      next: {
        title: 'Delete this message?',
        note: forAll ? 'For everyone: they’ll see that a message was deleted.' : 'It goes from your phone only.',
        items: [
          ...(forAll ? [{ label: 'Delete for everyone', icon: <Trash2 size={18} />, danger: true, run: () => void say(remove(message.id, 'everyone'), 'Deleted for everyone') }] : []),
          forMe,
          { label: 'Cancel' },
        ],
      },
    })
    return { items }
  }

  // Leaves a "You visited @x" pill in the chat, then goes over
  const visit = (username: string | undefined) => {
    if (!username) return
    void sendExtra('', 'visit')
    router.push(`/room/${encodeURIComponent(username)}`)
  }

  const remaining = CHAT_MESSAGE_MAX - draft.length
  const seen = direct ? seenLabel(chat.peerLastSeen) : null
  const invite = async () => {
    setMoreOpen(false)
    if (await sendExtra('', 'invite')) setNotice(`Invite sent to ${chat.peer!.displayName}`)
  }
  const callThem = async () => {
    setMoreOpen(false)
    const err = await calls.start(chat.peer!.username)
    if (err) setNotice(err)
  }
  // Same request as the 💘 button on their card; the server says if you aren't close enough yet
  const askBae = async () => {
    setMoreOpen(false)
    const res = await sendFamilyRequest(chat.peer!.username, 'bae')
    if (res.ok) {
      announceFamilyChange()
      setNotice(`Asked @${chat.peer!.username} to be your bae 💕`)
    } else setNotice(res.error)
  }

  return (
    <Screen className={`${styles.screen} ${photoStyles.host}`}>
      {/* The strip: who you're talking to, and what you can do with them. The chat fills everything below. */}
      <div className={styles.strip}>
        <BackButton onBack={onBack} label="Back to chats" />
        <div className={styles.who} ref={whoRow}>
          {direct && chat.peer ? (
            <button type="button" className={styles.chatHeadWho} onClick={() => (chat.peer!.avatar.support ? undefined : onProfile(chat.peer!.userId))}>
              <span className={styles.avatarWrap}>
                <Avatar person={chat.peer} size={32} />
                {seen?.online ? <span className={`${styles.onlineDot} ${motion.live}`} aria-hidden="true" /> : null}
              </span>
              <span className={styles.chatHeadText}>
                <span className={styles.chatHeadName}>
                  @{chat.peer.username}
                  {chat.peer.avatar.support ? <VerifiedTick /> : null}
                </span>
                {seen ? <span className={`${styles.chatHeadSeen} ${seen.online ? styles.chatHeadOnline : ''}`}>{seen.text}</span> : null}
              </span>
            </button>
          ) : (
            <span className={styles.chatHeadWho}>
              <span className={styles.groupIcon} aria-hidden="true" style={{ width: 32, height: 32, fontSize: 15 }}>
                🏠
              </span>
              <span className={styles.chatHeadText}>
                <span className={styles.chatHeadName}>{chat.title}</span>
                <span className={styles.chatHeadSeen}>Hostel chat</span>
              </span>
            </span>
          )}
        </div>
        {person && !supportMode ? (
          <button type="button" data-move="shake" className={styles.tool} aria-label={`Call @${person.username}`} onClick={() => void callThem()}>
            <Phone size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
        {person ? (
          <button type="button" className={`${styles.tool} ${styles.toolNaira}`} aria-label="Send money" data-move="flip" onClick={() => setMoneyOpen(true)}>
            <span data-icon className={styles.nairaMark}>₦</span>
          </button>
        ) : null}
        {person ? (
          <div className={styles.moreWrap}>
            <button type="button" data-move="hop" className={styles.tool} aria-label="More" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
              <MoreHorizontal size={17} strokeWidth={1.75} aria-hidden="true" />
            </button>
            {moreOpen ? (
              <>
                <button type="button" className={styles.moreScrim} aria-label="Close menu" onClick={() => setMoreOpen(false)} />
                <div className={`${styles.moreMenu} ${motion.menu}`} role="menu">
                  {supportMode ? null : (
                    <>
                      <button type="button" role="menuitem" onClick={() => void invite()}>
                        <Home size={16} aria-hidden="true" /> Invite to my place
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false)
                          visit(chat.peer!.username)
                        }}
                      >
                        <DoorOpen size={16} aria-hidden="true" /> Visit their place
                      </button>
                      <button type="button" role="menuitem" onClick={() => void askBae()}>
                        <Heart size={16} aria-hidden="true" /> Ask to be my bae
                      </button>
                    </>
                  )}
                  {chat.peer!.avatar.support ? null : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreOpen(false)
                        onProfile(chat.peer!.userId)
                      }}
                    >
                      <User size={16} aria-hidden="true" /> View profile
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false)
                      setPersonHeld(whoRow.current)
                    }}
                  >
                    <Ban size={16} aria-hidden="true" /> Block or delete
                  </button>
                </div>
              </>
            ) : null}
          </div>
        ) : direct ? null : (
          <button type="button" className={styles.tool} aria-label="People in this chat" onClick={onNeighbours}>
            <Users size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className={styles.pane}>
        {notice ? (
          <p className={styles.notice} role="status" onAnimationEnd={() => setNotice(null)}>
            {notice}
          </p>
        ) : null}

        <div className={styles.messages} ref={scroller} onScroll={onScroll} aria-live="polite">
          {hasMore ? (
            <button type="button" className={styles.older} onClick={() => void loadOlder()} disabled={loadingOlder}>
              {loadingOlder ? 'Loading…' : 'Load earlier messages'}
            </button>
          ) : null}
          {loading ? <MessagesSkeleton /> : null}
          {error ? <p className={styles.errorText}>{error}</p> : null}
          {/* Like WhatsApp's note at the top of a chat: who can see it (true to how the server checks) */}
          {!loading && !hasMore ? (
            <p className={styles.privacyNote}>
              <Lock size={12} aria-hidden="true" />
              {direct && chat.peer
                ? `This chat is private. Only you and @${chat.peer.username} can see these messages.`
                : `Everyone in ${chat.title || 'this hostel'} can see this group chat.`}
            </p>
          ) : null}
          {!loading && messages.length === 0 && direct && chat.peer ? (
            <p className={styles.hint}>Say hi to {chat.peer.displayName} 👋</p>
          ) : null}
          {messages.map((message, i) => {
            const prev = messages[i - 1]
            const grouped = Boolean(prev && prev.kind === 'text' && prev.sender?.userId === message.sender?.userId)
            return (
              <MessageRow
                key={message.id}
                message={message}
                grouped={grouped}
                showSender={!direct}
                onProfile={onProfile}
                onVisit={visit}
                tick={message.mine ? tickFor(message.id, receipts) : null}
                flash={flashId === message.id}
                fresh={openedAt !== null && Number(message.id) > openedAt}
                myName={myName}
                onReply={() => startReply(message)}
                onHold={(el) => setHeld({ message, el })}
                onShowReactors={() => setReactorsFor(message.id)}
                onJump={jumpTo}
                onOpenPhoto={() => setViewing(message.id)}
              />
            )
          })}
          {typing.length ? <TypingRow people={typing} named={!direct} /> : null}
        </div>

        {attachOpen ? (
          <AttachSheet
            canPhoto={direct && !chat.peer?.avatar.support}
            onClose={() => setAttachOpen(false)}
            onFile={(file) => void pickPhoto(file)}
            onStickers={() => setStickersOpen(true)}
          />
        ) : null}
        {photoDraft ? (
          <PhotoPreview draft={photoDraft} sending={photoSending} error={photoError} onCancel={closePreview} onSend={() => void sendPickedPhoto()} />
        ) : null}
        {viewing ? <PhotoViewer messageId={viewing} onClose={() => setViewing(null)} onOpened={() => markPhotoOpened(viewing)} /> : null}
        {stickersOpen ? (
          <div className={styles.stickerTray} role="group" aria-label="Stickers">
            {STICKERS.map((sticker) => (
              <button
                key={sticker.id}
                type="button"
                className={`${styles.stickerPick} ${motion.pop}`}
                aria-label={sticker.label}
                onClick={() => {
                  setStickersOpen(false)
                  void sendExtra(sticker.id, 'sticker')
                }}
              >
                <StickerArt id={sticker.id} size={34} />
              </button>
            ))}
          </div>
        ) : null}

        {reactorsFor ? (
          <ReactorsSheet
            message={messages.find((m) => m.id === reactorsFor) ?? null}
            myName={myName}
            onClose={() => setReactorsFor(null)}
            onRemove={(message, emoji) => reactTo(message, emoji)}
          />
        ) : null}

        {moneyOpen && chat.peer ? (
          <MoneySheet
            peerName={chat.peer.displayName}
            balance={state?.cash ?? null}
            onClose={() => setMoneyOpen(false)}
            onSend={async (amount) => {
              stickToBottom.current = true
              const res = await sendMoney(amount)
              if (res.ok) {
                setMoneyOpen(false)
                void refreshServer()
              }
              return res
            }}
          />
        ) : null}

        {blocked && person ? (
          <div className={styles.blockedBar}>
            <span>You blocked @{person.username}</span>
            <button
              type="button"
              onClick={async () => {
                const res = await setBlock(person.username, false)
                if (res.ok) setBlocked(false)
                toast(res.ok ? `@${person.username} unblocked` : res.error)
              }}
            >
              Unblock
            </button>
          </div>
        ) : null}
        <form
          hidden={blocked}
          className={styles.composer}
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {sendError ? (
            <p className={styles.sendError} role="alert">
              {sendError}
            </p>
          ) : null}
          {replyTo ? (
            <div className={`${styles.replyStrip} ${motion.row}`}>
              <span className={styles.replyText}>
                <strong>Replying to {replyTo.mine ? 'yourself' : replyTo.sender?.username ? `@${replyTo.sender.username}` : (replyTo.sender?.displayName ?? 'them')}</strong>
                <span>{previewText(replyTo).split('\n')[0]}</span>
              </span>
              <button type="button" className={styles.replyClose} onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          ) : null}
          {voiceHint ? <p className={styles.voiceHint}>{voiceHint}</p> : null}
          <div className={styles.composerRow}>
            {recorder.recording ? (
              <div className={`${styles.recStrip} ${slideCancel ? styles.recCancel : ''}`} aria-live="polite">
                {locked ? (
                  <button type="button" className={styles.recTrash} onClick={deleteVoice} aria-label="Delete voice note">
                    <Trash2 size={20} aria-hidden="true" />
                  </button>
                ) : null}
                <span className={styles.recDot} style={{ transform: `scale(${1 + recorder.level * 0.6})` }} aria-hidden="true" />
                <span className={styles.recTime}>
                  {clock(recorder.elapsed)}
                  <span className={styles.recMax}> / {clock(VOICE_MAX_MS)}</span>
                </span>
                <span className={styles.recSlide}>
                  {locked ? 'Recording…' : slideCancel ? 'Release to cancel' : '‹ Slide to cancel'}
                </span>
              </div>
            ) : null}
            <div className={styles.field} hidden={recorder.recording}>
              <textarea
                ref={draftBox}
                className={styles.input}
                value={draft}
                maxLength={CHAT_MESSAGE_MAX}
                rows={1}
                placeholder={direct ? 'Message…' : 'Message your neighbours…'}
                aria-label="Message"
                onChange={(e) => {
                  setDraft(e.target.value)
                  noteTyping(Boolean(e.target.value.trim()))
                }}
                onFocus={() => setStickersOpen(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void submit()
                  }
                }}
              />
            <AttachButton open={attachOpen} onClick={() => setAttachOpen((o) => !o)} />
            </div>
            {recorder.recording && locked ? (
              <button type="button" className={`${styles.send} ${motion.swap}`} onClick={() => void finishVoice()} aria-label="Send voice note">
                <Send size={19} aria-hidden="true" />
              </button>
            ) : showMic ? (
              <span className={styles.micWrap}>
                {recorder.recording && !slideCancel ? (
                  <span className={styles.lockPill} style={{ transform: `translateY(${-lift * 24}px)` }} aria-hidden="true">
                    <Lock size={16} />
                    <ChevronUp size={14} />
                  </span>
                ) : null}
              <button
                type="button"
                className={`${styles.send} ${motion.swap} ${styles.mic} ${recorder.recording ? styles.micOn : ''}`}
                disabled={sending}
                aria-label="Hold to record a voice note"
                onPointerDown={(e) => void micDown(e)}
                onPointerMove={micMove}
                onPointerUp={micUp}
                onPointerCancel={micUp}
                onContextMenu={(e) => e.preventDefault()}
              >
                <Mic size={20} aria-hidden="true" />
              </button>
              </span>
            ) : (
              <button type="submit" className={`${styles.send} ${motion.swap}`} disabled={!draft.trim() || sending} aria-label="Send">
                <Send size={19} aria-hidden="true" />
              </button>
            )}
          </div>
          {remaining <= 100 ? <span className={styles.counter}>{remaining}</span> : null}
        </form>
      </div>

      {held ? (
        <HoldMenu
          anchor={held.el}
          side={held.message.mine ? 'right' : 'left'}
          label="Message"
          page={messageMenu(held.message)}
          emojis={held.message.kind === 'deleted' ? undefined : REACTION_EMOJIS}
          picked={(held.message.reactions ?? []).find((r) => r.username === myName)?.emoji}
          onEmoji={(emoji) => {
            setHeld(null)
            reactTo(held.message, emoji)
          }}
          onClose={() => setHeld(null)}
        />
      ) : null}
      {personHeld ? (
        <HoldMenu
          anchor={personHeld}
          side="left"
          row
          label={chat.title}
          page={personMenu({ ...chat, blocked }, { onProfile, changed: (patch) => patch.blocked !== undefined && setBlocked(patch.blocked), gone: onGone })}
          onClose={() => setPersonHeld(null)}
        />
      ) : null}
    </Screen>
  )
}

/** Three dots beside their face, where their message is about to land. Group chats say who. */
function TypingRow({ people, named }: { people: PlayerCard[]; named: boolean }) {
  const who = people.length > 2 ? `${people.length} people` : people.map((p) => `@${p.username}`).join(' and ')
  return (
    <div className={styles.row} role="status" aria-label={`${who} ${people.length > 1 ? 'are' : 'is'} typing`}>
      <div className={styles.bubbleWrap}>
        {named ? <span className={styles.senderName}>{who}</span> : null}
        <span className={`${styles.typingBubble} ${motion.fresh}`} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  )
}

function MessageRow({
  message,
  grouped,
  showSender,
  onProfile,
  onVisit,
  tick,
  flash,
  fresh,
  myName,
  onReply,
  onHold,
  onShowReactors,
  onJump,
  onOpenPhoto,
}: {
  message: ChatMessage
  grouped: boolean
  /** Group chats name who said what; one-to-one chats don't need to. */
  showSender: boolean
  onProfile: (userId: string) => void
  onVisit: (username: string | undefined) => void
  /** Ticks on your own messages (null on theirs). */
  tick: Tick | null
  flash: boolean
  /** Landed while you were here: it springs in. */
  fresh: boolean
  myName: string
  onReply: () => void
  /** Held (or right-clicked, or tapped): open its menu, lifting this element. */
  onHold: (el: HTMLElement) => void
  onShowReactors: () => void
  onJump: (id: string) => void
  onOpenPhoto: () => void
}) {
  if (message.kind === 'system' || !message.sender) {
    return <p className={styles.system}>{message.body}</p>
  }
  if (message.kind === 'invite' || message.kind === 'visit') {
    return <NoticePill message={message} onVisit={onVisit} />
  }
  if (message.kind === 'game') return <GameNotice message={message} />
  if (message.kind === 'nudge') return <p className={styles.nudge}>{nudgeLine(message)}</p>
  if (message.kind === 'bae') return <FamilyRequestCard id={message.body} />
  const sender = message.sender
  const content =
    message.kind === 'deleted' ? (
      <p className={`${styles.body} ${styles.gone}`}>
        <Ban size={14} aria-hidden="true" /> {message.mine ? 'You deleted this message' : 'This message was deleted'}
      </p>
    ) : message.kind === 'photo' ? (
      <PhotoBubble message={message} tick={tick} onOpen={onOpenPhoto} />
    ) : (
      <MessageContent message={message} onVisit={onVisit} />
    )
  // Stickers and cards sit on their own; text and voice notes get the chat bubble
  const special = !['text', 'voice', 'deleted'].includes(message.kind)
  const reactions = message.reactions ?? []
  const quote = message.replyTo ? (
    <button
      type="button"
      className={styles.quote}
      onClick={(e) => {
        e.stopPropagation()
        onJump(message.replyTo!.id)
      }}
    >
      <strong>{message.replyTo.name === myName ? 'You' : `@${message.replyTo.name}`}</strong>
      <span>{message.replyTo.text}</span>
    </button>
  ) : null
  const chip = reactions.length ? (
    <ReactionChip reactions={reactions} mine={message.mine} myName={myName} onOpen={onShowReactors} />
  ) : null
  const hoverReply = message.kind === 'deleted' ? null : (
    <button type="button" className={styles.hoverReply} onClick={onReply} aria-label="Reply">
      <Reply size={15} aria-hidden="true" />
    </button>
  )
  const rowClass = `${styles.row} ${grouped ? styles.rowGrouped : ''} ${reactions.length ? styles.rowReacted : ''} ${flash ? styles.flash : ''} ${fresh ? `${motion.fresh} ${message.mine ? motion.freshMine : ''}` : ''}`
  if (message.mine) {
    return (
      <>
        <div className={`${rowClass} ${styles.rowMine}`} data-mid={message.id}>
          {hoverReply}
          <div className={styles.mineWrap}>
            <Gesture canReply={message.kind !== 'deleted'} tap={message.kind === 'text'} onReply={onReply} onHold={onHold}>
              {special ? (
                <div title={clockTime(message.createdAt)}>{content}</div>
              ) : (
                <div className={`${styles.bubble} ${styles.bubbleMine} ${message.kind === 'deleted' ? styles.bubbleGone : ''}`} title={clockTime(message.createdAt)}>
                  {quote}
                  {content}
                  {message.kind === 'deleted' ? null : (
                    <span className={`${styles.bubbleTime} ${styles.bubbleTimeMine}`}>
                      <span>{clockTime(message.createdAt)}</span>
                      {tick ? <Ticks tick={tick} onDark /> : null}
                    </span>
                  )}
                </div>
              )}
            </Gesture>
            {special && tick && message.kind !== 'photo' ? (
              <span className={styles.tickRow}>
                <Ticks tick={tick} />
              </span>
            ) : null}
            {chip}
          </div>
        </div>
      </>
    )
  }
  return (
    <>
      <div className={rowClass} data-mid={message.id}>
        <div className={styles.bubbleWrap}>
          {showSender && !grouped ? (
            <button type="button" className={styles.senderName} onClick={() => (sender.avatar.support ? undefined : onProfile(sender.userId))}>
              {sender.username ? `@${sender.username}` : sender.displayName}
              {sender.avatar.support ? <VerifiedTick size={12} /> : null}
            </button>
          ) : null}
          <Gesture canReply={message.kind !== 'deleted'} tap={message.kind === 'text'} onReply={onReply} onHold={onHold}>
            <div
              className={special ? undefined : `${styles.bubble} ${message.kind === 'deleted' ? styles.bubbleGone : ''}`}
              title={clockTime(message.createdAt)}
            >
              {quote}
              {content}
              {message.kind === 'text' ? <span className={styles.bubbleTime}>{clockTime(message.createdAt)}</span> : null}
            </div>
          </Gesture>
          {chip}
        </div>
        {hoverReply}
      </div>
    </>
  )
}

/**
 * Touch gestures on a bubble: swipe right ~60px to reply (springs back), long-press ~450ms to react.
 * On desktop: hover reply button and double-click to react (no drag, so text can still be selected).
 */
/** A short note inside the phone screen ("Copied", "Chat deleted"); it outlives the menu or chat that caused it. */
function toast(text: string) {
  document.querySelectorAll(`.${styles.copiedToast}`).forEach((n) => n.remove())
  const el = document.createElement('div')
  el.className = styles.copiedToast
  el.setAttribute('role', 'status')
  el.textContent = text
  const host = document.querySelector(`.${styles.screen}`)?.parentElement
  ;(host ?? document.body).appendChild(el)
  window.setTimeout(() => el.remove(), 2200)
}

function Gesture({
  canReply,
  tap,
  onReply,
  onHold,
  children,
}: {
  canReply: boolean
  /** A plain tap opens the menu too (text; voice notes, photos and cards have taps of their own). */
  tap: boolean
  onReply: () => void
  onHold: (el: HTMLElement) => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const open = () => {
    const el = ref.current?.lastElementChild as HTMLElement | null
    if (el) onHold(el)
  }
  const st = useRef({ x: 0, y: 0, dx: 0, down: false, swiping: false, suppress: false, timer: 0, armed: false })
  const SWIPE_AT = 60

  const setOffset = (dx: number) => {
    const el = ref.current
    if (!el) return
    const shown = Math.min(Math.max(dx, 0), 100) * 0.6
    el.style.transition = 'none'
    el.style.transform = shown ? `translateX(${shown}px)` : ''
    el.style.setProperty('--swipe', String(Math.min(shown / (SWIPE_AT * 0.6), 1)))
  }
  const springBack = () => {
    const el = ref.current
    if (!el) return
    el.style.transition = 'transform 0.22s cubic-bezier(0.2, 1.3, 0.4, 1)'
    el.style.transform = ''
    el.style.setProperty('--swipe', '0')
  }
  const cancelPress = () => window.clearTimeout(st.current.timer)

  return (
    <div
      ref={ref}
      className={styles.gesture}
      onClick={tap ? open : undefined}
      onContextMenu={(e) => {
        e.preventDefault()
        cancelPress()
        if (!st.current.suppress) open()
      }}
      onClickCapture={(e) => {
        if (st.current.suppress) {
          e.stopPropagation()
          e.preventDefault()
          st.current.suppress = false
        }
      }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return
        const cur = st.current
        cur.x = e.clientX
        cur.y = e.clientY
        cur.dx = 0
        cur.down = true
        cur.swiping = false
        cur.armed = false
        cur.suppress = false
        cancelPress()
        cur.timer = window.setTimeout(() => {
          cur.suppress = true
          cur.down = false
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(10)
          open()
        }, 420)
      }}
      onPointerMove={(e) => {
        const cur = st.current
        if (!cur.down) return
        const dx = e.clientX - cur.x
        const dy = e.clientY - cur.y
        if (!cur.swiping && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
          cancelPress()
          if (canReply && Math.abs(dx) > Math.abs(dy) * 1.2 && dx > 0) {
            cur.swiping = true
            try {
              e.currentTarget.setPointerCapture(e.pointerId)
            } catch {}
          } else {
            cur.down = false
            return
          }
        }
        if (!cur.swiping) return
        cur.dx = dx
        setOffset(dx)
        if (dx >= SWIPE_AT && !cur.armed) {
          cur.armed = true
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(10)
        } else if (dx < SWIPE_AT) {
          cur.armed = false
        }
      }}
      onPointerUp={() => {
        const cur = st.current
        cancelPress()
        if (cur.swiping) {
          cur.suppress = true
          window.setTimeout(() => (cur.suppress = false), 60)
          if (cur.dx >= SWIPE_AT) onReply()
        }
        cur.down = false
        cur.swiping = false
        springBack()
      }}
      onPointerCancel={() => {
        cancelPress()
        st.current.down = false
        st.current.swiping = false
        springBack()
      }}
    >
      <span className={styles.swipeIcon} aria-hidden="true">
        <Reply size={16} />
      </span>
      {children}
    </div>
  )
}

/** ✓ sent · ✓✓ delivered · ✓✓ blue read. `onDark` = on your own (yellow) bubble. */
function Ticks({ tick, onDark = false }: { tick: Tick; onDark?: boolean }) {
  const Icon = tick === 'sent' ? Check : CheckCheck
  const label = tick === 'read' ? 'Read' : tick === 'delivered' ? 'Delivered' : 'Sent'
  return (
    <span
      role="img"
      aria-label={label}
      className={`${styles.tick} ${onDark ? styles.tickOnDark : ''} ${tick === 'read' ? styles.tickRead : ''}`}
    >
      <Icon size={15} strokeWidth={2.6} aria-hidden="true" />
    </span>
  )
}

/** One small pill per emoji on the bubble's bottom corner, with a count; yours is yellow. */
function ReactionChip({ reactions, mine, myName, onOpen }: { reactions: ChatReaction[]; mine: boolean; myName: string; onOpen: () => void }) {
  const emojis = [...new Set(reactions.map((r) => r.emoji))].slice(0, 4)
  return (
    <button
      type="button"
      className={`${styles.chipRow} ${mine ? styles.chipMine : ''}`}
      onClick={onOpen}
      aria-label={`${reactions.length} reaction${reactions.length === 1 ? '' : 's'}: who reacted`}
    >
      {emojis.map((emoji) => {
        const these = reactions.filter((r) => r.emoji === emoji)
        return (
          <span key={emoji} className={`${styles.chip} ${motion.pop} ${these.some((r) => r.username === myName) ? styles.chipYours : ''}`}>
            {emoji}
            {these.length > 1 ? <span className={styles.chipCount}>{these.length}</span> : null}
          </span>
        )
      })}
    </button>
  )
}

/** Who reacted with what. Tap your own line to take your reaction back. */
function ReactorsSheet({
  message,
  myName,
  onClose,
  onRemove,
}: {
  message: ChatMessage | null
  myName: string
  onClose: () => void
  onRemove: (message: ChatMessage, emoji: string) => void
}) {
  const reactions = message?.reactions ?? []
  return (
    <div className={styles.sheetBackdrop} onClick={onClose}>
      <div className={styles.sheet} role="dialog" aria-label="Reactions" onClick={(e) => e.stopPropagation()}>
        <div className={styles.sheetHead}>
          <strong>Reactions · {reactions.length}</strong>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <ul className={styles.reactorList}>
          {reactions.map((r) => {
            const you = r.username === myName
            return (
              <li key={r.userId + r.emoji}>
                <button
                  type="button"
                  className={styles.reactorRow}
                  disabled={!you || !message}
                  onClick={() => message && onRemove(message, r.emoji)}
                >
                  <span className={styles.reactorEmoji}>{r.emoji}</span>
                  <span className={styles.reactorName}>{you ? 'You' : `@${r.username}`}</span>
                  {you ? <span className={styles.reactorHint}>Tap to remove</span> : null}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/**
 * Invites and visits as cards with a button: "Accept invite" goes to their place, "Visit now"
 * pays them a visit back. Your own invites / visits show what happened.
 */
function NoticePill({ message, onVisit }: { message: ChatMessage; onVisit: (username: string | undefined) => void }) {
  const name = message.sender?.username ? `@${message.sender.username}` : (message.sender?.displayName ?? 'They')
  const invite = message.kind === 'invite'
  const title = invite
    ? message.mine
      ? 'You invited them over'
      : `${name} invited you over`
    : message.mine
      ? `You visited @${message.body}`
      : `${name} visited your place`
  const sub = invite ? (message.mine ? 'Waiting for them to come' : 'Come and hang out at their place') : message.mine ? 'You stopped by' : 'Pay them a visit back'
  const action = message.mine ? null : invite ? 'Accept invite' : 'Visit now'
  const where = invite ? message.body || message.sender?.username : message.sender?.username
  return (
    <div className={`${styles.actionRow} ${message.mine ? styles.actionRowMine : ''}`}>
      <div className={`${styles.actionCard} ${invite ? styles.actionInvite : styles.actionVisit}`}>
        <span className={styles.actionIcon} aria-hidden="true">
          {invite ? <Home size={18} /> : <DoorOpen size={18} />}
        </span>
        <span className={styles.actionText}>
          <strong>{title}</strong>
          <span>{sub}</span>
        </span>
        <span className={styles.actionTime}>{clockTime(message.createdAt)}</span>
        {action ? (
          <button type="button" className={styles.actionBtn} onClick={() => onVisit(where)}>
            {action}
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** "@x challenged you to Snooker" — Open goes to the Games app's challenges list. */
function GameNotice({ message }: { message: ChatMessage }) {
  let info: { matchId?: string; game?: string; stake?: number; sat?: boolean } = {}
  try {
    info = JSON.parse(message.body) as typeof info
  } catch {}
  const game = info.game === 'snooker' ? '8 Ball Pool' : info.game === 'chess' ? 'Chess' : info.game === 'ludo' ? 'Ludo' : info.game === 'tictactoe' ? 'Tic tac toe' : 'a game'
  const stake = info.stake ? ` · ${naira(info.stake)}` : ''
  const name = message.sender?.username ? `@${message.sender.username}` : 'They'
  const text = info.sat
    ? message.mine
      ? `🪑 You sat at their ${game} table${stake}`
      : `🪑 ${name} sat at your ${game} table${stake}. Your match is live`
    : message.mine
      ? `🎮 You challenged them to ${game}${stake}`
      : `🎮 ${name} challenged you to ${game}${stake}`
  return (
    <div className={styles.noticeRow}>
      <span className={`${styles.noticePill} ${styles.noticeGame}`}>
        {text} · {clockTime(message.createdAt)}
        {!message.mine ? (
          <button type="button" className={styles.noticeLink} onClick={() => requestOpenGames(info.sat && info.matchId ? { matchId: info.matchId } : {})}>
            {info.sat ? 'Play' : 'Open'}
          </button>
        ) : null}
      </span>
    </div>
  )
}

function StickerArt({ id, size }: { id: string; size: number }) {
  const sticker = stickerById(id)
  if (!sticker) return <span style={{ fontSize: size * 0.8 }}>✨</span>
  if (sticker.src) return <img src={sticker.src} alt={sticker.label} width={size} height={size} draggable={false} />
  return (
    <span className={styles.stickerEmoji} style={{ fontSize: size * 0.86 }} role="img" aria-label={sticker.label}>
      {sticker.emoji}
    </span>
  )
}

/** What goes inside a message: text, a big sticker, a come-over card or a money card. */
function MessageContent({ message, onVisit }: { message: ChatMessage; onVisit: (username: string | undefined) => void }) {
  if (message.kind === 'voice') return <VoiceBubble messageId={message.id} body={message.body} mine={message.mine} />
  if (message.kind === 'sticker') {
    return (
      <span className={styles.sticker}>
        <StickerArt id={message.body} size={96} />
      </span>
    )
  }
  if (message.kind === 'money') {
    const amount = Number(message.body)
    return (
      <div className={`${styles.moneyCard} ${message.sender?.avatar.support ? styles.moneyCardSupport : ''}`}>
        <span className={styles.coin} aria-hidden="true">
          ₦
        </span>
        <span className={styles.moneyText}>
          <strong>{naira(amount)}</strong>
          <span className={styles.moneyStatus}>
            <Check size={13} aria-hidden="true" /> {message.mine ? 'Sent' : `Received from ${message.sender?.displayName ?? 'a friend'}`}
          </span>
        </span>
        <span className={styles.moneyTime}>{clockTime(message.createdAt)}</span>
      </div>
    )
  }
  return <p className={styles.body}>{message.body}</p>
}

const QUICK_AMOUNTS = [500, 1000, 2000, 5000]

/** Bottom sheet inside the phone: pick an amount and send it. */
function MoneySheet({
  peerName,
  balance,
  onClose,
  onSend,
}: {
  peerName: string
  balance: number | null
  onClose: () => void
  onSend: (amount: number) => Promise<{ ok: true } | { ok: false; error: string }>
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const amount = Number(value.replace(/[^0-9]/g, '')) || 0
  const tooMuch = balance != null && amount > balance
  const valid = amount >= TRANSFER_MIN && amount <= TRANSFER_MAX && !tooMuch

  const submit = async () => {
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    const res = await onSend(amount)
    setBusy(false)
    if (!res.ok) setError(res.error)
  }

  return (
    <div className={styles.sheetBackdrop} onClick={onClose}>
      <div className={styles.sheet} role="dialog" aria-label={`Send money to ${peerName}`} onClick={(e) => e.stopPropagation()}>
        <div className={styles.sheetHead}>
          <strong>Send money to {peerName}</strong>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {balance != null ? <p className={styles.sheetHint}>You have {naira(balance)}</p> : null}
        <label className={styles.amountField}>
          <span aria-hidden="true">₦</span>
          <input
            inputMode="numeric"
            autoFocus
            placeholder="0"
            aria-label="Amount in naira"
            value={amount ? amount.toLocaleString('en-NG') : ''}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit()
            }}
          />
        </label>
        <div className={styles.quickAmounts}>
          {QUICK_AMOUNTS.map((quick) => (
            <button key={quick} type="button" className={styles.quickAmount} onClick={() => setValue(String(quick))}>
              {naira(quick)}
            </button>
          ))}
        </div>
        {tooMuch ? <p className={styles.sendError}>That’s more than you have.</p> : null}
        {error ? <p className={styles.sendError}>{error}</p> : null}
        <button type="button" className={styles.sendMoney} disabled={!valid || busy} onClick={() => void submit()}>
          {busy ? 'Sending…' : amount ? `Send ${naira(amount)}` : 'Enter an amount'}
        </button>
        <p className={styles.sheetHint}>
          At least {naira(TRANSFER_MIN)}, up to your balance. Money can’t be taken back.
        </p>
      </div>
    </div>
  )
}

// —— Neighbours (hostel members) ——

function NeighboursView({
  chat,
  onBack,
  onProfile,
  onMessage,
}: {
  chat: ChatSummary
  onBack: () => void
  onProfile: (userId: string) => void
  onMessage: (userId: string) => void
}) {
  const [neighbours, setNeighbours] = useState<Neighbour[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!chat.hostelId) return
    void fetchNeighbours(chat.hostelId).then((res) => {
      if (res.ok) setNeighbours(res.neighbours)
      else setError(res.error)
    })
  }, [chat.hostelId])

  return (
    <Screen className={styles.screen}>
      <NavBar title="Neighbours" onBack={onBack} />
      <div className={styles.scroll}>
        {neighbours == null && !error ? <AppLoading label="Loading neighbours…" /> : null}
        {error ? <AppError>{error}</AppError> : null}
        {neighbours?.map((n) => (
          <div key={n.userId} className={styles.personRow}>
            <button type="button" className={styles.personMain} onClick={() => (n.avatar.support ? undefined : onProfile(n.userId))}>
              <Avatar person={n} size={38} />
              <span className={styles.personText}>
                <span className={styles.personName}>
                  {n.displayName}
                  {n.isMe ? <span className={styles.you}> · You</span> : null}
                </span>
              </span>
            </button>
            {n.isMe ? null : (
              <button type="button" className={styles.smallBtn} onClick={() => onMessage(n.userId)}>
                Message
              </button>
            )}
          </div>
        ))}
      </div>
    </Screen>
  )
}
