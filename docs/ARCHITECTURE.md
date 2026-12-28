# Architecture

```mermaid
flowchart LR
  subgraph Phone
    UI[Screens] --> Logic[Hooks and Elo] --> Client[Supabase client]
    Client --- Session[(Secure session)]
  end
  subgraph Supabase
    Auth
    DB[(Postgres with RLS)]
    Fn[Edge Function]
  end
  Client --> Auth
  Client --> DB
  Client --> Fn
  Fn --> TMDB[TMDB API]
```

No separate Node server. Edge Functions hold the server-side code.

## Data
- `profiles`: id, username, is_private
- `ratings`: user_id, media_type, media_id, score, elo, is_private
- `entries`: user_id, media_type, media_id, status (not_seen, later, seen)
- `follows`: follower_id, followee_id, status

## Security
- RLS on every table. You write only your own rows.
- Others read your ratings only if allowed: not private, and you accepted their follow.
- The app holds only the Supabase URL and publishable key. Secret keys and the TMDB key stay server-side.
- The Edge Function requires a signed-in user, validates input, allows only the TMDB requests we use and limits request rates.
- `.env` is in `.gitignore`.
- Invite codes are random and can be revoked.
- Test with two accounts that one cannot read or change the other's private data.
