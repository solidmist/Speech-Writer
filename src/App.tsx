import { useEffect, useState } from 'react'
import { ControlButton } from './components/ControlButton/ControlButton'
import { DiscardDialog } from './components/DiscardDialog/DiscardDialog'
import { Header } from './components/Header/Header'
import { LanguageSelect } from './components/LanguageSelect/LanguageSelect'
import { LANGUAGES } from './components/LanguageSelect/languages'
import { RecordButton } from './components/RecordButton/RecordButton'
import { StatusIndicator, type SessionStatus } from './components/StatusIndicator/StatusIndicator'
import { TranscriptPanel } from './components/TranscriptPanel/TranscriptPanel'
import { useBreakpoint } from './hooks/useBreakpoint'
import { useSpeechRecognition } from './hooks/useSpeechRecognition'
import './App.css'

const TIMER_STYLES = {
  desktop: 'text-display-timer-l',
  tablet: 'text-display-timer-m',
  mobile: 'text-display-timer-s',
}

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function countWords(text: string) {
  const trimmed = text.trim()
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length
}

function App() {
  const breakpoint = useBreakpoint()
  const [status, setStatus] = useState<SessionStatus>('ready')
  const [seconds, setSeconds] = useState(0)
  const [languageCode, setLanguageCode] = useState(LANGUAGES[0].code)
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)

  const language = LANGUAGES.find((item) => item.code === languageCode) ?? LANGUAGES[0]
  const speech = useSpeechRecognition(language.speechCode)

  const wordCount = countWords(speech.text)
  const isIdle = status === 'ready'

  useEffect(() => {
    if (status !== 'recording') return
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [status])

  function handleRecord() {
    if (status === 'recording') {
      speech.stop()
      setStatus('paused')
    } else {
      speech.start()
      setStatus('recording')
    }
  }

  function handleRestart() {
    speech.reset()
    setSeconds(0)
    setStatus('ready')
  }

  function handleConfirmDiscard() {
    handleRestart()
    setConfirmingDiscard(false)
  }

  function handleDownload() {
    const url = URL.createObjectURL(new Blob([speech.text], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'transcript.txt'
    link.click()
    URL.revokeObjectURL(url)
  }

  const isMobile = breakpoint === 'mobile'

  return (
    <div className="app">
      <Header />
      <main className="app__body">
        <div className="app__session">
          <StatusIndicator status={status} />
          <p className={`${TIMER_STYLES[breakpoint]} app__timer${isIdle ? ' app__timer--idle' : ''}`}>
            {formatTime(seconds)}
          </p>
        </div>

        <LanguageSelect className="app__language" value={languageCode} onChange={setLanguageCode} />

        <TranscriptPanel
          className="app__transcript"
          text={speech.text}
          wordCount={wordCount}
          canDownload={status !== 'recording' && wordCount > 0}
          onDownload={handleDownload}
        />

        <div className="app__controls">
          <RecordButton
            className="app__record"
            status={status}
            size={isMobile ? 'small' : 'large'}
            onClick={handleRecord}
          />
          <ControlButton
            className="app__restart"
            icon="restart"
            label="Restart"
            size={isMobile ? 'small' : 'medium'}
            disabled={isIdle}
            onClick={handleRestart}
          />
          <ControlButton
            className="app__discard"
            icon="discard"
            label="Discard"
            size={isMobile ? 'small' : 'medium'}
            disabled={isIdle}
            onClick={() => setConfirmingDiscard(true)}
          />
        </div>
      </main>

      <DiscardDialog
        open={confirmingDiscard}
        onCancel={() => setConfirmingDiscard(false)}
        onConfirm={handleConfirmDiscard}
      />
    </div>
  )
}

export default App
