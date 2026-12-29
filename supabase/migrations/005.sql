begin;

-- Remove individual hardcoded single-genre decks now that all 19 official TMDB genres
-- load dynamically via `/3/genre/movie/list` and `genre-<id>`.
-- Keeps curated vibe decks (`comfort`, `mind-benders`), worlds, eras, and featured studios/directors/actors.
delete from public.decks
where slug in (
  'horror',
  'animated',
  'sci-fi',
  'comedy',
  'action',
  'thriller',
  'romance'
);

commit;
