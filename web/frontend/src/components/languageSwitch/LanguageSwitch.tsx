import { useI18n, type LangPref } from '../../i18n'
import styles from './language-switch.module.css'

const options: LangPref[] = ['auto', 'zh-TW', 'en']

interface LanguageSwitchProps {
  // 'dark' on the top bar's dark gradient, 'light' on light pages
  tone?: 'dark' | 'light'
  className?: string
}

// LanguageSwitch picks the UI language: automatic (the browser's), 中文 or
// English. The choice is kept in this browser (localStorage).
export default function LanguageSwitch({ tone = 'light', className }: LanguageSwitchProps) {
  const { pref, setPref, t } = useI18n()
  return (
    <label className={`${styles.switch} ${styles[tone]} ${className ?? ''}`}>
      <span className={styles.icon} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
      </span>
      <span className={styles.label}>{t('common.language')}</span>
      <select
        className={styles.select}
        value={pref}
        onChange={(event) => setPref(event.target.value as LangPref)}
        aria-label={t('common.language')}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {t(`common.language.${option}`)}
          </option>
        ))}
      </select>
    </label>
  )
}
