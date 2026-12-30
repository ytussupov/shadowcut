import { NextResponse } from 'next/server';
import { cfg } from '@/lib/config';
import { Rejected } from '@/lib/machine';
import { api } from '@/lib/server';
import { tg, webhookSecret } from '@/lib/telegram';

export const POST = api(async req => {
  if (!cfg.telegramToken) throw new Rejected('Сначала добавьте TELEGRAM_BOT_TOKEN');
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || new URL(req.url).host;
  if (/^(localhost|127\.|\[)/.test(host)) throw new Rejected('Telegram можно подключить только на сайте с https, не на localhost');
  try {
    await tg('setWebhook', { url: `https://${host}/api/telegram`, secret_token: webhookSecret(), allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
    return NextResponse.json({ username: (await tg<{ username: string }>('getMe', {})).username });
  } catch (e) { throw new Rejected((e as Error).message); }
});
