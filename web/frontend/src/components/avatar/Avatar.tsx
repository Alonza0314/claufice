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

// which gradient (or color) fills the monitor in each status
const screenFill: Record<StatusKey, 'dark' | 'blue' | 'red' | 'white' | 'off'> = {
  working: 'blue',
  waiting: 'dark',
  error: 'red',
  review: 'white',
  idle: 'dark',
  offline: 'off',
}

// The Claude Office teammate (the favicon's character) behind their monitor.
// The pose and the screen tell the status (the status itself is always
// written next to it, this only repeats it):
// - waiting: raises a hand, the code on the screen blinks
// - error: the screen turns red
// - review: the screen lights up white (done, not looked at yet)
// - working: hands on the desk, typing; the screen is bright blue
// - idle: holds a cup, the screen is dimmed
// - offline: the chair is empty and the screen is off
export default function Avatar({ status, size = 64, title }: AvatarProps) {
  const uid = useId().replace(/:/g, '')
  const offline = status === 'offline'
  const fill = screenFill[status]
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
        <linearGradient id={`${uid}-dark`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#416977" />
          <stop offset="1" stopColor="#233F49" />
        </linearGradient>
        <linearGradient id={`${uid}-blue`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#6FB3C7" />
          <stop offset="1" stopColor="#2F6475" />
        </linearGradient>
        <linearGradient id={`${uid}-red`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#EE8A8A" />
          <stop offset="1" stopColor="#B94A4A" />
        </linearGradient>
        <linearGradient id={`${uid}-white`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#DCEFF5" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill={`url(#${uid}-bg)`} />
      <ellipse cx="64" cy="111" rx="47" ry="5" fill="#487D8B" opacity=".18" />

      {offline && (
        // the empty chair
        <g className={styles.chair}>
          <rect x="40" y="44" width="48" height="40" rx="12" fill="#699EAE" opacity=".45" />
          <rect x="46" y="50" width="36" height="28" rx="9" fill="#A9CFDA" opacity=".6" />
        </g>
      )}

      {status === 'waiting' && (
        // the raised hand, behind the head
        <g className={styles.raisedHand}>
          <path d="M90 80 Q106 64 111 31" fill="none" stroke="#699EAE" strokeWidth="10" strokeLinecap="round" />
          <circle cx="111" cy="25" r="7.5" fill={`url(#${uid}-face)`} stroke="#699EAE" strokeWidth="2" />
        </g>
      )}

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

      <rect
        x="24"
        y="76"
        width="80"
        height="31"
        rx="6"
        fill={fill === 'off' ? '#2B4A55' : `url(#${uid}-${fill})`}
        className={styles.screen}
      />
      {!offline && (
        <g className={styles.code}>
          <rect x="34" y="84" width="33" height="4" rx="2" className={styles.line1} />
          <rect x="34" y="93" width="23" height="4" rx="2" className={styles.line2} />
        </g>
      )}
      <path d="M59 107h10v6H59z" fill="#233F49" />
      <rect x="50" y="112" width="28" height="4" rx="2" fill="#365D6C" />

      {status === 'working' && (
        // both hands on the desk, typing
        <g>
          <ellipse cx="22" cy="103" rx="7" ry="5" fill={`url(#${uid}-face)`} stroke="#699EAE" strokeWidth="2" className={styles.handLeft} />
          <ellipse cx="106" cy="103" rx="7" ry="5" fill={`url(#${uid}-face)`} stroke="#699EAE" strokeWidth="2" className={styles.handRight} />
        </g>
      )}

      {status === 'idle' && (
        // a cup of something warm, a hand around it
        <g className={styles.cup}>
          <path className={styles.steam} d="M110 84c-3-3 3-5 0-9M116 84c-3-3 3-5 0-9" fill="none" stroke="#699EAE" strokeWidth="2" strokeLinecap="round" />
          <path d="M119 93h2a4.5 4.5 0 0 1 0 9h-2" fill="none" stroke="#365D6C" strokeWidth="2.5" />
          <rect x="105" y="87" width="15" height="19" rx="3" fill="#F6FCFD" stroke="#365D6C" strokeWidth="2" />
          <rect x="105" y="93" width="15" height="4" fill="#8CC8D9" />
          <ellipse cx="105" cy="98" rx="6" ry="5" fill={`url(#${uid}-face)`} stroke="#699EAE" strokeWidth="2" />
        </g>
      )}
    </svg>
  )
}
