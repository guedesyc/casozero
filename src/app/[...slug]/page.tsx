import { cache, Suspense } from 'react';
import { createClient } from '@supabase/supabase-js';
import { LogoLoader } from '@/components/ui/navigation-loader';
import type { Metadata } from 'next';
import PublicRoute from '@/components/public/profile';
import { PROFESSIONS, ProfessionId } from '@/config/professions';
import { PREVIEW_IMAGE } from '@/lib/site';
import { DEMO_SLUG, demoProfessional } from '@/mocks/data';

/** A prévia do link é refeita a cada 10 minutos, para acompanhar mudanças no perfil. */
export const revalidate = 600;

interface Card { name: string; profession: ProfessionId; headline?: string | null; city?: string | null; photo?: string | null }

/** Só os campos de vitrine que a página pública já mostra. Se algo falhar, a prévia fica genérica. */
const fetchCard = cache(async (slug: string): Promise<Card | null> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return slug === DEMO_SLUG ? demoProfessional : null;
  if (!/^[a-z0-9]{3,40}$/.test(slug)) return null;
  try {
    const client = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await client.rpc('get_public_profile', { p_slug: slug }).abortSignal(AbortSignal.timeout(5000));
    return error || !data ? null : data as Card;
  } catch { return null; }
});

/** Título, texto e foto que aparecem ao compartilhar o link. Só a página do profissional entra na busca. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const { slug: [slug, action] } = await params;
  const booking = action === 'agendar';
  const robots = booking ? { index: false, follow: false } : undefined;
  const card = await fetchCard(slug.toLowerCase());
  if (!card) return { robots };
  const profession = PROFESSIONS[card.profession]?.label;
  const title = booking ? `Marcar consulta com ${card.name}` : `${card.name}${profession ? ` · ${profession}` : ''}`;
  const description = !booking && card.headline?.trim()
    ? card.headline.trim()
    : `${profession ? `${profession}${card.city ? ` em ${card.city}` : ''}. ` : ''}Veja os horários livres e marque sua consulta.`;
  const images = [card.photo ? { url: card.photo, alt: card.name } : PREVIEW_IMAGE];
  return {
    title, description, robots,
    alternates: booking ? undefined : { canonical: `/${slug.toLowerCase()}` },
    openGraph: { title, description, images, url: `/${slug.toLowerCase()}${booking ? '/agendar' : ''}`, siteName: 'CasoZero', locale: 'pt_BR', type: booking ? 'website' : 'profile' },
    twitter: { card: 'summary', title, description, images },
  };
}

export default function PublicPage() { return <Suspense fallback={<main className="app-loading"><LogoLoader /></main>}><PublicRoute /></Suspense>; }
export function generateStaticParams() { return [{ slug: [DEMO_SLUG] }, { slug: [DEMO_SLUG, 'agendar'] }]; }
