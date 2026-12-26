// Runs several commands at once and prefixes each output line with its name.
// Usage: node scripts/run-parallel.mjs "name=command" "name=command" ...
// When any command exits, the others are stopped and this script exits with that code.
// Ctrl+C stops every command (each runs in its own process group).
import {spawn} from 'node:child_process';
import readline from 'node:readline';

const specs = process.argv.slice(2).map((arg, index) => {
  const match = /^([\w:.-]+)=(.*)$/s.exec(arg);
  return match ? {name: match[1], command: match[2]} : {name: String(index + 1), command: arg};
});

if (specs.length === 0) {
  console.error('usage: node scripts/run-parallel.mjs "name=command" ...');
  process.exit(1);
}

const width = Math.max(...specs.map((s) => s.name.length));
const children = [];
let stopping = false;
let exitCode = 0;

function pipe(stream, name, out) {
  const label = `[${name.padEnd(width)}] `;
  readline.createInterface({input: stream}).on('line', (line) => out.write(label + line + '\n'));
}

function killGroup(child, signal) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    // already gone
  }
}

function stopAll(code) {
  if (stopping) return;
  stopping = true;
  exitCode = code;
  for (const child of children) killGroup(child, 'SIGTERM');
  setTimeout(() => {
    for (const child of children) killGroup(child, 'SIGKILL');
  }, 5000).unref();
}

for (const {name, command} of specs) {
  const child = spawn(command, {
    shell: true,
    detached: true,
    stdio: ['inherit', 'pipe', 'pipe'],
    env: {FORCE_COLOR: '1', ...process.env},
  });
  children.push(child);
  pipe(child.stdout, name, process.stdout);
  pipe(child.stderr, name, process.stderr);
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.log(`[${name.padEnd(width)}] exited (${signal ?? code}); stopping the rest`);
      stopAll(code ?? 1);
    }
    if (children.every((c) => c.exitCode !== null || c.signalCode !== null)) process.exit(exitCode);
  });
}

process.on('SIGINT', () => stopAll(130));
process.on('SIGTERM', () => stopAll(143));
