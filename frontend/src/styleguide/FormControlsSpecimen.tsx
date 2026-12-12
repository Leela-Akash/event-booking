import { useState, type ReactNode } from 'react';
import { Alert } from '../components/ui/Alert';
import { AuthCard } from '../components/ui/AuthCard';
import { Button } from '../components/ui/Button';
import { PasswordField } from '../components/ui/PasswordField';
import { PasswordRules } from '../components/ui/PasswordRules';
import { TextField } from '../components/ui/TextField';
import { passwordRules } from '../lib/validation';

function State({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-2">
      <p className="label">{name}</p>
      {children}
    </div>
  );
}

const noop = () => undefined;

/** Every state of the form controls, drawn by the real components, so the sheet cannot drift from the app. */
export function FormControlsSpecimen() {
  const [typed, setTyped] = useState('Meera Nair');
  const [secret, setSecret] = useState('Secret12');

  return (
    // A form only so the browser sees the password fields where it expects them; nothing submits.
    <form className="grid gap-12" noValidate onSubmit={(event) => event.preventDefault()}>
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        <State name="Empty">
          <TextField label="Name" name="sg-name-empty" value="" onChange={noop} />
        </State>
        <State name="Filled (type in it)">
          <TextField label="Name" name="sg-name-filled" value={typed} onChange={setTyped} />
        </State>
        <State name="Focus">
          <div className="is-focus-preview">
            <TextField
              label="Email"
              name="sg-email-focus"
              type="email"
              value="meera@example.com"
              onChange={noop}
            />
          </div>
        </State>
        <State name="With a hint">
          <TextField
            label="Name"
            name="sg-name-hint"
            value=""
            onChange={noop}
            hint="As you would like it printed on a ticket."
          />
        </State>
        <State name="Error">
          <TextField
            label="Email"
            name="sg-email-error"
            type="email"
            value="meera@example"
            onChange={noop}
            error="Enter a valid email address"
          />
        </State>
        <State name="Error, from the server">
          <TextField
            label="Email"
            name="sg-email-taken"
            type="email"
            value="meera@example.com"
            onChange={noop}
            error="This email is already registered"
          />
        </State>
      </div>

      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        <State name="Password, hidden">
          <PasswordField label="Password" name="sg-pw-hidden" value="Secret123" onChange={noop} />
        </State>
        <State name="Password, with the rules (type in it)">
          <PasswordField
            label="Password"
            name="sg-pw-rules"
            value={secret}
            onChange={setSecret}
            autoComplete="new-password"
          >
            <PasswordRules rules={passwordRules(secret)} />
          </PasswordField>
        </State>
        <State name="Password, error and rules">
          <PasswordField
            label="Password"
            name="sg-pw-error"
            value="abcdefgh"
            onChange={noop}
            error="Password must contain a digit"
          >
            <PasswordRules rules={passwordRules('abcdefgh')} />
          </PasswordField>
        </State>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <State name="Alert · error (announced at once)">
          <Alert>Invalid email or password</Alert>
        </State>
        <State name="Alert · error, a long one">
          <Alert>Could not reach the server. Check your connection and try again.</Alert>
        </State>
        <State name="Alert · notice (announced politely)">
          <Alert tone="info" icon="clock">
            Your session has expired. Please log in again.
          </Alert>
        </State>
        <State name="Alert · notice, account made">
          <Alert tone="info" icon="check">
            Your account was created, but we could not log you in. Please log in.
          </Alert>
        </State>
      </div>

      <div className="grid gap-10 md:grid-cols-2">
        <State name="The slip · log in">
          <AuthCard
            eyebrow="Welcome back"
            title="Log in"
            intro="Log in to see what is on and to keep your tickets."
            dye="var(--color-neel)"
            pattern="kolam"
            footer={
              <>
                New here? <a href="#sg-09">Create an account</a>
              </>
            }
          >
            <div className="mt-6 grid gap-5">
              <TextField label="Email" name="sg-slip-email" type="email" value="" onChange={noop} />
              <PasswordField label="Password" name="sg-slip-pw" value="" onChange={noop} />
              <Button type="button">Log in</Button>
            </div>
          </AuthCard>
        </State>
        <State name="The slip · register, with errors">
          <AuthCard
            eyebrow="New here"
            title="Register"
            intro="Make an account to book seats and keep every ticket in one place."
            dye="var(--color-peacock)"
            pattern="bagru"
            footer={
              <>
                Already have an account? <a href="#sg-09">Log in</a>
              </>
            }
          >
            <div className="mt-6 grid gap-5">
              <TextField
                label="Name"
                name="sg-slip-name"
                value=""
                onChange={noop}
                error="Name is required"
              />
              <TextField
                label="Email"
                name="sg-slip-email2"
                type="email"
                value="meera@example.com"
                onChange={noop}
              />
              <PasswordField
                label="Password"
                name="sg-slip-pw2"
                value="Secret123"
                onChange={noop}
                autoComplete="new-password"
              >
                <PasswordRules rules={passwordRules('Secret123')} />
              </PasswordField>
              <Alert>Too many attempts. Please try again later.</Alert>
              <Button type="button" loading>
                Create account
              </Button>
            </div>
          </AuthCard>
        </State>
      </div>
    </form>
  );
}
