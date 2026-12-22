import { useEffect, useState } from 'react'
import { ControlButton } from './components/ControlButton/ControlButton'
import { DiscardDialog } from './components/DiscardDialog/DiscardDialog'
import { Header } from './components/Header/Header'
import { LanguageSelect } from './components/LanguageSelect/LanguageSelect'
import { LANGUAGES } from './components/LanguageSelect/languages'
import { RecordButton } from './components/RecordButton/RecordButton'
import { StatusIndicator, type SessionStatus } from './components/StatusIndicator/StatusIndicator'
import { TranscriptPanel } from './components/TranscriptPanel/TranscriptPanel'
import { convertToMp3 } from './audio/convertToMp3.ts'
import { useAudioRecorder } from './hooks/useAudioRecorder'
import { useBreakpoint } from './hooks/useBreakpoint'
import { useSpeechRecognition } from './hooks/useSpeechRecognition'
import { describeSpeechError } from './speech/describeSpeechError.ts'
import type { SpeechErrorKind } from './speech/SpeechSession.ts'
import { downloadBlob } from './utils/downloadBlob'
import './App.css'

const TIMER_STYLES = {
  desktop: 'text-display-timer-l',
  tablet: 'text-display-timer-m',
  mobile: 'text-display-timer-s',
}

const AUDIO_FAILED_NOTICE = "Couldn't record audio, so only the transcript will be saved."

const MP3_FAILED_NOTICE = "Couldn't convert the audio to MP3, so the original recording was saved instead."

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
  const [notice, setNotice] = useState<string | null>(null)
  const [convertingAudio, setConvertingAudio] = useState(false)

  const language = LANGUAGES.find((item) => item.code === languageCode) ?? LANGUAGES[0]

  const audio = useAudioRecorder()

  // Listening stopped by itself (permission denied, unsupported language, ...).
  // If we were recording, fall back to paused so the timer stops and Resume is offered,
  // and stop capturing audio too so the recording matches the transcript.
  function handleSpeechFatal(kind: SpeechErrorKind) {
    setNotice(describeSpeechError(kind, language.name))
    setStatus((current) => (current === 'recording' ? 'paused' : current))
    audio.pause()
  }

  const speech = useSpeechRecognition(language.speechCodes, handleSpeechFatal)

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
      audio.pause()
      setStatus('paused')
      return
    }
    setNotice(null)
    // Fails (and says why through handleSpeechFatal) if listening cannot begin;
    // in that case stay where we are rather than pretending to record.
    if (!speech.start()) return
    // The audio is a bonus on top of the transcript: if it cannot be recorded,
    // keep transcribing, but say so. A transcript error takes precedence.
    audio.start().catch(() => setNotice((current) => current ?? AUDIO_FAILED_NOTICE))
    setStatus('recording')
  }

  function handleLanguageChange(code: string) {
    setNotice(null)
    setLanguageCode(code)
  }

  function handleRestart() {
    speech.reset()
    audio.reset()
    setNotice(null)
    setSeconds(0)
    setStatus('ready')
  }

  function handleConfirmDiscard() {
    handleRestart()
    setConfirmingDiscard(false)
  }

  function handleDownload() {
    downloadBlob(new Blob([speech.text], { type: 'text/plain;charset=utf-8' }), 'transcript.txt')
  }

  async function handleDownloadAudio() {
    setConvertingAudio(true)
    try {
      const recording = await audio.snapshot()
      if (!recording) return
      try {
        downloadBlob(await convertToMp3(recording.blob), 'recording.mp3')
      } catch {
        // Better to hand over the browser's own format than nothing.
        downloadBlob(recording.blob, `recording.${recording.extension}`)
        setNotice((current) => current ?? MP3_FAILED_NOTICE)
      }
    } finally {
      setConvertingAudio(false)
    }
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

        <LanguageSelect
          className="app__language"
          value={languageCode}
          onChange={handleLanguageChange}
        />

        <TranscriptPanel
          className="app__transcript"
          text={speech.text}
          wordCount={wordCount}
          notice={notice}
          canDownload={status !== 'recording' && wordCount > 0}
          onDownload={handleDownload}
          canDownloadAudio={status !== 'recording' && audio.hasAudio && !convertingAudio}
          onDownloadAudio={handleDownloadAudio}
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
