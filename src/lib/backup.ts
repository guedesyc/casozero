import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Tabelas da cópia, com a chave usada para ler em páginas. A ordem é das que
 * dependem para as que são referidas: se algo for criado durante a leitura, o
 * registro referido ainda entra na cópia.
 */
export const BACKUP_TABLES = [
  ['note_access_log', 'id'], ['session_notes', 'id'], ['appointments', 'id'], ['patients', 'id'], ['triage_requests', 'id'],
  ['subscriptions', 'id'], ['stripe_webhook_events', 'id'], ['prospects', 'username'], ['platform_admins', 'user_id'], ['professionals', 'id'],
] as const;

type Row = Record<string, unknown>;
const PAGE = 1000;

async function readAll(db: SupabaseClient, table: string, key: string) {
  const rows: Row[] = [];
  for (let last: unknown; ;) {
    let query = db.from(table).select('*').order(key).limit(PAGE);
    if (last !== undefined) query = query.gt(key, last);
    const { data, error } = await query;
    // A lista de prospecção é opcional (seção 18 do schema): sem a tabela, a cópia segue. As demais são obrigatórias.
    if (error?.code === 'PGRST205' && table === 'prospects') return rows;
    if (error) throw new Error(`${table}: ${error.message}`);
    // Vai até a página vazia: o servidor pode devolver menos linhas do que o pedido.
    if (!data.length) return rows;
    rows.push(...data);
    last = data[data.length - 1][key];
  }
}

/** Contas de login, sem a senha (na restauração, cada pessoa cria uma senha nova). */
async function readUsers(db: SupabaseClient) {
  const users: Row[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`contas: ${error.message}`);
    if (!data.users.length) return users;
    users.push(...data.users.map(u => ({ id: u.id, email: u.email, confirmed: Boolean(u.email_confirmed_at), user_metadata: u.user_metadata, created_at: u.created_at })));
  }
}

/** Todo o banco em um texto JSON. Fotos e formulários anexados não entram (ficam no armazenamento). */
export async function collectBackup(db: SupabaseClient) {
  const tables: Record<string, Row[]> = {};
  for (const [table, key] of BACKUP_TABLES) tables[table] = await readAll(db, table, key);
  const users = await readUsers(db);
  return JSON.stringify({ format: 1, createdAt: new Date().toISOString(), users, tables });
}
