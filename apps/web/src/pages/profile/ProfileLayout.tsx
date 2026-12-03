import { Outlet } from 'react-router';
import { SoftkeyBar, SoftkeyLink } from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';

/** Profile pages, switched with softkeys (Style Guide §6.2). */
export function ProfileLayout() {
  const { data: user } = useSession();
  return (
    <>
      <PageHeader title="Profile" />
      {user?.kind === 'operator' && (
        <nav aria-label="Profile sections" className="mb-6 max-w-xl">
          <SoftkeyBar label="Profile sections">
            <SoftkeyLink to="/profile" end fkey="F1" label="Details" />
            <SoftkeyLink to="/profile/gear" fkey="F2" label="Gear" />
          </SoftkeyBar>
        </nav>
      )}
      <Outlet />
    </>
  );
}
