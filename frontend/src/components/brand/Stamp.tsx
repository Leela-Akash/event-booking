import type { CSSProperties, ReactNode } from 'react';

interface StampProps {
  children: ReactNode;
  tone?: 'sindoor' | 'ink';
  /** Rotation in degrees; negative leans left. */
  tilt?: number;
  className?: string;
}

/** A rubber stamp, such as SOLD OUT. The words stay real text, so screen readers read them. */
export function Stamp({ children, tone = 'sindoor', tilt = -7, className = '' }: StampProps) {
  return (
    <span
      className={`stamp ${className}`}
      data-tone={tone}
      style={{ '--tilt': `${tilt}deg` } as CSSProperties}
    >
      {children}
    </span>
  );
}
