import { formatUsageAmount, type R2CostEstimate, type UsageFigure } from '@hamcomms/shared';
import { Link } from 'react-router';
import { ErrorState, LoadingState, Panel } from '../../components/ui/index.ts';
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
    <Panel variant="item" as="li">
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
    </Panel>
  );
}

const th = 'border-b border-line p-2 text-left label-caps';
const td = 'border-b border-line-subtle p-2 align-top';
const dollars = (n: number, digits = 2) => `$${n.toFixed(digits)}`;
const priceDigits = (n: number) => (n < 0.1 ? 4 : 2);

/** FR-16.8: the month's R2 cost, estimated from Cloudflare's figures or the app's own. */
function R2CostPanel({ estimate }: { estimate: R2CostEstimate }) {
  const amount = (used: number, unit: 'GB' | 'million') =>
    unit === 'GB' ? `${used.toFixed(1)} GB` : `${used.toFixed(2)} million`;
  return (
    <Panel heading="Cloudflare R2 cost this month (estimate)">
      <p className="text-sm">
        {estimate.source === 'cloudflare'
          ? 'From Cloudflare’s figures for this month. Storage uses the most stored this month, so it can run slightly high in a month when storage grew.'
          : 'Cloudflare’s figures aren’t available, so storage is what HamComms measures itself (uploads, backups and the map file); operations aren’t measured.'}
      </p>
      <div
        className="focus-ring overflow-x-auto"
        tabIndex={0}
        role="group"
        aria-label="R2 cost this month"
      >
        <table className="w-full border-collapse">
          <caption className="sr-only">R2 cost this month, estimated</caption>
          <thead>
            <tr>
              <th scope="col" className={th}>
                Item
              </th>
              <th scope="col" className={th}>
                Used
              </th>
              <th scope="col" className={th}>
                Free
              </th>
              <th scope="col" className={th}>
                Price
              </th>
              <th scope="col" className={`${th} text-right`}>
                Cost
              </th>
            </tr>
          </thead>
          <tbody>
            {estimate.lines.map((line) => (
              <tr key={line.key}>
                <th scope="row" className={`${td} text-left font-normal`}>
                  {line.label}
                </th>
                <td className={`${td} font-readout`}>
                  {line.used === null ? '—' : amount(line.used, line.unit)}
                </td>
                <td className={`${td} font-readout`}>{amount(line.free, line.unit)}</td>
                <td className={`${td} font-readout`}>
                  {dollars(line.price, priceDigits(line.price))} per{' '}
                  {line.unit === 'GB' ? 'GB-month' : 'million'}
                </td>
                <td className={`${td} text-right font-readout`}>
                  {line.cost === null ? 'Not measured' : dollars(line.cost)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={4} className="p-2 text-left label-caps">
                Total
              </th>
              <td className="p-2 text-right font-readout text-lg">{dollars(estimate.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-sm text-text-soft">
        An estimate in US dollars: the bill is Cloudflare’s. The prices and free allowances are the
        server’s R2 price settings (see the deployment guide).
      </p>
    </Panel>
  );
}

/** FR-16.5–FR-16.8: Administration › Usage. */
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
          <Panel as="div">
            <ul aria-label="Usage figures" className="flex flex-col gap-4">
              {usage.data.figures.map((f) => (
                <FigurePanel key={f.key} figure={f} warnPercent={usage.data.warnPercent} />
              ))}
            </ul>
          </Panel>
          <Panel heading="Cloudflare R2 figures">
            <p>
              {!usage.data.r2.configured
                ? 'Not configured. With a read-only Cloudflare analytics token, this page also shows R2 storage and operations as Cloudflare counts them (see the deployment guide).'
                : usage.data.r2.available
                  ? 'Included above, as Cloudflare counts them this month.'
                  : `Cloudflare couldn’t be read just now: ${usage.data.r2.note ?? 'no answer'}`}
            </p>
          </Panel>
          <R2CostPanel estimate={usage.data.r2Cost} />
          <Panel heading="Records">
            <p className="font-readout">
              {usage.data.counts.members.toLocaleString('en-US')} members ·{' '}
              {usage.data.counts.events.toLocaleString('en-US')} events (not archived) ·{' '}
              {usage.data.counts.groups.toLocaleString('en-US')} groups
            </p>
          </Panel>
          <Panel heading="CPU, memory and bandwidth">
            <p>
              These are in the hosting provider’s dashboard; HamComms holds no key that could read
              them, because such keys can also change or delete the hosting. On Render, open the
              service’s <strong>Metrics</strong> page.
            </p>
          </Panel>
          <p className="text-sm text-text-soft">
            Measured {new Date(usage.data.measuredAt).toLocaleString()}. Storage listings and
            Cloudflare’s figures are refreshed at most once an hour.
          </p>
        </div>
      )}
    </>
  );
}
