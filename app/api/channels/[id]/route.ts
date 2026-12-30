import { NextResponse } from 'next/server';
import { Rejected } from '@/lib/machine';
import { api } from '@/lib/server';
import { store } from '@/lib/store';
import { channelSchema } from '@/lib/types';

export const PUT = api<{ id: string }>(async (req, { params }) => {
  const old = await store().getChannel((await params).id); if (!old) throw new Rejected('Канал не найден');
  await store().putChannel({ ...old, ...channelSchema.parse(await req.json()) });
  return NextResponse.json({ ok: true });
});
