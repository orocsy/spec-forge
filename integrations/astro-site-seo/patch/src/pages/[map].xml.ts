import type { APIRoute, GetStaticPaths } from 'astro';
import { servicePath, visibleServices } from '../lib/services';

export const getStaticPaths: GetStaticPaths = () => import.meta.env.SITE ? [{ params: { map: 'sitemap' } }] : [];

export const GET: APIRoute = async ({ site }) => {
  if (!site) return new Response(null, { status: 404 });
  const services = await visibleServices();
  const paths = ['/', ...services.map(({ id }) => servicePath(id))];
  const entries = paths.map((path) =>
    '<url><loc>' + new URL(path, site).href.replaceAll('&', '&amp;') + '</loc></url>',
  ).join('\n');
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries + '\n</urlset>\n',
    { headers: { 'content-type': 'application/xml; charset=utf-8' } },
  );
};
