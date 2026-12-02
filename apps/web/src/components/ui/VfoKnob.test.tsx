import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { VfoKnob } from './VfoKnob.tsx';

function Example({ start = 6 }: { start?: number }) {
  const [value, setValue] = useState(start);
  return (
    <VfoKnob
      label="Time cursor"
      value={value}
      onChange={setValue}
      max={19}
      valueText={(v) => `${String(4 + v).padStart(2, '0')}:00`}
      stepButtons={{
        decrease: '−1H',
        increase: '+1H',
        decreaseDescription: 'one hour earlier',
        increaseDescription: 'one hour later',
      }}
    />
  );
}

const knob = () => screen.getByRole('slider', { name: 'Time cursor' });

function wheel(deltaY: number, deltaMode = 0) {
  // The knob listens with a native (non-React) listener, so wrap in act() to apply state updates.
  const event = new WheelEvent('wheel', { deltaY, deltaMode, bubbles: true, cancelable: true });
  act(() => {
    knob().dispatchEvent(event);
  });
  return event;
}

describe('VfoKnob (Style Guide §6.9)', () => {
  it('is an accessible slider with a readable value', async () => {
    const { container } = render(<Example />);

    expect(knob()).toHaveAttribute('aria-valuenow', '6');
    expect(knob()).toHaveAttribute('aria-valuemin', '0');
    expect(knob()).toHaveAttribute('aria-valuemax', '19');
    expect(knob()).toHaveAttribute('aria-valuetext', '10:00');
    await expectNoAxeViolations(container);
  });

  it('steps with the keyboard: arrows, Page Up/Down, Home/End', async () => {
    render(<Example />);
    knob().focus();

    await userEvent.keyboard('{ArrowRight}');
    expect(knob()).toHaveAttribute('aria-valuenow', '7');
    await userEvent.keyboard('{ArrowDown}');
    expect(knob()).toHaveAttribute('aria-valuenow', '6');
    await userEvent.keyboard('{PageUp}');
    expect(knob()).toHaveAttribute('aria-valuenow', '11');
    await userEvent.keyboard('{End}');
    expect(knob()).toHaveAttribute('aria-valuenow', '19');
    await userEvent.keyboard('{Home}');
    expect(knob()).toHaveAttribute('aria-valuenow', '0');
  });

  it('turns with the mouse wheel and stops the page scrolling', () => {
    render(<Example />);

    const event = wheel(-100); // one notch up
    expect(event.defaultPrevented).toBe(true);
    expect(knob()).toHaveAttribute('aria-valuenow', '7');

    wheel(100);
    expect(knob()).toHaveAttribute('aria-valuenow', '6');
  });

  it('accumulates small trackpad movements into whole steps (80 px per step)', () => {
    render(<Example />);

    wheel(-30);
    wheel(-30);
    expect(knob()).toHaveAttribute('aria-valuenow', '6');
    wheel(-30);
    expect(knob()).toHaveAttribute('aria-valuenow', '7');
  });

  it('counts wheels that scroll by lines as 33 px per line', () => {
    render(<Example />);

    wheel(-3, 1); // 3 lines = 99 px
    expect(knob()).toHaveAttribute('aria-valuenow', '7');
  });

  it('changes value when dragged sideways (12 px per step)', () => {
    render(<Example />);

    fireEvent.pointerDown(knob(), { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(knob(), { clientX: 136, pointerId: 1 });
    fireEvent.pointerUp(knob(), { clientX: 136, pointerId: 1 });

    expect(knob()).toHaveAttribute('aria-valuenow', '9');
  });

  it('clamps at the ends instead of wrapping around', async () => {
    render(<Example start={19} />);

    wheel(-100);
    expect(knob()).toHaveAttribute('aria-valuenow', '19');
    expect(screen.getByRole('button', { name: /one hour later/ })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: /one hour earlier/ }));
    expect(knob()).toHaveAttribute('aria-valuenow', '18');
  });
});
