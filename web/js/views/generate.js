// Makes up test data for a schema.
import { get, post, upload } from '../lib/api.js';
import { dialog, h, plural } from '../lib/dom.js';
import { adding } from '../top/files.js';

const population = (s) => s.vertices.reduce((sum, l) => sum + Math.max(l.count, 1), 0);

/** How many edges come with so many vertices. internal/sample does the same sum. */
export const edgesFor = (s, vertices) => s.connections.reduce((sum, c) => sum + Math.max(1, Math.round((Math.max(c.count, 1) * vertices) / population(s))), 0);

/** The dialog. fromFile says that the graph is empty, and so has no schema of its own. */
export async function generate(fromFile) {
  let file = null; // the text of a schema file
  let schema = null;
  let turn = 0;
  const choice = await dialog((close) => {
    const vertices = h('input', { type: 'number', name: 'vertices', required: true, step: 1 });
    const seed = h('input', { type: 'number', name: 'seed', min: 0, step: 1, required: true, value: String(Math.floor(Math.random() * 10000)) });
    const mark = h('input', { type: 'checkbox', checked: true });
    const picker = h('input', { type: 'file', accept: '.json', 'aria-label': 'Schema file' });
    const about = h('p', { class: 'quiet', role: 'status' });
    const go = h('button', { class: 'primary', disabled: true }, 'Generate');
    const sums = () => {
      if (schema) about.textContent = `${plural(schema.vertices.length, 'vertex label')} and ${plural(schema.edges.length, 'edge label')}. This makes about ${plural(edgesFor(schema, Number(vertices.value)), 'edge')} too.`;
    };
    const use = async (reading) => {
      const mine = ++turn;
      [schema, go.disabled, about.className, about.textContent] = [null, true, 'quiet', 'Reading the schema…'];
      try {
        const found = await reading;
        if (mine !== turn) return;
        schema = found;
        Object.assign(vertices, { min: String(schema.vertices.length), max: '20000', value: String(Math.max(schema.vertices.length, Math.min(100, Math.max(50, population(schema))))) });
        go.disabled = false;
        sums();
      } catch (e) {
        if (mine === turn) [about.className, about.textContent] = ['error', e.message];
      }
    };
    const own = () => { file = null; use(get('schema')); };
    picker.onchange = async () => {
      if (!picker.files[0]) return;
      file = await picker.files[0].text();
      use(upload('schema/read', file));
    };
    vertices.oninput = sums;
    const source = h('select', { 'aria-label': 'Schema', onchange: (ev) => {
      picker.hidden = ev.target.value === 'own';
      if (picker.hidden) { picker.value = ''; own(); } else { turn++; [schema, go.disabled, about.textContent] = [null, true, 'Choose a file that Export schema made, or one written by hand.']; }
    } }, !fromFile && h('option', { value: 'own' }, 'The one this graph has'), h('option', { value: 'file' }, 'From a file'));
    picker.hidden = !fromFile;
    if (fromFile) about.textContent = 'Choose a file that Export schema made, or one written by hand.'; else own();
    return h('form', { onsubmit: (ev) => { ev.preventDefault(); close({ vertices: Number(vertices.value), seed: Number(seed.value), mark: mark.checked }); } },
      h('h2', {}, 'Generate test data'),
      h('p', {}, 'Makes up vertices and edges with the labels, properties, types and connections of a schema, in the same proportions. What is in the graph stays as it is.'),
      h('label', { class: 'field' }, 'Schema', source), picker, about,
      h('div', { class: 'pair' }, h('label', { class: 'field' }, 'Vertices', vertices), h('label', { class: 'field', title: 'The same seed gives the same data' }, 'Seed', seed)),
      h('label', { class: 'check' }, mark, h('span', {}, 'Mark everything with testData = true', h('small', {}, "Then g.V().has('testData', true).drop() removes it again."))),
      h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => close(null) }, 'Cancel'), go));
  });
  if (choice) await adding('Generating test data…', 'Added', () => post('generate', { ...choice, schema: file ? JSON.parse(file) : undefined }));
}
