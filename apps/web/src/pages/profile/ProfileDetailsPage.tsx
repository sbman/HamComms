import { zodResolver } from '@hookform/resolvers/zod';
import { passwordChangeSchema, primaryRoleLabel, type SessionUser } from '@hamcomms/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import {
  Button,
  DisplayField,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
} from '../../components/ui/index.ts';
import { roleNavSections } from '../../layout/nav.ts';
import { api } from '../../lib/api.ts';
import { applyServerErrors, useSession, useSetSignedInUser, useSignOut } from '../../lib/auth.ts';
import { useProfile, useSettings, useUpdateProfile } from '../../lib/profile.ts';
import { HomeLocationSection } from './HomeLocationSection.tsx';
import { YourDataSection } from './YourDataSection.tsx';
import { ProfileForm } from './ProfileForm.tsx';
import { ChangeEmail } from './ChangeEmail.tsx';
import { EventAdminSummary } from './EventAdminPage.tsx';
import { TwoStepSignIn } from './TwoStepSignIn.tsx';

const changeSchema = passwordChangeSchema
  .extend({ confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, {
    path: ['confirm'],
    error: 'The passwords don’t match.',
  });

/** FR-2.6: change your password. Ends your other sessions (TR-5.2). */
function ChangePassword() {
  const setUser = useSetSignedInUser();
  const [result, setResult] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const form = useForm<z.infer<typeof changeSchema>>({
    resolver: zodResolver(changeSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const change = useMutation({
    mutationFn: ({ currentPassword, newPassword }: z.infer<typeof changeSchema>) =>
      api<{ user: SessionUser }>('/api/v1/auth/password/change', {
        method: 'POST',
        body: { currentPassword, newPassword },
      }),
    onSuccess: ({ user }) => {
      setUser(user);
      form.reset();
      setResult({
        tone: 'success',
        text: 'Password changed. You’ve been signed out on your other devices.',
      });
    },
    onError: (error) => setResult({ tone: 'error', text: applyServerErrors(error, form.setError) }),
  });
  const { errors } = form.formState;

  return (
    <Panel heading="Change password">
      <form
        noValidate
        onSubmit={form.handleSubmit((values) => {
          setResult(null);
          change.mutate(values);
        })}
        className="flex flex-col gap-5"
      >
        {result && <FormMessage tone={result.tone}>{result.text}</FormMessage>}
        <DisplayField
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...form.register('currentPassword')}
        />
        <DisplayField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 12 characters."
          error={errors.newPassword?.message}
          {...form.register('newPassword')}
        />
        <DisplayField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...form.register('confirm')}
        />
        <div>
          <Button type="submit" variant="secondary" disabled={change.isPending}>
            Change password
          </Button>
        </div>
      </form>
    </Panel>
  );
}

/** The Details section (FR-7.17): who you are, contact and operator details, the Event Administrator role. */
export function ProfileDetailsPage() {
  const { data: user } = useSession();
  const profile = useProfile();
  const settings = useSettings();
  const update = useUpdateProfile();
  const signOut = useSignOut();
  const navigate = useNavigate();
  if (!user) return null;
  const sections = roleNavSections(user);

  return (
    <div className="flex max-w-xl flex-col gap-10">
      <Panel heading="Account">
        <div className="flex flex-col gap-1">
          {user.callsign && (
            <p className="readout-glow font-readout text-3xl text-accent-text">{user.callsign}</p>
          )}
          <p className="text-lg">{user.fullName}</p>
          <p className="label-caps mt-2">{primaryRoleLabel(user)}</p>
        </div>
      </Panel>

      {sections.map((section) => (
        <nav
          key={section.heading}
          aria-labelledby={`${section.heading.toLowerCase()}-heading`}
          className="flex flex-col gap-2 lg:hidden"
        >
          <h2 id={`${section.heading.toLowerCase()}-heading`} className="label-caps">
            {section.heading}
          </h2>
          {section.items.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="focus-ring key-face flex h-12 items-center px-4 font-display text-sm font-semibold tracking-[0.08em] uppercase"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      ))}

      {profile.isPending || settings.isPending ? (
        <LoadingState />
      ) : profile.isError || settings.isError ? (
        <ErrorState message="Couldn't load your profile." onRetry={() => void profile.refetch()} />
      ) : (
        <Panel as="div">
          <ProfileForm
            key={profile.data.id}
            profile={profile.data}
            tshirtSizes={settings.data.tshirtSizes}
            onSave={(changes) => update.mutateAsync(changes)}
          />
        </Panel>
      )}

      {user.kind === 'operator' && <EventAdminSummary />}

      <div>
        <Button
          variant="danger"
          onClick={() => signOut.mutate(undefined, { onSuccess: () => void navigate('/login') })}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}

/** The Location and search section (FR-7.17): home location, distance units, the operator search. */
export function ProfileLocationPage() {
  const profile = useProfile();
  if (profile.isPending) return <LoadingState />;
  if (profile.isError)
    return (
      <ErrorState message="Couldn't load your profile." onRetry={() => void profile.refetch()} />
    );
  return (
    <div className="flex max-w-xl flex-col gap-10">
      <HomeLocationSection profile={profile.data} />
    </div>
  );
}

/**
 * The Security and data section (FR-7.17): the sign-in email, shown only here
 * (FR-7.18), password, two-step sign-in, and your data.
 */
export function ProfileSecurityPage() {
  const { data: user } = useSession();
  if (!user) return null;
  return (
    <div className="flex max-w-xl flex-col gap-10">
      <ChangeEmail email={user.email} />
      <ChangePassword />
      <TwoStepSignIn email={user.email} />
      <YourDataSection email={user.email} />
    </div>
  );
}
