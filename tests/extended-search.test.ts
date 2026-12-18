import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server/server.js';

const headers = { origin: 'http://localhost:80' };
const url = '/api/search/extended';

async function fixture(t: TestContext) {
  const parent = await mkdtemp(join(tmpdir(), 'review-extended-search-'));
  const root = join(parent, 'repo');
  await mkdir(root);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  git('init');
  const app = await createServer(root);
  t.after(async () => {
    await app.close();
    await rm(parent, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const search = async (q: string) => {
    const result = await app.inject({ method: 'POST', url, headers, payload: { q } });
    assert.equal(result.statusCode, 200, result.body);
    return result.json();
  };
  return { root, parent, git, app, search };
}

test('extended search counts literal occurrences in local text, excluding Git, ignored, binary, review and external files', async t => {
  const { root, parent, git, app, search } = await fixture(t);
  const token = '-É[.*]';
  await writeFile(join(root, 'tracked.txt'), 'old content');
  git('add', 'tracked.txt');
  await writeFile(join(root, 'tracked.txt'), `${token}${token} -é[.*] -É.\n`);
  await writeFile(join(root, 'new file.txt'), `${token}\n`.repeat(505));
  await writeFile(join(root, '.gitignore'), 'ignored.txt\n');
  await writeFile(join(root, 'ignored.txt'), token);
  await writeFile(join(root, '.git', 'private'), token);
  await writeFile(join(root, 'binary.dat'), `\0${token}`);
  await writeFile(join(parent, 'outside.txt'), token);
  await symlink(join(parent, 'outside.txt'), join(root, 'link.txt'));
  const comment = await app.inject({ method: 'POST', url: '/api/threads', headers, payload: { path: 'tracked.txt', line: 1, side: 'new', body: token, published: true } });
  assert.equal(comment.statusCode, 200);
  await writeFile(join(root, '.agentic-change-reviewer', 'notes.md'), token);
  assert.deepEqual(await search(token), { files: [
    { path: '.agentic-change-reviewer/notes.md', count: 1 },
    { path: 'new file.txt', count: 505 },
    { path: 'tracked.txt', count: 2 },
  ] });
  assert.deepEqual(await search('old content'), { files: [] });
});

test('extended search preserves whitespace, normalizes CRLF and counts non-overlapping multiline matches', async t => {
  const { root, search } = await fixture(t);
  await writeFile(join(root, 'lines.txt'), 'a\r\na\na\n b\r\n b\n');
  await writeFile(join(root, 'partial.txt'), 'a\nb\n');
  assert.deepEqual(await search('\n'), { files: [{ path: 'lines.txt', count: 5 }, { path: 'partial.txt', count: 2 }] });
  assert.deepEqual(await search('a\r\na'), { files: [{ path: 'lines.txt', count: 1 }] });
  assert.deepEqual(await search('\n b'), { files: [{ path: 'lines.txt', count: 2 }] });
  assert.deepEqual(await search('a\n b\n'), { files: [{ path: 'lines.txt', count: 1 }] });
  assert.deepEqual(await search('b\na'), { files: [] });
});

test('finishing the HTTP request body does not cancel the search response', async t => {
  const { root, app } = await fixture(t);
  await writeFile(join(root, 'outside.txt'), 'needle');
  const origin = await app.listen({ host: '127.0.0.1', port: 0 });
  const result = await fetch(origin + url, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'needle' }),
  });
  assert.deepEqual(await result.json(), { files: [{ path: 'outside.txt', count: 1 }] });
});

test('extended search requires a local origin and a nonempty text selection', async t => {
  const { app } = await fixture(t);
  const request = { method: 'POST' as const, url, payload: { q: 'a' } };
  assert.equal((await app.inject(request)).statusCode, 403);
  assert.equal((await app.inject({ ...request, headers: { origin: 'https://example.com' } })).statusCode, 403);
  for (const payload of [{}, { q: 1 }, { q: '' }, { q: 'x\0y' }]) {
    assert.equal((await app.inject({ method: 'POST', url, headers, payload })).statusCode, 400);
  }
});
