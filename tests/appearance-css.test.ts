import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const css = postcss.parse(readFileSync('src/app/tavola-glass.css', 'utf8'));
function declaration(selector: string, property: string) {
  const matches: postcss.Declaration[] = [];
  css.walkRules(rule => {
    if (rule.selectors.includes(selector)) rule.walkDecls(property, value => { matches.push(value); });
  });
  assert.ok(matches.length, `Missing ${selector} ${property}`);
  const result = matches[matches.length - 1];
  assert.equal(result.important, true, `${selector} must override existing glass declarations`);
  return result.value;
}

test('the actual important glass canvas, surface and typography rules use account color variables', () => {
  for (const selector of ['body', "html[data-theme='light'] body"]) assert.match(declaration(selector, 'background-color'), /^var\(--bg,/);
  for (const selector of ['.card', '.hero', '.header', "html[data-theme='dark'] .product-card", "html[data-theme='light'] .card", "html[data-theme='light'] .hero", "html[data-theme='light'] .product-card"]) assert.match(declaration(selector, 'background'), /^var\(--appearance-card,/);
  for (const selector of ['h1', 'p', 'label', 'th', 'td', '.kpi strong', "html[data-theme='light'] h1", "html[data-theme='light'] p", "html[data-theme='light'] label", "html[data-theme='light'] th", "html[data-theme='light'] td", "html[data-theme='light'] .kpi strong"]) assert.match(declaration(selector, 'color'), /^var\(--appearance-text,/);
});

test('sidebar labels and states use the computed foreground rather than fixed light-mode dark text', () => {
  for (const selector of ['.sidebar', "html[data-theme='light'] .sidebar"]) assert.match(declaration(selector, 'background'), /^var\(--nav,/);
  for (const selector of ['.brand b', '.side-search input', '.nav-row', '.nav-row.active', '.nav-row.nav-group', "html[data-theme='light'] .brand b", "html[data-theme='light'] .nav-row", "html[data-theme='light'] .nav-row.active", "html[data-theme='light'] .nav-row.nav-group"]) assert.match(declaration(selector, 'color'), /^var\(--sidebar-foreground,/);
  for (const selector of ['.nav-row.active', '.nav-row.nav-group', "html[data-theme='light'] .nav-row.active", "html[data-theme='light'] .nav-row.nav-group"]) assert.match(declaration(selector, 'background'), /^var\(--sidebar-surface,/);
  const search = "html[data-theme='light'] .sidebar .side-search input:not([type='checkbox']):not([type='radio']):not([type='color'])";
  assert.match(declaration(search, 'color'), /^var\(--sidebar-foreground,/);
});

test('primary button normal and hover paints use the account primary color and readable foreground', () => {
  for (const selector of ['.primary', '.primary:hover', "html[data-theme='light'] .primary"]) {
    assert.match(declaration(selector, 'background'), /var\(--appearance-primary,/);
    assert.match(declaration(selector, 'color'), /^var\(--primary-foreground,/);
  }
});

test('interaction-motion.css honors html.motion-override when OS prefers-reduced-motion is active', () => {
  const interactionMotionCss = readFileSync('src/app/styles/interaction-motion.css', 'utf8');
  assert.equal(interactionMotionCss.includes('prefers-reduced-motion: no-preference'), false);
  assert.equal(interactionMotionCss.includes('html:not(.motion-override)[data-theme] body *'), true);
});

