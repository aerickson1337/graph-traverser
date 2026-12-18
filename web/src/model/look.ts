// The color, shape and caption that elements get.
import { element, isVertex, save, saved } from './state.ts';
import { show } from '../lib/value.ts';
import type { Shape } from '../lib/dom.ts';
import type { Key, Value } from './types.ts';

const COLORS = {
  light: ['#1f74d1', '#d4560f', '#008a72', '#b07a00', '#cf3f83', '#2a7d14', '#6a4ce2', '#cc2f30'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
} as const;

const SHAPES = ['ellipse', 'round-rectangle', 'diamond', 'hexagon', 'triangle'] as const satisfies Shape[];

// Labels keep their look for good: a label that comes or goes must not repaint the rest.
const labelOrder = saved<string[]>('labels', []);

export function styleOf(label: string): { color: string; shape: Shape } {
  let i = labelOrder.indexOf(label);
  if (i < 0) {
    i = labelOrder.push(label) - 1;
    save('labels', labelOrder);
  }
  const theme = document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light';
  return { color: COLORS[theme][i % COLORS[theme].length] ?? 'gray', shape: SHAPES[i % SHAPES.length] ?? 'ellipse' };
}

/**
 * The property to write under each vertex of a label, or '(label)' or '(id)'.
 * Missing means the first of NAMES it has, and else its label.
 */
export const captions = saved<Record<string, string>>('captions', {});

// Only keys that are a name in any graph: in a real one, key, code or email can
// be anything, and a label says more than a value picked at random.
const NAMES = ['name', 'title', 'display_name', 'displayName'];

const shortId = (id: Value) => { const s = show(id); return s.length > 12 ? `${s.slice(0, 8)}…` : s; };

export function caption(v: { id: Value; label: string; props: { key: string; value: Value }[] }) {
  const wanted = captions[v.label];
  if (wanted === '(id)') return shortId(v.id);
  if (wanted === '(label)') return v.label;
  for (const k of wanted ? [wanted] : NAMES) {
    const p = v.props.find((x) => x.key === k && x.value.v !== '');
    if (p) { const s = show(p.value); return s.length > 28 ? `${s.slice(0, 27)}…` : s; }
  }
  return wanted ? shortId(v.id) : v.label;
}

export function nameOf(key: Key): string {
  if (isVertex(key)) {
    const v = element(key);
    if (!v) return '(gone)';
    // In a list, a label alone does not say which one.
    const c = caption(v);
    return c === v.label ? `${v.label} ${shortId(v.id)}` : c;
  }
  const e = element(key);
  return e ? edgeTitle(nameOf(e.from), e.label, nameOf(e.to)) : '(gone)';
}

export const edgeTitle = (from: string, label: string, to: string) => `${from} –${label}→ ${to}`;
