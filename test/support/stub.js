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

/** delay is called with each request's path and body, and says how many milliseconds to hold it up. */
export async function serve({ vertices, edges, limit = 2000, delay = () => 0, info = {} }) {
  const graph = { vertices: [...vertices], edges: [...edges] };
  const some = (ids, truncated = false) => {
    const want = new Set(ids.map(key));
    return { vertices: graph.vertices.filter((v) => want.has(key(v.id))), truncated, edgesCut: false,
      edges: graph.edges.filter((e) => want.has(key(e.out)) && want.has(key(e.in))) };
  };
  const matching = (text) => (el) => [el.label, el.id.v, ...el.props.flatMap((p) => [p.key, p.value.v])].some((s) => s.toLowerCase().includes(text.toLowerCase()));
  const fits = (el) => ({ key: name, op, value, anyCase }) => el.props.some((p) => (anyCase ? p.key.toLowerCase() === name.toLowerCase() : p.key === name)
    && (op === ':=' ? p.value.v.toLowerCase() === value.toLowerCase() : p.value.v.toLowerCase().includes(value.toLowerCase())));
  const add = (list) => (body) => {
    const made = { props: [], id: typed(9000 + graph.vertices.length + graph.edges.length), ...body };
    graph[list].push(made);
    return made;
  };
  const api = {
    export: () => ({ vertices: graph.vertices, edges: graph.edges }),
    info: () => ({ connected: true, limit, neighbors: 200, readOnly: false, import: true, generate: true, caption: { keys: ['name'], byLabel: {} }, transactions: false, url: 'ws://stand-in:8182/gremlin', version: 'test', console: 'groovy', source: 'g', ...info }),
    graph: () => some(graph.vertices.slice(0, limit).map((v) => v.id), graph.vertices.length > limit),
    subgraph: ({ ids = [], expand }) => {
      const near = expand ? graph.edges.filter((e) => [key(e.out), key(e.in)].includes(key(expand))).flatMap((e) => [e.out, e.in]) : [];
      return some([...near, ...ids]);
    },
    search: ({ text, terms = [] }) => {
      const wanted = (el) => matching(text)(el) && terms.every(fits(el));
      const found = graph.edges.filter(wanted).slice(0, 50);
      return { vertices: graph.vertices.filter(wanted).slice(0, 50), edges: found, ends: some(found.flatMap((e) => [e.out, e.in])).vertices };
    },
    schema: () => schemaOf(graph),
    vertex: add('vertices'),
    edge: add('edges'),
  };
  const tag = (text) => `"${createHash('sha256').update(text).digest('hex').slice(0, 32)}"`;
  // Like internal/server: the whole graph comes with an ETag, and a request with
  // the one it has and ?wait=seconds is held until the graph differs from it.
  async function watch(req, url) {
    const until = Date.now() + Number(url.searchParams.get('wait') ?? 0) * 1000;
    for (;;) {
      const text = JSON.stringify(api.graph());
      if (tag(text) !== req.headers['if-none-match']) return text;
      if (Date.now() >= until || req.destroyed) return null;
      await new Promise((r) => { setTimeout(r, 100); });
    }
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname;
    const send = (status, type, body, more = {}) => { res.writeHead(status, { 'Content-Type': type, 'Content-Security-Policy': CSP, ...more }); res.end(body); };
    if (path === '/api/graph') {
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
      const answer = api[name]?.(body); // as it was when asked, even if it is sent later
      const etag = name === 'subgraph' ? tag(JSON.stringify(answer)) : null;
      await new Promise((r) => { setTimeout(r, delay(name, body)); });
      if (etag && body.known === etag) { send(204, 'application/json', ''); return; }
      send(answer ? 200 : 404, 'application/json', JSON.stringify(answer ?? { error: `the stand-in has no ${name}` }), etag ? { ETag: etag } : {});
      return;
    }
    const file = path === '/' ? 'index.html' : normalize(path).slice(1);
    try { send(200, TYPES[extname(file)] ?? 'text/plain', await readFile(join(WEB, file))); } catch { send(404, 'text/plain', 'not found'); }
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  return { graph, port: server.address().port, close: () => { server.closeAllConnections(); server.close(); } };
}
