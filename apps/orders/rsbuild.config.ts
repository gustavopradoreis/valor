import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { withZephyr } from 'zephyr-rsbuild-plugin';

const PORT = 3001;

// One queue layout per build, picked by ORDERS_VARIANT. Both builds are the same
// application, mesa42_orders: publishing v2 after v1 shows a remote deployed on its own.
const BUILDS = {
  v1: { queue: './src/queue/v1', version: '1.0.0' },
  v2: { queue: './src/queue/v2', version: '2.0.0' },
} as const;

function readVariant(value: string | undefined): keyof typeof BUILDS {
  if (!value) return 'v1';
  if (value === 'v1' || value === 'v2') return value;
  throw new Error(`ORDERS_VARIANT must be v1 or v2. Received "${value}".`);
}

const build = BUILDS[readVariant(process.env.ORDERS_VARIANT)];

// The federation plugin writes this to mf-manifest.json as the build version.
process.env.MF_BUILD_VERSION ??= build.version;

const localOrigins = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default defineConfig({
  plugins: [
    pluginReact(),
    pluginModuleFederation({
      name: 'mesa42_orders',
      filename: 'remoteEntry.js',
      // Explicit, so that Zephyr records the manifest of this build.
      manifest: true,
      exposes: {
        './Orders': './src/Orders.tsx',
      },
      shared: {
        react: { singleton: true, requiredVersion: '^19.0.0' },
        'react-dom': { singleton: true, requiredVersion: '^19.0.0' },
      },
      // Use the React the host already loaded.
      shareStrategy: 'loaded-first',
      dts: false,
    }),
    // After the federation plugin, whose options it reads. ZE_DISABLED=true turns it off.
    withZephyr(),
  ],
  source: {
    entry: { index: './src/index.ts' },
  },
  resolve: {
    alias: {
      '@orders/queue': build.queue,
    },
  },
  html: {
    title: 'Orders · Mesa 42',
    template: './src/index.html',
  },
  server: {
    port: PORT,
    strictPort: true,
    cors: { origin: localOrigins },
    // Lets the host read the size and timing of the files it loads from here.
    headers: { 'Timing-Allow-Origin': '*' },
    // A missing file must answer 404, not the standalone page.
    htmlFallback: false,
  },
  dev: {
    // The host loads the exposed chunks from another origin: they must exist up front.
    lazyCompilation: false,
  },
  output: {
    // Resolved at runtime from the URL the build is served from: localhost or a Zephyr URL.
    assetPrefix: 'auto',
    cssModules: { localIdentName: 'orders-[local]-[hash:base64:5]' },
  },
});
