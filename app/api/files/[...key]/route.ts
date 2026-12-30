import { cfg } from '@/lib/config';
import { api } from '@/lib/server';
import { safeKey, store } from '@/lib/store';

const TYPES: Record<string, string> = { mp4: 'video/mp4', jpg: 'image/jpeg', wav: 'audio/wav', srt: 'text/plain; charset=utf-8' };
/** Local development only; in production files come from Supabase by signed links. */
export const GET = api<{ key: string[] }>(async (req, { params }) => {
  const key = (await params).key.join('/'), ext = key.split('.').pop()!;
  if (cfg.onVercel || !safeKey(key) || !TYPES[ext] || !await store().hasFile(key)) return new Response('Not found', { status: 404 });
  const data = new Uint8Array(await store().getFile(key)), name = new URL(req.url).searchParams.get('name');
  const h: Record<string, string> = { 'content-type': TYPES[ext], 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', ...(name ? { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } : {}) };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (m) { const a = +m[1], b = Math.min(m[2] ? +m[2] : data.length - 1, data.length - 1); if (a > b) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${data.length}` } }); return new Response(data.subarray(a, b + 1), { status: 206, headers: { ...h, 'content-range': `bytes ${a}-${b}/${data.length}` } }); }
  return new Response(data, { headers: h });
});
