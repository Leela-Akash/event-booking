import type { ReactNode } from 'react';

interface TagProps {
  children: ReactNode;
  tone?: 'plain' | 'ink' | 'sindoor' | 'peacock' | 'void';
  /** A small coloured square before the text, used for the event category. */
  pip?: string;
  className?: string;
}

/** A small printed label. The meaning is always in the words, never in the colour alone. */
export function Tag({ children, tone = 'plain', pip, className = '' }: TagProps) {
  return (
    <span className={`tag ${className}`} data-tone={tone}>
      {pip ? <span className="tag__pip" style={{ background: pip }} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
