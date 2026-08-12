import { z } from 'zod';
import { pointSchema } from './geo';

// UGC review. Author is a nullable FK so account deletion can detach identity
// (ON DELETE SET NULL) while the review survives to keep the data graph intact.
export const reviewSchema = z.object({
  id: z.string().uuid(),
  poiId: z.string().uuid(),
  authorUserId: z.string().uuid().nullable(),
  rating: z.number().int().min(1).max(5),
  body: z.string().nullable(),
  gpsVerified: z.boolean(),
  verificationLocation: pointSchema.nullable(),
  isAnonymized: z.boolean(),
  createdAt: z.string().datetime(),
});
export type Review = z.infer<typeof reviewSchema>;
