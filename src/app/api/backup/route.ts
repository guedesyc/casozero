import { NextResponse } from 'next/server';
import { collectBackup } from '@/lib/backup';
import { sealBackup } from '@/lib/backup-crypto';
import { recordJob } from '@/lib/jobs';
import { mailHtml, sendMail, serverConfigured, serviceClient } from '@/lib/mailer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Acima disso o e-mail costuma ser recusado: a falha gera aviso, em vez de sumir. */
const MAX_BYTES = 18 * 1024 * 1024;

/**
 * Cópia de segurança diária: lê o banco, criptografa e manda por e-mail. O pg_cron
 * chama de hora em hora; claim_backup só libera uma por dia (ou nova tentativa
 * depois de uma falha), então chamar de novo, por quem for, não gera outra cópia.
 * A resposta nunca traz dados.
 */
export async function POST() {
  const publicKey = process.env.BACKUP_PUBLIC_KEY;
  const to = process.env.BACKUP_EMAIL;
  if (!serverConfigured() || !publicKey || !to) return NextResponse.json({ status: 'desligado' });
  const db = serviceClient();
  const { data: claimed, error } = await db.rpc('claim_backup');
  if (error) { console.error('[backup] falha ao iniciar', error.message); return NextResponse.json({ status: 'erro' }, { status: 500 }); }
  if (!claimed) return NextResponse.json({ status: 'em dia' });
  try {
    const file = sealBackup(await collectBackup(db), publicKey);
    if (file.length > MAX_BYTES) throw new Error(`arquivo grande demais para e-mail (${Math.round(file.length / 1024 / 1024)} MB)`);
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const lines = ['Segue a cópia de segurança de hoje do CasoZero, criptografada.', 'Ela só abre com a sua chave privada. Guarde este e-mail e não encaminhe.'];
    await sendMail(to, `Cópia de segurança do CasoZero · ${day}`, lines.join('\n\n'), mailHtml(lines), [{ filename: `casozero-${day}.czbackup`, content: file }]);
    await recordJob(db, 'backup');
    return NextResponse.json({ status: 'ok' });
  } catch (failure) {
    const message = failure instanceof Error ? failure.message : 'erro desconhecido';
    console.error('[backup] falhou', message);
    await recordJob(db, 'backup', message);
    return NextResponse.json({ status: 'erro' }, { status: 500 });
  }
}
