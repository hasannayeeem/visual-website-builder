import { describe, expect, it } from 'vitest';
import { buildDoc } from './__fixtures__/builders';
import { canPlace } from './placement';

const doc = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
    ],
  },
  { id: 's2' },
]);

describe('canPlace', () => {
  describe('sections', () => {
    it.each([0, 1, 2])('may be placed at root index %i', (index) => {
      expect(canPlace(doc, 'section', { parentId: null, index })).toBe(true);
    });

    it('may not be placed past the end of the root', () => {
      expect(canPlace(doc, 'section', { parentId: null, index: 3 })).toBe(false);
    });

    it('may not be nested in a section (ADR-009)', () => {
      expect(canPlace(doc, 'section', { parentId: 's1', index: 0 })).toBe(false);
    });
  });

  describe('leaves', () => {
    it.each(['heading', 'text', 'image', 'button'] as const)(
      '%s may be placed in a section',
      (type) => {
        expect(canPlace(doc, type, { parentId: 's1', index: 0 })).toBe(true);
        expect(canPlace(doc, type, { parentId: 's1', index: 2 })).toBe(true);
        expect(canPlace(doc, type, { parentId: 's2', index: 0 })).toBe(true);
      },
    );

    it('may not be placed past the end of a section', () => {
      expect(canPlace(doc, 'text', { parentId: 's1', index: 3 })).toBe(false);
      expect(canPlace(doc, 'text', { parentId: 's2', index: 1 })).toBe(false);
    });

    it('may not be placed at the root', () => {
      expect(canPlace(doc, 'text', { parentId: null, index: 0 })).toBe(false);
    });

    it('may not be placed inside another leaf', () => {
      expect(canPlace(doc, 'text', { parentId: 'h1', index: 0 })).toBe(false);
    });

    it('may not be placed in an unknown parent', () => {
      expect(canPlace(doc, 'text', { parentId: 'ghost', index: 0 })).toBe(false);
      expect(canPlace(doc, 'text', { parentId: 'constructor', index: 0 })).toBe(false);
    });
  });

  it.each([-1, 0.5, NaN, Infinity])('rejects invalid index %s', (index) => {
    expect(canPlace(doc, 'section', { parentId: null, index })).toBe(false);
    expect(canPlace(doc, 'text', { parentId: 's1', index })).toBe(false);
  });
});
