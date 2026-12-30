import { createHmac } from 'node:crypto';
import { cfg } from './config.ts';
import { quote } from './cost.ts';
import { store } from './store.ts';
import type { Project } from './types.ts';

export const telegramOn = () => !!cfg.telegramToken && !!cfg.telegramOwner;
/** Telegram repeats this value in a header, which proves that a webhook call is really from Telegram. */
export const webhookSecret = () => createHmac('sha256', cfg.telegramToken).update('shadowcut-webhook-v1').digest('hex');

export async function tg<T = unknown>(method: string, body: Record<string, unknown> | FormData): Promise<T> {
  const form = body instanceof FormData;
  const r = await fetch(`https://api.telegram.org/bot${cfg.telegramToken}/${method}`, { method: 'POST', signal: AbortSignal.timeout(form ? 90_000 : 20_000), ...(form ? { body } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(() => { throw new Error('Telegram не отвечает'); }); // never let the token-bearing URL into logs
  const j = await r.json().catch(() => ({})) as { ok?: boolean; result?: T; description?: string };
  if (!j.ok) throw new Error('Telegram: ' + (j.description ?? r.status));
  return j.result as T;
}
type Button = { text: string; callback_data: string };
export const sendText = (text: string, buttons?: Button[][]) => tg('sendMessage', { chat_id: cfg.telegramOwner, text: text.slice(0, 4000), link_preview_options: { is_disabled: true }, ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}) });

async function sendVideo(key: string, caption: string, buttons?: Button[][]) {
  const f = new FormData(), data = await store().getFile(key);
  f.set('chat_id', cfg.telegramOwner); f.set('caption', caption.slice(0, 1000)); f.set('supports_streaming', 'true');
  f.set('video', new Blob([new Uint8Array(data)], { type: 'video/mp4' }), 'shadowcut.mp4');
  if (buttons) f.set('reply_markup', JSON.stringify({ inline_keyboard: buttons }));
  await tg('sendVideo', f);
}

/** Called when a project stops and needs its owner. */
export async function notify(p: Project): Promise<void> {
  if (!telegramOn()) return;
  const title = p.script?.title ?? p.brief.topic;
  if (p.status === 'error') return void await sendText(`Застрял на видео «${title}».\n${p.error}`, [[{ text: 'Попробовать ещё раз', callback_data: `retry:${p.id}` }]]);
  if (p.state === 'DRAFT_PREVIEW' && p.out.draft) {
    const ch = (await store().getChannel(p.channelId))!, q = await quote(p, ch), usd = '$' + q.usd.toFixed(2);
    const text = `Черновик: «${title}»\n\n${q.items.map(i => `${i.label}: $${i.usd.toFixed(3)}`).join('\n')}${q.items.length ? '\n' : ''}Финал: ${usd}${q.warnings.length ? '\n\n' + q.warnings.join('\n') : ''}\n\nХотите правку? Просто напишите, например: «сделай третью сцену короче».`;
    await sendVideo(p.out.draft, text, [[{ text: `Утверждаю, ${usd}`, callback_data: `ok:${p.id}:${q.hash}` }], ...(p.script && p.script.hooks.length > 1 ? [p.script.hooks.map((_, i) => ({ text: `Хук ${i + 1}${i === p.script!.chosen ? ' ✓' : ''}`, callback_data: `hook:${p.id}:${i}` }))] : [])]);
  }
  if (p.state === 'READY' && p.out.final) {
    const s = p.script!; await sendVideo(p.out.final, `Готово: «${title}»`);
    await sendText([s.title, s.description, s.hashtags.map(h => '#' + h.replace(/^#/, '')).join(' ')].filter(Boolean).join('\n\n'));
  }
}
