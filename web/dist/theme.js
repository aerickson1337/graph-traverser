// Runs before the first paint, so the page does not flash in the wrong theme, or with more than it will show.
document.documentElement.dataset.theme = document.documentElement.dataset.only || localStorage.getItem('gt.theme')
  || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
if (new URLSearchParams(location.search).get('show') === 'canvas') document.documentElement.classList.add('canvas-only');
