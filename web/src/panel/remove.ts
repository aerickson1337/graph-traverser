// Deleting what is selected, after asking.
import { element, isVertex, state } from '../model/state.ts';
import { dropElements, own } from '../model/sync.ts';
import { nameOf } from '../model/look.ts';
import { post } from '../lib/api.ts';
import { confirm, during, oops, plural, toast } from '../lib/dom.ts';
import { countText } from './parts.ts';
import type { Key } from '../model/types.ts';

const idsOf = (keys: Key[]) => keys.flatMap((k) => element(k)?.id ?? []);

export async function remove(keys: Key[]) {
  if (state.info.readOnly || !keys.length) return;
  const vertices = keys.filter(isVertex);
  const edges = keys.filter((k) => !isVertex(k));
  try {
    let extra = '';
    if (vertices.length) {
      const { edges: n } = await during('Counting the edges that go with it…', post('delete/preview', { vertices: idsOf(vertices) }));
      extra = n ? ` ${plural(n, 'edge')} attached to ${vertices.length === 1 ? 'it' : 'them'} will go too.` : '';
    }
    const what = keys.length === 1 ? `“${nameOf(keys[0] as Key)}”` : countText(vertices.length, edges.length);
    if (!await confirm(`Delete ${what}?`, `This cannot be undone.${extra}`, 'Delete')) return;
    await during('Deleting…', own(async () => { await post('delete', { vertices: idsOf(vertices), edges: idsOf(edges) }); dropElements(keys); }));
    toast('Deleted');
  } catch (e) { oops(e); }
}
