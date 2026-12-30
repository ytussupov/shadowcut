import { NextResponse } from 'next/server';
import { z } from 'zod';
import { localize } from '@/lib/agent';
import { api, kick } from '@/lib/server';
import { langSchema } from '@/lib/types';

export const maxDuration = 300;
export const POST = api<{ id: string }>(async (req, { params }) => {
  const p = await localize((await params).id, z.object({ lang: langSchema }).parse(await req.json()).lang);
  kick(p.id);
  return NextResponse.json({ id: p.id });
});
