// Compares two versions of the loaded elements. Nothing here touches the page.
import { same, show } from '../lib/value.js';

function compareMaps(before, after) {
  const changes = [];
  for (const [key, el] of after) {
    const old = before.get(key);
    if (!old) changes.push({ what: 'added', key, label: el.label, after: el });
    // An id can be used again, so the label and the ends count as well.
    else if (!same(old, el)) changes.push({ what: 'changed', key, label: el.label, before: old, after: el });
    else after.set(key, old); // same object, so views can tell that nothing moved
  }
  for (const [key, el] of before) if (!after.has(key)) changes.push({ what: 'removed', key, label: el.label, before: el });
  return changes;
}

/**
 * Lists what was added, changed and removed between two {vertices, edges}, each a
 * Map by key. Elements that stayed the same become the same objects in after.
 */
export function compare(before, after) {
  const vertices = compareMaps(before.vertices, after.vertices);
  const gone = new Map(vertices.filter((c) => c.what === 'removed').map((c) => [c.key, c]));
  const edges = compareMaps(before.edges, after.edges).filter((c) => {
    if (c.what !== 'removed') return true;
    // Edges that went because their vertex did are not news of their own. The vertex counts them.
    const ends = [...new Set([c.before.from, c.before.to])].map((k) => gone.get(k)).filter(Boolean);
    for (const v of ends) v.edges = (v.edges ?? 0) + 1;
    return !ends.length;
  });
  return { vertices, edges };
}

/** The visible vertices, and those new ones that connect to them. */
export function joined(visible, before, after) {
  const out = new Set([...visible].filter((k) => after.vertices.has(k)));
  const isNew = (k) => after.vertices.has(k) && !before.vertices.has(k);
  for (const e of after.edges.values()) {
    if (isNew(e.from) && visible.has(e.to)) out.add(e.from);
    if (isNew(e.to) && visible.has(e.from)) out.add(e.to);
  }
  return out;
}

export const listed = (props, key) => props.filter((p) => p.key === key).map((p) => p.value);

/** The keys whose values differ between two lists of properties. */
export const differing = (a, b) => [...new Set([...a, ...b].map((p) => p.key))].filter((k) => !same(listed(a, k), listed(b, k)));

function propChange(key, before, after) {
  const [a, b] = [listed(before, key), listed(after, key)];
  const types = (values) => [...new Set(values.map((v) => v.t))].sort();
  const typed = !same(types(a), types(b)); // the same text can be another type
  const text = (values) => values.map((v) => (typed && a.length && b.length ? `${show(v)} (${v.t})` : show(v))).join(', ');
  if (!a.length) return `${key} added: ${text(b)}`;
  return b.length ? `${key}: ${text(a)} → ${text(b)}` : `${key} removed, was ${text(a)}`;
}

/** Says in words what a change did. */
export function describe({ what, before, after, edges }) {
  if (what === 'added') return 'added';
  if (what === 'removed') return edges ? `removed, with ${edges === 1 ? '1 edge' : `${edges} edges`}` : 'removed';
  const parts = differing(before.props, after.props).map((k) => propChange(k, before.props, after.props));
  if (before.label !== after.label) parts.unshift(`label: ${before.label} → ${after.label}`);
  if (before.from !== after.from || before.to !== after.to) parts.unshift('connects other vertices');
  if (parts.length) return parts.join('; ');
  const notes = (el) => el.props.map((p) => p.meta ?? []);
  return same(notes(before), notes(after)) ? 'written again, with the same values' : 'notes on its properties';
}
