import { constants, createCipheriv, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';

/** Início de todo arquivo de cópia; scripts/backup.mjs confere antes de abrir. */
export const BACKUP_MAGIC = 'CZBK1\n';

/**
 * Compacta e criptografa a cópia. O servidor só tem a chave pública: ele fecha o
 * arquivo, mas não consegue abrir. Só a chave privada, guardada fora daqui, abre.
 * Formato: CZBK1\n | tamanho da chave (2 bytes) | chave AES cifrada em RSA | iv (12) | selo (16) | conteúdo.
 */
export function sealBackup(content: string, publicKeyBase64: string): Buffer {
  const publicKey = createPublicKey({ key: Buffer.from(publicKeyBase64, 'base64'), format: 'der', type: 'spki' });
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(gzipSync(Buffer.from(content, 'utf8'))), cipher.final()]);
  const wrapped = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
  const size = Buffer.alloc(2);
  size.writeUInt16BE(wrapped.length);
  return Buffer.concat([Buffer.from(BACKUP_MAGIC), size, wrapped, iv, cipher.getAuthTag(), body]);
}
