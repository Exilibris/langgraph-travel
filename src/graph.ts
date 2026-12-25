import { Annotation, Command, END, START, Send, StateGraph, interrupt, type BaseCheckpointSaver } from '@langchain/langgraph';
import { LISTINGS, TRIP, type Listing, type Trip } from './listings.ts';
import type { Evaluation, Scout } from './scout.ts';

export const MAX_ROUNDS = 3;
const PAGE = 5;

/** What the graph asks the human, and what it expects back. */
export interface Question { round: number; options: (Evaluation & { title: string; pricePerNight: number })[] }
export type Decision = { type: 'book'; id: string } | { type: 'reject'; reason: string };

const append = <T>() => Annotation<T[]>({ reducer: (all, added) => all.concat(added), default: () => [] });

export const State = Annotation.Root({
  trip: Annotation<Trip>({ reducer: (_, next) => next, default: () => TRIP }),
  round: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
  /** Listings the scouts judge in this round. */
  batch: Annotation<Listing[]>({ reducer: (_, next) => next, default: () => [] }),
  /** Parallel scouts write here, so the reducer merges instead of overwriting. */
  evaluations: append<Evaluation & { round: number }>(),
  lessons: append<string>(),
  turnedDown: append<string>(),
  outcome: Annotation<{ booked: string } | { gaveUp: string } | null>({ reducer: (_, next) => next, default: () => null }),
});
type S = typeof State.State;
type ScoutTask = { listing: Listing; trip: Trip; lessons: string[]; round: number };

const kept = (s: S, round: number) => s.evaluations.filter((e) => e.round === round && e.verdict === 'keep');

/** Code, not a model: the next page plus what survived the last round, inside the hard limits. */
function search(s: S) {
  const page = LISTINGS.slice(s.round * PAGE, (s.round + 1) * PAGE);
  const survivors = new Set(kept(s, s.round).map((e) => e.id));
  const pile = [...LISTINGS.filter((l) => survivors.has(l.id)), ...page].filter((l) => !s.turnedDown.includes(l.id));
  const batch = pile.filter((l) => l.pricePerNight <= s.trip.maxPricePerNight && l.availableFrom <= s.trip.from && l.availableTo >= s.trip.to);
  return { round: s.round + 1, batch };
}

/** One parallel branch per listing. With nothing to judge, go straight to the shortlist. */
const fanOut = (s: S) => s.batch.length === 0 ? 'decide' : s.batch.map((listing) => new Send('scout', { listing, trip: s.trip, lessons: s.lessons, round: s.round } satisfies ScoutTask));

function decide(s: S) {
  const options = kept(s, s.round).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, 3).map((e) => {
    const { title, pricePerNight } = s.batch.find((l) => l.id === e.id)!;
    return { ...e, title, pricePerNight };
  });
  if (options.length === 0) {
    return s.round < MAX_ROUNDS
      ? new Command({ goto: 'search' })
      : new Command({ update: { outcome: { gaveUp: `nothing suitable in ${s.round} rounds` } }, goto: END });
  }

  // The run stops here and is saved. On resume this node runs again from its first
  // line, and `interrupt` returns the answer. So nothing above it may have side effects.
  const decision = interrupt<Question, Decision>({ round: s.round, options });

  if (decision.type === 'book') {
    if (!options.some((o) => o.id === decision.id)) throw new Error(`"${decision.id}" is not one of the options`);
    return new Command({ update: { outcome: { booked: decision.id } }, goto: END });
  }
  const update = { lessons: [decision.reason], turnedDown: [options[0]!.id] };
  return s.round < MAX_ROUNDS
    ? new Command({ update, goto: 'search' })
    : new Command({ update: { ...update, outcome: { gaveUp: `you turned down ${s.round} rounds` } }, goto: END });
}

export function buildHunt(scout: Scout, checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(State)
    .addNode('search', search)
    .addNode('scout', async ({ round, ...input }: ScoutTask) => ({ evaluations: [{ ...(await scout(input)), round }] }), {
      retryPolicy: { maxAttempts: 3, initialInterval: 200 },
    })
    .addNode('decide', decide, { ends: ['search', END] })
    .addEdge(START, 'search')
    .addConditionalEdges('search', fanOut, ['scout', 'decide'])
    .addEdge('scout', 'decide')
    .compile({ checkpointer });
}
