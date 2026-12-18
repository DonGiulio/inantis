import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { mapOrdered } from '../git/map-ordered.js';
import { AppError } from '../locales/index.js';

export async function extendedSearch(root: string, reviewPath: string, selection: string, signal: AbortSignal) {
  const query = selection.replaceAll('\r\n', '\n');
  // Git treats multiple lines as alternatives. Use a single bounded fragment to
  // select candidate paths, then count the complete literal in the working tree.
  const fragment = query.match(/[^\n]{1,2048}/u)?.[0] ?? '';
  const git = spawn('git', ['--no-optional-locks', 'grep', '--untracked', '--exclude-standard', '--no-color', '--no-textconv', '-I', '-l', '-z', '-F', '-e', fragment, '--', '.'], {
    cwd: root, env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'], signal,
  });

  async function searchFile(path: string) {
    signal.throwIfAborted();
    const target = await realpath(join(root, path));
    // Do not follow a path replaced with a symlink after Git listed it.
    if (target === reviewPath || relative(root, target).split(sep).join('/') !== path || path.split('/').includes('.git')) return;
    const text = await readFile(target, { encoding: 'utf8', signal });
    if (text.includes('\0')) return;
    const content = text.replaceAll('\r\n', '\n');
    let count = 0;
    for (let at = content.indexOf(query); at !== -1; at = content.indexOf(query, at + query.length)) count++;
    if (count) return { path, count };
  }

  async function collect() {
    const files: { path: string; count: number }[] = [];
    let partial = '';
    for await (const chunk of git.stdout.setEncoding('utf8')) {
      const paths = (partial + chunk).split('\0');
      partial = paths.pop()!;
      for await (const result of mapOrdered(paths, 8, searchFile)) {
        if (result) files.push(result);
      }
    }
    return files;
  }

  try {
    const [[code, reason], files] = await Promise.all([once(git, 'close'), collect()]);
    if (code === null) throw reason ? new AppError('gitTerminated', { signal: reason }) : new AppError('gitTerminatedUnknown');
    if (code !== 0 && code !== 1) throw new AppError('gitFailed', { command: 'grep', code });
    return { files };
  } finally {
    if (git.exitCode === null && git.signalCode === null) git.kill();
  }
}
