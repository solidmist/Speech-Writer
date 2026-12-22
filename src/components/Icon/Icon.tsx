import check from '../../assets/icons/check.svg'
import chevronDown from '../../assets/icons/chevron-down.svg'
import discard from '../../assets/icons/discard.svg'
import download from '../../assets/icons/download.svg'
import mic from '../../assets/icons/mic.svg'
import pause from '../../assets/icons/pause.svg'
import restart from '../../assets/icons/restart.svg'
import './Icon.css'

const icons = {
  check,
  'chevron-down': chevronDown,
  discard,
  download,
  mic,
  pause,
  restart,
}

export type IconName = keyof typeof icons

/**
 * Paints a Figma icon asset in the current text colour. The exported SVGs are
 * hard-coded black, so they are used as a mask rather than as an <img>.
 */
export function Icon({ name }: { name: IconName }) {
  const mask = `url("${icons[name]}")`
  return (
    <span
      className="icon"
      aria-hidden="true"
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    />
  )
}
