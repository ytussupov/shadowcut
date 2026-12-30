import { NextResponse } from 'next/server';
import { api } from '@/lib/server';
import { removeTask } from '@/lib/tasks';
export const DELETE = api<{ id: string }>(async (_req, { params }) => NextResponse.json({ ok: await removeTask((await params).id) }));
