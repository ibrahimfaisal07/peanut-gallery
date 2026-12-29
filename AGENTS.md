# Agent rules

Read README.md, docs/ARCHITECTURE.md and docs/DESIGN.md before planning work.

- TypeScript everywhere, strict mode. No `any`.
- Plan first and wait for approval. Do one feature at a time.
- Ask before adding a dependency. Use `npx expo install` for Expo packages.
- Styling: React Native StyleSheet with `src/theme.ts`. No CSS or SCSS files.
- Never put secrets in app code or commits. Anything named `EXPO_PUBLIC_*` is visible to users.
- Every new table gets Row-Level Security and policies in a migration under `supabase/migrations/`.
- The app never calls TMDB directly; it goes through an Edge Function.
- I write the code. Explain, review and debug when asked. Only create or edit files when I explicitly ask.
