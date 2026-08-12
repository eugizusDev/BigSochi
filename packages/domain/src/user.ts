import { z } from 'zod';

export const authProvider = z.enum(['email', 'telegram', 'vk', 'anonymous']);
export type AuthProvider = z.infer<typeof authProvider>;

// The ONLY entity that holds personal data. 152-FZ localization + anonymization
// invariants are enforced against this table (see packages/db/anonymize).
export const userAccountSchema = z.object({
  id: z.string().uuid(),
  authProvider,
  email: z.string().email().nullable(),
  displayName: z.string().nullable(),
  createdAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable(),
  isAnonymized: z.boolean(),
});
export type UserAccount = z.infer<typeof userAccountSchema>;

export const consentPurpose = z.enum(['data_processing', 'marketing', 'location']);
export type ConsentPurpose = z.infer<typeof consentPurpose>;

// Explicit accept + revoke, per 152-FZ art. 9/10. Proof-of-consent is retained
// minimally; revocation sets revokedAt.
export const consentSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  purpose: consentPurpose,
  policyVersion: z.string().min(1),
  grantedAt: z.string().datetime(),
  revokedAt: z.string().datetime().nullable(),
});
export type Consent = z.infer<typeof consentSchema>;
