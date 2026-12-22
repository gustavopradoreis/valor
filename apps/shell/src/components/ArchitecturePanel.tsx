import { useState } from 'react';
import { useLoaderSnapshot } from '../federation/RemoteSlot';
import {
  type ReceivedResource,
  type RemoteRecord,
  type RemoteStatus,
  getHostInfo,
} from '../federation/loader';
import {
  REMOTES,
  type RemoteDefinition,
  type RemoteId,
  baseUrl,
  servedFrom,
} from '../federation/remotes';
import { formatBytes, formatDuration } from '../format';
import styles from './ArchitecturePanel.module.css';
import type { RemoteAreaName } from './RemoteArea';

// Fixed widths: the table does not reflow when a value shows up.
const COLUMNS = [
  { title: 'Remote', width: '11%' },
  { title: 'Status', width: '13%' },
  { title: 'Origin', width: '17%' },
  { title: 'Exposed module', width: '12%' },
  { title: 'Build version', width: '13%' },
  { title: 'loadRemote', width: '9%' },
  { title: 'Files received', width: '15%' },
  { title: 'Standalone', width: '10%' },
] as const;

const STATUS_TEXT: Record<RemoteStatus, string> = {
  'not-requested': 'not requested',
  loading: 'loading',
  loaded: 'loaded',
  failed: 'failed',
};

interface ArchitecturePanelProps {
  productsRemoteId: RemoteId;
  productsOpen: boolean;
}

interface Row {
  remote: RemoteDefinition;
  area: RemoteAreaName;
  record: RemoteRecord;
  onScreen: boolean;
  standaloneUrl: string | null;
}

// Reads loader state only: opening the panel never requests a remote.
export function ArchitecturePanel({ productsRemoteId, productsOpen }: ArchitecturePanelProps) {
  const snapshot = useLoaderSnapshot();
  const [open, setOpen] = useState(true);
  const host = getHostInfo();

  const standaloneOf = (id: RemoteId) => {
    const entry = snapshot[id].entryUrl;
    return entry ? baseUrl(entry) : null;
  };

  const rows: Row[] = [
    {
      remote: REMOTES.orders,
      area: 'orders',
      record: snapshot.orders,
      onScreen: true,
      standaloneUrl: standaloneOf('orders'),
    },
    {
      remote: REMOTES[productsRemoteId],
      area: 'products',
      record: snapshot[productsRemoteId],
      onScreen: productsOpen,
      standaloneUrl: standaloneOf('products'),
    },
  ];

  return (
    <section className={styles.panel} aria-label="Technical panel">
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className={styles.summary}>
          <span className={styles.summaryTitle}>Technical panel</span>
          {!open && (
            <span className={styles.summaryStates}>
              {rows.map((row) => (
                <span key={row.remote.id} className={styles.summaryState}>
                  {row.remote.label}
                  <StatusChip status={row.record.status} />
                </span>
              ))}
            </span>
          )}
        </summary>

        <div className={styles.body}>
          <p className={styles.host}>
            <span className={styles.key} data-key="shell" aria-hidden="true" />
            <span>
              <strong>Shell</strong>, the host
              {host && (
                <>
                  {' '}
                  <code>{host.name}</code>
                  {host.buildVersion && ` ${host.buildVersion}`}
                </>
              )}
              , at <code>{window.location.origin}</code>. It exposes no modules. Its build declares
              the remotes, and each one is requested only when its area is shown.
            </span>
          </p>

          <table className={styles.table} role="table">
            <caption className="m42-visually-hidden">Remotes the shell knows</caption>
            <colgroup>
              {COLUMNS.map((column) => (
                <col key={column.title} style={{ width: column.width }} />
              ))}
            </colgroup>
            <thead role="rowgroup">
              <tr role="row">
                {COLUMNS.map((column) => (
                  <th key={column.title} role="columnheader" scope="col">
                    {column.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.map((row) => (
                <RemoteRow key={row.remote.id} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function StatusChip({ status }: { status: RemoteStatus }) {
  return (
    <span className="m42-chip" data-tone={status}>
      {STATUS_TEXT[status]}
    </span>
  );
}

// "…Orders.865d6af602.js" gives "865d6af602".
function contentHash(chunk: string): string | null {
  return /\.([0-9a-f]{8,})\.js$/.exec(chunk)?.[1] ?? null;
}

function RemoteRow({ row }: { row: Row }) {
  const { remote, record } = row;
  const { manifest } = record;
  // Blank until the runtime really fetches the manifest.
  const expose = manifest?.exposes.find((candidate) => candidate.path === remote.exposedModule);
  const exposeChunk = expose?.chunks.find(
    (chunk) => chunk.endsWith('.js') && chunk.includes('expose'),
  );
  const exposeHash = exposeChunk ? contentHash(exposeChunk) : null;

  return (
    <tr role="row" data-remote={remote.id} data-status={record.status}>
      <th role="rowheader" scope="row">
        <span className={styles.remote}>
          <span className={styles.key} data-key={row.area} aria-hidden="true" />
          <span>
            {remote.label}
            {remote.simulated && <span className={styles.rowNote}>simulated failure</span>}
            {row.onScreen && <span className={styles.rowNote}>on screen</span>}
          </span>
        </span>
      </th>

      <td role="cell" data-label="Status">
        <StatusChip status={record.status} />
        {record.failure && <span className={styles.note}>{record.failure.summary}</span>}
      </td>

      <td role="cell" data-label="Origin">
        <code>{servedFrom(remote, record.entryUrl)}</code>
      </td>

      <td role="cell" data-label="Exposed module">
        {expose && <code>{expose.path}</code>}
        {exposeHash && <span className={styles.note}>chunk {exposeHash}</span>}
      </td>

      <td role="cell" data-label="Build version">
        {manifest && (
          <>
            {manifest.buildVersion}
            <code className={styles.note}>{manifest.containerName}</code>
          </>
        )}
      </td>

      <td role="cell" data-label="loadRemote">
        {record.durationMs !== null && formatDuration(record.durationMs)}
        {record.attempts > 1 && <span className={styles.note}>attempt {record.attempts}</span>}
      </td>

      <td role="cell" data-label="Files received">
        {record.received.length > 0 && <ReceivedFiles received={record.received} />}
      </td>

      <td role="cell" data-label="Standalone">
        {row.standaloneUrl && (
          <a
            className={styles.link}
            href={row.standaloneUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open standalone: ${remote.label}`}
          >
            Open standalone
          </a>
        )}
      </td>
    </tr>
  );
}

function ReceivedFiles({ received }: { received: ReceivedResource[] }) {
  const totalBytes = received.reduce((sum, resource) => sum + (resource.sizeBytes ?? 0), 0);

  return (
    <details className={styles.files}>
      <summary>
        {received.length === 1 ? '1 file' : `${received.length} files`}
        {totalBytes > 0 && `, ${formatBytes(totalBytes)}`}
      </summary>
      <ul>
        {received.map((resource) => (
          <li key={resource.url}>
            <code>{resource.file}</code>
            <span className={styles.fileMeta}>
              {[
                resource.kind,
                resource.httpStatus !== null && `HTTP ${resource.httpStatus}`,
                resource.sizeBytes !== null && formatBytes(resource.sizeBytes),
                resource.requests > 1 && `${resource.requests} requests`,
              ]
                .filter(Boolean)
                .join(', ')}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
