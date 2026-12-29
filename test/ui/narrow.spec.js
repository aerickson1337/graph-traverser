// Windows of any width: every control stays on the page, whole, and not under another one.
import { expect, people, ui } from '../support/ui.js';

/** The controls that someone cannot see or reach, and why. What scrolls into sight is fine. */
const unreachable = () => {
  const out = [];
  const { scrollWidth } = document.documentElement;
  if (scrollWidth > window.innerWidth + 1) out.push(`the page is ${scrollWidth} wide`);
  for (const el of document.querySelectorAll('button:not(.rail), input, select, textarea, a[href]')) {
    const r = el.getBoundingClientRect();
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || r.width < 2) continue;
    const beyond = (q) => ({ x: r.right > q.right + 1 || r.left < q.left - 1, y: r.bottom > q.bottom + 1 || r.top < q.top - 1 });
    let why = '';
    for (let p = el.parentElement; p && !why; p = p.parentElement) {
      const [style, past] = [getComputedStyle(p), beyond(p.getBoundingClientRect())];
      const is = (what) => (past.x && what.test(style.overflowX)) || (past.y && what.test(style.overflowY));
      if (is(/auto|scroll/)) why = 'scrolls';
      else if (is(/hidden|clip/)) why = 'is cut off';
    }
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!why && !at) why = 'is off the page';
    if (!why && !at.closest('#hits, .footer') && !el.contains(at) && !at.contains(el)) why = `is under ${at.id || at.className || at.tagName}`;
    if (why && why !== 'scrolls') out.push(`${[el.id, el.innerText.trim(), el.getAttribute('aria-label')].find(Boolean)} ${why}`);
  }
  return out;
};

const WIDTHS = [1440, 1200, 1024, 800, 600, 480, 390];

const PLACES = {
  'the graph': async () => {},
  'a selected vertex': (app) => app.choose('Ada'),
  'the labels': async (app) => { await app.page.setViewportSize({ width: 800, height: 760 }); await app.page.locator('#labels-toggle').click(); },
  'what a phone has behind a button': async (app) => { await app.page.setViewportSize({ width: 480, height: 760 }); await app.page.locator('#more').click(); },
  'the list of a search': async (app) => { await app.find('label:person'); await app.hits.getByRole('option').first().waitFor(); },
  'the console and the history': (app) => app.page.locator('#console-toggle').click(),
  'the table': (app) => app.view('table'),
  'the schema': (app) => app.view('schema'),
  'the views': (app) => app.view('views'),
  'an open view': (app) => app.page.locator('#open-view').selectOption({ label: 'People who joined lately, with their teams' }),
};

const VIEWS = [{ name: 'Whole graph', whole: true }, { name: 'People who joined lately, with their teams', about: 'Who is new.', start: ["g.V().hasLabel('person')"], time: 'joined', ranges: ['1d', '7d', '30d', '90d', '1y'], gives: (g) => g.vertices.slice(0, 3).map((v) => v.id) }];

const some = (place) => (place === 'an open view' ? { ...people(), info: { views: VIEWS } } : people());

for (const [place, go] of Object.entries(PLACES)) {
  ui(`every control can be reached at any width: ${place}`, some(place), async (app) => {
    await go(app);
    for (const width of WIDTHS) {
      await app.page.setViewportSize({ width, height: 760 });
      await expect.poll(() => app.page.evaluate(unreachable), `at ${width} pixels`).toEqual([]);
    }
  });
}
