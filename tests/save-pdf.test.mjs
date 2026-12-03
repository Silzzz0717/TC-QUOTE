import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { savePdfWithDialog } from '../server/save-pdf.mjs';

test('另存为允许选择文件夹和修改 PDF 文件名', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'quote-pdf-save-'));
  try {
    const pdf = Buffer.from('%PDF-test');
    let defaultName;
    const result = await savePdfWithDialog(pdf, '2026120201', async name => {
      defaultName = name;
      return join(dir, 'My Customer Quote');
    });
    assert.equal(defaultName, '2026120201.pdf');
    assert.deepEqual(result, { saved: true, path: join(dir, 'My Customer Quote.pdf') });
    assert.deepEqual(readFileSync(result.path), pdf);
    assert.deepEqual(await savePdfWithDialog(pdf, '2026120201', async () => ''), { saved: false });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
