export interface Language {
  code: string
  /** Label shown in the picker, in the language's own script. */
  label: string
  /** English name, for messages. */
  name: string
  /**
   * BCP 47 codes passed to speech recognition, in the order to try them. A
   * later code is only used if the browser rejects the earlier one. The array
   * identity matters: the speech hook treats a new array as a language change,
   * so keep these as module-level constants.
   */
  speechCodes: readonly string[]
}

export const LANGUAGES: readonly Language[] = [
  { code: 'en', label: 'English (US)', name: 'English', speechCodes: ['en-US'] },
  { code: 'fr', label: 'Français', name: 'French', speechCodes: ['fr-FR'] },
  { code: 'ur', label: 'اردو', name: 'Urdu', speechCodes: ['ur-PK', 'ur-IN', 'ur'] },
]
