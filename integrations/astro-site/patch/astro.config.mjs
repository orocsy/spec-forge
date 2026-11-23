import { defineConfig } from 'astro/config';
import { readFileSync } from 'node:fs';
import { originForRelease } from './src/lib/release.mjs';

const site = JSON.parse(readFileSync(new URL('./site.config.json', import.meta.url), 'utf8'));
export default defineConfig({
  output: 'static',
  site: originForRelease(site.reviewed),
  trailingSlash: 'always',
});
