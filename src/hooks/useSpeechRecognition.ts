import { useCallback, useEffect, useRef, useState } from 'react'
import { SpeechSession, type SpeechErrorKind } from '../speech/SpeechSession.ts'

/**
 * React binding for SpeechSession.
 *
 * @param langs BCP 47 codes for the selected language, in the order to try them.
 *   Pass a stable array (see languages.ts): a new reference counts as a language change.
 * @param onFatal Called when listening stops by itself and cannot continue.
 */
export function useSpeechRecognition(
  langs: readonly string[],
  onFatal: (kind: SpeechErrorKind) => void,
) {
  const [text, setText] = useState('')
  const sessionRef = useRef<SpeechSession | null>(null)
  const initialLangs = useRef(langs)
  const onFatalRef = useRef(onFatal)

  useEffect(() => {
    onFatalRef.current = onFatal
  })

  useEffect(() => {
    const session = new SpeechSession(initialLangs.current, {
      onText: setText,
      onFatal: (kind) => onFatalRef.current(kind),
    })
    sessionRef.current = session
    return () => {
      session.dispose()
      sessionRef.current = null
    }
  }, [])

  // Switching language while listening restarts the engine in the new language.
  useEffect(() => {
    sessionRef.current?.setLangs(langs)
  }, [langs])

  /** Starts or resumes. Returns false if listening could not begin. */
  const start = useCallback(() => sessionRef.current?.start() ?? false, [])
  /** Stops listening but keeps the transcript. */
  const stop = useCallback(() => sessionRef.current?.stop(), [])
  /** Stops listening and clears the transcript. */
  const reset = useCallback(() => sessionRef.current?.reset(), [])

  return { text, start, stop, reset }
}
