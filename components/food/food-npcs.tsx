'use client'

import { Html } from '@react-three/drei'
import bubbleStyles from '@/components/room/head-bubble.module.css'
import { useRef } from 'react'
import { CharacterFigure, type FigurePose } from '@/components/look/character-figure'
import type { FoodNpc } from '@/lib/game/food-room'

/** A food place's staff behind the counter and its diners. Tap staff to order, diners to chat. */
export function FoodNpcs({ npcs, onTap, bubbles, staffIcon = '🍛', names = true, steady = false, atComputer = false }: { /** Seated ones are writing at a computer. */ atComputer?: boolean; /** Name tags keep one readable size however far the camera is. */ steady?: boolean; staffIcon?: string; /** Show name tags and speech. */ names?: boolean; npcs: FoodNpc[]; onTap?: (npc: FoodNpc) => void; bubbles?: Record<string, string> }) {
  const sit = useRef<FigurePose | null>(atComputer ? 'exam' : 'sit')
  const stand = useRef<FigurePose | null>(null)
  const still = useRef(false)
  return (
    <>
      {npcs.map((npc) => {
        const bubble = bubbles?.[npc.id]
        return (
          <group key={npc.id} position={[npc.x, npc.y, npc.z]} rotation={[0, npc.heading, 0]}>
            <CharacterFigure appearance={npc.appearance} pose={npc.seated ? sit : stand} moving={still} />
            {onTap ? (
              <mesh
                position={[0, 0.95, 0]}
                onClick={(e) => {
                  e.stopPropagation()
                  onTap(npc)
                }}
              >
                <capsuleGeometry args={[0.32, 1.0, 4, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
            ) : null}
            {/* Hidden, not removed: a tag added while its person is behind the camera would float in the wrong place */}
            <Html position={[0, npc.seated ? 1.95 : 2.15, 0]} center distanceFactor={steady ? undefined : 9} zIndexRange={[10, 0]} style={{ pointerEvents: 'none', visibility: names ? 'visible' : 'hidden' }}>
              {bubble ? (
                <span className={bubbleStyles.speech}>
                  <span className={bubbleStyles.speechName}>{npc.name}</span>
                  {bubble}
                </span>
              ) : (
                <span
                  style={{
                    display: 'inline-block',
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: npc.seated ? 'rgba(17,12,40,0.6)' : 'rgba(15,118,110,0.9)',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {npc.seated ? npc.name : `${staffIcon} ${npc.name}`}
                </span>
              )}
            </Html>
          </group>
        )
      })}
    </>
  )
}
