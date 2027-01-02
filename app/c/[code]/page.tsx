import type { Metadata } from 'next'
import { ChallengeScreen } from '@/components/ict/challenge-screen'
import { previewChallenge } from '@/lib/game/ict-preview'
import { pageMetadata } from '@/lib/seo/metadata'
import { absoluteUrl } from '@/lib/seo/site'

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ a?: string | string[] }> }

/** What WhatsApp and the others show under the link. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params
  const c = await previewChallenge(code)
  const title = c ? `${c.name ?? 'A friend'} scored ${c.score}/${c.total} in ${c.course}` : 'ICT challenge: Ekpoma Life'
  const description = 'Think you can beat them? Same 20 questions, 15 minutes, no sign-up.'
  const base = pageMetadata({ title, description, path: `/c/${code}`, index: false })
  if (!c) return base
  const images = [{ url: absoluteUrl(`/c/${code}/card`), width: 800, height: 420, alt: title }]
  return { ...base, openGraph: { ...base.openGraph, images }, twitter: { ...base.twitter, images } }
}

/** A friend's ICT challenge. `?a=` carries an ambassador's code, if the link came from one. */
export default async function ChallengePage({ params, searchParams }: Props) {
  const { code } = await params
  const { a } = await searchParams
  return <ChallengeScreen code={code} ambassador={typeof a === 'string' ? a : undefined} />
}
