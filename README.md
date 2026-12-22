# Mesa 42

Mesa 42 is a restaurant operations dashboard: the order queue and the product catalogue on one screen. It is built as three independently deployable applications, a host and two micro-frontends, with Module Federation 2, and it is deployed with [Zephyr Cloud](https://docs.zephyr-cloud.io).

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Configuration](#configuration)
- [Testing](#testing)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Project structure](#project-structure)

## Features

- **Order queue.** Orders move through New, Preparing, Ready and Delivered, one step at a time. Each order shows its items and total.
- **New orders.** A draft with a label, products, quantities and a running total is confirmed into the queue.
- **Product catalogue.** Prices are edited in place, and a product can be paused and resumed.
- **Consistent pricing.** A draft always uses the current prices. A confirmed order keeps the prices it was confirmed with. A paused product leaves the options for new orders and blocks a draft that contains it.
- **On-demand loading.** The product catalogue is downloaded only when it is opened.
- **Fault isolation.** Each micro-frontend loads behind its own error boundary, with an 8-second time limit. If one fails, its area shows the reason and a retry action while the rest of the screen keeps working. A built-in control simulates an outage of the product catalogue, to exercise this path in any environment.
- **Architecture view.** Outlines each application on the screen and opens a technical panel with the origin, exposed module, build version, load time and downloaded files of each remote.
- **Local state.** Data is kept in the browser and survives reloads. A reset action restores the initial data.
- **Independent releases.** Each application is built, versioned and deployed on its own.

## Tech stack

| Area | Choice |
| --- | --- |
| UI | React 19, TypeScript in strict mode |
| Build | Rsbuild (Rspack) |
| Micro-frontends | Module Federation 2, with `@module-federation/rsbuild-plugin` |
| Deployment | Zephyr Cloud, with `zephyr-rsbuild-plugin` |
| Monorepo | pnpm workspaces |
| Tests | Vitest and Playwright |

## Architecture

```
                       browser at the shell URL
┌─────────────────────────────────────────────────────────────────────┐
│  shell (host)   apps/shell   mesa42_shell                           │
│  header, controls, technical panel                                  │
│  state adapter: one instance, saved to localStorage                 │
│                                                                     │
│          loadRemote, at runtime, when the area is shown             │
│             │ props { adapter }              │ props { adapter }    │
│   ┌─────────▼──────────┐           ┌─────────▼──────────┐           │
│   │ Orders   ./Orders  │           │ Products ./Products│           │
│   └─────────▲──────────┘           └─────────▲──────────┘           │
└─────────────┼────────────────────────────────┼──────────────────────┘
              │ mf-manifest.json               │ mf-manifest.json
              │ remoteEntry.js, chunks         │ remoteEntry.js, chunks
     apps/orders   mesa42_orders       apps/products   mesa42_products
```

| Project | Local port | Role | Exposed module |
| --- | --- | --- | --- |
| `apps/shell` | 3000 | Host: builds the screen and loads the remotes | none |
| `apps/orders` | 3001 | Order queue, new orders and order details | `./Orders` |
| `apps/products` | 3002 | Product prices and availability | `./Products` |
| `packages/shared` | | Types, seed data, pricing and draft rules, state adapter, theme | |

How the parts fit together:

- **Code is loaded by Module Federation.** The shell build declares the two remotes and requests each one with `loadRemote` only when its area is shown. Nothing from Products is downloaded before the catalogue is opened.
- **Data is shared through a typed interface.** The remotes never import each other. The shell creates one state adapter, an interface from `packages/shared` to read the state, subscribe to changes and run actions, and passes it to both remotes by props. When Products changes a price, Orders recalculates the draft.
- **React is loaded once.** `react` and `react-dom` are shared as singletons with `shareStrategy: 'loaded-first'`: the remotes use the copy the shell already loaded. The default strategy would initialise every remote up front to compare versions.
- **A remote can fail alone.** Each remote is mounted with `React.lazy`, `Suspense`, a time limit and its own error boundary. A retry starts again from the manifest; a failed attempt is never reused.
- **There is no backend service.** The application starts from the seed data in `packages/shared`, and the shell keeps the state in the browser's `localStorage`. Money is stored as integer cents.
- **Each remote also runs on its own**, at its own address, with its own in-memory state.

## Prerequisites

- Node.js 20.19 or newer (on Node 22, 22.12 or newer)
- pnpm 10. The exact version is pinned in `package.json`; with Corepack, `corepack enable` installs it.
- Git
- A [Zephyr Cloud](https://app.zephyr-cloud.io) account, to deploy

## Getting started

```sh
git clone <repository-url>
cd <repository-directory>
pnpm install
pnpm dev
```

Open <http://localhost:3000>. `pnpm dev` starts the three applications with hot reload and stops them together on `Ctrl+C`. Ports 3000, 3001 and 3002 must be free.

| Application | Address |
| --- | --- |
| Shell | <http://localhost:3000> |
| Orders, on its own | <http://localhost:3001> |
| Products, on its own | <http://localhost:3002> |

To run the production builds locally instead, use `pnpm preview`. It builds the three applications without deploying them and serves the result on the same ports.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Starts the three applications in development mode. |
| `pnpm preview` | Builds the three applications without deploying and serves the production builds. |
| `pnpm build` | Builds Orders, Products and then the shell, and deploys each one to Zephyr Cloud. |
| `pnpm build:orders` | Builds and deploys Orders only. |
| `pnpm build:products` | Builds and deploys Products only. |
| `pnpm build:shell` | Builds and deploys the shell only. |
| `pnpm build:offline` | Builds the three applications without deploying. |
| `pnpm typecheck` | Type-checks every project. |
| `pnpm test` | Runs the unit tests. |
| `pnpm test:e2e` | Runs the browser tests against the production builds. |

## Configuration

No environment file is needed to develop, test or deploy from a workstation. These variables change how a build behaves:

| Variable | Effect |
| --- | --- |
| `ZE_DISABLED` | `true` builds without deploying to Zephyr Cloud. `pnpm dev`, `pnpm preview`, `pnpm build:offline` and `pnpm test:e2e` already set it. |
| `ORDERS_VARIANT` | Queue layout of the Orders build: `v1`, the default, is a single list, and `v2` groups the orders by stage. It also sets the build version, 1.0.0 or 2.0.0, written to `mf-manifest.json` and shown in the technical panel. |
| `MF_BUILD_VERSION` | Overrides the build version written to `mf-manifest.json`. The default is the package version. |
| `ZE_CI_TOKEN` | Zephyr Cloud credential for pipelines. See [Deploying from a pipeline](#deploying-from-a-pipeline). |

Local ports and the local addresses of the remotes are set in each `rsbuild.config.ts`.

## Testing

```sh
pnpm typecheck
pnpm test
pnpm exec playwright install chromium   # once per machine
pnpm test:e2e
```

- **Unit tests** (Vitest) cover the pricing and draft rules, money parsing and formatting, the state adapter and the architecture rules: no application imports another, every entry is asynchronous, and the Zephyr mapping matches the applications.
- **Browser tests** (Playwright) run on desktop and mobile viewports against the production builds. They cover the order and product flows, on-demand loading, the single shared React, failure isolation and recovery, each remote on its own, and a new Orders build picked up by a shell that was not rebuilt.

`pnpm test:e2e` builds and serves the applications by itself, so ports 3000 to 3002 must be free. If `pnpm preview` is already running, the tests use it.

## Deployment

Each application is a Zephyr Cloud application. A build uploads its assets and gets its own URL. No server, bucket or CDN is configured in this repository.

| Where | What it does |
| --- | --- |
| `apps/*/rsbuild.config.ts` | `withZephyr()` runs after the Module Federation plugin and deploys the build. `output.assetPrefix: 'auto'` makes chunks load from wherever the build is served. |
| `apps/orders`, `apps/products` | `manifest: true` makes Zephyr record the `mf-manifest.json` of each build. |
| `apps/shell/rsbuild.config.ts` | The remotes are declared as `name@url` with their local addresses. In a deploying build, Zephyr replaces each address with the deployed one. |
| `apps/shell/package.json` | `zephyr:dependencies` maps each remote name to its application, for example `mesa42_orders` to `mesa42-orders@workspace:*`. The keys must match the remote names. |
| Root `package.json` | `pnpm build` builds the remotes first and the shell last, because the shell can only resolve remotes that are already deployed. |

### First deployment

The first time, deploy the applications one at a time. Zephyr creates the organization and the project during the first deployment, named after the owner and the repository in the `origin` address, and it refuses the applications that follow in the same run. On a new organization, `pnpm build` deploys Orders and fails Products and the shell with `ZE10019: Could not create a Build ID`.

1. Deploy Orders. The first build opens the browser to sign in to Zephyr Cloud. The credentials are stored in `~/.zephyr` and reused by later builds.

   ```sh
   pnpm build:orders
   ```

2. When Orders has printed its URL, deploy Products and then the shell, each with its own command:

   ```sh
   pnpm build:products
   pnpm build:shell
   ```

3. Open the URL printed by the shell build.

A refused deployment does not fail the build: it still ends with `ready`, but prints no URL. If a command is refused with `ZE10019`, wait a minute before running it again, because the plugin reuses a refused permission for 60 seconds.

Once the three applications exist in Zephyr Cloud, `pnpm build` deploys them in a single run.

### Deploying one application

```sh
pnpm build:orders                       # Orders
pnpm build:products                     # Products
pnpm build:shell                        # shell; resolves the remotes again
pnpm --filter mesa42-orders build:v2    # Orders with the queue grouped by stage
```

Deploying a remote does not build the shell or the other remote.

### Versions, promotion and rollback

Every build is a new version of its application in Zephyr Cloud. Tags and environments are names that point to versions. The selector in `zephyr:dependencies` decides which version of a remote the shell loads:

| Selector | Resolves to |
| --- | --- |
| `mesa42-orders@workspace:*` | The latest build made from the same branch and by the same user. This is the default in this repository. |
| `mesa42-orders@production` | The version that the `production` environment or tag points to. |
| `mesa42-orders@<version>` | One specific version, as listed in the Zephyr dashboard. |

To promote and roll back a remote without building the shell again:

1. In the Zephyr dashboard, open the remote application and create an environment, for example `production`, under **DevOps → Environments**. It can follow a tag or stay on a chosen version.
2. Change the selectors in `apps/shell/package.json` to `@production` and run `pnpm build:shell` once.
3. From then on, pointing the environment at another version changes what the deployed shell loads. To go back to the previous version, use **Rollback** on the current deployment in the application's deployment view.

### Deploying from a pipeline

A pipeline has no browser to sign in. Create a CI token in Zephyr Cloud under **Settings → Tokens → CI Tokens**, expose it to the job as `ZE_CI_TOKEN`, and set `ZE_FAIL_BUILD=true` so that a failed upload fails the job. Then run the same commands:

```sh
pnpm install --frozen-lockfile
pnpm build
```

The job must check out the repository with its `origin` and commit history. See the [CI tokens guide](https://docs.zephyr-cloud.io/features/ci-tokens) for the supported providers.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `Port 3001 (orders) is already in use` | Another process holds one of the ports 3000 to 3002. Stop it and run the command again. |
| `Could not detect a git remote called 'origin'` | Zephyr needs the remote to name the application. Run `git remote add origin <url>`. |
| `ZE10019: Could not create a Build ID` | Zephyr did not grant write access to that application. On a new organization, deploy the applications one at a time: see [First deployment](#first-deployment). Otherwise, check in the Zephyr dashboard that your account belongs to the organization named in the error. |
| `Failed to resolve remote dependency` in the shell build | The remotes are not deployed yet for this branch and user. Run `pnpm build`, which deploys them first. |
| The deployed shell requests `localhost:3001` | Zephyr did not replace the remote addresses. Check that the keys of `zephyr:dependencies` match the remote names in `apps/shell/rsbuild.config.ts`, then run `pnpm build:shell`. |
| The build deploys to the wrong Zephyr account | Delete `~/.zephyr` and build again to sign in. |
| `Executable doesn't exist` in `pnpm test:e2e` | Playwright's browser is missing. Run `pnpm exec playwright install chromium`. |
| A deployment needs more detail | Run it with `DEBUG=zephyr:*`, for example `DEBUG=zephyr:* pnpm build:shell`. |

## Project structure

```
apps/shell       host: screen, remote loader, technical panel
apps/orders      Orders remote, with the two queue layouts
apps/products    Products remote
packages/shared  types, seed data, rules, state adapter, theme
scripts          starts and stops the three local servers
e2e              browser tests
tests            architecture rules
```
