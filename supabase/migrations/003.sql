begin;

-- Expand allowed categories (split people -> director / actor) and tmdb_kind (+ person_credits)
alter table public.decks drop constraint if exists decks_category_check;
alter table public.decks drop constraint if exists decks_tmdb_kind_check;

update public.decks set category = 'director' where slug = 'nolan';
update public.decks set category = 'actor' where slug = 'adam-sandler';

alter table public.decks
  add constraint decks_category_check
  check (category in ('mix', 'franchise', 'era', 'genre', 'studio', 'director', 'actor'));

alter table public.decks
  add constraint decks_tmdb_kind_check
  check (tmdb_kind in ('discover', 'collection', 'person_credits'));

-- Upsert full curated deck catalog (fixes Nolan/Sandler via person_credits & drops documentaries)
insert into public.decks (slug, title, subtitle, category, accent, tmdb_kind, tmdb_params, sort_order, is_featured)
values
  -- Mix
  (
    'mix',
    'Mix',
    'Popular movies from everywhere',
    'mix',
    'cobalt',
    'discover',
    '{"sort_by": "vote_count.desc", "without_genres": "99"}'::jsonb,
    1,
    true
  ),

  -- Worlds & Franchises
  (
    'marvel',
    'Marvel',
    'The MCU lineup',
    'franchise',
    'tangerine',
    'discover',
    '{"with_companies": "420", "without_genres": "99", "vote_count.gte": 100, "sort_by": "vote_count.desc"}'::jsonb,
    10,
    true
  ),
  (
    'dc',
    'DC',
    'Gotham, Metropolis & beyond',
    'franchise',
    'cobalt',
    'discover',
    '{"with_companies": "128064", "without_genres": "99", "vote_count.gte": 100, "sort_by": "vote_count.desc"}'::jsonb,
    11,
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
    12,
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
    13,
    true
  ),
  (
    'lord-of-the-rings',
    'Lord of the Rings',
    'The Middle-earth trilogy',
    'franchise',
    'lime',
    'collection',
    '{"collection_id": 119}'::jsonb,
    14,
    true
  ),
  (
    'dark-knight',
    'The Dark Knight',
    'Batman trilogy',
    'franchise',
    'surface',
    'collection',
    '{"collection_id": 263}'::jsonb,
    15,
    true
  ),
  (
    'jurassic-park',
    'Jurassic Park',
    'Dinosaurs & chaos',
    'franchise',
    'tangerine',
    'collection',
    '{"collection_id": 328}'::jsonb,
    16,
    true
  ),
  (
    'james-bond',
    'James Bond',
    '007 through the decades',
    'franchise',
    'cobalt',
    'collection',
    '{"collection_id": 645}'::jsonb,
    17,
    true
  ),
  (
    'mission-impossible',
    'Mission: Impossible',
    'Stunts & spycraft',
    'franchise',
    'tangerine',
    'collection',
    '{"collection_id": 87359}'::jsonb,
    18,
    true
  ),
  (
    'fast-and-furious',
    'Fast & Furious',
    'Cars, heists & family',
    'franchise',
    'lime',
    'collection',
    '{"collection_id": 9485}'::jsonb,
    19,
    true
  ),
  (
    'toy-story',
    'Toy Story',
    'Woody, Buzz & the gang',
    'franchise',
    'lime',
    'collection',
    '{"collection_id": 10194}'::jsonb,
    20,
    true
  ),

  -- Years & Eras
  (
    '2025',
    '2025',
    'Big releases from 2025',
    'era',
    'lime',
    'discover',
    '{"primary_release_year": 2025, "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    30,
    true
  ),
  (
    '2024',
    '2024',
    'Top movies of 2024',
    'era',
    'cobalt',
    'discover',
    '{"primary_release_year": 2024, "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    31,
    true
  ),
  (
    '2019',
    '2019',
    'An all-timer movie year',
    'era',
    'tangerine',
    'discover',
    '{"primary_release_year": 2019, "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    32,
    true
  ),
  (
    '2016',
    '2016',
    'Movies from 2016',
    'era',
    'lime',
    'discover',
    '{"primary_release_year": 2016, "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    33,
    true
  ),
  (
    '2010s',
    'The 2010s',
    'Best of 2010–2019',
    'era',
    'surface',
    'discover',
    '{"primary_release_date.gte": "2010-01-01", "primary_release_date.lte": "2019-12-31", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    34,
    true
  ),
  (
    '2000s',
    'The 2000s',
    'Peak DVD-era cinema',
    'era',
    'cobalt',
    'discover',
    '{"primary_release_date.gte": "2000-01-01", "primary_release_date.lte": "2009-12-31", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    35,
    true
  ),
  (
    '90s',
    'The 90s',
    'Video store classics',
    'era',
    'tangerine',
    'discover',
    '{"primary_release_date.gte": "1990-01-01", "primary_release_date.lte": "1999-12-31", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    36,
    true
  ),
  (
    '80s',
    'The 80s',
    'Neon, synths & blockbusters',
    'era',
    'lime',
    'discover',
    '{"primary_release_date.gte": "1980-01-01", "primary_release_date.lte": "1989-12-31", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    37,
    true
  ),
  (
    'childhood',
    '2000s childhood',
    'Animated & family throwbacks',
    'era',
    'tangerine',
    'discover',
    '{"with_genres": "16|10751", "without_genres": "99", "primary_release_date.gte": "2000-01-01", "primary_release_date.lte": "2012-12-31", "sort_by": "vote_count.desc"}'::jsonb,
    38,
    true
  ),

  -- Genres & Vibes
  (
    'horror',
    'Horror',
    'Scares, slashers & chills',
    'genre',
    'surface',
    'discover',
    '{"with_genres": "27", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    50,
    true
  ),
  (
    'animated',
    'Animated',
    'Best animated movies',
    'genre',
    'lime',
    'discover',
    '{"with_genres": "16", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    51,
    true
  ),
  (
    'sci-fi',
    'Sci-fi',
    'Space, futures & time travel',
    'genre',
    'cobalt',
    'discover',
    '{"with_genres": "878", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    52,
    true
  ),
  (
    'comedy',
    'Comedy',
    'Laugh-out-loud favorites',
    'genre',
    'tangerine',
    'discover',
    '{"with_genres": "35", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    53,
    true
  ),
  (
    'action',
    'Action',
    'Explosions, fights & chases',
    'genre',
    'tangerine',
    'discover',
    '{"with_genres": "28", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    54,
    true
  ),
  (
    'thriller',
    'Thriller',
    'Edge-of-your-seat tension',
    'genre',
    'surface',
    'discover',
    '{"with_genres": "53", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    55,
    true
  ),
  (
    'romance',
    'Romance',
    'Rom-coms & heartbreakers',
    'genre',
    'lime',
    'discover',
    '{"with_genres": "10749", "without_genres": "99", "sort_by": "vote_count.desc"}'::jsonb,
    56,
    true
  ),
  (
    'comfort',
    'Comfort movies',
    'Feel-good comedies & favorites',
    'genre',
    'lime',
    'discover',
    '{"with_genres": "35,10751", "without_genres": "99", "vote_average.gte": 7, "vote_count.gte": 500, "sort_by": "vote_count.desc"}'::jsonb,
    57,
    true
  ),
  (
    'mind-benders',
    'Mind-benders',
    'Twists & late-night theories',
    'genre',
    'cobalt',
    'discover',
    '{"with_genres": "878,53", "without_genres": "99", "vote_average.gte": 7.2, "vote_count.gte": 1500, "sort_by": "vote_count.desc"}'::jsonb,
    58,
    true
  ),

  -- Studios
  (
    'pixar',
    'Pixar',
    'From Toy Story to Inside Out',
    'studio',
    'cobalt',
    'discover',
    '{"with_companies": "3", "without_genres": "99", "vote_count.gte": 200, "sort_by": "vote_count.desc"}'::jsonb,
    70,
    true
  ),
  (
    'a24',
    'A24',
    'Indie hits & weird gems',
    'studio',
    'surface',
    'discover',
    '{"with_companies": "41077", "without_genres": "99", "vote_count.gte": 100, "sort_by": "vote_count.desc"}'::jsonb,
    71,
    true
  ),
  (
    'studio-ghibli',
    'Studio Ghibli',
    'Hand-drawn magic',
    'studio',
    'lime',
    'discover',
    '{"with_companies": "10342", "without_genres": "99", "vote_count.gte": 100, "sort_by": "vote_count.desc"}'::jsonb,
    72,
    true
  ),
  (
    'dreamworks',
    'DreamWorks',
    'Shrek, Dragons & Kung Fu Panda',
    'studio',
    'tangerine',
    'discover',
    '{"with_companies": "521", "without_genres": "99", "vote_count.gte": 200, "sort_by": "vote_count.desc"}'::jsonb,
    73,
    true
  ),
  (
    'disney-animation',
    'Disney Animation',
    'Animated classics & musicals',
    'studio',
    'cobalt',
    'discover',
    '{"with_companies": "6125", "without_genres": "99", "vote_count.gte": 200, "sort_by": "vote_count.desc"}'::jsonb,
    74,
    true
  ),
  (
    'blumhouse',
    'Blumhouse',
    'Modern horror hits',
    'studio',
    'surface',
    'discover',
    '{"with_companies": "3172", "without_genres": "99", "vote_count.gte": 200, "sort_by": "vote_count.desc"}'::jsonb,
    75,
    true
  ),

  -- Directors (uses person_credits -> strict job === 'Director' only!)
  (
    'nolan',
    'Christopher Nolan',
    'Directed by Nolan only',
    'director',
    'cobalt',
    'person_credits',
    '{"person_id": 525, "role": "director"}'::jsonb,
    90,
    true
  ),
  (
    'tarantino',
    'Quentin Tarantino',
    'Directed by Tarantino',
    'director',
    'tangerine',
    'person_credits',
    '{"person_id": 138, "role": "director"}'::jsonb,
    91,
    true
  ),
  (
    'villeneuve',
    'Denis Villeneuve',
    'Dune, Arrival & Blade Runner',
    'director',
    'cobalt',
    'person_credits',
    '{"person_id": 137427, "role": "director"}'::jsonb,
    92,
    true
  ),
  (
    'scorsese',
    'Martin Scorsese',
    'Crime epics & classics',
    'director',
    'surface',
    'person_credits',
    '{"person_id": 1032, "role": "director"}'::jsonb,
    93,
    true
  ),
  (
    'gerwig',
    'Greta Gerwig',
    'Lady Bird, Little Women & Barbie',
    'director',
    'lime',
    'person_credits',
    '{"person_id": 45400, "role": "director"}'::jsonb,
    94,
    true
  ),
  (
    'spielberg',
    'Steven Spielberg',
    'All-time blockbuster catalog',
    'director',
    'tangerine',
    'person_credits',
    '{"person_id": 488, "role": "director"}'::jsonb,
    95,
    true
  ),
  (
    'jordan-peele',
    'Jordan Peele',
    'Get Out, Us & Nope',
    'director',
    'surface',
    'person_credits',
    '{"person_id": 291263, "role": "director"}'::jsonb,
    96,
    true
  ),
  (
    'wes-anderson',
    'Wes Anderson',
    'Symmetry & pastel worlds',
    'director',
    'lime',
    'person_credits',
    '{"person_id": 5655, "role": "director"}'::jsonb,
    97,
    true
  ),

  -- Actors (uses person_credits -> real main cast roles, no self/doc cameos)
  (
    'adam-sandler',
    'Adam Sandler',
    'Classic comedies & Uncut Gems',
    'actor',
    'tangerine',
    'person_credits',
    '{"person_id": 19292, "role": "actor"}'::jsonb,
    110,
    true
  ),
  (
    'dicaprio',
    'Leonardo DiCaprio',
    'Wall-to-wall hits',
    'actor',
    'cobalt',
    'person_credits',
    '{"person_id": 6193, "role": "actor"}'::jsonb,
    111,
    true
  ),
  (
    'margot-robbie',
    'Margot Robbie',
    'Barbie, Tonya & Harley Quinn',
    'actor',
    'lime',
    'person_credits',
    '{"person_id": 234352, "role": "actor"}'::jsonb,
    112,
    true
  ),
  (
    'ryan-gosling',
    'Ryan Gosling',
    'Drive, La La Land & Ken',
    'actor',
    'tangerine',
    'person_credits',
    '{"person_id": 30614, "role": "actor"}'::jsonb,
    113,
    true
  ),
  (
    'tom-cruise',
    'Tom Cruise',
    'Action & Hollywood icons',
    'actor',
    'cobalt',
    'person_credits',
    '{"person_id": 500, "role": "actor"}'::jsonb,
    114,
    true
  ),
  (
    'emma-stone',
    'Emma Stone',
    'Superbad to Poor Things',
    'actor',
    'lime',
    'person_credits',
    '{"person_id": 54693, "role": "actor"}'::jsonb,
    115,
    true
  ),
  (
    'keanu-reeves',
    'Keanu Reeves',
    'The Matrix, John Wick & more',
    'actor',
    'surface',
    'person_credits',
    '{"person_id": 6384, "role": "actor"}'::jsonb,
    116,
    true
  )
on conflict (slug) do update set
  title = excluded.title,
  subtitle = excluded.subtitle,
  category = excluded.category,
  accent = excluded.accent,
  tmdb_kind = excluded.tmdb_kind,
  tmdb_params = excluded.tmdb_params,
  sort_order = excluded.sort_order,
  is_featured = excluded.is_featured;

commit;
