import type { Env } from './env';

// Registry of deferred subsystems. Phase 0 ships them all OFF; later phases flip
// them on. This is the codified boundary between "foundation" and "features".
export type FeatureFlags = {
  readonly pseoPipeline: boolean;
  readonly b2bCabinet: boolean;
  readonly multimodalRouting: boolean;
  readonly routingCache: boolean;
};

export const featureFlagsFromEnv = (env: Env): FeatureFlags => ({
  pseoPipeline: env.FLAG_PSEO_PIPELINE,
  b2bCabinet: env.FLAG_B2B_CABINET,
  multimodalRouting: env.FLAG_MULTIMODAL_ROUTING,
  routingCache: env.FLAG_ROUTING_CACHE,
});
