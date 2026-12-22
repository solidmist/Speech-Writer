import './StatusIndicator.css'

export type SessionStatus = 'ready' | 'recording' | 'paused'

const labels: Record<SessionStatus, string> = {
  ready: 'Ready',
  recording: 'Recording',
  paused: 'Paused',
}

export function StatusIndicator({ status }: { status: SessionStatus }) {
  return (
    <div className={`status status--${status} text-label-caption`} role="status">
      <span className="status__dot" aria-hidden="true" />
      {labels[status]}
    </div>
  )
}
