import { ImageResponse } from 'next/og'
import { previewChallenge } from '@/lib/game/ict-preview'
import { cardScene, ordinal, timeTaken } from '@/lib/game/ict-api'
import { ICT_HALL_DATA } from '@/lib/seo/ict-hall-data'
import { LOGO_DATA_URL } from '@/lib/seo/logo-data'

const INK = '#14213a'
const MUTED = '#4d5b75'

/**
 * The picture under a shared link. WhatsApp can't see the card drawn on the player's phone, so this one is made here.
 * 800×420 on purpose: it's a PNG, and at full size the photo takes it past what WhatsApp will show.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const c = await previewChallenge(code)
  if (!c) return new Response(null, { status: 307, headers: { Location: '/og-map.jpg', 'Cache-Control': 'no-store' } })
  return new ImageResponse(
    (
      <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', background: '#edf1f7', color: INK }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={ICT_HALL_DATA[cardScene(code)]} width={355} height={342} style={{ position: 'absolute', right: 0, top: 0 }} />
        <div style={{ display: 'flex', position: 'absolute', left: 430, top: 0, width: 90, height: 342, background: 'linear-gradient(90deg, #edf1f7 30%, rgba(237,241,247,0))' }} />
        <div style={{ display: 'flex', flex: 1, flexDirection: 'column', padding: '28px 42px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 23 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
              <img src={LOGO_DATA_URL} width={43} height={43} />
              Ekpoma Life
            </div>
            {c.week ? <div style={{ display: 'flex', background: '#ffc23a', padding: '7px 16px' }}>Challenge week</div> : null}
          </div>
          <div style={{ display: 'flex', marginTop: 22, fontSize: 25, color: MUTED }}>{`${(c.name ?? 'A friend').slice(0, 20)} scored`}</div>
          <div style={{ display: 'flex', fontSize: 112, lineHeight: 1.05, letterSpacing: -4, color: '#1f55c4' }}>{`${c.score}/${c.total}`}</div>
          <div style={{ display: 'flex', fontSize: 31 }}>{`in ${c.course}, ${timeTaken(c.seconds)}`}</div>
          {c.place ? <div style={{ display: 'flex', marginTop: 7, fontSize: 21, color: '#0b6e3d' }}>{`${c.place.department.slice(0, 24)} is ${ordinal(c.place.place)} this week`}</div> : null}
        </div>
        <div style={{ display: 'flex', background: '#ffc23a', padding: '20px 42px', fontSize: 31 }}>Think you can beat me? Tap to try</div>
      </div>
    ),
    { width: 800, height: 420, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=3600' } },
  )
}
