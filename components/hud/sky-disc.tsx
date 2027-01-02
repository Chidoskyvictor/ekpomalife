import styles from './top-bar.module.css'

/** Low-poly sun by day, moon by night. Flat faces, no gradient, like the handset in the bottom bar. */
export function SkyDisc({ sky }: { sky: 'sun' | 'moon' }) {
  return (
    <svg className={styles.disc} viewBox="0 0 44 44" role="img" aria-label={sky === 'sun' ? 'Daytime' : 'Night'}>
      {sky === 'sun' ? (
        <>
          <path
            d="M43 22l-8.1 5.4 1.9 9.4-9.4-1.9L22 43l-5.4-8.1-9.4 1.9 1.9-9.4L1 22l8.1-5.4-1.9-9.4 9.4 1.9L22 1l5.4 8.1 9.4-1.9-1.9 9.4z"
            fill="#f08c1a"
          />
          <path d="M34.9 27.4l-7.5 7.5H16.6l-7.5-7.5V16.6l7.5-7.5h10.8l7.5 7.5z" fill="#ffc23a" />
          <path d="M9.1 27.4V16.6l7.5-7.5h10.8z" fill="#ffdc85" />
          <path d="M34.9 16.6v10.8l-7.5 7.5H16.6z" fill="#f7ae2c" />
        </>
      ) : (
        <>
          <path d="M28 3L15 6 6 16 5 28l7 10 12 4 12-4 5-8-10 2-10-5-3-11 4-8z" fill="#ffc23a" />
          <path d="M28 3L15 6 6 16l12 0 4-8z" fill="#ffdc85" />
          <path d="M12 38l12 4 12-4 5-8-10 2z" fill="#f08c1a" />
          <path d="M33 10l1.8 4.2L39 16l-4.2 1.8L33 22l-1.8-4.2L27 16l4.2-1.8z" fill="#5bc8f0" />
        </>
      )}
    </svg>
  )
}
