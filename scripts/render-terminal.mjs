// Turns captured CLI output into an SVG for the README. The text is rendered
// exactly as captured; only the colours of the status labels are added.
// Usage: node scripts/render-terminal.mjs "<command line>" < output.txt > out.svg
import { readFileSync } from 'node:fs';

const command = process.argv[2] ?? '';
const lines = [`$ ${command}`, ...readFileSync(0, 'utf8').trimEnd().split('\n')];
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const colors = { OK: '#3fb950', WARN: '#d29922', FAIL: '#f85149' };
const width = Math.ceil(Math.max(...lines.map((l) => l.length)) * 8.4) + 32;
const height = lines.length * 20 + 24;

const rows = lines.map((line, i) => {
  const text = escape(line).replace(
    /^( +)(OK|WARN|FAIL)\b/,
    (_, space, label) => `${space}<tspan fill="${colors[label]}">${label}</tspan>`,
  );
  return `<text x="16" y="${28 + i * 20}" xml:space="preserve">${text}</text>`;
});

process.stdout.write(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" rx="8" fill="#0d1117"/>
<g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14" fill="#e6edf3">
${rows.join('\n')}
</g>
</svg>
`,
);
