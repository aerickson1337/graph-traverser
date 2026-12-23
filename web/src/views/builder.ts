// The view builder of the Views tab: makes a view of one's own by choosing from what
// the graph has. What the lists cannot say can be written as Gremlin.
import { labelIn, nameFor, oneLine, readStart, readWalk, startText, walkText, type From } from '../model/build.ts';
import { edgesAt, knownSchema, readSchema, wholeSchema } from '../model/known.ts';
import { keepView } from '../model/open.ts';
import { state } from '../model/state.ts';
import { timesIn, type Time } from '../model/times.ts';
import { h, messageOf, type Child } from '../lib/dom.ts';
import { chooseValue, edgeChoice, fillRow, later, lengths, option, peek, previewOf, timeHint, timeOption, wait } from './controls.ts';
import type { LabelInfo, View } from '../api.gen.ts';

const PLAIN = new Set(['string', 'bool', 'int', 'long', 'double', 'float', 'short', 'byte', 'bigdecimal', 'biginteger']);

interface Draft { name: string; about?: string; start: string; edges: string; time: string; ranges: string[] }

let draft: Draft;
let was: string | undefined; // its name so far, if it is kept already
let named = false; // whether someone gave it its name
let asText = { start: false, edges: false, time: false }; // which parts are written instead of chosen
let needs = ''; // the property after where, while it has no value
let original = ''; // the draft as it was, to know whether it changed
let seen = ''; // the draft that the preview is of
let reading = false; // the labels of the whole graph
let asks = 0;
let times: Time[] | null = null; // null while they are looked for

const section = (label: string) => h('div', { class: 'row', role: 'group', 'aria-label': label });
const parts = { start: section('Start from'), edges: section('Edges'), time: section('Time'), ranges: section('How far back'), name: section('Name of the view') };
const wrong = h('p', { class: 'error', role: 'alert', hidden: true });
const save = h('button', { class: 'primary' }, 'Save and open');
const gives = h('div', { class: 'gives', role: 'status' });

const say = (text: string) => { wrong.textContent = text; wrong.hidden = !text; };
const starts = () => draft.start.split('\n').map((s) => s.trim()).filter(Boolean);
/** What it starts from, as far as the lists or a guess can tell. */
const from = (): From | null => readStart(draft.start) ?? labelIn(draft.start);

const asOne = () => JSON.stringify(draft);

/** Takes the preview away once it is of something else. */
const stale = () => { if (seen && seen !== asOne()) { seen = ''; gives.replaceChildren(); } };

/** Whether something was changed since it was kept, or begun. */
export const changed = () => original !== '' && original !== asOne();

const fill = (...row: Parameters<typeof fillRow>) => { fillRow(...row); stale(); };

/** Turns a part from lists to Gremlin and back, as long as the lists can say the same. */
const turn = (part: 'start' | 'edges', readable: boolean, redraw: () => void) => (!asText[part] || readable)
  && h('button', { type: 'button', class: 'link turn', 'data-key': 'turn', onclick: () => { asText[part] = !asText[part]; redraw(); } }, asText[part] ? 'Choose from lists' : 'Edit as Gremlin');

function rename() {
  if (named) return;
  draft.name = nameFor(from(), Boolean(draft.time), state.mine.map((v) => v.name));
  const box = parts.name.querySelector('input');
  if (box) box.value = draft.name;
}

const startTyped = later(() => void startChanged(), 400);

function drawStart() {
  const its = readStart(draft.start);
  if (asText.start || !its) {
    asText.start = true;
    const box = h('textarea', { class: 'code', rows: 2, spellcheck: 'false', 'data-key': 'text', 'aria-label': 'Start from, in Gremlin', placeholder: "g.V().hasLabel('order')",
      // While one types and not after, since that is when one goes for a button, which would move away.
      oninput: () => { draft.start = box.value; rename(); startTyped(); } });
    box.value = draft.start;
    fill(parts.start, 'Start from', turn('start', its !== null, drawStart), box, h('small', {}, 'Traversals of vertices or edges, one per line.'));
    return;
  }
  const schema = knownSchema();
  const listed = (kind: 'V' | 'E', labels: LabelInfo[]) => labels.map((l) => option(kind + l.label, wholeSchema() ? `${l.label} (${l.count.toLocaleString('en')})` : l.label, kind === its.kind && l.label === its.label));
  const info = (its.kind === 'V' ? schema.vertices : schema.edges).find((l) => l.label === its.label);
  const keys = (info?.props ?? []).filter((p) => Object.keys(p.types).some((t) => PLAIN.has(t))).map((p) => p.key);
  const where = its.key ?? needs;
  if (where && !keys.includes(where)) keys.unshift(where);
  const label = h('select', { 'data-key': 'label', 'aria-label': 'Label', onchange: () => {
    draft = { ...draft, start: startText({ kind: label.value.startsWith('E') ? 'E' : 'V', label: label.value.slice(1) }), edges: 'both()', time: '' };
    asText.edges = asText.time = false;
    needs = '';
    drawStart();
    void startChanged();
  } }, !info && option(its.kind + its.label, its.label, true),
  schema.vertices.length > 0 && h('optgroup', { label: 'Vertices' }, listed('V', schema.vertices)), schema.edges.length > 0 && h('optgroup', { label: 'Edges' }, listed('E', schema.edges)));
  const key = h('select', { 'data-key': 'key', 'aria-label': 'Only where', onchange: () => {
    draft.start = startText({ kind: its.kind, label: its.label });
    needs = key.value;
    drawStart();
    rename();
  } }, option('', 'all of them', !where), keys.map((k) => option(k, k, k === where)));
  fill(parts.start, 'Start from', turn('start', true, drawStart), label, h('span', { class: 'quiet' }, 'where'), key, h('span', { class: 'value' }), reading && wait('Reading all labels…'));
  const place = parts.start.querySelector('.value');
  if (where && place) {
    void chooseValue(place, its, where, info, (value) => {
      needs = value === '' ? where : '';
      draft.start = startText({ kind: its.kind, label: its.label, key: where, value: value ?? '' });
      rename();
      stale();
    });
  }
}

/** Brings the rest in line with another start: which edges there are, and which properties say when. */
async function startChanged() {
  times = null;
  drawTime();
  const [first] = starts();
  const its = readStart(draft.start);
  const query = its ? startText({ kind: its.kind, label: its.label }) : first ?? '';
  const found = /^g\.[VE]\([^;]*$/.test(query) ? timesIn(await peek(`${query.slice(2)}.limit(50).valueMap()`)) : [];
  if (first !== starts()[0]) return; // it changed meanwhile
  times = found;
  drawEdges();
  drawTime();
  rename();
}

function drawEdges() {
  const walk = readWalk(draft.edges);
  if (asText.edges || walk === null) {
    asText.edges = true;
    const box = h('input', { class: 'code', spellcheck: 'false', 'data-key': 'text', 'aria-label': 'Edges, in Gremlin', placeholder: "out('placed')", value: draft.edges, oninput: () => { draft.edges = box.value; } });
    fill(parts.edges, 'Edges', turn('edges', true, () => { if (readWalk(draft.edges) === null) draft.edges = 'both()'; drawEdges(); }), box,
      h('small', {}, 'A traversal from each vertex: both() for all edges, out(\'placed\') for one label and direction. Empty for none.'));
    return;
  }
  const labels = edgesAt(from());
  fill(parts.edges, 'Edges', turn('edges', true, drawEdges), edgeChoice(walk, labels, (next) => { draft.edges = walkText(next); drawEdges(); }),
    !labels.size && reading && wait('Reading which edges there are…'), h('small', {}, 'What is at the other end of these edges comes along.'));
}

/* When it was, and how far back to look. */

function drawTime() {
  const setTime = (key: string) => {
    draft.time = key;
    if (key && !draft.ranges.length) draft.ranges = ['1d', '7d', '30d'];
    rename();
    drawRanges();
  };
  const other = h('input', { class: 'code', 'data-key': 'other', spellcheck: 'false', 'aria-label': 'Name of the property', placeholder: 'createdAt', value: draft.time, oninput: () => { setTime(other.value.trim()); } });
  const choice = h('select', { 'data-key': 'time', 'aria-label': 'Property that says when', onchange: () => {
    asText.time = choice.value === '\n';
    setTime(asText.time ? '' : choice.value);
    drawTime();
    if (asText.time) parts.time.querySelector('input')?.focus();
  } }, option('', 'Any time', !draft.time && !asText.time),
  draft.time && !asText.time && !times?.some((t) => t.key === draft.time) && option(draft.time, draft.time, true),
  (times ?? []).map((t) => timeOption(t, t.key === draft.time && !asText.time)),
  option('\n', 'Another property…', asText.time));
  fill(parts.time, 'Time', null, choice, asText.time && other, times ? h('small', {}, timeHint(times, draft.time, asText.time, from()?.label)) : wait('Looking for properties that say when…'));
  drawRanges();
}

function drawRanges() {
  const timed = Boolean(draft.time) || asText.time;
  parts.ranges.hidden = !timed;
  if (!timed) return;
  fill(parts.ranges, 'How far back', null, lengths(draft.ranges, (next) => { draft.ranges = next; drawRanges(); }));
}

/* Its name, and the whole. */

function drawName() {
  const box = h('input', { 'data-key': 'name', required: true, maxlength: '60', 'aria-label': 'Name', placeholder: 'Recent orders', value: draft.name, oninput: () => { draft.name = box.value; named = box.value !== ''; } });
  fill(parts.name, 'Name', null, box);
}

/** The view as it is now, or null after saying what is missing. */
function made(): View | null {
  const start = starts();
  const { about, edges, time, ranges } = draft;
  const missing = needs ? `Choose a value for ${needs}.`
    : !start.length ? 'Say what it starts from.'
      : time && !ranges.length ? 'Choose how far back one can look.'
        : time && start.some((s) => /\.limit\(/.test(s)) ? 'limit() picks before the time is looked at, so leave it out to get the newest.' : '';
  say(missing);
  return missing ? null : { name: draft.name.trim(), ...(about && { about }), start, ...(edges.trim() && { edges: edges.trim() }), ...(time && { time, ranges }) };
}

async function preview() {
  const v = made();
  if (!v) return;
  const its = seen = asOne();
  gives.replaceChildren(wait('Reading what this gives…'));
  let text: Child[] = [];
  try { text = await previewOf(v); } catch (e) { if (seen === its) say(messageOf(e)); }
  if (seen === its) gives.replaceChildren(...h('div', {}, text).childNodes);
}

async function keep(kept: (name: string) => void) {
  const v = made();
  if (!v) return;
  if (v.name !== was && state.mine.some((x) => x.name === v.name)) { say(`There is a view called ${v.name} already.`); return; }
  save.disabled = true;
  save.textContent = 'Opening…';
  const problem = await keepView(v, was, () => {
    was = v.name;
    named = true;
    original = asOne();
    kept(v.name);
  });
  save.disabled = false;
  save.textContent = 'Save and open';
  if (problem) say(problem);
}

function drawAll() { drawName(); drawStart(); drawEdges(); drawTime(); }

/** Starts with this view, kept as called if it is, or with a new one, perhaps from a query. */
export async function build(v?: View, called?: string, query = '') {
  const ask = ++asks;
  // The labels of the whole graph are better to choose from than those of what is loaded, but not worth a long wait.
  parts.start.replaceChildren(h('span', { class: 'what' }, 'Start from'), h('div', { class: 'how' }, wait('Reading the labels…')));
  for (const row of [parts.name, parts.edges, parts.time, parts.ranges]) row.hidden = true;
  original = '';
  const all = readSchema();
  reading = true;
  void all.then(() => { reading = false; });
  await Promise.race([all, new Promise((done) => { setTimeout(done, 1500); })]);
  if (ask !== asks) return; // it was asked for something else meanwhile
  for (const row of [parts.name, parts.edges, parts.time]) row.hidden = false;
  const [most] = knownSchema().vertices;
  const start = v ? (v.start ?? []).join('\n') : oneLine(query) || (most ? startText({ kind: 'V', label: most.label }) : '');
  draft = { name: v?.name ?? '', ...(v?.about && { about: v.about }), start, edges: v ? v.edges ?? '' : 'both()', time: v?.time ?? '', ranges: v?.ranges ?? [] };
  was = called;
  named = Boolean(v);
  asText = { start: false, edges: false, time: false };
  times = null;
  needs = seen = '';
  gives.replaceChildren();
  say('');
  rename();
  drawAll();
  original = asOne();
  void startChanged();
  void all.then(() => {
    const waits = parts.start.querySelector('.how > .wait');
    if (ask !== asks || !waits) return;
    if (parts.start.contains(document.activeElement)) waits.remove(); else drawStart(); // not under someone's hands
    drawEdges();
  });
}

/** The form. It tells kept the name once the view is saved, before it opens. */
export const builder = (kept: (name: string) => void) => h('form', { id: 'builder', oninput: () => { say(''); stale(); }, onsubmit: (ev) => { ev.preventDefault(); return keep(kept); } },
  parts.name, parts.start, parts.edges, parts.time, parts.ranges,
  h('div', { class: 'foot' }, wrong, save, h('button', { type: 'button', title: 'Reads what this gives, without saving it', onclick: preview }, 'Preview'), gives));
