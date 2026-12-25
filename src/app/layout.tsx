import type { Metadata } from 'next';
import './globals.css';
import './landing.css';
import './operations.css';
import './theme.css';
import './health.css';
import './panel.css';
import './home.css';
import './dark.css';
import { THEME_BOOT } from '@/components/ui/theme-toggle';
import { NavigationLoader } from '@/components/ui/navigation-loader';
import { PREVIEW_IMAGE, SITE } from '@/lib/site';
const title = 'CasoZero';
const description = 'Agendamento de triagem, agenda e caderneta de sessões para profissionais da saúde.';
export const metadata: Metadata = {
  metadataBase: new URL(SITE), title, description,
  openGraph: { title, description, images: [PREVIEW_IMAGE], siteName: title, locale: 'pt_BR', type: 'website' },
  twitter: { card: 'summary_large_image', title, description, images: [PREVIEW_IMAGE] },
};
export default function Layout({children}:{children:React.ReactNode}) { return <html lang="pt-BR" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head><body>{children}<NavigationLoader/></body></html>; }
