import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function fixtureDirectory(t) {
  const directory = await mkdtemp(join(tmpdir(), 'mundus-reshaped-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

export async function labelFixture(t, labels) {
  const path = join(await fixtureDirectory(t), 'labels.u16');
  const bytes = Buffer.alloc(labels.length * 2);
  labels.forEach((label, i) => bytes.writeUInt16LE(label, i * 2));
  await writeFile(path, bytes);
  return path;
}
