/**
 * Cópia de segurança: criar as chaves, abrir um arquivo e recriar as contas.
 *
 *   node scripts/backup.mjs chaves <pasta>
 *   node scripts/backup.mjs abrir <arquivo.czbackup> <chave-privada.pem> <pasta>
 *   DESTINO_URL=… DESTINO_SECRET=… node scripts/backup.mjs contas <pasta> --confirmo
 *
 * As pastas ficam FORA do projeto: o repositório é público.
 */
import { constants, createDecipheriv, createPrivateKey, generateKeyPairSync, privateDecrypt, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const MAGIC = Buffer.from('CZBK1\n');
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fail = message => { console.error(message); process.exit(1); };
const [command, ...args] = process.argv.slice(2);

function outside(folder) {
  if (!folder) fail('Informe a pasta.');
  const path = resolve(folder);
  if (!relative(REPO, path).startsWith('..')) fail('Escolha uma pasta fora do projeto: o repositório é público.');
  mkdirSync(path, { recursive: true, mode: 0o700 });
  return path;
}
/** Grava só para o dono do computador e nunca por cima de um arquivo existente. */
function save(path, content) {
  if (existsSync(path)) fail(`Já existe: ${path}. Nada foi alterado.`);
  writeFileSync(path, content, { mode: 0o600 });
}

function open(file, keyFile) {
  const data = readFileSync(file);
  if (!data.subarray(0, MAGIC.length).equals(MAGIC)) fail('Este arquivo não é uma cópia do CasoZero.');
  let at = MAGIC.length;
  const take = size => data.subarray(at, at += size);
  const wrapped = take(take(2).readUInt16BE());
  const iv = take(12); const tag = take(16); const body = data.subarray(at);
  try {
    const key = privateDecrypt({ key: createPrivateKey(readFileSync(keyFile)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, wrapped);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return JSON.parse(gunzipSync(Buffer.concat([decipher.update(body), decipher.final()])).toString('utf8'));
  } catch { fail('Não abriu: a chave não é a desta cópia ou o arquivo está danificado.'); }
}

/** SQL que devolve as tabelas. Gatilhos e referências ficam desligados só durante a carga. */
function toSql(backup) {
  const generated = { appointments: ['starts_at', 'ends_at'] };
  const parts = ['begin;', 'set local session_replication_role = replica;'];
  for (const [table, rows] of Object.entries(backup.tables)) {
    if (!rows.length) continue;
    const columns = [...new Set(rows.flatMap(row => Object.keys(row)))].filter(c => !generated[table]?.includes(c)).map(c => `"${c}"`).join(', ');
    const tag = `$cz${randomBytes(8).toString('hex')}$`;
    parts.push(`insert into public.${table} (${columns}) overriding system value\n  select ${columns} from jsonb_populate_recordset(null::public.${table}, ${tag}${JSON.stringify(rows)}${tag}::jsonb)\n  on conflict do nothing;`);
  }
  parts.push("select setval(pg_get_serial_sequence('public.note_access_log', 'id'), coalesce((select max(id) from public.note_access_log), 0) + 1, false);", 'commit;');
  return parts.join('\n\n') + '\n';
}

if (command === 'chaves') {
  const folder = outside(args[0]);
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
  save(join(folder, 'casozero-chave-privada.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }));
  save(join(folder, 'BACKUP_PUBLIC_KEY.txt'), publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
  console.log(`Chaves criadas em ${folder}.
- BACKUP_PUBLIC_KEY.txt: copie o conteúdo para a variável BACKUP_PUBLIC_KEY na Hostinger.
- casozero-chave-privada.pem: guarde em dois lugares seguros. Sem ela, nenhuma cópia abre. Não mande por mensagem.`);
} else if (command === 'abrir') {
  const [file, keyFile, target] = args;
  if (!file || !keyFile) fail('Informe o arquivo da cópia e a chave privada.');
  const folder = outside(target);
  const backup = open(file, keyFile);
  save(join(folder, 'dados.json'), JSON.stringify(backup, null, 1));
  save(join(folder, 'restaurar.sql'), toSql(backup));
  console.log(`Cópia de ${new Date(backup.createdAt).toLocaleString('pt-BR')} aberta em ${folder}`);
  console.log(`  contas: ${backup.users.length}`);
  for (const [table, rows] of Object.entries(backup.tables)) console.log(`  ${table}: ${rows.length}`);
  console.log('Atenção: estes arquivos têm dados de saúde sem proteção. Apague quando terminar.');
} else if (command === 'contas') {
  const { DESTINO_URL: url, DESTINO_SECRET: secret } = process.env;
  if (!args[0] || !url || !secret) fail('Informe a pasta da cópia aberta e as variáveis DESTINO_URL e DESTINO_SECRET.');
  const { users } = JSON.parse(readFileSync(join(resolve(args[0]), 'dados.json'), 'utf8'));
  if (!args.includes('--confirmo')) fail(`Vai criar ${users.length} conta(s) em ${new URL(url).host}. Rode de novo com --confirmo.`);
  const { createClient } = await import('@supabase/supabase-js');
  const { auth } = createClient(url, secret, { auth: { persistSession: false } });
  let failed = 0;
  for (const user of users) {
    // Mesmo id, para os dados continuarem ligados à conta. Sem senha: usar "Esqueci a senha".
    const { error } = await auth.admin.createUser({ id: user.id, email: user.email, email_confirm: user.confirmed, user_metadata: user.user_metadata });
    if (error) { failed++; console.error(`  ${user.id}: ${error.message}`); }
  }
  console.log(`${users.length - failed} conta(s) criadas, ${failed} com erro.`);
  if (failed) process.exit(1);
} else fail('Use: chaves, abrir ou contas. Veja o começo deste arquivo.');
