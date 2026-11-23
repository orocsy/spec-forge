import { strict as assert } from 'node:assert';
import { readdir, readFile } from 'node:fs/promises';
import { parse } from 'parse5';
import { XMLParser } from 'fast-xml-parser';

const output = new URL('../dist/', import.meta.url);
const files = await readdir(output, { recursive: true });
const html = files.filter((name) => name.endsWith('.html'));
assert(html.includes('index.html'), 'Missing home page');
const sitemap = files.includes('sitemap.xml');
const robots = await readFile(new URL('robots.txt', output), 'utf8');
const canonicals = [];

function nodes(root, tag) {
  return (root.tagName === tag ? [root] : []).concat(
    (root.childNodes ?? []).flatMap((node) => nodes(node, tag)),
  );
}
const attr = (node, name) => node?.attrs?.find((a) => a.name === name)?.value;
const content = (node) => node?.value ?? (node?.childNodes ?? []).map(content).join('');

for (const name of html) {
  const doc = parse(await readFile(new URL(name, output), 'utf8'));
  const meta = (key) => attr(nodes(doc, 'meta').find((n) => attr(n, 'name') === key), 'content');
  const canonical = nodes(doc, 'link').filter((n) => attr(n, 'rel') === 'canonical');
  assert(content(nodes(doc, 'title')[0]).trim(), name + ': missing title');
  assert(meta('description'), name + ': missing description');
  assert(content(nodes(doc, 'h1')[0]).trim(), name + ': missing H1');
  if (meta('robots') === 'noindex,nofollow') {
    assert.equal(canonical.length, 0, name + ': noindex page declares a canonical');
    continue;
  }
  assert(sitemap, name + ': indexable page without sitemap');
  assert.equal(meta('robots'), 'index,follow', name + ': missing robots decision');
  assert.equal(canonical.length, 1, name + ': expected one canonical');
  const url = new URL(attr(canonical[0], 'href'));
  assert.equal(url.protocol, 'https:');
  assert.equal(url.pathname, '/' + name.replace(/index\.html$/, ''));
  assert.notEqual(url.origin, 'https://localhost');
  assert(content(nodes(doc, 'main')[0]).trim().length > content(nodes(doc, 'h1')[0]).trim().length);
  canonicals.push(url.href);
}

if (!sitemap) {
  assert(robots.includes('Disallow: /') && !robots.includes('Sitemap:'));
} else {
  const xml = await readFile(new URL('sitemap.xml', output), 'utf8');
  const urls = new XMLParser({ isArray: (tag) => tag === 'url' }).parse(xml).urlset.url;
  assert(Array.isArray(urls) && urls.length > 0);
  assert.equal(new Set(canonicals).size, canonicals.length, 'Duplicate canonical');
  assert.deepEqual(urls.map(({ loc }) => loc).sort(), canonicals.sort(), 'Map differs from indexable HTML');
  assert(robots.includes('Sitemap: ' + new URL('/sitemap.xml', canonicals[0]).href));
}
console.log('SEO output verified:', html.length, 'HTML pages,', canonicals.length, 'indexable');
