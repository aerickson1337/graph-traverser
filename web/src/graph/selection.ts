// Applies selection state, focus fading and near-edge classes incrementally.
import { cy } from './engine.ts';

let selected = new Set<string>();
let faded = false;
let keepFaded = new Set<string>();
let nearEdges = new Set<string>();

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

/** Removes the focus fade, and forgets it (used when starting to draw an edge). */
export function clearFaded() {
  cy.elements().removeClass('faded');
  faded = false;
  keepFaded.clear();
}

export function applySelection(keys: readonly string[], { connecting, force = false }: { connecting: boolean; force?: boolean }) {
  const want = new Set(keys.filter((key) => cy.getElementById(key).nonempty()));
  const changed = !sameSet(want, selected);
  cy.batch(() => {
    applySelected(want);
    const { keep, near } = targets(want, connecting);
    applyNear(near);
    applyFaded(keep, force);
  });
  return { changed, selected: cy.$(':selected') };
}

function applySelected(want: Set<string>) {
  for (const id of selected) {
    if (!want.has(id)) {
      const el = cy.getElementById(id);
      if (el.nonempty() && el.selected()) el.unselect();
    }
  }
  for (const id of want) {
    const el = cy.getElementById(id);
    if (el.nonempty() && !el.selected()) el.select();
  }
  selected = want;
}

/** The elements that stay bright when one element is selected, and its near edges. */
function targets(want: Set<string>, connecting: boolean): { keep: Set<string> | null; near: Set<string> } {
  if (want.size !== 1 || connecting) return { keep: null, near: new Set() };
  const el = cy.$(':selected');
  if (el.empty()) return { keep: null, near: new Set() };
  const keep = new Set<string>();
  el.closedNeighborhood().forEach((n) => { keep.add(n.id()); });
  el.connectedNodes().forEach((n) => { keep.add(n.id()); });
  const near = new Set<string>();
  el.connectedEdges().forEach((n) => { near.add(n.id()); });
  return { keep, near };
}

function applyNear(next: Set<string>) {
  for (const id of nearEdges) {
    if (!next.has(id)) {
      const el = cy.getElementById(id);
      if (el.nonempty()) el.removeClass('near');
    }
  }
  for (const id of next) {
    if (!nearEdges.has(id)) {
      const el = cy.getElementById(id);
      if (el.nonempty()) el.addClass('near');
    }
  }
  nearEdges = next;
}

function applyFaded(keep: Set<string> | null, force: boolean) {
  if (keep === null) {
    if (!faded) return;
    cy.elements().removeClass('faded');
    faded = false;
    keepFaded.clear();
    return;
  }
  if (!faded || force) {
    cy.elements().removeClass('faded');
    cy.elements().forEach((el) => { if (!keep.has(el.id())) el.addClass('faded'); });
    faded = true;
    keepFaded = keep;
    return;
  }
  for (const id of keepFaded) {
    if (!keep.has(id)) {
      const el = cy.getElementById(id);
      if (el.nonempty()) el.addClass('faded');
    }
  }
  for (const id of keep) {
    if (!keepFaded.has(id)) {
      const el = cy.getElementById(id);
      if (el.nonempty()) el.removeClass('faded');
    }
  }
  keepFaded = keep;
}
