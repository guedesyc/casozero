import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { serverConfigured, serviceClient } from '@/lib/mailer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Check = 'ok' | 'falha' | 'desligado' | 'aguardando';
const MINUTE = 60_000;
/** Resultado guardado por 1 minuto, para a rota pública não gerar tráfego no banco. */
let last: { at: number; checks: Record<string, Check> } | undefined;

const fresh = (value: string | null | undefined, minutes: number) => Boolean(value) && Date.now() - new Date(value!).getTime() < minutes * MINUTE;

async function check(): Promise<Record<string, Check>> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const checks: Record<string, Check> = { banco: 'falha', email: serverConfigured() ? 'ok' : 'falha', lembretes: 'falha', backup: 'falha' };
  if (!url || !key) return checks;
  // Mesmo caminho e mesma chave que o navegador usa: acusa banco parado ou chave desativada.
  try {
    const visitor = createClient(url, key, { auth: { persistSession: false } });
    const { error } = await visitor.rpc('get_public_profile', { p_slug: 'verificacao' }).abortSignal(AbortSignal.timeout(8000));
    if (!error) checks.banco = 'ok';
  } catch { /* continua como falha */ }
  if (!serverConfigured()) return checks;
  try {
    const { data, error } = await serviceClient().from('system_jobs').select('name, last_ok, last_error').abortSignal(AbortSignal.timeout(8000));
    if (error) return checks;
    const job = (name: string) => data.find(j => j.name === name);
    if (fresh(job('lembretes')?.last_ok, 20)) checks.lembretes = 'ok';
    const backup = job('backup');
    if (!process.env.BACKUP_PUBLIC_KEY || !process.env.BACKUP_EMAIL) checks.backup = 'desligado';
    else if (fresh(backup?.last_ok, 50 * 60)) checks.backup = 'ok';
    else if (!backup?.last_ok && !backup?.last_error) checks.backup = 'aguardando';
  } catch { /* continua como falha */ }
  return checks;
}

/** Situação do sistema, sem detalhes internos. Lida pelo vigia (.github/workflows/vigia.yml). */
export async function GET() {
  if (!last || Date.now() - last.at > MINUTE) last = { at: Date.now(), checks: await check() };
  const ok = !Object.values(last.checks).includes('falha');
  return NextResponse.json({ ok, ...last.checks }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
