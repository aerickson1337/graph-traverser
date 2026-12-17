import { element, isVertex, state } from '../model/state.js';
import { dropElements } from '../model/sync.js';
import { nameOf } from '../model/look.js';
import { post } from '../lib/api.js';
import { confirm, plural, toast } from '../lib/dom.js';
import { countText } from './parts.js';

export async function remove(keys) {
  if (state.info.readOnly || !keys.length) return;
  const vertices = keys.filter(isVertex);
  const edges = keys.filter((k) => !isVertex(k));
  try {
    let extra = '';
    if (vertices.length) {
      const { edges: n } = await post('delete/preview', { vertices: vertices.map((k) => element(k).id) });
      extra = n ? ` ${plural(n, 'edge')} attached to ${vertices.length === 1 ? 'it' : 'them'} will go too.` : '';
    }
    const what = keys.length === 1 ? `“${nameOf(keys[0])}”` : countText(vertices.length, edges.length);
    if (!await confirm(`Delete ${what}?`, `This cannot be undone.${extra}`, 'Delete')) return;
    await post('delete', { vertices: vertices.map((k) => element(k)?.id).filter(Boolean), edges: edges.map((k) => element(k)?.id).filter(Boolean) });
    dropElements(keys);
    toast('Deleted');
  } catch (e) { toast(e.message, 'error'); }
}
