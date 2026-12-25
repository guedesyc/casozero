import type { SupabaseClient } from '@supabase/supabase-js';

/** Tarefas automáticas acompanhadas em `system_jobs` (só o servidor lê e escreve). */
export type JobName = 'lembretes' | 'backup';

/** Anota se a tarefa deu certo. Nunca interrompe a tarefa por causa da anotação. */
export async function recordJob(db: SupabaseClient, name: JobName, failure?: string) {
  const now = new Date().toISOString();
  const row: Record<string, unknown> = failure ? { name, last_error: failure.slice(0, 300), last_error_at: now } : { name, last_ok: now, last_error: null };
  const { error } = await db.from('system_jobs').upsert(row);
  if (error) console.error('[jobs] falha ao anotar', name, error.message);
}
