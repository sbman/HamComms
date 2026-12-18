/** General app icons (Style Guide §5.4), drawn in Docs/ui-assets/icons/app/. */
export const APP_ICONS = [{ name: 'info', label: 'About' }] as const;
export type AppIconName = (typeof APP_ICONS)[number]['name'];
