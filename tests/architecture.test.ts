import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APPS = ['shell', 'orders', 'products'] as const;
type App = (typeof APPS)[number];

interface SourceFile {
  app: App;
  file: string;
  absolute: string;
  text: string;
}

interface PackageJson {
  name: string;
  scripts: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  'zephyr:dependencies'?: Record<string, string>;
}

function readPackage(dir: string): PackageJson {
  return JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8')) as PackageJson;
}

function readSources(): SourceFile[] {
  return APPS.flatMap((app) => {
    const dir = path.join(root, 'apps', app, 'src');
    return readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(tsx?|css|html)$/.test(file))
      .map((file) => {
        const absolute = path.join(dir, file);
        return {
          app,
          file: path.relative(root, absolute).split(path.sep).join('/'),
          absolute,
          text: readFileSync(absolute, 'utf8'),
        };
      });
  });
}

// Covers `import … from '…'`, `import '…'` and `import('…')`.
function importSpecifiers(text: string): string[] {
  const pattern = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;
  return [...text.matchAll(pattern)].map((match) => match[1] ?? '');
}

const sources = readSources();
const packages = Object.fromEntries(
  APPS.map((app) => [app, readPackage(`apps/${app}`)]),
) as Record<App, PackageJson>;
const appNames = APPS.map((app) => packages[app].name);

describe('applications only meet at runtime', () => {
  it('reads the code of the three applications', () => {
    for (const app of APPS) {
      expect(sources.filter((source) => source.app === app).length).toBeGreaterThan(3);
    }
  });

  it('no application depends on another in package.json', () => {
    for (const app of APPS) {
      const { dependencies, devDependencies, peerDependencies } = packages[app];
      const workspace = Object.entries({
        ...dependencies,
        ...devDependencies,
        ...peerDependencies,
      })
        .filter(([name, version]) => version.startsWith('workspace:') || appNames.includes(name))
        .map(([name]) => name);

      expect(workspace, `workspace dependencies of ${app}`).toEqual(['@mesa42/shared']);
    }
  });

  it('no application imports files of another', () => {
    const violations: string[] = [];

    for (const source of sources) {
      const appDir = path.join(root, 'apps', source.app);
      for (const specifier of importSpecifiers(source.text)) {
        const packageName = specifier.split('/')[0] ?? '';
        if (appNames.includes(packageName) || /^@mesa42\/(?!shared(\/|$))/.test(specifier)) {
          violations.push(`${source.file} imports ${specifier}`);
        }
        if (specifier.startsWith('.')) {
          const target = path.resolve(path.dirname(source.absolute), specifier);
          if (!target.startsWith(appDir + path.sep)) {
            violations.push(`${source.file} leaves its own application: ${specifier}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('only the standalone entries and the shell mount React roots', () => {
    const mounting = sources
      .filter((source) => /\bcreateRoot\s*\(|\bhydrateRoot\s*\(/.test(source.text))
      .map((source) => source.file)
      .sort();

    expect(mounting).toEqual([
      'apps/orders/src/bootstrap.tsx',
      'apps/products/src/bootstrap.tsx',
      'apps/shell/src/bootstrap.tsx',
    ]);
  });

  it('the exposed modules import neither the standalone entry nor the global theme', () => {
    for (const exposed of ['apps/orders/src/Orders.tsx', 'apps/products/src/Products.tsx']) {
      const source = sources.find((candidate) => candidate.file === exposed);
      expect(source, exposed).toBeDefined();
      const specifiers = importSpecifiers(source?.text ?? '');

      expect(specifiers).not.toContain('./bootstrap');
      expect(specifiers).not.toContain('react-dom/client');
      expect(specifiers).not.toContain('@mesa42/shared/theme.css');
    }
  });

  it('every entry is asynchronous: it only imports the bootstrap', () => {
    for (const app of APPS) {
      const entry = sources.find((source) => source.file === `apps/${app}/src/index.ts`);
      expect(importSpecifiers(entry?.text ?? '')).toEqual(['./bootstrap']);
    }
  });

  it('there are no iframes', () => {
    const withFrames = sources
      .filter((source) => /<i?frame\b/i.test(source.text))
      .map((source) => source.file);

    expect(withFrames).toEqual([]);
  });
});

describe('Zephyr', () => {
  it('"zephyr:dependencies" maps each remote of the shell to its application', () => {
    // The selector after "@" is free: workspace:*, a tag, an environment or a version.
    const applications = Object.fromEntries(
      Object.entries(packages.shell['zephyr:dependencies'] ?? {}).map(([remote, selector]) => [
        remote,
        selector.replace(/^zephyr:/, '').split('@')[0]?.split('.')[0],
      ]),
    );

    expect(applications).toEqual({
      mesa42_orders: packages.orders.name,
      mesa42_products: packages.products.name,
    });
  });

  it('application names are valid Zephyr application names', () => {
    for (const name of appNames) expect(name).toMatch(/^[a-z0-9-]+$/);
  });

  it('local commands keep Zephyr off, so they never publish', () => {
    for (const app of APPS) {
      expect(packages[app].scripts.dev, `dev script of ${app}`).toContain('ZE_DISABLED=true');
    }
    expect(readPackage('.').scripts['build:offline']).toContain('ZE_DISABLED=true');

    // `pnpm dev`, `pnpm demo` and `pnpm test:e2e` all start through this script.
    const startScript = readFileSync(path.join(root, 'scripts/start.mjs'), 'utf8');
    expect(startScript).toMatch(/ZE_DISABLED: 'true'/);
  });
});
