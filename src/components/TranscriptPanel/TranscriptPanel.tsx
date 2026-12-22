import { useEffect, useRef } from 'react'
import { useBreakpoint } from '../../hooks/useBreakpoint'
import { Button } from '../Button/Button'
import './TranscriptPanel.css'

interface TranscriptPanelProps {
  text: string
  wordCount: number
  canDownload: boolean
  onDownload: () => void
  className?: string
}

const EMPTY_PROMPT =
  'Choose a language, then press Record. Your words will appear here as you speak.'

export function TranscriptPanel({
  text,
  wordCount,
  canDownload,
  onDownload,
  className,
}: TranscriptPanelProps) {
  const breakpoint = useBreakpoint()
  const bodyRef = useRef<HTMLDivElement>(null)
  const isEmpty = text === ''
  const bodyStyle = breakpoint === 'mobile' ? 'text-body-transcript-s' : 'text-body-transcript-l'

  // Keep the newest words in view while recording.
  useEffect(() => {
    const body = bodyRef.current
    if (body) body.scrollTop = body.scrollHeight
  }, [text])

  return (
    <section
      className={['transcript', className].filter(Boolean).join(' ')}
      aria-label="Transcript"
    >
      <div className="transcript__toolbar">
        <div className="transcript__meta text-label-caption">
          <span className="transcript__title">Transcript</span>
          <span className="transcript__count">
            {wordCount} {wordCount === 1 ? 'word' : 'words'}
          </span>
        </div>
        <Button variant="secondary" disabled={!canDownload} onClick={onDownload}>
          <span>
            Download<span className="transcript__ext"> .txt</span>
          </span>
        </Button>
      </div>
      <div ref={bodyRef} className="transcript__body">
        <p
          className={`${bodyStyle} transcript__text${isEmpty ? ' transcript__text--empty' : ''}`}
          dir="auto"
        >
          {isEmpty ? EMPTY_PROMPT : text}
        </p>
      </div>
    </section>
  )
}
