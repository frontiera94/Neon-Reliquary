import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initPwa } from './lib/pwa'
import { useLocaleStore } from './store/useLocaleStore'

initPwa()
document.documentElement.lang = useLocaleStore.getState().locale

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
