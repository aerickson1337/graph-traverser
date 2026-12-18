// What the page and the layout worker say to each other.
import type { Point } from '../model/types.ts';

export interface LayoutRequest {
  nodes: (Point & { id: string; w: number; h: number })[];
  edges: [string, string][];
  keep: boolean; // start from where they are
}

export interface LayoutAnswer {
  points: Map<string, Point>;
}
