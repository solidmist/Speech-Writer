import type { ButtonHTMLAttributes } from 'react'
import { Icon } from '../Icon/Icon'
import type { SessionStatus } from '../StatusIndicator/StatusIndicator'
import './RecordButton.css'

export type RecordButtonSize = 'large' | 'small'

interface RecordButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Ready → Record, Recording → Pause (with halo), Paused → Resume. */
  status: SessionStatus
  size?: RecordButtonSize
}

const labels: Record<SessionStatus, string> = {
  ready: 'Record',
  recording: 'Pause',
  paused: 'Resume',
}

export function RecordButton({
  status,
  size = 'large',
  className,
  type = 'button',
  ...rest
}: RecordButtonProps) {
  const classes = [
    'record-button',
    `record-button--${size}`,
    status === 'recording' && 'record-button--recording',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button type={type} className={classes} {...rest}>
      <span className="record-button__circle">
        <Icon name={status === 'recording' ? 'pause' : 'mic'} />
      </span>
      <span className="text-label-caption">{labels[status]}</span>
    </button>
  )
}
