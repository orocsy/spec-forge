export function originForRelease(reviewed) {
  if (process.env.SITE_RELEASE !== 'public') return undefined;
  if (reviewed !== true) throw new Error('Public build requires reviewed site content');
  const url = new URL(process.env.SITE_ORIGIN ?? '');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' || local || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SITE_ORIGIN must be a public HTTPS origin without a path');
  }
  return url.origin;
}
