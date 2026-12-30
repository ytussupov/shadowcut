import { NextResponse } from 'next/server';
import { createProject } from '@/lib/agent';
import { Rejected } from '@/lib/machine';
import { api, kick } from '@/lib/server';
import { store } from '@/lib/store';
import { briefSchema } from '@/lib/types';

export const maxDuration = 300;
export const POST = api(async req => {
  const { langs, ...b } = briefSchema.parse(await req.json());
  if (!await store().getChannel(b.channelId)) throw new Rejected('Канал не найден');
  const ids: string[] = [];
  for (const lang of new Set(langs)) { const p = await createProject({ ...b, lang }); ids.push(p.id); kick(p.id); }
  return NextResponse.json({ id: ids[0], ids });
});
