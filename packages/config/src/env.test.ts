import { describe, it, expect } from 'vitest';
import { parseEnv } from './env';
import { featureFlagsFromEnv } from './flags';

describe('parseEnv', () => {
  it('throws when DATABASE_URL is missing', () => {
    expect(() => parseEnv({})).toThrow(/Invalid environment configuration/);
  });

  it('defaults feature flags to off', () => {
    const env = parseEnv({ DATABASE_URL: 'postgres://u:p@localhost:5432/db' });
    const flags = featureFlagsFromEnv(env);
    expect(flags).toEqual({
      pseoPipeline: false,
      b2bCabinet: false,
      multimodalRouting: false,
      routingCache: false,
    });
  });

  it('reads truthy flag values', () => {
    const env = parseEnv({
      DATABASE_URL: 'postgres://u:p@localhost:5432/db',
      FLAG_PSEO_PIPELINE: 'true',
    });
    expect(featureFlagsFromEnv(env).pseoPipeline).toBe(true);
  });
});
