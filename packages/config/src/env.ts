import { z } from 'zod';

// Parse a boolean-ish env var; default applies when the var is absent.
const envFlag = (def: boolean) =>
  z
    .preprocess(
      (v) => (typeof v === 'string' ? ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()) : v),
      z.boolean(),
    )
    .default(def);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url(),
  GRAPHHOPPER_URL: z.string().url().default('http://localhost:8989'),
  NEXT_PUBLIC_TILES_URL: z.string().url().optional(),
  NEXT_PUBLIC_MAP_STYLE_URL: z.string().url().optional(),
  FLAG_PSEO_PIPELINE: envFlag(false),
  FLAG_B2B_CABINET: envFlag(false),
  FLAG_MULTIMODAL_ROUTING: envFlag(false),
  FLAG_ROUTING_CACHE: envFlag(false),
  // Optional while FLAG_PSEO_PIPELINE is false. When that flag is enabled the
  // pSEO pipeline entrypoint MUST assert that both keys are present before
  // issuing any LLM calls; the schema keeps them optional here to avoid
  // forcing every other service to carry AI credentials.
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  // Bearer token guarding /api/health/deep. Optional: when unset the endpoint is
  // open, which is fine locally but should always be set in production so the
  // dependency map is not exposed publicly.
  HEALTH_TOKEN: z.string().optional(),
  // Admin cabinet (single-admin model). ADMIN_PASSWORD is the shared editor
  // secret; AUTH_SECRET signs the session cookie (HMAC). Both optional here so a
  // deploy without an admin still boots; lib/auth.ts asserts their presence on
  // the first /admin request and refuses to authenticate anyone if either is
  // missing (fail closed - never let a blank secret mint valid sessions).
  ADMIN_PASSWORD: z.string().optional(),
  AUTH_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

// Validate configuration at an entrypoint. Throwing here is deliberate: a
// misconfigured process must fail fast at the edge, never silently degrade.
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}
