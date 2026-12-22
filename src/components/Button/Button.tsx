import type { ButtonHTMLAttributes, ReactNode } from 'react'
import './Button.css'

export type ButtonStyle = 'primary' | 'secondary'

export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  /** Primary = black fill (confirm actions). Secondary = outlined (Download, Cancel). */
  variant?: ButtonStyle
  /** Replaces the default download icon. */
  icon?: ReactNode
  /** Set to false to hide the icon slot. */
  showIcon?: boolean
}

export function Button({
  variant = 'primary',
  icon,
  showIcon = true,
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const classes = ['button', `button--${variant}`, 'text-label-button', className]
    .filter(Boolean)
    .join(' ')

  return (
    <button type={type} className={classes} {...rest}>
      {showIcon &&
        (icon ?? (
          <span className="button__icon button__icon--download" aria-hidden="true" />
        ))}
      {children}
    </button>
  )
}
