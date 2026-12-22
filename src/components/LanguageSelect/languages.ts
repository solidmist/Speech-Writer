export interface Language {
  code: string
  /** BCP 47 tag passed to speech recognition. */
  speechCode: string
  label: string
}

export const LANGUAGES: Language[] = [
  { code: 'en', speechCode: 'en-US', label: 'English (US)' },
  { code: 'fr', speechCode: 'fr-FR', label: 'Français' },
  { code: 'ur', speechCode: 'ur-PK', label: 'اردو' },
]
