import { formatDate, timeAgo } from "@/lib/format";

/**
 * When the key was last used. A retired key says it on a date, and a use after it was revoked is what it was — an attempt
 * that was refused — never a "last used" later than the revocation (real-stack 9).
 */
export function lastUse(t: { lastUsedAt: string | null; revokedAt: string | null }): string {
  if (!t.lastUsedAt) return "Never used";
  if (!t.revokedAt) return `Last used ${timeAgo(t.lastUsedAt)}`;
  return Date.parse(t.lastUsedAt) > Date.parse(t.revokedAt) ? `Last tried ${formatDate(t.lastUsedAt)}, refused` : `Last used ${formatDate(t.lastUsedAt)}`;
}
