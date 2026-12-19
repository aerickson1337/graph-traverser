/* The picture on the home page: a finite piece of the Rado graph. Its vertices
 * are the primes p = 4k + 1 from 5 to 281, and p ~ q when p is a square mod q.
 * By quadratic reciprocity that holds both ways. Over all such primes, this is
 * one of the known ways to build the Rado graph (Cameron, "The random graph"),
 * the countable graph that holds every countable graph inside it. It is drawn
 * as graph-traverser draws a graph. A tour selects one vertex after another, and
 * shows the extension property; pointing at a vertex takes over. With reduced
 * motion nothing moves on its own. Pages without data-rado are left alone.
 */
(() => {
  'use strict';

  const PRIMES = [5, 13, 17, 29, 37, 41, 53, 61, 73, 89, 97, 101, 109, 113, 137, 149,
    157, 173, 181, 193, 197, 229, 233, 241, 257, 269, 277, 281];
  // The app's label colours in its dark theme (web/src/model/look.ts), and its
  // five shapes in the order it hands them out.
  const COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
  const SHAPES = [
    ['circle', { r: 7 }],
    ['rect', { x: -6.5, y: -6.5, width: 13, height: 13, rx: 3 }],
    ['path', { d: 'M0 -8.5 8.5 0 0 8.5 -8.5 0Z' }],
    ['path', { d: 'M7.5 0 3.75 6.5 -3.75 6.5 -7.5 0 -3.75 -6.5 3.75 -6.5Z' }],
    ['path', { d: 'M0 -8.5 8 6.5 -8 6.5Z' }],
  ];
  const SVG = 'http://www.w3.org/2000/svg';
  const MID = 300;
  const RING = 214;
  const STEP = 4200; // ms that a step of the tour stays
  const QUIET = 9000; // ms that the tour waits after the reader points at something

  /** The smallest x > 0 with x² ≡ p (mod q), or 0 when p is no square mod q. */
  const root = (p, q) => {
    for (let x = 1; x < q; x++) if ((x * x) % q === p % q) return x;
    return 0;
  };

  const n = PRIMES.length;
  const joined = PRIMES.map((p) => PRIMES.map((q) => p !== q && root(p, q) > 0));
  const degree = joined.map((row) => row.filter(Boolean).length);

  /** A small seeded random generator (mulberry32), so the tour is the same each time. */
  const random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const el = (name, attrs, parent) => {
    const e = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (parent) parent.appendChild(e);
    return e;
  };

  /** Fills an element with text, where [text, class] pairs become spans. */
  const write = (target, parts) => {
    target.replaceChildren(...parts.map((part) => {
      if (typeof part === 'string') return document.createTextNode(part);
      const span = document.createElement('span');
      span.className = part[1];
      span.textContent = part[0];
      return span;
    }));
  };

  const at = (i, radius) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [MID + radius * Math.cos(a), MID + radius * Math.sin(a), a];
  };

  /** What the caption says about vertex i: how many it is joined to, and why. */
  const aboutVertex = (i) => {
    const p = PRIMES[i];
    const others = [...PRIMES.keys()].filter((j) => j !== i);
    const yes = others.find((j) => joined[i][j]);
    const no = others.find((j) => !joined[i][j]);
    const math = [];
    if (yes !== undefined) {
      const q = PRIMES[yes];
      const x = root(p, q);
      math.push(`${p} ~ ${q}: ${x}² = ${x * x} ≡ ${p} (mod ${q})`);
    }
    if (no !== undefined) math.push(`not ${PRIMES[no]}: no square is ${p} mod ${PRIMES[no]}`);
    return { line: [[String(p), 'gt-rado__b'], ` is joined to ${degree[i]} of the other ${n - 1} primes.`], math: [math.join('   ·   ')], yes };
  };

  /** One case of the extension property: sets U and V, and a vertex z joined to all of U and none of V. */
  const extension = (rand) => {
    for (let tries = 0; tries < 200; tries++) {
      const pick = new Set();
      while (pick.size < 3) pick.add(Math.floor(rand() * n));
      const [a, b, c] = [...pick];
      const zs = [...PRIMES.keys()].filter((z) => !pick.has(z) && joined[z][a] && joined[z][b] && !joined[z][c]);
      if (zs.length) return { u: [a, b], v: [c], z: zs[Math.floor(rand() * zs.length)] };
    }
    return null;
  };

  const aboutExtension = ({ u, v, z }) => {
    const P = (list) => list.map((i) => PRIMES[i]).join(', ');
    return {
      line: ['For any finite sets U and V, some vertex is joined to all of U and none of V. That is why every countable graph fits inside the Rado graph.'],
      math: [[`U = {${P(u)}}`, 'gt-rado__u'], '   ', [`V = {${P(v)}}`, 'gt-rado__v'], '   ', [String(PRIMES[z]), 'gt-rado__z'],
        ` is joined to ${u.map((i) => PRIMES[i]).join(' and ')}, not to ${P(v)}`],
    };
  };

  function draw(svg) {
    const defs = el('defs', {}, svg);
    const glow = el('radialGradient', { id: 'gt-rado-glow' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#ffb86b', 'stop-opacity': '0.16' }, glow);
    el('stop', { offset: '100%', 'stop-color': '#ffb86b', 'stop-opacity': '0' }, glow);
    el('circle', { cx: MID, cy: MID, r: RING + 40, fill: 'url(#gt-rado-glow)' }, svg);
    const edgeLayer = el('g', {}, svg);
    const ghost = el('line', { class: 'gt-rado__ghost' }, svg);
    const nodeLayer = el('g', {}, svg);
    const pos = PRIMES.map((_, i) => at(i, RING));
    const edges = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (!joined[i][j]) continue;
        const line = el('line', { x1: pos[i][0], y1: pos[i][1], x2: pos[j][0], y2: pos[j][1], pathLength: 1, class: 'gt-rado__edge' }, edgeLayer);
        line.style.setProperty('--gt-delay', `${(edges.length % 60) * 18 + i * 22}ms`);
        edges.push({ i, j, line });
      }
    }
    const nodes = PRIMES.map((p, i) => {
      const [x, y, a] = pos[i];
      const g = el('g', { class: 'gt-rado__node', transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})`, tabindex: 0, role: 'button', 'aria-label': `${p}, joined to ${degree[i]} other primes` }, nodeLayer);
      g.style.setProperty('--gt-delay', `${i * 35}ms`);
      el('circle', { r: 15, class: 'gt-rado__halo' }, g);
      const [tag, attrs] = SHAPES[i % SHAPES.length];
      el(tag, { ...attrs, fill: COLORS[i % COLORS.length], class: 'gt-rado__shape' }, g);
      el('circle', { r: 16, class: 'gt-rado__hit' }, g);
      const anchor = Math.abs(Math.cos(a)) < 0.3 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end';
      el('text', { x: (30 * Math.cos(a)).toFixed(1), y: (30 * Math.sin(a) + 4).toFixed(1), class: 'gt-rado__label', 'text-anchor': anchor }, g).textContent = String(p);
      return g;
    });
    return { pos, edges, nodes, ghost };
  }

  function init(host) {
    if (host.dataset.ready) return;
    host.dataset.ready = '1';
    const svg = host.querySelector('svg');
    const figure = host.closest('figure') || host;
    const lineOut = figure.querySelector('[data-rado-line]');
    const mathOut = figure.querySelector('[data-rado-math]');
    const pause = figure.querySelector('[data-rado-pause]');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { pos, edges, nodes, ghost } = draw(svg);

    const clear = () => { // what a selection or a case of the extension marked
      svg.classList.remove('has-sel', 'has-ext');
      for (const g of nodes) g.classList.remove('is-sel', 'is-nb', 'is-u', 'is-v', 'is-z');
      for (const e of edges) e.line.classList.remove('is-on', 'is-ext', 'is-why');
      ghost.classList.remove('is-on');
    };
    const say = ({ line, math }) => { write(lineOut, line); write(mathOut, math); };

    const selectVertex = (i) => {
      clear();
      svg.classList.add('has-sel');
      nodes[i].classList.add('is-sel');
      const about = aboutVertex(i);
      for (const e of edges.filter((x) => x.i === i || x.j === i)) {
        const other = e.i === i ? e.j : e.i;
        e.line.classList.add('is-on');
        if (other === about.yes) e.line.classList.add('is-why');
        nodes[other].classList.add('is-nb');
      }
      say(about);
    };

    const showExtension = (ext) => {
      clear();
      svg.classList.add('has-sel', 'has-ext');
      ext.u.forEach((a) => nodes[a].classList.add('is-u'));
      ext.v.forEach((c) => nodes[c].classList.add('is-v'));
      nodes[ext.z].classList.add('is-z');
      for (const e of edges) {
        const other = e.i === ext.z ? e.j : e.j === ext.z ? e.i : -1;
        if (ext.u.includes(other)) e.line.classList.add('is-on', 'is-ext');
      }
      const [[x1, y1], [x2, y2]] = [pos[ext.z], pos[ext.v[0]]];
      Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => ghost.setAttribute(k, String(v)));
      ghost.classList.add('is-on');
      say(aboutExtension(ext));
    };

    // The tour: three vertices, then a case of the extension property, and again.
    const rand = random(20260101);
    const order = [...PRIMES.keys()].sort(() => rand() - 0.5);
    let step = 0;
    const next = () => {
      const ext = step % 4 === 3 && extension(rand);
      if (ext) showExtension(ext);
      else selectVertex(order[step % n]);
      step++;
    };

    let paused = still;
    let timer = 0;
    let quietUntil = 0;
    let visible = true;
    const schedule = () => {
      clearTimeout(timer);
      if (paused || !visible) return;
      timer = setTimeout(() => {
        if (Date.now() >= quietUntil && !host.contains(document.activeElement)) next();
        schedule();
      }, STEP);
    };

    nodes.forEach((g, i) => {
      const take = () => { quietUntil = Date.now() + QUIET; selectVertex(i); };
      for (const type of ['pointerenter', 'focus', 'click']) g.addEventListener(type, take);
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') g.blur(); });
    });

    if (pause) {
      const label = () => { pause.textContent = paused ? 'Play the tour' : 'Pause the tour'; pause.setAttribute('aria-pressed', String(paused)); };
      pause.hidden = false;
      label();
      pause.addEventListener('click', () => {
        paused = !paused;
        label();
        if (!paused) next();
        schedule();
      });
    }

    const watch = (isVisible) => { visible = isVisible; schedule(); };
    if ('IntersectionObserver' in window) new IntersectionObserver((list) => watch(list.some((e) => e.isIntersecting))).observe(host);
    document.addEventListener('visibilitychange', () => watch(!document.hidden));

    if (!still) svg.classList.add('is-drawing');
    setTimeout(() => {
      svg.classList.remove('is-drawing');
      next();
      schedule();
    }, still ? 0 : 1900);
  }

  const start = () => document.querySelectorAll('[data-rado]').forEach(init);
  if (window.document$ && typeof window.document$.subscribe === 'function') window.document$.subscribe(start);
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
