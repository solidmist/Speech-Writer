/**
 * Re-transcribes recorded audio with Whisper. This file has no browser or
 * worker dependencies (the model loader is injected), so it can be tested.
 */
import { createDownloadTracker, type ProgressEvent } from './downloadProgress.ts'
import type { AudioPart } from './splitAudio.ts'

export const WHISPER_SAMPLE_RATE = 16000

/** Language codes used by the app mapped to the names Whisper expects. */
export const WHISPER_LANGUAGES: Record<string, string> = {
  en: 'english',
  fr: 'french',
  ur: 'urdu',
}

export interface ModelChoice {
  id: string
  device: 'webgpu' | 'wasm'
  dtype: string | Record<string, string>
  /** True for the smaller fallback, which is noticeably weaker for Urdu. */
  reduced: boolean
}

/**
 * With a GPU, run the large model (best for Urdu and French); without one it
 * would be unusably slow, so fall back to a small one.
 */
export function chooseModel(hasWebGpu: boolean): ModelChoice {
  return hasWebGpu
    ? {
        id: 'onnx-community/whisper-large-v3-turbo',
        device: 'webgpu',
        dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4' },
        reduced: false,
      }
    : { id: 'onnx-community/whisper-small', device: 'wasm', dtype: 'q8', reduced: true }
}

export type Transcriber = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<{ text: string } | { text: string }[]>

export interface WhisperProgress {
  phase: 'loading' | 'transcribing'
  /** 0..1, or null while unknown. */
  fraction: number | null
}

export interface WhisperResult {
  text: string
  model: ModelChoice
}

/** Audio quieter than this is treated as silence: Whisper invents words for it. */
const SILENCE_RMS = 0.003

export function isSilent(audio: Float32Array): boolean {
  if (audio.length === 0) return true
  let sum = 0
  for (let i = 0; i < audio.length; i++) sum += audio[i] * audio[i]
  return Math.sqrt(sum / audio.length) < SILENCE_RMS
}

export async function transcribeParts(
  parts: AudioPart[],
  hasWebGpu: boolean,
  loadTranscriber: (model: ModelChoice, onDownload: (event: ProgressEvent) => void) => Promise<Transcriber>,
  onProgress: (progress: WhisperProgress) => void,
): Promise<WhisperResult> {
  const model = chooseModel(hasWebGpu)

  const track = createDownloadTracker()
  onProgress({ phase: 'loading', fraction: null })
  const transcribe = await loadTranscriber(model, (event) => {
    onProgress({ phase: 'loading', fraction: track(event) })
  })

  const total = parts.reduce((sum, part) => sum + part.audio.length, 0)
  let done = 0
  const pieces: string[] = []
  onProgress({ phase: 'transcribing', fraction: 0 })
  for (const part of parts) {
    if (!isSilent(part.audio)) {
      const language = WHISPER_LANGUAGES[part.code]
      const output = await transcribe(part.audio, {
        ...(language ? { language } : {}),
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false,
      })
      const text = (Array.isArray(output) ? output.map((o) => o.text).join(' ') : output.text).trim()
      if (text) pieces.push(text)
    }
    done += part.audio.length
    onProgress({ phase: 'transcribing', fraction: total === 0 ? 1 : done / total })
  }
  return { text: pieces.join(' '), model }
}
