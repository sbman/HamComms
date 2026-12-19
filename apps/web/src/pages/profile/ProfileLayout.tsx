import { Outlet } from 'react-router';
import { SoftkeyBar, SoftkeyLink } from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';

/**
 * Profile sections, switched with softkeys (Style Guide §6.2, FR-7.17). Gear
 * and Location and search are for operators.
 */
export function ProfileLayout() {
  const { data: user } = useSession();
  return (
    <>
      <PageHeader title="Profile" />
      {user && (
        <nav aria-label="Profile sections" className="mb-6 max-w-2xl">
          <SoftkeyBar label="Profile sections" wrap>
            <SoftkeyLink to="/profile" end fkey="F1" label="Details" />
            {user.kind === 'operator' ? (
              <>
                <SoftkeyLink to="/profile/gear" fkey="F2" label="Gear" />
                <SoftkeyLink to="/profile/location" fkey="F3" label="Location and search" />
                <SoftkeyLink to="/profile/security" fkey="F4" label="Security and data" />
              </>
            ) : (
              <SoftkeyLink to="/profile/security" fkey="F2" label="Security and data" />
            )}
          </SoftkeyBar>
        </nav>
      )}
      <Outlet />
    </>
  );
}
