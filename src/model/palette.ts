/** Colors are stored in maps by name, so the exact shades can be tuned later. */

/** Categories, with black text. No two categories in a map share a color. */
export const LIGHT = {
  red: '#F2A59E', orange: '#F6BE86', yellow: '#F3DB78', lime: '#CDE29A', green: '#A6D6AE', teal: '#9DD5CF', blue: '#A6C6EA',
  purple: '#C5B2E4', pink: '#F0B1CC', sand: '#DCC6A6', mauve: '#D6B2C9', slate: '#C4CDD6', clay: '#DFB4A2', moss: '#C4CDA4',
}
export type ColorName = keyof typeof LIGHT
export const COLOR_NAMES = Object.keys(LIGHT) as ColorName[]

/** Panel headers and markers, with white text. */
export const DARK = {
  coral: '#DE5D59', tangerine: '#DC8231', mustard: '#D4A925', olive: '#8F9C59', teal: '#218A8E',
  plum: '#6D3B5E', rust: '#9F4B32', taupe: '#876A54', forest: '#167841', cobalt: '#1B4D8E',
}
export type PanelColor = keyof typeof DARK

/** The background behind a panel's content. */
export const TINT: Record<PanelColor, string> = {
  coral: '#F9E4E3', tangerine: '#F9EADC', mustard: '#F8F0DA', olive: '#ECEEE3', teal: '#D9EBEC',
  plum: '#E6DEE4', rust: '#EFE0DC', taupe: '#EBE6E2', forest: '#D7E8DF', cobalt: '#D8E1EC',
}

/** Each kind of panel has its own five colors, so that markers can never be confused. */
export const PANEL_COLORS = {
  analysis: ['coral', 'tangerine', 'mustard', 'olive', 'teal'],
  ideation: ['plum', 'rust', 'taupe', 'forest', 'cobalt'],
} as const satisfies Record<string, readonly PanelColor[]>

/**
 * Panels saved before December 24, 2026 use an earlier palette. Each old color
 * becomes a different new one, so panels in one map stay distinguishable.
 */
export const EARLIER_PANEL_COLORS: Record<string, PanelColor> = {
  yellow: 'mustard', lime: 'olive', teal: 'teal', blue: 'coral', green: 'tangerine',
  purple: 'plum', orange: 'rust', sand: 'taupe', red: 'forest', pink: 'cobalt',
}

/** Link types offer the first four. Gray marks untyped links; the rest only occur in earlier maps. */
export const LINK_COLORS = {
  black: '#3a3a42', red: '#A83434', green: '#2A7449', blue: '#2A5A9E', gray: '#97979f',
  orange: '#A8521E', yellow: '#8A6A10', lime: '#586F22', teal: '#1C6E6C', purple: '#5A3C96', pink: '#9A346A', sand: '#6E4C2F',
}
export type LinkColor = keyof typeof LINK_COLORS
export const LINK_COLOR_NAMES: LinkColor[] = ['black', 'red', 'green', 'blue']
