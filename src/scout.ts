import type { Listing, Trip } from './listings.ts';

export interface Evaluation {
  id: string;
  verdict: 'keep' | 'drop';
  score: number;
  reason: string;
  /** What the listing does not tell us. A label for the human, never a reason to drop. */
  unknown: string[];
}

export interface ScoutInput {
  listing: Listing;
  trip: Trip;
  /** What the human said when rejecting earlier options, in their own words. */
  lessons: readonly string[];
}

/** The only place that thinks. Swap it without touching the graph. */
export type Scout = (input: ScoutInput) => Promise<Evaluation>;

/** Deterministic stand-in for a model, so the demo and the tests cost nothing. */
export const ruleScout: Scout = async ({ listing, lessons }) => {
  const text = listing.description.toLowerCase();
  const heard = lessons.join(' ').toLowerCase();
  const noisy = /bar|busy|lively/.test(text);
  const dark = /dark/.test(text);
  const unknown = listing.bathtub === null ? ['bathtub'] : [];
  const drop = (reason: string): Evaluation => ({ id: listing.id, verdict: 'drop', score: 0, reason, unknown });

  if (dark) return drop('dark rooms');
  if (/nois|loud|sleep/.test(heard) && noisy) return drop('noisy, and you asked for a quiet place');
  if (/bath/.test(heard) && listing.bathtub === false) return drop('no bathtub, and you asked for one');

  const good = [/bright|sunny/.test(text) && 'bright', /quiet/.test(text) && 'quiet', /desk/.test(text) && 'has a desk', listing.bathtub && 'bathtub'].filter((x): x is string => Boolean(x));
  return { id: listing.id, verdict: 'keep', score: 4 + good.length, reason: good.join(', ') || 'nothing special', unknown };
};
