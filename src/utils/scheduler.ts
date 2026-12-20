export interface SchedulerDueInput {
  enabled: boolean;
  running: boolean;
  intervalHours: number;
  lastRunAt: string | null;
  nowMs?: number;
}

export function isSchedulerRunDue(input: SchedulerDueInput): boolean {
  if (!input.enabled || input.running) return false;
  const intervalMs = Math.max(1, input.intervalHours) * 3600 * 1000;
  if (!input.lastRunAt) return true;
  const lastMs = Date.parse(input.lastRunAt);
  if (Number.isNaN(lastMs)) return true;
  const now = input.nowMs ?? Date.now();
  return now - lastMs >= intervalMs;
}

export function computeNextRunAt(
  enabled: boolean,
  intervalHours: number,
  lastRunAt: string | null,
  nowMs?: number
): string | null {
  if (!enabled) return null;
  const intervalMs = Math.max(1, intervalHours) * 3600 * 1000;
  const baseMs = lastRunAt && !Number.isNaN(Date.parse(lastRunAt)) ? Date.parse(lastRunAt) : nowMs ?? Date.now();
  return new Date(baseMs + intervalMs).toISOString();
}
