import {
  IS_PUBLIC_DEMO,
  PUBLIC_DEMO_READ_ONLY_CODE,
  PUBLIC_DEMO_READ_ONLY_MESSAGE,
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

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
): Promise<T> {
  const url = path.startsWith('/api') ? path : `/api${path}`
  if (IS_PUBLIC_DEMO && method !== 'GET') {
    // Read-only public demo: nothing a visitor types is sent to the server.
    throw new ApiError(PUBLIC_DEMO_READ_ONLY_MESSAGE, 403, PUBLIC_DEMO_READ_ONLY_CODE)
  }
  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(
      'Unable to reach the Blanket Run backend server. Please ensure it is running on http://127.0.0.1:8000.',
      0,
      'NETWORK_ERROR',
    )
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
    throw parseFastApiError(response.status, parsed)
  }

  return parsed as T
}

export const apiClient = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
}
