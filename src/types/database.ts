import type { MediaType } from './media';

// Supabase database table and row types (profiles, ratings, entries, follows).
export interface Profile {
  id: string;
  username: string;
  is_private: boolean;
}

export interface Rating {
  user_id: string;
  media_type: MediaType;
  media_id: number;
  score: number;
  elo: number;
  is_private: boolean;
}

export type Status = 'not_seen' | 'later' | 'seen';

export interface Entry {
  user_id: string;
  media_type: MediaType;
  media_id: number;
  status: Status;
}

export type FollowStatus = 'requested' | 'approved';

export interface Follow {
  follower_id: string;
  followee_id: string;
  status: FollowStatus;
}

export type DeckCategory =
  | 'mix'
  | 'franchise'
  | 'era'
  | 'genre'
  | 'studio'
  | 'director'
  | 'actor';

export type DeckTmdbKind = 'discover' | 'collection' | 'person_credits';

export type DeckAccent = 'cobalt' | 'lime' | 'tangerine' | 'surface';

export interface DeckTmdbParams {
  sort_by?: string;
  with_genres?: string;
  without_genres?: string;
  with_companies?: string;
  with_people?: string;
  with_cast?: string;
  with_crew?: string;
  with_keywords?: string;
  primary_release_year?: number;
  'primary_release_date.gte'?: string;
  'primary_release_date.lte'?: string;
  'vote_count.gte'?: number;
  'vote_average.gte'?: number;
  collection_id?: number;
  person_id?: number;
  role?: 'director' | 'actor';
}

export interface Deck {
  slug: string;
  title: string;
  subtitle: string | null;
  category: DeckCategory;
  accent: DeckAccent;
  tmdb_kind: DeckTmdbKind;
  tmdb_params: DeckTmdbParams;
  sort_order: number;
  is_featured: boolean;
}
