import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadTextFile } from './download';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('downloadTextFile', () => {
  it('downloads the text as a named file and releases the object URL', async () => {
    vi.useFakeTimers();
    let blob: Blob | undefined;
    const create = vi.fn((b: Blob) => {
      blob = b;
      return 'blob:mock-url';
    });
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const clicks: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push(this);
    });

    downloadTextFile('page-20261207-1000.json', '{"a":"é"}', 'application/json');

    expect(clicks).toHaveLength(1);
    expect(clicks[0]?.download).toBe('page-20261207-1000.json');
    expect(clicks[0]?.href).toBe('blob:mock-url');
    expect(clicks[0]?.isConnected).toBe(false); // the temporary anchor is removed again
    expect(blob?.type).toBe('application/json');
    expect(await blob?.text()).toBe('{"a":"é"}');

    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:mock-url');
  });
});
