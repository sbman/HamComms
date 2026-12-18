import { securityKeyNameFormSchema, type MfaSetup, type MfaStatus } from '@hamcomms/shared';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, DisplayField, FormMessage, LoadingState } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { securityKeyProblem, securityKeysSupported, useMfa } from '../../lib/mfa.ts';

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
const fieldError = (error: unknown, field: string) =>
  error instanceof ApiError ? error.fields?.[field] : undefined;
const dateText = (iso: string) => new Date(iso).toLocaleDateString();

type Message = { tone: 'error' | 'success'; text: string };
/** Something that needs your password first. */
type Confirming =
  | { kind: 'addApp' }
  | { kind: 'removeApp' }
  | { kind: 'removeKey'; id: string; name: string }
  | { kind: 'codes' };

/**
 * Two-step sign-in (FR-2.9, TR-5.8): an authenticator app, security keys such
 * as a YubiKey, or both, with recovery codes for when neither is at hand.
 */
export function TwoStepSignIn({ email }: { email: string }) {
  const mfa = useMfa();
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  /** New recovery codes are shown once; none come back when two-step was already on. */
  const turnedOn = (newCodes: string[], text: string) => {
    if (newCodes.length > 0) setCodes(newCodes);
    else setMessage({ tone: 'success', text });
  };

  const body = (status: MfaStatus) => {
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
    if (confirming)
      return (
        <ConfirmWithPassword
          email={email}
          confirming={confirming}
          onCancel={() => setConfirming(null)}
          onSetup={(started) => {
            setConfirming(null);
            setSetup(started);
          }}
          onDone={(result) => {
            setConfirming(null);
            if (result.codes) setCodes(result.codes);
            else setMessage({ tone: 'success', text: result.text });
          }}
        />
      );
    // A method can go only if another remains, while your role requires one (FR-2.9).
    const methods = (status.totp ? 1 : 0) + status.securityKeys.length;
    const canRemove = !status.required || methods > 1;
    return (
      <>
        <Part title="Authenticator app">
          {setup ? (
            <SetupForm
              setup={setup}
              onCancel={() => setSetup(null)}
              onEnabled={(newCodes) => {
                setSetup(null);
                turnedOn(newCodes, 'Authenticator app added.');
              }}
            />
          ) : status.totp ? (
            <div className="flex flex-wrap items-center gap-3">
              <p>Set up.</p>
              {canRemove && (
                <Button variant="danger" onClick={() => setConfirming({ kind: 'removeApp' })}>
                  Remove app
                </Button>
              )}
            </div>
          ) : (
            <div>
              <Button
                variant="secondary"
                onClick={() => {
                  setMessage(null);
                  setConfirming({ kind: 'addApp' });
                }}
              >
                Set up an authenticator app
              </Button>
            </div>
          )}
        </Part>

        <Part title="Security keys">
          {status.securityKeys.length > 0 && (
            <ul aria-label="Your security keys" className="flex flex-col gap-2">
              {status.securityKeys.map((key) => (
                <li
                  key={key.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-2"
                >
                  <span>
                    <span className="font-semibold">{key.name}</span>
                    <span className="block text-sm text-text-soft">
                      Added {dateText(key.createdAt)} ·{' '}
                      {key.lastUsedAt ? `last used ${dateText(key.lastUsedAt)}` : 'not used yet'}
                    </span>
                  </span>
                  {canRemove && (
                    <Button
                      variant="danger"
                      onClick={() =>
                        setConfirming({ kind: 'removeKey', id: key.id, name: key.name })
                      }
                    >
                      Remove <span className="sr-only">{key.name}</span>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <AddKeyForm
            email={email}
            onAdded={(newCodes, name) => {
              setMessage(null);
              turnedOn(newCodes, `Security key “${name}” added.`);
            }}
          />
        </Part>

        {status.enabled && (
          <Part title="Recovery codes">
            <div className="flex flex-wrap items-center gap-3">
              <p>
                {status.recoveryCodesLeft === 1
                  ? '1 code left.'
                  : `${status.recoveryCodesLeft} codes left.`}
              </p>
              <Button variant="secondary" onClick={() => setConfirming({ kind: 'codes' })}>
                New recovery codes
              </Button>
            </div>
          </Part>
        )}
      </>
    );
  };

  return (
    <section aria-labelledby="two-step-heading" className="flex flex-col gap-4">
      <h2 id="two-step-heading" className="label-caps">
        Two-step sign-in
      </h2>
      {mfa.status.isPending ? (
        <LoadingState />
      ) : mfa.status.isError ? (
        <FormMessage tone="error">Couldn’t load this.</FormMessage>
      ) : (
        <>
          <p>
            {mfa.status.data.enabled
              ? 'On. Signing in also needs your authenticator app or one of your security keys.'
              : 'Off. When it’s on, signing in also needs a code from an authenticator app on your phone, or a touch of a security key such as a YubiKey, so a stolen password isn’t enough.'}
          </p>
          {mfa.status.data.required && !mfa.status.data.enabled && (
            <p className="text-alert">
              Administrators and Event Administrators must use it. Set it up to use your rights.
            </p>
          )}
          {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
          {body(mfa.status.data)}
        </>
      )}
    </section>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-display font-semibold">{title}</h3>
      {children}
    </div>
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

/** Names a new key, then the browser asks for a touch (FR-2.9). */
function AddKeyForm({
  email,
  onAdded,
}: {
  email: string;
  onAdded: (codes: string[], name: string) => void;
}) {
  const { addKey } = useMfa();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<{ name?: string; password?: string; other?: string } | null>(
    null,
  );

  if (!securityKeysSupported())
    return <p className="text-text-soft">This browser can’t use security keys.</p>;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const parsed = securityKeyNameFormSchema.safeParse({ name });
    if (!parsed.success) {
      setError({ name: parsed.error.issues[0]?.message });
      return;
    }
    if (!password) {
      setError({ password: 'Enter your password.' });
      return;
    }
    addKey.mutate(
      { name: parsed.data.name, password },
      {
        onSuccess: ({ recoveryCodes, key }) => {
          setName('');
          setPassword('');
          onAdded(recoveryCodes, key.name);
        },
        onError: (e) => {
          const passwordError = fieldError(e, 'password');
          if (passwordError) return setError({ password: passwordError });
          if (e instanceof ApiError) return setError({ other: e.message });
          const problem = securityKeyProblem(e);
          if (problem) setError({ other: problem });
        },
      },
    );
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      {error?.other && <FormMessage tone="error">{error.other}</FormMessage>}
      <DisplayField
        label="Name for a new key"
        hint="So you can tell your keys apart, e.g. “Blue YubiKey”."
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={error?.name}
      />
      <input type="hidden" autoComplete="username" value={email} readOnly />
      <DisplayField
        label="Password to add a key"
        hint="Adding a way to sign in needs your password."
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={error?.password}
      />
      <div>
        <Button type="submit" variant="secondary" disabled={addKey.isPending}>
          {addKey.isPending ? 'Touch your key…' : 'Add security key'}
        </Button>
      </div>
    </form>
  );
}

const CONFIRM_LABELS: Record<Confirming['kind'], string> = {
  addApp: 'Continue',
  removeApp: 'Remove authenticator app',
  removeKey: 'Remove security key',
  codes: 'Make new recovery codes',
};

/** Adding or removing a method, or replacing recovery codes, needs your password. */
function ConfirmWithPassword({
  email,
  confirming,
  onCancel,
  onSetup,
  onDone,
}: {
  email: string;
  confirming: Confirming;
  onCancel: () => void;
  onSetup: (setup: MfaSetup) => void;
  onDone: (result: { codes?: string[]; text: string }) => void;
}) {
  const { setup, disable, removeKey, newCodes } = useMfa();
  const [password, setPassword] = useState('');
  const pending =
    confirming.kind === 'addApp'
      ? setup
      : confirming.kind === 'removeApp'
        ? disable
        : confirming.kind === 'removeKey'
          ? removeKey
          : newCodes;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (confirming.kind === 'addApp') setup.mutate(password, { onSuccess: onSetup });
    if (confirming.kind === 'removeApp')
      disable.mutate(password, {
        onSuccess: () => onDone({ text: 'Authenticator app removed.' }),
      });
    if (confirming.kind === 'removeKey')
      removeKey.mutate(
        { id: confirming.id, password },
        { onSuccess: () => onDone({ text: `Security key “${confirming.name}” removed.` }) },
      );
    if (confirming.kind === 'codes')
      newCodes.mutate(password, {
        onSuccess: ({ recoveryCodes }) => onDone({ codes: recoveryCodes, text: '' }),
      });
  };
  const passwordError = pending.isError ? fieldError(pending.error, 'password') : undefined;

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <p>
        {confirming.kind === 'removeKey'
          ? `Remove “${confirming.name}”? Enter your password to confirm.`
          : confirming.kind === 'addApp'
            ? 'To add an authenticator app, enter your password.'
            : 'Enter your password to confirm.'}
      </p>
      <input type="hidden" autoComplete="username" value={email} readOnly />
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
          variant={
            confirming.kind === 'codes' || confirming.kind === 'addApp' ? 'primary' : 'danger'
          }
          disabled={pending.isPending}
        >
          {CONFIRM_LABELS[confirming.kind]}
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
        signs you in once if you don’t have your phone or security key. They won’t be shown again.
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
