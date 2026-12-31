import { buildHunt } from './graph.ts';
import { modelScout } from './model-scout.ts';
import { ruleScout } from './scout.ts';

// LangSmith Studio starts the graph itself and brings its own saver, so none is passed here.
export const graph = buildHunt(process.env.SCOUT_MODEL ? modelScout(process.env.SCOUT_MODEL) : ruleScout);
