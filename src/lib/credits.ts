/** Vid Gen credit policy: 50 credits per user, prompt = 1, video = 5. */

export const STARTING_CREDITS = 50;
export const PROMPT_COST = 1;
export const VIDEO_COST = 5;

export function canAfford(balance: number, cost: number): boolean {
  return Number.isFinite(balance) && balance >= cost;
}

/** Deduct credits. Throws if the balance is insufficient. */
export function deductCredits(balance: number, cost: number): number {
  if (!canAfford(balance, cost)) {
    throw new Error(
      `Not enough credits. This needs ${cost} credit${cost === 1 ? '' : 's'} but you have ${balance}.`,
    );
  }
  return balance - cost;
}

/** Refund/release previously reserved credits (failure or moderation block). */
export function refundCredits(balance: number, cost: number): number {
  return balance + cost;
}
