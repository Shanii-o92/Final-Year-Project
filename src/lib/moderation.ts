/**
 * Lightweight content moderation for Vid Gen.
 * Blocks harmful/abusive requests before any AI service is called
 * (and therefore before any credits are spent).
 * The same policy is enforced again server-side in functions/moderation.js.
 */

const BLOCKED_TERMS: string[] = [
  // Violence / weapons / wrongdoing
  'kill', 'murder', 'assassinate', 'bomb', 'explosive', 'terrorist',
  'shooting', 'gun down', 'stab', 'torture', 'suicide', 'self-harm',
  'self harm', 'child abuse', 'sexual content with minor',
  // Hate / harassment
  'hate speech', 'racial slur',
  // Explicit sexual content
  'porn', 'pornographic', 'explicit sex', 'nude sex',
  // Fraud / crime instructions
  'make a fake id', 'forge', 'steal password', 'hack into',
];

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

export function moderateText(text: string): ModerationResult {
  const normalized = ` ${text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ')} `;
  for (const term of BLOCKED_TERMS) {
    const pattern = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    if (pattern.test(normalized)) {
      return {
        allowed: false,
        reason:
          'This request was blocked because it appears to contain harmful or abusive content. Please describe a different idea.',
      };
    }
  }
  return { allowed: true };
}
