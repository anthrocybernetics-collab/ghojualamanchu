/** Postmen: any program can leave a letter in inbox/ as a .txt file. A living organism collects them. */
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

const MAX_BYTES = 64 * 1024;
const inbox = (home: string): string => path.join(home, 'inbox');

export function post(home: string, text: string): void {
  fs.mkdirSync(inbox(home), { recursive: true, mode: 0o700 });
  const name = `${String(Date.now()).padStart(15, '0')}-${randomBytes(4).toString('hex')}`;
  const tmp = path.join(inbox(home), `${name}.part`);
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, path.join(inbox(home), `${name}.txt`)); // appears whole or not at all
}

export interface Letter { file: string; text: string }

/** Oldest first. Links, folders and oversized files are left where they are. */
export function collect(home: string): Letter[] {
  if (!fs.existsSync(inbox(home))) return [];
  return fs.readdirSync(inbox(home)).filter((n) => n.endsWith('.txt')).sort().flatMap((n) => {
    const file = path.join(inbox(home), n);
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    return st?.isFile() && st.size <= MAX_BYTES ? [{ file, text: fs.readFileSync(file, 'utf8') }] : [];
  });
}

export const discard = (letter: Letter): void => fs.rmSync(letter.file, { force: true });
