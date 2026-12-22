import type { ButtonHTMLAttributes } from 'react'
import { Icon, type IconName } from '../Icon/Icon'
import './ControlButton.css'

export type ControlButtonSize = 'medium' | 'small'

interface ControlButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconName
  label: string
  size?: ControlButtonSize
}

/** Secondary round control for Restart and Discard. */
export function ControlButton({
  icon,
  label,
  size = 'medium',
  className,
  type = 'button',
  ...rest
}: ControlButtonProps) {
  const classes = ['control-button', `control-button--${size}`, className]
    .filter(Boolean)
    .join(' ')

  return (
    <button type={type} className={classes} {...rest}>
      <span className="control-button__circle">
        <Icon name={icon} />
      </span>
      <span className="text-label-caption">{label}</span>
    </button>
  )
}
