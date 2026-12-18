import { formatUsageAmount, type UsageFigure } from '@hamcomms/shared';
import { Link } from 'react-router';
import { ErrorState, LoadingState } from '../../components/ui/index.ts';
import { useUsage } from '../../lib/usage.ts';
import { PageHeader } from '../PageHeader.tsx';

const SEGMENTS = 20;

/**
 * A figure's share of its limit as 20 segments, lit up to the amount used;
 * segments past the warning level show the alert colour (Style Guide §6.8).
 */
function UsageMeter({ figure, warnPercent }: { figure: UsageFigure; warnPercent: number }) {
  const percent = Math.min(figure.percent ?? 0, 100);
  const lit = Math.ceil((percent / 100) * SEGMENTS);
  const warnFrom = Math.floor((warnPercent / 100) * SEGMENTS);
  return (
    <div
      role="meter"
      aria-label={figure.label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${figure.percent}% of the limit`}
      className="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[3px]"
    >
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`h-[14px] ${
            i < lit ? (i >= warnFrom ? 'bg-alert' : 'glow-box bg-accent-fill') : 'bg-off'
          } ${i === warnFrom ? 'border-l-2 border-text' : ''}`}
        />
      ))}
    </div>
  );
}

function FigurePanel({ figure, warnPercent }: { figure: UsageFigure; warnPercent: number }) {
  const amount = formatUsageAmount(figure.unit, figure.used);
  return (
    <li className="lcd flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display font-semibold">{figure.label}</h3>
        <p className="font-readout text-accent-text">
          {figure.limit === null
            ? amount
            : `${amount} of ${formatUsageAmount(figure.unit, figure.limit)} (${figure.percent}%)`}
        </p>
      </div>
      {figure.limit !== null && <UsageMeter figure={figure} warnPercent={warnPercent} />}
      {figure.warning && (
        <p className="font-semibold text-alert">
          Past the warning level ({warnPercent}%). Consider a larger plan, or freeing space, before
          the limit is reached.
        </p>
      )}
      {figure.note && <p className="text-sm text-text-soft">{figure.note}</p>}
    </li>
  );
}

/** FR-16.5–FR-16.7: Administration › Usage. */
export function UsagePage() {
  const usage = useUsage();
  return (
    <>
      <PageHeader title="Usage">
        How much of the hosting plans HamComms uses, against the limits in{' '}
        <Link to="/admin/settings" className="focus-ring text-accent-text underline">
          Settings
        </Link>
        . Administrators are emailed once a month when a figure passes the warning level.
      </PageHeader>
      {usage.isPending ? (
        <LoadingState label="Measuring usage" />
      ) : usage.isError ? (
        <ErrorState message="Couldn't measure usage." onRetry={() => void usage.refetch()} />
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          <ul aria-label="Usage figures" className="flex flex-col gap-4">
            {usage.data.figures.map((f) => (
              <FigurePanel key={f.key} figure={f} warnPercent={usage.data.warnPercent} />
            ))}
          </ul>
          <section aria-labelledby="usage-r2" className="lcd flex flex-col gap-2 p-5">
            <h2 id="usage-r2" className="label-caps">
              Cloudflare R2 figures
            </h2>
            <p>
              {!usage.data.r2.configured
                ? 'Not configured. With a read-only Cloudflare analytics token, this page also shows R2 storage and operations as Cloudflare counts them (see the deployment guide).'
                : usage.data.r2.available
                  ? 'Included above, as Cloudflare counts them this month.'
                  : `Cloudflare couldn’t be read just now: ${usage.data.r2.note ?? 'no answer'}`}
            </p>
          </section>
          <section aria-labelledby="usage-counts" className="lcd flex flex-col gap-2 p-5">
            <h2 id="usage-counts" className="label-caps">
              Records
            </h2>
            <p className="font-readout">
              {usage.data.counts.members.toLocaleString('en-US')} members ·{' '}
              {usage.data.counts.events.toLocaleString('en-US')} events (not archived) ·{' '}
              {usage.data.counts.groups.toLocaleString('en-US')} groups
            </p>
          </section>
          <section aria-labelledby="usage-host" className="lcd flex flex-col gap-2 p-5">
            <h2 id="usage-host" className="label-caps">
              CPU, memory and bandwidth
            </h2>
            <p>
              These are in the hosting provider’s dashboard; HamComms holds no key that could read
              them, because such keys can also change or delete the hosting. On Render, open the
              service’s <strong>Metrics</strong> page.
            </p>
          </section>
          <p className="text-sm text-text-soft">
            Measured {new Date(usage.data.measuredAt).toLocaleString()}. Storage listings and
            Cloudflare’s figures are refreshed at most once an hour.
          </p>
        </div>
      )}
    </>
  );
}
