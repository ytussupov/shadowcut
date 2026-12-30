import { createHmac, timingSafeEqual } from 'node:crypto';
import { cfg } from './config.ts';
import { mutateDoc, store } from './store.ts';

export const same = (a: string, b: string) => { const h = (x: string) => createHmac('sha256', 'cmp').update(x).digest(); return timingSafeEqual(h(a), h(b)); };
const sign = (exp: string) => createHmac('sha256', cfg.password).update('shadowcut-session-v2.' + exp).digest('hex');
export const DAYS = 30;
/** The expiry is part of the signature: a stolen old cookie dies, and changing the password ends every session. */
export const newSession = (now = Date.now()) => { const exp = String(now + DAYS * 864e5); return `${exp}.${sign(exp)}`; };
export const validSession = (v: string, now = Date.now()) => { const [exp, mac] = v.split('.'); return /^\d{13}$/.test(exp ?? '') && +exp > now && same(mac ?? '', sign(exp)); };

/** 10 wrong passwords in 15 minutes close the door for everyone for the rest of that window. Telegram keeps working. */
const LIMIT = 10, WINDOW = 15 * 6e4, ID = 'login-failures';
type Fails = { from: number; n: number };
export async function loginBlocked(now = Date.now()) { const f = (await store().getDoc<Fails>(ID))?.data; return !!f && f.n >= LIMIT && now - f.from < WINDOW; }
export const loginFailed = (now = Date.now()) => mutateDoc<Fails>(ID, { from: now, n: 0 }, f => now - f.from < WINDOW ? { ...f, n: f.n + 1 } : { from: now, n: 1 });
