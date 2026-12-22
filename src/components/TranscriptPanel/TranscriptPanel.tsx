import { useEffect, useRef } from 'react'
import { useBreakpoint } from '../../hooks/useBreakpoint'
import { Button } from '../Button/Button'
import './TranscriptPanel.css'

interface TranscriptPanelProps {
  text: string
  wordCount: number
  /** Something the user needs to know, such as why listening stopped. */
  notice?: string | null
  canDownload: boolean
  onDownload: () => void
  canDownloadAudio: boolean
  onDownloadAudio: () => void
  className?: string
}

const EMPTY_PROMPT =
  'Choose a language, then press Record. Your words will appear here as you speak.'

export function TranscriptPanel({
  text,
  wordCount,
  notice,
  canDownload,
  onDownload,
  canDownloadAudio,
  onDownloadAudio,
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
        <div className="transcript__downloads">
          <Button
            variant="secondary"
            disabled={!canDownload}
            onClick={onDownload}
            aria-label="Download transcript as text"
          >
            <span className="transcript__long">Download .txt</span>
            <span className="transcript__short" aria-hidden="true">
              Text
            </span>
          </Button>
          <Button
            variant="secondary"
            disabled={!canDownloadAudio}
            onClick={onDownloadAudio}
            aria-label="Download audio recording"
          >
            <span className="transcript__long">Download audio</span>
            <span className="transcript__short" aria-hidden="true">
              Audio
            </span>
          </Button>
        </div>
      </div>
      {notice && (
        <p className="transcript__notice text-label-caption" role="alert">
          {notice}
        </p>
      )}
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
