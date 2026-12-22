// Resolved at build time: the `@orders/queue` alias points to `src/queue/v1` or
// `src/queue/v2` (see rsbuild.config.ts), so each build includes only one variant.
declare module '@orders/queue' {
  export const queueVariant: import('./types').QueueVariant;
}
