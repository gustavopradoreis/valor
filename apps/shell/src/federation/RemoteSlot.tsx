import type { DemoAdapter } from '@mesa42/shared';
import { Component, type ErrorInfo, type ReactNode, Suspense, useSyncExternalStore } from 'react';
import { type LoaderSnapshot, type RemoteRecord, remoteLoader } from './loader';
import type { RemoteId } from './remotes';

export function useLoaderSnapshot(): LoaderSnapshot {
  return useSyncExternalStore(remoteLoader.subscribe, remoteLoader.getSnapshot);
}

export function useRemoteRecord(id: RemoteId): RemoteRecord {
  return useLoaderSnapshot()[id];
}

interface BoundaryProps {
  onError: (error: unknown) => void;
  fallback: ReactNode;
  children: ReactNode;
}

interface BoundaryState {
  failed: boolean;
}

// Catches a loading failure (the rejected lazy promise) and render errors of the module.
class RemoteErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, _info: ErrorInfo) {
    this.props.onError(error);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

interface RemoteSlotProps {
  remoteId: RemoteId;
  adapter: DemoAdapter;
  loading: ReactNode;
  failure: ReactNode;
}

// The key changes on retry: a fresh boundary and a lazy component with a new promise.
export function RemoteSlot({ remoteId, adapter, loading, failure }: RemoteSlotProps) {
  const { generation } = useRemoteRecord(remoteId);
  const RemoteComponent = remoteLoader.component(remoteId, generation);

  return (
    <RemoteErrorBoundary
      key={`${remoteId}#${generation}`}
      onError={(error) => remoteLoader.reportRenderFailure(remoteId, error)}
      fallback={failure}
    >
      <Suspense fallback={loading}>
        <RemoteComponent adapter={adapter} />
      </Suspense>
    </RemoteErrorBoundary>
  );
}
