import { useEffect, useId, type ReactNode } from 'react'
import styles from './modal.module.css'
import Button from '../button/button'
import { useI18n } from '../../i18n'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: ReactNode
  // a small mono line above the title, e.g. "claufice://hire"
  kicker?: string
  onSubmit?: () => void
  submitLabel?: string
  submitDisabled?: boolean
  cancelLabel?: string
  // extra buttons, shown between Cancel and the submit button
  actions?: ReactNode
  // false when the children bring their own buttons (e.g. a <form>)
  showFooter?: boolean
  // xl: most of the viewport (e.g. a text editor)
  width?: 'md' | 'lg' | 'xl'
}

// A centered glass dialog over a blurred backdrop. Escape, the × button and
// a click on the backdrop close it.
export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  kicker,
  onSubmit,
  submitLabel,
  submitDisabled = false,
  cancelLabel,
  actions,
  showFooter = true,
  width = 'md',
}: ModalProps) {
  const titleId = useId()
  const { t } = useI18n()

  useEffect(() => {
    if (!isOpen) return
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = previousOverflow
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className={`${styles.modal} ${width === 'md' ? '' : styles[width]}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className={styles.header}>
          <div>
            {kicker && <p className={styles.kicker}>{kicker}</p>}
            <h2 id={titleId} className={styles.title}>{title}</h2>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')}>
            ×
          </button>
        </div>
        <div className={styles.body}>
          {children}
        </div>
        {showFooter && (
          <div className={styles.footer}>
            <Button variant="secondary" onClick={onClose}>
              {cancelLabel ?? t('common.cancel')}
            </Button>
            {actions}
            {onSubmit && (
              <Button onClick={onSubmit} disabled={submitDisabled}>
                {submitLabel ?? t('common.confirm')}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
