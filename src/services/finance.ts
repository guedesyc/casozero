import { parseMoney } from '@/config/plans';
import { Appointment, Patient } from '@/types';
import type { ClinicData } from './clinic';
import { isPast } from './scheduling';

/** Situação de um atendimento para o Financeiro. */
export type FinanceState = 'done' | 'planned' | 'unrecorded' | 'missed';
/** `received`: já pago; `open`: realizado e ainda não pago; `expected`: marcado, ainda vai acontecer. */
export interface FinanceLine { appointment: Appointment; value?: number; state: FinanceState; received: number; open: number; expected: number }
export interface PatientFinance { patient: Patient; price?: number; done: number; planned: number; missed: number; received: number; open: number; expected: number }

/** Valor da sessão: o do paciente ou, sem ele, o padrão da conta. */
export const sessionPriceOf = (data: ClinicData, patientId?: string) =>
  data.patients.find(p => p.id === patientId)?.sessionPrice ?? parseMoney(data.account.sessionPrice);

/** Valor da triagem: preço do serviço escolhido no pedido ou, sem ele, o padrão da conta. */
export function triagePriceOf(data: ClinicData, requestId?: string) {
  const service = data.requests.find(r => r.id === requestId)?.service?.trim();
  const price = service ? data.professional.services.find(s => s.name.trim() === service)?.price : undefined;
  return parseMoney(price) ?? parseMoney(data.account.triagePrice);
}

const stateOf = (a: Appointment): FinanceState =>
  a.status === 'done' ? 'done' : a.status === 'missed' ? 'missed' : isPast(a.date, a.time) ? 'unrecorded' : 'planned';

/** Sinal da triagem já confirmado. Sem valor de sinal na conta, o PIX pedido foi o da triagem inteira. */
function depositOf(data: ClinicData, a: Appointment, value: number) {
  if (a.kind !== 'triage' || !data.requests.find(r => r.id === a.requestId)?.paidAt) return 0;
  return Math.min(parseMoney(data.account.signalAmount) ?? value, value);
}

/** Quanto deste atendimento já entrou, está em aberto ou ainda vai acontecer. */
export function financeLine(data: ClinicData, a: Appointment): FinanceLine {
  const price = a.kind === 'triage' ? triagePriceOf(data, a.requestId) : sessionPriceOf(data, a.patientId);
  const state = stateOf(a);
  // O valor de uma sessão paga não muda quando o preço do paciente é reajustado.
  if (a.paidAt) { const paid = a.paidAmount ?? price; return { appointment: a, value: paid, state, received: paid ?? 0, open: 0, expected: 0 }; }
  const received = depositOf(data, a, price ?? 0);
  const rest = (price ?? 0) - received;
  return { appointment: a, value: price, state, received, open: state === 'done' ? rest : 0, expected: state === 'planned' || state === 'unrecorded' ? rest : 0 };
}

/** Marca (ou desmarca) atendimentos já ocorridos como pagos, guardando o valor daquele momento. */
export function setPaid(data: ClinicData, appointmentIds: string[], paid: boolean) {
  for (const a of data.appointments) {
    if (!appointmentIds.includes(a.id) || (a.status !== 'done' && a.status !== 'missed')) continue;
    if (!paid) { a.paidAt = undefined; a.paidAmount = undefined; continue; }
    if (a.paidAt) continue;
    a.paidAmount = financeLine(data, a).value;
    a.paidAt = new Date().toISOString();
  }
}

export interface Debt { key: string; name: string; phone?: string; patientId?: string; requestId?: string; lines: FinanceLine[]; total: number }

/** Quem tem atendimento realizado e não pago, em qualquer mês. O mais antigo primeiro. */
export function openDebts(data: ClinicData): Debt[] {
  const debts = new Map<string, Debt>();
  for (const a of data.appointments) {
    if (a.status !== 'done') continue;
    const line = financeLine(data, a);
    if (line.open <= 0) continue;
    const request = data.requests.find(r => r.id === a.requestId);
    const patient = data.patients.find(p => p.id === (a.patientId ?? request?.patientId));
    const key = patient?.id ?? a.requestId ?? a.id;
    const debt = debts.get(key) ?? { key, name: patient?.name ?? a.title, phone: patient?.phone ?? request?.phone, patientId: patient?.id, requestId: a.requestId, lines: [], total: 0 };
    debt.lines.push(line);
    debt.total += line.open;
    debts.set(key, debt);
  }
  const when = (l: FinanceLine) => `${l.appointment.date}${l.appointment.time}`;
  for (const debt of debts.values()) debt.lines.sort((a, b) => when(a).localeCompare(when(b)));
  return [...debts.values()].sort((a, b) => when(a.lines[0]).localeCompare(when(b.lines[0])));
}

/**
 * Resumo de um mês ("2026-10"), pela data do atendimento: pagos entram como recebido,
 * realizados sem pagamento como em aberto e os demais como marcados. Cancelados ficam de fora.
 */
export function monthFinance(data: ClinicData, month: string) {
  const lines: FinanceLine[] = data.appointments
    .filter(a => a.date.startsWith(month) && a.status !== 'canceled')
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
    .map(a => financeLine(data, a));
  const sum = (key: 'received' | 'open' | 'expected') => lines.reduce((total, l) => total + l[key], 0);
  const missed = lines.filter(l => l.state === 'missed');

  const byPatient = new Map<string, PatientFinance>();
  for (const l of lines) {
    if (l.appointment.kind !== 'session' || !l.appointment.patientId) continue;
    const patient = data.patients.find(p => p.id === l.appointment.patientId);
    if (!patient) continue;
    const row = byPatient.get(patient.id) ?? { patient, price: sessionPriceOf(data, patient.id), done: 0, planned: 0, missed: 0, received: 0, open: 0, expected: 0 };
    if (l.state === 'done') row.done++; else if (l.state === 'missed') row.missed++; else row.planned++;
    row.received += l.received; row.open += l.open; row.expected += l.expected;
    byPatient.set(patient.id, row);
  }

  return {
    lines,
    received: sum('received'),
    open: sum('open'),
    expected: sum('expected'),
    missedCount: missed.length,
    missedValue: missed.reduce((total, l) => total + (l.value ?? 0) - l.received, 0),
    unrecorded: lines.filter(l => l.state === 'unrecorded').length,
    withoutPrice: lines.filter(l => l.value === undefined && l.state !== 'missed').length,
    triages: lines.filter(l => l.appointment.kind === 'triage'),
    patients: [...byPatient.values()].sort((a, b) => a.patient.name.localeCompare(b.patient.name, 'pt-BR')),
  };
}
