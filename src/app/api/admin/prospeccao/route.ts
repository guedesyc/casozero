import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { PROSPECT_PROFESSION_IDS, PROSPECT_REGIONS, ProspectProfessionId, WhatsappRule } from '@/config/prospeccao';
import { searchCity, searchFree } from '@/lib/prospeccao';

export const dynamic = 'force-dynamic';
// Uma cidade da lista equilibrada leva até ~40 consultas ao Serper.
export const maxDuration = 120;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Lê o "aal" do token. Só é usado depois que o Supabase validou o token em getUser. */
function assurance(token: string) {
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).aal as string | undefined; } catch { return undefined; }
}

/**
 * Busca perfis do Instagram para a prospecção e grava os novos na tabela prospects.
 * Só para admin da plataforma com o código do autenticador (aal2), como o /admin.
 * mode "livre": cidades e profissões à escolha. mode "cidade": uma cidade da lista equilibrada.
 */
export async function POST(request: Request) {
  const key = process.env.SERPER_API_KEY;
  if (!key) return fail('Falta a chave SERPER_API_KEY no servidor.', 503);
  const body = await request.json().catch(() => ({}));
  const professions = (Array.isArray(body.professions) ? body.professions : PROSPECT_PROFESSION_IDS)
    .filter((p: string): p is ProspectProfessionId => (PROSPECT_PROFESSION_IDS as string[]).includes(p));
  if (!professions.length) return fail('Escolha pelo menos uma profissão.', 400);
  const rule: WhatsappRule = ['whatsapp', 'qualquer', 'nao'].includes(body.rule) ? body.rule : 'nao';

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // Modo demonstração (sem Supabase, só fora de produção): busca sem login e sem gravar.
  const demo = !url || !anon;
  if (demo && process.env.NODE_ENV === 'production') return fail('Supabase não configurado.', 503);

  let db: ReturnType<typeof createClient> | null = null;
  if (!demo) {
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return fail('Entre como admin para buscar.', 401);
    const token = authorization.slice(7);
    db = createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: authorization } } });
    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return fail('Sessão inválida. Entre novamente.', 401);
    const { data: admin } = await db.rpc('is_platform_admin');
    if (admin !== true) return fail('Esta conta não é administradora.', 403);
    if (assurance(token) !== 'aal2') return fail('Confirme o código do autenticador.', 403);
  }

  try {
    let result: { queries: number; found: Awaited<ReturnType<typeof searchFree>>['found'] };
    if (body.mode === 'cidade') {
      const region = PROSPECT_REGIONS.find(r => r.cities.some(c => c.name === body.city));
      const city = region?.cities.find(c => c.name === body.city);
      const target = Math.min(Math.max(Math.floor(Number(body.target) || 0), 1), 40);
      if (!region || !city) return fail('Cidade fora da lista de regiões.', 400);
      // Não repete quem já está na lista.
      const skip = new Set<string>(Array.isArray(body.skip) ? body.skip.map(String) : []);
      if (db) { const { data } = await db.from('prospects').select('username'); for (const r of (data ?? []) as { username: string }[]) skip.add(r.username); }
      result = await searchCity(key, { ...city, region: region.region, target }, professions, rule, skip);
    } else {
      const cities = String(body.cities ?? '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 5);
      const pages = Math.min(Math.max(Number(body.pages) || 2, 1), 4);
      result = await searchFree(key, cities, professions, rule, pages);
    }
    let added = result.found.length;
    if (db && result.found.length) {
      // Quem já está na lista fica como está (com o status que já tem).
      const { data, error } = await db.from('prospects').upsert(result.found as never, { onConflict: 'username', ignoreDuplicates: true }).select('username');
      if (error) return fail(/relation .*prospects/.test(error.message) ? 'Falta criar a tabela prospects no Supabase (seção 18 do schema-saude.sql).' : 'Não foi possível gravar a lista.', 500);
      added = data?.length ?? 0;
    }
    return NextResponse.json({ queries: result.queries, found: result.found, added });
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Erro na busca.', 502);
  }
}
