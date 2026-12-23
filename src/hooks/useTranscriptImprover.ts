import { useCallback, useEffect, useRef } from 'react'
import type { AudioPart } from '../transcribe/splitAudio.ts'
import {
  TranscriptImprover,
  type ImproveResult,
  type ImproverWorker,
} from '../transcribe/TranscriptImprover.ts'
import type { WhisperProgress } from '../transcribe/whisperCore.ts'

function createWorker(): ImproverWorker {
  return new Worker(new URL('../transcribe/whisper.worker.ts', import.meta.url), {
    type: 'module',
  }) as unknown as ImproverWorker
}

/** React binding for TranscriptImprover; the worker and model are created on first use. */
export function useTranscriptImprover() {
  const improverRef = useRef<TranscriptImprover | null>(null)

  useEffect(() => {
    const improver = new TranscriptImprover(createWorker)
    improverRef.current = improver
    return () => {
      improver.dispose()
      improverRef.current = null
    }
  }, [])

  const improve = useCallback(
    (parts: AudioPart[], onProgress: (progress: WhisperProgress) => void): Promise<ImproveResult> =>
      improverRef.current?.run(parts, onProgress) ?? Promise.reject(new Error('Not ready.')),
    [],
  )
  const cancel = useCallback(() => improverRef.current?.cancel(), [])

  return { improve, cancel }
}
