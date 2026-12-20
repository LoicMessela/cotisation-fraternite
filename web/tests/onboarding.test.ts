import { describe, expect, it } from 'vitest';
import {
  hasSeenOnboarding,
  markOnboardingSeen,
  ONBOARDING_STEPS_FR,
  ONBOARDING_STORAGE_KEY,
  REPLAY_ONBOARDING_EVENT,
  resetOnboardingSeen,
} from '../src/domain/onboardingSteps';

describe('French motion onboarding steps & persistence helpers', () => {
  it('defines 4 distinct French onboarding scenes without emojis or exclamation marks', () => {
    expect(ONBOARDING_STEPS_FR).toHaveLength(4);
    const ids = new Set(ONBOARDING_STEPS_FR.map((s) => s.id));
    expect(ids).toEqual(new Set(['join', 'pot', 'solidarity_loans', 'roles']));

    const emojiRegex = /\p{Extended_Pictographic}/u;
    for (const step of ONBOARDING_STEPS_FR) {
      expect(step.badge.length).toBeGreaterThan(3);
      expect(step.title.length).toBeGreaterThan(5);
      expect(step.description.length).toBeGreaterThan(20);
      expect(step.highlights).toHaveLength(2);
      expect(step.title).not.toContain('!');
      expect(step.description).not.toContain('!');
      expect(emojiRegex.test(step.title)).toBe(false);
      expect(emojiRegex.test(step.description)).toBe(false);
    }
  });

  it('handles storage helpers safely when window is unavailable (SSR / Node)', () => {
    expect(ONBOARDING_STORAGE_KEY).toBe('fraternite_onboarding_seen_v1');
    expect(REPLAY_ONBOARDING_EVENT).toBe('fraternite:replay-onboarding');
    expect(hasSeenOnboarding()).toBe(false);
    expect(() => markOnboardingSeen()).not.toThrow();
    expect(() => resetOnboardingSeen()).not.toThrow();
  });
});
