// Public read-only demo flag. Set VITE_PUBLIC_DEMO=true only for the hosted demo build;
// local development leaves it unset, so every existing workflow is unchanged.
const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env

export const IS_PUBLIC_DEMO = env?.VITE_PUBLIC_DEMO === 'true'

export const PUBLIC_DEMO_READ_ONLY_CODE = 'PUBLIC_DEMO_READ_ONLY'

export const PUBLIC_DEMO_READ_ONLY_MESSAGE =
  'This public Blanket Run demo is read-only. Submissions and coordinator actions are disabled here; run the project locally to try the full workflow.'

export const PUBLIC_DEMO_VIDEO_URL = 'https://youtu.be/GnwHe8VZIhE'
