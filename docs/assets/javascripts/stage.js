/* The home page's hero, in three steps. First the graph as the Gremlin Console
 * prints it. Then each vertex's name leaves its line and flies to where the
 * vertex is, and the graph draws itself. Then the real viewer fades in around
 * it, and its clip plays: another program writes, and the viewer shows it.
 *
 * The clip and its first frame's layout come from `make docs-shots`
 * (scripts/docs-shots/scenes/home.mjs writes hero.webm and hero.json). The
 * drawing uses the clip's own size as its viewBox, so a vertex lands where the
 * clip has it. Without script, or with reduced motion, the page shows the clip.
 *
 * A bar over the stage says what each step and each change is, with the times
 * of hero.json. At the end, a card says so. Also, on every page: a looping clip plays only while it is on screen.
 */
(() => {
  'use strict';

  const SVG = 'http://www.w3.org/2000/svg';
  const LINE = 42; // the console's line height, in the clip's pixels
  const TOP = 280; // under the caption bar, which takes three lines on a phone
  const STEPS = {
    1: ['What Gremlin prints', 'Your graph, as the Gremlin Console shows it: lines of ids and maps.'],
    2: ['What it means', 'The same six vertices and six edges, drawn.'],
    3: ['graph-traverser, live', 'Another program writes to this graph.'],
  };
  const LEFT = 44;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

  const el = (name, attrs, parent) => {
    const e = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (parent) parent.appendChild(e);
    return e;
  };

  /** A vertex as the viewer draws it: its shape, in its colour, centred on 0 0. */
  const shape = (node, parent) => {
    const r = node.size / 2;
    const attrs = { fill: node.color, class: 'gt-stage__shape' };
    if (node.shape === 'round-rectangle') return el('rect', { ...attrs, x: -r, y: -r, width: 2 * r, height: 2 * r, rx: r / 4 }, parent);
    if (node.shape === 'diamond') return el('path', { ...attrs, d: `M0 ${-r}L${r} 0 0 ${r}${-r} 0Z` }, parent);
    return el('circle', { ...attrs, r }, parent);
  };

  /** Draws the console's lines, and the graph still hidden. */
  function draw(svg, data) {
    svg.replaceChildren();
    const defs = el('defs', {}, svg);
    const grid = el('pattern', { id: 'gt-stage-grid', width: 80, height: 80, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M80 0H0V80', class: 'gt-stage__gridline' }, grid);
    el('rect', { width: data.width, height: data.height, class: 'gt-stage__canvas' }, svg);
    el('rect', { width: data.width, height: data.height, fill: 'url(#gt-stage-grid)' }, svg);

    const edges = el('g', { class: 'gt-stage__edges' }, svg);
    const at = Object.fromEntries(data.nodes.map((n) => [n.id, n]));
    for (const e of data.edges) {
      const [a, b] = [at[e.from], at[e.to]];
      if (a && b) el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, pathLength: 1, class: 'gt-stage__edge' }, edges);
    }
    const nodes = el('g', { class: 'gt-stage__nodes' }, svg);
    for (const n of data.nodes) shape(n, el('g', { transform: `translate(${n.x} ${n.y})` }, el('g', { class: 'gt-stage__node', 'data-id': n.id }, nodes)));

    const lines = el('g', { class: 'gt-stage__console' }, svg);
    const tokens = [];
    const rows = data.lines.map((line, i) => {
      const y = TOP + i * LINE;
      const row = el('text', { x: LEFT, y, class: `gt-stage__line${line.prompt ? ' gt-stage__line--prompt' : ''}` }, lines);
      if (line.token === undefined) {
        row.textContent = line.text;
        return { prompt: line.prompt, parts: [row] };
      }
      row.textContent = line.before;
      // The name is a text of its own, so it can leave its line.
      const x = LEFT + row.getComputedTextLength();
      const token = el('text', { x, y, class: 'gt-stage__token' }, svg);
      token.textContent = line.token;
      const after = el('text', { x: x + token.getComputedTextLength(), y, class: 'gt-stage__line' }, lines);
      after.textContent = line.after;
      tokens.push({ token, node: at[line.vertex] });
      return { parts: [row, token, after] };
    });
    return { rows, tokens };
  }

  function stage(figure) {
    if (figure.dataset.ready) return;
    figure.dataset.ready = '1';
    const video = figure.querySelector('video');
    const svg = figure.querySelector('svg');
    const dots = [...figure.querySelectorAll('[data-step]')];
    const caption = figure.querySelector('[data-stage-caption]');
    const end = figure.querySelector('[data-stage-end]');
    const pause = figure.querySelector('[data-stage-pause]');
    const say = (text) => { caption.querySelector('[data-step-text]').textContent = text; };
    let run = 0;
    let cues = [];

    const step = (n) => {
      dots.forEach((d) => d.classList.toggle('is-on', Number(d.dataset.step) <= n));
      caption.querySelector('[data-step-n]').textContent = String(n);
      caption.querySelector('[data-step-title]').textContent = STEPS[n][0];
      say(STEPS[n][1]);
    };
    const setPaused = (paused) => {
      if (paused) video.pause(); else void video.play().catch(() => {});
      pause.textContent = paused ? 'Play' : 'Pause';
      pause.setAttribute('aria-pressed', String(paused));
    };

    // The clip plays once, then the card at its end says that it is over.
    video.loop = false;
    video.addEventListener('timeupdate', () => {
      const cue = cues.find((c) => video.currentTime >= c.start && video.currentTime < c.end);
      if (cue && figure.classList.contains('is-live')) say(cue.text);
    });
    video.addEventListener('ended', () => {
      caption.hidden = true;
      end.hidden = false;
      pause.hidden = true;
    });

    async function play(data) {
      const me = ++run;
      const live = () => me === run;
      end.hidden = true;
      caption.hidden = false;
      pause.hidden = false;
      video.pause();
      video.currentTime = 0;
      figure.classList.remove('is-live', 'is-morph');
      figure.classList.add('is-intro');
      await document.fonts.ready; // the console's lines are measured
      const { rows, tokens } = draw(svg, data);
      step(1);
      // 1. The lines come in, as the console prints them, and stay to be read.
      for (const row of rows) for (const part of row.parts) part.style.opacity = '0';
      for (const row of rows) {
        await wait(row.prompt ? 420 : 90);
        if (!live()) return;
        for (const part of row.parts) part.style.opacity = '';
      }
      await wait(2800);
      if (!live()) return;
      // 2. The names fly to their vertices, and the graph draws itself.
      step(2);
      for (const t of tokens) {
        const box = t.token.getBBox();
        const [dx, dy] = [t.node.x - (box.x + box.width / 2), t.node.y + t.node.size / 2 + 14 - (box.y + box.height / 2)];
        t.token.style.transform = `translate(${dx}px, ${dy}px) scale(0.66)`;
      }
      figure.classList.add('is-morph');
      await wait(4000);
      if (!live()) return;
      // 3. The real viewer, live.
      step(3);
      figure.classList.add('is-live');
      setPaused(false);
    }

    fetch(figure.dataset.layout)
      .then((r) => r.json())
      .then((data) => {
        cues = data.cues ?? [];
        const again = () => { void play(data); };
        figure.querySelectorAll('[data-stage-replay], [data-stage-again]').forEach((b) => { b.hidden = false; b.addEventListener('click', again); });
        pause.addEventListener('click', () => setPaused(!video.paused));
        caption.hidden = false;
        if (still) {
          figure.classList.add('is-live');
          step(3);
          setPaused(true);
          return;
        }
        again();
      })
      .catch(() => { video.loop = true; figure.classList.add('is-live'); });
  }

  /** A looping clip plays only while it is on screen: kinder to phones and batteries. */
  function onScreenOnly(video) {
    if (video.dataset.watched || !('IntersectionObserver' in window)) return;
    video.dataset.watched = '1';
    new IntersectionObserver(([entry]) => {
      if (video.closest('.gt-stage') && (!video.closest('.is-live') || video.ended)) return;
      if (entry.isIntersecting && !still) void video.play().catch(() => {});
      else video.pause();
    }, { threshold: 0.25 }).observe(video);
  }

  const start = () => {
    document.querySelectorAll('[data-stage]').forEach(stage);
    document.querySelectorAll('video[loop]').forEach(onScreenOnly);
  };
  if (window.document$ && typeof window.document$.subscribe === 'function') window.document$.subscribe(start);
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
