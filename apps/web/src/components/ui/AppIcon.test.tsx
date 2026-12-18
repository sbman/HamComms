import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { APP_ICONS } from './app-icons.ts';
import { AppIcon } from './AppIcon.tsx';

describe('AppIcon', () => {
  it('renders every icon in the set', () => {
    const { container } = render(
      <>
        {APP_ICONS.map((icon) => (
          <AppIcon key={icon.name} name={icon.name} />
        ))}
      </>,
    );
    expect(container.querySelectorAll('svg')).toHaveLength(APP_ICONS.length);
  });

  it('is hidden from screen readers unless it stands alone with a label', async () => {
    const { container } = render(
      <>
        <AppIcon name="info" />
        <AppIcon name="info" label="About" size={36} />
      </>,
    );
    const [decorative, labelled] = container.querySelectorAll('svg');
    expect(decorative).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('img', { name: 'About' })).toBe(labelled);
    expect(labelled).toHaveAttribute('width', '36');
    await expectNoAxeViolations(container);
  });
});
