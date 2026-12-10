import { describe, expect, it } from 'vitest';
import { loadDocumentFromText } from '../persistence/pipeline';
import {
  PERF_LEAVES_PER_SECTION,
  PERF_SECTIONS,
  createPerfDocument,
  perfEnvelope,
} from './perfDocument';

describe('performance fixture (P10-D2)', () => {
  it('has exactly 200 nodes: 20 Sections with 9 leaves each', () => {
    const doc = createPerfDocument();
    expect(Object.keys(doc.nodes)).toHaveLength(200);
    expect(doc.rootIds).toHaveLength(PERF_SECTIONS);
    for (const id of doc.rootIds) {
      const section = doc.nodes[id];
      expect(section?.type).toBe('section');
      expect(section?.type === 'section' && section.children).toHaveLength(PERF_LEAVES_PER_SECTION);
    }
  });

  it('passes the full load pipeline unchanged (never silently invalid)', () => {
    const result = loadDocumentFromText(perfEnvelope());
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.document).toEqual(createPerfDocument());
  });

  it('needs no network: no image has a src', () => {
    const images = Object.values(createPerfDocument().nodes).filter((n) => n.type === 'image');
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) expect(image.type === 'image' && image.props.src).toBe('');
  });
});
