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

export async function savePdfWithDialog(pdf, code, picker = choosePath) {
  const selected = await picker(`${code}.pdf`);
  if (!selected) return { saved: false };
  const path = selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
  await writeFile(path, pdf);
  return { saved: true, path };
}
