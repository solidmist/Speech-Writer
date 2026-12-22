import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../Icon/Icon'
import { LANGUAGES } from './languages'
import { actionForKey } from './menuNavigation.ts'
import './LanguageSelect.css'

interface LanguageSelectProps {
  value: string
  onChange: (code: string) => void
  className?: string
}

/**
 * Select-only combobox (WAI-ARIA): focus stays on the button and the highlighted
 * option is announced through aria-activedescendant.
 */
export function LanguageSelect({ value, onChange, className }: LanguageSelectProps) {
  const uid = useId()
  const labelId = `${uid}-label`
  const buttonId = `${uid}-button`
  const listId = `${uid}-list`
  const optionId = (index: number) => `${uid}-option-${index}`

  const rootRef = useRef<HTMLDivElement>(null)
  const selectedIndex = Math.max(
    0,
    LANGUAGES.findIndex((language) => language.code === value),
  )
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(selectedIndex)

  // Close when the user clicks or taps anywhere else.
  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  function openMenu() {
    setActive(selectedIndex)
    setOpen(true)
  }

  function choose(index: number) {
    setOpen(false)
    const language = LANGUAGES[index]
    if (language && language.code !== value) onChange(language.code)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const action = actionForKey(event.key, open, active, LANGUAGES.length)
    if (!action) return
    // Tab keeps its normal job of moving focus; everything else is ours.
    if (event.key !== 'Tab') event.preventDefault()
    if (action.type === 'open') openMenu()
    else if (action.type === 'close') setOpen(false)
    else if (action.type === 'move') setActive(action.index)
    else choose(action.index)
  }

  const current = LANGUAGES[selectedIndex]

  return (
    <div ref={rootRef} className={['language-select', className].filter(Boolean).join(' ')}>
      <span id={labelId} className="text-label-caption language-select__label">
        Language
      </span>
      <div className="language-select__field">
        <button
          id={buttonId}
          type="button"
          role="combobox"
          className="text-body-default language-select__input"
          aria-labelledby={`${labelId} ${buttonId}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? optionId(active) : undefined}
          onClick={() => (open ? setOpen(false) : openMenu())}
          onKeyDown={handleKeyDown}
        >
          <span lang={current.code}>{current.label}</span>
        </button>
        <span className="language-select__chevron">
          <Icon name="chevron-down" />
        </span>

        {open && (
          <ul id={listId} role="listbox" aria-labelledby={labelId} className="language-select__menu">
            {LANGUAGES.map((language, index) => {
              const selected = index === selectedIndex
              return (
                <li
                  key={language.code}
                  id={optionId(index)}
                  role="option"
                  aria-selected={selected}
                  lang={language.code}
                  className={[
                    'language-select__option',
                    language.code === 'ur' ? 'text-body-urdu' : 'text-body-default',
                    selected ? 'language-select__option--selected' : '',
                    index === active ? 'language-select__option--active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  // Keep focus on the button so the keyboard keeps working.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(index)}
                >
                  <span className="language-select__option-label">{language.label}</span>
                  {selected && (
                    <span className="language-select__check">
                      <Icon name="check" />
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
