// Compares two versions of the loaded elements. Nothing here touches the page.
import { same } from '../lib/value.js';

function compareMaps(before, after) {
  const changes = [];
  for (const [key, el] of after) {
    const old = before.get(key);
    if (!old) changes.push({ what: 'added', key, label: el.label });
    // An id can be used again, so the label and the ends count as well.
    else if (!same(old, el)) changes.push({ what: 'changed', key, label: el.label });
    else after.set(key, old); // same object, so views can tell that nothing moved
  }
  for (const [key, el] of before) if (!after.has(key)) changes.push({ what: 'removed', key, label: el.label });
  return changes;
}

/**
 * Lists what was added, changed and removed between two {vertices, edges}, each a
 * Map by key. Elements that stayed the same become the same objects in after.
 */
export function compare(before, after) {
  const vertices = compareMaps(before.vertices, after.vertices);
  const gone = new Set(vertices.filter((c) => c.what === 'removed').map((c) => c.key));
  const edges = compareMaps(before.edges, after.edges).filter((c) => {
    // Edges that went because their vertex did are not news of their own.
    const e = c.what === 'removed' && before.edges.get(c.key);
    return !e || !(gone.has(e.from) || gone.has(e.to));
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
