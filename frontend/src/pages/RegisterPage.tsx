import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Alert } from '../components/ui/Alert';
import { AuthCard } from '../components/ui/AuthCard';
import { Button } from '../components/ui/Button';
import { PasswordField } from '../components/ui/PasswordField';
import { PasswordRules } from '../components/ui/PasswordRules';
import { TextField } from '../components/ui/TextField';
import { useAuth } from '../context/AuthContext';
import { formErrorsFrom, type FormErrors } from '../lib/formErrors';
import { keepReturnTo } from '../lib/returnTo';
import { useFocusRequest } from '../lib/useFocusRequest';
import { usePageTitle } from '../lib/usePageTitle';
import { passwordRules, validateRegister } from '../lib/validation';

const FIELDS = ['name', 'email', 'password'] as const;
type Field = (typeof FIELDS)[number];
const NO_ERRORS: FormErrors<Field> = { form: null, fields: {} };

/**
 * The registration form. Creating the account also signs the user in (the context does both), and
 * like the login page this one never navigates after a success: the guard does that. It only moves
 * when the account was made but the sign-in after it failed, so the user can log in themselves.
 */
export default function RegisterPage() {
  usePageTitle('Register');
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const form = useRef<HTMLFormElement>(null);
  const focusField = useFocusRequest(form);
  const inFlight = useRef(false);
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState(NO_ERRORS);
  const [busy, setBusy] = useState(false);

  const edit = (field: Field) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current.fields[field]) return current;
      const fields = { ...current.fields };
      delete fields[field];
      return { ...current, fields };
    });
  };

  const show = (next: FormErrors<Field>) => {
    setErrors(next);
    // A failure about a field goes to that field. One about the whole form (wrong password, too
    // many attempts, no connection) has no field, and the button that was pressed is disabled while
    // the request runs, so a browser drops focus to the page: put it where the form starts at its first field.
    const first = FIELDS.find((field) => next.fields[field]) ?? (next.form ? 'name' : undefined);
    if (first) focusField(first);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;

    // The API trims a name and an email and never a password; the client sends the same.
    const input = {
      name: values.name.trim(),
      email: values.email.trim(),
      password: values.password,
    };
    const mistakes = validateRegister(input);
    if (Object.keys(mistakes).length > 0) {
      show({ form: null, fields: mistakes });
      return;
    }

    inFlight.current = true;
    setErrors(NO_ERRORS);
    setBusy(true);
    try {
      const { loggedIn } = await register(input);
      if (!loggedIn)
        navigate('/login', {
          replace: true,
          state: { ...keepReturnTo(location.state), registered: true },
        });
    } catch (error) {
      show(
        formErrorsFrom(error, {
          fields: FIELDS,
          codeToField: { EMAIL_ALREADY_REGISTERED: 'email' },
        }),
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthCard
      eyebrow="New here"
      title="Register"
      intro="Make an account to book seats and keep every ticket in one place."
      dye="var(--color-peacock)"
      pattern="bagru"
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" state={keepReturnTo(location.state)}>
            Log in
          </Link>
        </>
      }
    >
      <form
        ref={form}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="mt-6 grid gap-5"
      >
        <TextField
          label="Name"
          name="name"
          autoComplete="name"
          value={values.name}
          onChange={edit('name')}
          error={errors.fields.name}
        />
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          value={values.email}
          onChange={edit('email')}
          error={errors.fields.email}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="new-password"
          value={values.password}
          onChange={edit('password')}
          error={errors.fields.password}
        >
          <PasswordRules rules={passwordRules(values.password)} />
        </PasswordField>
        {errors.form ? <Alert>{errors.form}</Alert> : null}
        <Button type="submit" loading={busy}>
          Create account
        </Button>
      </form>
    </AuthCard>
  );
}
