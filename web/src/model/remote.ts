// Searching the whole graph, for what may not be loaded.
import { toEdge, toVertex } from './state.ts';
import { caption, edgeTitle } from './look.ts';
import { forServer, guess, learn, parse } from './query.ts';
import { post } from '../lib/api.ts';
import type * as api from '../api.gen.ts';
import type { Edge, Vertex } from './types.ts';

/** An element that was found. Edges have a title, since their ends may not be loaded. */
export type Hit = Vertex | (Edge & { title?: string });

/**
 * Searches the whole graph. A word such as status:packed may name a property that
 * only elements have that are not loaded. So it is looked for as that and as text,
 * and if the graph has the property, it was that.
 */
export async function findRemote(typed: string): Promise<Hit[]> {
  const guessed = guess(typed);
  const [asTerms, asText] = await Promise.all([guessed ? ask(guessed) : [], ask(parse(typed))]);
  if (!guessed || !asTerms.length) return asText;
  learn(guessed, asTerms);
  return asTerms;
}

async function ask(typed: api.Query): Promise<Hit[]> {
  const query = forServer(typed);
  if (!query) return [];
  const found = await post('search', query);
  const ends = new Map(found.ends.map(toVertex).map((v) => [v.key, caption(v)]));
  const title = (e: Edge) => edgeTitle(ends.get(e.from) ?? '?', e.label, ends.get(e.to) ?? '?');
  return [...found.vertices.map(toVertex), ...found.edges.map(toEdge).map((e) => ({ ...e, title: title(e) }))];
}
