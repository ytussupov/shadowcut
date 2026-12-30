import { after, NextResponse } from 'next/server';
import { apply, run } from '@/lib/agent';
import { post, work } from '@/lib/chat';
import { cfg, missingSetup } from '@/lib/config';
import { same } from '@/lib/server';
import { telegramOn, tg, webhookSecret } from '@/lib/telegram';

export const maxDuration = 300;
type User = { id: number };
type Update = { update_id: number; message?: { from?: User; chat: { id: number; type: string }; text?: string; caption?: string }; callback_query?: { id: string; from: User; data?: string; message?: { message_id: number; chat: { id: number } } } };

export async function POST(req: Request) {
  if (missingSetup().length || !cfg.telegramToken || !same(req.headers.get('x-telegram-bot-api-secret-token') ?? '', webhookSecret())) return new Response('Forbidden', { status: 403 });
  const u = await req.json().catch(() => null) as Update | null;
  if (!u) return new Response('Bad request', { status: 400 });
  const ok = NextResponse.json({ ok: true });
  const m = u.message, q = u.callback_query, from = (q?.from ?? m?.from)?.id;
  const owner = telegramOn() && String(from) === cfg.telegramOwner;

  if (m && m.chat.type === 'private' && !owner) { // the owner uses this once to learn the number
    if (m.text?.startsWith('/start')) await tg('sendMessage', { chat_id: m.chat.id, text: `Ваш Telegram ID: ${from}\nЕсли это ваш бот, добавьте этот номер в TELEGRAM_OWNER_ID на Vercel и сделайте Redeploy.` }).catch(() => {});
    return ok;
  }
  if (!owner) return ok;

  if (m && m.chat.type === 'private') {
    const text = (m.text ?? m.caption ?? '').trim();
    if (text.startsWith('/start')) { await tg('sendMessage', { chat_id: from, text: `Привет! Я ${cfg.agentName}, ваш напарник по видео. Напишите задачу обычными словами. Например: «Сделай видео про то, почему мы откладываем важное» или «Каждый будний день в 9 утра готовь мне черновик на новую тему».` }).catch(() => {}); return ok; }
    if (!text) { await tg('sendMessage', { chat_id: from, text: 'Пока я понимаю только текст.' }).catch(() => {}); return ok; }
    if (await post(text, 'telegram', u.update_id)) after(async () => { await tg('sendChatAction', { chat_id: from, action: 'typing' }).catch(() => {}); await work().catch(e => console.error('telegram chat', e)); });
    return ok;
  }
  if (q?.data) {
    const [act, id, arg] = q.data.split(':'); let text = '';
    try {
      if (!/^[\w-]{1,40}$/.test(id ?? '')) throw new Error('Кнопка устарела');
      if (act === 'ok') { await apply(id, { type: 'APPROVE', hash: arg }); text = 'Принято, собираю финал'; }
      else if (act === 'hook' && /^[0-2]$/.test(arg)) { await apply(id, { type: 'PICK_HOOK', index: +arg }); text = 'Меняю хук, пришлю новый черновик'; }
      else if (act === 'retry') { await apply(id, { type: 'RETRY' }); text = 'Пробую ещё раз'; }
      else throw new Error('Кнопка устарела');
      if (q.message) await tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id }).catch(() => {});
      after(() => run(id).catch(e => console.error('run', id, e)));
    } catch (e) { text = (e as Error).message; }
    await tg('answerCallbackQuery', { callback_query_id: q.id, text: text.slice(0, 190), show_alert: act === 'ok' }).catch(() => {});
  }
  return ok;
}
