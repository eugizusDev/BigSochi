// Phase-0 smoke test: proves the local infra wiring is alive.
// Uses only Node built-ins (no deps). Run after `docker compose up` + seed.
import net from 'node:net';

const CHECKS = {
  postgres: { kind: 'tcp', host: '127.0.0.1', port: 5432 },
  graphhopper: { kind: 'http', url: 'http://localhost:8989/health' },
  tiles: { kind: 'http', url: 'http://localhost:8080/sochi.pmtiles', method: 'HEAD' },
  web: { kind: 'http', url: 'http://localhost:3000/api/health' },
};

function checkTcp({ host, port }, timeout = 2500) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, host);
  });
}

async function checkHttp({ url, method = 'GET' }, timeout = 3000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { method, signal: ctrl.signal });
    return res.ok || res.status === 206;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

const results = await Promise.all(
  Object.entries(CHECKS).map(async ([name, cfg]) => {
    const ok = cfg.kind === 'tcp' ? await checkTcp(cfg) : await checkHttp(cfg);
    return [name, ok];
  }),
);

let failed = 0;
for (const [name, ok] of results) {
  if (!ok) failed += 1;
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${name}\n`);
}

process.stdout.write(
  failed === 0
    ? '\nAll services reachable.\n'
    : `\n${failed} service(s) unreachable (is infra up? some checks need the web dev server).\n`,
);
process.exit(failed === 0 ? 0 : 1);
