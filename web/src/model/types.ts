// The shapes the page works with. The API's own are in api.gen.ts, made from the Go types.
import type * as api from '../api.gen.ts';

export type { Prop, Value } from '../api.gen.ts';

// Vertex and edge ids can be equal, so the page keys them by kind and id.
export type VKey = `v:${string}`;
export type EKey = `e:${string}`;
export type Key = VKey | EKey;

/** A vertex as the page keeps it. */
export interface Vertex extends api.Vertex {
  key: VKey;
}

/** An edge as the page keeps it, with the keys of its ends. */
export interface Edge extends api.Edge {
  key: EKey;
  from: VKey;
  to: VKey;
}

export type Element = Vertex | Edge;

export type Kind = 'vertex' | 'edge';

/** A place on the canvas. */
export interface Point {
  x: number;
  y: number;
}

/** What was seen to happen to one element. */
export type Change = {
  key: Key;
  label: string;
  name?: string; // how it was called then
  edges?: number; // of a removed vertex: how many went with it
} & (
  | { what: 'added'; after: Element; before?: undefined }
  | { what: 'changed'; before: Element; after: Element }
  | { what: 'removed'; before: Element; after?: undefined }
);

export type What = Change['what'];

/** The changes that one look at the graph found, or that one edit of ours made. */
export interface Batch {
  at: number;
  since: number | undefined; // set if they may have happened any time after this
  you: boolean;
  more: number; // changes left out, beyond the most that are kept
  changes: Change[];
}

/** A time nobody saw. */
export interface Gap {
  from: number;
  to: number;
  why: string;
}

export interface Entry {
  batch: Batch;
  change: Change;
}

/** One property in a form, as it is being edited. */
export interface Row {
  id?: api.Value | undefined;
  key: string;
  type: string;
  text: string;
  orig?: api.Value | undefined; // the value it had
  meta?: api.Prop[] | undefined;
  isNew?: boolean;
  untouched?: boolean; // a suggested property that was left alone
  error?: string | null;
}

/** Unsaved edits of an element. */
export interface Draft {
  base: api.Prop[]; // the properties when editing started
  rows: Row[];
  name: string;
}

export type View = 'graph' | 'table' | 'schema' | 'views';

export interface Prefs {
  autoArrange: boolean;
  hideUnconnected: boolean;
  arrangement: 'spread' | 'rings';
  labels: 'auto' | 'all' | 'none';
}
