import { NextResponse } from 'next/server';
import { apply } from '@/lib/agent';
import { api, kick } from '@/lib/server';
import { eventSchema } from '@/lib/types';

export const maxDuration = 300;
export const POST = api<{ id: string }>(async (req, { params }) => {
  const { id } = await params, p = await apply(id, eventSchema.parse(await req.json()));
  if (p.status === 'working') kick(id);
  return NextResponse.json({ ok: true });
});
