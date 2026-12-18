/** A heartbeat is evidence of a recent invocation, not a scheduler guarantee. */
export interface WorkerHealth {
  worker_enabled: boolean;
  worker_heartbeat_at: string | null;
  healthy: boolean;
  server_time: string;
  observedAt: number;
}

export function workerHealthLabel(status: WorkerHealth | null, now: number): string {
  if (!status || now < status.observedAt || now - status.observedAt > 30000) return 'Unavailable';
  if (!status.worker_enabled) return 'Disabled';
  return status.healthy ? 'Recent heartbeat' : 'Heartbeat stale or absent';
}
