import { MAX_FOLLOWERS, PROSPECT_PROFESSIONS, Prospect, ProspectProfessionId, WhatsappRule, professionTargets } from '@/config/prospeccao';

/**
 * Busca de perfis do Instagram pelo Google (via Serper, serper.dev), filtrando por
 * cidade, profissão e WhatsApp na bio. Roda só no servidor: a chave SERPER_API_KEY
 * nunca vai para o navegador.
 */

type Found = Omit<Prospect, 'status' | 'sent_at' | 'found_at'>;
interface SerperItem { title?: string; link?: string; snippet?: string; displayedLink?: string }

const noAccent = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Formas de mandar para o WhatsApp, inclusive encurtadores e páginas de links.
const WHATS_LINK = /(wa\.me\/?\S*|api\.whatsapp\.com\S*|chat\.whatsapp\.com\S*|wa\.link\/\S+|whats\.link\/\S+|walink\.co\S*|zap\.ly\S*|zapr\.link\S*|whatsa\.me\S*|bit\.ly\/\S+|encurtador\.com\.br\/\S+|tinyurl\.com\/\S+|linktr\.ee\/\S+|beacons\.ai\/\S+|linkme\.bio\/\S+|linkbio\.co\/\S+|lnk\.bio\/\S+|taplink\.cc\/\S+|bio\.site\/\S+)/i;
const SCHEDULE_WORDS = /(whats\s*app|whatsapp|whats|zap|agende|agendamento|agendar|marque sua|marcar consulta)/i;
const WHATS_ONLY = /(wa\.me|api\.whatsapp|chat\.whatsapp|wa\.link|whats\.link|walink|zap\.ly|zapr\.link|whatsa\.me|whats\s*app|whatsapp)/i;
// Fora do público: médico psiquiatra (sem ser psicólogo), política, vaga de emprego.
const OUT_OF_SCOPE = /(candidat[oa] a|vereador|deputad[oa]|psiquiatra(?![^|]*psicolog)|\bvaga\b|estamos contratando)/i;

const RESERVED = new Set(['p', 'reel', 'reels', 'explore', 'stories', 'tv', 'accounts', 'about', 'legal', 'directory', 'popular', 'web']);

function userFromLink(link: string) {
  try {
    const u = new URL(link);
    if (!/(^|\.)instagram\.com$/.test(u.hostname)) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (!parts.length || RESERVED.has(parts[0].toLowerCase())) return null;
    if (parts.length > 1 && !['reels', 'tagged', 'guides'].includes(parts[1])) return null;
    return parts[0].toLowerCase();
  } catch { return null; }
}

// O Serper às vezes troca o endereço do Instagram por um link do Google (google.com/goto?url=...).
// Nesse caso o @ sai do título "Nome (@usuario)" ou do trecho.
const HANDLE = '([a-z0-9._]{2,30})';
function userFromResult(r: SerperItem) {
  const direct = userFromLink(r.link ?? '');
  if (direct) return direct;
  const t = r.title ?? '';
  const s = r.snippet ?? '';
  const fromTitle = t.match(new RegExp(`\\(@${HANDLE}\\)`, 'i'));
  if (fromTitle) return fromTitle[1].toLowerCase();
  // "963 followers · 693 following · 49 posts · @usuario: “bio”" ou "usuario. Nome|Psicóloga. 20 posts."
  const fromSnippet = s.match(new RegExp(`(?:posts|publicações)\\s*·\\s*@${HANDLE}:`, 'i'))
    || s.match(new RegExp(`^@?${HANDLE}\\.\\s`, 'i'))
    || s.match(new RegExp(`·\\s*@${HANDLE}[.:]\\s`, 'i'));
  if (!fromSnippet || fromSnippet[1].endsWith('.')) return null;
  // O trecho às vezes corta o @ ("terapeuta." de "@terapeuta.ameliacotta"): usa a versão longa se aparecer.
  const short = fromSnippet[1].toLowerCase();
  const long = `${t} ${s}`.match(new RegExp(`@(${escapeRe(short)}[a-z0-9._]+)`, 'i'));
  return long ? long[1].toLowerCase().replace(/\.$/, '') : short;
}

function isProfile(r: SerperItem) {
  if (userFromLink(r.link ?? '')) return true;
  if (/instagram\.com\/(p|reel|reels|tv)\//i.test(r.link ?? '')) return false;
  return /seguidores|followers/i.test(`${r.displayedLink ?? ''} ${(r.snippet ?? '').slice(0, 160)}`);
}

const ALIASES: Record<string, string[]> = {
  'sao paulo': ['sampa'], 'rio de janeiro': ['rj'], 'belo horizonte': ['bh'], 'porto alegre': ['poa'],
  florianopolis: ['floripa'], brasilia: ['df'], salvador: ['ssa'],
};

function mentionsCity(t: string, city: string) {
  const base = noAccent(city).trim();
  return [base, ...(ALIASES[base] ?? [])].some(f =>
    // Aceita "Salvador", "Salvador-BA"; recusa outra cidade com o mesmo começo, como "Salvador do Sul".
    new RegExp(`(^|[^a-z])${escapeRe(f)}(?![a-z])(?!\\s+d[oa]s?\\s+(sul|norte|oeste|leste|missoes))`).test(t));
}

// Tira a cidade quando ela é sobrenome ("Mario C. Salvador") ou parte do @, para não confundir pessoa com lugar.
// "Personal Trainer Salvador" e "Psicóloga em Salvador" continuam valendo.
const WORDS_BEFORE_CITY = /^(em|de|da|do|no|na|sou|personal|trainer|psicologa|psicologo|psicologia|terapeuta|psicoterapeuta|fisioterapeuta|fisio|fisioterapia|clinica|consultorio|atendimento|atendimentos|online|presencial|pilates|treino|educador|educadora|fisico|fisica)$/;
function withoutSurname(text: string, city: string, user: string) {
  let s = text.replace(new RegExp(`@?${escapeRe(user)}`, 'gi'), ' ');
  s = s.replace(new RegExp(`([A-ZÀ-Ý][a-zà-ÿ]+)(\\.?\\s+(?:[A-Z]\\.\\s+)?)(${escapeRe(city)})(?![a-zà-ÿ])`, 'g'),
    (m, before: string, middle: string) => WORDS_BEFORE_CITY.test(noAccent(before)) ? m : `${before}${middle}`);
  return s;
}

function phoneFrom(text: string) {
  const wa = text.match(/wa\.me\/(\+?\d{10,15})/i) || text.match(/phone=(\+?\d{10,15})/i);
  if (wa) return wa[1].replace(/\D/g, '');
  const tel = text.match(/(?:\+?55\s?)?\(?\b([1-9]{2})\)?\s?(9\s?\d{4})[\s.-]?(\d{4})\b/);
  return tel ? `55${(tel[1] + tel[2] + tel[3]).replace(/\D/g, '')}` : '';
}

/**
 * Seguidores que o Google mostra no resultado ("963 followers", "4.900 seguidores",
 * "Mais de 12,5 mil seguidores", "1.2M followers"). null quando não aparece.
 */
export function followersOf(r: SerperItem): number | null {
  for (const text of [r.displayedLink, r.snippet, r.title]) {
    const m = (text ?? '').match(/(\d[\d.,]*)\s*(k|mil|mi|m|milhão|milhões)?\s*\+?\s*(?:de\s+)?(?:seguidores|followers)/i);
    if (!m) continue;
    const unit = m[2]?.toLowerCase();
    if (!unit) return Number(m[1].replace(/\D/g, ''));
    return Math.round(Number(m[1].replace(',', '.')) * (unit === 'k' || unit === 'mil' ? 1e3 : 1e6));
  }
  return null;
}

/**
 * Diz se um resultado do Google passa nos filtros. Se a consulta pedia "wa.me" ou "whatsapp"
 * e o resultado é um perfil, o Google achou o termo na página, mesmo que o trecho cortado não mostre.
 */
export function evaluate(r: SerperItem, cities: string[], professions: ProspectProfessionId[], rule: WhatsappRule, query = ''): Found | null {
  const username = userFromResult(r);
  if (!username) return null;
  // Sem o número à vista não dá para garantir o limite: o perfil fica de fora.
  const followers = followersOf(r);
  if (followers === null || !(followers < MAX_FOLLOWERS)) return null;
  const profile = isProfile(r);
  const text = `${r.title ?? ''} ${r.snippet ?? ''}`;
  const t = noAccent(text);
  if (OUT_OF_SCOPE.test(text)) return null;
  if (cities.length && !cities.some(c => mentionsCity(noAccent(withoutSurname(text, c, username)), c))) return null;
  const matched = professions.filter(p => PROSPECT_PROFESSIONS[p].terms.some(k => t.includes(noAccent(k))));
  if (!matched.length) return null;

  const link = text.match(WHATS_LINK)?.[0] ?? '';
  const seen = WHATS_ONLY.test(text);
  const byQuery = profile && /wa\.me|whatsapp/i.test(query);
  const signal = seen ? 'whatsapp' : byQuery ? 'whatsapp-pagina' : link ? 'link' : SCHEDULE_WORDS.test(text) ? 'agende' : '';
  if (rule === 'whatsapp' && !seen && !byQuery) return null;
  if (rule === 'qualquer' && !signal) return null;

  const title = (r.title ?? '').replace(/\s+/g, ' ').replace(/\s*[•-]\s*Instagram.*$/i, '').trim();
  const name = title.replace(/\(@[^)]+\)/, '').replace(/\s*[|·•-]\s*$/, '').trim() || username;
  const bio = (r.snippet ?? '')
    .replace(/^.*?(posts|publicações)\s*·\s*@[a-z0-9._]+:\s*/i, '')
    .replace(/^[\d.,\sKkMm]+(seguidores|followers)[^:]*:\s*/i, '')
    .replace(/^["“]|["”]$/g, '').trim();

  return {
    username, name: name.slice(0, 200), profile_url: `https://www.instagram.com/${username}/`, bio: bio.slice(0, 1000),
    city: '', region: '', professions: matched.map(p => PROSPECT_PROFESSIONS[p].label), searched_as: '',
    signal, whatsapp_link: link.replace(/[).,;"”…]+$/, '').slice(0, 300), phone: phoneFrom(text), source: profile ? 'perfil' : 'publicacao',
  };
}

async function serper(key: string, q: string, page: number): Promise<SerperItem[]> {
  const res = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, gl: 'br', hl: 'pt-br', num: 10, page }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'Chave do Serper inválida.' : `O Serper respondeu ${res.status}.`);
  return (await res.json()).organic ?? [];
}

// "seguidores"/"followers" puxa páginas de perfil em vez de publicações.
const queryTail = (rule: WhatsappRule) => rule === 'nao' ? ['seguidores', 'whatsapp seguidores', 'followers'] : ['"wa.me"', 'whatsapp seguidores', 'agende whatsapp followers'];

/** Mantém a versão com mais informação quando o mesmo perfil aparece de novo. */
function better(a: Found, old?: Found) {
  return !old || (a.source === 'perfil' && old.source !== 'perfil') || (a.phone && !old.phone) || (!old.whatsapp_link && a.whatsapp_link) || a.bio.length > old.bio.length + 20;
}

/** Busca livre: uma ou mais cidades, todas as profissões marcadas. */
export async function searchFree(key: string, cities: string[], professions: ProspectProfessionId[], rule: WhatsappRule, pages: number) {
  const place = cities.length ? `(${cities.map(c => `"${c}"`).join(' OR ')})` : '';
  const found = new Map<string, Found>();
  let queries = 0;
  for (const p of professions) for (const term of PROSPECT_PROFESSIONS[p].search) for (const tail of queryTail(rule)) {
    const q = `site:instagram.com "${term}" ${place} ${tail}`.replace(/\s+/g, ' ').trim();
    for (let page = 1; page <= pages; page++) {
      const items = await serper(key, q, page);
      queries++;
      for (const it of items) {
        const a = evaluate(it, cities, professions, rule, q);
        if (a && better(a, found.get(a.username))) found.set(a.username, { ...a, city: cities[0] ?? '', searched_as: PROSPECT_PROFESSIONS[p].label });
      }
      if (items.length < 10) break;
    }
  }
  return { queries, found: [...found.values()] };
}

/**
 * Uma cidade da lista equilibrada: busca cada profissão até a cota dela e passa o que
 * faltar de uma profissão para as outras da mesma cidade. skip: @ que já estão na lista.
 */
export async function searchCity(key: string, city: { name: string; uf: string; region: string; target: number }, professions: ProspectProfessionId[], rule: WhatsappRule, skip: Set<string>) {
  const targets = professionTargets(city.target, professions);
  const out: Found[] = [];
  let queries = 0;
  const tryProfession = async (p: ProspectProfessionId, want: number) => {
    const got: Found[] = [];
    for (const term of PROSPECT_PROFESSIONS[p].search) for (const tail of queryTail(rule)) {
      for (let page = 1; page <= 2 && got.length < want; page++) {
        const q = `site:instagram.com "${term}" "${city.name}" ${tail}`;
        const items = await serper(key, q, page);
        queries++;
        for (const it of items) {
          const a = evaluate(it, [city.name], [p], rule, q);
          if (!a || skip.has(a.username)) continue;
          skip.add(a.username);
          got.push({ ...a, city: `${city.name}/${city.uf}`, region: city.region, searched_as: PROSPECT_PROFESSIONS[p].label });
          if (got.length >= want) break;
        }
        if (items.length < 10) break;
      }
      if (got.length >= want) return got;
    }
    return got;
  };
  let missing = 0;
  for (const p of professions) {
    if (!targets[p]) continue;
    const got = await tryProfession(p, targets[p]);
    out.push(...got);
    missing += targets[p] - got.length;
  }
  for (const p of professions) {
    if (missing <= 0) break;
    const extra = await tryProfession(p, missing);
    out.push(...extra);
    missing -= extra.length;
  }
  return { queries, found: out.slice(0, city.target) };
}
