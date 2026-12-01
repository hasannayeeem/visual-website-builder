import { describe, expect, it } from 'vitest';
import type { IdGenerator } from '../ids';
import { buildDoc, deepFreeze, sequentialIds } from './__fixtures__/builders';
import { checkInvariants } from './invariants';
import {
  addNode,
  duplicateNode,
  moveNode,
  removeNode,
  updateNodeProps,
  updatePageSettings,
} from './operations';
import { PageDocumentSchema, type PageDocument } from './schema';

/** s1: [h1, t1, b1], s2: [i1], s3: [] — deep-frozen so any mutation throws. */
const fixture = (): PageDocument =>
  deepFreeze(
    buildDoc([
      {
        id: 's1',
        children: [
          { id: 'h1', type: 'heading' },
          { id: 't1', type: 'text' },
          { id: 'b1', type: 'button' },
        ],
      },
      { id: 's2', children: [{ id: 'i1', type: 'image' }] },
      { id: 's3' },
    ]),
  );

const emptyDoc = (): PageDocument => deepFreeze({ ...fixture(), rootIds: [], nodes: {} });

const children = (doc: PageDocument, sectionId: string): readonly string[] => {
  const node = doc.nodes[sectionId];
  if (node?.type !== 'section') throw new Error(`${sectionId} is not a section`);
  return node.children;
};

const expectValid = (doc: PageDocument) => {
  expect(checkInvariants(doc)).toEqual([]);
  expect(PageDocumentSchema.safeParse(doc).success).toBe(true);
};

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw new Error(`Expected ok, got ${JSON.stringify(result.error)}`);
  return result.value;
}

describe('addNode', () => {
  it('inserts a section at a root index and returns its ID', () => {
    const doc = fixture();
    const { document, nodeId } = unwrap(
      addNode(doc, 'section', { parentId: null, index: 1 }, sequentialIds('n')),
    );
    expect(nodeId).toBe('n-1');
    expect(document.rootIds).toEqual(['s1', 'n-1', 's2', 's3']);
    expect(document.nodes['n-1']).toMatchObject({ type: 'section', children: [] });
    expectValid(document);
  });

  it('inserts a leaf into a section at an index and shares untouched nodes', () => {
    const doc = fixture();
    const { document, nodeId } = unwrap(
      addNode(doc, 'text', { parentId: 's1', index: 1 }, sequentialIds('n')),
    );
    expect(nodeId).toBe('n-1');
    expect(children(document, 's1')).toEqual(['h1', 'n-1', 't1', 'b1']);
    expect(document.nodes.s2).toBe(doc.nodes.s2);
    expect(document.nodes.h1).toBe(doc.nodes.h1);
    expect(document.page).toBe(doc.page);
    expectValid(document);
  });

  it('appends to an empty section', () => {
    const { document } = unwrap(
      addNode(fixture(), 'image', { parentId: 's3', index: 0 }, sequentialIds('n')),
    );
    expect(children(document, 's3')).toEqual(['n-1']);
  });

  describe('leaf at the root (decision D4, SPEC E4)', () => {
    it('in an empty document atomically creates a section and the leaf, returning the leaf ID', () => {
      const doc = emptyDoc();
      const { document, nodeId } = unwrap(
        addNode(doc, 'heading', { parentId: null, index: 0 }, sequentialIds('n')),
      );
      const [sectionId] = document.rootIds;
      expect(document.rootIds).toHaveLength(1);
      expect(document.nodes[sectionId!]?.type).toBe('section');
      expect(nodeId).not.toBe(sectionId);
      expect(document.nodes[nodeId]?.type).toBe('heading');
      expect(children(document, sectionId!)).toEqual([nodeId]);
      expect(Object.keys(document.nodes)).toHaveLength(2);
      expectValid(document);
    });

    it('is rejected when sections exist', () => {
      const doc = fixture();
      const result = addNode(doc, 'text', { parentId: null, index: 0 }, sequentialIds('n'));
      expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PLACEMENT' } });
    });

    it('is rejected in an empty document at a non-zero index', () => {
      const result = addNode(emptyDoc(), 'text', { parentId: null, index: 1 }, sequentialIds('n'));
      expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PLACEMENT' } });
    });
  });

  it.each([
    ['a section inside a section', 'section', { parentId: 's1', index: 0 }],
    ['a leaf inside a leaf', 'text', { parentId: 'h1', index: 0 }],
    ['an unknown parent', 'text', { parentId: 'ghost', index: 0 }],
    ['an index past the end', 'text', { parentId: 's1', index: 4 }],
    ['a negative index', 'section', { parentId: null, index: -1 }],
  ] as const)('rejects %s with INVALID_PLACEMENT', (_label, type, placement) => {
    const result = addNode(fixture(), type, placement, sequentialIds('n'));
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PLACEMENT' } });
  });

  it('throws if the ID generator returns an existing or invalid ID (programmer error)', () => {
    const fixed = (id: string): IdGenerator => ({ next: () => id });
    expect(() => addNode(fixture(), 'text', { parentId: 's1', index: 0 }, fixed('t1'))).toThrow(
      /ID/,
    );
    expect(() => addNode(fixture(), 'text', { parentId: 's1', index: 0 }, fixed('bad id'))).toThrow(
      /ID/,
    );
    expect(() => addNode(emptyDoc(), 'text', { parentId: null, index: 0 }, fixed('same'))).toThrow(
      /ID/,
    );
  });
});

describe('ID generator contract failures (I-4)', () => {
  /** Returns the given IDs in order, then throws if exhausted. */
  const scripted = (...sequence: string[]): IdGenerator => {
    let i = 0;
    return {
      next: () => {
        const id = sequence[i++];
        if (id === undefined) throw new Error('script exhausted');
        return id;
      },
    };
  };

  it.each([
    [
      'addNode with a colliding ID',
      (doc: PageDocument) => addNode(doc, 'text', { parentId: 's1', index: 0 }, scripted('t1')),
    ],
    [
      'addNode with a malformed ID',
      (doc: PageDocument) => addNode(doc, 'text', { parentId: 's1', index: 0 }, scripted('bad id')),
    ],
    [
      'addNode with a reserved ID',
      (doc: PageDocument) =>
        addNode(doc, 'section', { parentId: null, index: 0 }, scripted('constructor')),
    ],
    [
      'duplicateNode of a section failing on the 2nd ID (partway through child copies)',
      (doc: PageDocument) => duplicateNode(doc, 's1', scripted('c-1', 'h1')),
    ],
    [
      'duplicateNode of a section repeating an ID it already drew',
      (doc: PageDocument) => duplicateNode(doc, 's1', scripted('c-1', 'c-2', 'c-1')),
    ],
  ])('%s throws and leaves the input document untouched', (_label, run) => {
    const doc = fixture();
    const before = JSON.stringify(doc);
    expect(() => run(doc)).toThrow(/ID/);
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('the D4 auto-section path throws before producing any document when the leaf ID collides', () => {
    const doc = emptyDoc();
    const before = JSON.stringify(doc);
    expect(() =>
      addNode(doc, 'heading', { parentId: null, index: 0 }, scripted('sec', 'sec')),
    ).toThrow(/duplicate ID/);
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('user-facing validation failures still return Result errors, not exceptions', () => {
    const ids = scripted();
    expect(() => addNode(fixture(), 'text', { parentId: null, index: 0 }, ids)).not.toThrow();
    expect(addNode(fixture(), 'text', { parentId: null, index: 0 }, ids)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PLACEMENT' },
    });
    expect(duplicateNode(fixture(), 'ghost', ids)).toMatchObject({
      ok: false,
      error: { code: 'NODE_NOT_FOUND' },
    });
  });
});

describe('removeNode', () => {
  it('removes a leaf from its section and the node map', () => {
    const doc = fixture();
    const document = unwrap(removeNode(doc, 't1'));
    expect(children(document, 's1')).toEqual(['h1', 'b1']);
    expect(document.nodes.t1).toBeUndefined();
    expect(document.nodes.s2).toBe(doc.nodes.s2);
    expectValid(document);
  });

  it('removes a section together with its children', () => {
    const document = unwrap(removeNode(fixture(), 's1'));
    expect(document.rootIds).toEqual(['s2', 's3']);
    for (const id of ['s1', 'h1', 't1', 'b1']) expect(document.nodes[id]).toBeUndefined();
    expectValid(document);
  });

  it('removing the last section leaves an empty, valid document (SPEC E3)', () => {
    let doc = fixture();
    for (const id of ['s1', 's2', 's3']) doc = unwrap(removeNode(doc, id));
    expect(doc.rootIds).toEqual([]);
    expect(doc.nodes).toEqual({});
    expectValid(doc);
  });

  it.each(['ghost', 'constructor', '__proto__'])('returns NODE_NOT_FOUND for %s', (id) => {
    expect(removeNode(fixture(), id)).toMatchObject({
      ok: false,
      error: { code: 'NODE_NOT_FOUND', nodeId: id },
    });
  });
});

describe('duplicateNode', () => {
  it('duplicates a leaf directly after the original with a new ID and deep-copied props', () => {
    const doc = fixture();
    const { document, nodeId } = unwrap(duplicateNode(doc, 't1', sequentialIds('c')));
    expect(nodeId).toBe('c-1');
    expect(children(document, 's1')).toEqual(['h1', 't1', 'c-1', 'b1']);
    expect(document.nodes['c-1']?.props).toEqual(doc.nodes.t1?.props);
    expect(document.nodes['c-1']?.props).not.toBe(doc.nodes.t1?.props);
    expectValid(document);
  });

  it('duplicates a section after the original with re-IDed children and returns the section ID', () => {
    const { document, nodeId } = unwrap(duplicateNode(fixture(), 's1', sequentialIds('c')));
    expect(document.rootIds).toEqual(['s1', nodeId, 's2', 's3']);
    const copied = children(document, nodeId);
    expect(copied).toHaveLength(3);
    expect(copied.some((id) => ['h1', 't1', 'b1'].includes(id))).toBe(false);
    expect(copied.map((id) => document.nodes[id]?.type)).toEqual(['heading', 'text', 'button']);
    expectValid(document);
  });

  it('gives every copied child of a large section a unique new ID (SPEC E21)', () => {
    const many = deepFreeze(
      buildDoc([
        {
          id: 's',
          children: Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, type: 'text' as const })),
        },
      ]),
    );
    const { document, nodeId } = unwrap(duplicateNode(many, 's', sequentialIds('c')));
    const copied = children(document, nodeId);
    expect(new Set(copied).size).toBe(50);
    expectValid(document);
  });

  it('returns NODE_NOT_FOUND for unknown IDs', () => {
    expect(duplicateNode(fixture(), 'ghost', sequentialIds('c'))).toMatchObject({
      ok: false,
      error: { code: 'NODE_NOT_FOUND' },
    });
  });
});

describe('moveNode', () => {
  it('reorders within a section; index is in the list after removal', () => {
    const document = unwrap(moveNode(fixture(), 'h1', { parentId: 's1', index: 2 }));
    expect(children(document, 's1')).toEqual(['t1', 'b1', 'h1']);
    expectValid(document);
  });

  it('moves a leaf across sections, including into an empty section', () => {
    let doc = unwrap(moveNode(fixture(), 't1', { parentId: 's2', index: 0 }));
    expect(children(doc, 's1')).toEqual(['h1', 'b1']);
    expect(children(doc, 's2')).toEqual(['t1', 'i1']);
    doc = unwrap(moveNode(doc, 'i1', { parentId: 's3', index: 0 }));
    expect(children(doc, 's3')).toEqual(['i1']);
    expectValid(doc);
  });

  it('reorders sections at the root', () => {
    const document = unwrap(moveNode(fixture(), 's3', { parentId: null, index: 0 }));
    expect(document.rootIds).toEqual(['s3', 's1', 's2']);
    expectValid(document);
  });

  it('returns the same document reference for a move to the current position (SPEC E6)', () => {
    const doc = fixture();
    expect(unwrap(moveNode(doc, 't1', { parentId: 's1', index: 1 }))).toBe(doc);
    expect(unwrap(moveNode(doc, 's2', { parentId: null, index: 1 }))).toBe(doc);
  });

  it.each([
    ['a leaf to the root', 't1', { parentId: null, index: 0 }],
    ['a section into a section', 's2', { parentId: 's1', index: 0 }],
    ['a leaf into a leaf', 't1', { parentId: 'h1', index: 0 }],
    ['past the end after removal', 'h1', { parentId: 's1', index: 3 }],
    ['to a non-integer index', 'h1', { parentId: 's1', index: 0.5 }],
  ] as const)('rejects moving %s with INVALID_PLACEMENT', (_label, id, placement) => {
    expect(moveNode(fixture(), id, placement)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PLACEMENT' },
    });
  });

  it('returns NODE_NOT_FOUND for unknown IDs', () => {
    expect(moveNode(fixture(), 'ghost', { parentId: 's1', index: 0 })).toMatchObject({
      ok: false,
      error: { code: 'NODE_NOT_FOUND' },
    });
  });
});

describe('updateNodeProps', () => {
  it('applies a shallow patch and shares untouched nodes', () => {
    const doc = fixture();
    const document = unwrap(updateNodeProps(doc, 'h1', { text: 'Welcome', level: 1 }));
    expect(document.nodes.h1?.props).toMatchObject({ text: 'Welcome', level: 1 });
    expect(document.nodes.t1).toBe(doc.nodes.t1);
    expect(document.rootIds).toBe(doc.rootIds);
    expectValid(document);
  });

  it('deep-merges nested style patches', () => {
    const doc = fixture();
    const document = unwrap(
      updateNodeProps(doc, 'h1', {
        style: { fontSize: { value: 32, unit: 'px' }, color: '#111111' },
      }),
    );
    const style = (document.nodes.h1?.props as { style: Record<string, unknown> }).style;
    expect(style).toMatchObject({ fontSize: { value: 32, unit: 'px' }, color: '#111111' });
    expect(style.margin).toEqual(
      (doc.nodes.h1?.props as { style: Record<string, unknown> }).style.margin,
    );
  });

  it('merges a partial nested object (e.g. only one padding side)', () => {
    const document = unwrap(
      updateNodeProps(fixture(), 's1', { style: { padding: { top: { value: 8, unit: 'px' } } } }),
    );
    expect((document.nodes.s1?.props as { style: { padding: unknown } }).style.padding).toEqual({
      top: { value: 8, unit: 'px' },
      right: { value: 24, unit: 'px' },
      bottom: { value: 24, unit: 'px' },
      left: { value: 24, unit: 'px' },
    });
  });

  it('clears an optional style field when patched with undefined', () => {
    const withColor = unwrap(updateNodeProps(fixture(), 'b1', { style: { color: '#000000' } }));
    const cleared = unwrap(
      updateNodeProps(deepFreeze(withColor), 'b1', { style: { color: undefined } }),
    );
    expect(Object.hasOwn((cleared.nodes.b1?.props as { style: object }).style, 'color')).toBe(
      false,
    );
    expectValid(cleared);
  });

  it('returns the same document reference for a no-op patch', () => {
    const doc = fixture();
    expect(unwrap(updateNodeProps(doc, 'h1', { text: 'Heading' }))).toBe(doc);
    expect(unwrap(updateNodeProps(doc, 'h1', {}))).toBe(doc);
  });

  it('never changes section children', () => {
    const doc = fixture();
    const document = unwrap(updateNodeProps(doc, 's1', { direction: 'row' }));
    expect(children(document, 's1')).toEqual(children(doc, 's1'));
  });

  it.each([
    ['an invalid color', 'h1', { style: { color: 'red' } }, 'style.color'],
    [
      'an out-of-range length',
      'h1',
      { style: { fontSize: { value: 4, unit: 'px' } } },
      'style.fontSize.value',
    ],
    ['an unknown key', 'h1', { colour: '#000000' }, ''],
    ['clearing a required field', 'h1', { text: undefined }, 'text'],
    ['a wrong value type', 'h1', { level: '1' }, 'level'],
    ['a prop of another component type', 't1', { level: 2 }, ''],
    ['an array where an object is expected', 'h1', { style: [] }, 'style'],
  ] as const)(
    'rejects %s with INVALID_PROPS and leaves the document unchanged',
    (_label, id, patch, path) => {
      const doc = fixture();
      const result = updateNodeProps(doc, id, patch);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('INVALID_PROPS');
      if (result.error.code === 'INVALID_PROPS' && path) {
        expect(result.error.issues.map((issue) => issue.path)).toContain(path);
      }
    },
  );

  it.each([
    '{"__proto__":{"polluted":true}}',
    '{"style":{"constructor":{"prototype":{"polluted":true}}}}',
    '{"prototype":1}',
  ])('rejects prototype-pollution keys %s', (json) => {
    const result = updateNodeProps(fixture(), 'h1', JSON.parse(json) as Record<string, unknown>);
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PROPS' } });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  describe('dangerous keys at every supported property-path level (I-2)', () => {
    // Supported property paths reach depth 3 (e.g. style.padding.top.value).
    const PARENT_PATHS = ['', 'style', 'style.padding', 'style.padding.top'] as const;
    const KEYS = ['__proto__', 'constructor', 'prototype'] as const;

    /** Builds `{a:{b:{<key>:{polluted:true}}}}` via JSON so `__proto__` is an own key. */
    const nestedPatch = (parentPath: string, key: string): Record<string, unknown> => {
      const segments = parentPath ? parentPath.split('.') : [];
      const json = [...segments, key].reduceRight(
        (inner, segment) => `{${JSON.stringify(segment)}:${inner}}`,
        '{"polluted":true}',
      );
      return JSON.parse(json) as Record<string, unknown>;
    };

    const cases = PARENT_PATHS.flatMap((parentPath) =>
      KEYS.map((key) => [parentPath ? `${parentPath}.${key}` : key, parentPath, key] as const),
    );

    it.each(cases)('rejects %s without changing anything', (fullPath, parentPath, key) => {
      const doc = fixture();
      const before = JSON.stringify(doc);
      const result = updateNodeProps(doc, 'h1', nestedPatch(parentPath, key));

      expect(result.ok).toBe(false);
      if (result.ok || result.error.code !== 'INVALID_PROPS')
        throw new Error('expected INVALID_PROPS');
      expect(result.error.issues).toEqual([{ path: fullPath, message: 'Forbidden key' }]);
      expect(JSON.stringify(doc)).toBe(before);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(Object.prototype).not.toHaveProperty('polluted');
    });

    it.each(KEYS)('rejects %s in page-settings patches (flat object: top level only)', (key) => {
      const doc = fixture();
      const result = updatePageSettings(doc, nestedPatch('', key));
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'INVALID_PAGE_SETTINGS', issues: [{ path: key, message: 'Forbidden key' }] },
      });
      expect(Object.prototype).not.toHaveProperty('polluted');
    });
  });

  it('accepts null-prototype patch objects (a common safe-dictionary form)', () => {
    const style: Record<string, unknown> = Object.assign(Object.create(null) as object, {
      color: '#222222',
    });
    const patch: Record<string, unknown> = Object.assign(Object.create(null) as object, { style });
    const document = unwrap(updateNodeProps(fixture(), 'h1', patch));
    expect((document.nodes.h1?.props as { style: { color?: string } }).style.color).toBe('#222222');
  });

  it.each([null, [], 'text', 1])('rejects a non-object patch %j', (patch) => {
    const result = updateNodeProps(fixture(), 'h1', patch as unknown as Record<string, unknown>);
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PROPS' } });
  });

  it('returns NODE_NOT_FOUND for unknown IDs', () => {
    expect(updateNodeProps(fixture(), 'ghost', { text: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'NODE_NOT_FOUND' },
    });
  });
});

describe('updatePageSettings', () => {
  it('applies a valid patch and shares the node map', () => {
    const doc = fixture();
    const document = unwrap(updatePageSettings(doc, { title: 'Home', lang: 'en-GB' }));
    expect(document.page).toEqual({ title: 'Home', description: '', lang: 'en-GB' });
    expect(document.nodes).toBe(doc.nodes);
  });

  it('returns the same document reference for a no-op patch', () => {
    const doc = fixture();
    expect(unwrap(updatePageSettings(doc, { lang: 'en' }))).toBe(doc);
  });

  it.each([
    ['an invalid language', { lang: 'english' }, 'lang'],
    ['a title over the limit', { title: 'x'.repeat(201) }, 'title'],
    ['an unknown key', { favicon: 'x' }, ''],
    ['clearing a required field', { title: undefined }, 'title'],
    ['a forbidden key', JSON.parse('{"__proto__":{"x":1}}'), '__proto__'],
  ])('rejects %s with INVALID_PAGE_SETTINGS', (_label, patch, path) => {
    const result = updatePageSettings(fixture(), patch as Record<string, unknown>);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_PAGE_SETTINGS');
    if (result.error.code === 'INVALID_PAGE_SETTINGS' && path) {
      expect(result.error.issues.map((issue) => issue.path)).toContain(path);
    }
  });

  it('rejects a non-object patch', () => {
    expect(updatePageSettings(fixture(), null as unknown as Record<string, unknown>)).toMatchObject(
      {
        ok: false,
        error: { code: 'INVALID_PAGE_SETTINGS' },
      },
    );
  });
});
