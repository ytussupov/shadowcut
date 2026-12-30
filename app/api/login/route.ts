import { NextResponse } from 'next/server';
import { cfg, missingSetup } from '@/lib/config';
import { COOKIE } from '@/lib/server';
import { DAYS, loginBlocked, loginFailed, newSession, same } from '@/lib/session';

export async function POST(req: Request) {
  if (missingSetup().length || !cfg.password) return NextResponse.json({ error: 'Пароль не настроен' }, { status: 503 });
  const { password } = await req.json().catch(() => ({})) as { password?: unknown };
  if (await loginBlocked()) return NextResponse.json({ error: 'Слишком много попыток. Подождите 15 минут' }, { status: 429 });
  await new Promise(r => setTimeout(r, 700)); // slows guessing down
  if (typeof password !== 'string' || !same(password, cfg.password)) { await loginFailed(); return NextResponse.json({ error: 'Пароль не подошёл' }, { status: 401 }); }
  const r = NextResponse.json({ ok: true });
  r.cookies.set(COOKIE, newSession(), { httpOnly: true, sameSite: 'strict', secure: cfg.onVercel, path: '/', maxAge: DAYS * 86400 });
  return r;
}
