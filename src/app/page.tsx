import Link from 'next/link';
import localFont from 'next/font/local';
import { ArrowRight, Check } from 'lucide-react';
import { BrandLockup } from '@/components/ui/brand';
import { HomeAreas } from '@/components/home/areas';
import { BotAvatar } from '@/components/ui/bot-avatar';
import { ThemeToggle } from '@/components/ui/theme-toggle';

// Fontes no projeto: a publicação não pode depender de baixar do Google.
const sans = localFont({ src: '../fonts/inter.woff2', weight: '100 900', variable: '--hz-sans', display: 'swap' });
const serif = localFont({ src: '../fonts/instrument-serif-italic.woff2', weight: '400', style: 'italic', variable: '--hz-serif', display: 'swap', adjustFontFallback: 'Times New Roman' });
const mono = localFont({ src: '../fonts/jetbrains-mono.woff2', weight: '400 500', variable: '--hz-mono', display: 'swap' });

const SIGNUP = '/cadastro';

const FAQ = [
  { q: 'O paciente precisa baixar algo ou criar conta?', a: 'Não. Ele abre o seu link, conta o que procura e escolhe um horário livre.' },
  { q: 'Serve para a minha profissão?', a: 'Serve para quem atende por conta própria: nutrição, psicologia, psicanálise, fisioterapia, fonoaudiologia, terapia ocupacional, psicopedagogia, terapias integrativas e educação física.' },
  { q: 'Posso cobrar sinal pelo PIX?', a: 'Pode. Cadastre sua chave e a mensagem de confirmação já leva o valor e a chave.' },
  { q: 'Os dados dos pacientes ficam seguros?', a: 'Sim. Só você abre a caderneta, cada acesso fica registrado e o CasoZero segue a LGPD.' },
];

const Photo = ({ name, alt, className }: { name: string; alt: string; className?: string }) =>
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/landing/${name}.webp`} alt={alt} className={className} loading="lazy" />;

export default function Home() {
  return <main className={`hz ${sans.variable} ${serif.variable} ${mono.variable}`}>
    {/* Fica fixo na tela e acompanha a rolagem; some quando há texto embaixo dele. */}
    <BotAvatar className="hz-avatar" avoidText />
    <nav className="hz-nav"><div className="hz-wrap hz-nav-in">
      <Link href="/" className="brand-lockup hz-logo" aria-label="CasoZero"><BrandLockup /></Link>
      <div className="hz-links"><a href="#areas">Sua área</a><a href="#como-funciona">Como funciona</a><a href="#planos">Planos</a><a href="#duvidas">Dúvidas</a></div>
      <div className="hz-nav-actions"><ThemeToggle /><Link href="/login" className="hz-login">Entrar</Link><Link href={SIGNUP} className="hz-btn hz-btn-sm">Criar conta grátis</Link></div>
    </div></nav>

    <section className="hz-hero"><div className="hz-wrap hz-hero-in">
      <div className="hz-hero-copy">
        <p className="hz-mono">Caso 00</p>
        <h1>Todo grande cuidado começa do <em>zero.</em></h1>
        <p className="hz-lead">Agenda, primeira consulta e evolução dos pacientes para quem atende por conta própria: nutrição, psicologia, fisioterapia e mais.</p>
        <div className="hz-hero-actions"><Link href={SIGNUP} className="hz-btn">Criar conta grátis <ArrowRight size={16} /></Link><span>Grátis para até 5 pacientes</span></div>
      </div>
      <div className="hz-hero-visual">
        <Photo name="foto-hero" alt="Nutricionista atendendo um paciente no consultório" className="hz-hero-photo" />
        <div className="hz-float hz-float-hero" aria-hidden="true">
          <p className="hz-mono">Novo pedido</p>
          <b>Juliana, 34 anos</b>
          <small>Emagrecimento · quinta, 14h</small>
          <span className="hz-float-link">Confirmar <ArrowRight size={13} /></span>
        </div>
      </div>
    </div></section>

    <section className="hz-strip" aria-label="Profissões atendidas"><ul className="hz-wrap">
      {['Nutrição', 'Psicologia', 'Fisioterapia', 'Fonoaudiologia', 'Educação física', 'Psicanálise', 'Terapia ocupacional', 'Psicopedagogia', 'Terapias integrativas'].map(p => <li key={p}>{p}</li>)}
    </ul></section>

    <section id="areas" className="hz-section"><div className="hz-wrap">
      <p className="hz-mono">A sua prática, do seu jeito</p>
      <h2>Feito para a sua <em>área.</em></h2>
      <p className="hz-intro">Escolha sua profissão e sua página já vem com as especialidades da sua área. O paciente escolhe o assunto e você recebe o pedido organizado.</p>
      <HomeAreas />
      <p className="hz-also"><span className="hz-mono">Também para</span>{['Psicanálise', 'Terapia ocupacional', 'Psicopedagogia', 'Terapias integrativas'].map(p => <span key={p} className="hz-pill">{p}</span>)}</p>
    </div></section>

    <div id="como-funciona">
      <section className="hz-step"><div className="hz-wrap hz-step-in">
        <div className="hz-step-copy">
          <span className="hz-num" aria-hidden="true">01</span>
          <p className="hz-mono">Caso 01</p>
          <h2>O paciente chega pelo seu <em>link.</em></h2>
          <p>Ele conta o que busca e escolhe um horário livre. Você recebe o pedido com as informações organizadas.</p>
        </div>
        <div className="hz-step-visual">
          <Photo name="foto-psico-caso" alt="Psicóloga acolhendo uma paciente no consultório" className="hz-step-photo" />
          <div className="hz-float hz-float-step" aria-hidden="true">
            <p className="hz-mono">casozero.com.br/anaribeiro</p>
            <b>Ana Ribeiro</b>
            <small>Psicóloga · CRP<br />Terapia cognitivo-comportamental (TCC)</small>
            <span className="hz-btn hz-btn-sm hz-btn-block">Marcar consulta <ArrowRight size={13} /></span>
          </div>
        </div>
      </div></section>

      <section className="hz-step hz-step-alt"><div className="hz-wrap hz-step-in hz-rev">
        <div className="hz-step-copy">
          <span className="hz-num" aria-hidden="true">12</span>
          <p className="hz-mono">Caso 12</p>
          <h2>Confirme com um <em>toque.</em></h2>
          <p>Aceite, sugira outro horário ou recuse. A mensagem já vai escrita para o WhatsApp do paciente, com dia, horário e link de acompanhamento. É só tocar em enviar.</p>
          <p className="hz-small"><b>Cobra sinal?</b> A chave PIX e o valor já vão na mensagem.</p>
        </div>
        <div className="hz-flow" aria-hidden="true">
          <div className="hz-card">
            <p className="hz-mono">Pedido no painel</p>
            <b>Juliana, 34 anos</b>
            <small>Emagrecimento · quinta, 14h</small>
            <span className="hz-btn hz-btn-sm hz-btn-block">Confirmar e avisar pelo WhatsApp</span>
          </div>
          <ArrowRight size={20} className="hz-flow-arrow" />
          <div className="hz-card">
            <p className="hz-mono">Mensagem pronta · você só envia</p>
            <p className="hz-bubble">Oi, Juliana! Sua consulta está confirmada para quinta, às 14h. Acompanhe por aqui: casozero.com.br/r/…</p>
            <p className="hz-mono hz-faint">Prévia da mensagem</p>
          </div>
        </div>
      </div></section>

      <section className="hz-step"><div className="hz-wrap hz-step-in">
        <div className="hz-step-copy">
          <span className="hz-num" aria-hidden="true">100</span>
          <p className="hz-mono">Caso 100</p>
          <h2>Cada consulta vira <em>evolução.</em></h2>
          <p>Do primeiro encontro aos retornos, acompanhe o caminho de cada paciente em um só lugar.</p>
        </div>
        <div className="hz-card hz-timeline" aria-hidden="true">
          <p className="hz-mono hz-timeline-head"><span>Evolução</span><span>04 consultas</span></p>
          <ol>
            <li><b>Primeira consulta</b><span>03/03</span></li>
            <li><b>Retorno 1</b><span>03/04</span></li>
            <li><b>Retorno 2</b><span>03/05</span></li>
            <li><b>Retorno 3</b><span>hoje</span></li>
          </ol>
        </div>
      </div></section>
    </div>

    <section className="hz-section"><div className="hz-wrap hz-duo">
      <article className="hz-panel">
        <h3>O mês, sem planilha.</h3>
        <p>Valor por paciente, o que entrou, o que falta receber e as faltas.</p>
        <dl className="hz-stats"><div><dt>Recebido</dt><dd>R$ 3.200</dd></div><div><dt>A receber</dt><dd>R$ 1.400</dd></div><div><dt>Faltas</dt><dd>2</dd></div></dl>
      </article>
      <article className="hz-panel">
        <h3>O que é do paciente fica entre vocês.</h3>
        <ul className="hz-checks">
          <li><Check size={15} />Só você abre a caderneta</li>
          <li><Check size={15} />Cada acesso fica registrado</li>
          <li><Check size={15} />Lembretes sem dado de saúde</li>
          <li><Check size={15} />De acordo com a LGPD</li>
        </ul>
      </article>
    </div></section>

    <section id="planos" className="hz-section"><div className="hz-wrap">
      <p className="hz-mono">Planos</p>
      <h2>Preço simples, à <em>vista.</em></h2>
      <div className="hz-plans">
        <article className="hz-plan">
          <p className="hz-mono">Grátis</p>
          <p className="hz-price">R$ 0</p>
          <p>Até 5 pacientes, com todos os recursos.</p>
          <Link href={SIGNUP} className="hz-btn hz-btn-sm">Criar conta grátis <ArrowRight size={13} /></Link>
        </article>
        <article className="hz-plan hz-plan-on">
          <p className="hz-mono">Profissional</p>
          <p className="hz-price">R$ 49,90 <small>por mês</small></p>
          <p>Pacientes ilimitados. Cancele quando quiser.</p>
          <Link href={SIGNUP} className="hz-btn hz-btn-sm">Começar grátis <ArrowRight size={13} /></Link>
        </article>
      </div>
    </div></section>

    <section id="duvidas" className="hz-section hz-faq-wrap"><div className="hz-wrap hz-faq">
      <div><p className="hz-mono">Dúvidas</p><h2>Antes de <em>começar.</em></h2></div>
      <div>{FAQ.map(f => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div>
    </div></section>

    <section className="hz-cta"><div className="hz-wrap">
      <h2>Seu caso zero começa hoje.</h2>
      <Link href={SIGNUP} className="hz-btn hz-btn-light">Criar conta grátis <ArrowRight size={16} /></Link>
    </div></section>

    <footer className="hz-footer"><div className="hz-wrap hz-footer-in">
      <span>© 2026 CasoZero</span>
      <div><Link href="/termos">Termos</Link><Link href="/privacidade">Privacidade</Link><a href="mailto:contato@casozero.com.br">contato@casozero.com.br</a></div>
    </div></footer>
  </main>;
}
