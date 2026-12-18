import { AppIcon } from '../../components/ui/index.ts';
import { useBranding } from '../../lib/admin.ts';
import { PageHeader } from '../PageHeader.tsx';

/** FR-20.6, FR-20.7: who makes HamComms, and how to help with its running costs. */
export function AboutPage() {
  const branding = useBranding();
  const donationUrl = branding.data?.donationUrl ?? null;
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <PageHeader title="About HamComms" />
      <section className="flex flex-col gap-3">
        <p>
          HamComms is a free hub for the amateur radio operators who provide communications at
          public events of every kind: foot races, bicycle rides, parades, emergency exercises and
          more. Operators find events and ask to work them. Event Administrators, teams and clubs
          organize them: stations, staffing, schedules, after-action reports and everyone’s
          participation history.
        </p>
      </section>

      <section aria-labelledby="about-team" className="flex flex-col gap-3">
        <h2 id="about-team" className="label-caps">
          Who makes it
        </h2>
        <p>HamComms is a collaboration between two amateur radio operators.</p>
        <ul className="flex flex-col gap-4">
          <li className="lcd flex flex-col gap-1 p-4">
            <span className="font-display font-semibold">
              Jason Parr <span className="font-readout text-accent-text">KB3ERS</span>
            </span>
            <span>
              HamComms was Jason’s idea. He came up with the concept and wrote the requirements, and
              he tests the site and gives feedback as it grows.
            </span>
          </li>
          <li className="lcd flex flex-col gap-1 p-4">
            <span className="font-display font-semibold">
              Scott Winn <span className="font-readout text-accent-text">W9ACW</span>
            </span>
            <span>
              Scott built it: the technical design and the code, along with some of the ideas.
            </span>
          </li>
        </ul>
      </section>

      {donationUrl && (
        <section aria-labelledby="about-support" className="flex flex-col gap-3">
          <h2 id="about-support" className="label-caps">
            Supporting HamComms
          </h2>
          <p>
            HamComms is free to use, but running it costs money every month: hosting, the database,
            file storage, email and the domain. If you’d like to help with those costs, you can
            donate through PayPal.
          </p>
          <div>
            <a
              href={donationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring inline-flex h-11 items-center justify-center gap-2 rounded border border-transparent bg-accent px-5 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
            >
              Donate with PayPal <span className="sr-only">(opens PayPal in a new tab)</span>
            </a>
          </div>
          <p className="text-sm text-text-soft">
            PayPal handles the payment; HamComms never sees your card or bank details.
          </p>
        </section>
      )}

      <section aria-labelledby="about-software" className="flex flex-col gap-3">
        <h2 id="about-software" className="label-caps">
          The software
        </h2>
        <p className="flex items-start gap-2">
          <AppIcon name="info" size={20} className="mt-0.5 shrink-0 text-accent-text" />
          <span>
            HamComms is free software, licensed under the GNU Affero General Public License, version
            3 or later. Anyone may read, run, change and share it under that licence.
          </span>
        </p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {branding.data?.sourceUrl && (
            <li>
              <a
                href={branding.data.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="focus-ring text-accent-text underline"
              >
                Source code <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          )}
          <li>
            <a href="/third-party-licenses.txt" className="focus-ring text-accent-text underline">
              Third-party licences
            </a>
          </li>
        </ul>
      </section>

      <section aria-labelledby="about-thanks" className="flex flex-col gap-3">
        <h2 id="about-thanks" className="label-caps">
          Thanks
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            <a
              href="https://callook.info"
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring text-accent-text underline"
            >
              callook.info <span className="sr-only">(opens in a new tab)</span>
            </a>
            , for its free lookups of U.S. amateur radio licences, which HamComms uses to check
            callsigns when people ask to join.
          </li>
          <li>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring text-accent-text underline"
            >
              OpenStreetMap <span className="sr-only">(opens in a new tab)</span>
            </a>{' '}
            contributors, whose map data (© OpenStreetMap contributors) HamComms uses to look up
            places.
          </li>
        </ul>
      </section>
    </div>
  );
}
