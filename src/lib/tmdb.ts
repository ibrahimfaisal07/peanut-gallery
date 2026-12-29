import { supabase } from './supabase';
import type { Movie } from '../types/media';

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';
const MOVIE_BATCH_LIMIT = 50;

export type PosterSize = 'w342' | 'w500' | 'w780';

export interface DiscoverMoviesResponse {
  page: number;
  total_pages: number;
  total_results: number;
  results: Movie[];
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbPersonSearchResult {
  id: number;
  name: string;
  known_for_department: string;
  profile_path: string | null;
}

export interface TmdbCompanySearchResult {
  id: number;
  name: string;
  logo_path: string | null;
  origin_country: string;
}

interface MoviesByIdsResponse {
  results: Movie[];
}

interface GenresResponse {
  genres: TmdbGenre[];
}

interface PeopleSearchResponse {
  results: TmdbPersonSearchResult[];
}

interface CompaniesSearchResponse {
  results: TmdbCompanySearchResult[];
}

const TMDB_GENRES: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-fi',
  10770: 'TV movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
};

const movieByIdCache = new Map<number, Movie>();
let cachedGenres: TmdbGenre[] | null = null;

export function cacheMovies(movies: readonly Movie[]): void {
  for (const movie of movies) {
    movieByIdCache.set(movie.id, movie);
  }
}

export async function fetchGenres(): Promise<TmdbGenre[]> {
  if (cachedGenres) return cachedGenres;

  const { data, error } = await supabase.functions.invoke<GenresResponse>(
    'tmdb',
    { body: { genres: true } },
  );

  if (error) {
    throw new Error(`TMDB genres error: ${error.message}`);
  }
  if (!data || !Array.isArray(data.genres)) {
    throw new Error('Unexpected response from TMDB genres');
  }

  cachedGenres = data.genres;
  return data.genres;
}

export async function searchPeople(
  query: string,
): Promise<TmdbPersonSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const { data, error } = await supabase.functions.invoke<PeopleSearchResponse>(
    'tmdb',
    { body: { search_people: trimmed } },
  );

  if (error) {
    throw new Error(`TMDB people search error: ${error.message}`);
  }
  if (!data || !Array.isArray(data.results)) {
    throw new Error('Unexpected response from TMDB people search');
  }

  return data.results;
}

export async function searchCompanies(
  query: string,
): Promise<TmdbCompanySearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const { data, error } =
    await supabase.functions.invoke<CompaniesSearchResponse>('tmdb', {
      body: { search_companies: trimmed },
    });

  if (error) {
    throw new Error(`TMDB studio search error: ${error.message}`);
  }
  if (!data || !Array.isArray(data.results)) {
    throw new Error('Unexpected response from TMDB studio search');
  }

  return data.results;
}

export async function fetchDeckPage(
  deck: string,
  page = 1,
): Promise<DiscoverMoviesResponse> {
  const { data, error } = await supabase.functions.invoke<DiscoverMoviesResponse>(
    'tmdb',
    { body: { deck, page } },
  );

  if (error) {
    throw new Error(`TMDB function error: ${error.message}`);
  }
  if (!data || !Array.isArray(data.results)) {
    throw new Error('Unexpected response from TMDB function');
  }

  cacheMovies(data.results);
  return data;
}

export function fetchMixPage(page: number): Promise<DiscoverMoviesResponse> {
  return fetchDeckPage('mix', page);
}

export async function searchMovies(
  query: string,
  page = 1,
): Promise<DiscoverMoviesResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { page: 1, total_pages: 1, total_results: 0, results: [] };
  }

  const { data, error } = await supabase.functions.invoke<DiscoverMoviesResponse>(
    'tmdb',
    { body: { search: trimmed, page } },
  );

  if (error) {
    throw new Error(`TMDB search error: ${error.message}`);
  }
  if (!data || !Array.isArray(data.results)) {
    throw new Error('Unexpected response from TMDB search');
  }

  cacheMovies(data.results);
  return data;
}

export async function fetchMoviesByIds(
  movieIds: readonly number[],
): Promise<Map<number, Movie>> {
  const result = new Map<number, Movie>();
  const missing: number[] = [];

  for (const id of movieIds) {
    const cached = movieByIdCache.get(id);
    if (cached) {
      result.set(id, cached);
    } else if (!missing.includes(id)) {
      missing.push(id);
    }
  }

  for (let i = 0; i < missing.length; i += MOVIE_BATCH_LIMIT) {
    const chunk = missing.slice(i, i + MOVIE_BATCH_LIMIT);
    const { data, error } = await supabase.functions.invoke<MoviesByIdsResponse>(
      'tmdb',
      { body: { movie_ids: chunk } },
    );

    if (error) {
      throw new Error(`TMDB movie lookup error: ${error.message}`);
    }
    if (data && Array.isArray(data.results)) {
      cacheMovies(data.results);
      for (const movie of data.results) {
        result.set(movie.id, movie);
      }
    }
  }

  return result;
}

export function getPosterUrl(
  posterPath: string | null,
  size: PosterSize = 'w500',
): string | null {
  if (!posterPath) return null;
  return `${TMDB_IMAGE_BASE}/${size}${posterPath}`;
}

export function getPrimaryGenre(movie: Movie): string | null {
  for (const id of movie.genre_ids) {
    const name = TMDB_GENRES[id];
    if (name) return name;
  }
  return null;
}

export function formatMovieSubtitle(movie: Movie): string {
  const parts: string[] = [];
  const year = movie.release_date.slice(0, 4);
  if (year) parts.push(year);

  const genreNames = movie.genre_ids
    .map((id) => TMDB_GENRES[id])
    .filter((name): name is string => Boolean(name))
    .slice(0, 2);

  parts.push(...genreNames);
  return parts.join(' · ');
}
