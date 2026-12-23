import { describe, expect, it } from 'vitest';
import {
  STARTING_CREDITS, PROMPT_COST, VIDEO_COST,
  canAfford, deductCredits, refundCredits,
} from './credits';

describe('credit policy', () => {
  it('starts every user with 50 credits', () => {
    expect(STARTING_CREDITS).toBe(50);
  });

  it('charges 1 credit per prompt and 5 per video', () => {
    expect(PROMPT_COST).toBe(1);
    expect(VIDEO_COST).toBe(5);
    expect(deductCredits(50, PROMPT_COST)).toBe(49);
    expect(deductCredits(49, VIDEO_COST)).toBe(44);
  });

  it('refuses to deduct more than the balance', () => {
    expect(canAfford(4, VIDEO_COST)).toBe(false);
    expect(() => deductCredits(4, VIDEO_COST)).toThrow(/Not enough credits/);
  });

  it('refunds reserved credits on failure', () => {
    const afterReserve = deductCredits(50, VIDEO_COST);
    expect(refundCredits(afterReserve, VIDEO_COST)).toBe(50);
  });
});
