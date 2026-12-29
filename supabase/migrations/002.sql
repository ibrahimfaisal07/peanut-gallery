begin;

create table public.decks (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  title text not null,
  subtitle text,
  category text not null check (category in ('mix', 'franchise', 'era', 'genre', 'studio', 'people')),
  accent text not null default 'surface' check (accent in ('cobalt', 'lime', 'tangerine', 'surface')),
  tmdb_kind text not null check (tmdb_kind in ('discover', 'collection')),
  tmdb_params jsonb not null default '{}'::jsonb,
  sort_order integer not null default 100,
  is_featured boolean not null default true
);

create index on public.decks (is_featured, sort_order);

alter table public.decks enable row level security;

-- Read-only for signed-in users; managed server-side / in Supabase dashboard
revoke all on public.decks from anon, authenticated;
grant select on public.decks to authenticated;

create policy "read decks" on public.decks for select to authenticated using (true);

-- Starter curated decks covering Mix, Franchises, Eras, Genres/Vibes, Studios, and People
insert into public.decks (slug, title, subtitle, category, accent, tmdb_kind, tmdb_params, sort_order, is_featured)
values
  (
    'mix',
    'Mix',
    'Popular movies from everywhere',
    'mix',
    'cobalt',
    'discover',
    '{"sort_by": "vote_count.desc"}'::jsonb,
    1,
    true
  ),
  (
    'marvel',
    'Marvel',
    'The MCU lineup',
    'franchise',
    'tangerine',
    'discover',
    '{"with_companies": "420", "sort_by": "vote_count.desc"}'::jsonb,
    10,
    true
  ),
  (
    'harry-potter',
    'Harry Potter',
    'All 8 Hogwarts movies',
    'franchise',
    'cobalt',
    'collection',
    '{"collection_id": 1241}'::jsonb,
    11,
    true
  ),
  (
    'star-wars',
    'Star Wars',
    'The Skywalker saga',
    'franchise',
    'surface',
    'collection',
    '{"collection_id": 10}'::jsonb,
    12,
    true
  ),
  (
    '2016',
    '2016',
    'Movies from 2016',
    'era',
    'lime',
    'discover',
    '{"primary_release_year": 2016, "sort_by": "vote_count.desc"}'::jsonb,
    20,
    true
  ),
  (
    'childhood',
    '2000s childhood',
    'Animated & family throwbacks',
    'era',
    'tangerine',
    'discover',
    '{"with_genres": "16|10751", "primary_release_date.gte": "2000-01-01", "primary_release_date.lte": "2012-12-31", "sort_by": "vote_count.desc"}'::jsonb,
    21,
    true
  ),
  (
    'horror',
    'Horror',
    'Scares, slashers & thrillers',
    'genre',
    'surface',
    'discover',
    '{"with_genres": "27", "sort_by": "vote_count.desc"}'::jsonb,
    30,
    true
  ),
  (
    'animated',
    'Animated',
    'Best animated movies',
    'genre',
    'lime',
    'discover',
    '{"with_genres": "16", "sort_by": "vote_count.desc"}'::jsonb,
    31,
    true
  ),
  (
    'comfort',
    'Comfort movies',
    'Feel-good comedies & favorites',
    'genre',
    'lime',
    'discover',
    '{"with_genres": "35,10751", "vote_average.gte": 7, "vote_count.gte": 500, "sort_by": "vote_count.desc"}'::jsonb,
    32,
    true
  ),
  (
    'pixar',
    'Pixar',
    'From Toy Story to Inside Out',
    'studio',
    'cobalt',
    'discover',
    '{"with_companies": "3", "sort_by": "vote_count.desc"}'::jsonb,
    40,
    true
  ),
  (
    'a24',
    'A24',
    'Indie hits & weird gems',
    'studio',
    'surface',
    'discover',
    '{"with_companies": "41077", "sort_by": "vote_count.desc"}'::jsonb,
    41,
    true
  ),
  (
    'nolan',
    'Christopher Nolan',
    'Mind-benders & blockbusters',
    'people',
    'cobalt',
    'discover',
    '{"with_crew": "525", "sort_by": "vote_count.desc"}'::jsonb,
    50,
    true
  ),
  (
    'adam-sandler',
    'Adam Sandler',
    'Classic comedies & Uncut Gems',
    'people',
    'tangerine',
    'discover',
    '{"with_cast": "19292", "sort_by": "vote_count.desc"}'::jsonb,
    51,
    true
  )
on conflict (slug) do nothing;

commit;
