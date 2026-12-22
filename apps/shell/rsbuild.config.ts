import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { withZephyr } from 'zephyr-rsbuild-plugin';

export default defineConfig({
  plugins: [
    pluginReact(),
    pluginModuleFederation({
      name: 'mesa42_shell',
      // Local addresses. In a publishing build Zephyr replaces each one with the remote it
      // resolves from "zephyr:dependencies" in package.json, whose keys must match these names.
      remotes: {
        mesa42_orders: 'mesa42_orders@http://localhost:3001/mf-manifest.json',
        mesa42_products: 'mesa42_products@http://localhost:3002/mf-manifest.json',
      },
      shared: {
        react: { singleton: true, requiredVersion: '^19.0.0' },
        'react-dom': { singleton: true, requiredVersion: '^19.0.0' },
      },
      // The default strategy initialises every remote up front to compare shared versions,
      // which would fetch Products before anyone opens it.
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
    title: 'Mesa 42 · Downtown',
    template: './src/index.html',
  },
  server: {
    port: 3000,
    strictPort: true,
  },
  dev: {
    lazyCompilation: false,
  },
  output: {
    // Resolved at runtime from the URL the build is served from: localhost or a Zephyr URL.
    assetPrefix: 'auto',
    cssModules: { localIdentName: 'shell-[local]-[hash:base64:5]' },
  },
});
