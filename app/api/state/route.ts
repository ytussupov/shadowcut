import { after, NextResponse } from 'next/server';
import { channels, runnable } from '@/lib/agent';
import { chatRunnable, getThread, work } from '@/lib/chat';
import { cfg } from '@/lib/config';
import { quote } from '@/lib/cost';
import { api, kick } from '@/lib/server';
import { store } from '@/lib/store';
import { listTasks } from '@/lib/tasks';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** One endpoint for the whole screen. It also wakes up a job whose function was cut off. */
export const GET = api(async req => {
  const id = new URL(req.url).searchParams.get('id') ?? '', st = store();
  const [chs, list, month, thread, tasks] = await Promise.all([channels(), st.listProjects(), st.monthSpend(), getThread(), listTasks()]);
  if (chatRunnable(thread)) after(() => work().catch(e => console.error('chat', e)));
  const msgs = thread.msgs.slice(-60), last = new Set(msgs.flatMap(m => m.projects ?? []).slice(-6));
  // Live cards for the videos mentioned most recently in the chat.
  const cards = id === 'chat' ? await Promise.all(list.filter(p => last.has(p.id)).map(async p => {
    if (runnable(p)) kick(p.id);
    const key = p.out.final ?? p.out.draft, ask = p.state === 'DRAFT_PREVIEW' && p.status === 'waiting' ? await quote(p, chs.find(c => c.id === p.channelId)!) : null;
    return { id: p.id, title: p.script?.title ?? p.brief.topic, state: p.state, status: p.status, step: p.step, error: p.error, key, video: key ? await st.url(key) : undefined, quote: ask };
  })) : [];
  const p = id && /^[\w-]{1,40}$/.test(id) ? (await st.getProject(id))?.project : undefined;
  let project = null;
  if (p) {
    if (runnable(p)) kick(p.id);
    const ch = chs.find(c => c.id === p.channelId)!, u = (k?: string, n?: string) => k ? st.url(k, n) : undefined;
    const name = (p.script?.title ?? 'video').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'video';
    const [draft, final, cover, srt, dlFinal, dlCover, thumbs, spent, q] = await Promise.all([
      u(p.out.draft), u(p.out.final), u(p.out.cover), u(p.out.srt, name + '.srt'), u(p.out.final, name + '.mp4'), u(p.out.cover, name + '.jpg'),
      Promise.all(p.scenes.map(s => s.visual ? st.url(s.visual.key) : null)), st.projectSpend(p.id),
      p.state === 'DRAFT_PREVIEW' && p.status === 'waiting' ? quote(p, ch) : null,
    ]);
    project = { ...p, job: null, urls: { draft, final, cover, srt, dlFinal, dlCover, thumbs }, spent, quote: q };
  }
  return NextResponse.json({
    channels: chs, project, tasks, cards,
    chat: { name: cfg.agentName, msgs, busy: thread.pending, step: thread.step },
    projects: list.map(x => ({ id: x.id, title: x.script?.title ?? x.brief.topic ?? x.brief.url, state: x.state, status: x.status, lang: x.brief.lang, auto: !!x.auto })),
    budget: { month, monthly: cfg.monthly, perVideo: cfg.perVideo },
    keys: { llm: !!cfg.anthropicKey, fal: !!cfg.falKey, eleven: !!cfg.elevenKey, pexels: !!cfg.pexelsKey, bot: !!cfg.telegramToken, owner: !!cfg.telegramOwner },
  }, { headers: { 'cache-control': 'no-store' } });
});
