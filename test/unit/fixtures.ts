// Elements for tests. Names stand in for keys, so tests can say 'a' and not 'v:string:a'.
import type { Change, EKey, Edge, Element, Prop, VKey, Vertex } from '../../web/src/model/types.ts';
import type { Loaded } from '../../web/src/model/diff.ts';

const text = (v: string) => ({ t: 'string' as const, v });

export const vertex = (name: string, label = 'person', props: Prop[] = []): Vertex => ({ key: name as VKey, id: text(name), label, props });

export const edge = (name: string, from: string, to: string, label = 'knows'): Edge =>
  ({ key: name as EKey, id: text(name), label, out: text(from), in: text(to), from: from as VKey, to: to as VKey, props: [] });

const byKey = <E extends Element>(els: E[]) => new Map(els.map((el) => [el.key, el] as [E['key'], E]));

export const graph = (vertices: Vertex[], edges: Edge[] = []): Loaded => ({ vertices: byKey(vertices), edges: byKey(edges) });

export const prop = (key: string, t: string, v: string, more: Partial<Prop> = {}): Prop => ({ key, value: { t, v } as Prop['value'], ...more });

/** A change of a vertex, for the history, which only looks at the key and what happened. */
export const change = (name: string, what: Change['what'] = 'changed'): Change => {
  const el = vertex(name);
  return what === 'added' ? { key: el.key, what, label: el.label, after: el }
    : what === 'removed' ? { key: el.key, what, label: el.label, before: el }
      : { key: el.key, what, label: el.label, before: el, after: el };
};
