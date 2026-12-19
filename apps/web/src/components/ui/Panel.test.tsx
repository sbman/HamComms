import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { Panel } from './Panel.tsx';

describe('Panel (Style Guide §6.11, NFR-1.7)', () => {
  it('a section panel is a region named by its heading, holding item panels', async () => {
    const { container } = render(
      <Panel heading="My groups" action={<a href="/groups">See all</a>}>
        <ul>
          <Panel variant="item" as="li" heading="Front Range Volunteers">
            Team · Group Manager
          </Panel>
        </ul>
      </Panel>,
    );
    const section = screen.getByRole('region', { name: 'My groups' });
    expect(screen.getByRole('heading', { level: 2, name: 'My groups' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Front Range Volunteers' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See all' })).toBeInTheDocument();
    expect(section).toHaveClass('lcd');
    expect(screen.getByRole('listitem')).toHaveClass('bg-panel');
    await expectNoAxeViolations(container);
  });

  it('works without a heading', () => {
    render(<Panel as="div">Just content</Panel>);
    expect(screen.getByText('Just content')).toHaveClass('lcd');
  });
});
