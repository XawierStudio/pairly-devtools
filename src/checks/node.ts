import { getHeapStatistics } from 'node:v8';
import { fail, ok, warn, type CheckResult, type Finding } from '../types.js';

// https://github.com/nodejs/Release/blob/main/schedule.json
const END_OF_LIFE: Record<number, string> = {
  18: '2025-04-30',
  19: '2023-06-01',
  20: '2026-04-30',
  21: '2024-06-01',
  22: '2027-04-30',
  23: '2025-06-01',
  24: '2028-04-30',
  25: '2026-06-01',
  26: '2029-04-30',
  27: '2030-04-30',
};

export interface NodeSnapshot {
  version: string;
  now: Date;
  heapLimitMb: number;
  /** Memory limit imposed by the OS (cgroup), if any. */
  constrainedMb: number | undefined;
  env: Record<string, string | undefined>;
}

export function evaluateNode(snapshot: NodeSnapshot): Finding[] {
  const findings: Finding[] = [];
  const major = Number(snapshot.version.replace(/^v/, '').split('.')[0]);
  const end = END_OF_LIFE[major];

  if (end) {
    const days = Math.floor((Date.parse(end) - snapshot.now.getTime()) / 86_400_000);
    if (days < 0) findings.push(fail(`Node.js ${major} reached end of life on ${end}`));
    else if (days < 180) findings.push(warn(`Node.js ${major} reaches end of life on ${end}`));
    else findings.push(ok(`Node.js ${major} is supported until ${end}`));
  } else if (major < 18) {
    findings.push(fail(`Node.js ${major} has reached end of life`));
  } else {
    findings.push(warn(`Node.js ${major} is newer than this tool's release schedule`));
  }

  const { constrainedMb, heapLimitMb, env } = snapshot;
  if (constrainedMb && heapLimitMb > constrainedMb) {
    findings.push(
      warn(`V8 heap limit (${heapLimitMb} MB) exceeds the memory limit (${constrainedMb} MB)`),
    );
  }
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    findings.push(fail('NODE_TLS_REJECT_UNAUTHORIZED=0 disables TLS certificate verification'));
  }
  if (/(^|\s)--inspect(-brk|-wait)?(=|\s|$)/.test(env.NODE_OPTIONS ?? '')) {
    findings.push(warn('NODE_OPTIONS enables the inspector, anyone who can reach it can run code'));
  }
  return findings;
}

/** Describes the runtime this CLI runs in, so run it where the application runs. */
export function checkNode(env: NodeSnapshot['env']): CheckResult {
  const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);
  // 0 or an absurdly large number both mean "no limit".
  const constrained = process.constrainedMemory?.() ?? 0;
  const constrainedMb = constrained > 0 && constrained < 2 ** 50 ? mb(constrained) : undefined;
  const snapshot: NodeSnapshot = {
    version: process.version,
    now: new Date(),
    heapLimitMb: mb(getHeapStatistics().heap_size_limit),
    constrainedMb,
    env,
  };

  return {
    check: 'node',
    target: `${process.platform}/${process.arch}`,
    metrics: {
      version: snapshot.version,
      heapLimitMb: snapshot.heapLimitMb,
      memoryLimitMb: constrainedMb ?? 'none',
    },
    findings: evaluateNode(snapshot),
  };
}
