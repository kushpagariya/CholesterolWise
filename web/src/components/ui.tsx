// Small shared UI primitives used across pages. Styles live in src/styles.css.
import type { ReactNode } from 'react';
import { ArrowUpRight, Rotate3D } from 'lucide-react';
import type { Tone } from '../assessment';

export function Eyebrow({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return <div className={`eyebrow ${dark ? 'on-dark' : ''}`}><span />{children}</div>;
}

export function PageIntro({ label, title, description, children }: { label: string; title: string; description: string; children?: ReactNode }) {
  return <div className="page-intro"><div><Eyebrow>{label}</Eyebrow><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}

export function Source({ href, children }: { href: string; children: ReactNode }) {
  return <a className="source-link" href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={14} /></a>;
}

export function SceneLoader() {
  return <div className="scene-loading"><Rotate3D size={28} /><span>Preparing your 3D view</span></div>;
}

/** Coloured status chip. Uses existing .category / .category-{tone} classes. */
export function ToneChip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`category category-${tone}`}><span />{children}</span>;
}

/** Hex colours matching the tone palette, for charts and inline SVG. */
export const toneColors: Record<Tone, string> = { good: '#52a89d', blue: '#4a91d6', amber: '#d7a64e', red: '#ce7681' };
