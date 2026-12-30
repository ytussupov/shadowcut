import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cfg, PRICE } from '../config.ts';
import { book, hash, hookKey } from '../cost.ts';
import { store } from '../store.ts';
import { SHADOWS, type Scene } from '../types.ts';
import { call, readCapped } from './http.ts';

type Visual = NonNullable<Scene['visual']>;
const fal = () => ({ authorization: `Key ${cfg.falKey}`, 'content-type': 'application/json' });
const download = async (url: string, max: number) => readCapped(await call(url, { name: 'Загрузка файла', timeout: 60_000, retries: 2 }), max);

/** "Another picture" steps through the free set. */
const shadowOf = (s: Scene) => SHADOWS[(SHADOWS.indexOf(s.shadow) + s.seed) % SHADOWS.length];

/** The key says which inputs made the picture; an unchanged key means it can be reused for free. */
export function visualPlan(s: Scene): { key: string; make: 'flux' | 'pexels' | 'shadow' } {
  if (s.type === 'stock_broll' && cfg.pexelsKey) return { make: 'pexels', key: `stock/${hash(s.stockQuery, s.seed)}.mp4` };
  if (s.type !== 'text_card' && cfg.falKey) { const wide = s.type === 'ai_video_hook' && cfg.hook.landscape; return { make: 'flux', key: `img/${hash(s.prompt, s.seed, wide)}.jpg` }; }
  return { make: 'shadow', key: `img/${hash('shadow', shadowOf(s))}.jpg` };
}

export async function makeVisual(s: Scene, projectId: string): Promise<Visual> {
  const { make, key } = visualPlan(s), st = store();
  if (make === 'flux') {
    if (!await st.hasFile(key)) {
      await book(projectId, key, 'Кадр Flux', PRICE.image);
      const wide = s.type === 'ai_video_hook' && cfg.hook.landscape;
      let r: { images: { url: string }[]; has_nsfw_concepts?: boolean[] };
      try {
        r = await (await call('https://fal.run/fal-ai/flux/schnell', { name: 'Flux', method: 'POST', headers: fal(), timeout: 60_000, body: JSON.stringify({
          prompt: `${s.prompt}. ${wide ? 'Main subject centered in the middle third of the frame' : 'Vertical composition, subject in the upper two thirds'}, no text, no watermark, no visible face`,
          image_size: wide ? 'landscape_16_9' : 'portrait_16_9', num_images: 1, output_format: 'jpeg', enable_safety_checker: true, seed: parseInt(hash(s.prompt, s.seed).slice(0, 7), 16),
        }) })).json();
      } catch (e) { await st.setSpend(key, { status: 'refunded' }); throw e; }
      await st.setSpend(key, { status: 'done' });
      if (r.has_nsfw_concepts?.[0]) throw new Error('Фильтр безопасности отклонил кадр. Измените описание сцены');
      await st.putFile(key, await download(r.images[0].url, 15e6), 'image/jpeg');
    }
    return { key, kind: 'image', src: key };
  }
  if (make === 'pexels') {
    if (await st.hasFile(key) && s.visual?.src === key) return s.visual;
    const r = await (await call(`https://api.pexels.com/videos/search?${new URLSearchParams({ query: s.stockQuery || 'city night', orientation: 'portrait', per_page: '15' })}`, { name: 'Pexels', headers: { authorization: cfg.pexelsKey }, retries: 2, timeout: 20_000 })).json() as { videos: { user: { name: string }; url: string; video_files: { link: string; width: number; height: number; file_type: string }[] }[] };
    const v = r.videos[s.seed % Math.max(1, r.videos.length)];
    const f = v?.video_files.filter(x => x.file_type === 'video/mp4' && x.height >= 960 && x.height > x.width).sort((a, b) => Math.abs(a.height - 1920) - Math.abs(b.height - 1920))[0];
    if (f) { await st.putFile(key, await download(f.link, 60e6), 'video/mp4'); return { key, kind: 'video', src: key, credit: `${v.user.name} / Pexels` }; }
  }
  const k = `img/${hash('shadow', shadowOf(s))}.jpg`;
  if (!await st.hasFile(k)) await st.putFile(k, await readFile(path.join(process.cwd(), 'assets/shadow', shadowOf(s) + '.jpg')), 'image/jpeg');
  // Remember the key we wanted, so that a failed stock search is not repeated on every edit.
  return { key: k, kind: 'image', src: key };
}

/**
 * The only expensive call. It never pays twice: the request id is saved before waiting,
 * and a retry picks that request up again. Returns null while the clip is still being made.
 */
export async function makeHook(s: Scene, projectId: string, until: number): Promise<string | null> {
  const st = store(), key = hookKey(s), m = cfg.hook;
  if (await st.hasFile(key)) return key;
  let sp = await st.getSpend(key);
  if (sp?.status === 'reserved') throw new Error('Прошлый запуск AI-клипа оборвался, и неизвестно, списал ли fal деньги. Проверьте историю запросов на fal.ai. Чтобы заказать новый клип, остановите финал и нажмите «Другой кадр» в первой сцене');
  if (!sp || sp.status === 'refunded') {
    const image = `data:image/jpeg;base64,${(await st.getFile(s.visual!.key)).toString('base64')}`;
    await book(projectId, key, 'AI-клип для хука', m.usdPerSec * m.seconds);
    const r = await fetch(`https://queue.fal.run/${m.id}`, { method: 'POST', headers: fal(), signal: AbortSignal.timeout(60_000), body: JSON.stringify({ image_url: image, prompt: `${s.prompt}. Subtle cinematic motion, slow push in, no text, no visible face`, duration: m.seconds, fps: 25, generate_audio: false, ...m.input }) });
    // A clear refusal costs nothing; a network failure leaves the row "reserved" and stops above.
    if (!r.ok) { await st.setSpend(key, { status: 'refunded' }); throw new Error(`AI-клип: ошибка ${r.status}. ${(await r.text()).slice(0, 200)}`); }
    const q = await r.json() as { request_id: string; status_url: string; response_url: string };
    await st.setSpend(key, { status: 'submitted', ref: JSON.stringify([q.status_url, q.response_url]) });
    sp = await st.getSpend(key);
  }
  const [statusUrl, responseUrl] = JSON.parse(sp!.ref!) as string[];
  while (Date.now() < until) {
    const q = await (await call(statusUrl, { name: 'fal', headers: fal(), retries: 3, timeout: 20_000 })).json() as { status: string };
    if (q.status === 'COMPLETED') {
      const r = await fetch(responseUrl, { headers: fal(), signal: AbortSignal.timeout(30_000) });
      if (r.status >= 400 && r.status < 500 && r.status !== 429) { await st.setSpend(key, { status: 'refunded' }); throw new Error(`fal не смог сделать клип (${r.status}). ${(await r.text()).slice(0, 200)}`); }
      if (!r.ok) throw new Error('fal временно недоступен, повторите');
      const v = await r.json() as { video: { url: string } };
      await st.putFile(key, await download(v.video.url, 120e6), 'video/mp4'); await st.setSpend(key, { status: 'done' });
      return key;
    }
    await new Promise(z => setTimeout(z, 3000));
  }
  return null;
}
