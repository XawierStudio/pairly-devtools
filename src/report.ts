import type { CheckResult, Level } from './types.js';

export type Format = 'text' | 'json' | 'markdown';

const LABEL: Record<Level, string> = { ok: 'OK  ', warn: 'WARN', fail: 'FAIL' };
const COLOR: Record<Level, string> = { ok: '32', warn: '33', fail: '31' };

export function summarize(results: CheckResult[]): Record<Level, number> {
  const counts = { ok: 0, warn: 0, fail: 0 };
  for (const result of results) for (const finding of result.findings) counts[finding.level]++;
  return counts;
}

export function render(results: CheckResult[], format: Format, color = false): string {
  const summary = summarize(results);
  if (format === 'json') return `${JSON.stringify({ summary, results }, null, 2)}\n`;

  const totals = `${summary.ok} ok, ${summary.warn} warnings, ${summary.fail} failures`;
  const lines: string[] = [];
  if (format === 'markdown') {
    lines.push('# Diagnostic report', '', totals, '');
    for (const result of results) {
      lines.push(`## ${result.check}: ${escape(result.target)}`, '');
      for (const { level, message } of result.findings) {
        lines.push(`- **${level.toUpperCase()}** ${escape(message)}`);
      }
      const metrics = Object.entries(result.metrics);
      if (metrics.length) {
        lines.push('', '| Metric | Value |', '| --- | --- |');
        for (const [key, value] of metrics) lines.push(`| ${key} | ${escape(String(value))} |`);
      }
      lines.push('');
    }
  } else {
    for (const result of results) {
      lines.push(`${result.check}  ${result.target}`);
      for (const { level, message } of result.findings) {
        const label = color ? `\x1b[${COLOR[level]}m${LABEL[level]}\x1b[0m` : LABEL[level];
        lines.push(`  ${label}  ${message}`);
      }
      const metrics = Object.entries(result.metrics).map(([key, value]) => `${key}=${value}`);
      if (metrics.length) lines.push(`        ${metrics.join('  ')}`);
      lines.push('');
    }
    lines.push(totals);
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

/** Server-provided text must not become markup in a pasted report. */
function escape(text: string): string {
  // GitHub turns bare URLs into links, so they are defanged first.
  return text
    .replace(/:\/\//g, '[:]//')
    .replace(/www\./gi, 'www[.]')
    .replace(/[\\`*_~[\]<>|@#]/g, '\\$&');
}
