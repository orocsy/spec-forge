import { createHash } from 'node:crypto';
import { z } from 'zod';

const leadSchema = z.object({
  company: z.string().trim().min(1).max(120),
  email: z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase()),
  message: z.string().trim().min(1).max(2000),
});
const LIMIT = 12_288;
const fieldNames = ['company', 'email', 'message'];

const copy = {
  'zh-CN': {
    saved: '已收到咨询',
    error: '这条咨询未保存',
    back: '返回咨询页',
    invalid: '请填写企业名称、有效邮箱和咨询内容。',
    failed: '暂时无法保存，请稍后重试。',
    reference: '咨询编号',
  },
  en: {
    saved: 'Inquiry received',
    error: 'Inquiry not saved',
    back: 'Back to contact',
    invalid: 'Enter a company, a valid email and your message.',
    failed: 'The inquiry could not be saved. Try again later.',
    reference: 'Reference',
  },
};

export function createLeadHandler({ origin, lang, store }) {
  const words = copy[lang] ?? copy.en;
  const result = (status, title, detail, id) => new Response(
    '<!doctype html><html lang="' + (lang === 'zh-CN' ? 'zh-CN' : 'en') +
    '"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + title + '</title><style>body{max-width:42rem;padding:2rem;margin:auto;background:#f7f6ef;color:#182922;font:1rem system-ui}a{color:inherit}</style>' +
    '<main><h1>' + title + '</h1><p>' + detail + '</p>' +
    (id ? '<p>' + words.reference + ' <code>' + id + '</code></p>' : '') +
    '<a href="/contact/">' + words.back + '</a></main></html>',
    {
      status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex, nofollow',
        ...(status === 405 ? { allow: 'POST' } : {}),
      },
    },
  );

  return async (request) => {
    if (request.method !== 'POST') return result(405, words.error, words.invalid);
    if (request.headers.get('origin') !== origin) return result(403, words.error, words.invalid);
    const contentType = request.headers.get('content-type')?.split(';')[0];
    if (contentType !== 'application/x-www-form-urlencoded') return result(415, words.error, words.invalid);
    if (Number(request.headers.get('content-length')) > LIMIT) return result(413, words.error, words.invalid);
    const reader = request.body?.getReader();
    if (!reader) return result(400, words.error, words.invalid);
    const decoder = new TextDecoder();
    let size = 0;
    let body = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > LIMIT) {
          await reader.cancel().catch(() => {});
          return result(413, words.error, words.invalid);
        }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } catch {
      return result(400, words.error, words.invalid);
    } finally {
      reader.releaseLock();
    }
    const fields = new URLSearchParams(body);
    if (fieldNames.some((name) => fields.getAll(name).length !== 1)) {
      return result(400, words.error, words.invalid);
    }
    const parsed = leadSchema.safeParse(Object.fromEntries(fields));
    if (!parsed.success) return result(400, words.error, words.invalid);
    const fingerprint = createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');
    try {
      const saved = await store.save(parsed.data, fingerprint);
      if (!/^[0-9a-f-]{36}$/i.test(saved.id)) throw new Error('Invalid receipt');
      return result(saved.created ? 201 : 200, words.saved, '', saved.id);
    } catch {
      return result(503, words.error, words.failed);
    }
  };
}
