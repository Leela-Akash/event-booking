import { Icon } from '../brand/Icon';
import type { PasswordRule } from '../../lib/validation';

/** The password rules as a checklist. "met" and "not met" are written out, so colour is never the only signal. */
export function PasswordRules({ rules }: { rules: PasswordRule[] }) {
  return (
    <ul className="rules">
      {rules.map((rule) => (
        <li key={rule.id} className="rules__item" data-met={rule.met}>
          <span className="rules__mark" aria-hidden="true">
            {rule.met ? <Icon name="check" size={12} /> : null}
          </span>
          <span className="rules__label">{rule.label}</span>{' '}
          <span className="rules__state">{rule.met ? 'met' : 'not met'}</span>
        </li>
      ))}
    </ul>
  );
}
