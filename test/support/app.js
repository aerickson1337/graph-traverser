// Drives the viewer the way a person does. Tests say what, this knows where.
import { expect } from '@playwright/test';

export class App {
  constructor(page) {
    this.page = page;
    this.panel = page.locator('#right');
    this.sidebar = page.locator('#left');
    this.search = page.locator('#search');
    this.hits = page.locator('#hits');
    this.toasts = page.locator('#toasts');
    this.dialog = page.locator('#dialog');
    this.errors = [];
    page.on('pageerror', (e) => this.errors.push(e.stack));
  }

  async open(url, { empty = false } = {}) {
    await this.page.goto(url);
    if (empty) await expect(this.page.locator('#canvas-empty')).toBeVisible();
    else await this.settled();
  }

  /** Waits until the graph is there and has stopped moving. */
  async settled() {
    await this.page.waitForFunction(() => {
      const el = document.querySelector('#canvas');
      const cy = el._cyreg?.cy;
      return !el.matches('.blank, .waiting') && !document.querySelector('#busy.aside:not([hidden])') && cy?.nodes().length > 0 && !cy.animated() && !cy.nodes().is(':animated');
    }, null, { timeout: 30_000 });
    await this.page.waitForTimeout(150);
  }

  /* the canvas */

  nodes() {
    return this.page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.nodes()
      .map((n) => ({ name: n.data('text').replace(/ {2}\+\d+$/, ''), x: n.renderedPosition().x, y: n.renderedPosition().y, at: { ...n.position() } })));
  }

  async names() { return (await this.nodes()).map((n) => n.name).sort(); }

  async spot(name) {
    const box = await this.page.locator('#canvas').boundingBox();
    const n = (await this.nodes()).find((x) => x.name === name);
    if (!n) throw new Error(`${name} is not on the canvas, only ${await this.names()}`);
    return [box.x + n.x, box.y + n.y];
  }

  async clickOn(name) {
    await this.page.mouse.click(...await this.spot(name));
    await this.page.waitForTimeout(150);
  }

  async doubleClickOn(name) {
    await this.page.mouse.dblclick(...await this.spot(name));
    await this.page.waitForTimeout(300);
    await this.settled();
  }

  async dragEdge(from, to) {
    await this.clickOn(from);
    await this.page.locator('#handle').hover();
    await this.page.mouse.down();
    await this.page.mouse.move(...await this.spot(to), { steps: 6 });
    await this.page.mouse.up();
  }

  // The braces matter: zoom() returns the whole engine, and sending that here takes gigabytes.
  zoom(level) { return this.page.evaluate((z) => { document.querySelector('#canvas')._cyreg.cy.zoom(z); }, level); }

  async fit() {
    await this.page.locator('#fit').click();
    await this.settled();
  }

  /* search */

  async find(text) { await this.search.fill(text); }

  async choose(text) {
    await this.find(text);
    await this.hits.getByRole('option').first().waitFor();
    await this.page.keyboard.press('Enter');
    await this.page.waitForTimeout(350);
    await this.settled();
  }

  /* the panel */

  view(name) { return this.page.locator(`#tabs [data-view=${name}]`).click(); }
  button(name) { return this.panel.getByRole('button', { name, exact: true }); }
  title() { return this.panel.locator('h2'); }
  label() { return this.panel.locator('[name=label]'); }
  value(key) { return this.panel.getByLabel(`Value of ${key}`, { exact: true }); }
  /** The value of a property that can only be read. */
  fact(key) { return this.panel.locator('.facts > div').filter({ has: this.page.locator('dt', { hasText: new RegExp(`^${key}$`) }) }).locator('.text'); }
  type(key) { return this.panel.getByLabel(`Type of ${key}`, { exact: true }); }

  /** Adds a property row to whatever form is open. */
  async addProp(key, value, type) {
    await this.button('+ Add property').click();
    const row = this.panel.locator('.prop').last();
    await row.getByLabel('Property name').fill(key);
    if (type) await row.locator('select.type').selectOption(type);
    const field = row.locator('.value > *');
    if (await field.evaluate((el) => el.tagName === 'SELECT')) await field.selectOption(value);
    else await field.fill(value);
  }

  async save() {
    await this.button('Save').click();
    await expect(this.button('Save')).toHaveCount(0);
  }

  async actions() {
    await expect(this.panel).toBeVisible(); // it opens a moment after what is selected
    return this.panel.locator('.row').first().getByRole('button').allInnerTexts();
  }

  /** What is on the clipboard, read by pasting it. */
  async pasted() {
    await this.search.fill('');
    await this.search.focus();
    await this.page.keyboard.press('Control+V');
    return this.search.inputValue();
  }
}
