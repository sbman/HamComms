import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { Button } from './Button.tsx';
import { LedSwitch } from './LedSwitch.tsx';
import { RotarySwitch } from './RotarySwitch.tsx';
import { Softkey, SoftkeyBar } from './Softkey.tsx';
import { StatusTag } from './StatusTag.tsx';
import { Stepper } from './Stepper.tsx';

describe('Button', () => {
  it('is a real button that reports clicks and defaults to type="button"', async () => {
    const onClick = vi.fn();
    const { container } = render(<Button onClick={onClick}>Request</Button>);

    const button = screen.getByRole('button', { name: 'Request' });
    await userEvent.click(button);

    expect(onClick).toHaveBeenCalledOnce();
    expect(button).toHaveAttribute('type', 'button');
    await expectNoAxeViolations(container);
  });

  it('does not fire when disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Submit AAR
      </Button>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Submit AAR' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Softkey', () => {
  it('marks the active key as pressed', async () => {
    const { container } = render(
      <SoftkeyBar label="Sections">
        <Softkey fkey="F1" label="Roster" active />
        <Softkey fkey="F2" label="Gear" />
      </SoftkeyBar>,
    );

    expect(screen.getByRole('group', { name: 'Sections' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Roster' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Gear' })).toHaveAttribute('aria-pressed', 'false');
    await expectNoAxeViolations(container);
  });
});

describe('RotarySwitch', () => {
  function Example() {
    const [value, setValue] = useState<'month' | 'list' | 'mine'>('month');
    return (
      <RotarySwitch
        label="Calendar view"
        value={value}
        onChange={setValue}
        options={[
          { value: 'month', label: 'Month' },
          { value: 'list', label: 'List' },
          { value: 'mine', label: 'Mine' },
        ]}
      />
    );
  }

  it('selects an option and reports it as pressed', async () => {
    const { container } = render(<Example />);

    await userEvent.click(screen.getByRole('button', { name: 'List' }));

    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'false');
    await expectNoAxeViolations(container);
  });
});

describe('LedSwitch', () => {
  function Example() {
    const [on, setOn] = useState(false);
    return (
      <LedSwitch label="Share my contact info with my event team" checked={on} onChange={setOn} />
    );
  }

  it('is a labelled switch that toggles by click and keyboard', async () => {
    const { container } = render(<Example />);
    const toggle = screen.getByRole('switch', { name: 'Share my contact info with my event team' });

    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    toggle.focus();
    await userEvent.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expectNoAxeViolations(container);
  });
});

describe('Stepper', () => {
  function Example() {
    const [n, setN] = useState(2);
    return (
      <Stepper
        label="Slots needed"
        value={n}
        onChange={setN}
        min={1}
        max={3}
        decreaseLabel="Fewer slots"
        increaseLabel="More slots"
      />
    );
  }

  it('steps within its limits and disables the key at each end', async () => {
    const { container } = render(<Example />);
    const input = screen.getByRole('spinbutton', { name: 'Slots needed' });
    const more = screen.getByRole('button', { name: 'More slots' });

    await userEvent.click(more);
    expect(input).toHaveValue(3);
    expect(more).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Fewer slots' }));
    await userEvent.click(screen.getByRole('button', { name: 'Fewer slots' }));
    expect(input).toHaveValue(1);
    expect(screen.getByRole('button', { name: 'Fewer slots' })).toBeDisabled();
    await expectNoAxeViolations(container);
  });

  it('clamps typed values', async () => {
    render(<Example />);
    const input = screen.getByRole('spinbutton', { name: 'Slots needed' });

    await userEvent.clear(input);
    await userEvent.type(input, '9');

    expect(input).toHaveValue(3);
  });
});

describe('StatusTag', () => {
  it('always pairs the status color with text', () => {
    render(
      <>
        <StatusTag status="staffed" />
        <StatusTag status="short" missing={2} />
        <StatusTag status="unstaffed" />
      </>,
    );

    expect(screen.getByText('Staffed')).toBeInTheDocument();
    expect(screen.getByText('Short 2')).toBeInTheDocument();
    expect(screen.getByText('Unstaffed')).toBeInTheDocument();
  });
});
