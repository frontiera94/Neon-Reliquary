import { useEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { TACTICAL_SPRING } from '../../lib/motion-presets'
import { useTranslation } from '../../i18n'
import { NAV_ITEMS } from '../../lib/nav-items'

export function BottomNav() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const activeEl = navRef.current?.querySelector('[aria-current="page"]')
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
    }
  }, [pathname])

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-50">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-5 z-20 bg-gradient-to-r from-[#0a0b14] to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-6 z-20 bg-gradient-to-l from-[#0a0b14] to-transparent"
      />
      <nav
        ref={navRef}
        aria-label="Navigation"
        className="flex items-stretch overflow-x-auto scrollbar-none snap-x border-t border-white/[0.12] px-2 pb-[env(safe-area-inset-bottom)]"
        style={{ backdropFilter: 'blur(20px)', background: 'rgba(10,11,20,0.96)', boxShadow: '0 -4px 24px -8px rgba(0,240,255,0.18)' }}
      >
        {NAV_ITEMS.map(({ to, icon, key }) => {
          const label = t(key)
          return (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `relative shrink-0 snap-center min-w-[64px] px-2 py-2 flex flex-col items-center justify-center gap-0.5 font-label text-[10px] font-semibold uppercase tracking-wide transition-colors duration-200 ` +
                (isActive ? 'text-primary' : 'text-on-surface-variant/80 hover:text-white')
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="active-bottom-nav-pill"
                      transition={TACTICAL_SPRING}
                      className="absolute inset-x-1 inset-y-1 rounded-xl bg-primary/12 border border-primary/35 pointer-events-none"
                      style={{ filter: 'drop-shadow(0 0 8px rgba(0,240,255,0.25))' }}
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined text-xl relative z-10"
                    style={isActive ? { filter: 'drop-shadow(0 0 6px #00f0ff)' } : undefined}
                  >
                    {icon}
                  </span>
                  <span className="truncate max-w-[68px] relative z-10 leading-tight">{label}</span>
                </>
              )}
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}
