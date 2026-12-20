import type { DistributionStatus } from '../types/distribution'
import type { DonationStatus } from '../types/donation'
import type { ReliefRequest, RequestStatus } from '../types/relief'

/**
 * Permitted Phase 5E status transitions.
 *
 * Relief requests:
 * - submitted -> in_review | cancelled
 * - in_review -> approved | cancelled
 * - approved  -> cancelled (only when no allocation or dispatch has occurred)
 * - dispatched / completed are reserved for Phase 5G and cannot be assigned manually.
 *
 * Donations:
 * - pledged  -> received | cancelled
 * - received -> verified (complete recorded quantities and condition only)
 * - allocated cannot be assigned manually in Phase 5E; received/verified cannot
 *   be casually cancelled without a future reconciliation workflow.
 */

const ALLOWED_REQUEST_TRANSITIONS: Record<
  RequestStatus,
  readonly RequestStatus[]
> = {
  submitted: ['in_review', 'cancelled'],
  in_review: ['approved', 'cancelled'],
  approved: ['cancelled'],
  dispatched: [],
  completed: [],
  cancelled: [],
}

const ALLOWED_DONATION_TRANSITIONS: Record<
  DonationStatus,
  readonly DonationStatus[]
> = {
  pledged: ['received', 'cancelled'],
  received: ['verified'],
  verified: [],
  allocated: [],
  cancelled: [],
}

const ALLOWED_DISTRIBUTION_TRANSITIONS: Record<
  DistributionStatus,
  readonly DistributionStatus[]
> = {
  allocated: ['dispatched', 'cancelled'],
  dispatched: ['delivered'],
  delivered: [],
  cancelled: [],
}

export function getAllowedRequestTransitions(
  request: Pick<ReliefRequest, 'status'>,
): readonly RequestStatus[] {
  return ALLOWED_REQUEST_TRANSITIONS[request.status]
}

export function isValidRequestTransition(
  currentStatus: RequestStatus,
  nextStatus: RequestStatus,
): boolean {
  return ALLOWED_REQUEST_TRANSITIONS[currentStatus].includes(nextStatus)
}

export function getAllowedDonationTransitions(
  status: DonationStatus,
): readonly DonationStatus[] {
  return ALLOWED_DONATION_TRANSITIONS[status]
}

export function isValidDonationTransition(
  currentStatus: DonationStatus,
  nextStatus: DonationStatus,
): boolean {
  return ALLOWED_DONATION_TRANSITIONS[currentStatus].includes(nextStatus)
}

export function getAllowedDistributionTransitions(
  status: DistributionStatus,
): readonly DistributionStatus[] {
  return ALLOWED_DISTRIBUTION_TRANSITIONS[status]
}

export function isValidDistributionTransition(
  currentStatus: DistributionStatus,
  nextStatus: DistributionStatus,
): boolean {
  return ALLOWED_DISTRIBUTION_TRANSITIONS[currentStatus].includes(nextStatus)
}
