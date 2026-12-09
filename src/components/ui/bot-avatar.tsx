'use client';
import { useEffect, useRef } from 'react';
import type { AvatarDefinition } from 'open-bot-avatar';

/** Avatar do CasoZero: a caderneta de sessões, com olhos (open-bot-avatar, MIT). */
export const CADERNETA: AvatarDefinition = {
  version: 1,
  id: 'caderneta',
  name: 'Caderneta do CasoZero',
  body: { path: 'M24 12H76C81.5 12 86 16.5 86 22V78C86 83.5 81.5 88 76 88H24C18.5 88 14 83.5 14 78V22C14 16.5 18.5 12 24 12Z' },
  eyes: { x: 50, y: 46, spacing: 18, scale: 1.2 },
};

/** Monta o avatar só no navegador; some sem erro se o pacote falhar. */
export function BotAvatar({ className, color = '#11100f', eyeColor = '#f4f1eb' }: { className?: string; color?: string; eyeColor?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let destroy: (() => void) | undefined;
    let alive = true;
    import('open-bot-avatar/dom').then(({ mountAvatar }) => {
      if (!alive || !ref.current) return;
      const avatar = mountAvatar(ref.current, { definition: CADERNETA, color, eyeColor, followPointer: true, mood: 'happy', label: '' });
      destroy = () => avatar.destroy();
    }).catch(() => undefined);
    return () => { alive = false; destroy?.(); };
  }, [color, eyeColor]);
  return <div ref={ref} className={className} aria-hidden="true" />;
}
