import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { CallsignInput, DisplayField, PasswordField, Select } from './fields.tsx';
import { SlotMeter, SMeter } from './meters.tsx';
import { Readout, ReadoutItem } from './Readout.tsx';

describe('DisplayField', () => {
  it('has a visible label and links its hint', async () => {
    const { container } = render(
      <DisplayField label="Mobile phone" hint="Shared only if you opt in." />,
    );
    const input = screen.getByRole('textbox', { name: 'Mobile phone' });

    expect(input).toHaveAccessibleDescription('Shared only if you opt in.');
    expect(input).not.toHaveAttribute('aria-invalid');
    await expectNoAxeViolations(container);
  });

  it('TR-9.4 marks errors invalid, links them, and announces them', async () => {
    const { container } = render(
      <DisplayField label="Station name" error="Enter a station name." />,
    );
    const input = screen.getByRole('textbox', { name: 'Station name' });

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a station name.');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a station name.');
    await expectNoAxeViolations(container);
  });
});

describe('PasswordField', () => {
  it('FR-2.10 shows and hides the password with a named toggle key', async () => {
    const { container } = render(<PasswordField label="Password" hint="At least 12 characters." />);
    const input = screen.getByLabelText('Password');
    const key = screen.getByRole('button', { name: 'Show password' });
    expect(input).toHaveAttribute('type', 'password');
    expect(key).toHaveAttribute('aria-pressed', 'false');
    await userEvent.type(input, 'radio-check');
    await userEvent.click(key);
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveValue('radio-check');
    expect(key).toHaveAttribute('aria-pressed', 'true');
    expect(input).toHaveAccessibleDescription('At least 12 characters.');
    await expectNoAxeViolations(container);
    await userEvent.click(key);
    expect(input).toHaveAttribute('type', 'password');
  });

  it('FR-2.10 hides the password again when the form is sent', async () => {
    render(
      <form onSubmit={(e) => e.preventDefault()}>
        <PasswordField label="Password" />
        <button type="submit">Sign in</button>
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Show password' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});

describe('CallsignInput', () => {
  it('FR-7.2 converts callsigns to upper case as you type', async () => {
    render(<CallsignInput label="Callsign" />);
    const input = screen.getByRole('textbox', { name: 'Callsign' });

    await userEvent.type(input, 'n0call');

    expect(input).toHaveValue('N0CALL');
  });
});

describe('Select', () => {
  it('is a labelled native select', async () => {
    const { container } = render(
      <Select
        label="T-shirt size"
        defaultValue="L"
        options={[
          { value: 'M', label: 'M' },
          { value: 'L', label: 'L' },
        ]}
      />,
    );

    expect(screen.getByRole('combobox', { name: 'T-shirt size' })).toHaveValue('L');
    await expectNoAxeViolations(container);
  });
});

describe('meters and readouts', () => {
  it('describe their values in words for screen readers', async () => {
    const { container } = render(
      <>
        <SMeter filled={8} total={13} label="Slots filled" />
        <SlotMeter filled={2} needed={3} />
        <Readout label="Time cursor" value="10:00">
          <ReadoutItem label="On duty" value="6 / 11" />
        </Readout>
      </>,
    );

    expect(screen.getByRole('img', { name: 'Slots filled: 8 of 13' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '2 of 3 slots filled' })).toBeInTheDocument();
    expect(screen.getByText(/Time cursor/)).toHaveClass('sr-only');
    await expectNoAxeViolations(container);
  });
});
