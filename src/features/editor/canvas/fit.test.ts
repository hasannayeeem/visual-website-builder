import { describe, expect, it } from 'vitest';
import { contentBox, fitScale, scalePercent } from './fit';

describe('fitScale (auto-fit, P7-D9)', () => {
  it('is 1 when the logical width fits: never upscales', () => {
    expect(fitScale(1280, 1280)).toBe(1);
    expect(fitScale(1900, 1280)).toBe(1);
    expect(fitScale(400, 375)).toBe(1);
  });

  it('shrinks proportionally to the available width, with no minimum', () => {
    expect(fitScale(640, 1280)).toBe(0.5);
    expect(fitScale(436, 1280)).toBeCloseTo(0.34, 2);
    expect(fitScale(100, 1280)).toBeGreaterThan(0);
    expect(fitScale(100, 1280)).toBeLessThan(0.1);
  });

  it('rounds down, so the scaled frame never exceeds the available width', () => {
    for (const available of [436, 692, 851.5, 1231, 1279.9]) {
      for (const logical of [1280, 768, 375]) {
        const scale = fitScale(available, logical);
        expect(scale).toBeLessThanOrEqual(1);
        expect(logical * scale).toBeLessThanOrEqual(available);
        expect(logical * scale).toBeGreaterThan(Math.min(available, logical) - 2);
      }
    }
  });

  it('is 1 when nothing was measured (no layout, hidden work area)', () => {
    expect(fitScale(0, 1280)).toBe(1);
    expect(fitScale(-48, 1280)).toBe(1);
    expect(fitScale(Number.NaN, 1280)).toBe(1);
  });
});

describe('scalePercent', () => {
  it('shows whole percent, rounded down, so 100% always means unscaled', () => {
    expect(scalePercent(1)).toBe(100);
    expect(scalePercent(0.999)).toBe(99);
    expect(scalePercent(0.54)).toBe(54);
    expect(scalePercent(0.29)).toBe(29);
  });
});

describe('contentBox', () => {
  it('is the client size minus the padding', () => {
    const element = document.createElement('div');
    element.style.padding = '24px';
    Object.defineProperty(element, 'clientWidth', { value: 700 });
    Object.defineProperty(element, 'clientHeight', { value: 500 });
    document.body.append(element);
    expect(contentBox(element)).toEqual({ width: 652, height: 452 });
    element.remove();
  });
});
