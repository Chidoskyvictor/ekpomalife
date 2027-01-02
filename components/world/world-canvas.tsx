'use client'

import { useLowPerf } from '@/hooks/use-low-perf'
import { MAP_ONLY_PLACES } from '@/lib/game/home-place'
import { ContextRestore } from '@/components/three/context-restore'
import { MapControls, PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { NoToneMapping, PerspectiveCamera, Vector3 } from 'three'
import { getPlace, getPlaceByZone } from '@/lib/game/places'
import { isComingSoon, placeFor } from '@/lib/game/place-info'
import { mapPalette as MAP } from '@/lib/game/map-theme'
import { FIRST_SLAB, LAND_CENTER, MAP_ZONES, WORLD } from '@/lib/game/world-layout'
import { useGame } from '@/hooks/use-game'
import { MapLoadOverlay, useMapLoadProgress } from './map-load-overlay'
import { MapLoadReporter } from './map-load-reporter'
import { PlayerAvatar } from './player-avatar'
import { WorldGround } from './world-ground'
import { WorldRoads } from './world-roads'
import { WorldHighway } from './world-highway'
import { WorldScenery } from './world-scenery'
import { WorldBase } from './world-base'
import { WorldTrees } from './world-trees'
import { ExtSlabHostels } from './ext-slab-hostels'
import { HouseTargets } from './house-targets'
import { WorldZones } from './world-zones'
import { WorldZoneDebugPanel } from './world-zone-debug-panel'
import { BillboardDebugPanel } from './billboard-debug-panel'
import { ZoneStickerOverlay, ZoneStickerProjector, ZoneStickerProvider } from './world-zone-stickers'
import { ZoneDebugProvider } from './zone-debug-context'
import { markSceneReady, useTrip } from '@/lib/game/trip'
import { usePhoneOpenFlag } from '@/lib/game/phone-open'
import { useDrive } from '@/lib/game/drive'

const PITCH = (32 * Math.PI) / 180
const HEADING = 0
const DISTANCE = 145
const MIN_PITCH = (22 * Math.PI) / 180
const MAX_PITCH = (50 * Math.PI) / 180
const TARGET_PAD = 10

const CAMERA_OFFSET = new Vector3(
  DISTANCE * Math.sin(PITCH) * Math.sin(HEADING),
  DISTANCE * Math.cos(PITCH),
  DISTANCE * Math.sin(PITCH) * Math.cos(HEADING),
)

/** Light rig per game period — afternoon is the original tuned daylight. */
const SKY: Record<string, {
  ambient: number
  hemi: number
  hemiSky: string
  sun: number
  sunColor: string
  sunPos: [number, number, number]
  fill: number
  ground: string
}> = {
  morning: {
    ambient: 0.5,
    hemi: 0.95,
    hemiSky: '#E4EEFF',
    sun: 1.1,
    sunColor: '#FFEBCC',
    sunPos: [-60, 55, 30],
    fill: 0.26,
    ground: 'rgb(98, 172, 204)',
  },
  afternoon: {
    ambient: 0.55,
    hemi: 1,
    hemiSky: '#FFFFFF',
    sun: 1.2,
    sunColor: '#FFFFFF',
    sunPos: [40, 70, 22],
    fill: 0.28,
    ground: MAP.ground,
  },
  evening: {
    ambient: 0.34,
    hemi: 0.62,
    hemiSky: '#FFD2B0',
    sun: 0.95,
    sunColor: '#FFB070',
    sunPos: [75, 28, 18],
    fill: 0.14,
    ground: 'rgb(72, 128, 168)',
  },
  night: {
    ambient: 0.18,
    hemi: 0.34,
    hemiSky: '#C9D7E8',
    sun: 0.3,
    sunColor: '#B8C9E0',
    sunPos: [40, 70, 22],
    fill: 0.08,
    ground: '#2a4f66',
  },
}

function mobileDprCap() {
  return Math.min(2, window.devicePixelRatio || 1)
}

type PanControls = { target: Vector3; update: () => void }

function CameraRig({ focusId }: { focusId: string | null }) {
  const controls = useThree((state) => state.controls) as unknown as PanControls | null
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const goal = useRef<Vector3 | null>(null)
  /** Zoom-in for places you arrive at on the map (AAU gate): camera distance to reach, then null. */
  const zoomTo = useRef<number | null>(null)

  // A place's sheet covers the bottom of a phone (or the right side of a wide screen): slide the
  // picture so the building the camera glides to stays in the part you can still see
  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return
    if (focusId && (placeFor(focusId) || isComingSoon(focusId))) {
      const wide = size.width >= 900
      const x = wide ? 190 : 0
      const y = wide ? 0 : Math.round(Math.min(size.height * 0.5, 440) / 2)
      camera.setViewOffset(size.width, size.height, x, y, size.width, size.height)
    } else {
      camera.clearViewOffset()
    }
    camera.updateProjectionMatrix()
  }, [camera, focusId, size.width, size.height])

  useEffect(() => {
    if (!focusId) {
      goal.current = null
      return
    }
    const place = getPlace(focusId) ?? getPlaceByZone(focusId)
    const zone = MAP_ZONES.find((entry) => entry.id === (place?.zoneId ?? focusId))
    goal.current = zone ? new Vector3(zone.position[0], 0, zone.position[1] + 4) : null
    // At the AAU gate the map is the place: glide in close on the gate and the campus around it
    if (place && MAP_ONLY_PLACES.has(place.id) && controls) {
      zoomTo.current = Math.max(18, camera.position.distanceTo(controls.target) * 0.5)
    }
  }, [focusId, camera, controls])

  useFrame((_, delta) => {
    if (!controls) return
    if (goal.current) {
      const step = Math.min(1, delta * 3)
      const move = goal.current.clone().sub(controls.target).multiplyScalar(step)
      controls.target.add(move)
      camera.position.add(move)
      if (controls.target.distanceTo(goal.current) < 0.05) goal.current = null
    }
    if (zoomTo.current !== null) {
      const offset = camera.position.clone().sub(controls.target)
      const len = offset.length()
      const next = len + (zoomTo.current - len) * Math.min(1, delta * 2.5)
      camera.position.copy(controls.target).add(offset.setLength(next))
      if (Math.abs(next - zoomTo.current) < 0.2) zoomTo.current = null
    }
    const minX = WORLD.x - WORLD.w / 2 + TARGET_PAD
    const maxX = WORLD.x + WORLD.w / 2 - TARGET_PAD
    const minZ = WORLD.z - WORLD.d / 2 + TARGET_PAD
    const maxZ = WORLD.z + WORLD.d / 2 - TARGET_PAD
    const x = Math.min(maxX, Math.max(minX, controls.target.x))
    const z = Math.min(maxZ, Math.max(minZ, controls.target.z))
    if (x !== controls.target.x || z !== controls.target.z) {
      camera.position.x += x - controls.target.x
      camera.position.z += z - controls.target.z
      controls.target.x = x
      controls.target.z = z
    }
    controls.target.y = 0
    controls.update()
  })

  return null
}

/** Dev aid: add ?fps=1 to the URL (?fps=0 turns it off) to show frames drawn per second.
 *  With the demand frameloop it reads ~0 when the map is still; watch it while panning. */
function FpsCounter() {
  const [on] = useState(() => {
    const q = new URLSearchParams(window.location.search).get('fps')
    try {
      if (q === '1') sessionStorage.setItem('ekp:fps', '1')
      if (q === '0') sessionStorage.removeItem('ekp:fps')
      return sessionStorage.getItem('ekp:fps') === '1'
    } catch {
      return q === '1'
    }
  })
  const el = useRef<HTMLDivElement | null>(null)
  const frames = useRef(0)
  useEffect(() => {
    if (!on) return
    const div = document.createElement('div')
    div.style.cssText =
      'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:99999;pointer-events:none;' +
      'background:rgba(0,0,0,.72);color:#7CFC9A;font:700 13px/1.2 ui-monospace,monospace;padding:4px 8px;border-radius:6px'
    div.textContent = 'FPS —'
    document.body.appendChild(div)
    el.current = div
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      const fps = (frames.current * 1000) / (now - last)
      frames.current = 0
      last = now
      div.textContent = `FPS ${fps.toFixed(0)}`
      div.style.color = fps >= 50 ? '#7CFC9A' : fps >= 30 ? '#FFD45C' : '#FF6B6B'
    }, 500)
    return () => {
      window.clearInterval(id)
      div.remove()
      el.current = null
    }
  }, [on])
  useFrame(() => {
    if (on) frames.current++
  })
  return null
}

function MobileDprMonitor({
  onDecline,
  onIncline,
}: {
  onDecline: () => void
  onIncline: () => void
}) {
  return <PerformanceMonitor onDecline={onDecline} onIncline={onIncline} />
}

export function WorldCanvas() {
  const { state, selectedId, select } = useGame()
  // Slow phones get fewer cars on the highway
  const lowPerf = useLowPerf()
  // The map always shows daylight, whatever the real time is
  const period = 'afternoon' as const
  const night = false
  const trip = useTrip()
  // A ride's road view, or your own car's street view, covers the map
  // Always call the hook: skipping it while a trip is driving changed the hook order and crashed the map on arrival
  const drive = useDrive()
  const driving = Boolean(trip?.drive && !trip.done) || Boolean(drive)
  const phoneOpen = usePhoneOpenFlag()
  const { targetPercent, assetsDone, onProgress } = useMapLoadProgress()
  // A trip to a campus place waits for the map to finish loading
  useEffect(() => {
    if (!assetsDone) return
    markSceneReady('map')
    return () => markSceneReady('map', false)
  }, [assetsDone])
  const [mobile, setMobile] = useState(
    () => window.matchMedia('(max-width: 767px), (pointer: coarse)').matches,
  )
  const [mobileDpr, setMobileDpr] = useState(() =>
    typeof window !== 'undefined' ? mobileDprCap() : 2,
  )

  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px), (pointer: coarse)')
    const sync = () => setMobile(query.matches)
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (mobile) setMobileDpr(mobileDprCap())
  }, [mobile])

  const onMobileDprDecline = useCallback(() => {
    setMobileDpr((current) => (current > 1.5 ? 1.5 : 1.25))
  }, [])

  const onMobileDprIncline = useCallback(() => {
    setMobileDpr((current) => {
      const cap = mobileDprCap()
      if (current < 1.5) return 1.5
      if (current < cap) return cap
      return current
    })
  }, [])

  const sky = SKY[period] ?? SKY.afternoon
  const ambient = sky.ambient
  const hemi = sky.hemi * (mobile ? 1.15 : 1)
  const sun = sky.sun * (mobile ? 1.12 : 1)
  const fill = sky.fill
  const ground = sky.ground

  return (
    <ZoneDebugProvider>
    <ZoneStickerProvider>
    <div
      className="absolute inset-0 isolate z-0"
      style={{ background: ground }}
      aria-label="Interactive map of Ekpoma"
      role="application"
    >
      <WorldZoneDebugPanel />
      <BillboardDebugPanel />
      <MapLoadOverlay targetPercent={targetPercent} assetsDone={assetsDone} />
      <Canvas
        shadows={!mobile}
        // The highway drive or the phone covers the map: stop drawing it until it's visible again
        frameloop={driving || phoneOpen ? 'never' : 'always'}
        dpr={mobile ? mobileDpr : [1, 1.75]}
        gl={{
          antialias: true,
          ...(mobile ? {} : { powerPreference: 'high-performance' as const }),
          failIfMajorPerformanceCaveat: false,
          toneMapping: NoToneMapping,
          toneMappingExposure: night ? 0.72 : 1,
        }}
        camera={{
          position: [LAND_CENTER.x + CAMERA_OFFSET.x, CAMERA_OFFSET.y, LAND_CENTER.z + CAMERA_OFFSET.z],
          fov: 42,
          near: 0.5,
          far: 420,
        }}
        onCreated={({ gl }) => {
          // Avoid a black clear-color flash before the ground color attaches.
          gl.setClearColor(ground, 1)
        }}
        onPointerMissed={() => select(null)}
      >
        {mobile ? (
          <MobileDprMonitor onDecline={onMobileDprDecline} onIncline={onMobileDprIncline} />
        ) : null}
        <ContextRestore />
        <FpsCounter />
        <MapLoadReporter onProgress={onProgress} />
        <color attach="background" args={[ground]} />
        <fog attach="fog" args={[ground, 230, 420]} />
        <ambientLight intensity={ambient} />
        <hemisphereLight args={[sky.hemiSky, MAP.land, hemi]} />
        <directionalLight
          position={sky.sunPos}
          intensity={sun}
          color={sky.sunColor}
          castShadow={!mobile}
          shadow-mapSize={mobile ? [512, 512] : [1024, 1024]}
          shadow-camera-left={-140}
          shadow-camera-right={140}
          shadow-camera-top={140}
          shadow-camera-bottom={-140}
          shadow-bias={-0.0004}
          shadow-intensity={0.28}
        />
        <directionalLight position={[-28, 36, -18]} intensity={fill} color="#F2FBFF" />
        <WorldBase color={ground} />
        <WorldGround />
        <WorldRoads />
        <Suspense fallback={null}>
          <WorldHighway cars={lowPerf ? 4 : 10} />
        </Suspense>
        <WorldTrees mobile={mobile} />
        <WorldScenery mobile={mobile} night={night} />
        <WorldZones />
        <Suspense fallback={null}>
          <ExtSlabHostels />
        </Suspense>
        {/* players' houses in the estates: tap one for its sheet */}
        <HouseTargets />
        <Suspense fallback={null}>
          {state ? <PlayerAvatar locationId={state.locationId} color={state.avatarColor} appearance={state.appearance} /> : null}
        </Suspense>
        <MapControls
          makeDefault
          enableRotate
          screenSpacePanning
          minPolarAngle={MIN_PITCH}
          maxPolarAngle={MAX_PITCH}
          minDistance={60}
          maxDistance={220}
          zoomSpeed={0.7}
          rotateSpeed={0.45}
          target={[FIRST_SLAB.x, 0, FIRST_SLAB.z]}
        />
        <CameraRig focusId={selectedId} />
        <ZoneStickerProjector />
      </Canvas>
      <ZoneStickerOverlay />
    </div>
    </ZoneStickerProvider>
    </ZoneDebugProvider>
  )
}
