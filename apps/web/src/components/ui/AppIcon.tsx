import type { FC, SVGProps } from 'react';
import type { AppIconName } from './app-icons.ts';

type SvgComponent = FC<SVGProps<SVGSVGElement>>;

const modules = import.meta.glob<SvgComponent>('../../../../../Docs/ui-assets/icons/app/*.svg', {
  query: '?react',
  import: 'default',
  eager: true,
});

const ICONS = Object.fromEntries(
  Object.entries(modules).map(([path, component]) => [
    path.split('/').pop()!.replace('.svg', ''),
    component,
  ]),
) as Record<AppIconName, SvgComponent>;

interface AppIconProps {
  name: AppIconName;
  /** 16, 20, 24 or 36 px (Style Guide §5.1). */
  size?: 16 | 20 | 24 | 36;
  /** Give a label only when the icon stands alone; otherwise it is decorative. */
  label?: string;
  className?: string;
}

/** An app icon drawn in the current text color (Style Guide §5.4). */
export function AppIcon({ name, size = 24, label, className }: AppIconProps) {
  const Icon = ICONS[name];
  return (
    <Icon
      width={size}
      height={size}
      className={className}
      {...(label
        ? { role: 'img', 'aria-label': label, 'aria-hidden': undefined }
        : { 'aria-hidden': true })}
    />
  );
}
