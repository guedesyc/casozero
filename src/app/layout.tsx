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
export const metadata: Metadata = { title: 'CasoZero', description: 'Agendamento de triagem, agenda e caderneta de sessões para profissionais da saúde.' };
export default function Layout({children}:{children:React.ReactNode}) { return <html lang="pt-BR" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head><body>{children}<NavigationLoader/></body></html>; }
