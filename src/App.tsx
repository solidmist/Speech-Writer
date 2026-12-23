import { useEffect, useRef, useState } from 'react'
import { ControlButton } from './components/ControlButton/ControlButton'
import { DiscardDialog } from './components/DiscardDialog/DiscardDialog'
import { Header } from './components/Header/Header'
import { LanguageSelect } from './components/LanguageSelect/LanguageSelect'
import { LANGUAGES } from './components/LanguageSelect/languages'
import { RecordButton } from './components/RecordButton/RecordButton'
import { StatusIndicator, type SessionStatus } from './components/StatusIndicator/StatusIndicator'
import { TranscriptPanel, type ImproveBar } from './components/TranscriptPanel/TranscriptPanel'
import { convertToMp3 } from './audio/convertToMp3.ts'
import { decodeToMono } from './audio/decodeAudio.ts'
import { useAudioRecorder } from './hooks/useAudioRecorder'
import { useBreakpoint } from './hooks/useBreakpoint'
import { useSpeechRecognition } from './hooks/useSpeechRecognition'
import { useTranscriptImprover } from './hooks/useTranscriptImprover'
import { describeSpeechError } from './speech/describeSpeechError.ts'
import type { SpeechErrorKind } from './speech/SpeechSession.ts'
import { LanguageTimeline } from './transcribe/languageTimeline.ts'
import { splitByLanguage } from './transcribe/splitAudio.ts'
import { CancelledError } from './transcribe/TranscriptImprover.ts'
import { WHISPER_SAMPLE_RATE, type WhisperProgress } from './transcribe/whisperCore.ts'
import { downloadBlob } from './utils/downloadBlob'
import './App.css'

const TIMER_STYLES = {
  desktop: 'text-display-timer-l',
  tablet: 'text-display-timer-m',
  mobile: 'text-display-timer-s',
}

const AUDIO_FAILED_NOTICE = "Couldn't record audio, so only the transcript will be saved."

const MP3_FAILED_NOTICE = "Couldn't convert the audio to MP3, so the original recording was saved instead."

const REDUCED_MODEL_NOTICE =
  "This browser can't use the graphics chip, so a smaller model was used. Urdu in particular may be less accurate."

function describeImproveProgress(progress: WhisperProgress | null): string {
  if (!progress) return 'Preparing the audio…'
  const percent = progress.fraction === null ? null : Math.round(progress.fraction * 100)
  if (progress.phase === 'loading') {
    return percent === null
      ? 'Preparing the speech model…'
      : `Downloading the speech model… ${percent}% (first time only, then it is kept)`
  }
  return `Transcribing… ${percent ?? 0}%`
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
  const [notice, setNotice] = useState<string | null>(null)
  const [convertingAudio, setConvertingAudio] = useState(false)
  // Re-transcription of the finished recording; null means "not running".
  const [improving, setImproving] = useState<{ progress: WhisperProgress | null } | null>(null)
  // The improved transcript, shown instead of the live one until reverted or recording resumes.
  const [improved, setImproved] = useState<string | null>(null)
  // Which of the two is on screen. The improved one is kept either way, so
  // switching back and forth never needs the model again.
  const [showImproved, setShowImproved] = useState(true)

  const language = LANGUAGES.find((item) => item.code === languageCode) ?? LANGUAGES[0]

  const audio = useAudioRecorder()
  const improver = useTranscriptImprover()
  // Which language was selected when, so the audio can be re-transcribed per language.
  const [timeline] = useState(() => new LanguageTimeline(LANGUAGES[0].code))
  // Bumped on pause/reset so a late "audio has started" does not restart the clock.
  const audioStartToken = useRef(0)
  // Bumped to abandon a re-transcription that is in flight.
  const improveRun = useRef(0)

  // Listening stopped by itself (permission denied, unsupported language, ...).
  // If we were recording, fall back to paused so the timer stops and Resume is offered,
  // and stop capturing audio too so the recording matches the transcript.
  function handleSpeechFatal(kind: SpeechErrorKind) {
    setNotice(describeSpeechError(kind, language.name))
    setStatus((current) => (current === 'recording' ? 'paused' : current))
    pauseAudio()
  }

  function pauseAudio() {
    audioStartToken.current += 1
    audio.pause()
    timeline.pause(Date.now())
  }

  function cancelImprove() {
    improveRun.current += 1
    improver.cancel()
    setImproving(null)
  }

  const speech = useSpeechRecognition(language.speechCodes, handleSpeechFatal)

  const shownText = improved !== null && showImproved ? improved : speech.text
  const wordCount = countWords(shownText)
  const isIdle = status === 'ready'

  useEffect(() => {
    if (status !== 'recording') return
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [status])

  function handleRecord() {
    if (status === 'recording') {
      speech.stop()
      pauseAudio()
      setStatus('paused')
      return
    }
    setNotice(null)
    // Fails (and says why through handleSpeechFatal) if listening cannot begin;
    // in that case stay where we are rather than pretending to record.
    if (!speech.start()) return
    // The audio is a bonus on top of the transcript: if it cannot be recorded,
    // keep transcribing, but say so. A transcript error takes precedence.
    // Resuming carries on the live transcript, which an improved copy would not include.
    cancelImprove()
    setImproved(null)
    const token = (audioStartToken.current += 1)
    audio
      .start()
      .then(() => {
        // The clock follows the audio, which only starts once the microphone is open.
        if (token === audioStartToken.current) timeline.resume(Date.now())
      })
      .catch(() => setNotice((current) => current ?? AUDIO_FAILED_NOTICE))
    setStatus('recording')
  }

  function handleLanguageChange(code: string) {
    setNotice(null)
    timeline.setLanguage(code, Date.now())
    setLanguageCode(code)
  }

  function handleRestart() {
    speech.reset()
    audio.reset()
    cancelImprove()
    setImproved(null)
    audioStartToken.current += 1
    timeline.reset(languageCode)
    setNotice(null)
    setSeconds(0)
    setStatus('ready')
  }

  function handleConfirmDiscard() {
    handleRestart()
    setConfirmingDiscard(false)
  }

  function handleDownload() {
    downloadBlob(new Blob([shownText], { type: 'text/plain;charset=utf-8' }), 'transcript.txt')
  }

  async function handleImprove() {
    const run = (improveRun.current += 1)
    const current = () => run === improveRun.current
    setNotice(null)
    setImproving({ progress: null })
    try {
      const recording = await audio.snapshot()
      if (!recording || !current()) return
      const { samples, sampleRate } = await decodeToMono(recording.blob, WHISPER_SAMPLE_RATE)
      if (!current()) return
      const parts = splitByLanguage(samples, sampleRate, timeline.spans(samples.length / sampleRate))
      if (parts.length === 0) {
        setNotice('There is not enough audio to re-transcribe.')
        return
      }
      const result = await improver.improve(parts, (progress) => {
        if (current()) setImproving({ progress })
      })
      if (!current()) return
      if (result.text === '') {
        setNotice("Couldn't make out any speech in the recording, so the transcript was left as it was.")
      } else {
        setImproved(result.text)
        setShowImproved(true)
        if (result.reduced) setNotice(REDUCED_MODEL_NOTICE)
      }
    } catch (error) {
      if (error instanceof CancelledError || !current()) return
      const reason = error instanceof Error && error.message ? ` (${error.message})` : ''
      setNotice(`Couldn't improve the transcript${reason}. The live transcript was kept.`)
    } finally {
      if (current()) setImproving(null)
    }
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

  const canImprove = status === 'paused' && audio.hasAudio
  const improveBar: ImproveBar | null = !canImprove
    ? null
    : improving
      ? { kind: 'working', label: describeImproveProgress(improving.progress) }
      : improved !== null
        ? { kind: 'improved', showing: showImproved ? 'improved' : 'original' }
        : { kind: 'offer' }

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
          text={shownText}
          wordCount={wordCount}
          notice={notice}
          canDownload={status !== 'recording' && wordCount > 0}
          onDownload={handleDownload}
          canDownloadAudio={status !== 'recording' && audio.hasAudio && !convertingAudio}
          onDownloadAudio={handleDownloadAudio}
          improve={improveBar}
          onImprove={handleImprove}
          onCancelImprove={cancelImprove}
          onToggleImprove={() => setShowImproved((value) => !value)}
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
