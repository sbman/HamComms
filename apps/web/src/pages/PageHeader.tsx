import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-2">
      <h1 className="font-display text-[28px] leading-tight font-bold tracking-[0.04em] text-accent-text uppercase lg:text-[44px]">
        {title}
      </h1>
      {children && <div className="max-w-prose text-text-soft">{children}</div>}
    </div>
  );
}
