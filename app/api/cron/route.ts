import { after, NextResponse } from 'next/server';
import { run, runnable } from '@/lib/agent';
import { chatRunnable, getThread, post, work } from '@/lib/chat';
import { cfg, missingSetup } from '@/lib/config';
import { same } from '@/lib/server';
import { store } from '@/lib/store';
import { takeDue } from '@/lib/tasks';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** The agent's alarm clock: starts due tasks and continues interrupted work. Safe to call as often as you like. */
export async function GET(req: Request) {
  if (missingSetup().length || !cfg.cronSecret || !same(req.headers.get('authorization') ?? '', `Bearer ${cfg.cronSecret}`)) return new Response('Forbidden', { status: 403 });
  const due = await takeDue();
  for (const t of due) await post(`${t.title}. ${t.instruction}`, 'schedule');
  after(async () => {
    const until = Date.now() + 240_000;
    try {
      if (chatRunnable(await getThread())) await work(until - Date.now());
      for (const p of (await store().listProjects(30)).filter(runnable)) if (Date.now() < until - 20_000) await run(p.id, until - Date.now());
    } catch (e) { console.error('cron', e); }
  });
  return NextResponse.json({ started: due.length });
}
