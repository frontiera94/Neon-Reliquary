import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { MainLayout } from './components/layout/MainLayout'
import { SessionSyncManager } from './components/sync/SessionSyncManager'
import { LandingPage } from './pages/LandingPage'
import { CharacterSelectionPage } from './pages/CharacterSelectionPage'
import { StatusPage } from './pages/StatusPage'
import { SkillsPage } from './pages/SkillsPage'
import { CombatPage } from './pages/CombatPage'
import { SpellsPage } from './pages/SpellsPage'
import { FeaturesPage } from './pages/FeaturesPage'
import { InventoryPage } from './pages/InventoryPage'
import { CompanionPage } from './pages/CompanionPage'
import { NotesPage } from './pages/NotesPage'
import { PlayerMapPage } from './pages/PlayerMapPage'

const MasterMapPage = lazy(() =>
  import('./pages/MasterMapPage').then((m) => ({ default: m.MasterMapPage }))
)

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return null
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <ScrollToTop />
        <SessionSyncManager />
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
      </BrowserRouter>
    </MotionConfig>
  )
}
