import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const script = fileURLToPath(new URL('./save-dialog.applescript', import.meta.url));

async function choosePath(defaultName) {
  const { stdout } = await run('/usr/bin/osascript', [script, defaultName]);
  return stdout.trim();
}

function filenamePart(value) {
  return String(value).trim().replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '-').replace(/\s+/g, ' ').replace(/[. ]+$/g, '');
}

export function pdfFilename(quote) {
  return `${filenamePart(quote.code)}_${filenamePart(quote.name)}_${filenamePart(quote.origin)}-${filenamePart(quote.destination)}.pdf`;
}

export async function savePdfWithDialog(pdf, quote, picker = choosePath) {
  const selected = await picker(pdfFilename(quote));
  if (!selected) return { saved: false };
  const path = selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
  await writeFile(path, pdf);
  return { saved: true, path };
}
