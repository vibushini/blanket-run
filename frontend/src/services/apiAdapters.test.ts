import { ApiError } from './apiClient.ts'

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

export function runAdapterContractChecks(): void {
  const err409 = new ApiError('Insufficient stock', 409, 'INSUFFICIENT_STOCK')
  assertEqual(err409.status, 409, 'ApiError 409 status')
  assertEqual(err409.code, 'INSUFFICIENT_STOCK', 'ApiError 409 code')

  const err422 = new ApiError('items: field required', 422, 'VALIDATION_ERROR')
  assertEqual(err422.status, 422, 'ApiError 422 status')
  assertEqual(err422.code, 'VALIDATION_ERROR', 'ApiError 422 code')

  const netErr = new ApiError('Backend unreachable', 0, 'NETWORK_ERROR')
  assertEqual(netErr.status, 0, 'ApiError network status')
  assertEqual(netErr.code, 'NETWORK_ERROR', 'ApiError network code')
}

runAdapterContractChecks()
