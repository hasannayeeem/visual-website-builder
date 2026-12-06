import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { SEEDED_DOCUMENT, openEditor, seedStorage, selectTarget } from './fixtures';

/**
 * @axe-core/playwright@4.14.1 ships its own playwright-core (^1.63) while @playwright/test is
 * pinned to 1.57.0 for macOS 13 (ADR-011), so its Page *type* differs from ours. The runtime
 * API it uses is compatible (verified by this test passing); only the type is cast here.
 * Flagged for review in PLAN P5 (dependency versions are an approval checkpoint).
 */
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]['page'];

/** P5 smoke check only; the full NFR-4 evidence (edit + preview + export) is P10. */
test.describe('accessibility smoke (axe)', () => {
  test('the editor has no serious or critical violations, with and without a selection', async ({
    page,
  }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
    const canvas = await openEditor(page);

    // Measure settled UI: wait until CSS transitions (e.g. a button becoming enabled) finish.
    const settled = () => page.waitForFunction(() => document.getAnimations().length === 0);
    const seriousOrCritical = async () =>
      (await new AxeBuilder({ page: page as unknown as AxePage }).analyze()).violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`);

    await settled();
    expect(await seriousOrCritical()).toEqual([]);
    await selectTarget(canvas, 'h1').click(); // node toolbar and property fields visible
    await settled();
    expect(await seriousOrCritical()).toEqual([]);
  });
});
