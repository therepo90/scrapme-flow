import { MONITOR_LOG_LEVEL, type MonitorLogLevel } from './monitor.models.js';

/** JSON lines on stdout / stderr (CapRover's app logs). */
export class MonitorLogger {
  public constructor(private readonly level: MonitorLogLevel) {}

  public info(msg: string, data: Record<string, unknown> = {}): void {
    if (this.level === MONITOR_LOG_LEVEL.INFO) process.stdout.write(MonitorLogger.line(MONITOR_LOG_LEVEL.INFO, msg, data));
  }

  public error(msg: string, data: Record<string, unknown> = {}): void {
    if (this.level !== MONITOR_LOG_LEVEL.SILENT) process.stderr.write(MonitorLogger.line(MONITOR_LOG_LEVEL.ERROR, msg, data));
  }

  private static line(level: string, msg: string, data: Record<string, unknown>): string {
    const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v instanceof Error ? { name: v.name, message: v.message, stack: v.stack } : v]));
    return JSON.stringify({ t: new Date().toISOString(), level, msg, app: 'scrapme-monitor', ...fields }) + '\n';
  }
}
