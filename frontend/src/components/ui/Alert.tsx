import type { ReactNode } from 'react';
import { Icon, type IconName } from '../brand/Icon';

interface AlertProps {
  /** `error` interrupts a screen reader; `info` is announced politely. */
  tone?: 'error' | 'info';
  /** Defaults to a warning triangle for an error and a ticket for information. */
  icon?: IconName;
  children: ReactNode;
}

/** A boxed message for the whole form or page. The words carry the meaning; the icon and bar only echo it. */
export function Alert({ tone = 'error', icon, children }: AlertProps) {
  return (
    <div className="alert" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon
        name={icon ?? (tone === 'error' ? 'alert' : 'ticket')}
        size={20}
        className="alert__icon"
      />
      <p className="alert__text">{children}</p>
    </div>
  );
}
