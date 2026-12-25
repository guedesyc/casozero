/** Profissões buscadas na prospecção do Instagram (/admin/prospeccao). */
export const PROSPECT_PROFESSIONS = {
  psicologia: { label: 'Psicologia', search: ['psicóloga', 'psicólogo'], terms: ['psicolog', 'psicanalis', 'crp'] },
  terapia: { label: 'Terapia / Terapeuta', search: ['terapeuta', 'terapia'], terms: ['terapeut', 'terapia', 'tcc', 'neuropsic'] },
  psicoterapia: { label: 'Psicoterapeuta', search: ['psicoterapeuta'], terms: ['psicoterap'] },
  fisioterapia: { label: 'Fisioterapeuta', search: ['fisioterapeuta'], terms: ['fisioterap', 'fisio ', 'crefito', 'pilates'] },
  educacao_fisica: { label: 'Educador físico / Personal', search: ['personal trainer', 'educador físico'], terms: ['educador fisic', 'educadora fisic', 'educacao fisica', 'personal', 'cref'] },
} as const;

export type ProspectProfessionId = keyof typeof PROSPECT_PROFESSIONS;
export const PROSPECT_PROFESSION_IDS = Object.keys(PROSPECT_PROFESSIONS) as ProspectProfessionId[];

/** Divisão da cota de cada cidade entre as profissões (psicologia é a maior categoria). */
export const PROFESSION_WEIGHT: Record<ProspectProfessionId, number> = {
  psicologia: 0.35, fisioterapia: 0.25, educacao_fisica: 0.2, terapia: 0.1, psicoterapia: 0.1,
};

export interface ProspectCity { name: string; uf: string; quota: number }

/**
 * Cidades por região, com a cota numa lista de 100. Proporcional aos psicólogos inscritos
 * no CFP (dez/2026: Sudeste 52%, Nordeste 19%, Sul 16%, Centro-Oeste 8%, Norte 4,5%),
 * com mínimo maior para Norte e Centro-Oeste para a lista não ficar só no Sudeste.
 */
export const PROSPECT_REGIONS: { region: string; cities: ProspectCity[] }[] = [
  { region: 'Sudeste', cities: [{ name: 'São Paulo', uf: 'SP', quota: 14 }, { name: 'Rio de Janeiro', uf: 'RJ', quota: 10 }, { name: 'Belo Horizonte', uf: 'MG', quota: 10 }] },
  { region: 'Nordeste', cities: [{ name: 'Salvador', uf: 'BA', quota: 8 }, { name: 'Recife', uf: 'PE', quota: 8 }, { name: 'Fortaleza', uf: 'CE', quota: 7 }] },
  { region: 'Sul', cities: [{ name: 'Curitiba', uf: 'PR', quota: 7 }, { name: 'Porto Alegre', uf: 'RS', quota: 7 }, { name: 'Florianópolis', uf: 'SC', quota: 6 }] },
  { region: 'Centro-Oeste', cities: [{ name: 'Brasília', uf: 'DF', quota: 7 }, { name: 'Goiânia', uf: 'GO', quota: 6 }] },
  { region: 'Norte', cities: [{ name: 'Belém', uf: 'PA', quota: 5 }, { name: 'Manaus', uf: 'AM', quota: 5 }] },
];

/** Reescala as cotas das cidades escolhidas para somar o total pedido. */
export function cityTargets(chosen: string[], total: number) {
  const all = PROSPECT_REGIONS.flatMap(r => r.cities.map(c => ({ ...c, region: r.region }))).filter(c => chosen.includes(c.name));
  const sum = all.reduce((s, c) => s + c.quota, 0);
  let left = total;
  return all.map((c, i) => {
    const target = i === all.length - 1 ? left : Math.round((c.quota / sum) * total);
    left -= target;
    return { ...c, target: Math.max(0, target) };
  });
}

/** Divide a cota de uma cidade entre as profissões, somando exatamente a cota. */
export function professionTargets(quota: number, professions: ProspectProfessionId[]) {
  const sum = professions.reduce((s, p) => s + PROFESSION_WEIGHT[p], 0);
  const rows = professions.map(p => { const v = (quota * PROFESSION_WEIGHT[p]) / sum; return { p, n: Math.floor(v), rest: v - Math.floor(v) }; });
  let missing = quota - rows.reduce((s, r) => s + r.n, 0);
  for (const r of [...rows].sort((a, b) => b.rest - a.rest)) { if (missing-- <= 0) break; r.n++; }
  return Object.fromEntries(rows.map(r => [r.p, r.n])) as Record<ProspectProfessionId, number>;
}

/** Só entram na lista perfis com menos seguidores do que isto. */
export const MAX_FOLLOWERS = 5000;

export type ProspectStatus = 'pendente' | 'enviado' | 'respondeu' | 'descartado';
export type WhatsappRule = 'whatsapp' | 'qualquer' | 'nao';

/** Um perfil achado, no formato da tabela prospects. */
export interface Prospect {
  username: string; name: string; profile_url: string; bio: string;
  city: string; region: string; professions: string[]; searched_as: string;
  signal: string; whatsapp_link: string; phone: string; source: 'perfil' | 'publicacao';
  status: ProspectStatus; sent_at: string | null; found_at: string;
}
