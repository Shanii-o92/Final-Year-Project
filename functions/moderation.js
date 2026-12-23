/**
 * Server-side moderation — same policy as src/lib/moderation.ts.
 * Runs before any AI call, so blocked requests never spend credits.
 */
const BLOCKED_TERMS = [
  'kill', 'murder', 'assassinate', 'bomb', 'explosive', 'terrorist',
  'shooting', 'gun down', 'stab', 'torture', 'suicide', 'self-harm',
  'self harm', 'child abuse', 'sexual content with minor',
  'hate speech', 'racial slur',
  'porn', 'pornographic', 'explicit sex', 'nude sex',
  'make a fake id', 'forge', 'steal password', 'hack into',
];

function moderateText(text) {
  const normalized = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ')} `;
  for (const term of BLOCKED_TERMS) {
    const pattern = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    if (pattern.test(normalized)) {
      return {
        allowed: false,
        reason: 'This request was blocked because it appears to contain harmful or abusive content. Please describe a different idea.',
      };
    }
  }
  return { allowed: true };
}

module.exports = { moderateText };
