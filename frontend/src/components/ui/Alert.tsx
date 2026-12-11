import type { ReactNode } from 'react';

interface AlertProps {
  /** `error` interrupts a screen reader; `info` is announced politely. */
  tone?: 'error' | 'info';
  children: ReactNode;
}

/** A boxed message. Skeleton: renders nothing. */
export function Alert(props: AlertProps) {
  void props;
  return null;
}
