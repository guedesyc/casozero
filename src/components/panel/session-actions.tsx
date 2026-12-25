'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Check, MessageCircle } from 'lucide-react';
import { PROFESSIONS } from '@/config/professions';
import { addDays, formatLong, today } from '@/lib/dates';
import { openWhatsapp } from '@/lib/whatsapp';
import { ClinicData, markWhatsappReminder, rescheduleSession, useClinic } from '@/services/clinic';
import { financeLine, setPaid } from '@/services/finance';
import { Appointment } from '@/types';
import { Block, FormError, initials } from './shell';
import { Dialog } from './requests';

type Update = ReturnType<typeof useClinic>['update'];
const firstName = (name: string) => name.trim().split(/\s+/)[0];
/** Para o paciente, a triagem é a primeira consulta. */
const nounOf = (data: ClinicData, a: Appointment) => a.kind === 'triage' ? 'consulta' : PROFESSIONS[data.professional.profession].sessionNoun;
const phoneOf = (data: ClinicData, a: Appointment) => data.patients.find(p => p.id === a.patientId)?.phone ?? data.requests.find(r => r.id === a.requestId)?.phone;

/** Marca um atendimento que já aconteceu como pago. Some quando não há valor definido. */
export function PaidToggle({ appointment, data, update }: { appointment: Appointment; data: ClinicData; update: Update }) {
  if (appointment.status !== 'done' && appointment.status !== 'missed') return null;
  const line = financeLine(data, appointment);
  if (!line.value) return null;
  if (appointment.paidAt) return <button className="paid-toggle paid" aria-pressed onClick={() => { if (confirm('Desfazer o pagamento deste atendimento?')) update(d => setPaid(d, [appointment.id], false)); }} title="Clique para desfazer"><Check size={13} /> Pago</button>;
  if (appointment.status === 'done' && line.open <= 0) return <span className="paid-toggle paid"><Check size={13} /> Pago</span>;
  return <button className="paid-toggle" aria-pressed={false} onClick={() => update(d => setPaid(d, [appointment.id], true))}>Marcar pago</button>;
}

/** Remarca uma única sessão, com a opção de já abrir o aviso no WhatsApp. */
export function RescheduleDialog({ appointment, data, update, close }: { appointment: Appointment; data: ClinicData; update: Update; close: () => void }) {
  const [date, setDate] = useState(appointment.date > today() ? appointment.date : today());
  const [time, setTime] = useState(appointment.time);
  const [error, setError] = useState('');
  const noun = nounOf(data, appointment);
  const phone = phoneOf(data, appointment);
  const save = (notify: boolean) => {
    const result = update(d => rescheduleSession(d, appointment.id, date, time));
    if (result.error) { setError(result.error); return; }
    // No mesmo clique, para o navegador não bloquear a janela.
    if (notify && phone) openWhatsapp(phone, `Olá, ${firstName(appointment.title)}! Aqui é ${firstName(data.professional.name)}. Sua ${noun} de ${formatLong(appointment.date)}, às ${appointment.time}, mudou para ${formatLong(date)}, às ${time}.\n\nSe esse horário não funcionar para você, me avise por aqui.`);
    close();
  };
  return <Dialog title={`Remarcar ${noun}`} close={close}>
    <p className="muted">{appointment.title}: {formatLong(appointment.date)}, às {appointment.time}. Só esta {noun} muda; o horário fixo continua igual.</p>
    <div className="field-row"><label className="field"><span>Novo dia</span><input type="date" min={today()} value={date} onChange={e => { setDate(e.target.value); setError(''); }} /></label><label className="field"><span>Horário</span><input type="time" value={time} onChange={e => { setTime(e.target.value); setError(''); }} /></label></div>
    <div className="stack-buttons">
      {phone && <button className="primary full" disabled={!date || !time} onClick={() => save(true)}><MessageCircle size={16} /> Remarcar e avisar no WhatsApp</button>}
      <button className="secondary full" disabled={!date || !time} onClick={() => save(false)}>Só remarcar</button>
    </div>
    <FormError message={error} />
  </Dialog>;
}

/** Atendimentos do próximo dia com agenda (até 3 dias à frente), com o lembrete pronto no WhatsApp. */
export function ReminderBlock({ data, update }: { data: ClinicData; update: Update }) {
  const scheduled = data.appointments.filter(a => a.status === 'scheduled');
  const day = [1, 2, 3].map(n => addDays(today(), n)).find(date => scheduled.some(a => a.date === date));
  if (!day) return null;
  const items = scheduled.filter(a => a.date === day).sort((a, b) => a.time.localeCompare(b.time));
  const tomorrow = day === addDays(today(), 1);
  const send = (a: Appointment, phone: string) => {
    openWhatsapp(phone, `Olá, ${firstName(a.title)}! Aqui é ${firstName(data.professional.name)}. Passando para lembrar da sua ${nounOf(data, a)} ${tomorrow ? 'amanhã, ' : 'de '}${formatLong(day)}, às ${a.time}.\n\nSe não puder comparecer, me avise por aqui, por favor.`);
    update(d => markWhatsappReminder(d, a.id));
  };
  return <Block title={tomorrow ? 'Lembretes de amanhã' : `Lembretes de ${formatLong(day)}`} className="spaced">
    <p className="muted">O botão abre o WhatsApp com a mensagem pronta. Você confere e envia.</p>
    {items.map(a => {
      const phone = phoneOf(data, a);
      const awaiting = data.requests.find(r => r.id === a.requestId)?.status === 'awaiting_payment';
      return <div className="appt-row reminder-row" key={a.id}>
        <div className="appt-time"><strong>{a.time}</strong></div>
        <span className="appt-who"><span className="initials">{initials(a.title)}</span><span><strong>{a.title}</strong><small>{a.kind === 'triage' ? 'Triagem' : 'Sessão'}{a.whatsappAt && ' · lembrete aberto no WhatsApp'}</small></span></span>
        <div className="appt-actions">{awaiting
          ? <Link className="text-link" href={`/app/solicitacoes/detalhe/?id=${a.requestId}`}>Aguardando o sinal</Link>
          : phone && <button className="secondary small" onClick={() => send(a, phone)}><MessageCircle size={14} /> {a.whatsappAt ? 'Abrir de novo' : 'Lembrar'}</button>}</div>
      </div>;
    })}
  </Block>;
}
