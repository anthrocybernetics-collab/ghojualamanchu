/** One process at a time may change an organism. */
import * as fs from 'fs';
import * as path from 'path';

const lockFile = (home: string): string => path.join(home, 'lock');

/** The process id that holds the lock, or null. */
export function holder(home: string): number | null {
  let pid: number;
  try {
    pid = Number(fs.readFileSync(lockFile(home), 'utf8'));
  } catch {
    return null;
  }
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    process.kill(pid, 0); // signal 0 only asks whether the process exists
    return pid;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM' ? pid : null;
  }
}

export function acquire(home: string): boolean {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lockFile(home), String(process.pid), { flag: 'wx' });
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      if (holder(home) !== null) return false;
      fs.rmSync(lockFile(home), { force: true }); // left by a process that died
    }
  }
  return false;
}

export function release(home: string): void {
  if (holder(home) === process.pid) fs.rmSync(lockFile(home), { force: true });
}
