import { PlayShell } from '@/components/play-shell'
import { HomeLanding } from '@/components/seo/home-landing'
import { HomeOnly } from '@/components/seo/home-only'
import type { Viewport } from 'next'
import localFont from 'next/font/local'
import { NoHScrollGuard } from '@/components/dev/no-hscroll-guard'
import { RateLimitToast } from '@/components/ui/rate-limit-toast'
import { TripLayer } from '@/components/travel/trip-layer'
import { MusicPlayer } from '@/components/audio/music-player'
import { SfxPlayer } from '@/components/audio/sfx-player'
import { FaceHost } from '@/components/look/player-face'
import '@/components/arc/foundation.css'
import './globals.css'
import { rootMetadata } from '@/lib/seo/metadata'
import { THEME_INIT_SCRIPT } from '@/lib/theme'

export const metadata = rootMetadata

// Fonts are bundled in app/fonts (Latin, variable weight) instead of downloaded from Google on
// every build: a dropped connection used to fail the whole build.
const geist = localFont({
  src: './fonts/geist-latin.woff2',
  variable: '--font-geist',
  weight: '100 900',
  display: 'swap',
})

const inter = localFont({
  src: './fonts/inter-latin.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
})

const fredoka = localFont({
  src: './fonts/fredoka-latin.woff2',
  variable: '--font-fredoka',
  weight: '300 700',
  display: 'swap',
})

const jakarta = localFont({
  src: './fonts/jakarta-latin.woff2',
  variable: '--font-jakarta',
  weight: '200 800',
  display: 'swap',
})

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${geist.variable} ${inter.variable} ${fredoka.variable} ${jakarta.variable}`}
    >
      {/* Extensions (Grammarly…) add attributes to <body> before React hydrates */}
      <body className="font-sans antialiased" suppressHydrationWarning>
        {/* First in <body>, not in a hand-written <head>: with a <head> here React sometimes lost its
            place while hydrating ("Hydration failed", #418) and redrew the whole page */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {process.env.NODE_ENV === 'development' ? <NoHScrollGuard /> : null}
        <PlayShell>{children}</PlayShell>
        {/* Crawlable homepage text, map image and JSON-LD: outside PlayShell's sign-in gate */}
        <HomeOnly>
          <HomeLanding crawlOnly />
        </HomeOnly>
        <TripLayer />
        <MusicPlayer />
        <SfxPlayer />
        <FaceHost />
        <RateLimitToast />
      </body>
    </html>
  )
}
