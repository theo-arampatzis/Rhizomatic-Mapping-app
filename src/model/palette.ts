/** Colors are stored in maps by name, so the exact shades can be tuned later. */
export const COLOR_NAMES = ['red', 'orange', 'yellow', 'lime', 'green', 'teal', 'blue', 'purple', 'pink', 'sand'] as const
export type ColorName = (typeof COLOR_NAMES)[number]

/** Categories, with black text. */
export const LIGHT: Record<ColorName, string> = {
  red: '#F2A59E', orange: '#F6BE86', yellow: '#F3DB78', lime: '#CDE29A', green: '#A6D6AE',
  teal: '#9DD5CF', blue: '#A6C6EA', purple: '#C5B2E4', pink: '#F0B1CC', sand: '#DCC6A6',
}

/** Panels (phase 4) and link types. */
export const DARK: Record<ColorName, string> = {
  red: '#A83434', orange: '#A8521E', yellow: '#8A6A10', lime: '#586F22', green: '#2A7449',
  teal: '#1C6E6C', blue: '#2A5A9E', purple: '#5A3C96', pink: '#9A346A', sand: '#6E4C2F',
}

/** Each kind of panel has its own five colors, so that markers can never be confused. */
export const PANEL_COLORS = {
  analysis: ['blue', 'teal', 'green', 'lime', 'yellow'],
  ideation: ['purple', 'pink', 'red', 'orange', 'sand'],
} as const satisfies Record<string, readonly ColorName[]>

export const LINK_COLORS = { black: '#3a3a42', gray: '#97979f', ...DARK }
export type LinkColor = keyof typeof LINK_COLORS
export const LINK_COLOR_NAMES = Object.keys(LINK_COLORS) as LinkColor[]
