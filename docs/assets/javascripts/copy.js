/* The button that copies the commands to install and run it, in the home page's hero. */
(() => {
  'use strict';

  /** Copies the commands next to a button. The clipboard API is only there over https and on localhost. */
  function copies(button) {
    if (button.dataset.ready) return;
    button.dataset.ready = '1';
    button.hidden = false;
    const text = button.parentElement.querySelector('[data-copy-text]');
    const copy = async () => {
      if (navigator.clipboard) { await navigator.clipboard.writeText(text.textContent); return true; }
      window.getSelection().selectAllChildren(text);
      return document.execCommand('copy');
    };
    button.addEventListener('click', async () => {
      const done = await copy().catch(() => false);
      if (!done) window.getSelection().selectAllChildren(text); // so Ctrl+C does it
      button.textContent = done ? 'Copied' : 'Press Ctrl+C';
      setTimeout(() => { button.textContent = 'Copy'; }, 2000);
    });
  }

  const start = () => document.querySelectorAll('[data-copy]').forEach(copies);
  if (window.document$ && typeof window.document$.subscribe === 'function') window.document$.subscribe(start);
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
