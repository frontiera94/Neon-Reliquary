export interface NavItem {
  readonly to: string
  readonly icon: string
  readonly key: string
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/status', icon: 'analytics', key: 'nav.status' },
  { to: '/skills', icon: 'auto_fix_high', key: 'nav.skills' },
  { to: '/combat', icon: 'swords', key: 'nav.combat' },
  { to: '/spells', icon: 'auto_stories', key: 'nav.spells' },
  { to: '/features', icon: 'auto_awesome', key: 'nav.features' },
  { to: '/inventory', icon: 'inventory_2', key: 'nav.inventory' },
  { to: '/companion', icon: 'pets', key: 'nav.companion' },
  { to: '/notes', icon: 'edit_note', key: 'nav.notes' },
  { to: '/map', icon: 'map', key: 'nav.map' },
]
