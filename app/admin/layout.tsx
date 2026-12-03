import type { Metadata } from 'next'
import type { ReactNode } from 'react'

/** Admin pages: never indexed or linked. Access is checked on the server (ADMIN_USERNAMES). */
export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  // html/body are overflow:hidden for the game canvas, so admin pages scroll inside this box
  return <div className="h-dvh overflow-y-auto overscroll-contain bg-white">{children}</div>
}
