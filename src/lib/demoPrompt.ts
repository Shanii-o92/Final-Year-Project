/**
 * Demo-mode prompt builder.
 * Turns a basic idea into a detailed, structured video prompt locally,
 * without any AI service. In real mode the Gemini API does this instead
 * (see functions/index.js -> generatePrompt).
 */

const STYLES = [
  'cinematic realism with rich colour grading',
  'warm, natural documentary style',
  'vibrant, polished commercial style',
  'soft, dreamy film look with gentle grain',
];

const CAMERA_MOVES = [
  'a slow cinematic push-in',
  'a smooth tracking shot that follows the subject',
  'a gentle crane shot rising to reveal the full scene',
  'a steady handheld-style shot with subtle natural movement',
];

const LIGHTING = [
  'golden-hour sunlight with long soft shadows',
  'bright, clean daylight with balanced exposure',
  'moody low-key lighting with a single warm key light',
  'soft diffused morning light with a calm atmosphere',
];

const MUSIC = [
  'an uplifting instrumental track with piano and strings',
  'a calm ambient soundscape with natural environmental sounds',
  'an energetic electronic beat that builds with the action',
  'a gentle acoustic guitar melody in the background',
];

function pick<T>(items: T[], seed: number): T {
  return items[Math.abs(seed) % items.length];
}

function hashCode(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h;
}

function cleanIdea(idea: string): string {
  const trimmed = idea.trim().replace(/\s+/g, ' ').replace(/\.+$/, '');
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function buildDemoPrompt(idea: string, variation = 0): string {
  const scene = cleanIdea(idea);
  const seed = hashCode(idea.toLowerCase()) + variation * 7;
  return [
    `Scene: ${scene}. The scene opens wide to establish the setting, then moves closer so the main subject and action are clearly visible.`,
    `Subject & action: The subject is the clear focus of the frame, performing the action naturally and expressively, with realistic movement and emotion throughout the clip.`,
    `Setting: A detailed, believable environment that matches the idea, with background elements that add depth without distracting from the subject.`,
    `Dialogue: If the subject speaks, they deliver one short, natural line that fits the moment, in a clear and friendly voice; otherwise the scene plays out without dialogue.`,
    `Music & sound: ${pick(MUSIC, seed)}, mixed under natural sound effects from the scene.`,
    `Camera: ${pick(CAMERA_MOVES, seed + 1)}, shot at eye level with a shallow depth of field that keeps the subject sharp.`,
    `Lighting: ${pick(LIGHTING, seed + 2)}.`,
    `Style: ${pick(STYLES, seed + 3)}, high detail, smooth motion, 16:9 widescreen.`,
  ].join('\n');
}
