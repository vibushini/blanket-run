import { useId, useState } from 'react'
import {
  IS_PUBLIC_DEMO,
  IS_PUBLIC_SANDBOX,
  SANDBOX_FICTIONAL_DATA_NOTICE,
} from '../../config/publicDemo'
import type { FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Info, RotateCcw } from 'lucide-react'
import { reliefService } from '../../services/reliefService'
import type { ReliefService } from '../../services/reliefService'
import type {
  ReliefRequest,
  RequesterType,
  ResourceItemType,
  UrgencyLevel,
} from '../../types/relief'
import {
  REQUESTER_TYPE_OPTIONS,
  RESOURCE_ITEM_OPTIONS,
  URGENCY_LEVEL_OPTIONS,
} from '../../types/relief'
import {
  MAX_NOTES_LENGTH,
  createInitialReliefFormState,
  validateReliefForm,
} from '../../utils/reliefValidation'
import type {
  ReliefFormErrors,
  ReliefFormState,
} from '../../utils/reliefValidation'
import { ActionLink } from '../public/ActionLink'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { Input } from '../ui/Input'

export interface ReliefRequestFormProps {
  service?: ReliefService
}

const ITEM_LABEL_BY_TYPE: Record<ResourceItemType, string> = {
  blanket: 'Blanket',
  winter_coat: 'Winter Coat',
  thermal_wear: 'Thermal Wear',
  winter_kit: 'Winter Kit',
}

const REQUESTER_LABEL_BY_TYPE: Record<RequesterType, string> = {
  individual: 'Individual',
  family: 'Family',
  shelter: 'Shelter',
  community_organization: 'Community Organization',
}

const URGENCY_LABEL_BY_LEVEL: Record<UrgencyLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
}

export function ReliefRequestForm({
  service = reliefService,
}: ReliefRequestFormProps) {
  const formId = useId()
  const [formState, setFormState] = useState<ReliefFormState>(() =>
    createInitialReliefFormState(),
  )
  const [errors, setErrors] = useState<ReliefFormErrors>({
    itemQuantities: {},
  })
  const [hasSubmittedOnce, setHasSubmittedOnce] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submittedRecord, setSubmittedRecord] = useState<ReliefRequest | null>(
    null,
  )

  function handleFieldChange<K extends keyof ReliefFormState>(
    field: K,
    value: ReliefFormState[K],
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

    const validation = validateReliefForm(formState)
    setErrors(validation.errors)

    if (!validation.isValid || !validation.payload) {
      return
    }

    setIsSubmitting(true)
    try {
      const created = await service.createReliefRequest(validation.payload)
      setSubmittedRecord(created)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to save your demonstration request. Your entered values have been preserved.'
      setSubmitError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleSubmitAnother() {
    setSubmittedRecord(null)
    setFormState(createInitialReliefFormState())
    setErrors({ itemQuantities: {} })
    setHasSubmittedOnce(false)
    setSubmitError(null)
  }

  if (submittedRecord) {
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
            <span>Demo Request Recorded</span>
          </Badge>
          <span className="font-mono text-xs font-semibold text-muted">
            Ref: {submittedRecord.id}
          </span>
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-bold text-navy sm:text-2xl">
            Demonstration request recorded
          </h2>
          <p className="text-sm leading-relaxed text-slate-700">
            This synthetic relief request has been saved to your private,
            temporary server-side FastAPI/SQLite sandbox (or local backend
            database). Live AI inference is disabled here—recommendations use
            deterministic matching—and no real relief service is notified or
            real-world delivery dispatched.
          </p>
        </div>

        <div className="rounded-card border border-border bg-dashboard p-4 sm:p-5">
          <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Submitted Summary
          </h3>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Demo Reference</dt>
              <dd className="font-mono font-semibold text-navy">
                {submittedRecord.id}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Status</dt>
              <dd className="font-semibold text-navy capitalize">
                {submittedRecord.status}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Requester</dt>
              <dd className="font-medium text-navy">
                {submittedRecord.requester_name} (
                {REQUESTER_LABEL_BY_TYPE[submittedRecord.requester_type]})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Area</dt>
              <dd className="font-medium text-navy">
                {submittedRecord.locality}, {submittedRecord.city}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">People Assisted</dt>
              <dd className="font-medium text-navy">
                {submittedRecord.people_count}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Self-Reported Urgency</dt>
              <dd className="font-medium text-navy">
                {URGENCY_LABEL_BY_LEVEL[submittedRecord.urgency]}
              </dd>
            </div>
          </dl>

          <div className="mt-4 border-t border-border pt-4">
            <h4 className="text-xs font-semibold tracking-wider text-muted uppercase">
              Requested Resource Quantities
            </h4>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {submittedRecord.items.map((item) => (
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

          {submittedRecord.notes ? (
            <div className="mt-4 border-t border-border pt-3 text-sm">
              <p className="text-xs font-semibold tracking-wider text-muted uppercase">
                Notes
              </p>
              <p className="mt-1 text-slate-700">{submittedRecord.notes}</p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button variant="primary" onClick={handleSubmitAnother}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Submit Another Request</span>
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
      errors.requesterName ||
        errors.requesterType ||
        errors.city ||
        errors.locality ||
        errors.peopleCount ||
        errors.items ||
        Object.keys(errors.itemQuantities).length > 0 ||
        errors.urgency ||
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
              <p className="font-semibold">Unable to save demonstration request</p>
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
              submitting.
            </p>
          </div>
        ) : null}

        {/* A. Requester information */}
        <section aria-labelledby={`${formId}-sec-requester`} className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2
              id={`${formId}-sec-requester`}
              className="text-base font-semibold text-navy"
            >
              A. Requester Information
            </h2>
            <p className="text-xs text-muted">
              Use a synthetic name or organization label for demonstration.
            </p>
          </div>

          <Input
            label="Requester or Organization Name"
            placeholder="e.g. Demo Community Warming Hub"
            required
            value={formState.requesterName}
            onChange={(event) =>
              handleFieldChange('requesterName', event.target.value)
            }
            error={errors.requesterName}
            hint="Do not enter real full names or personal contact details."
          />

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-navy">
              Requester Type
              <span className="ml-1 text-danger" aria-hidden="true">
                *
              </span>
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {REQUESTER_TYPE_OPTIONS.map((option) => {
                const optionId = `${formId}-req-type-${option.value}`
                const checked = formState.requesterType === option.value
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
                      name={`${formId}-requester-type`}
                      value={option.value}
                      checked={checked}
                      onChange={() =>
                        handleFieldChange('requesterType', option.value)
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
            {errors.requesterType ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {errors.requesterType}
              </p>
            ) : null}
          </fieldset>
        </section>

        {/* B. Location */}
        <section aria-labelledby={`${formId}-sec-location`} className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2
              id={`${formId}-sec-location`}
              className="text-base font-semibold text-navy"
            >
              B. General Location
            </h2>
            <p className="text-xs text-muted">
              Provide broad city and neighborhood area only. Do not enter street
              addresses, GPS coordinates, phone numbers, emails, or IDs.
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
              placeholder="e.g. North Market District"
              required
              value={formState.locality}
              onChange={(event) =>
                handleFieldChange('locality', event.target.value)
              }
              error={errors.locality}
            />
          </div>
        </section>

        {/* C. Relief requirements */}
        <section
          aria-labelledby={`${formId}-sec-requirements`}
          className="space-y-4"
        >
          <div className="border-b border-border pb-2">
            <h2
              id={`${formId}-sec-requirements`}
              className="text-base font-semibold text-navy"
            >
              C. Relief Requirements
            </h2>
            <p className="text-xs text-muted">
              Specify how many people need warmth and choose one or more winter
              items with positive whole-number quantities.
            </p>
          </div>

          <div className="max-w-xs">
            <Input
              label="Number of People Needing Assistance"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              required
              value={formState.peopleCount}
              onChange={(event) =>
                handleFieldChange('peopleCount', event.target.value)
              }
              error={errors.peopleCount}
            />
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-navy">
              Requested Resource Items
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
                          Quantity for {option.label}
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

        {/* D. Urgency and circumstances */}
        <section aria-labelledby={`${formId}-sec-urgency`} className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2
              id={`${formId}-sec-urgency`}
              className="text-base font-semibold text-navy"
            >
              D. Urgency &amp; Circumstances
            </h2>
          </div>

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-navy">
              Self-Reported Urgency Level
              <span className="ml-1 text-danger" aria-hidden="true">
                *
              </span>
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {URGENCY_LEVEL_OPTIONS.map((option) => {
                const optionId = `${formId}-urgency-${option.value}`
                const checked = formState.urgency === option.value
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
                      name={`${formId}-urgency`}
                      value={option.value}
                      checked={checked}
                      onChange={() =>
                        handleFieldChange('urgency', option.value)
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
            {errors.urgency ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {errors.urgency}
              </p>
            ) : null}
          </fieldset>

          <div className="flex items-start gap-2.5 rounded-control border border-border bg-dashboard px-3.5 py-2.5 text-xs text-slate-700">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
              aria-hidden="true"
            />
            <p>
              Requester-selected urgency is an informational self-report only. It
              is not an AI assessment and does not guarantee priority or dispatch
              timing.
            </p>
          </div>

          <div className="space-y-1.5 text-left">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={notesId}
                className="block text-sm font-medium text-navy"
              >
                Additional Notes (Optional)
              </label>
              <span className="font-mono text-xs text-muted">
                {formState.notes.trim().length}/{MAX_NOTES_LENGTH}
              </span>
            </div>
            <textarea
              id={notesId}
              rows={3}
              value={formState.notes}
              onChange={(event) =>
                handleFieldChange('notes', event.target.value)
              }
              placeholder="Optional synthetic context (e.g. adult and youth blanket sizes needed)."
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
              Keep notes synthetic and free of personally identifiable
              information.
            </p>
          </div>
        </section>

        {/* E. Acknowledgement */}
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
                I understand this is a hackathon demonstration prototype and
                confirm that only synthetic, non-personal demonstration data is
                being submitted.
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
            Records are stored locally in your browser via the demo service.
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
              ? 'Submitting Demo Request...'
              : 'Submit Demo Relief Request'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
