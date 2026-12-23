import assert from 'node:assert/strict';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import {
  decodeCountryPaddingRaster,
  decodePatchRaster,
} from '../../src/features/reshaped/pngCore.mjs';
import { decodeInverse } from '../../src/features/reshaped/inverseFormat.mjs';
import {
  decodeDisplayRaster,
  decodeDisplayPatches,
  decodeDisplayInverse,
} from '../../src/features/reshaped/delivery.mjs';
import { buildDelivery } from './delivery.mjs';

const source = async (name) =>
  Uint8Array.from(await readFile(`src/data/generated/reshaped-earth/${name}`))
    .buffer;

test('delivery restores both display rasters and all four original inverse grids byte for byte', async () => {
  const assets = await buildDelivery(process.cwd());
  const png = await source('ids-country.png');
  for (const sample of [1, 2]) {
    const expected = await decodeCountryPaddingRaster(png, sample);
    const { bytes, descriptor } = assets.get(
      `ids-country-${expected.width}.bin`,
    );
    assert.ok(bytes.length <= (sample === 1 ? 730000 : 235000));
    const actual = await decodeDisplayRaster(bytes, descriptor, sample);
    assert.equal(actual.width, expected.width);
    assert.equal(actual.height, expected.height);
    assert.equal(actual.distanceCap, expected.distanceCap);
    assert.equal(Buffer.compare(actual.idPadding, expected.idPadding), 0);
    assert.equal(Buffer.compare(actual.distance, expected.distance), 0);
  }
  const expectedAtlas = await decodePatchRaster(
    await source('ids-patches.png'),
  );
  const atlas = assets.get('ids-patches.bin');
  assert.ok(atlas.bytes.length <= 85000);
  const actualAtlas = await decodeDisplayPatches(atlas.bytes, atlas.descriptor);
  assert.equal(actualAtlas.width, expectedAtlas.width);
  assert.equal(actualAtlas.height, expectedAtlas.height);
  assert.equal(Buffer.compare(actualAtlas.rgb, expectedAtlas.rgb), 0);
  for (const metric of ['population', 'gdp', 'co2', 'lights']) {
    const name = `inverse-${metric}.bin`;
    const expected = await decodeInverse(await source(name), { metric });
    const { bytes, descriptor } = assets.get(name);
    assert.ok(bytes.length <= 225000, `${metric}: ${bytes.length}`);
    const actual = await decodeDisplayInverse(bytes, descriptor, metric);
    assert.deepEqual(actual.header, expected.header);
    assert.equal(
      Buffer.compare(
        Buffer.from(actual.data.buffer),
        Buffer.from(expected.data.buffer),
      ),
      0,
    );
  }
  for (const { bytes, descriptor } of assets.values()) {
    assert.equal(bytes.length, descriptor.rawBytes);
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      descriptor.sha256,
    );
  }
});

test('delivery refuses a changed source even when the byte length matches', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mundus-reshaped-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const manifest = 'src/data/manifests/reshaped-earth.json';
  const folder = 'src/data/generated/reshaped-earth';
  await mkdir(join(root, 'src/data/manifests'), { recursive: true });
  await mkdir(join(root, folder), { recursive: true });
  await copyFile(manifest, join(root, manifest));
  const units = new Uint8Array(await source('units.json'));
  units[0] ^= 1;
  await writeFile(join(root, folder, 'units.json'), units);
  await assert.rejects(buildDelivery(root), /source mismatch: units\.json/u);
});

test('bounded decompression and run validation reject invalid delivery packets', async () => {
  const input = Buffer.from([1, 0, 0, 0, 0, 17, 16]);
  const packet = deflateSync(input);
  const metadata = { width: 1, height: 1, unpackedBytes: input.length };
  const decode = (overrides = {}, data = packet) =>
    decodeDisplayPatches(data, { ...metadata, ...overrides });
  assert.deepEqual([...(await decode()).rgb], [17, 0, 255]);
  await assert.rejects(decode({ width: 4097 }), /resolution/u);
  await assert.rejects(decode({ unpackedBytes: 5000000 }), /unpacked length/u);
  await assert.rejects(
    decode({ unpackedBytes: input.length - 1 }),
    /Oversized/u,
  );
  await assert.rejects(
    decode({ unpackedBytes: input.length + 1 }),
    /Truncated/u,
  );
  await assert.rejects(decode({ width: 2 }), /raster length/u);
  for (const invalid of [
    [1, 17, 16],
    [0, 240, 16],
    [0, 0, 17],
    [0, 1, 32],
  ]) {
    await assert.rejects(
      decode({}, deflateSync(Buffer.from([1, 0, 0, 0, ...invalid]))),
      /Invalid cartogram label run/u,
    );
  }
  await assert.rejects(
    decode({}, deflateSync(Buffer.from([1, 0, 0, 0, 0, 17, 0]))),
    /Missing cartogram distances/u,
  );
  await assert.rejects(decodeDisplayRaster(packet, metadata, 2), /resolution/u);
});

test('a wrong metric or missing residual cannot yield a partial inverse field', async () => {
  const { header } = await decodeInverse(await source('inverse-gdp.bin'), {
    metric: 'gdp',
  });
  const symbols = Buffer.alloc(
    Math.ceil(((header.width + 1) * (header.height + 1) * 2) / 4),
  );
  symbols[0] = 3;
  const packet = deflateSync(symbols);
  const descriptor = { header, unpackedBytes: symbols.length };
  await assert.rejects(
    decodeDisplayInverse(packet, descriptor, 'population'),
    /Invalid cartogram header/u,
  );
  await assert.rejects(
    decodeDisplayInverse(packet, descriptor, 'gdp'),
    /Missing inverse residual/u,
  );
});

test('Vite dev resolves the lazy asset table and serves the pinned packet in memory', async (t) => {
  const vite = await createViteServer({
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const server = createServer(vite.middlewares);
  t.after(async () => {
    server.close();
    server.closeAllConnections();
    await vite.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const host = 'http://127.0.0.1:' + server.address().port;
  const loader = await vite.transformRequest(
    '/src/features/reshaped/reshapedData.ts',
  );
  const id = loader.code.match(
    /["']([^"']*virtual:reshaped-delivery)["']/u,
  )?.[1];
  assert.ok(id);
  const table = await fetch(host + id);
  assert.equal(table.status, 200);
  const asset = (await table.text()).match(
    /"(\/@mundus\/([0-9a-f]{64})\/ids-country-2048\.bin)"/u,
  );
  assert.ok(asset);
  const response = await fetch(host + asset[1]);
  assert.equal(response.status, 200);
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.equal(createHash('sha256').update(bytes).digest('hex'), asset[2]);
});
