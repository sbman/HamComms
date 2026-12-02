import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { GEAR_ICONS } from './gear-icons.ts';
import { GearIcon } from './GearIcon.tsx';

describe('GearIcon', () => {
  it('renders every icon in the set', () => {
    const { container } = render(
      <>
        {GEAR_ICONS.map((icon) => (
          <GearIcon key={icon.name} name={icon.name} />
        ))}
      </>,
    );

    expect(container.querySelectorAll('svg')).toHaveLength(GEAR_ICONS.length);
  });

  it('is hidden from screen readers unless it stands alone with a label', async () => {
    const { container } = render(
      <>
        <GearIcon name="battery" />
        <GearIcon name="handy-talkie" label="Handy talkie" size={36} />
      </>,
    );

    const [decorative, labelled] = container.querySelectorAll('svg');
    expect(decorative).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('img', { name: 'Handy talkie' })).toBe(labelled);
    expect(labelled).toHaveAttribute('width', '36');
    await expectNoAxeViolations(container);
  });
});
