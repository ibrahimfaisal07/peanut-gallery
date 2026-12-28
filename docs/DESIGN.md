# Peanut Gallery design system

Instructions for the coding agent: this app is Expo (React Native) with TypeScript. Follow this file for all UI. Create `src/theme.ts` from the code below and build shared components before any screen. Never hardcode colors, fonts, radii or spacing in a screen.

## Feel
A video rental store covered in stickers. Bright, chunky, playful. Thick ink outlines and hard offset shadows. No gradients, no soft shadows, no blur.

## Fonts
Install: `npx expo install expo-font @expo-google-fonts/unbounded @expo-google-fonts/manrope`

Load `Unbounded_800ExtraBold`, `Manrope_500Medium` and `Manrope_700Bold` before showing the app. Unbounded is for titles and big scores only. Manrope is for everything else.

## Theme

```ts
export const colors = {
  bg: '#EAF0FF',
  surface: '#FFFFFF',
  ink: '#101230',      // text, borders, shadows
  cobalt: '#3344E8',   // hero cards, scores
  tangerine: '#FF7A2F', // nope, fun actions
  lime: '#C8F53B',     // selected, positive
};

export const fonts = {
  display: 'Unbounded_800ExtraBold',
  body: 'Manrope_500Medium',
  bold: 'Manrope_700Bold',
};

export const type = { hero: 96, stat: 40, title: 24, section: 16, body: 15, small: 13 };
export const space = { xs: 4, sm: 8, md: 14, lg: 22, xl: 28 };
export const radius = { sm: 12, md: 16, lg: 20, pill: 999 };

export const outline = { borderWidth: 2, borderColor: colors.ink };
export const sticker = { ...outline, boxShadow: `4px 4px 0px ${colors.ink}` };
```

## Components
- **Screen:** `bg` background, safe area, 22 side padding, 14 gap.
- **Header:** display title on the left, one chip on the right.
- **Chip (button):** pill, sticker style, bold 14, at least 44 tall. Selected is `lime`. When pressed, move 3px down and right and shrink the shadow.
- **Card:** sticker style, radius 20, padding 16. White by default; `lime` or `cobalt` to highlight. White text on cobalt.
- **ListRow:** compact card with a 40×52 poster, title, small subtitle and score on the right.
- **BottomNav:** four chips: Swipe, Ranks, Later, Friends.
- **SwipeCard:** large poster, title, year and genre. Tilts up to 8 degrees as it's dragged.
- **RatingTicket:** poster, dashed divider, huge cobalt score, slider from 1 to 10 in steps of 0.5.

## Motion
Use `react-native-reanimated` and `react-native-gesture-handler`. Cards spring back if the drag is too short. Light haptic on each swipe and rating. Respect the reduce motion setting.

## Rules
- Text on `lime`, `tangerine`, white and `bg` is `ink`.
- Never rely on color alone; every swipe direction also has a word.
- Sentence case everywhere.
