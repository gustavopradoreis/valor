import { type DemoAdapter, cx } from '@mesa42/shared';
import type { Ref } from 'react';
import { RemoteSlot, useRemoteRecord } from '../federation/RemoteSlot';
import { type RemoteRecord, remoteLoader } from '../federation/loader';
import { REMOTES, type RemoteDefinition, type RemoteId, servedFrom } from '../federation/remotes';
import { withoutProtocol } from '../format';
import styles from './RemoteArea.module.css';

export type RemoteAreaName = 'orders' | 'products';

interface RemoteAreaProps {
  area: RemoteAreaName;
  remoteId: RemoteId;
  adapter: DemoAdapter;
  architecture: boolean;
  id?: string;
  ref?: Ref<HTMLDivElement>;
}

// Loading and failure stay inside the area: a broken remote never leaves it.
export function RemoteArea({ area, remoteId, adapter, architecture, id, ref }: RemoteAreaProps) {
  const remote = REMOTES[remoteId];
  const record = useRemoteRecord(remoteId);

  return (
    <div
      ref={ref}
      id={id}
      className={cx(styles.area, architecture && styles.outlined)}
      data-area={area}
      data-status={record.status}
    >
      {architecture && (
        <p className={styles.tag}>
          <strong>{remote.label}</strong> remote at{' '}
          {withoutProtocol(servedFrom(remote, record.entryUrl))}
        </p>
      )}
      <RemoteSlot
        remoteId={remoteId}
        adapter={adapter}
        loading={<LoadingNotice remote={remote} />}
        failure={<FailureNotice remote={remote} record={record} />}
      />
    </div>
  );
}

function LoadingNotice({ remote }: { remote: RemoteDefinition }) {
  return (
    <p className={styles.loading} role="status">
      <span className={styles.spinner} aria-hidden="true" />
      Loading {remote.label}…
    </p>
  );
}

interface FailureNoticeProps {
  remote: RemoteDefinition;
  record: RemoteRecord;
}

function FailureNotice({ remote, record }: FailureNoticeProps) {
  const { failure } = record;

  return (
    <div className={styles.failure} role="alert">
      <h2 className={styles.failureTitle}>{remote.label} did not load</h2>

      {remote.simulated && (
        <p className={styles.simulation}>
          <span className="m42-chip" data-tone="failed">
            Simulated failure
          </span>
          The shell asked, on purpose, for a manifest that does not exist.
        </p>
      )}

      <p>{failure?.summary ?? 'The module could not be loaded.'}</p>
      <p className={styles.scope}>
        Only this area is affected. The rest of the screen keeps working.
      </p>

      <div className={styles.failureActions}>
        <button
          type="button"
          className="m42-button"
          data-variant={remote.simulated ? undefined : 'primary'}
          onClick={() => remoteLoader.retry(remote.id)}
        >
          Try again
        </button>
        {remote.simulated && (
          <p className={styles.scope}>
            To go back to the real manifest, use Restore Products in the demo controls.
          </p>
        )}
      </div>

      {failure && (
        <details className={styles.detail}>
          <summary>Technical details</summary>
          <code>{failure.detail}</code>
        </details>
      )}
    </div>
  );
}
