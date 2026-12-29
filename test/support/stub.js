// Serves the UI with an in-memory stand-in for the API. It answers in the same
// form as internal/server, but is only as clever as these tests need it to be.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const WEB = new URL('../../web/dist/', import.meta.url).pathname; // make web builds it
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:";

export const typed = (v) => ({ t: typeof v === 'number' ? 'int' : 'string', v: String(v) });
const props = (o) => Object.entries(o).map(([key, value]) => ({ key, value: typed(value) }));
export const vertex = (id, label, o = {}) => ({ id: typed(id), label, props: props(o) });
export const edge = (id, out, label, to, o = {}) => ({ id: typed(id), label, out: typed(out), in: typed(to), props: props(o) });
const key = (id) => `${id.t}:${id.v}`;

const tally = (list, keyOf) => [...list.reduce((m, x) => m.set(keyOf(x), [...(m.get(keyOf(x)) ?? []), x]), new Map())];

/** What internal/server's schema says: labels by count, with their properties and types, and how labels connect. */
function schemaOf({ vertices, edges }) {
  const labels = (list) => tally(list, (el) => el.label).map(([label, els]) => ({ label, count: els.length, seen: els.length,
    props: tally(els.flatMap((el) => el.props), (p) => p.key).map(([k, ps]) => ({ key: k, on: ps.length,
      types: Object.fromEntries(tally(ps, (p) => p.value.t).map(([t, n]) => [t, n.length])) })) }))
    .sort((a, b) => b.count - a.count);
  const labelOf = new Map(vertices.map((v) => [key(v.id), v.label]));
  const connections = tally(edges, (e) => `${labelOf.get(key(e.out))}\n${e.label}\n${labelOf.get(key(e.in))}`)
    .map(([k, es]) => { const [from, label, to] = k.split('\n'); return { from, edge: label, to, count: es.length }; });
  return { vertices: labels(vertices), edges: labels(edges), connections, sampled: false };
}

/** Answers each call of the API for a graph, without a server around it. */
export function standIn({ vertices, edges, limit = 2000, hits = 50, neighbors = 200, info = {} }) {
  const graph = { vertices: [...vertices], edges: [...edges] };
  const some = (ids, truncated = false) => {
    const want = new Set(ids.map(key));
    return { vertices: graph.vertices.filter((v) => want.has(key(v.id))), truncated, edgesCut: false,
      edges: graph.edges.filter((e) => want.has(key(e.out)) && want.has(key(e.in))) };
  };
  const matching = (text) => (el) => [el.label, el.id.v, ...el.props.flatMap((p) => [p.key, p.value.v])].some((s) => s.toLowerCase().includes(text.toLowerCase()));
  const fits = (el) => ({ key: name, op, value, anyCase }) => (name === 'label' ? el.label === value : name === 'id' ? el.id.v === value : el.props.some((p) => (anyCase ? p.key.toLowerCase() === name.toLowerCase() : p.key === name)
    && (op === ':=' ? p.value.v.toLowerCase() === value.toLowerCase() : p.value.v.toLowerCase().includes(value.toLowerCase()))));
  const add = (list) => (body) => {
    const made = { props: [], id: typed(9000 + graph.vertices.length + graph.edges.length), ...body };
    graph[list].push(made);
    return made;
  };
  /** The ids that a view gives: the info of a test says which, as a function of the graph and the range. */
  const views = info.views ?? [{ name: 'Whole graph', whole: true }];
  const own = new Map(); // views made in the browser, by id
  const viewed = ({ view = '', range = '' }) => {
    const v = view === '*' ? views[0] : own.get(view) ?? views.find((x) => x.name === view);
    return v && !v.whole ? v.gives(graph, range || v.ranges?.[0]) : null;
  };
  /** Takes in a view made in the browser. Of its start, this knows hasLabel() only. */
  const make = ({ name, start: [start] }) => {
    const label = /^g\.V\(\)\.hasLabel\('(\w+)'\)$/.exec(start)?.[1];
    if (!label) return { status: 422, error: `this view: ${start} makes no sense` };
    const id = `own:${start}`;
    own.set(id, { name, gives: (g) => g.vertices.filter((v) => v.label === label).map((v) => v.id) });
    return { id };
  };
  const api = {
    export: () => ({ vertices: graph.vertices, edges: graph.edges }),
    info: () => ({ connected: true, limit, neighbors, views, readOnly: false, import: true, generate: true, caption: { keys: ['name'], byLabel: {} }, transactions: false, url: 'ws://stand-in:8182/gremlin', version: 'test', hidden: [], colors: {}, console: 'groovy', source: 'g', ...info }),
    graph: (asked) => (viewed(asked) ? some(viewed(asked)) : some(graph.vertices.slice(0, limit).map((v) => v.id), graph.vertices.length > limit)),
    subgraph: ({ ids = [], expand, ...asked }) => {
      const around = expand ? [...new Map(graph.edges.filter((e) => [key(e.out), key(e.in)].includes(key(expand))).flatMap((e) => [e.out, e.in]).filter((id) => key(id) !== key(expand)).map((id) => [key(id), id])).values()] : [];
      const near = expand ? [expand, ...around.slice(0, neighbors)] : [];
      const truncated = around.length > neighbors;
      const base = viewed(asked);
      if (!base) return { ...some([...near, ...ids]), truncated };
      const all = some([...base, ...near, ...ids]);
      const its = new Set(base.map(key));
      return { ...all, truncated, vertices: [...all.vertices].sort((a, b) => its.has(key(b.id)) - its.has(key(a.id))), inView: base.length };
    },
    search: ({ text, terms = [] }) => {
      const wanted = (el) => matching(text)(el) && terms.every(fits(el));
      const found = graph.edges.filter(wanted).slice(0, hits);
      return { vertices: graph.vertices.filter(wanted).slice(0, hits), edges: found, ends: some(found.flatMap((e) => [e.out, e.in])).vertices };
    },
    schema: () => schemaOf(graph),
    view: make,
    // Vertices by label, their properties, or the values of one. No other query means anything here.
    console: ({ query }) => {
      const found = graph.vertices.filter((v) => query.includes(`'${v.label}'`));
      const values = /\.values\('(\w+)'\)/.exec(query)?.[1];
      if (values) {
        const items = [...new Map(found.flatMap((v) => v.props).filter((p) => p.key === values).map((p) => [key(p.value), p.value])).values()].slice(0, Number(/limit\((\d+)\)$/.exec(query)?.[1] ?? Infinity));
        return { items, total: items.length, truncated: false, millis: 1 };
      }
      const items = found.map((v) => (query.endsWith('.valueMap()') ? { t: 'map', v: v.props.map((p) => [typed(p.key), { t: 'list', v: [p.value] }]) } : { t: 'vertex', v }));
      return { items, total: items.length, truncated: false, millis: 1 };
    },
    'delete/preview': () => ({ edges: 0 }),
    vertex: add('vertices'),
    edge: add('edges'),
  };
  return { graph, own, api };
}

/** delay is called with each request's path and body, and says how many milliseconds to hold it up. */
export async function serve({ delay = () => 0, dress = (page) => page, ...options }) {
  const { graph, own, api } = standIn(options);
  const tag = (text) => `"${createHash('sha256').update(text).digest('hex').slice(0, 32)}"`;
  const read = async (file) => { const data = await readFile(join(WEB, file)); return file === 'index.html' ? dress(String(data)) : data; };
  const forgets = (view) => Boolean(view?.startsWith('own:')) && !own.has(view);
  // Like internal/server: the whole graph comes with an ETag, and a request with
  // the one it has and ?wait=seconds is held until the graph differs from it.
  async function watch(req, url) {
    const until = Date.now() + Number(url.searchParams.get('wait') ?? 0) * 1000;
    for (;;) {
      if (forgets(url.searchParams.get('view'))) return null;
      const text = JSON.stringify(api.graph(Object.fromEntries(url.searchParams)));
      if (tag(text) !== req.headers['if-none-match']) return text;
      if (Date.now() >= until || req.destroyed) return null;
      await new Promise((r) => { setTimeout(r, 100); });
    }
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname;
    const send = (status, type, body, more = {}) => { res.writeHead(status, { 'Content-Type': type, 'Content-Security-Policy': CSP, ...more }); res.end(body); };
    const forgotten = (view) => forgets(view) && (send(404, 'application/json', JSON.stringify({ error: 'there is no such view' })), true);
    if (path === '/api/graph') {
      if (forgotten(url.searchParams.get('view'))) return;
      await new Promise((r) => { setTimeout(r, delay('graph', {})); });
      const text = await watch(req, url);
      if (text === null) send(304, 'application/json', '');
      else send(200, 'application/json', text, { ETag: tag(text) });
      return;
    }
    if (path.startsWith('/api/')) {
      let text = '';
      for await (const chunk of req) text += chunk;
      const name = path.slice(5);
      const body = text ? JSON.parse(text) : {};
      if (forgotten(body.view)) return;
      const answer = api[name]?.(body); // as it was when asked, even if it is sent later
      const etag = name === 'subgraph' ? tag(JSON.stringify(answer)) : null;
      await new Promise((r) => { setTimeout(r, delay(name, body)); });
      if (etag && body.known === etag) { send(204, 'application/json', ''); return; }
      send(answer?.status ?? (answer ? 200 : 404), 'application/json', JSON.stringify(answer ?? { error: `the stand-in has no ${name}` }), etag ? { ETag: etag } : {});
      return;
    }
    const file = path === '/' ? 'index.html' : normalize(path).slice(1);
    try { send(200, TYPES[extname(file)] ?? 'text/plain', await read(file)); } catch { send(404, 'text/plain', 'not found'); }
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  return { graph, own, port: server.address().port, close: () => { server.closeAllConnections(); server.close(); } };
}
