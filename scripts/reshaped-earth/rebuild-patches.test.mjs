import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  access,
  mkdir,
  mkdtemp,
  writeFile,
  readFile,
  readdir,
  rename,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { assetSetLockPath } from '../publish-asset-set.mjs';
import { __test, publishVerifiedPatches } from './publication.mjs';

test('patch-only rebuild rejects unpinned geometry before touching published assets', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mundus-patch-source-'));
  const paths = [
    'src/data/manifests/reshaped-earth.json',
    'src/data/generated/reshaped-earth/ids-patches.png',
    'src/data/generated/reshaped-earth/ids-patches.json',
  ];
  const before = await Promise.all(paths.map((path) => readFile(path)));
  try {
    await writeFile(
      join(directory, 'chn.geojson'),
      '{"type":"FeatureCollection","features":[]}',
    );
    const result = spawnSync(
      process.execPath,
      [
        resolve('scripts/rebuild-reshaped-patches.mjs'),
        '--source-dir',
        directory,
      ],
      { encoding: 'utf8' },
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Source identity mismatch: chn/u);
    for (const [index, path] of paths.entries()) {
      assert.deepEqual(await readFile(path), before[index]);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

async function patchFixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'mundus-patch-publication-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, 'generated');
  const manifestPath = join(root, 'manifest.json');
  const manifestBytes = Buffer.from('original manifest');
  const assets = new Map([
    ['units.json', Buffer.from('original units')],
    ['ids-patches.png', Buffer.from('original atlas')],
    ['ids-patches.json', Buffer.from('original metadata')],
  ]);
  await mkdir(target);
  await writeFile(manifestPath, manifestBytes);
  for (const [name, bytes] of assets)
    await writeFile(join(target, name), bytes);
  return {
    root,
    target,
    manifestPath,
    manifestBytes,
    assets,
    replacements: new Map([
      ['ids-patches.png', Buffer.from('updated atlas')],
      ['ids-patches.json', Buffer.from('updated metadata')],
    ]),
    candidateManifest: 'updated manifest',
  };
}

test('patch publication locks every input until the last swap and excludes a full rebuild', async (t) => {
  const patch = await patchFixture(t);
  const { root, target, manifestPath, assets, replacements } = patch;
  const prepared = join(root, 'candidate');
  const manifestBuilding = join(root, 'candidate.json');
  await mkdir(prepared);
  await writeFile(manifestBuilding, 'full rebuild');
  let swaps = 0;
  await publishVerifiedPatches({
    ...patch,
    operations: {
      async rename(from, to) {
        for (const path of [
          target,
          manifestPath,
          ...Array.from(assets.keys(), (name) => join(target, name)),
        ])
          await access(join(assetSetLockPath([path]), 'publication-active'));
        if (swaps++ === 0) {
          await assert.rejects(
            __test.publishVerifiedAssets({
              target,
              prepared,
              manifestPath,
              manifestBuilding,
              cacheDir: root,
              operations: { lockWaitMs: 10, lockPollMs: 1 },
            }),
            /Timed out waiting for asset publication lock/u,
          );
        }
        await rename(from, to);
      },
    },
  });
  assert.equal(swaps, 2 * (replacements.size + 1));
  assert.equal(await readFile(manifestPath, 'utf8'), patch.candidateManifest);
  for (const [name, bytes] of assets)
    assert.deepEqual(
      await readFile(join(target, name)),
      replacements.get(name) ?? bytes,
    );
  assert.deepEqual((await readdir(target)).sort(), [...assets.keys()].sort());
  assert.deepEqual((await readdir(root)).sort(), [
    'candidate',
    'candidate.json',
    'generated',
    'manifest.json',
  ]);
});

test('a patch built before a full swap cannot overwrite the newer snapshot', async (t) => {
  const patch = await patchFixture(t);
  const { root, target, manifestPath, assets } = patch;
  const prepared = join(root, 'candidate');
  const manifestBuilding = join(root, 'candidate.json');
  await mkdir(prepared);
  for (const name of assets.keys())
    await writeFile(join(prepared, name), 'new ' + name);
  await writeFile(manifestBuilding, 'new manifest');
  const acquiring = Promise.withResolvers();
  let pending;
  await __test.publishVerifiedAssets({
    target,
    prepared,
    manifestPath,
    manifestBuilding,
    cacheDir: root,
    operations: {
      async rename(from, to) {
        for (const path of [target, manifestPath])
          await access(join(assetSetLockPath([path]), 'publication-active'));
        if (from === target) {
          // Start the partial publisher while the old inputs still match.
          // Its first lock request must wait for this full swap to finish.
          pending = assert.rejects(
            publishVerifiedPatches({
              ...patch,
              operations: {
                now() {
                  acquiring.resolve();
                  return Date.now();
                },
              },
            }),
            /Published input changed during rebuild: .*manifest\.json/u,
          );
          await Promise.race([acquiring.promise, pending]);
        }
        await rename(from, to);
      },
    },
  });
  assert.ok(pending);
  await pending;
  assert.equal(await readFile(manifestPath, 'utf8'), 'new manifest');
  for (const name of assets.keys())
    assert.equal(await readFile(join(target, name), 'utf8'), 'new ' + name);
});

test('an unchanged manifest cannot mask a stale read-only patch input', async (t) => {
  const patch = await patchFixture(t);
  const { root, target, manifestPath, assets, manifestBytes } = patch;
  await writeFile(join(target, 'units.json'), 'different units');
  await assert.rejects(
    publishVerifiedPatches(patch),
    /Published input changed during rebuild: .*units.json/u,
  );
  assert.deepEqual(await readFile(manifestPath), manifestBytes);
  for (const [name, bytes] of assets)
    assert.deepEqual(
      await readFile(join(target, name)),
      name === 'units.json' ? Buffer.from('different units') : bytes,
    );
  assert.deepEqual((await readdir(target)).sort(), [...assets.keys()].sort());
  assert.deepEqual((await readdir(root)).sort(), [
    'generated',
    'manifest.json',
  ]);
});
