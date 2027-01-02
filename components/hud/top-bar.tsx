'use client'

import Link from 'next/link'
import hudStyles from './life-hud.module.css'
import { SiteStats } from './site-stats'
import styles from './top-bar.module.css'

/** Guest top bar: the same three containers as the in-game one, with our name and Log in at the ends. */
export function TopBar() {
  return (
    <div className={hudStyles.statusStack}>
      <header className={styles.bar} aria-label="Ekpoma Life">
        <span className={`${styles.pill} ${styles.brand}`}>
          {/* Decorative: the name sits right beside it */}
          <img src="/logo.png" alt="" width={44} height={44} />
          Ekpoma Life
        </span>
        <SiteStats />
        <Link href="/login" className={`${styles.pill} ${styles.login}`}>
          Log in
        </Link>
      </header>
    </div>
  )
}
