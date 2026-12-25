import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { Command, MemorySaver } from '@langchain/langgraph';
import { MAX_ROUNDS, buildHunt, type Decision, type Question } from '../src/graph.ts';
import { TRIP } from '../src/listings.ts';
import { ruleScout, type Scout } from '../src/scout.ts';

const thread = { configurable: { thread_id: 't' } };

function hunt(scout: Scout = ruleScout) {
  const graph = buildHunt(scout, new MemorySaver());
  const question = async () => (await graph.getState(thread)).tasks.flatMap((t) => t.interrupts)[0]?.value as Question | undefined;
  return {
    start: async () => { await graph.invoke({ trip: TRIP }, thread); return question(); },
    answer: async (decision: Decision) => { await graph.invoke(new Command({ resume: decision }), thread); return question(); },
    state: async () => (await graph.getState(thread)).values,
  };
}

test('hard limits are code: scouts never see listings outside price or dates', async () => {
  const seen: string[] = [];
  const h = hunt(async (input) => { seen.push(input.listing.id); return ruleScout(input); });
  await h.start();
  assert.deepEqual(seen.sort(), ['alfama-loft', 'baixa-studio', 'graca-view']);
});

test('a missing fact is a label, not a reason to drop', async () => {
  const question = await hunt().start();
  assert.deepEqual(question?.options.find((o) => o.id === 'graca-view')?.unknown, ['bathtub']);
});

test('the run waits for the human, and a booking ends it', async () => {
  const h = hunt();
  assert.equal((await h.start())?.round, 1);
  assert.equal((await h.state()).outcome, null);
  assert.equal(await h.answer({ type: 'book', id: 'graca-view' }), undefined);
  assert.deepEqual((await h.state()).outcome, { booked: 'graca-view' });
});

test('a rejection changes the next search', async () => {
  const h = hunt();
  await h.start();
  const second = await h.answer({ type: 'reject', reason: 'Too noisy' });
  assert.equal(second?.round, 2);
  const ids = second!.options.map((o) => o.id);
  assert.ok(!ids.includes('graca-view'), 'the option turned down does not come back');
  assert.ok(!ids.includes('alfama-loft'), 'noisy places from round 1 are judged again and dropped');
});

test(`rejecting everything stops after ${MAX_ROUNDS} rounds`, async () => {
  const h = hunt();
  let question = await h.start();
  let asked = 0;
  while (question) { asked++; question = await h.answer({ type: 'reject', reason: 'not my taste' }); }
  assert.equal(asked, MAX_ROUNDS);
  assert.match(JSON.stringify((await h.state()).outcome), /gaveUp/);
});

test('scouts run in parallel, and one flaky call is retried alone', async () => {
  let running = 0, peak = 0;
  const calls: Record<string, number> = {};
  const h = hunt(async (input) => {
    const n = (calls[input.listing.id] = (calls[input.listing.id] ?? 0) + 1);
    peak = Math.max(peak, ++running);
    await sleep(20);
    running--;
    if (input.listing.id === 'graca-view' && n === 1) throw new Error('model overloaded');
    return ruleScout(input);
  });
  assert.equal((await h.start())?.options.length, 3);
  assert.equal(peak, 3);
  assert.deepEqual(calls, { 'alfama-loft': 1, 'graca-view': 2, 'baixa-studio': 1 });
});

test('kill -9 in the middle of a round: finished scouts are not paid for twice', { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hunt-'));
  const log = join(dir, 'calls.log');
  const env = { ...process.env, SCOUT_MODEL: '', HUNT_STATE: join(dir, 'state.json'), SCOUT_LOG: log };
  const cli = (command: string, extra = {}) => spawn(process.execPath, ['--import', 'tsx', 'src/cli.ts', command], { env: { ...env, ...extra }, stdio: 'ignore' });
  const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []);

  const first = cli('start', { SCOUT_SLOW: 'baixa-studio' });
  const died = new Promise((done) => first.once('exit', (_, signal) => done(signal)));
  while (calls().length < 2) await sleep(50);
  await sleep(300); // let the two finished results reach the file
  first.kill('SIGKILL');
  assert.equal(await died, 'SIGKILL');
  assert.deepEqual(calls().sort(), ['alfama-loft', 'graca-view']);

  assert.equal(await new Promise((done) => cli('continue').once('exit', done)), 0);
  assert.deepEqual(calls().sort(), ['alfama-loft', 'baixa-studio', 'graca-view'], 'only the interrupted scout ran again');
});
