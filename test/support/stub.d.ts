// What the unit tests use of stub.js.
import type { Edge, Info, Value, Vertex, View } from '../../web/src/api.gen.ts';

export interface Graph { vertices: Vertex[]; edges: Edge[] }
export interface Stub extends Graph { limit?: number; hits?: number; neighbors?: number; info?: Partial<Omit<Info, 'views'>> & { views?: (View & { gives?: (graph: Graph, range?: string) => Value[] })[] } }
export function vertex(id: string | number, label: string, props?: Record<string, string | number>): Vertex;
export function edge(id: string | number, out: string | number, label: string, to: string | number, props?: Record<string, string | number>): Edge;
export function standIn(graph: Stub): { graph: Graph; api: Record<string, (body: object) => { status?: number } | undefined> };
