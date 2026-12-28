import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { MainLayout } from './components/layout/MainLayout'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { SessionSyncManager } from './components/sync/SessionSyncManager'
import { LandingPage } from './pages/LandingPage'

const CharacterSelectionPage = lazy(() =>
  import('./pages/CharacterSelectionPage').then((m) => ({ default: m.CharacterSelectionPage }))
)
const StatusPage = lazy(() =>
  import('./pages/StatusPage').then((m) => ({ default: m.StatusPage }))
)
const SkillsPage = lazy(() =>
  import('./pages/SkillsPage').then((m) => ({ default: m.SkillsPage }))
)
const CombatPage = lazy(() =>
  import('./pages/CombatPage').then((m) => ({ default: m.CombatPage }))
)
const SpellsPage = lazy(() =>
  import('./pages/SpellsPage').then((m) => ({ default: m.SpellsPage }))
)
const FeaturesPage = lazy(() =>
  import('./pages/FeaturesPage').then((m) => ({ default: m.FeaturesPage }))
)
const InventoryPage = lazy(() =>
  import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage }))
)
const CompanionPage = lazy(() =>
  import('./pages/CompanionPage').then((m) => ({ default: m.CompanionPage }))
)
const NotesPage = lazy(() =>
  import('./pages/NotesPage').then((m) => ({ default: m.NotesPage }))
)
const PlayerMapPage = lazy(() =>
  import('./pages/PlayerMapPage').then((m) => ({ default: m.PlayerMapPage }))
)
const MasterMapPage = lazy(() =>
  import('./pages/MasterMapPage').then((m) => ({ default: m.MasterMapPage }))
)

function RouteFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center font-label text-xs uppercase tracking-widest text-tertiary">
      Loading...
    </div>
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return null
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <ScrollToTop />
          <SessionSyncManager />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/characters" element={<CharacterSelectionPage />} />
              <Route
                path="/master-map"
                element={
                  <Suspense
                    fallback={
                      <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center font-label text-xs uppercase tracking-widest text-tertiary">
                        Loading GM Console...
                      </div>
                    }
                  >
                    <MasterMapPage />
                  </Suspense>
                }
              />
              <Route element={<MainLayout />}>
                <Route path="/status" element={<StatusPage />} />
                <Route path="/skills" element={<SkillsPage />} />
                <Route path="/combat" element={<CombatPage />} />
                <Route path="/spells" element={<SpellsPage />} />
                <Route path="/features" element={<FeaturesPage />} />
                <Route path="/inventory" element={<InventoryPage />} />
                <Route path="/companion" element={<CompanionPage />} />
                <Route path="/notes" element={<NotesPage />} />
                <Route path="/map" element={<PlayerMapPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </MotionConfig>
    </ErrorBoundary>
  )
}
