import type { SpeechErrorKind } from './SpeechSession.ts'

/** User-facing explanation for a speech error. `languageName` is the English name, e.g. "Urdu". */
export function describeSpeechError(kind: SpeechErrorKind, languageName: string): string {
  switch (kind) {
    case 'unsupported':
      return "This browser doesn't support speech recognition. Try Chrome or Edge."
    case 'blocked':
      return "Microphone access is blocked. Allow it in your browser's site settings, then press Record."
    case 'no-microphone':
      return 'No microphone was found. Connect one, then press Record.'
    case 'network':
      return "Speech recognition couldn't reach the internet. Check your connection, then press Resume."
    case 'language':
      return `${languageName} isn't supported by this browser's speech recognition. Switch to another language, or try Chrome.`
    case 'stopped':
      return 'Speech recognition stopped unexpectedly. Press Resume to try again.'
  }
}
