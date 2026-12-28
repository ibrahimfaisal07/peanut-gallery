export const colors = {
  bg: '#EAF0FF',
  surface: '#FFFFFF',
  ink: '#101230',      // text, borders, shadows
  cobalt: '#3344E8',   // hero cards, scores
  tangerine: '#FF7A2F', // nope, fun actions
  lime: '#C8F53B',     // selected, positive
} as const;

export const fonts = {
  display: 'Unbounded_800ExtraBold',
  body: 'Manrope_500Medium',
  bold: 'Manrope_700Bold',
} as const;

export const type = { hero: 96, stat: 40, title: 24, section: 16, body: 15, small: 13 } as const;
export const space = { xs: 4, sm: 8, md: 14, lg: 22, xl: 28 } as const;
export const radius = { sm: 12, md: 16, lg: 20, pill: 999 } as const;

export const outline = { borderWidth: 2, borderColor: colors.ink } as const;
export const sticker = { ...outline, boxShadow: `4px 4px 0px ${colors.ink}` } as const;
