// The pane beside the map: every label at a glance, or all that is known about one.
import { shows, state } from '../model/state.ts';
import { styleOf } from '../model/look.ts';
import { h, oops, plural, swatch } from '../lib/dom.ts';
import { download } from '../top/files.ts';
import { generate } from './generate.ts';
import type { Chosen } from './schema-map.ts';
import type { Connection, LabelInfo, PropInfo, Schema } from '../api.gen.ts';

type Choose = (kind?: Chosen['kind'], label?: string) => void;

const mark = (kind: Chosen['kind'], label: string) => (kind === 'v' ? swatch(styleOf(label)) : h('span', { class: 'wire' }));
const count = (n: number) => h('span', { class: 'n' }, n.toLocaleString('en'));
const mixed = (l: LabelInfo) => l.props.some((p) => Object.keys(p.types).length > 1);
const MIXED = 'The same property is stored with more than one type';

/** The buttons above the labels of a graph that has some. */
export const tools = () => h('div', { class: 'schema-tools' },
  h('button', { title: 'Download the labels, properties and types, without any values', onclick: () => download('export/schema').catch(oops) }, 'Export schema'),
  state.info.generate && h('button', { title: 'Fill the graph with made-up elements that fit a schema', onclick: () => generate(false) }, 'Generate test data…'));

function propRow(p: PropInfo, seen: number) {
  const types = Object.entries(p.types).sort((a, b) => b[1] - a[1]);
  const several = types.length > 1;
  return h('tr', {}, h('td', {}, p.key),
    h('td', {}, types.map(([t, n]) => (several ? `${t} (${n})` : t)).join(', '), p.uuids === p.types['string'] && p.uuids ? ' (UUIDs)' : '', p.multi && ' (several values)',
      several && h('span', { class: 'warn', title: MIXED }, ' ⚠ mixed types')),
    h('td', { class: 'quiet' }, p.on === seen ? 'on all' : `on ${p.on} of ${seen}`));
}

const connection = (c: Connection) => h('tr', {},
  h('td', {}, swatch(styleOf(c.from)), c.from), h('td', { class: 'quiet' }, `${c.edge} →`), h('td', {}, swatch(styleOf(c.to)), c.to), h('td', { class: 'num' }, c.count.toLocaleString('en')));

const connections = (list: Connection[]) => (list.length
  ? h('table', { class: 'connections' }, h('tbody', {}, list.map(connection)))
  : h('p', { class: 'quiet' }, 'None.'));

const labelRow = (kind: Chosen['kind'], choose: Choose) => (l: LabelInfo) => h('li', {},
  h('button', { class: 'label', onclick: () => choose(kind, l.label), title: `What is known about ${l.label}` },
    mark(kind, l.label), h('span', { class: 'name' }, l.label),
    mixed(l) && h('span', { class: 'warn', title: MIXED }, '⚠'), count(l.count)));

/** Every label, and how they connect. */
export const overview = (s: Schema, choose: Choose) => [
  h('h3', {}, plural(s.vertices.length, 'vertex label')),
  h('ul', { class: 'labels' }, s.vertices.map(labelRow('v', choose))),
  h('h3', {}, plural(s.edges.length, 'edge label')),
  h('ul', { class: 'labels' }, s.edges.map(labelRow('e', choose))),
  h('h3', {}, 'Connections'),
  connections(s.connections)];

/** One label: its properties, and what it connects. */
export function details(s: Schema, { kind, label }: Chosen, { choose, table }: { choose: Choose; table: (kind: Chosen['kind'], label: string) => void }) {
  const l = (kind === 'v' ? s.vertices : s.edges).find((x) => x.label === label);
  if (!l) return [];
  const mine = s.connections.filter((c) => (kind === 'v' ? c.from === label || c.to === label : c.edge === label));
  return [
    h('button', { class: 'link back', onclick: () => choose() }, '‹ All labels'),
    h('h2', { class: 'schema-title' }, mark(kind, label), h('span', {}, label), count(l.count)),
    h('p', { class: 'quiet' }, kind === 'v' ? 'Vertex label' : 'Edge label',
      shows('table') && h('button', { class: 'open', onclick: () => table(kind, label) }, 'Open in table')),
    h('h3', {}, 'Properties'),
    l.props.length ? h('table', { class: 'props' }, h('tbody', {}, l.props.map((p) => propRow(p, l.seen)))) : h('p', { class: 'quiet' }, 'No properties.'),
    h('h3', {}, kind === 'v' ? 'Edges in and out' : 'Between'),
    connections(mine)];
}
