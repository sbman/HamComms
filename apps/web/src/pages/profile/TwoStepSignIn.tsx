import type { MfaSetup } from '@raceorg/shared';
import { useState, type FormEvent } from 'react';
import { Button, DisplayField, FormMessage, LoadingState } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useMfa } from '../../lib/mfa.ts';

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
const fieldError = (error: unknown, field: string) =>
  error instanceof ApiError ? error.fields?.[field] : undefined;

/** Two-step sign-in with an authenticator app, and recovery codes (FR-2.9, TR-5.8). */
export function TwoStepSignIn() {
  const mfa = useMfa();
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const body = () => {
    if (mfa.status.isPending) return <LoadingState />;
    if (mfa.status.isError) return <FormMessage tone="error">Couldn’t load this.</FormMessage>;
    if (codes)
      return (
        <RecoveryCodes
          codes={codes}
          onDone={() => {
            setCodes(null);
            setMessage({ tone: 'success', text: 'Two-step sign-in is on.' });
          }}
        />
      );
    if (setup)
      return (
        <SetupForm
          setup={setup}
          onCancel={() => setSetup(null)}
          onEnabled={(newCodes) => {
            setSetup(null);
            setCodes(newCodes);
          }}
        />
      );
    const { enabled, recoveryCodesLeft, required } = mfa.status.data;
    if (!enabled)
      return (
        <div className="flex flex-col gap-3">
          <p>
            Off. When it’s on, signing in also asks for a code from an authenticator app on your
            phone, so a stolen password isn’t enough.
          </p>
          {required && (
            <p className="text-alert">
              Your organization requires it for Administrators. Set it up to use your Administrator
              rights.
            </p>
          )}
          <div>
            <Button
              variant="secondary"
              disabled={mfa.setup.isPending}
              onClick={() => {
                setMessage(null);
                mfa.setup.mutate(undefined, {
                  onSuccess: setSetup,
                  onError: (e) => setMessage({ tone: 'error', text: errorText(e) }),
                });
              }}
            >
              Set up two-step sign-in
            </Button>
          </div>
        </div>
      );
    return (
      <ManageForm
        recoveryCodesLeft={recoveryCodesLeft}
        required={required}
        onCodes={setCodes}
        onDisabled={() => setMessage({ tone: 'success', text: 'Two-step sign-in is off.' })}
      />
    );
  };

  return (
    <section aria-labelledby="two-step-heading" className="flex flex-col gap-4">
      <h2 id="two-step-heading" className="label-caps">
        Two-step sign-in
      </h2>
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {body()}
    </section>
  );
}

function SetupForm({
  setup,
  onCancel,
  onEnabled,
}: {
  setup: MfaSetup;
  onCancel: () => void;
  onEnabled: (codes: string[]) => void;
}) {
  const { enable } = useMfa();
  const [code, setCode] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    enable.mutate(code.trim(), { onSuccess: ({ recoveryCodes }) => onEnabled(recoveryCodes) });
  };
  const codeError = enable.isError
    ? (fieldError(enable.error, 'code') ?? errorText(enable.error))
    : undefined;

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <ol className="ml-5 flex list-decimal flex-col gap-2">
        <li>Open an authenticator app on your phone and add an account.</li>
        <li>Scan this QR code, or type the key below into the app.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <svg
        role="img"
        aria-label="QR code for your authenticator app"
        viewBox={`0 0 ${setup.qr.size} ${setup.qr.size}`}
        shapeRendering="crispEdges"
        className="h-48 w-48 rounded bg-qr-light"
      >
        <path d={setup.qr.path} className="fill-qr-dark" />
      </svg>
      <p>
        Key: <span className="font-readout break-all text-accent-text">{setup.secret}</span>
      </p>
      <DisplayField
        label="Code from your app"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={codeError}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={enable.isPending}>
          Turn on
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p>
        Save these recovery codes somewhere safe, such as a password manager or on paper. Each one
        signs you in once if you don’t have your phone. They won’t be shown again.
      </p>
      <ul aria-label="Recovery codes" className="lcd grid grid-cols-2 gap-2 p-4 font-readout">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div>
        <Button onClick={onDone}>I’ve saved them</Button>
      </div>
    </div>
  );
}

function ManageForm({
  recoveryCodesLeft,
  required,
  onCodes,
  onDisabled,
}: {
  recoveryCodesLeft: number;
  required: boolean;
  onCodes: (codes: string[]) => void;
  onDisabled: () => void;
}) {
  const { disable, newCodes } = useMfa();
  const [action, setAction] = useState<'disable' | 'codes' | null>(null);
  const [password, setPassword] = useState('');
  const pending = action === 'disable' ? disable : newCodes;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (action === 'disable') disable.mutate(password, { onSuccess: onDisabled });
    if (action === 'codes')
      newCodes.mutate(password, { onSuccess: ({ recoveryCodes }) => onCodes(recoveryCodes) });
  };
  const passwordError = pending.isError ? fieldError(pending.error, 'password') : undefined;

  return (
    <div className="flex flex-col gap-4">
      <p>
        On.{' '}
        {recoveryCodesLeft === 1
          ? '1 recovery code left.'
          : `${recoveryCodesLeft} recovery codes left.`}
      </p>
      {action === null ? (
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setAction('codes')}>
            New recovery codes
          </Button>
          {!required && (
            <Button variant="danger" onClick={() => setAction('disable')}>
              Turn off
            </Button>
          )}
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          {pending.isError && !passwordError && (
            <FormMessage tone="error">{errorText(pending.error)}</FormMessage>
          )}
          <DisplayField
            label="Your password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={passwordError}
          />
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              variant={action === 'disable' ? 'danger' : 'primary'}
              disabled={pending.isPending}
            >
              {action === 'disable' ? 'Turn off two-step sign-in' : 'Make new recovery codes'}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setAction(null);
                setPassword('');
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
