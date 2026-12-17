// The color, shape and caption that elements get.
import { element, isVertex, save, saved } from './state.js';
import { show } from '../lib/value.js';

const COLORS = {
  light: ['#1f74d1', '#d4560f', '#008a72', '#b07a00', '#cf3f83', '#2a7d14', '#6a4ce2', '#cc2f30'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};

const SHAPES = ['ellipse', 'round-rectangle', 'diamond', 'hexagon', 'triangle'];

// Labels keep their look for good: a label that comes or goes must not repaint the rest.
const labelOrder = saved('labels', []);

export function styleOf(label) {
  let i = labelOrder.indexOf(label);
  if (i < 0) {
    i = labelOrder.push(label) - 1;
    save('labels', labelOrder);
  }
  return { color: COLORS[document.documentElement.dataset.theme][i % 8], shape: SHAPES[i % 5] };
}

export const captions = saved('captions', {});

const NAMES = ['name', 'title', 'display_name', 'displayName', 'username', 'email', 'key', 'code', 'slug'];

const shortId = (id) => { const s = show(id); return s.length > 12 ? `${s.slice(0, 8)}…` : s; };

export function caption(v) {
  const wanted = captions[v.label];
  if (wanted === '(id)') return shortId(v.id);
  for (const k of wanted ? [wanted] : NAMES) {
    const p = v.props.find((x) => x.key === k && x.value.v !== '');
    if (p) { const s = show(p.value); return s.length > 28 ? `${s.slice(0, 27)}…` : s; }
  }
  return shortId(v.id);
}

export function nameOf(key) {
  const el = element(key);
  if (!el) return '(gone)';
  if (isVertex(key)) return caption(el);
  return edgeTitle(nameOf(el.from), el.label, nameOf(el.to));
}

export const edgeTitle = (from, label, to) => `${from} –${label}→ ${to}`;
