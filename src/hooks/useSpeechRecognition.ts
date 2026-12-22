import { useCallback, useEffect, useRef, useState } from 'react'

// The Web Speech API is not in every TypeScript DOM lib, so describe the bits we use.
interface RecognitionResult {
  isFinal: boolean
  0: { transcript: string }
}

interface RecognitionEvent {
  resultIndex: number
  results: { length: number; [index: number]: RecognitionResult }
}

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type RecognitionConstructor = new () => Recognition

function getConstructor(): RecognitionConstructor | undefined {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export function useSpeechRecognition(lang: string) {
  const [finalText, setFinalText] = useState('')
  const [interimText, setInterimText] = useState('')
  const recognitionRef = useRef<Recognition | null>(null)
  const activeRef = useRef(false)
  const langRef = useRef(lang)

  useEffect(() => {
    langRef.current = lang
  }, [lang])

  useEffect(() => {
    return () => {
      activeRef.current = false
      recognitionRef.current?.abort()
    }
  }, [])

  /** Starts listening, or resumes after a pause. Text already captured is kept. */
  const start = useCallback(() => {
    const Ctor = getConstructor()
    if (!Ctor) return

    const recognition = new Ctor()
    recognition.lang = langRef.current
    recognition.continuous = true
    recognition.interimResults = true

    recognition.onresult = (event) => {
      let finals = ''
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (result.isFinal) finals += result[0].transcript
        else interim += result[0].transcript
      }
      if (finals) {
        setFinalText((text) => (text ? `${text} ${finals.trim()}` : finals.trim()))
      }
      setInterimText(interim.trim())
    }

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        activeRef.current = false
      }
    }

    // Browsers end a continuous session after a stretch of silence; keep going
    // until the user pauses or stops.
    recognition.onend = () => {
      setInterimText('')
      if (!activeRef.current) return
      try {
        recognition.start()
      } catch {
        activeRef.current = false
      }
    }

    recognitionRef.current = recognition
    activeRef.current = true
    try {
      recognition.start()
    } catch {
      activeRef.current = false
    }
  }, [])

  /** Stops listening but keeps the transcript. */
  const stop = useCallback(() => {
    activeRef.current = false
    recognitionRef.current?.stop()
  }, [])

  /** Stops listening and clears the transcript. */
  const reset = useCallback(() => {
    activeRef.current = false
    recognitionRef.current?.abort()
    setFinalText('')
    setInterimText('')
  }, [])

  const text = interimText ? (finalText ? `${finalText} ${interimText}` : interimText) : finalText

  return { text, start, stop, reset }
}
