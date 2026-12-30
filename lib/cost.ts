import { createHash } from 'node:crypto';
import { cfg, PRICE } from './config.ts';
import { store } from './store.ts';
import type { Channel, Project, Quote, Scene } from './types.ts';

export const hash = (...x: unknown[]) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 24);

export class OverBudget extends Error {}

/** Book money before a paid call. Throws instead of spending when a limit would be crossed. */
export async function book(projectId: string, key: string, label: string, usd: number) {
  const spent = await store().projectSpend(projectId);
  if (spent + usd > cfg.perVideo + 1e-9) throw new OverBudget(`Лимит на одно видео $${cfg.perVideo.toFixed(2)}: уже $${spent.toFixed(2)}, нужно ещё $${usd.toFixed(3)}`);
  if (!await store().reserve({ key, projectId, label, usd }, cfg.monthly)) throw new OverBudget(`Месячный лимит $${cfg.monthly.toFixed(2)} исчерпан`);
}

export const finalVoice = (ch: Channel) => ch.voiceId || cfg.elevenVoice;
export const useEleven = (ch: Channel) => !!cfg.elevenKey && !!finalVoice(ch);
export const finalVoiceKey = (s: Scene, p: Project, ch: Channel) => `voice/${hash('eleven', cfg.elevenModel, finalVoice(ch), p.brief.lang, s.text)}.wav`;
export const hookKey = (s: Scene) => `hook/${hash(cfg.hook.id, s.visual?.key, s.prompt)}.mp4`;

/** Price of the paid render, counting only what is not already generated. */
export async function quote(p: Project, ch: Channel): Promise<Quote> {
  const items: Quote['items'] = [], warnings: string[] = [];
  const hook = p.scenes.find(s => s.type === 'ai_video_hook');
  if (hook) {
    if (!cfg.falKey) warnings.push('Нет FAL_KEY: вместо AI-клипа в начале будет анимированный кадр');
    else if (hook.visual?.kind !== 'image') warnings.push('У первой сцены нет кадра для оживления');
    else if (hook.hook?.key !== hookKey(hook) && !['submitted', 'done'].includes((await store().getSpend(hookKey(hook)))?.status ?? '')) items.push({ label: `AI-клип для хука, ${cfg.hook.seconds} сек`, usd: cfg.hook.usdPerSec * cfg.hook.seconds });
  }
  if (!useEleven(ch)) warnings.push(cfg.elevenKey ? 'Не выбран голос ElevenLabs: останется черновой голос' : 'Нет ELEVENLABS_API_KEY: останется черновой голос');
  else {
    const chars = p.scenes.filter(s => s.voice.final?.key !== finalVoiceKey(s, p, ch)).reduce((a, s) => a + s.text.length, 0);
    if (chars) items.push({ label: `Финальный голос, ${chars} знаков`, usd: chars / 1000 * PRICE.ttsPer1k });
  }
  const usd = items.reduce((a, i) => a + i.usd, 0);
  const content = p.scenes.map(s => [s.id, s.type, s.text, s.prompt, s.card, s.seed, s.visual?.key]);
  return { usd, items, warnings, hash: hash(content, usd.toFixed(5), cfg.hook.id, finalVoice(ch), ch.music, ch.handle) };
}
