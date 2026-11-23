import { z } from 'astro/zod';
import config from '../../site.config.json';

const copy = z.string().trim().min(1);
const localPath = copy.refine((s) => /^\/(?!\/)[a-z0-9/_-]+\/$/.test(s));
export const site = z.object({
  name: copy,
  subtitle: copy,
  lang: z.enum(['en', 'zh-CN']),
  description: copy,
  headline: z.array(copy).min(1).max(3),
  intro: copy,
  servicesTitle: copy,
  serviceLabel: copy,
  contactLabel: copy,
  contactTitle: copy,
  contactIntro: copy,
  contactPath: localPath.optional(),
  heroImage: z.object({
    src: copy.refine((s) => /^\/(?!\/)[a-z0-9/_-]+\.(avif|webp|jpg|png)$/.test(s)),
    alt: copy,
  }).optional(),
  reviewed: z.boolean(),
}).parse(config);

export const contactHref = site.contactPath ?? '/#contact';
export const labels = site.lang === 'zh-CN'
  ? { skip: '跳到正文', home: '首页', services: '服务', details: '了解详情', back: '返回首页', missing: '找不到这个页面', nav: '主导航' }
  : { skip: 'Skip to content', home: 'Home', services: 'Services', details: 'Learn more', back: 'Back to home', missing: 'Page not found', nav: 'Main navigation' };
