import { describe, expect, it } from 'vitest';
import { buildDoc } from '../model/__fixtures__/builders';
import { createRandom } from '../model/__fixtures__/prng';
import type { LeafType } from '../components/types';
import type { Node, PageDocument } from '../model/schema';
import { PAYLOADS } from '../export/__fixtures__/payloads';
import { RULE_BASED_PROVIDER_ID, createRuleBasedProvider } from './ruleBasedProvider';
import { IssueSchema, type Rule } from './types';
import { RULES } from './rules';

const live = () => new AbortController().signal;

function withProps(doc: PageDocument, id: string, patch: Record<string, unknown>): PageDocument {
  const node = doc.nodes[id];
  if (!node) throw new Error('fixture');
  return {
    ...doc,
    nodes: { ...doc.nodes, [id]: { ...node, props: { ...node.props, ...patch } } as Node },
  };
}

describe('RuleBasedProvider (SPEC §12.1, US-12)', () => {
  it('is the rule-based provider and analyzes with every rule', async () => {
    const provider = createRuleBasedProvider();
    expect(provider.id).toBe(RULE_BASED_PROVIDER_ID);
    expect(RULE_BASED_PROVIDER_ID).toBe('rule-based');
    const doc = { ...buildDoc([{ id: 's' }]), page: { title: '', description: '', lang: 'en' } };
    const issues = await provider.analyze(doc, { signal: live() });
    expect(issues.map((issue) => issue.ruleId).sort()).toEqual(
      ['design/empty-section', 'seo/description', 'seo/h1-count', 'seo/title'].sort(),
    );
  });

  it('adds a deterministic id "<ruleId>:<nodeId|page>" and the source (P9-D6)', async () => {
    const doc = buildDoc([{ id: 's' }]);
    const issues = await createRuleBasedProvider().analyze(doc, { signal: live() });
    expect(issues).toContainEqual(
      expect.objectContaining({ id: 'design/empty-section:s', source: 'rule-based', nodeId: 's' }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({ id: 'seo/h1-count:page', nodeId: null }),
    );
    // Same document, same output.
    expect(await createRuleBasedProvider().analyze(doc, { signal: live() })).toEqual(issues);
  });

  it('orders page issues first, then nodes in document order, then rule order (P9-D6)', async () => {
    let doc = buildDoc([
      { id: 'a', children: [{ id: 'b1', type: 'button' }] },
      { id: 'z' },
      { id: 'c', children: [{ id: 'i', type: 'image' }] },
    ]);
    doc = withProps(doc, 'b1', { label: '', href: 'javascript:x' });
    doc = { ...doc, page: { ...doc.page, title: '' } };
    const issues = await createRuleBasedProvider().analyze(doc, { signal: live() });
    expect(issues.map((issue) => issue.id)).toEqual([
      'seo/title:page',
      'seo/description:page',
      'seo/h1-count:page',
      'a11y/button-label:b1',
      'security/unsafe-url:b1',
      'design/empty-section:z',
      'a11y/image-alt:i',
    ]);
  });

  it('rejects when the signal is already aborted, without running the rules', async () => {
    let ran = false;
    const spy: Rule = {
      id: 'test/spy',
      category: 'design',
      severity: 'info',
      check: () => {
        ran = true;
        return [];
      },
    };
    const controller = new AbortController();
    controller.abort();
    await expect(
      createRuleBasedProvider([spy]).analyze(buildDoc([]), { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(ran).toBe(false);
  });

  it('rejects when the signal is aborted during the pass', async () => {
    const controller = new AbortController();
    const aborting: Rule = {
      id: 'test/abort',
      category: 'design',
      severity: 'info',
      check: () => {
        controller.abort();
        return [];
      },
    };
    await expect(
      createRuleBasedProvider([aborting]).analyze(buildDoc([]), { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects (never throws synchronously) when a rule throws', async () => {
    const broken: Rule = {
      id: 'test/broken',
      category: 'design',
      severity: 'info',
      check: () => {
        throw new Error('boom');
      },
    };
    const result = createRuleBasedProvider([broken]).analyze(buildDoc([]), { signal: live() });
    await expect(result).rejects.toThrow('boom');
  });

  it('handles a 10,000-character text (E9)', async () => {
    const doc = withProps(buildDoc([{ id: 's', children: [{ id: 't', type: 'text' }] }]), 't', {
      text: 'x'.repeat(10_000),
    });
    const issues = await createRuleBasedProvider().analyze(doc, { signal: live() });
    expect(issues.every((issue) => issue.nodeId !== 't')).toBe(true);
  });

  it('never puts user content in messages or help (P9-D7)', async () => {
    const payload = PAYLOADS.join(' ');
    let doc = buildDoc([
      {
        id: 's',
        children: [
          { id: 'h', type: 'heading' },
          { id: 'b', type: 'button' },
          { id: 'i', type: 'image' },
        ],
      },
    ]);
    doc = withProps(doc, 'h', { text: payload.slice(0, 500), level: 4 });
    doc = withProps(doc, 'b', { label: payload.slice(0, 500), href: 'javascript:alert(1)' });
    doc = withProps(doc, 'i', { alt: '', src: 'javascript:alert(2)' });
    doc = {
      ...doc,
      page: { title: payload.slice(0, 200), description: payload.slice(0, 500), lang: 'en' },
    };
    const issues = await createRuleBasedProvider().analyze(doc, { signal: live() });
    expect(issues.length).toBeGreaterThan(3);
    for (const issue of issues) {
      for (const text of [issue.message, issue.help ?? '']) {
        expect(text).not.toMatch(/[<>"']|javascript|alert/i);
      }
    }
  });

  it('every output validates against IssueSchema, ids are unique (randomized sweep)', async () => {
    const types: LeafType[] = ['heading', 'text', 'image', 'button'];
    const colors = ['#000000', '#ffffff', '#777777', '#00000080', '#ffffff00', '#0958d9'];
    const urls = [
      '',
      ' ',
      'https://example.com',
      'javascript:x',
      '/a.png',
      'data:x',
      'mailto:a@b.c',
    ];
    for (let seed = 1; seed <= 200; seed += 1) {
      const rng = createRandom(seed);
      const outline = Array.from({ length: rng.int(4) }, (_, s) => ({
        id: `s${s}`,
        children: Array.from({ length: rng.int(5) }, (_, c) => ({
          id: `n${s}-${c}`,
          type: rng.pick(types),
        })),
      }));
      let doc = buildDoc(outline);
      for (const node of Object.values(doc.nodes)) {
        const style = { ...node.props.style };
        if (rng.chance(0.5)) style.backgroundColor = rng.pick(colors);
        if (node.type === 'section') {
          doc = withProps(doc, node.id, { style });
          continue;
        }
        if (node.type !== 'image' && rng.chance(0.5)) {
          Object.assign(style, { color: rng.pick(colors) });
        }
        const patch: Record<string, unknown> = { style };
        if (node.type === 'heading') patch.level = rng.pick([1, 2, 3, 4, 5, 6]);
        if (node.type === 'button') patch.href = rng.pick(urls);
        if (node.type === 'image') {
          patch.src = rng.pick(urls);
          patch.decorative = rng.chance(0.3);
        }
        doc = withProps(doc, node.id, patch);
      }
      const issues = await createRuleBasedProvider().analyze(doc, { signal: live() });
      for (const issue of issues) expect(IssueSchema.safeParse(issue).success, issue.id).toBe(true);
      expect(new Set(issues.map((issue) => issue.id)).size).toBe(issues.length);
      for (const issue of issues) {
        if (issue.nodeId !== null) expect(Object.hasOwn(doc.nodes, issue.nodeId)).toBe(true);
      }
    }
    expect(RULES.length).toBe(12);
  });
});
