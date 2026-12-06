import type { FileReadError, TooLargeError } from '@/core/persistence/errors';
import { IMPORT_MAX_BYTES } from '@/core/persistence/pipeline';
import { err, ok, type Result } from '@/core/result';

/**
 * Reads an imported file as text (SPEC §9.7). `File.size` is in bytes, so oversized
 * files are rejected before any content is read (M1). The pipeline checks the
 * UTF-8 byte length again on the text.
 */
export async function readTextFile(
  file: Blob,
  maxBytes: number = IMPORT_MAX_BYTES,
): Promise<Result<string, TooLargeError | FileReadError>> {
  if (file.size > maxBytes) {
    return err({
      kind: 'tooLarge',
      message: `The file is ${file.size} bytes; the limit is ${maxBytes} bytes`,
      bytes: file.size,
      maxBytes,
    });
  }
  try {
    return ok(await file.text());
  } catch {
    return err({ kind: 'fileRead', message: 'The file could not be read' });
  }
}
