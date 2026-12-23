/**
 * Demo-mode "video generation".
 * Records a short animated canvas clip in the browser so the full flow
 * (processing -> preview -> download/share) works with zero accounts.
 * The result is clearly labelled as a demo preview — it is NOT output
 * from a real AI video model.
 */

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
    if (lines.length >= 4) break;
  }
  if (line && lines.length < 4) lines.push(line);
  return lines;
}

export async function generateDemoVideo(
  prompt: string,
  aspectRatio: '16:9' | '9:16',
  onProgress?: (percent: number) => void,
): Promise<string> {
  const width = aspectRatio === '16:9' ? 854 : 480;
  const height = aspectRatio === '16:9' ? 480 : 854;
  const durationMs = 3600;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser.');

  const stream = canvas.captureStream(30);
  const mimeType = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((t) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
  );
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
  recorder.start(200);

  const snippet = prompt.replace(/\s+/g, ' ').slice(0, 220);
  const start = performance.now();

  await new Promise<void>((resolve) => {
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      onProgress?.(Math.round(t * 100));

      const grad = ctx.createLinearGradient(0, 0, width, height);
      const hue = 255 + Math.sin(t * Math.PI * 2) * 40;
      grad.addColorStop(0, `hsl(${hue}, 80%, ${18 + t * 10}%)`);
      grad.addColorStop(1, `hsl(${hue - 70}, 85%, 32%)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Animated orbs
      for (let i = 0; i < 5; i++) {
        const x = width * (0.15 + 0.18 * i) + Math.sin(t * 6 + i) * 30;
        const y = height * 0.35 + Math.cos(t * 5 + i * 1.4) * height * 0.12;
        const r = 26 + i * 9 + Math.sin(t * 8 + i) * 6;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${hue - i * 25}, 90%, 70%, 0.35)`;
        ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(width / 22)}px system-ui, sans-serif`;
      ctx.fillText('▶  Vid Gen', width / 2, height * 0.22);

      ctx.font = `600 ${Math.round(width / 34)}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText('DEMO PREVIEW — not real AI generation', width / 2, height * 0.30);

      ctx.font = `${Math.round(width / 36)}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      const lines = wrapText(ctx, snippet, width * 0.82);
      lines.forEach((line, i) => {
        ctx.fillText(line, width / 2, height * 0.58 + i * (width / 28));
      });

      // Progress bar
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(width * 0.1, height * 0.9, width * 0.8, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(width * 0.1, height * 0.9, width * 0.8 * t, 6);

      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });

  recorder.stop();
  await stopped;
  const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });

  // Persist as a data URL when small enough so the library survives reloads.
  if (blob.size <= 2_500_000) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Could not read demo video.'));
      reader.readAsDataURL(blob);
    });
  }
  return URL.createObjectURL(blob);
}
