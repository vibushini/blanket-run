import { PageScaffold } from '../../components/ui/PageScaffold'

export function AiRecommendationsPage() {
  return (
    <PageScaffold
      title="AI Recommendations"
      description="Review agentic AI suggestions for prioritizing urgent requests, matching supply hubs, and optimizing winter distribution routes."
      badgeLabel="Agentic AI Decision Support"
      badgeVariant="warning"
      tone="surface"
      purposeSummary="This workspace will present explainable AI recommendations for coordinator review, allowing human approval, modification, or dismissal before dispatch."
      plannedFocus={[
        'Explainable priority scoring and matching rationale',
        'Human-in-the-loop approve or override controls',
        'Supply reallocation suggestions across regional hubs',
        'Weather-aware urgency escalation alerts',
      ]}
    />
  )
}
