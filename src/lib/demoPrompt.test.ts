import { describe, expect, it } from 'vitest';
import { buildDemoPrompt } from './demoPrompt';

describe('buildDemoPrompt', () => {
  const idea = 'a robot learning to dance in a neon city';

  it('includes the original idea', () => {
    expect(buildDemoPrompt(idea).toLowerCase()).toContain('robot learning to dance');
  });

  it('covers scene, dialogue, music, camera, lighting and style', () => {
    const prompt = buildDemoPrompt(idea);
    for (const section of ['Scene:', 'Subject & action:', 'Setting:', 'Dialogue:', 'Music & sound:', 'Camera:', 'Lighting:', 'Style:']) {
      expect(prompt).toContain(section);
    }
  });

  it('produces a different variation on regenerate', () => {
    expect(buildDemoPrompt(idea, 1)).not.toBe(buildDemoPrompt(idea, 0));
  });

  it('is deterministic for the same idea and variation', () => {
    expect(buildDemoPrompt(idea, 2)).toBe(buildDemoPrompt(idea, 2));
  });
});
