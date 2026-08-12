import { NextResponse } from 'next/server';
import { parseEnv } from '@bigsochi/config';
import { countPois } from '@bigsochi/db';
import { getDb } from '../../../../lib/db';

// How long to wait for each dependency before giving up (ms).
const CHECK_TIMEOUT_MS = 2000;

type ComponentStatus = 'up' | 'down' | 'timeout';

interface DeepHealthBody {
  status: 'ok' | 'degraded';
  checks: {
    db: ComponentStatus;
    routing: ComponentStatus;
  };
}

// Probe Postgres by running a trivial query through the ORM.
// Returns 'up', 'down', or 'timeout' - never throws.
async function checkDb(): Promise<ComponentStatus> {
  try {
    const db = getDb();
    const result = await Promise.race([
      countPois(db).then(() => 'up' as const),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), CHECK_TIMEOUT_MS)),
    ]);
    return result;
  } catch {
    // Any error other than timeout means the dependency is down.
    return 'down';
  }
}

// Probe GraphHopper via its own /health endpoint.
// Returns 'up', 'down', or 'timeout' - never throws.
async function checkRouting(graphhopperUrl: string): Promise<ComponentStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(`${graphhopperUrl}/health`, {
      signal: controller.signal,
      // Prevent Node from reusing a cached TCP connection that may have closed.
      cache: 'no-store',
    });
    return res.ok ? 'up' : 'down';
  } catch (err: unknown) {
    // AbortError = timeout; anything else = unreachable.
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return isTimeout ? 'timeout' : 'down';
  } finally {
    clearTimeout(timer);
  }
}

// GET /api/health/deep
// Auth: static bearer token via HEALTH_TOKEN env var (optional but recommended).
// Returns 200 when all dependencies are healthy, 503 when any is not.
// Response body contains only component names and their status strings -
// never connection strings, hostnames, or error messages (recon prevention).
export async function GET(request: Request): Promise<NextResponse> {
  // Optional bearer-token gate. If HEALTH_TOKEN is not set the endpoint is
  // accessible without auth (acceptable on a private internal network; not
  // recommended when the endpoint is reachable from the public internet).
  const expectedToken = process.env.HEALTH_TOKEN;
  if (expectedToken) {
    const auth = request.headers.get('authorization') ?? '';
    const provided = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (provided !== expectedToken) {
      // Return 401 without revealing whether the token format was wrong or just
      // the value - prevents brute-force enumeration of the expected format.
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
  }

  const env = parseEnv();

  const [db, routing] = await Promise.all([checkDb(), checkRouting(env.GRAPHHOPPER_URL)]);

  const allUp = db === 'up' && routing === 'up';
  const body: DeepHealthBody = {
    status: allUp ? 'ok' : 'degraded',
    checks: { db, routing },
  };

  // 503 on degraded so load balancers and Uptime Kuma fire on HTTP status,
  // not on JSON body parsing. HTTP status is the machine-readable signal.
  return NextResponse.json(body, { status: allUp ? 200 : 503 });
}
