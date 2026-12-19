import { Link, Navigate } from 'react-router';
import { Panel } from '../components/ui/index.ts';
import { adminSections, manageSections, type NavSection } from '../layout/nav.ts';
import { useSession } from '../lib/auth.ts';
import { PageHeader } from './PageHeader.tsx';

function KeyGrid({ sections }: { sections: NavSection[] }) {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {sections.map((section) => (
        <Panel key={section.heading} heading={section.heading}>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {section.items.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="focus-ring key-face flex h-12 items-center px-4 font-display text-sm font-semibold tracking-[0.08em] uppercase"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
    </div>
  );
}

/**
 * Manage (FR-22.11): the pages for running events, as keys. Opened from the
 * profile menu. `/manage` used to be the managed-events list, so anyone without
 * these pages goes to My Events (FR-19.5).
 */
export function ManagePage() {
  const { data: user } = useSession();
  const sections = manageSections(user);
  if (!user) return null;
  if (sections.length === 0) return <Navigate to="/events/mine" replace />;
  return (
    <>
      <PageHeader title="Manage">
        Pages for running your events. The events themselves are under Events › My Events.
      </PageHeader>
      <KeyGrid sections={sections} />
    </>
  );
}

/** Administration (FR-22.11): the system's pages, as keys. Opened from the profile menu. */
export function AdministrationPage() {
  const { data: user } = useSession();
  if (!user) return null;
  if (!user.isAdmin) return <Navigate to="/home" replace />;
  return (
    <>
      <PageHeader title="Administration">Pages for running HamComms.</PageHeader>
      <KeyGrid sections={adminSections(user)} />
    </>
  );
}
