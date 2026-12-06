import { describe, expect, it, vi } from 'vitest';
import { IMPORT_MAX_BYTES } from '@/core/persistence/pipeline';
import { readTextFile } from './readTextFile';

describe('readTextFile (SPEC §9.7, M1 pre-check)', () => {
  it('reads the file as UTF-8 text', async () => {
    const file = new File(['{"a":"é€😀"}'], 'page.json', { type: 'application/json' });
    await expect(readTextFile(file)).resolves.toEqual({ ok: true, value: '{"a":"é€😀"}' });
  });

  it('defaults to the 2 MB import limit', async () => {
    const file = new File([new Uint8Array(IMPORT_MAX_BYTES + 1)], 'big.json');
    await expect(readTextFile(file)).resolves.toMatchObject({
      ok: false,
      error: { kind: 'tooLarge', bytes: IMPORT_MAX_BYTES + 1, maxBytes: IMPORT_MAX_BYTES },
    });
  });

  it('accepts exactly the limit in bytes (multibyte content) and rejects one byte over without reading', async () => {
    const text = '€'.repeat(10); // 30 UTF-8 bytes, 10 UTF-16 units
    const exact = new File([text], 'a.json');
    expect(exact.size).toBe(30);
    await expect(readTextFile(exact, 30)).resolves.toEqual({ ok: true, value: text });

    const over = new File([text], 'b.json');
    const read = vi.spyOn(over, 'text');
    await expect(readTextFile(over, 29)).resolves.toMatchObject({
      ok: false,
      error: { kind: 'tooLarge', bytes: 30 },
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('reports read failures as fileRead instead of throwing', async () => {
    const file = new File(['x'], 'x.json');
    vi.spyOn(file, 'text').mockRejectedValue(new Error('NotReadableError'));
    await expect(readTextFile(file)).resolves.toMatchObject({
      ok: false,
      error: { kind: 'fileRead' },
    });
  });
});
