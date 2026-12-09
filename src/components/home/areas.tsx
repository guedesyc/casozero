'use client';

import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';

const AREAS = [
  { id: 'nutricao', label: 'Nutrição', council: 'CRN', photo: 'foto-nutricao', alt: 'Nutricionista montando um plano alimentar na consulta', specialties: ['Clínica', 'Esportiva', 'Materno-infantil', 'Comportamental', 'Funcional', 'Vegetariana / vegana', 'Oncológica'] },
  { id: 'psicologia', label: 'Psicologia', council: 'CRP', photo: 'foto-psicologia', alt: 'Psicóloga conversando com uma paciente no consultório', specialties: ['TCC', 'Psicanálise', 'Gestalt-terapia', 'Humanista', 'Sistêmica', 'Esquematerapia', 'Neuropsicologia'] },
  { id: 'fisioterapia', label: 'Fisioterapia', council: 'CREFITO', photo: 'foto-fisioterapia', alt: 'Fisioterapeuta avaliando o joelho de um paciente', specialties: ['Ortopédica', 'Esportiva', 'Neurofuncional', 'Respiratória', 'Pélvica', 'Pilates clínico', 'RPG'] },
  { id: 'fonoaudiologia', label: 'Fonoaudiologia', council: 'CRFa', photo: 'foto-fonoaudiologia', alt: 'Fonoaudióloga fazendo um exercício com uma criança', specialties: ['Linguagem', 'Voz', 'Motricidade orofacial', 'Audiologia', 'Disfagia', 'Fluência'] },
  { id: 'educacao-fisica', label: 'Educação física', council: 'CREF', photo: 'foto-educacao-fisica', alt: 'Personal trainer orientando uma aluna no treino', specialties: ['Personal trainer', 'Musculação', 'Funcional', 'Pilates', 'Corrida', 'Exercício para idosos'] },
];

export function HomeAreas() {
  const [active, setActive] = useState(AREAS[0].id);
  const area = AREAS.find(a => a.id === active)!;
  return <div className="hz-areas">
    <div className="hz-area-tabs" role="tablist" aria-label="Profissões">
      {AREAS.map(a => <button key={a.id} type="button" role="tab" id={`tab-${a.id}`} aria-selected={a.id === active} aria-controls="hz-area-panel" className={a.id === active ? 'is-on' : ''} onClick={() => setActive(a.id)}>
        {a.label} <span>({a.council})</span><ArrowUpRight size={15} aria-hidden="true" />
      </button>)}
    </div>
    <div className="hz-area-card" role="tabpanel" id="hz-area-panel" aria-labelledby={`tab-${area.id}`}>
      <p className="hz-mono">Página personalizada</p>
      <h3>{area.label} <span>({area.council})</span></h3>
      <p className="hz-mono hz-rule">Especialidades</p>
      <ul className="hz-chips">{area.specialties.map(s => <li key={s}>{s}</li>)}</ul>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={area.photo} src={`/landing/${area.photo}.webp`} alt={area.alt} className="hz-area-photo" />
    </div>
  </div>;
}
