// Media item types returned from the TMDB proxy Edge Function.
export type MediaType = 'movie'

export interface Movie {
  id: number;
  title: string;
  poster_path: string | null;
  release_date: string;
  genre_ids: number[];
  vote_count: number;
  vote_average?: number;
  overview?: string;
}