import { useId } from 'react'
import { Icon } from '../Icon/Icon'
import { LANGUAGES } from './languages'
import './LanguageSelect.css'

interface LanguageSelectProps {
  value: string
  onChange: (code: string) => void
  className?: string
}

export function LanguageSelect({ value, onChange, className }: LanguageSelectProps) {
  const id = useId()

  return (
    <div className={['language-select', className].filter(Boolean).join(' ')}>
      <label htmlFor={id} className="text-label-caption language-select__label">
        Language
      </label>
      <div className="language-select__field">
        <select
          id={id}
          className="text-body-default language-select__input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {LANGUAGES.map((language) => (
            <option key={language.code} value={language.code} lang={language.code}>
              {language.label}
            </option>
          ))}
        </select>
        <span className="language-select__chevron">
          <Icon name="chevron-down" />
        </span>
      </div>
    </div>
  )
}
