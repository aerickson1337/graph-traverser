// Import and export.
import { take } from '../model/steps.ts';
import { inView, shows, state } from '../model/state.ts';
import { refresh } from '../model/sync.ts';
import { ApiError, upload } from '../lib/api.ts';
import { $, confirm, dialog, during, h, oops, plural, saveFile, toast } from '../lib/dom.ts';
import { arrange } from '../graph/arrange.ts';
import { countText } from '../panel/parts.ts';
import type * as api from '../api.gen.ts';

export async function importFile() {
  const choice = await dialog<{ file: File; replace: boolean; fresh: boolean }>((close) => {
    const file = h('input', { type: 'file', accept: '.json,.graphson,.ndjson,application/json', required: true });
    const replace = h('input', { type: 'checkbox' });
    const fresh = h('input', { type: 'checkbox' });
    return h('form', { onsubmit: (ev) => {
      ev.preventDefault();
      const chosen = file.files?.[0];
      if (chosen) close({ file: chosen, replace: replace.checked, fresh: fresh.checked });
    } },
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
export async function adding(text: string, done: string, work: () => Promise<api.Added>) {
  const note = h('div', { class: 'toast working', role: 'status' }, h('span', { class: 'spinner small', 'aria-hidden': 'true' }), text);
  $('#toasts').append(note);
  state.working = true;
  try {
    const n = await work();
    toast(`${done} ${plural(n.vertices, 'vertex', 'vertices')} and ${plural(n.edges, 'edge')}`);
    take({ how: 'all', what: [], keys: [], aside: 'ours' });
    await refresh({ quiet: true, full: true });
    void arrange();
    return true;
  } catch (e) {
    oops(e);
    await refresh({ quiet: true, full: !inView() }); // a view keeps what was added to it
    return false;
  } finally { state.working = false; note.remove(); }
}

/** Downloads a file that the server makes. Fetched first, so an error shows up here and not as a broken download. */
export const download = (path: string) => during('Preparing the file…', fetchFile(path));

async function fetchFile(path: string) {
  const res = await fetch(`api/${path}`);
  if (!res.ok) {
    const body = await res.json() as api.Failure;
    throw new ApiError(body.error, res.status, body);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'graph.json';
  saveFile(name, await res.blob());
}

export async function exportGraph() {
  const all = state.partial || state.edgesCut;
  const sure = await dialog<true>((close) => h('form', { onsubmit: (ev) => { ev.preventDefault(); close(true); } },
    h('h2', {}, 'Export the graph'),
    h('p', {}, 'Downloads ', all ? 'the whole graph, also what is not loaded here,' : `all ${countText(state.vertices.size, state.edges.size)}`, ' as a GraphSON 3 file. Import here, or TinkerPop’s own g.io(), reads it back.'),
    shows('schema') && h('p', { class: 'quiet' }, 'For the labels, properties and types alone, without any values, use Export schema in the Schema tab.'),
    h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'primary' }, 'Export'))));
  if (!sure) return;
  try { await download('export'); } catch (e) {
    const refused = e instanceof ApiError && e.body && 'left' in e.body ? e.body as api.ExportFailure : null;
    if (!refused) { oops(e); return; }
    const question = `The file has no form for ${plural(refused.count, 'value')} of these types, in ${refused.left.join(', ')}. Export everything else?`;
    if (await confirm('Some values cannot be exported', question, 'Export without them')) await download('export?partial=true').catch(oops);
  }
}
