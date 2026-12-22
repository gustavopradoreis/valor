import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { withZephyr } from 'zephyr-rsbuild-plugin';

const PORT = 3002;

const localOrigins = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default defineConfig({
  plugins: [
    pluginReact(),
    pluginModuleFederation({
      name: 'mesa42_products',
      filename: 'remoteEntry.js',
      // Explicit, so that Zephyr records the manifest of this build.
      manifest: true,
      exposes: {
        './Products': './src/Products.tsx',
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
  html: {
    title: 'Products · Mesa 42',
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
    cssModules: { localIdentName: 'products-[local]-[hash:base64:5]' },
  },
});
