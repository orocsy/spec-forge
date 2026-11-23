import { getCollection } from 'astro:content';

export async function visibleServices() {
  const items = await getCollection('services', ({ data }) => !import.meta.env.SITE || data.reviewed);
  return items.sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
}

export function servicePath(id: string) {
  return '/services/' + encodeURIComponent(id) + '/';
}
