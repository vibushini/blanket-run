import type { DistributionStatus } from '../types/distribution'
import type {
  DonationAvailability,
  DonationStatus,
  DonorType,
  HandoverPreference,
  ResourceCondition,
} from '../types/donation'
import type {
  CoverageClassification,
  RecommendationReviewStatus,
  RecommendationSource,
} from '../types/recommendation'
import type {
  RequestStatus,
  RequesterType,
  ResourceItemType,
  UrgencyLevel,
} from '../types/relief'

export const ITEM_LABEL_BY_TYPE: Record<ResourceItemType, string> = {
  blanket: 'Blanket',
  winter_coat: 'Winter Coat',
  thermal_wear: 'Thermal Wear',
  winter_kit: 'Winter Kit',
}

export const REQUESTER_TYPE_LABEL: Record<RequesterType, string> = {
  individual: 'Individual',
  family: 'Family',
  shelter: 'Shelter',
  community_organization: 'Community Organization',
}

export const URGENCY_LABEL: Record<UrgencyLevel, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

export const URGENCY_BADGE_VARIANT: Record<
  UrgencyLevel,
  'danger' | 'warning' | 'neutral'
> = {
  critical: 'danger',
  high: 'warning',
  medium: 'warning',
  low: 'neutral',
}

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  submitted: 'Submitted',
  in_review: 'In Review',
  approved: 'Approved',
  dispatched: 'Dispatched',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

export const REQUEST_STATUS_BADGE: Record<
  RequestStatus,
  'neutral' | 'info' | 'success' | 'warning' | 'danger'
> = {
  submitted: 'info',
  in_review: 'warning',
  approved: 'success',
  dispatched: 'info',
  completed: 'success',
  cancelled: 'danger',
}

export const DONOR_TYPE_LABEL: Record<DonorType, string> = {
  individual: 'Individual',
  organization: 'Organization',
  business: 'Business',
  community_group: 'Community Group',
}

export const CONDITION_LABEL: Record<ResourceCondition, string> = {
  new: 'New',
  gently_used: 'Gently Used',
}

export const AVAILABILITY_LABEL: Record<DonationAvailability, string> = {
  available_now: 'Available Now',
  within_3_days: 'Within 3 Days',
  within_7_days: 'Within 7 Days',
}

export const HANDOVER_LABEL: Record<HandoverPreference, string> = {
  drop_off: 'Drop Off',
  pickup_requested: 'Pickup Requested',
  flexible: 'Flexible',
}

export const DONATION_STATUS_LABEL: Record<DonationStatus, string> = {
  pledged: 'Pledged',
  received: 'Received (Unverified)',
  verified: 'Verified',
  allocated: 'Allocated',
  cancelled: 'Cancelled',
}

export const DONATION_STATUS_BADGE: Record<
  DonationStatus,
  'neutral' | 'info' | 'success' | 'warning' | 'danger'
> = {
  pledged: 'warning',
  received: 'info',
  verified: 'success',
  allocated: 'info',
  cancelled: 'danger',
}

export const COVERAGE_STATUS_LABEL: Record<CoverageClassification, string> = {
  fully_matched: 'Fully Matched',
  partially_matched: 'Partially Matched',
  no_verified_match: 'No Verified Match',
}

export const COVERAGE_STATUS_BADGE: Record<
  CoverageClassification,
  'success' | 'warning' | 'danger'
> = {
  fully_matched: 'success',
  partially_matched: 'warning',
  no_verified_match: 'danger',
}

export const REVIEW_STATUS_LABEL: Record<RecommendationReviewStatus, string> = {
  pending: 'Pending Review',
  accepted: 'Accepted',
  rejected: 'Rejected',
}

export const REVIEW_STATUS_BADGE: Record<
  RecommendationReviewStatus,
  'warning' | 'success' | 'danger'
> = {
  pending: 'warning',
  accepted: 'success',
  rejected: 'danger',
}

export const RECOMMENDATION_SOURCE_LABEL: Record<RecommendationSource, string> = {
  deterministic_mock: 'Deterministic Mock Engine',
  backend_ai: 'Backend AI Service',
}

export const DISTRIBUTION_STATUS_LABEL: Record<DistributionStatus, string> = {
  allocated: 'Allocated',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

export const DISTRIBUTION_STATUS_BADGE: Record<
  DistributionStatus,
  'warning' | 'info' | 'success' | 'danger'
> = {
  allocated: 'warning',
  dispatched: 'info',
  delivered: 'success',
  cancelled: 'danger',
}
