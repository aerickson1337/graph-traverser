// Import and export.
import { state } from '../model/state.js';
import { refresh } from '../model/sync.js';
import { upload } from '../lib/api.js';
import { $, confirm, dialog, h, plural, toast } from '../lib/dom.js';
import { arrange } from '../graph/arrange.js';

export async function importFile() {
  const choice = await dialog((close) => {
    const file = h('input', { type: 'file', accept: '.json,.graphson,.ndjson', required: true });
    const replace = h('input', { type: 'checkbox' });
    const fresh = h('input', { type: 'checkbox' });
    return h('form', { onsubmit: (ev) => { ev.preventDefault(); close({ file: file.files[0], replace: replace.checked, fresh: fresh.checked }); } },
      h('h2', {}, 'Import a graph'),
      h('p', {}, 'Takes a GraphSON 3 file, from Export here or from TinkerPop’s own g.io().'),
      file,
      h('label', { class: 'check' }, replace, h('span', {}, 'Delete the current graph first', h('small', {}, `Removes everything that is in it now. Export it first if you may want it back.`))),
      h('label', { class: 'check' }, fresh, h('span', {}, 'Give everything new ids', h('small', {}, 'Needed if this graph does not accept the kind of ids in the file.'))),
      h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'primary' }, 'Import')));
  });
  if (!choice) return;
  if (await adding(`Importing ${choice.file.name}…`, 'Imported', () => upload(`import?replace=${choice.replace}&ids=${choice.fresh ? 'new' : 'keep'}`, choice.file))
    && choice.replace) state.drafts.clear();
}

/** Runs work that adds much to the graph, says how it went, and shows the result. */
export async function adding(text, done, work) {
  const note = h('div', { class: 'toast' }, text);
  $('#toasts').append(note);
  try {
    const n = await work();
    toast(`${done} ${plural(n.vertices, 'vertex', 'vertices')} and ${plural(n.edges, 'edge')}`);
    state.visible = null;
    await refresh({ quiet: true, full: true });
    arrange();
    return true;
  } catch (e) {
    toast(e.message, 'error');
    refresh({ quiet: true, full: true });
    return false;
  } finally { note.remove(); }
}

/** Downloads a file that the server makes. Fetched first, so an error shows up here and not as a broken download. */
export async function download(path) {
  const res = await fetch(`api/${path}`);
  if (!res.ok) throw Object.assign(new Error(), await res.json().then((body) => ({ message: body.error, body })));
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition'))?.[1] ?? 'graph.json';
  const url = URL.createObjectURL(await res.blob());
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function exportGraph() {
  try { await download('export'); } catch (e) {
    if (!e.body?.left) { toast(e.message, 'error'); return; }
    const question = `The file has no form for ${plural(e.body.count, 'value')} of types that the viewer cannot read, in ${e.body.left.join(', ')}. Export everything else?`;
    if (await confirm('Some values cannot be exported', question, 'Export without them')) await download('export?partial=true').catch((again) => toast(again.message, 'error'));
  }
}
