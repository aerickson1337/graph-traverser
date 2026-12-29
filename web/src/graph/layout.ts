// What the page and the layout worker say to each other.
import type { Point } from '../model/types.ts';

export interface LayoutRequest {
  nodes: (Point & { id: string; w: number; h: number })[];
  edges: [string, string][];
  keep: boolean; // start from where they are
}

/** Above this many vertices and edges, a layout takes long enough to show a rough one first. */
export const LARGE = 1500;

/** Above this many, only the rough one is made: the good one would take too long. */
export const HUGE = 10000;

export interface LayoutAnswer {
  points: Map<string, Point>;
  rough: boolean; // a better one is still to come
  grown: number; // how many times as large it was made, to have vertices off the edges
}
