// Windows built-in OCR via a helper PowerShell script (no external services).
import { execFile } from 'node:child_process';
import { writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const POWERSHELL =
  process.env.POWERSHELL_PATH || 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const OCR_SCRIPT = path.join(process.cwd(), 'scripts', 'ocr.ps1');

/**
 * Run Windows OCR on a data-URL image. Returns the recognized text,
 * or '' if nothing could be read.
 */
export async function runOcr(dataUrl) {
  const base64 = String(dataUrl).replace(/^data:image\/\w+;base64,/, '');
  const tmpFile = path.join(tmpdir(), `mathmate-${Date.now()}-${Math.random().toString(36).slice(2)}.img`);
  await writeFile(tmpFile, Buffer.from(base64, 'base64'));

  try {
    const stdout = await new Promise((resolve, reject) => {
      execFile(
        POWERSHELL,
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', OCR_SCRIPT, tmpFile],
        { timeout: 30_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
        (err, out, stderr) => {
          if (err) {
            err.stderr = stderr;
            reject(err);
          } else {
            resolve(out);
          }
        }
      );
    });

    const text = String(stdout || '');
    if (text.startsWith('OCR-OK')) {
      return text.replace(/^OCR-OK\r?\n?/, '').trim();
    }
    return '';
  } finally {
    await unlink(tmpFile).catch(() => {});
  }
}
