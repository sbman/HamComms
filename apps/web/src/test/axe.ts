import axe from 'axe-core';
import { expect } from 'vitest';

/**
 * Fails on serious or critical accessibility violations (TR-9.2).
 * Color contrast can't be computed without real CSS layout, so it is checked
 * in the Playwright tests instead.
 */
export async function expectNoAxeViolations(container: Element): Promise<void> {
  const results = await axe.run(container, {
    resultTypes: ['violations'],
    rules: { 'color-contrast': { enabled: false } },
  });
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`);
  expect(serious).toEqual([]);
}
