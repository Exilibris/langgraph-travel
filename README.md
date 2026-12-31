# LangGraph housing hunt

A small agent workflow on [LangGraph.js](https://github.com/langchain-ai/langgraphjs). It looks for an apartment the way a careful friend would: code throws out what breaks the hard limits, several scouts judge the rest in parallel, and a human makes the choice. If the human says "too noisy", the next round takes that into account.

```mermaid
flowchart LR
  search["search<br/>code: page + hard limits"] -->|one branch per listing| scout["scout<br/>model, in parallel"]
  scout --> decide["decide<br/>waits for the human"]
  decide -->|"rejected, with a reason"| search
  decide -->|booked, or out of rounds| done([end])
```

## Run it

No API key needed. The default scout is a set of rules, so the demo is free and repeatable.

```bash
npm install
npm run demo
```

Or drive it yourself. Every command is a new process; the state lives in `.state/hunt.json`.

```bash
npm run hunt -- start
npm run hunt -- reject "Too noisy, I need to sleep"
npm run hunt -- book campo-ourique
```

With a real model:

```bash
ANTHROPIC_API_KEY=... SCOUT_MODEL=<model id> npm run hunt -- start
```

See it in LangSmith Studio (free account, runs against your local server, tracing off):

```bash
LANGSMITH_TRACING=false npx langgraphjs dev --host 127.0.0.1 --no-browser
```

Submit an empty input. When the run stops for you, resume with `{"type":"reject","reason":"Too noisy"}` or `{"type":"book","id":"graca-view"}`.

## What it shows

| Idea | Where | Test |
|---|---|---|
| Parallel work with `Send`, merged by a reducer | `fanOut`, `evaluations` in `src/graph.ts` | scouts run in parallel |
| Retry of one failed call, not of the whole round | `retryPolicy` on `scout` | one flaky call is retried alone |
| Waiting for a human with `interrupt` | `decide` | the run waits for the human |
| Feedback loop with a limit | `Command({ goto: 'search' })`, `MAX_ROUNDS` | a rejection changes the next search |
| Resume after `kill -9` without repeating finished calls | `src/file-saver.ts` | finished scouts are not paid for twice |

## Design choices

- **The model only judges.** Price and dates are plain comparisons, so they stay in code. The model never gets the chance to talk itself into a €210 apartment.
- **Unknown is not a "no".** If a listing does not mention a bathtub, the human sees "not stated". It is never a reason to drop the listing.
- **The scout is one function.** The graph does not know whether rules or a model stand behind it. That makes the tests free.

## LangGraph or your own loop?

I run a hand-written agent pipeline every day, so I wanted to know what the library gives me. Judged on this code only:

**Better than writing it myself**
- Resume in the middle of a parallel step. The saver keeps each finished branch, so after a crash only the interrupted one runs again. This took no code in the graph.
- Pausing for a human is one call. The process can exit and the answer can come from another one.

**Worth knowing before you start**
- After a pause the node runs again from its first line. Anything above `interrupt` happens twice, so side effects must not live there.
- The merge rule of each state field matters. Without a reducer, parallel branches cannot write to the same field.
- Saved state is an internal format. If you change the graph while runs are waiting, you need a plan for the old ones.

For a script that makes three model calls in a row, use a plain function. The library starts to pay off when runs are long, parallel, or wait for people.

## Limits

`FileSaver` is for one process and small state. For real work use the official Postgres saver. The listings are made up.
