import type { CSSProperties, ReactNode } from 'react';
import { BlockPrint } from '../brand/BlockPrint';
import type { PatternKind } from '../brand/patterns';

interface AuthCardProps {
  /** The small line above the heading. */
  eyebrow: string;
  title: string;
  intro: string;
  /** The dye and block print of the band across the top, as on an event poster. */
  dye: string;
  pattern: PatternKind;
  children: ReactNode;
  /** The tear-off strip at the bottom: the way to the other form. */
  footer: ReactNode;
}

/** The slip the login and register forms are printed on. */
export function AuthCard({ eyebrow, title, intro, dye, pattern, children, footer }: AuthCardProps) {
  return (
    <section className="mx-auto w-full max-w-[28rem] px-5 py-10 sm:py-16">
      <div className="slip">
        <div className="slip__band" style={{ '--dye': dye } as CSSProperties}>
          <BlockPrint kind={pattern} className="absolute inset-0 h-full w-full" />
        </div>
        <div className="slip__body">
          <p className="label">{eyebrow}</p>
          <h1 className="mt-2 font-display text-[2.25rem] font-semibold leading-none">{title}</h1>
          <p className="mt-3 text-ink-2">{intro}</p>
          {children}
        </div>
        <div className="slip__foot">{footer}</div>
      </div>
    </section>
  );
}
