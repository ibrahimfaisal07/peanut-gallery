import { initialElo } from './elo';
import { supabase } from './supabase';
import type { Entry, Rating, Status } from '../types/database';
import type { MediaType } from '../types/media';

export type SwipeAction = 'seen' | 'later' | 'havent';

interface BaseSwipeActionEvent {
  userId: string;
  mediaType: MediaType;
  movieId: number;
  title: string;
}

export interface SeenRatedEvent extends BaseSwipeActionEvent {
  action: 'seen';
  skipped: false;
  score: number;
}

export interface SeenSkippedEvent extends BaseSwipeActionEvent {
  action: 'seen';
  skipped: true;
  score: null;
}

export interface LaterEvent extends BaseSwipeActionEvent {
  action: 'later';
}

export interface HaventEvent extends BaseSwipeActionEvent {
  action: 'havent';
}

export type SwipeActionEvent =
  | SeenRatedEvent
  | SeenSkippedEvent
  | LaterEvent
  | HaventEvent;

const STATUS_BY_ACTION: Record<SwipeAction, Status> = {
  havent: 'not_seen',
  later: 'later',
  seen: 'seen',
};

/**
 * Central handler called for every completed swipe action (both drag and button taps).
 * - Saves/updates the user's row in `public.entries` for all actions.
 * - For 'seen', also calls `handleSeenRating` for Elo and `public.ratings` persistence.
 */
export async function handleSwipeAction(event: SwipeActionEvent): Promise<void> {
  const entry: Entry = {
    user_id: event.userId,
    media_type: event.mediaType,
    media_id: event.movieId,
    status: STATUS_BY_ACTION[event.action],
  };

  const { error } = await supabase
    .from('entries')
    .upsert(entry, { onConflict: 'user_id,media_type,media_id' });

  if (error) {
    throw new Error(`Failed to save entry: ${error.message}`);
  }

  if (event.action === 'seen') {
    await handleSeenRating(event);
  }
}

async function handleSeenRating(
  event: SeenRatedEvent | SeenSkippedEvent,
): Promise<void> {
  if (event.skipped) return;

  const rating: Rating = {
    user_id: event.userId,
    media_type: event.mediaType,
    media_id: event.movieId,
    score: event.score,
    elo: initialElo(event.score),
    is_private: false,
  };

  const { error } = await supabase
    .from('ratings')
    .upsert(rating, { onConflict: 'user_id,media_type,media_id' });

  if (error) {
    throw new Error(`Failed to save rating: ${error.message}`);
  }
}
