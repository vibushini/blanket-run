// Public deployment flags, fixed at build time. Local development leaves both unset, so every
// existing workflow is unchanged.
//   VITE_PUBLIC_DEMO=true     -> read-only public demo (all writes disabled)
//   VITE_PUBLIC_SANDBOX=true  -> interactive public sandbox (private, temporary, synthetic data)
// If both are set, the safer read-only mode wins.
const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env

export const IS_PUBLIC_DEMO = env?.VITE_PUBLIC_DEMO === 'true'

export const IS_PUBLIC_SANDBOX = !IS_PUBLIC_DEMO && env?.VITE_PUBLIC_SANDBOX === 'true'

export const IS_PUBLIC_DEPLOYMENT = IS_PUBLIC_DEMO || IS_PUBLIC_SANDBOX

export const PUBLIC_DEMO_READ_ONLY_CODE = 'PUBLIC_DEMO_READ_ONLY'

export const PUBLIC_DEMO_READ_ONLY_MESSAGE =
  'This public Blanket Run demo is read-only. Submissions and coordinator actions are disabled here; run the project locally to try the full workflow.'

export const SANDBOX_SESSION_EXPIRED_CODE = 'SANDBOX_SESSION_EXPIRED'

/** Fired on window when the server reports that the visitor's sandbox has expired. */
export const SANDBOX_EXPIRED_EVENT = 'blanketrun:sandbox-expired'

export const SANDBOX_FICTIONAL_DATA_NOTICE =
  'Interactive sandbox: enter fictional, non-personal demo data only. Never use real names, phone numbers, addresses or other personal details.'

export const PUBLIC_DEMO_VIDEO_URL = 'https://youtu.be/GnwHe8VZIhE'
