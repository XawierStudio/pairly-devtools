export type Level = 'ok' | 'warn' | 'fail';

export interface Finding {
  level: Level;
  message: string;
}

export interface CheckResult {
  check: 'node' | 'http' | 'redis' | 'postgres';
  /** Never contains credentials, query strings or fragments. */
  target: string;
  metrics: Record<string, string | number>;
  findings: Finding[];
}

export const ok = (message: string): Finding => ({ level: 'ok', message });
export const warn = (message: string): Finding => ({ level: 'warn', message });
export const fail = (message: string): Finding => ({ level: 'fail', message });
