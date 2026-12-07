import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';

export async function verifyCrimeAtlas() {
  const dir = new URL('../../public/data/crime/', import.meta.url);
  const read = (name) => readFile(new URL(name, dir));
  const manifest = JSON.parse(
    await readFile(
      new URL('../../src/data/manifests/crime-atlas.json', import.meta.url),
    ),
  );
  const world = JSON.parse(await read('world.json'));
  assert.equal(manifest.year, 2022);
  assert.equal(world.year, manifest.year);
  assert.equal(world.missingColor, '#ffffff');
  assert.deepEqual(
    Object.keys(manifest.assets).sort(),
    (await readdir(dir)).sort(),
  );
  const { start, end, center } = world.window;
  assert.deepEqual([start, end], [center - 3, center + 3]);
  function verifyYear(observation) {
    if (observation.rate !== null) {
      assert.ok(Number.isFinite(observation.rate) && observation.rate >= 0);
      assert.ok(
        Number.isInteger(observation.year) &&
          observation.year >= start &&
          observation.year <= end,
      );
    } else {
      assert.equal(observation.year, undefined);
    }
  }
  const files = new Set();
  let regions = 0;
  let usCountyIds;
  for (const [name, expected] of Object.entries(manifest.assets)) {
    assert.match(name, /^[a-zA-Z0-9_.-]+$/);
    const file = await read(name);
    assert.equal(
      createHash('sha256').update(file).digest('hex'),
      expected,
      name,
    );
  }
  const surface = await read('surface.bin');
  const broad = gunzipSync(surface);
  const numberOfTiles = 72;
  let detailBytes = 0;
  let directoryEnd = numberOfTiles * 4;
  for (let i = 0; i < numberOfTiles; i++) {
    const entryBytes = broad.readUInt32LE(i * 4);
    directoryEnd += entryBytes;
    const key = 'surface-' + i + '.bin';
    if (!entryBytes) continue;
    assert.ok(manifest.assets[key], 'Missing detailed surface ' + key);
    const detail = await read(key);
    assert.ok(
      detail.byteLength <= 1450 * 1024,
      key + ' exceeds individual vector tile budget',
    );
    detailBytes += detail.byteLength;
  }
  assert.equal(directoryEnd, broad.length);
  assert.ok(
    surface.length <= 960 * 1024 && detailBytes + surface.length <= 6656 * 1024,
    'Globe vector surface budget exceeded',
  );
  for (const [id, country] of Object.entries(world.countries)) {
    assert.ok(id.startsWith('ne-') && country.point.length === 2);
    assert.ok(
      country.rate === null ||
        (Number.isFinite(country.rate) && country.rate >= 0),
    );
    verifyYear(country);
    assert.ok(
      country.baseline &&
        (country.baseline.rate === null ||
          Number.isFinite(country.baseline.rate)),
    );
    if (country.rate !== null)
      assert.ok(
        world.nationalSources[country.nationalSource]?.url.startsWith(
          'https://',
        ),
      );
    if (country.nationalSource === 'who')
      assert.equal(country.nationalMethod, 'estimated');
    for (const metric of ['homicide', 'us-violent']) {
      const pack = country[metric];
      if (!pack) continue;
      if (metric === 'us-violent') assert.equal(country.iso, 'USA');
      assert.ok(!files.has(pack.file));
      files.add(pack.file);
      const bytes = await read(pack.file),
        data = JSON.parse(bytes);
      assert.ok(
        gzipSync(bytes).length <= 600 * 1024,
        pack.file + ' country package exceeds 600 KiB',
      );
      assert.equal(data.rows.length, pack.units);
      assert.equal(new Set(data.rows.map((r) => r.id)).size, pack.units);
      assert.equal(
        data.rows.filter((r) => r.rate !== null).length,
        pack.withRate,
      );
      assert.ok(
        data.source.label &&
          data.source.license &&
          data.source.url.startsWith('https://'),
      );
      if (country.iso === 'USA') {
        const ids = data.rows.map((r) => r.id).sort();
        assert.equal(ids.length, 3143);
        assert.deepEqual(
          Object.keys(data.stateReferences).sort(),
          [...new Set(ids.map((id) => id.slice(0, 2)))].sort(),
        );
        assert.equal(Object.keys(data.stateReferences).length, 51);
        assert.ok(ids.every((id) => /^\d{5}$/u.test(id)));
        assert.ok(data.rows.every((r) => r.level !== 'state'));
        for (const state of Object.values(data.stateReferences)) {
          verifyYear(state);
          assert.ok(state.name && data.sources[state.source]?.url);
          assert.ok(Number.isFinite((state.baseline ?? state).rate));
        }
        if (usCountyIds) assert.deepEqual(ids, usCountyIds);
        else usCountyIds = ids;
        assert.ok(ids.includes('24510') && ids.includes('24005'));
        const cook = data.rows.find((r) => r.id === '17031');
        assert.ok(cook.cityNames.includes('Chicago'));
        assert.ok(
          data.rows.some((r) => r.source && data.sources[r.source].shortZh),
        );
      }
      const issuedYears = data.rows
        .filter((r) => r.rate !== null)
        .map((r) => r.year);
      assert.equal(Math.min(...issuedYears), pack.firstYear);
      assert.equal(Math.max(...issuedYears), pack.lastYear);
      assert.equal(
        data.rows.filter((r) => (r.baseline ?? r).rate !== null).length,
        pack.baselineWithRate,
      );
      const tiledIds = new Set();
      for (const [key, file] of Object.entries(data.tiles ?? {})) {
        assert.match(key, /^\d+-\d+$/);
        assert.ok(manifest.assets[file]);
        const tile = await read(file);
        assert.ok(
          gzipSync(bytes).length + gzipSync(tile).length <= 600 * 1024,
          file + ' combined detail exceeds 600 KiB',
        );
        for (const [id, polygons] of Object.entries(JSON.parse(tile))) {
          assert.ok(polygons.length);
          tiledIds.add(id);
        }
      }
      for (const row of data.rows) {
        assert.ok(
          row.point.every(Number.isFinite) &&
            row.bounds.length === 4 &&
            (row.polygons?.length || tiledIds.has(row.id)),
        );
        assert.ok(typeof row.level === 'string' && row.name);
        assert.ok(
          row.rate === null || (Number.isFinite(row.rate) && row.rate >= 0),
        );
        verifyYear(row);
        if (row.source) assert.ok(data.sources[row.source]?.url);
        if (row.baseline?.source)
          assert.ok(data.sources[row.baseline.source]?.url);
        assert.ok(row.population === undefined || row.population > 0);
        if (
          row.rate !== null &&
          row.population &&
          Number.isFinite(row.victims ?? row.cases)
        )
          assert.ok(
            Math.abs(
              ((row.victims ?? row.cases) * 100000) / row.population - row.rate,
            ) < 0.051,
            pack.file + ' ' + row.id,
          );
      }
      if (metric === 'homicide') regions += pack.units;
    }
  }
  const overviewSize =
    (await read('coastlines.bin')).length +
    gzipSync(await read('world.json')).length;
  assert.ok(
    overviewSize <= 400 * 1024,
    'Country locator and statistics exceed the 400 KiB budget',
  );
  assert.ok(files.size > 3 && regions > 0);
  return { packs: files.size, regions };
}
