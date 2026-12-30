import { cookies } from 'next/headers';
import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { run } from './agent.ts';
import { cfg, missingSetup } from './config.ts';
import { Rejected } from './machine.ts';
import { same, validSession } from './session.ts';
export { same };

export const COOKIE = 'sc_session';
/** Without a password the app only opens on a local machine, never on Vercel (missingSetup stops it there). */
export async function signedIn() { return !cfg.password || validSession((await cookies()).get(COOKIE)?.value ?? ''); }

type H<P> = (req: Request, ctx: { params: Promise<P> }) => Promise<Response>;
export const api = <P = object>(f: H<P>): H<P> => async (req, ctx) => {
  if (missingSetup().length) return NextResponse.json({ error: 'Настройка не закончена' }, { status: 503 });
  if (!await signedIn()) return NextResponse.json({ error: 'Войдите в систему' }, { status: 401 });
  // JSON only: a form on another site cannot send this type, so it cannot act for the owner.
  if (req.method !== 'GET' && !req.headers.get('content-type')?.startsWith('application/json')) return NextResponse.json({ error: 'Нужен JSON' }, { status: 415 });
  try { return await f(req, ctx); }
  catch (e) {
    if (e instanceof Rejected) return NextResponse.json({ error: e.message }, { status: 409 });
    if (e instanceof z.ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? 'Неверные данные' }, { status: 400 });
    if (e instanceof SyntaxError) return NextResponse.json({ error: 'Неверный JSON' }, { status: 400 });
    console.error(e); return NextResponse.json({ error: 'Ошибка сервера. Подробности в логах' }, { status: 500 });
  }
};
/** Answer now, keep working in the background of the same function. */
export const kick = (id: string) => after(() => run(id).catch(e => console.error('run', id, e)));
