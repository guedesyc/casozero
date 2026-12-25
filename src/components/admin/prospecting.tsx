'use client';
import { ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Download, ExternalLink, MessageCircle, RefreshCw, Search, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { FormError } from '@/components/panel/shell';
import {
  MAX_FOLLOWERS, PROSPECT_PROFESSIONS, PROSPECT_PROFESSION_IDS, PROSPECT_REGIONS, Prospect, ProspectProfessionId, ProspectStatus, WhatsappRule, cityTargets,
} from '@/config/prospeccao';

const MESSAGE_KEY = 'casozero-prospect-message';
const DEMO_KEY = 'casozero-prospects-demo';
const DEFAULT_MESSAGE = 'Oi, {nome}! Vi seu perfil e reparei que você agenda pelo WhatsApp. Imagino que vá muita conversa até marcar cada paciente, né?\n\nCriei o CasoZero para resolver isso: você manda um link, o paciente conta o que procura tratar e escolhe um horário livre na sua agenda. Você só confirma. Depois, cada sessão fica registrada numa caderneta, que mostra a evolução do paciente.\n\nÉ grátis para até 5 pacientes. Posso te mandar o link para você ver como fica a sua página?';

const STATUS_FILTERS: { id: ProspectStatus | 'todos'; label: string }[] = [
  { id: 'pendente', label: 'Pendentes' }, { id: 'enviado', label: 'Enviados' }, { id: 'respondeu', label: 'Responderam' },
  { id: 'descartado', label: 'Descartados' }, { id: 'todos', label: 'Todos' },
];
const SIGNAL_TEXT: Record<string, string> = { whatsapp: 'WhatsApp na bio', 'whatsapp-pagina': 'WhatsApp no perfil', link: 'Link na bio', agende: 'Fala em agendar' };
const ALL_CITIES = PROSPECT_REGIONS.flatMap(r => r.cities.map(c => c.name));

/** Primeiro nome para a mensagem, sem "Dra.", "Psi", "Personal Trainer"... */
const firstName = (name: string) => name.replace(/^(dra?\.?|psi\.?|prof\.?|personal(\s+trainer)?|fisio|psicóloga|psicólogo)\s+/i, '').split(/[\s|·•,-]+/)[0] ?? '';

/**
 * Onde a lista fica: na tabela prospects do Supabase (só admin com aal2) ou,
 * sem Supabase no computador, no navegador (modo demonstração).
 */
const store = {
  async list(): Promise<Prospect[]> {
    if (!supabase) return JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]');
    const { data, error } = await supabase.from('prospects').select('*').order('found_at', { ascending: true });
    if (error) throw new Error(/prospects/.test(error.message) ? 'Falta criar a tabela prospects no Supabase (seção 18 do schema-saude.sql).' : 'Não foi possível carregar a lista.');
    return data as Prospect[];
  },
  async add(rows: Prospect[]) {
    if (!supabase) {
      const now = await store.list();
      const have = new Set(now.map(p => p.username));
      localStorage.setItem(DEMO_KEY, JSON.stringify([...now, ...rows.filter(r => !have.has(r.username))]));
      return;
    }
    const { error } = await supabase.from('prospects').upsert(rows, { onConflict: 'username', ignoreDuplicates: true });
    if (error) throw new Error('Não foi possível gravar a lista.');
  },
  async update(username: string, patch: Partial<Prospect>) {
    if (!supabase) {
      const now = await store.list();
      localStorage.setItem(DEMO_KEY, JSON.stringify(now.map(p => p.username === username ? { ...p, ...patch } : p)));
      return;
    }
    const { error } = await supabase.from('prospects').update({ ...patch, updated_at: new Date().toISOString() }).eq('username', username);
    if (error) throw new Error('Não foi possível salvar o status.');
  },
};

async function callSearch(body: Record<string, unknown>) {
  const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
  const res = await fetch('/api/admin/prospeccao', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? 'Erro na busca.');
  return json as { queries: number; found: Omit<Prospect, 'status' | 'sent_at' | 'found_at'>[]; added: number };
}

const asProspect = (p: Omit<Prospect, 'status' | 'sent_at' | 'found_at'>): Prospect => ({ ...p, status: 'pendente', sent_at: null, found_at: new Date().toISOString() });

/** Aceita a lista do buscador antigo (lista.json, campos em português) ou uma exportação desta tela. */
function fromImport(raw: unknown): Prospect[] {
  const list = Array.isArray(raw) ? raw : (raw as { perfis?: unknown[] })?.perfis ?? [];
  return (list as Record<string, unknown>[]).map(r => {
    const username = String(r.username ?? r.usuario ?? '').toLowerCase().replace(/^@/, '');
    return {
      username, name: String(r.name ?? r.nome ?? username), profile_url: String(r.profile_url ?? r.perfil ?? `https://www.instagram.com/${username}/`),
      bio: String(r.bio ?? ''), city: String(r.city ?? r.cidade ?? ''), region: String(r.region ?? r.regiao ?? ''),
      professions: (r.professions ?? r.profissoes ?? []) as string[], searched_as: String(r.searched_as ?? r.profissaoBuscada ?? ''),
      signal: String(r.signal ?? r.sinal ?? ''), whatsapp_link: String(r.whatsapp_link ?? r.linkWhats ?? ''), phone: String(r.phone ?? r.telefone ?? ''),
      source: (r.source ?? r.origem) === 'publicacao' ? 'publicacao' : 'perfil', status: 'pendente', sent_at: null, found_at: new Date().toISOString(),
    } satisfies Prospect;
  }).filter(p => /^[a-z0-9._]{2,30}$/.test(p.username));
}

/** Prospecção pelo Instagram: monta a lista e acompanha os contatos feitos à mão. */
export function Prospecting() {
  const [rows, setRows] = useState<Prospect[]>([]);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [cities, setCities] = useState<string[]>(ALL_CITIES);
  const [professions, setProfessions] = useState<ProspectProfessionId[]>(PROSPECT_PROFESSION_IDS);
  const [total, setTotal] = useState(100);
  const [freeCities, setFreeCities] = useState('');
  const [rule, setRule] = useState<WhatsappRule>('nao');
  const [pages, setPages] = useState(2);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [status, setStatus] = useState<ProspectStatus | 'todos'>('pendente');
  const [region, setRegion] = useState('');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState('');

  const reload = useCallback(async () => {
    try { setRows(await store.list()); setError(''); } catch (e) { setError((e as Error).message); }
  }, []);

  useEffect(() => {
    void reload();
    const saved = localStorage.getItem(MESSAGE_KEY);
    if (saved) setMessage(saved);
  }, [reload]);

  const toggle = <T,>(list: T[], item: T) => list.includes(item) ? list.filter(x => x !== item) : [...list, item];

  async function buildBalanced() {
    if (!cities.length || !professions.length) { setError('Escolha pelo menos uma cidade e uma profissão.'); return; }
    setBusy(true); setError('');
    const targets = cityTargets(cities, Math.min(Math.max(total, 5), 200)).filter(c => c.target > 0);
    let added = 0; let queries = 0;
    try {
      for (const [i, c] of targets.entries()) {
        setProgress(`${c.name} (${i + 1} de ${targets.length})… ${added} perfis até agora`);
        const r = await callSearch({ mode: 'cidade', city: c.name, target: c.target, professions, rule: 'nao', skip: supabase ? [] : rows.map(p => p.username) });
        queries += r.queries;
        if (!supabase) await store.add(r.found.map(asProspect));
        added += supabase ? r.added : r.found.length;
        await reload();
      }
      setProgress(`Pronto: ${added} perfis novos em ${queries} consultas.`);
    } catch (e) { setError((e as Error).message); setProgress(''); }
    setBusy(false);
  }

  async function searchFree() {
    if (!professions.length) { setError('Escolha pelo menos uma profissão.'); return; }
    setBusy(true); setError(''); setProgress('Buscando… pode levar até um minuto.');
    try {
      const r = await callSearch({ mode: 'livre', cities: freeCities, professions, rule, pages });
      if (!supabase) await store.add(r.found.map(asProspect));
      await reload();
      setProgress(`${r.found.length} perfis passaram nos filtros (${supabase ? r.added : r.found.length} novos) em ${r.queries} consultas.`);
    } catch (e) { setError((e as Error).message); setProgress(''); }
    setBusy(false);
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const list = fromImport(JSON.parse(await file.text()));
      if (!list.length) { setError('Nenhum perfil no arquivo.'); return; }
      await store.add(list);
      await reload();
      setProgress(`${list.length} perfis lidos do arquivo. Quem já estava na lista ficou como estava.`);
    } catch (e) { setError(e instanceof SyntaxError ? 'O arquivo não é um JSON válido.' : (e as Error).message); }
  }

  async function setRowStatus(p: Prospect, next: ProspectStatus) {
    const patch: Partial<Prospect> = { status: next, ...(next === 'enviado' && !p.sent_at ? { sent_at: new Date().toISOString() } : {}) };
    setRows(list => list.map(r => r.username === p.username ? { ...r, ...patch } : r));
    try { await store.update(p.username, patch); } catch (e) { setError((e as Error).message); void reload(); }
  }

  async function copyMessage(p: Prospect) {
    await navigator.clipboard.writeText(message.replaceAll('{nome}', firstName(p.name)));
    setCopied(p.username);
    setTimeout(() => setCopied(c => c === p.username ? '' : c), 1500);
  }

  function downloadCsv() {
    const head = ['Nome', 'Usuário', 'Perfil', 'Região', 'Cidade', 'Profissões', 'WhatsApp', 'Link na bio', 'Bio', 'Status', 'Enviado em'];
    const lines = rows.map(p => [p.name, `@${p.username}`, p.profile_url, p.region, p.city, p.professions.join(' / '), p.phone, p.whatsapp_link, p.bio, p.status, p.sent_at ?? '']);
    const csv = [head, ...lines].map(l => l.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'prospeccao-instagram.csv';
    a.click();
  }

  const count = (s: ProspectStatus) => rows.filter(r => r.status === s).length;
  const regions = useMemo(() => [...new Set(rows.map(r => r.region).filter(Boolean))], [rows]);
  const q = query.trim().toLowerCase();
  const visible = rows.filter(r => (status === 'todos' || r.status === status) && (!region || r.region === region)
    && (!q || `${r.name} ${r.username} ${r.bio} ${r.city}`.toLowerCase().includes(q)));

  return <section className="page admin-overview">
    <div className="page-title"><div>
      <p className="eyebrow">{supabase ? 'Só admin' : 'Modo demonstração (lista salva neste navegador)'}</p>
      <h1>Prospecção pelo Instagram</h1>
      <p>Perfis públicos de psicologia, terapia, fisioterapia e educação física por cidade, sempre com menos de {MAX_FOLLOWERS.toLocaleString('pt-BR')} seguidores. A mensagem você manda à mão.</p>
    </div><div className="title-actions"><button className="secondary small" onClick={() => void reload()}><RefreshCw size={14} /> Atualizar</button></div></div>
    <FormError message={error} />

    <div className="metrics admin-metrics">
      <div className="metric"><span>Na lista</span><strong>{rows.length}</strong><p>{rows.filter(r => r.phone).length} com número</p></div>
      <div className="metric"><span>Pendentes</span><strong>{count('pendente')}</strong><p>a contatar</p></div>
      <div className="metric"><span>Enviados</span><strong>{count('enviado')}</strong><p>aguardando resposta</p></div>
      <div className="metric"><span>Responderam</span><strong>{count('respondeu')}</strong><p>{count('enviado') + count('respondeu') ? `${Math.round((count('respondeu') / (count('enviado') + count('respondeu'))) * 100)}% dos contatados` : '—'}</p></div>
    </div>

    <section className="block">
      <div className="block-head"><h2>Profissões</h2></div>
      <div className="chips">{PROSPECT_PROFESSION_IDS.map(p =>
        <button key={p} className={`chip ${professions.includes(p) ? 'on' : ''}`} onClick={() => setProfessions(list => toggle(list, p))}>{PROSPECT_PROFESSIONS[p].label}</button>)}</div>
    </section>

    <section className="block">
      <div className="block-head"><h2>Lista equilibrada por região</h2></div>
      <p className="muted prospect-hint">Capitais com mais profissionais de cada região. A cota segue o número de psicólogos inscritos no CFP (dez/2026), com um mínimo para Norte e Centro-Oeste. Em cada cidade: 35% psicologia, 25% fisioterapia, 20% educação física, 10% terapeuta e 10% psicoterapeuta. Não exige WhatsApp, só o perfil.</p>
      {PROSPECT_REGIONS.map(r => <div className="prospect-region" key={r.region}><b>{r.region}</b><div className="chips">{r.cities.map(c =>
        <button key={c.name} className={`chip ${cities.includes(c.name) ? 'on' : ''}`} onClick={() => setCities(list => toggle(list, c.name))}>{c.name}/{c.uf} · {c.quota}</button>)}</div></div>)}
      <div className="prospect-actions">
        <label className="field prospect-total"><span>Total</span><input type="number" min={5} max={200} value={total} onChange={e => setTotal(Number(e.target.value))} /></label>
        <button className="primary" disabled={busy} onClick={buildBalanced}>Montar lista equilibrada</button>
      </div>
      <p className="muted small-print">Cada cidade gasta de 6 a 40 consultas ao Serper. Quem já está na lista não se repete.</p>
    </section>

    <section className="block">
      <div className="block-head"><h2>Busca livre por cidade</h2></div>
      <div className="prospect-free">
        <label className="field"><span>Cidades (separe por vírgula)</span><input value={freeCities} onChange={e => setFreeCities(e.target.value)} placeholder="Salvador, Lauro de Freitas" /></label>
        <label className="field"><span>WhatsApp</span><select value={rule} onChange={e => setRule(e.target.value as WhatsappRule)}>
          <option value="nao">Tanto faz</option>
          <option value="whatsapp">Obrigatório (wa.me, api.whatsapp, &quot;WhatsApp&quot;)</option>
          <option value="qualquer">WhatsApp, encurtador ou &quot;agende&quot;</option>
        </select></label>
        <label className="field"><span>Profundidade</span><select value={pages} onChange={e => setPages(Number(e.target.value))}>
          <option value={1}>Rápida</option><option value={2}>Normal</option><option value={4}>Funda</option>
        </select></label>
        <button className="primary" disabled={busy} onClick={searchFree}><Search size={14} /> Buscar</button>
      </div>
      {progress && <p className="muted prospect-progress">{progress}</p>}
    </section>

    <section className="block">
      <details>
        <summary><b>Mensagem para copiar</b> <span className="muted">(clique para editar)</span></summary>
        <textarea className="prospect-message" value={message} onChange={e => { setMessage(e.target.value); localStorage.setItem(MESSAGE_KEY, e.target.value); }} />
        <p className="muted small-print"><b>{'{nome}'}</b> vira o primeiro nome da pessoa. A mensagem fica salva neste navegador.</p>
      </details>
    </section>

    <section className="block">
      <div className="block-head"><h2>Perfis ({visible.length})</h2></div>
      <div className="chips">{STATUS_FILTERS.map(f =>
        <button key={f.id} className={`chip ${status === f.id ? 'on' : ''}`} onClick={() => setStatus(f.id)}>{f.label} ({f.id === 'todos' ? rows.length : count(f.id)})</button>)}</div>
      <div className="prospect-tools">
        <label className="search admin-search"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar por nome, bio ou cidade" /></label>
        <select className="prospect-select" value={region} onChange={e => setRegion(e.target.value)}><option value="">Todas as regiões</option>{regions.map(r => <option key={r}>{r}</option>)}</select>
        <button className="secondary small" onClick={downloadCsv} disabled={!rows.length}><Download size={14} /> Baixar planilha</button>
        <label className="secondary small prospect-upload"><Upload size={14} /> Importar lista (.json)<input type="file" accept=".json,application/json" onChange={importFile} hidden /></label>
      </div>
      <div className="report-table-wrap"><table className="report-table admin-table prospect-table">
        <thead><tr><th>Profissional</th><th>Cidade</th><th>Bio</th><th>Contato</th><th>Ações</th></tr></thead>
        <tbody>{visible.map(p => <tr key={p.username} className={`prospect-${p.status}`}>
          <td><strong>{p.name}</strong><small>@{p.username}</small><small>{p.professions.join(' · ')}</small></td>
          <td>{p.city || '—'}<small>{p.region}</small></td>
          <td className="prospect-bio">{p.bio}</td>
          <td>{p.signal && <span className="prospect-signal">{SIGNAL_TEXT[p.signal] ?? p.signal}</span>}
            {p.phone && <small>+{p.phone}</small>}{p.whatsapp_link && <small>{p.whatsapp_link.slice(0, 40)}</small>}</td>
          <td><div className="prospect-row-actions">
            <a className="text-link" href={p.profile_url} target="_blank" rel="noreferrer">Abrir perfil <ExternalLink size={12} /></a>
            {p.phone && <a className="text-link" href={`https://wa.me/${p.phone}`} target="_blank" rel="noreferrer"><MessageCircle size={12} /> WhatsApp</a>}
            <button className="text-link" onClick={() => void copyMessage(p)}><Copy size={12} /> {copied === p.username ? 'Copiada' : 'Copiar mensagem'}</button>
            <select className="prospect-select" value={p.status} onChange={e => void setRowStatus(p, e.target.value as ProspectStatus)} aria-label={`Status de @${p.username}`}>
              <option value="pendente">Pendente</option><option value="enviado">Enviei</option><option value="respondeu">Respondeu</option><option value="descartado">Descartar</option>
            </select>
          </div></td>
        </tr>)}</tbody>
      </table></div>
      {!visible.length && <p className="muted empty-list">{rows.length ? 'Nenhum perfil neste filtro.' : 'Monte a lista equilibrada ou importe o arquivo lista.json.'}</p>}
      <p className="muted small-print">Envie poucas mensagens por dia e só uma vez para quem não respondeu, para o Instagram não limitar a conta.</p>
    </section>
  </section>;
}
