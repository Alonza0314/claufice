import { useId } from 'react'
import type { StatusKey } from '../employeeStatus/status'
import styles from './avatar.module.css'

interface AvatarProps {
  status: StatusKey
  // rendered width and height in px
  size?: number
  // a label for screen readers; decorative (hidden) when empty
  title?: string
}

// The Claude Office teammate (the favicon's character). The monitor lights
// up in the status color; off duty, the seat is empty and the screen is off.
export default function Avatar({ status, size = 64, title }: AvatarProps) {
  const uid = useId().replace(/:/g, '')
  const offline = status === 'offline'
  return (
    <svg
      className={`${styles.avatar} ${styles[status]}`}
      width={size}
      height={size}
      viewBox="0 0 128 128"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title || undefined}
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#DCEFF5" />
          <stop offset="1" stopColor="#8CC8D9" />
        </linearGradient>
        <linearGradient id={`${uid}-face`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F6FCFD" />
          <stop offset="1" stopColor="#CBE3E9" />
        </linearGradient>
        <linearGradient id={`${uid}-screen`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#416977" />
          <stop offset="1" stopColor="#233F49" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill={`url(#${uid}-bg)`} />
      <ellipse cx="64" cy="111" rx="47" ry="5" fill="#487D8B" opacity=".18" />
      {!offline && (
        <g className={styles.body}>
          <path d="M30 93v-5c0-12 13-22 34-22s34 10 34 22v5z" fill="#699EAE" />
          <rect x="32" y="25" width="64" height="56" rx="28" fill={`url(#${uid}-face)`} />
          <path d="M34 48v-4a30 30 0 0 1 60 0v4" fill="none" stroke="#365D6C" strokeWidth="7" strokeLinecap="round" />
          <rect x="25" y="43" width="14" height="25" rx="7" fill="#365D6C" />
          <rect x="89" y="43" width="14" height="25" rx="7" fill="#365D6C" />
          <rect x="27" y="47" width="7" height="17" rx="3.5" className={styles.earLight} />
          <rect x="94" y="47" width="7" height="17" rx="3.5" className={styles.earLight} />
          <g className={styles.eyes}>
            <rect x="51" y="50" width="7" height="13" rx="3.5" fill="#233F49" />
            <rect x="70" y="50" width="7" height="13" rx="3.5" fill="#233F49" />
          </g>
        </g>
      )}
      <rect x="24" y="76" width="80" height="31" rx="6" fill={`url(#${uid}-screen)`} className={styles.screen} />
      {!offline && (
        <g className={styles.code}>
          <rect x="34" y="84" width="33" height="4" rx="2" className={styles.line1} />
          <rect x="34" y="93" width="23" height="4" rx="2" className={styles.line2} />
        </g>
      )}
      <path d="M59 107h10v6H59z" fill="#233F49" />
      <rect x="50" y="112" width="28" height="4" rx="2" fill="#365D6C" />
    </svg>
  )
}
