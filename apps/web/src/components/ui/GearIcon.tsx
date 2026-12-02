import type { FC, SVGProps } from 'react';
import type { GearIconName } from './gear-icons.ts';

type SvgComponent = FC<SVGProps<SVGSVGElement>>;

// One source of truth for the icon files: Docs/ui-assets/icons/ (converted to
// React components at build time by vite-plugin-svgr).
const modules = import.meta.glob<SvgComponent>('../../../../../Docs/ui-assets/icons/*.svg', {
  query: '?react',
  import: 'default',
  eager: true,
});

const ICONS = Object.fromEntries(
  Object.entries(modules).map(([path, component]) => [
    path.split('/').pop()!.replace('.svg', ''),
    component,
  ]),
) as Record<GearIconName, SvgComponent>;

interface GearIconProps {
  name: GearIconName;
  /** 16, 20, 24 or 36 px (Style Guide §5.1). */
  size?: 16 | 20 | 24 | 36;
  /** Give a label only when the icon stands alone; otherwise it is decorative. */
  label?: string;
  className?: string;
}

/** Gear icon drawn in the current text color (Style Guide §5). */
export function GearIcon({ name, size = 24, label, className }: GearIconProps) {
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
