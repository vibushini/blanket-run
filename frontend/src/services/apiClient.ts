import {
  IS_PUBLIC_DEMO,
  IS_PUBLIC_DEPLOYMENT,
  IS_PUBLIC_SANDBOX,
  PUBLIC_DEMO_READ_ONLY_CODE,
  PUBLIC_DEMO_READ_ONLY_MESSAGE,
  SANDBOX_EXPIRED_EVENT,
  SANDBOX_SESSION_EXPIRED_CODE,
} from '../config/publicDemo.ts'

export class ApiError extends Error {
  status: number
  code?: string
  details?: unknown

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

function parseFastApiError(status: number, body: unknown): ApiError {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') {
      return new ApiError(detail, status)
    }
    if (detail && typeof detail === 'object' && 'message' in detail) {
      const obj = detail as { code?: string; message: string }
      return new ApiError(obj.message, status, obj.code, detail)
    }
    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (item && typeof item === 'object' && 'msg' in item) {
            const loc = Array.isArray((item as { loc?: unknown[] }).loc)
              ? (item as { loc: unknown[] }).loc.slice(1).join('.')
              : ''
            return loc ? `${loc}: ${(item as { msg: string }).msg}` : (item as { msg: string }).msg
          }
          return String(item)
        })
        .join('; ')
      return new ApiError(messages || 'Validation error', status, 'VALIDATION_ERROR', detail)
    }
  }
  return new ApiError(`Request failed with status ${status}`, status)
}

// Interactive sandbox: only GET /api/sandbox/session issues the HttpOnly session cookie.
// Every request waits for this single call so parallel page loads share one sandbox.
let sandboxReady: Promise<void> | null = null
let sandboxGeneration = 0

export function ensureSandboxSession(): Promise<void> {
  if (!IS_PUBLIC_SANDBOX) return Promise.resolve()
  if (!sandboxReady) {
    sandboxGeneration += 1
    sandboxReady = fetch('/api/sandbox/session', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) {
          const parsed: unknown = await response.json().catch(() => null)
          throw parseFastApiError(response.status, parsed)
        }
      })
      .catch((error: unknown) => {
        sandboxReady = null // allow a retry on the next request
        throw error
      })
  }
  return sandboxReady
}

function networkErrorMessage(): string {
  return IS_PUBLIC_DEPLOYMENT
    ? 'Unable to reach the Blanket Run demo server. It may be waking up after being idle; please wait a minute and try again.'
    : 'Unable to reach the Blanket Run backend server. Please ensure it is running on http://127.0.0.1:8000.'
}

function forgetExpiredSandbox(generation: number): void {
  // Several parallel reads can report the same expiry; only the first one for the current
  // sandbox clears it, so they all share one replacement session instead of creating several.
  if (generation === sandboxGeneration) {
    sandboxReady = null
  }
}

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
  isRetry = false,
): Promise<T> {
  const url = path.startsWith('/api') ? path : `/api${path}`
  if (IS_PUBLIC_DEMO && method !== 'GET') {
    // Read-only public demo: nothing a visitor types is sent to the server.
    throw new ApiError(PUBLIC_DEMO_READ_ONLY_MESSAGE, 403, PUBLIC_DEMO_READ_ONLY_CODE)
  }
  let response: Response
  let generation: number
  try {
    await ensureSandboxSession()
    generation = sandboxGeneration
    response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(networkErrorMessage(), 0, 'NETWORK_ERROR')
  }

  let parsed: unknown = null
  const text = await response.text()
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = text
    }
  }

  if (!response.ok) {
    const apiError = parseFastApiError(response.status, parsed)
    if (IS_PUBLIC_SANDBOX && apiError.code === SANDBOX_SESSION_EXPIRED_CODE) {
      forgetExpiredSandbox(generation)
      // Always tell the visitor: earlier sandbox changes are gone.
      window.dispatchEvent(new Event(SANDBOX_EXPIRED_EVENT))
      if (method === 'GET' && !isRetry) {
        // Reads are safe to repeat once against a fresh sandbox. Changes are never retried
        // automatically: the visitor sees the expiry notice and decides what to do.
        return request<T>(method, path, body, true)
      }
    }
    throw apiError
  }

  return parsed as T
}

export const apiClient = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
}
