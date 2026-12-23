// What is known of the graph's labels, for what suggests them: the schema of the whole
// graph once it is read, and until then that of what is loaded.
import { state } from './state.ts';
import { get } from '../lib/api.ts';
import type { From } from './build.ts';
import type { Element } from './types.ts';
import type { LabelInfo, Schema } from '../api.gen.ts';

let schema: Schema | null = null;
let asked = 0;
let reading: Promise<unknown> = Promise.resolve();

/** Reads the schema if that was a while ago: the graph changes, and it can take a while on a large one. */
export function readSchema(): Promise<unknown> {
  if (Date.now() - asked > 60_000) {
    asked = Date.now();
    reading = get('schema').then((s) => { schema = s; }, () => { /* what is loaded will do */ });
  }
  return reading;
}

/** The schema of the whole graph, if it was read. */
export const wholeSchema = () => schema;

function labelsOf(elements: Iterable<Element>): LabelInfo[] {
  const out = new Map<string, LabelInfo>();
  for (const { label, props } of elements) {
    let l = out.get(label);
    if (!l) out.set(label, l = { label, count: 0, seen: 0, props: [] });
    l.count++; l.seen++;
    for (const { key, value } of props) {
      let p = l.props.find((x) => x.key === key);
      if (!p) l.props.push(p = { key, on: 0, multi: false, types: {} });
      p.on++; p.types[value.t] = (p.types[value.t] ?? 0) + 1;
    }
  }
  return [...out.values()].sort((a, b) => b.count - a.count);
}

/** The labels, how they connect and their properties, as far as they are known now. */
export function knownSchema(): Schema {
  if (schema) return schema;
  const connections = new Map<string, Schema['connections'][number]>();
  for (const e of state.edges.values()) {
    const [from, to] = [state.vertices.get(e.from)?.label, state.vertices.get(e.to)?.label];
    if (from === undefined || to === undefined) continue;
    const id = JSON.stringify([from, e.label, to]);
    const c = connections.get(id) ?? { from, edge: e.label, to, count: 0 };
    c.count++;
    connections.set(id, c);
  }
  return { vertices: labelsOf(state.vertices.values()), edges: labelsOf(state.edges.values()), connections: [...connections.values()], sampled: true };
}

/** The labels of the edges at a vertex with this label, or at either end of such an edge, each with what is at the other end. */
export function edgesAt(from: Pick<From, 'kind' | 'label'> | null): Map<string, Set<string>> {
  const { connections } = knownSchema();
  const ends = new Set(!from ? [] : from.kind === 'V' ? [from.label] : connections.filter((c) => c.edge === from.label).flatMap((c) => [c.from, c.to]));
  const out = new Map<string, Set<string>>();
  for (const c of connections) {
    for (const [here, there] of [[c.from, c.to], [c.to, c.from]] as const) if (!ends.size || ends.has(here)) out.set(c.edge, (out.get(c.edge) ?? new Set()).add(there));
  }
  return out;
}
