// Authenticated, rate-limited Supabase Edge Function proxying allowlisted TMDB requests.
import { createClient } from 'npm:@supabase/supabase-js@2';

interface TmdbMovie {
  id: number;
  title: string;
  poster_path: string | null;
  release_date: string;
  genre_ids: number[];
  vote_count: number;
  vote_average?: number;
  overview?: string;
}

interface TmdbDiscoverResponse {
  page: number;
  total_pages: number;
  total_results: number;
  results: TmdbMovie[];
}

interface TmdbCollectionResponse {
  id: number;
  name: string;
  parts: TmdbMovie[];
}

interface TmdbPersonCastCredit extends TmdbMovie {
  character?: string;
  order?: number;
}

interface TmdbPersonCrewCredit extends TmdbMovie {
  job?: string;
}

interface TmdbPersonCreditsResponse {
  cast: TmdbPersonCastCredit[];
  crew: TmdbPersonCrewCredit[];
}

interface TmdbGenre {
  id: number;
  name: string;
}

interface TmdbGenreListResponse {
  genres: TmdbGenre[];
}

interface TmdbMovieDetail {
  id: number;
  title: string;
  poster_path: string | null;
  release_date: string;
  genres?: TmdbGenre[];
  genre_ids?: number[];
  vote_count: number;
  vote_average?: number;
  overview?: string;
}

interface TmdbPersonSearchItem {
  id: number;
  name: string;
  known_for_department?: string;
  profile_path?: string | null;
}

interface TmdbPersonSearchResponse {
  results: TmdbPersonSearchItem[];
}

interface TmdbCompanySearchItem {
  id: number;
  name: string;
  logo_path?: string | null;
  origin_country?: string;
}

interface TmdbCompanySearchResponse {
  results: TmdbCompanySearchItem[];
}

interface DeckRow {
  slug: string;
  tmdb_kind: 'discover' | 'collection' | 'person_credits';
  tmdb_params: Record<string, unknown>;
}

const DECK_SLUG_PATTERN = /^[a-z0-9-]{2,40}$/;
const YEAR_DECK_PATTERN = /^year-(\d{4})$/;
const GENRE_DECK_PATTERN = /^genre-(\d+)$/;
const DIRECTOR_DECK_PATTERN = /^director-(\d+)$/;
const ACTOR_DECK_PATTERN = /^actor-(\d+)$/;
const STUDIO_DECK_PATTERN = /^studio-(\d+)$/;

const MIN_YEAR = 1950;
const SELF_ROLE_PATTERN = /\b(self|himself|herself|archive|uncredited)\b/i;
const DOCUMENTARY_GENRE_ID = 99;

const ALLOWED_DISCOVER_PARAMS = new Set([
  'with_genres',
  'without_genres',
  'with_companies',
  'with_people',
  'with_cast',
  'with_crew',
  'with_keywords',
  'primary_release_year',
  'primary_release_date.gte',
  'primary_release_date.lte',
  'vote_count.gte',
  'vote_average.gte',
]);

const ALLOWED_SORT_BY = new Set([
  'vote_count.desc',
  'popularity.desc',
  'primary_release_date.desc',
  'vote_average.desc',
]);

const RATE_LIMIT_MAX = 120;
const RATE_LIMIT_WINDOW_MS = 60_000;
const rateLimits = new Map<string, { count: number; resetAt: number }>();

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const entry = rateLimits.get(userId);
  if (!entry || now >= entry.resetAt) {
    rateLimits.set(userId, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return true;
  }
  entry.count += 1;
  return false;
}

function shapeMovie(movie: TmdbMovie): TmdbMovie {
  return {
    id: movie.id,
    title: movie.title,
    poster_path: movie.poster_path ?? null,
    release_date: movie.release_date ?? '',
    genre_ids: Array.isArray(movie.genre_ids) ? movie.genre_ids : [],
    vote_count: typeof movie.vote_count === 'number' ? movie.vote_count : 0,
    vote_average:
      typeof movie.vote_average === 'number'
        ? Math.round(movie.vote_average * 10) / 10
        : 0,
    overview: typeof movie.overview === 'string' ? movie.overview : '',
  };
}

function dedupeAndSortByVotes(movies: TmdbMovie[]): TmdbMovie[] {
  const seen = new Set<number>();
  const unique: TmdbMovie[] = [];
  for (const movie of movies) {
    if (seen.has(movie.id)) continue;
    seen.add(movie.id);
    unique.push(shapeMovie(movie));
  }
  unique.sort((a, b) => b.vote_count - a.vote_count);
  return unique;
}

async function fetchTmdbJson<T>(url: URL, token: string): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  return (await res.json()) as T;
}

async function handlePersonCredits(
  personId: number,
  role: 'director' | 'actor',
  page: number,
  token: string,
): Promise<Response> {
  const url = new URL(`https://api.themoviedb.org/3/person/${personId}/movie_credits`);
  url.searchParams.set('language', 'en-US');

  const credits = await fetchTmdbJson<TmdbPersonCreditsResponse>(url, token);
  if (!credits) {
    return new Response('TMDB error', { status: 502, headers: corsHeaders });
  }

  let filtered: TmdbMovie[];
  if (role === 'director') {
    filtered = (credits.crew ?? []).filter(
      (item) =>
        item.job === 'Director' &&
        item.poster_path !== null &&
        item.vote_count >= 50 &&
        !(item.genre_ids ?? []).includes(DOCUMENTARY_GENRE_ID),
    );
  } else {
    filtered = (credits.cast ?? []).filter((item) => {
      if (item.poster_path === null) return false;
      if (item.vote_count < 50) return false;
      if ((item.genre_ids ?? []).includes(DOCUMENTARY_GENRE_ID)) return false;
      if (item.character && SELF_ROLE_PATTERN.test(item.character)) return false;
      if (typeof item.order === 'number' && item.order > 12) return false;
      return true;
    });
  }

  const results = dedupeAndSortByVotes(filtered);

  return Response.json(
    {
      page,
      total_pages: 1,
      total_results: results.length,
      results: page === 1 ? results : [],
    },
    { status: 200, headers: corsHeaders },
  );
}

async function handleDiscover(
  params: Record<string, string | number>,
  page: number,
  token: string,
): Promise<Response> {
  const url = new URL('https://api.themoviedb.org/3/discover/movie');
  const sortBy =
    typeof params.sort_by === 'string' && ALLOWED_SORT_BY.has(params.sort_by)
      ? params.sort_by
      : 'vote_count.desc';

  url.searchParams.set('sort_by', sortBy);
  url.searchParams.set('include_adult', 'false');
  url.searchParams.set('language', 'en-US');
  url.searchParams.set('page', String(page));

  for (const [key, value] of Object.entries(params)) {
    if (!ALLOWED_DISCOVER_PARAMS.has(key)) continue;
    url.searchParams.set(key, String(value));
  }

  const data = await fetchTmdbJson<TmdbDiscoverResponse>(url, token);
  if (!data) {
    return new Response('TMDB error', { status: 502, headers: corsHeaders });
  }

  const results = (data.results ?? []).map(shapeMovie);
  return Response.json(
    {
      page: data.page,
      total_pages: data.total_pages,
      total_results: data.total_results,
      results,
    },
    { status: 200, headers: corsHeaders },
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: corsHeaders });
  }

  // 1. Auth check: reject anyone not signed in.
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !supabaseAnonKey) {
    return new Response('Server misconfigured', { status: 500, headers: corsHeaders });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }

  // Rate limit per signed-in user.
  if (isRateLimited(user.id)) {
    return new Response('Too many requests', { status: 429, headers: corsHeaders });
  }

  // 2. Parse request body.
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response('Invalid JSON', { status: 400, headers: corsHeaders });
  }

  const payload =
    typeof body === 'object' && body !== null
      ? (body as {
          deck?: unknown;
          page?: unknown;
          movie_ids?: unknown;
          search?: unknown;
          genres?: unknown;
          search_people?: unknown;
          search_companies?: unknown;
        })
      : {};

  const token = Deno.env.get('TMDB_READ_TOKEN');
  if (!token) {
    return new Response('TMDB token missing', { status: 500, headers: corsHeaders });
  }

  // 2a. Official TMDB movie genres list (/3/genre/movie/list).
  if (payload.genres === true) {
    const url = new URL('https://api.themoviedb.org/3/genre/movie/list');
    url.searchParams.set('language', 'en-US');

    const data = await fetchTmdbJson<TmdbGenreListResponse>(url, token);
    if (!data) {
      return new Response('TMDB error', { status: 502, headers: corsHeaders });
    }

    const genres = (data.genres ?? []).filter(
      (g) => typeof g.id === 'number' && typeof g.name === 'string',
    );
    return Response.json({ genres }, { status: 200, headers: corsHeaders });
  }

  // 2b. Search people (/3/search/person) for dynamic actor & director decks.
  if (payload.search_people !== undefined) {
    if (typeof payload.search_people !== 'string') {
      return new Response('Invalid search_people query', { status: 400, headers: corsHeaders });
    }
    const query = payload.search_people.trim();
    if (query.length === 0 || query.length > 100) {
      return new Response('Invalid search_people query', { status: 400, headers: corsHeaders });
    }

    const url = new URL('https://api.themoviedb.org/3/search/person');
    url.searchParams.set('query', query);
    url.searchParams.set('include_adult', 'false');
    url.searchParams.set('language', 'en-US');
    url.searchParams.set('page', '1');

    const data = await fetchTmdbJson<TmdbPersonSearchResponse>(url, token);
    if (!data) {
      return new Response('TMDB error', { status: 502, headers: corsHeaders });
    }

    const results = (data.results ?? []).slice(0, 15).map((person) => ({
      id: person.id,
      name: person.name,
      known_for_department: person.known_for_department ?? '',
      profile_path: person.profile_path ?? null,
    }));
    return Response.json({ results }, { status: 200, headers: corsHeaders });
  }

  // 2c. Search companies (/3/search/company) for dynamic studio decks.
  if (payload.search_companies !== undefined) {
    if (typeof payload.search_companies !== 'string') {
      return new Response('Invalid search_companies query', { status: 400, headers: corsHeaders });
    }
    const query = payload.search_companies.trim();
    if (query.length === 0 || query.length > 100) {
      return new Response('Invalid search_companies query', { status: 400, headers: corsHeaders });
    }

    const url = new URL('https://api.themoviedb.org/3/search/company');
    url.searchParams.set('query', query);
    url.searchParams.set('page', '1');

    const data = await fetchTmdbJson<TmdbCompanySearchResponse>(url, token);
    if (!data) {
      return new Response('TMDB error', { status: 502, headers: corsHeaders });
    }

    const results = (data.results ?? []).slice(0, 15).map((company) => ({
      id: company.id,
      name: company.name,
      logo_path: company.logo_path ?? null,
      origin_country: company.origin_country ?? '',
    }));
    return Response.json({ results }, { status: 200, headers: corsHeaders });
  }

  // 2d. Search movies by title (/3/search/movie).
  if (payload.search !== undefined) {
    if (typeof payload.search !== 'string') {
      return new Response('Invalid search query', { status: 400, headers: corsHeaders });
    }
    const query = payload.search.trim();
    if (query.length === 0 || query.length > 100) {
      return new Response('Invalid search query', { status: 400, headers: corsHeaders });
    }

    const searchPage = payload.page === undefined ? 1 : payload.page;
    if (
      typeof searchPage !== 'number' ||
      !Number.isInteger(searchPage) ||
      searchPage < 1 ||
      searchPage > 20
    ) {
      return new Response('Invalid page', { status: 400, headers: corsHeaders });
    }

    const url = new URL('https://api.themoviedb.org/3/search/movie');
    url.searchParams.set('query', query);
    url.searchParams.set('include_adult', 'false');
    url.searchParams.set('language', 'en-US');
    url.searchParams.set('page', String(searchPage));

    const data = await fetchTmdbJson<TmdbDiscoverResponse>(url, token);
    if (!data) {
      return new Response('TMDB error', { status: 502, headers: corsHeaders });
    }

    const results = (data.results ?? []).map(shapeMovie);
    return Response.json(
      {
        page: data.page,
        total_pages: data.total_pages,
        total_results: data.total_results,
        results,
      },
      { status: 200, headers: corsHeaders },
    );
  }

  // 2e. Batch lookup of individual movie details by TMDB ID.
  if (payload.movie_ids !== undefined) {
    if (
      !Array.isArray(payload.movie_ids) ||
      payload.movie_ids.length === 0 ||
      payload.movie_ids.length > 50
    ) {
      return new Response('Invalid movie_ids', { status: 400, headers: corsHeaders });
    }

    const ids: number[] = [];
    const seenIds = new Set<number>();
    for (const rawId of payload.movie_ids) {
      if (typeof rawId !== 'number' || !Number.isInteger(rawId) || rawId <= 0) {
        return new Response('Invalid movie_ids', { status: 400, headers: corsHeaders });
      }
      if (!seenIds.has(rawId)) {
        seenIds.add(rawId);
        ids.push(rawId);
      }
    }

    const fetched = await Promise.all(
      ids.map(async (id): Promise<TmdbMovie | null> => {
        const url = new URL(`https://api.themoviedb.org/3/movie/${id}`);
        url.searchParams.set('language', 'en-US');
        const detail = await fetchTmdbJson<TmdbMovieDetail>(url, token);
        if (!detail) return null;

        const genreIds = Array.isArray(detail.genres)
          ? detail.genres.map((g) => g.id)
          : Array.isArray(detail.genre_ids)
            ? detail.genre_ids
            : [];

        return {
          id: detail.id,
          title: detail.title,
          poster_path: detail.poster_path ?? null,
          release_date: detail.release_date ?? '',
          genre_ids: genreIds,
          vote_count: typeof detail.vote_count === 'number' ? detail.vote_count : 0,
          vote_average:
            typeof detail.vote_average === 'number'
              ? Math.round(detail.vote_average * 10) / 10
              : 0,
          overview: typeof detail.overview === 'string' ? detail.overview : '',
        };
      }),
    );

    const results = fetched.filter((movie): movie is TmdbMovie => movie !== null);
    return Response.json({ results }, { status: 200, headers: corsHeaders });
  }

  // 3. Deck feed (`deck` defaults to 'mix', `page` defaults to 1).
  const deckSlug = payload.deck === undefined ? 'mix' : payload.deck;
  if (typeof deckSlug !== 'string' || !DECK_SLUG_PATTERN.test(deckSlug)) {
    return new Response('Invalid deck', { status: 400, headers: corsHeaders });
  }

  const page = payload.page === undefined ? 1 : payload.page;
  if (typeof page !== 'number' || !Number.isInteger(page) || page < 1 || page > 500) {
    return new Response('Invalid page', { status: 400, headers: corsHeaders });
  }

  // 3a. Dynamic year deck (`year-YYYY`)
  const yearMatch = YEAR_DECK_PATTERN.exec(deckSlug);
  if (yearMatch) {
    const year = Number(yearMatch[1]);
    const maxYear = new Date().getUTCFullYear();
    if (!Number.isInteger(year) || year < MIN_YEAR || year > maxYear) {
      return new Response('Invalid year', { status: 400, headers: corsHeaders });
    }
    return handleDiscover(
      {
        primary_release_year: year,
        without_genres: String(DOCUMENTARY_GENRE_ID),
      },
      page,
      token,
    );
  }

  // 3b. Dynamic genre deck (`genre-<id>`)
  const genreMatch = GENRE_DECK_PATTERN.exec(deckSlug);
  if (genreMatch) {
    const genreId = Number(genreMatch[1]);
    if (!Number.isInteger(genreId) || genreId <= 0) {
      return new Response('Invalid genre', { status: 400, headers: corsHeaders });
    }
    const discoverParams: Record<string, string | number> = {
      with_genres: String(genreId),
    };
    if (genreId !== DOCUMENTARY_GENRE_ID) {
      discoverParams.without_genres = String(DOCUMENTARY_GENRE_ID);
    }
    return handleDiscover(discoverParams, page, token);
  }

  // 3c. Dynamic director deck (`director-<id>`)
  const directorMatch = DIRECTOR_DECK_PATTERN.exec(deckSlug);
  if (directorMatch) {
    const personId = Number(directorMatch[1]);
    if (!Number.isInteger(personId) || personId <= 0) {
      return new Response('Invalid director', { status: 400, headers: corsHeaders });
    }
    return handlePersonCredits(personId, 'director', page, token);
  }

  // 3d. Dynamic actor deck (`actor-<id>`)
  const actorMatch = ACTOR_DECK_PATTERN.exec(deckSlug);
  if (actorMatch) {
    const personId = Number(actorMatch[1]);
    if (!Number.isInteger(personId) || personId <= 0) {
      return new Response('Invalid actor', { status: 400, headers: corsHeaders });
    }
    return handlePersonCredits(personId, 'actor', page, token);
  }

  // 3e. Dynamic studio deck (`studio-<id>`)
  const studioMatch = STUDIO_DECK_PATTERN.exec(deckSlug);
  if (studioMatch) {
    const companyId = Number(studioMatch[1]);
    if (!Number.isInteger(companyId) || companyId <= 0) {
      return new Response('Invalid studio', { status: 400, headers: corsHeaders });
    }
    return handleDiscover(
      {
        with_companies: String(companyId),
        without_genres: String(DOCUMENTARY_GENRE_ID),
        'vote_count.gte': 50,
      },
      page,
      token,
    );
  }

  // 4. Curated deck lookup in `public.decks`.
  const { data: deckRow, error: deckError } = await supabase
    .from('decks')
    .select('slug, tmdb_kind, tmdb_params')
    .eq('slug', deckSlug)
    .maybeSingle<DeckRow>();

  if (deckError) {
    return new Response('Failed to load deck config', { status: 500, headers: corsHeaders });
  }
  if (!deckRow) {
    return new Response('Deck not found', { status: 404, headers: corsHeaders });
  }

  const params =
    typeof deckRow.tmdb_params === 'object' && deckRow.tmdb_params !== null
      ? deckRow.tmdb_params
      : {};

  if (deckRow.tmdb_kind === 'collection') {
    const collectionId = params.collection_id;
    if (
      typeof collectionId !== 'number' ||
      !Number.isInteger(collectionId) ||
      collectionId <= 0
    ) {
      return new Response('Invalid collection config', { status: 500, headers: corsHeaders });
    }

    const url = new URL(`https://api.themoviedb.org/3/collection/${collectionId}`);
    url.searchParams.set('language', 'en-US');

    const collection = await fetchTmdbJson<TmdbCollectionResponse>(url, token);
    if (!collection) {
      return new Response('TMDB error', { status: 502, headers: corsHeaders });
    }

    const allParts = dedupeAndSortByVotes(
      (collection.parts ?? []).filter(
        (movie) => movie.poster_path !== null && movie.vote_count > 0,
      ),
    );

    return Response.json(
      {
        page,
        total_pages: 1,
        total_results: allParts.length,
        results: page === 1 ? allParts : [],
      },
      { status: 200, headers: corsHeaders },
    );
  }

  if (deckRow.tmdb_kind === 'person_credits') {
    const personId = params.person_id;
    const role = params.role;
    if (
      typeof personId !== 'number' ||
      !Number.isInteger(personId) ||
      personId <= 0 ||
      (role !== 'director' && role !== 'actor')
    ) {
      return new Response('Invalid person_credits config', { status: 500, headers: corsHeaders });
    }
    return handlePersonCredits(personId, role, page, token);
  }

  // Default: 'discover'
  const cleanParams: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string' || typeof value === 'number') {
      cleanParams[key] = value;
    }
  }
  return handleDiscover(cleanParams, page, token);
});
