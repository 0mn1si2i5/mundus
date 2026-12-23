import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { buildDelivery } from './delivery.mjs';

const id = 'virtual:reshaped-delivery';

// Only the lazy dataset imports this table. Rollup emits sibling hashed files
// relative to its chunk. The dev server serves the same bytes from memory.
export function reshapedDelivery(): Plugin {
  let root: string;
  let devBase: string | undefined;
  const served = new Map<string, Uint8Array>();
  let pending: ReturnType<typeof buildDelivery> | undefined;
  return {
    name: 'mundus-reshaped-delivery',
    configResolved(config) {
      root = config.root;
    },
    configureServer(server) {
      devBase = server.config.base;
      server.middlewares.use((req, res, next) => {
        const bytes = served.get(req.url ?? '');
        if (!bytes) return next();
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Length', bytes.length);
        res.end(bytes);
      });
    },
    resolveId(source) {
      if (source === id) return '\0' + id;
    },
    watchChange(file) {
      if (
        file.includes('/reshaped-earth/') ||
        file.endsWith('/reshaped-earth.json')
      )
        pending = undefined;
    },
    async load(moduleId) {
      if (moduleId !== '\0' + id) return;
      this.addWatchFile(join(root, 'src/data/manifests/reshaped-earth.json'));
      // Vite resolves watch entries as imports in dev, so register files
      // individually instead of passing a directory to import-analysis.
      const directory = join(root, 'src/data/generated/reshaped-earth');
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (entry.isFile()) this.addWatchFile(join(directory, entry.name));
      }
      const assets = await (pending ??= buildDelivery(root));
      const entries: string[] = [];
      served.clear();
      for (const [name, { bytes, descriptor }] of assets) {
        let url: string;
        if (devBase !== undefined) {
          const path = devBase + '@mundus/' + descriptor.sha256 + '/' + name;
          served.set(path, bytes);
          url = JSON.stringify(path);
        } else {
          const ref = this.emitFile({ type: 'asset', name, source: bytes });
          url = 'import.meta.ROLLUP_FILE_URL_' + ref;
        }
        entries.push(
          JSON.stringify(name) +
            ':{url:' +
            url +
            ',...' +
            JSON.stringify(descriptor) +
            '}',
        );
      }
      return 'export default {' + entries.join(',') + '};';
    },
  };
}
