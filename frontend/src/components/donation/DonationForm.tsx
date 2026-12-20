import { useId, useState } from 'react'
import {
  IS_PUBLIC_DEMO,
  IS_PUBLIC_SANDBOX,
  SANDBOX_FICTIONAL_DATA_NOTICE,
} from '../../config/publicDemo'
import type { FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Info, RotateCcw } from 'lucide-react'
import { donationService } from '../../services/donationService'
import type { DonationService } from '../../services/donationService'
import type {
  Donation,
  DonationAvailability,
  DonorType,
  HandoverPreference,
  ResourceCondition,
} from '../../types/donation'
import {
  DONATION_AVAILABILITY_OPTIONS,
  DONOR_TYPE_OPTIONS,
  HANDOVER_PREFERENCE_OPTIONS,
  RESOURCE_CONDITION_OPTIONS,
} from '../../types/donation'
import type { ResourceItemType } from '../../types/relief'
import { RESOURCE_ITEM_OPTIONS } from '../../types/relief'
import {
  MAX_DONATION_NOTES_LENGTH,
  createInitialDonationFormState,
  validateDonationForm,
} from '../../utils/donationValidation'
import type {
  DonationFormErrors,
  DonationFormState,
} from '../../utils/donationValidation'
import { ActionLink } from '../public/ActionLink'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { Input } from '../ui/Input'

export interface DonationFormProps {
  service?: DonationService
}

const ITEM_LABEL_BY_TYPE: Record<ResourceItemType, string> = {
  blanket: 'Blanket',
  winter_coat: 'Winter Coat',
  thermal_wear: 'Thermal Wear',
  winter_kit: 'Winter Kit',
}

const DONOR_LABEL_BY_TYPE: Record<DonorType, string> = {
  individual: 'Individual',
  organization: 'Organization',
  business: 'Business',
  community_group: 'Community Group',
}

const CONDITION_LABEL_BY_TYPE: Record<ResourceCondition, string> = {
  new: 'New',
  gently_used: 'Gently Used',
}

const AVAILABILITY_LABEL_BY_TYPE: Record<DonationAvailability, string> = {
  available_now: 'Available Now',
  within_3_days: 'Within 3 Days',
  within_7_days: 'Within 7 Days',
}

const HANDOVER_LABEL_BY_TYPE: Record<HandoverPreference, string> = {
  drop_off: 'Drop Off',
  pickup_requested: 'Pickup Requested',
  flexible: 'Flexible',
}

export function DonationForm({
  service = donationService,
}: DonationFormProps) {
  const formId = useId()
  const [formState, setFormState] = useState<DonationFormState>(() =>
    createInitialDonationFormState(),
  )
  const [errors, setErrors] = useState<DonationFormErrors>({
    itemQuantities: {},
  })
  const [hasSubmittedOnce, setHasSubmittedOnce] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submittedDonation, setSubmittedDonation] = useState<Donation | null>(
    null,
  )

  function handleFieldChange<K extends keyof DonationFormState>(
    field: K,
    value: DonationFormState[K],
  ) {
    setFormState((prev) => ({
      ...prev,
      [field]: value,
    }))
    setSubmitError(null)

    if (field in errors) {
      setErrors((prev) => ({
        ...prev,
        [field]: undefined,
      }))
    }
  }

  function handleToggleResource(itemType: ResourceItemType, checked: boolean) {
    setFormState((prev) => ({
      ...prev,
      selectedItems: {
        ...prev.selectedItems,
        [itemType]: checked,
      },
    }))
    setSubmitError(null)
    setErrors((prev) => {
      const nextQuantities = { ...prev.itemQuantities }
      if (!checked) {
        delete nextQuantities[itemType]
      }
      return {
        ...prev,
        items: undefined,
        itemQuantities: nextQuantities,
      }
    })
  }

  function handleQuantityChange(itemType: ResourceItemType, quantity: string) {
    setFormState((prev) => ({
      ...prev,
      itemQuantities: {
        ...prev.itemQuantities,
        [itemType]: quantity,
      },
    }))
    setSubmitError(null)
    setErrors((prev) => {
      const nextQuantities = { ...prev.itemQuantities }
      delete nextQuantities[itemType]
      return {
        ...prev,
        itemQuantities: nextQuantities,
      }
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    setHasSubmittedOnce(true)
    setSubmitError(null)

    const validation = validateDonationForm(formState)
    setErrors(validation.errors)

    if (!validation.isValid || !validation.payload) {
      return
    }

    setIsSubmitting(true)
    try {
      const created = await service.createDonation(validation.payload)
      setSubmittedDonation(created)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to save your demonstration pledge. Your entered values have been preserved.'
      setSubmitError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleSubmitAnother() {
    setSubmittedDonation(null)
    setFormState(createInitialDonationFormState())
    setErrors({ itemQuantities: {} })
    setHasSubmittedOnce(false)
    setSubmitError(null)
  }

  if (submittedDonation) {
    return (
      <Card
        tone="surface"
        padding="lg"
        className="space-y-6 border-emerald-200 shadow-elevated"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Badge variant="success">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Demo Pledge Recorded</span>
          </Badge>
          <span className="font-mono text-xs font-semibold text-muted">
            Ref: {submittedDonation.id}
          </span>
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-bold text-navy sm:text-2xl">
            Demonstration donation pledge recorded
          </h2>
          <p className="text-sm leading-relaxed text-slate-700">
            This synthetic donation pledge has been saved to your private,
            temporary server-side FastAPI/SQLite sandbox (or local backend
            database). Physical resources have not been received or verified
            yet, live AI inference is disabled, and no real coordinator,
            beneficiary, or delivery service is notified.
          </p>
        </div>

        <div className="rounded-card border border-border bg-dashboard p-4 sm:p-5">
          <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Pledge Summary
          </h3>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Demo Donation Reference</dt>
              <dd className="font-mono text-xs font-semibold break-all text-navy sm:text-sm">
                {submittedDonation.id}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Donor</dt>
              <dd className="font-medium text-navy">
                {submittedDonation.donor_name} (
                {DONOR_LABEL_BY_TYPE[submittedDonation.donor_type]})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">General Location</dt>
              <dd className="font-medium text-navy">
                {submittedDonation.locality}, {submittedDonation.city}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Condition</dt>
              <dd className="font-medium text-navy">
                {CONDITION_LABEL_BY_TYPE[submittedDonation.condition]}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Availability</dt>
              <dd className="font-medium text-navy">
                {AVAILABILITY_LABEL_BY_TYPE[submittedDonation.availability]}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Handover Preference</dt>
              <dd className="font-medium text-navy">
                {HANDOVER_LABEL_BY_TYPE[submittedDonation.handover_preference]}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Status</dt>
              <dd className="font-semibold text-navy capitalize">
                {submittedDonation.status} (not confirmed inventory)
              </dd>
            </div>
          </dl>

          <div className="mt-4 border-t border-border pt-4">
            <h4 className="text-xs font-semibold tracking-wider text-muted uppercase">
              Pledged Resource Quantities
            </h4>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {submittedDonation.items.map((item) => (
                <li
                  key={item.item_type}
                  className="flex items-center justify-between rounded-control border border-border bg-surface px-3 py-2 text-sm"
                >
                  <span className="font-medium text-navy">
                    {ITEM_LABEL_BY_TYPE[item.item_type]}
                  </span>
                  <span className="font-mono font-semibold text-primary-hover">
                    × {item.quantity}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {submittedDonation.notes ? (
            <div className="mt-4 border-t border-border pt-3 text-sm">
              <p className="text-xs font-semibold tracking-wider text-muted uppercase">
                Notes
              </p>
              <p className="mt-1 text-slate-700">{submittedDonation.notes}</p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button variant="primary" onClick={handleSubmitAnother}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Submit Another Donation</span>
          </Button>
          <ActionLink to="/" variant="outline">
            Return Home
          </ActionLink>
        </div>
      </Card>
    )
  }

  const hasValidationErrors =
    hasSubmittedOnce &&
    Boolean(
      errors.donorName ||
        errors.donorType ||
        errors.city ||
        errors.locality ||
        errors.items ||
        Object.keys(errors.itemQuantities).length > 0 ||
        errors.condition ||
        errors.availability ||
        errors.handoverPreference ||
        errors.notes ||
        errors.acknowledgedPrototype,
    )

  const notesId = `${formId}-notes`
  const notesErrorId = `${notesId}-error`
  const notesHintId = `${notesId}-hint`
  const ackId = `${formId}-ack`
  const ackErrorId = `${ackId}-error`

  return (
    <Card tone="surface" padding="lg" className="shadow-card">
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-busy={isSubmitting}
        className="space-y-8"
      >
        {IS_PUBLIC_SANDBOX ? (
          <div
            role="note"
            className="rounded-md border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-medium text-navy"
          >
            {SANDBOX_FICTIONAL_DATA_NOTICE}
          </div>
        ) : null}
        {submitError ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-card border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-danger"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold">Unable to save demonstration pledge</p>
              <p>{submitError}</p>
            </div>
          </div>
        ) : null}

        {hasValidationErrors && !submitError ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-card border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-danger"
              aria-hidden="true"
            />
            <p>
              Please review and correct the highlighted fields before
              submitting your demo pledge.
            </p>
          </div>
        ) : null}

        {/* A. Donor information */}
        <section aria-labelledby={`${formId}-sec-donor`} className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2
              id={`${formId}-sec-donor`}
              className="text-base font-semibold text-navy"
            >
              A. Donor Information
            </h2>
            <p className="text-xs text-muted">
              Only synthetic donor or organization names should be entered.
            </p>
          </div>

          <Input
            label="Donor or Organization Name"
            placeholder="e.g. Demo Neighborhood Coat Drive"
            required
            value={formState.donorName}
            onChange={(event) =>
              handleFieldChange('donorName', event.target.value)
            }
            error={errors.donorName}
            hint="Use a fictional label; do not enter real names or contact info."
          />

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-navy">
              Donor Type
              <span className="ml-1 text-danger" aria-hidden="true">
                *
              </span>
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {DONOR_TYPE_OPTIONS.map((option) => {
                const optionId = `${formId}-donor-type-${option.value}`
                const checked = formState.donorType === option.value
                return (
                  <label
                    key={option.value}
                    htmlFor={optionId}
                    className={`flex cursor-pointer items-start gap-3 rounded-control border p-3 transition-colors ${
                      checked
                        ? 'border-primary bg-cream'
                        : 'border-border bg-surface hover:bg-dashboard/60'
                    }`}
                  >
                    <input
                      id={optionId}
                      type="radio"
                      name={`${formId}-donor-type`}
                      value={option.value}
                      checked={checked}
                      onChange={() =>
                        handleFieldChange('donorType', option.value)
                      }
                      className="mt-1 h-4 w-4 accent-primary"
                    />
                    <span className="text-left">
                      <span className="block text-sm font-semibold text-navy">
                        {option.label}
                      </span>
                      <span className="block text-xs text-muted">
                        {option.description}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            {errors.donorType ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {errors.donorType}
              </p>
            ) : null}
          </fieldset>
        </section>

        {/* B. General location */}
        <section
          aria-labelledby={`${formId}-sec-location`}
          className="space-y-4"
        >
          <div className="border-b border-border pb-2">
            <h2
              id={`${formId}-sec-location`}
              className="text-base font-semibold text-navy"
            >
              B. General Location
            </h2>
            <p className="text-xs text-muted">
              Provide broad city and neighborhood context only. Do not enter
              exact residential addresses, phone numbers, email addresses, GPS
              coordinates, ID documents, or financial information.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="City or District"
              placeholder="e.g. Demo City"
              required
              value={formState.city}
              onChange={(event) =>
                handleFieldChange('city', event.target.value)
              }
              error={errors.city}
            />
            <Input
              label="Locality or Neighborhood"
              placeholder="e.g. Central East District"
              required
              value={formState.locality}
              onChange={(event) =>
                handleFieldChange('locality', event.target.value)
              }
              error={errors.locality}
            />
          </div>
        </section>

        {/* C. Available resources */}
        <section
          aria-labelledby={`${formId}-sec-resources`}
          className="space-y-4"
        >
          <div className="border-b border-border pb-2">
            <h2
              id={`${formId}-sec-resources`}
              className="text-base font-semibold text-navy"
            >
              C. Available Resources
            </h2>
            <p className="text-xs text-muted">
              Select one or more winter resource types and specify positive
              whole-number item quantities.
            </p>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-navy">
              Pledged Resource Items
              <span className="ml-1 text-danger" aria-hidden="true">
                *
              </span>
            </legend>

            <div className="grid gap-3 sm:grid-cols-2">
              {RESOURCE_ITEM_OPTIONS.map((option) => {
                const isSelected = Boolean(formState.selectedItems[option.value])
                const checkboxId = `${formId}-item-${option.value}`
                const qtyId = `${formId}-qty-${option.value}`
                const qtyErrorId = `${qtyId}-error`
                const qtyError = errors.itemQuantities[option.value]

                return (
                  <div
                    key={option.value}
                    className={`rounded-control border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-primary bg-cream/70'
                        : 'border-border bg-surface'
                    }`}
                  >
                    <label
                      htmlFor={checkboxId}
                      className="flex cursor-pointer items-start gap-3"
                    >
                      <input
                        id={checkboxId}
                        type="checkbox"
                        checked={isSelected}
                        onChange={(event) =>
                          handleToggleResource(
                            option.value,
                            event.target.checked,
                          )
                        }
                        className="mt-1 h-4 w-4 rounded accent-primary"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-navy">
                          {option.label}
                        </span>
                        <span className="block text-xs text-muted">
                          {option.description}
                        </span>
                      </span>
                    </label>

                    {isSelected ? (
                      <div className="mt-3 border-t border-orange-200/80 pt-3">
                        <label
                          htmlFor={qtyId}
                          className="block text-xs font-medium text-navy"
                        >
                          Quantity for {option.label} (items)
                        </label>
                        <input
                          id={qtyId}
                          type="number"
                          min={1}
                          step={1}
                          inputMode="numeric"
                          value={formState.itemQuantities[option.value]}
                          onChange={(event) =>
                            handleQuantityChange(
                              option.value,
                              event.target.value,
                            )
                          }
                          aria-invalid={qtyError ? true : undefined}
                          aria-describedby={qtyError ? qtyErrorId : undefined}
                          className={`mt-1 w-28 rounded-control border bg-surface px-3 py-1.5 text-sm text-navy focus:outline-none focus:ring-2 ${
                            qtyError
                              ? 'border-danger focus:border-danger focus:ring-danger/20'
                              : 'border-border focus:border-primary focus:ring-primary/20'
                          }`}
                        />
                        {qtyError ? (
                          <p
                            id={qtyErrorId}
                            role="alert"
                            className="mt-1 text-xs font-medium text-danger"
                          >
                            {qtyError}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>

            {errors.items ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {errors.items}
              </p>
            ) : null}
          </fieldset>
        </section>

        {/* D. Availability and condition */}
        <section
          aria-labelledby={`${formId}-sec-availability`}
          className="space-y-5"
        >
          <div className="border-b border-border pb-2">
            <h2
              id={`${formId}-sec-availability`}
              className="text-base font-semibold text-navy"
            >
              D. Availability &amp; Condition
            </h2>
          </div>

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-navy">
              Resource Condition (Applies to Entire Pledge)
              <span className="ml-1 text-danger" aria-hidden="true">
                *
              </span>
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {RESOURCE_CONDITION_OPTIONS.map((option) => {
                const optionId = `${formId}-condition-${option.value}`
                const checked = formState.condition === option.value
                return (
                  <label
                    key={option.value}
                    htmlFor={optionId}
                    className={`flex cursor-pointer items-start gap-3 rounded-control border p-3 transition-colors ${
                      checked
                        ? 'border-primary bg-cream'
                        : 'border-border bg-surface hover:bg-dashboard/60'
                    }`}
                  >
                    <input
                      id={optionId}
                      type="radio"
                      name={`${formId}-condition`}
                      value={option.value}
                      checked={checked}
                      onChange={() =>
                        handleFieldChange('condition', option.value)
                      }
                      className="mt-1 h-4 w-4 accent-primary"
                    />
                    <span className="text-left">
                      <span className="block text-sm font-semibold text-navy">
                        {option.label}
                      </span>
                      <span className="block text-xs text-muted">
                        {option.description}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            {errors.condition ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {errors.condition}
              </p>
            ) : null}
            <div className="flex items-start gap-2.5 rounded-control border border-border bg-dashboard px-3.5 py-2.5 text-xs text-slate-700">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
                aria-hidden="true"
              />
              <p>
                The selected condition applies to this entire pledge. If you
                have both new and gently used items, submit them as separate
                pledges. Only clean, usable winter essentials should be pledged.
              </p>
            </div>
          </fieldset>

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-navy">
              Availability Window
              <span className="ml-1 text-danger" aria-hidden="true">
                *
              </span>
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {DONATION_AVAILABILITY_OPTIONS.map((option) => {
                const optionId = `${formId}-availability-${option.value}`
                const checked = formState.availability === option.value
                return (
                  <label
                    key={option.value}
                    htmlFor={optionId}
                    className={`flex cursor-pointer items-start gap-3 rounded-control border p-3 transition-colors ${
                      checked
                        ? 'border-primary bg-cream'
                        : 'border-border bg-surface hover:bg-dashboard/60'
                    }`}
                  >
                    <input
                      id={optionId}
                      type="radio"
                      name={`${formId}-availability`}
                      value={option.value}
                      checked={checked}
                      onChange={() =>
                        handleFieldChange('availability', option.value)
                      }
                      className="mt-1 h-4 w-4 accent-primary"
                    />
                    <span className="text-left">
                      <span className="block text-sm font-semibold text-navy">
                        {option.label}
                      </span>
                      <span className="block text-xs text-muted">
                        {option.description}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            {errors.availability ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {errors.availability}
              </p>
            ) : null}
          </fieldset>

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-navy">
              Handover Preference
              <span className="ml-1 text-danger" aria-hidden="true">
                *
              </span>
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {HANDOVER_PREFERENCE_OPTIONS.map((option) => {
                const optionId = `${formId}-handover-${option.value}`
                const checked = formState.handoverPreference === option.value
                return (
                  <label
                    key={option.value}
                    htmlFor={optionId}
                    className={`flex cursor-pointer items-start gap-3 rounded-control border p-3 transition-colors ${
                      checked
                        ? 'border-primary bg-cream'
                        : 'border-border bg-surface hover:bg-dashboard/60'
                    }`}
                  >
                    <input
                      id={optionId}
                      type="radio"
                      name={`${formId}-handover`}
                      value={option.value}
                      checked={checked}
                      onChange={() =>
                        handleFieldChange('handoverPreference', option.value)
                      }
                      className="mt-1 h-4 w-4 accent-primary"
                    />
                    <span className="text-left">
                      <span className="block text-sm font-semibold text-navy">
                        {option.label}
                      </span>
                      <span className="block text-xs text-muted">
                        {option.description}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            {errors.handoverPreference ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {errors.handoverPreference}
              </p>
            ) : null}
            <div className="flex items-start gap-2.5 rounded-control border border-border bg-dashboard px-3.5 py-2.5 text-xs text-slate-700">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
                aria-hidden="true"
              />
              <p>
                Pickup and drop-off preferences are informational only and do not
                guarantee a scheduled collection.
              </p>
            </div>
          </fieldset>

          <div className="space-y-1.5 text-left">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={notesId}
                className="block text-sm font-medium text-navy"
              >
                Additional Notes (Optional)
              </label>
              <span className="font-mono text-xs text-muted">
                {formState.notes.trim().length}/{MAX_DONATION_NOTES_LENGTH}
              </span>
            </div>
            <textarea
              id={notesId}
              rows={3}
              value={formState.notes}
              onChange={(event) =>
                handleFieldChange('notes', event.target.value)
              }
              placeholder="Optional synthetic details (e.g. adult coat size range or boxed storage)."
              aria-invalid={errors.notes ? true : undefined}
              aria-describedby={
                errors.notes ? `${notesErrorId} ${notesHintId}` : notesHintId
              }
              className={`w-full rounded-control border bg-surface px-3.5 py-2 text-sm text-navy placeholder:text-muted focus:outline-none focus:ring-2 ${
                errors.notes
                  ? 'border-danger focus:border-danger focus:ring-danger/20'
                  : 'border-border focus:border-primary focus:ring-primary/20'
              }`}
            />
            {errors.notes ? (
              <p
                id={notesErrorId}
                role="alert"
                className="text-xs font-medium text-danger"
              >
                {errors.notes}
              </p>
            ) : null}
            <p id={notesHintId} className="text-xs text-muted">
              Keep notes synthetic and free of personally identifiable or
              financial information.
            </p>
          </div>
        </section>

        {/* E. Prototype acknowledgement */}
        <section
          aria-labelledby={`${formId}-sec-ack`}
          className="space-y-3 rounded-card border border-orange-200 bg-cream p-4"
        >
          <h2
            id={`${formId}-sec-ack`}
            className="text-sm font-semibold text-navy"
          >
            E. Prototype Acknowledgement
            <span className="ml-1 text-danger" aria-hidden="true">
              *
            </span>
          </h2>

          <div className="space-y-1.5">
            <label
              htmlFor={ackId}
              className="flex cursor-pointer items-start gap-3 text-sm text-navy"
            >
              <input
                id={ackId}
                type="checkbox"
                checked={formState.acknowledgedPrototype}
                onChange={(event) =>
                  handleFieldChange(
                    'acknowledgedPrototype',
                    event.target.checked,
                  )
                }
                aria-invalid={errors.acknowledgedPrototype ? true : undefined}
                aria-describedby={
                  errors.acknowledgedPrototype ? ackErrorId : undefined
                }
                className="mt-1 h-4 w-4 rounded accent-primary"
              />
              <span>
                I understand this form records a demonstration pledge only—it
                does not arrange an actual donation or transfer of goods—and I
                confirm that only synthetic demonstration information is being
                submitted.
              </span>
            </label>

            {errors.acknowledgedPrototype ? (
              <p
                id={ackErrorId}
                role="alert"
                className="text-xs font-medium text-danger"
              >
                {errors.acknowledgedPrototype}
              </p>
            ) : null}
          </div>
        </section>

        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">
            {IS_PUBLIC_DEMO
              ? 'Public read-only demo: submissions are disabled and nothing you type is sent or stored.'
              : IS_PUBLIC_SANDBOX
                ? 'Saved only in your private, temporary sandbox, which is deleted after an hour of inactivity or a server restart.'
                : (
                  <>
            Demo pledges are stored locally in your browser as unverified
            offers.
                  </>
                )}
          </p>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={isSubmitting || IS_PUBLIC_DEMO}
            title={IS_PUBLIC_DEMO ? 'Disabled in the public read-only demo' : undefined}
          >
            {isSubmitting
              ? 'Submitting Demo Pledge...'
              : 'Submit Demo Donation Pledge'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
