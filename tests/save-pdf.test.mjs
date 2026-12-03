import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pdfFilename, savePdfWithDialog } from '../server/save-pdf.mjs';

const quote = { code: '2026120201', name: 'Farletza', origin: 'YYZ', destination: 'UIO' };

test('另存为允许选择文件夹和修改 PDF 文件名', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'quote-pdf-save-'));
  try {
    const pdf = Buffer.from('%PDF-test');
    let defaultName;
    const result = await savePdfWithDialog(pdf, quote, async name => {
      defaultName = name;
      return join(dir, 'My Customer Quote');
    });
    assert.equal(defaultName, '2026120201_Farletza_YYZ-UIO.pdf');
    assert.deepEqual(result, { saved: true, path: join(dir, 'My Customer Quote.pdf') });
    assert.deepEqual(readFileSync(result.path), pdf);
    assert.deepEqual(await savePdfWithDialog(pdf, quote, async () => ''), { saved: false });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('默认 PDF 文件名保留中文并移除路径字符', () => {
  assert.equal(pdfFilename({ code: '2026120202', name: '华东/代理', origin: '上海:港', destination: '温哥华\\港' }), '2026120202_华东-代理_上海-港-温哥华-港.pdf');
});
