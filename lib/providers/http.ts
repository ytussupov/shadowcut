import { lookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';

export class ApiError extends Error { constructor(msg: string, public status: number) { super(msg); } }

/** fetch with a timeout; retries only when asked, because a retried paid call can be billed twice. */
export async function call(url: string, init: RequestInit & { timeout?: number; retries?: number; name: string }): Promise<Response> {
  const { timeout = 60_000, retries = 0, name, ...rest } = init;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeout) });
      if (r.ok) return r;
      const body = (await r.text()).slice(0, 300);
      if (i < retries && (r.status === 429 || r.status >= 500)) { await new Promise(z => setTimeout(z, 800 * 2 ** i)); continue; }
      throw new ApiError(`${name}: ошибка ${r.status}. ${body}`, r.status);
    } catch (e) {
      if (e instanceof ApiError || i >= retries) throw e instanceof ApiError ? e : new Error(`${name}: нет ответа (${(e as Error).message})`);
      await new Promise(z => setTimeout(z, 800 * 2 ** i));
    }
  }
}

const isPrivate = (ip: string): boolean => {
  if (/^::ffff:/i.test(ip)) return isIP(ip.slice(7)) !== 4 || isPrivate(ip.slice(7)); // hex form of a mapped IPv4: refuse
  if (isIP(ip) === 6) return /^(::1?$|f[cd]|fe[89ab]|ff|64:ff9b|2002)/i.test(ip);
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
};

/** Runs inside the connection itself, so the address that was checked is the address that is used (no DNS rebinding). */
const publicOnly: LookupFunction = (host, opts, cb) => lookup(host, { ...opts, all: true }, (e, list) => {
  const l = (list ?? []) as LookupAddress[];
  if (e || !l.length) return cb(e ?? new Error('Сайт по ссылке не найден'), '', 0);
  if (l.some(a => isPrivate(a.address))) return cb(new Error('Этот адрес открыть нельзя'), '', 0);
  if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, l: LookupAddress[]) => void)(null, l); else cb(null, l[0].address, l[0].family);
});
const open = (u: URL) => new Promise<http.IncomingMessage>((ok, no) => {
  const r = (u.protocol === 'https:' ? https : http).get(u, { lookup: publicOnly, agent: false, timeout: 12_000, headers: { 'user-agent': 'ShadowCutBot/0.1', accept: 'text/html,text/plain', 'accept-encoding': 'identity' } }, ok);
  r.on('timeout', () => r.destroy(new Error('Страница по ссылке не ответила'))); r.on('error', no);
});

/** Downloads at most `max` bytes, however much the server sends. */
export async function readCapped(r: Response, max: number): Promise<Buffer> {
  const parts: Uint8Array[] = []; let n = 0;
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) { if ((n += c.length) > max) throw new Error('Файл от провайдера слишком большой'); parts.push(c); }
  if (!n) throw new Error('Файл от провайдера пустой');
  return Buffer.concat(parts);
}

/** Reads a public page as plain text. Refuses internal addresses, follows at most 3 redirects, caps the size. */
export async function readPage(link: string): Promise<string> {
  let u = new URL(link);
  for (let i = 0; i < 4; i++) {
    if (!/^https?:$/.test(u.protocol) || (u.port && !['80', '443'].includes(u.port)) || u.username || u.password) throw new Error('Ссылка должна быть обычной веб-страницей');
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && isPrivate(host)) throw new Error('Этот адрес открыть нельзя'); // literal addresses skip lookup
    const r = await open(u), code = r.statusCode ?? 0;
    if (code >= 300 && code < 400 && r.headers.location) { r.destroy(); u = new URL(r.headers.location, u); continue; }
    if (code !== 200) { r.destroy(); throw new Error(`Страница по ссылке не открылась (${code})`); }
    if (!/text\/(html|plain)/.test(r.headers['content-type'] ?? '')) { r.destroy(); throw new Error('По ссылке не текстовая страница'); }
    const dec = new TextDecoder(); let html = '';
    for await (const c of r as AsyncIterable<Buffer>) { html += dec.decode(c, { stream: true }); if (html.length > 1_500_000) break; }
    return html.replace(/<(script|style|noscript|svg|nav|footer|header)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim().slice(0, 9000);
  }
  throw new Error('Слишком много перенаправлений');
}
