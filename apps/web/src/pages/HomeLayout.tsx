import { Outlet } from 'react-router';
import { SoftkeyBar, SoftkeyLink } from '../components/ui/index.ts';
import { useSession } from '../lib/auth.ts';
import { PageHeader } from './PageHeader.tsx';
import { InsideSectionKeys } from './section-keys.ts';

/**
 * Home (FR-22.12): Home, My History and Invite People, switched with section
 * keys (Style Guide §6.2), with the chosen part underneath. Event Organizers
 * have only the Home part, so no keys.
 */
export function HomeLayout() {
  const { data: user } = useSession();
  return (
    <>
      <PageHeader title="Home" />
      {user?.kind === 'operator' && (
        <nav aria-label="Home sections" className="mb-6 max-w-xl">
          <SoftkeyBar label="Home sections">
            <SoftkeyLink to="/home" end fkey="F1" label="Home" />
            <SoftkeyLink to="/home/history" fkey="F2" label="My History" />
            <SoftkeyLink to="/home/invite" fkey="F3" label="Invite People" />
          </SoftkeyBar>
        </nav>
      )}
      <InsideSectionKeys value>
        <Outlet />
      </InsideSectionKeys>
    </>
  );
}
