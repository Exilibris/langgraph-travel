import { appendFileSync, rmSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { Command } from '@langchain/langgraph';
import { FileSaver } from './file-saver.ts';
import { buildHunt, type Decision, type Question } from './graph.ts';
import { TRIP } from './listings.ts';
import { ruleScout, type Scout } from './scout.ts';

const STATE = process.env.HUNT_STATE ?? '.state/hunt.json';
const thread = { configurable: { thread_id: 'lisbon' } };

async function scout(): Promise<Scout> {
  const base = process.env.SCOUT_MODEL ? (await import('./model-scout.ts')).modelScout(process.env.SCOUT_MODEL) : ruleScout;
  // Two hooks for the crash test: a log of finished scout calls, and one listing that takes long.
  return async (input) => {
    if (process.env.SCOUT_SLOW === input.listing.id) await sleep(60_000);
    const evaluation = await base(input);
    if (process.env.SCOUT_LOG) appendFileSync(process.env.SCOUT_LOG, `${input.listing.id}\n`);
    console.log(`  scout  ${input.listing.title}: ${evaluation.verdict}${evaluation.verdict === 'keep' ? ` ${evaluation.score}` : ''}, ${evaluation.reason}`);
    return evaluation;
  };
}

type Hunt = ReturnType<typeof buildHunt>;

async function advance(hunt: Hunt, input: Parameters<Hunt['invoke']>[0]) {
  await hunt.invoke(input, thread);
  const state = await hunt.getState(thread);
  const question = state.tasks.flatMap((t) => t.interrupts)[0]?.value as Question | undefined;
  if (question) {
    console.log(`\nRound ${question.round}. Pick one, or say what is wrong:`);
    for (const o of question.options) console.log(`  ${o.id}: ${o.title}, €${o.pricePerNight}. ${o.reason}${o.unknown.length ? ` (not stated: ${o.unknown.join(', ')})` : ''}`);
  } else console.log('\nDone:', JSON.stringify(state.values.outcome));
}

const [command = 'help', ...rest] = process.argv.slice(2);
const open = async () => buildHunt(await scout(), new FileSaver(STATE));
const answer = async (decision: Decision) => {
  const hunt = await open();
  if (!(await hunt.getState(thread)).tasks.some((t) => t.interrupts.length)) throw new Error('The hunt is not waiting for an answer.');
  await advance(hunt, new Command({ resume: decision }));
};

switch (command) {
  case 'start':
    rmSync(STATE, { force: true });
    await advance(await open(), { trip: TRIP });
    break;
  case 'continue': // After a crash: no new input, just go on from the last saved step.
    await advance(await open(), null);
    break;
  case 'reject':
    await answer({ type: 'reject', reason: rest.join(' ') });
    break;
  case 'book':
    await answer({ type: 'book', id: rest[0] ?? '' });
    break;
  case 'demo':
    rmSync(STATE, { force: true });
    await advance(await open(), { trip: TRIP });
    console.log('\n> reject: "Too noisy, I need to sleep"\n');
    await answer({ type: 'reject', reason: 'Too noisy, I need to sleep' });
    console.log('\n> book: campo-ourique');
    await answer({ type: 'book', id: 'campo-ourique' });
    break;
  default:
    console.log('Usage: npm run hunt -- start | continue | reject <what is wrong> | book <id>\n       npm run demo');
}
