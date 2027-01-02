'use client'

import { useUpdateAvailable } from '@/lib/game/update-check'
import { setPhoneOpenFlag } from '@/lib/game/phone-open'
import { BackgroundNotifications } from './background-notifications'
import { TopPanel } from './top-panel'
import { useMissionsSeen } from './use-missions-seen'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { BuySheet } from '@/components/hud/buy-sheet'
import { TopUpSheet } from '@/components/hud/topup-sheet'
import { ChangeDreamDialog } from '@/components/hud/change-dream-dialog'
import { DreamCelebration } from '@/components/hud/dream-celebration'
import { EventDialog } from '@/components/hud/event-dialog'
import { MapPlaceSheet } from '@/components/hud/map-place-sheet'
import { HouseSheet } from '@/components/hud/house-sheet'
import { DriveHud } from '@/components/drive/drive-hud'
import { RadioDock } from '@/components/radio/radio-dock'
import { StreetDrive } from '@/components/drive/street-drive'
import { useDrive } from '@/lib/game/drive'
import { SchoolCard } from '@/components/school/school-card'
import { MissionsSheet } from '@/components/missions/missions-sheet'
import { useMissions } from '@/lib/game/missions-api'
import { MissionsPill } from '@/components/missions/missions-pill'
import { MarketHubSheet } from '@/components/hud/market-hub-sheet'
import { MeCard } from '@/components/hud/me-card'
import { PhoneDialog } from '@/components/hud/phone-dialog'
import { useExamOpenFlag } from '@/lib/game/exam-open'
import { PlayNav, type PlayTab } from '@/components/hud/play-nav'
import { ProfileSheet } from '@/components/hud/profile-sheet'
import { SettingsSheet } from '@/components/hud/settings-sheet'
import { StatusBar } from '@/components/hud/status-bar'
import { ToastLayer } from '@/components/hud/toast-layer'
import { TopBar } from '@/components/hud/top-bar'
import { WelcomeCard } from '@/components/hud/welcome-card'
import { LoginExplore } from '@/components/auth/login-explore'
import { useGame } from '@/hooks/use-game'
import { useLowPerf } from '@/hooks/use-low-perf'
import { takeNavIntent } from '@/lib/game/nav-intent'
import { buyUi, enterBuyMode, exitBuyMode, useBuyUi } from '@/lib/game/home-buy-store'
import { isComingSoon, placeFor } from '@/lib/game/place-info'
import { interiorPlaceId } from '@/lib/game/home-place'
import { OPEN_CHAT_EVENT } from '@/lib/game/open-chat'
import { OPEN_GAMES_EVENT } from '@/lib/game/open-games'
import { OPEN_SPACES_EVENT, captureSpaceLink, requestOpenSpace, takeStoredSpaceLink } from '@/lib/game/open-spaces'
import { ChallengePopup, useIncomingChallenges } from '@/components/hud/challenge-popup'
import { ActionTiles } from '@/components/hud/action-tiles'
import { usePlaceSheetActive } from '@/components/hud/place-sheet'
import { playerHasPhone } from '@/lib/game/phone-config'
import { pushNavigation } from '@/lib/navigation/safe-nav'
import { cn } from '@/lib/utils'
import hudStyles from './life-hud.module.css'
import styles from './hud.module.css'
import { HostelFinder } from '@/components/hostel/hostel-finder'
import { AdViewer } from './ad-viewer'
import { useChatUnread } from '@/hooks/use-chat-unread'
import { TravelControl } from '@/components/travel/travel-control'
import travelStyles from '@/components/travel/travel.module.css'
import { openTravel } from '@/lib/game/trip'
import { cancelActivity } from '@/lib/game/activity'
import { STREET_AND_TRAVEL } from '@/lib/flags'
import { CoachTour } from '@/components/coach/coach-tour'
import { MessageChip } from '@/components/hud/message-chip'
import { coachSignal, requestTip } from '@/lib/game/coach-api'
import { SazzaLive } from '@/components/hud/sazza-live'
import { OPEN_BANK_EVENT } from '@/lib/game/open-bank'
import { EmailReward } from '@/components/hud/email-reward'
import { GiftNotice } from '@/components/hud/gift-notice'

export function Hud() {
  const { isGuest, state, booting, bootError, retryBoot, select, selectedId, toast, logOut, notifyToast } =
    useGame()
  const guest = isGuest
  const lowPerf = useLowPerf()
  const [phoneOpen, setPhoneOpen] = useState(false)
  // The map pauses while the phone covers it (smoother app opening on phones)
  useEffect(() => {
    setPhoneOpenFlag(phoneOpen)
    return () => setPhoneOpenFlag(false)
  }, [phoneOpen])
  const [buyOpen, setBuyOpen] = useState(false)
  const [missionsOpen, setMissionsOpen] = useState(false)
  // Phones: the panel that drops down from the middle of the top bar
  const [panelOpen, setPanelOpen] = useState(false)
  const [hudRoot, setHudRoot] = useState<HTMLDivElement | null>(null)
  const missionsView = useMissions(!isGuest && Boolean(state))
  const missionsFresh = useMissionsSeen(missionsView, missionsOpen || panelOpen)
  const [topUpOpen, setTopUpOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  // Which profile tab opens: the needs pill and the mood chip go straight to Needs
  const [profileTab, setProfileTab] = useState<'profile' | 'needs'>('profile')
  const [dreamOpen, setDreamOpen] = useState(false)
  const [tab, setTab] = useState<PlayTab>('map')
  // Inside your own home the Buy tab is Buy mode (furniture); everywhere else it is the town shop
  const homeBuy = useBuyUi()
  const router = useRouter()
  const pathname = usePathname()
  const atComputer = useExamOpenFlag()
  // Leaving the place (to the map or another building) stops whatever you were doing there
  const locationId = state?.locationId
  useEffect(() => {
    cancelActivity()
  }, [pathname, locationId])
  const hasPhone = playerHasPhone(state?.hasPhone)
  // Hostel chat unread counts toward the phone badge too
  const chatUnread = useChatUnread(!guest && Boolean(state))
  // Snooker (and later other games) challenges waiting for an answer
  const challenges = useIncomingChallenges(!guest && Boolean(state) && hasPhone)
  // A place sheet (club…) is at the bottom: the avatar card sits above it
  const placeSheet = usePlaceSheetActive()
  // At the wheel: the driving buttons take the bottom of the screen
  const driving = Boolean(useDrive()) && pathname === '/'
  // /room is your house and every building's inside; /club/<id> is a club's inside
  const inBuilding = pathname === '/room' || pathname.startsWith('/room/') || pathname.startsWith('/club/')
  // Tapped a place on the map: its sheet (about, ways to get there, Go) is up
  const mapSheetHidden = pathname !== '/' || phoneOpen || buyOpen
  const mapSheetOpen = !mapSheetHidden && (Boolean(placeFor(selectedId)) || isComingSoon(selectedId))
  // A newer deployed build counts as one on the phone badge (its Refresh card is on the phone)
  const updateReady = Boolean(useUpdateAvailable())
  const unread = useMemo(() => {
    if (!hasPhone) return 0
    const feed = state?.feed.filter((entry) => entry.day === state.day).length ?? 0
    return Math.min(9, feed + chatUnread + challenges.incoming.length + (updateReady ? 1 : 0))
  }, [hasPhone, state, chatUnread, challenges.incoming.length, updateReady])

  useEffect(() => {
    if (pathname?.startsWith('/room')) {
      setTab('home')
    }
  }, [pathname])

  // Coach marks: the tour hears about the phone and missions opening; one-time tips for Buy mode and Forbes
  useEffect(() => {
    if (phoneOpen) coachSignal('phone-open')
  }, [phoneOpen])
  useEffect(() => {
    if (missionsOpen || panelOpen) coachSignal('missions-open')
  }, [missionsOpen, panelOpen])
  useEffect(() => {
    if (homeBuy.active) requestTip('buy-mode')
  }, [homeBuy.active])
  useEffect(() => {
    if (!guest && (selectedId === 'forbes' || locationId === 'forbes')) requestTip('forbes')
  }, [guest, selectedId, locationId])

  // Leaving Buy mode (Exit, or stepping outside) puts the nav back on Home
  useEffect(() => {
    if (!homeBuy.active && pathname === '/room') setTab((current) => (current === 'buy' && !buyOpen ? 'home' : current))
  }, [homeBuy.active, pathname, buyOpen])

  useEffect(() => {
    const intent = takeNavIntent()
    if (!intent || guest || !state) return
    if (intent === 'home') {
      pushNavigation(router, '/room')
      return
    }
    if (intent === 'map') {
      setTab('map')
      select(null)
      return
    }
    if (intent === 'buy') {
      setTab('buy')
      setBuyOpen(true)
      select('town-shop-1')
      return
    }
    if (intent === 'phone') {
      setTab('phone')
      setPhoneOpen(true)
    }
  }, [guest, router, select, state])

  // A shared Space link (?space=…): keep it through login, then open the phone on that room
  useEffect(() => {
    captureSpaceLink()
    if (guest || !state || !hasPhone) return
    const link = takeStoredSpaceLink()
    if (!link) return
    // After the listeners below are attached
    window.setTimeout(() => requestOpenSpace(link), 0)
  }, [guest, state, hasPhone])

  // Visiting someone (/room/<username>, e.g. "Visit now" in Messages): put the phone away so their house shows
  useEffect(() => {
    if (!pathname?.startsWith('/room/')) return
    setPhoneOpen(false)
    setBuyOpen(false)
    setTab('home')
  }, [pathname])

  // "Message" / "Challenge" from outside the phone (club People list, profile, chat note) opens the phone
  useEffect(() => {
    const onOpenChat = () => {
      if (!state) return
      select(null)
      setBuyOpen(false)
      setTab('phone')
      setPhoneOpen(true)
    }
    window.addEventListener(OPEN_CHAT_EVENT, onOpenChat)
    window.addEventListener(OPEN_GAMES_EVENT, onOpenChat)
    window.addEventListener(OPEN_SPACES_EVENT, onOpenChat)
    window.addEventListener(OPEN_BANK_EVENT, onOpenChat)
    return () => {
      window.removeEventListener(OPEN_SPACES_EVENT, onOpenChat)
      window.removeEventListener(OPEN_BANK_EVENT, onOpenChat)
      window.removeEventListener(OPEN_CHAT_EVENT, onOpenChat)
      window.removeEventListener(OPEN_GAMES_EVENT, onOpenChat)
    }
  }, [state, select])

  const openProfile = (section: 'profile' | 'needs') => {
    setProfileTab(section)
    setProfileOpen(true)
  }

  const onTab = (next: PlayTab) => {
    if (next !== 'buy') exitBuyMode()
    // Buy is furniture for your own room, so it only works inside it
    if (next === 'buy') {
      // (a hired decorator's job key also makes Buy available inside someone else's house, /room/<name>)
      if ((pathname === '/room' || pathname.startsWith('/room/')) && buyUi().available) {
        setBuyOpen(false)
        setPhoneOpen(false)
        setTab('buy')
        enterBuyMode()
        return
      }
      if (pathname === '/room') {
        // On /room but outside (street) or the room is still loading
        notifyToast('Go inside your room to buy furniture', false)
        return
      }
      notifyToast('Go to your room to buy furniture', false, { label: 'Go to my room', href: '/room' })
      return
    }
    // Phone opens straight away; it shows a loading screen until the game state arrives
    if (next === 'phone' && !state) {
      setTab('phone')
      setBuyOpen(false)
      setPhoneOpen(true)
      return
    }
    setTab(next)
    if (next === 'home') {
      setBuyOpen(false)
      setPhoneOpen(false)
      pushNavigation(router, '/room', pathname)
      return
    }
    if (next === 'map') {
      setBuyOpen(false)
      setPhoneOpen(false)
      if (state) select(null)
      pushNavigation(router, '/', pathname)
      return
    }
    if (!state) return
    if (next === 'phone') {
      select(null)
      setBuyOpen(false)
      setPhoneOpen(true)
    }
  }

  const cashLoading = booting

  if (guest) {
    return (
      <div className={cn(hudStyles.root, lowPerf && hudStyles.lowPerf)}>
        <div className={`${styles.safe} absolute inset-x-0 top-0`}>
          <div className={styles.topWrap}>
            <TopBar />
          </div>
          {/* Like Lagos Life: small white pills, one centred row under the top bar */}
          <div className="pointer-events-auto mt-3 flex justify-center px-3">
            <LoginExplore />
          </div>
        </div>
        <div className={styles.bottomDock}>
          <WelcomeCard />
        </div>
        <MapPlaceSheet hidden={mapSheetHidden} />
      <MarketHubSheet hidden={mapSheetHidden} />
        <DreamCelebration />
        <EventDialog />
        <AdViewer />
      </div>
    )
  }

  // Today's missions pill: its own slim row under the status bar
  // Buy mode and the ICT computers bring their own controls, so the HUD steps aside
  const aside = homeBuy.active || atComputer
  const missionsRow = missionsView && !phoneOpen && !buyOpen && !aside && !driving ? missionsView : null

  return (
    <div
      ref={setHudRoot}
      className={cn(hudStyles.root, lowPerf && hudStyles.lowPerf, panelOpen && hudStyles.raised)}
      aria-busy={cashLoading || undefined}
    >
      {/* Your own car's street view: under every other HUD layer, over the map */}
      {driving ? <StreetDrive /> : null}
      {/* Buy mode has its own top pills (wallet, turn, exit), so the status bar steps aside */}
      <div className={`${styles.safe} ${styles.top} absolute inset-x-0 top-0`} data-lit={panelOpen || undefined} hidden={aside}>
        <div className={styles.topWrap}>
          <StatusBar
            state={state}
            cashLoading={cashLoading}
            onShop={() => setTopUpOpen(true)}
            onRetry={bootError ? retryBoot : undefined}
            panel={{ open: panelOpen, fresh: missionsFresh, onToggle: () => setPanelOpen((v) => !v) }}
          />
        </div>
        {/* Today's missions: slim pill under the status bar, its own row so it never covers other HUD buttons */}
        {missionsRow ? (
          <div className={styles.missionRow}>
            <MissionsPill view={missionsRow} onOpen={() => setMissionsOpen(true)} />
          </div>
        ) : null}
        {/* What you're doing and what's next (Sims-style tiles): fills up, ✕ cancels */}
        <div className={styles.activityRow} style={driving ? { display: "none" } : undefined}>
          <ActionTiles />
        </div>
        {/* At a school building: level, CGPA, exam prep and today's classes */}
        {/* Only inside the class itself, not on the map after you walk out */}
        {!phoneOpen && !buyOpen && pathname === '/room' ? <SchoolCard /> : null}
        {/* Home (My Room): find / join your real hostel — not while visiting someone (/room/[username]) */}
        {state && pathname === '/room' && !interiorPlaceId(state.locationId, state.lodgingId) ? (
          <div className={styles.topWrap}>
            <HostelFinder />
          </div>
        ) : null}
      </div>

      <ToastLayer toast={toast} state={state} />
      {/* Club night: "Sazza is live" drops in at 10pm WAT, once a night */}
      <SazzaLive />
      {/* Money Ekpoma Life sent you (e.g. sorry for the downtime): once, after Welcome back */}
      <GiftNotice />
      {/* An ICT challenge reward waiting for a confirmed email */}
      <EmailReward />
      {hasPhone && !aside ? <MessageChip unread={chatUnread} hidden={phoneOpen || buyOpen} /> : null}
      {!guest && hasPhone ? <BackgroundNotifications chatUnread={chatUnread} challenges={challenges.incoming.length} /> : null}
      <ChallengePopup incoming={challenges.incoming} hidden={phoneOpen} onDone={() => void challenges.reload()} />

      {state && !aside && !mapSheetOpen && !driving ? (
        <MeCard state={state} onOpen={() => openProfile('profile')} onNeeds={() => openProfile('needs')} />
      ) : null}

      {/* Map: your house — flies the camera there and opens its sheet (address + how to get there) */}
      {driving ? <DriveHud /> : null}
      {state?.lodgingId && pathname === '/' && !driving && !selectedId && !placeSheet && !phoneOpen && !buyOpen ? (
        <div className={travelStyles.corner}>
          <button type="button" className={travelStyles.cornerBtn} onClick={() => select('home')} aria-label="Show my home on the map">
            🏠 Home
          </button>
        </div>
      ) : null}

      {/* Map: travel anywhere on campus (hidden while a place's sheet is up) */}
      {STREET_AND_TRAVEL && state && pathname === '/' && !driving && !selectedId && !placeSheet && !phoneOpen && !buyOpen ? (
        <div className={travelStyles.corner}>
          <button type="button" className={travelStyles.cornerBtn} data-coach="travel" onClick={openTravel}>
            🧭 Where to?
          </button>
        </div>
      ) : null}
      {STREET_AND_TRAVEL && state ? <TravelControl /> : null}

      {/* Inside a building or your house: a radio button (the phone has no radio) */}
      {inBuilding && !placeSheet && !phoneOpen && !buyOpen && !aside && !driving ? <RadioDock /> : null}

      {aside || driving ? null : <div className={styles.bottomDock}>
        <div className={styles.bottomRow}>
          <div className={styles.navSlot}>
            <PlayNav
              value={tab}
              onValueChange={onTab}
              badges={{ phone: unread }}
            />
          </div>
        </div>
      </div>}

      <MapPlaceSheet hidden={mapSheetHidden} />
      <MarketHubSheet hidden={mapSheetHidden} />
      <HouseSheet hidden={mapSheetHidden} />
      <MissionsSheet open={missionsOpen && !phoneOpen} onClose={() => setMissionsOpen(false)} />
      <TopPanel open={panelOpen && !phoneOpen && !aside} root={hudRoot} onClose={() => setPanelOpen(false)} onMissions={() => setMissionsOpen(true)} />
      <BuySheet
        open={buyOpen}
        onOpenChange={(open) => {
          setBuyOpen(open)
          if (!open && tab === 'buy') setTab('map')
        }}
      />
      <TopUpSheet open={topUpOpen} onOpenChange={setTopUpOpen} />
      <PhoneDialog
        open={phoneOpen}
        onOpenChange={(open) => {
          setPhoneOpen(open)
          if (!open && tab === 'phone') setTab('map')
        }}
      />
      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} onLogOut={logOut} />
      {state ? (
        <ProfileSheet
          open={profileOpen}
          onOpenChange={setProfileOpen}
          initialTab={profileTab}
          state={state}
          onChangeDream={() => setDreamOpen(true)}
          onOpenSettings={() => {
            setProfileOpen(false)
            setSettingsOpen(true)
          }}
        />
      ) : null}
      <ChangeDreamDialog open={dreamOpen} onOpenChange={setDreamOpen} />
      <DreamCelebration />
      <EventDialog />
      <AdViewer />
      <CoachTour />
    </div>
  )
}
