import { Route, Routes } from 'react-router-dom'
import { CoordinatorLayout } from '../layouts/CoordinatorLayout'
import { PublicLayout } from '../layouts/PublicLayout'
import { AiRecommendationsPage } from '../pages/coordinator/AiRecommendationsPage'
import { CoordinatorOverviewPage } from '../pages/coordinator/CoordinatorOverviewPage'
import { DistributionsPage } from '../pages/coordinator/DistributionsPage'
import { DonationsPage } from '../pages/coordinator/DonationsPage'
import { RequestsPage } from '../pages/coordinator/RequestsPage'
import { DonatePage } from '../pages/public/DonatePage'
import { HomePage } from '../pages/public/HomePage'
import { HowItWorksPage } from '../pages/public/HowItWorksPage'
import { NotFoundPage } from '../pages/public/NotFoundPage'
import { RequestReliefPage } from '../pages/public/RequestReliefPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/request-relief" element={<RequestReliefPage />} />
        <Route path="/donate" element={<DonatePage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route path="/coordinator" element={<CoordinatorLayout />}>
        <Route index element={<CoordinatorOverviewPage />} />
        <Route path="requests" element={<RequestsPage />} />
        <Route path="donations" element={<DonationsPage />} />
        <Route path="ai-recommendations" element={<AiRecommendationsPage />} />
        <Route path="distributions" element={<DistributionsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
