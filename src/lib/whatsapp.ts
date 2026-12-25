/** Link que abre o WhatsApp com a mensagem pronta. O envio é sempre feito pela profissional. */
export function whatsappLink(phone: string, text: string) {
  const digits = phone.replace(/\D/g, '');
  const number = digits.length >= 12 && digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
export const openWhatsapp = (phone: string, text: string) => window.open(whatsappLink(phone, text), '_blank', 'noopener');
