// Makes up test data for a schema.
import { get, post, upload } from '../lib/api.ts';
import { dialog, h, messageOf, plural } from '../lib/dom.ts';
import { adding } from '../top/files.ts';
import type { Schema } from '../api.gen.ts';

type Sizes = Pick<Schema, 'vertices' | 'connections'>;

const population = (s: Sizes) => s.vertices.reduce((sum, l) => sum + Math.max(l.count, 1), 0);

/** How many edges come with so many vertices. internal/sample does the same sum. */
export const edgesFor = (s: Sizes, vertices: number) => s.connections.reduce((sum, c) => sum + Math.max(1, Math.round((Math.max(c.count, 1) * vertices) / population(s))), 0);

/** The dialog. fromFile says that the graph is empty, and so has no schema of its own. */
export async function generate(fromFile: boolean) {
  let file: string | null = null; // the text of a schema file
  let schema: Schema | null = null;
  let turn = 0;
  const choice = await dialog<{ vertices: number; seed: number; mark: boolean }>((close) => {
    const vertices = h('input', { type: 'number', name: 'vertices', required: true, step: 1 });
    const seed = h('input', { type: 'number', name: 'seed', min: 0, step: 1, required: true, value: String(Math.floor(Math.random() * 10000)) });
    const mark = h('input', { type: 'checkbox', checked: true });
    // With a file type besides the extension, Firefox on Windows was slower less often to hand over the file.
    const picker = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Schema file' });
    const about = h('p', { class: 'quiet', role: 'status' });
    const go = h('button', { class: 'primary', disabled: true }, 'Generate');
    const sums = () => {
      if (schema) about.textContent = `${plural(schema.vertices.length, 'vertex label')} and ${plural(schema.edges.length, 'edge label')}. This makes about ${plural(edgesFor(schema, Number(vertices.value)), 'edge')} too.`;
    };
    const use = async (reading: Promise<Schema>) => {
      const mine = ++turn;
      [schema, go.disabled, about.className] = [null, true, 'quiet'];
      about.replaceChildren(h('span', { class: 'spinner small', 'aria-hidden': 'true' }), ' Reading the schema…');
      try {
        const found = await reading;
        if (mine !== turn) return;
        schema = found;
        Object.assign(vertices, { min: String(found.vertices.length), max: '20000', value: String(Math.max(found.vertices.length, Math.min(100, Math.max(50, population(found))))) });
        go.disabled = false;
        sums();
      } catch (e) {
        if (mine === turn) [about.className, about.textContent] = ['error', messageOf(e)];
      }
    };
    const own = () => { file = null; void use(get('schema')); };
    // A schema comes from the file picker, a file dropped on the dialog, or JSON pasted into it.
    const take = (text: string, from: string) => {
      file = text;
      source.value = 'file';
      zone.hidden = false;
      zone.dataset['from'] = from;
      void use(upload('schema/read', text));
    };
    picker.onchange = async () => {
      const chosen = picker.files?.[0];
      if (chosen) take(await chosen.text(), chosen.name);
    };
    vertices.oninput = sums;
    const ASK = 'A file that Export schema made, or one written by hand.';
    const source = h('select', { 'aria-label': 'Schema', onchange: (ev) => {
      zone.hidden = ev.currentTarget.value === 'own';
      if (zone.hidden) { picker.value = ''; own(); } else { turn++; [schema, go.disabled, about.textContent] = [null, true, ASK]; }
    } }, !fromFile && h('option', { value: 'own' }, 'The one this graph has'), h('option', { value: 'file' }, 'From a file'));
    const zone = h('div', { class: 'drop', tabIndex: 0, 'aria-label': 'Drop or paste a schema' }, h('span', {}, 'Drop a schema file here, or paste its JSON'), picker);
    zone.hidden = !fromFile;
    if (fromFile) about.textContent = ASK; else own();
    const form = h('form', { onsubmit: (ev) => { ev.preventDefault(); close({ vertices: Number(vertices.value), seed: Number(seed.value), mark: mark.checked }); } },
      h('h2', {}, 'Generate test data'),
      h('p', {}, 'Makes up vertices and edges with the labels, properties, types and connections of a schema, in the same proportions. What is in the graph stays as it is.'),
      h('label', { class: 'field' }, 'Schema', source), zone, about,
      h('div', { class: 'pair' }, h('label', { class: 'field' }, 'Vertices', vertices), h('label', { class: 'field', title: 'The same seed gives the same data' }, 'Seed', seed)),
      h('label', { class: 'check' }, mark, h('span', {}, 'Mark everything with testData = true', h('small', {}, "Then g.V().has('testData', true).drop() removes it again."))),
      h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => close(null) }, 'Cancel'), go));
    // The whole dialog takes a drop, so it need not land on the zone.
    form.addEventListener('dragover', (ev) => { if (ev.dataTransfer?.types.includes('Files')) { ev.preventDefault(); zone.classList.add('over'); zone.hidden = false; } });
    form.addEventListener('dragleave', (ev) => { if (!form.contains(ev.relatedTarget as Node | null)) zone.classList.remove('over'); });
    form.addEventListener('drop', (ev) => {
      const dropped = ev.dataTransfer?.files[0];
      zone.classList.remove('over');
      if (!dropped) return;
      ev.preventDefault();
      void dropped.text().then((text) => { take(text, dropped.name); });
    });
    form.addEventListener('paste', (ev) => {
      if ((ev.target as HTMLElement).matches('input:not([type=file]), textarea')) return; // a number typed in a field
      const text = ev.clipboardData?.getData('text') ?? '';
      if (!text.trim()) return;
      ev.preventDefault();
      take(text, 'pasted');
    });
    return form;
  });
  const text = file as string | null; // set in a handler, which TypeScript does not follow
  if (choice) await adding('Generating test data…', 'Added', () => post('generate', { ...choice, ...(text ? { schema: JSON.parse(text) as unknown } : {}) }));
}
