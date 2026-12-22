import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioRecorder } from '../audio/AudioRecorder.ts'

/** React binding for AudioRecorder: records the microphone for the whole session. */
export function useAudioRecorder() {
  const [hasAudio, setHasAudio] = useState(false)
  const recorderRef = useRef<AudioRecorder | null>(null)

  useEffect(() => {
    const recorder = new AudioRecorder(() => setHasAudio(true))
    recorderRef.current = recorder
    return () => {
      recorder.reset() // releases the microphone
      recorderRef.current = null
    }
  }, [])

  /** Starts or resumes. Rejects if the microphone cannot be opened. */
  const start = useCallback(
    () => recorderRef.current?.start() ?? Promise.reject(new Error('Audio recorder is not ready.')),
    [],
  )
  const pause = useCallback(() => recorderRef.current?.pause(), [])
  /** Everything recorded so far as one file, or null if nothing has been captured. */
  const snapshot = useCallback(() => recorderRef.current?.snapshot() ?? Promise.resolve(null), [])
  /** Discards the recording and releases the microphone. */
  const reset = useCallback(() => {
    recorderRef.current?.reset()
    setHasAudio(false)
  }, [])

  return { hasAudio, start, pause, snapshot, reset }
}
