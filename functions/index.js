/**
 * Vid Gen — Cloud Functions backend.
 *
 * Callable functions used by the React frontend:
 *   ensureProfile   create the Firestore user profile with 50 credits (once)
 *   generatePrompt  Gemini API: basic idea -> detailed prompt        (1 credit)
 *   generateVideo   Vertex AI Veo 3.1 Lite/Fast: start generation   (5 credits, reserved)
 *   getVideoStatus  poll the Veo operation, upload the finished MP4 to
 *                   Cloudinary; refund credits on failure
 *   deleteVideo     delete a video document + its Cloudinary asset
 *
 * Secrets (GEMINI_API_KEY etc.) come from functions/.env locally or
 * Firebase secret/environment config in production. They are NEVER
 * sent to the frontend.
 */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const { GoogleAuth } = require('google-auth-library');
const crypto = require('crypto');
const { moderateText } = require('./moderation');

admin.initializeApp();
setGlobalOptions({ region: 'us-central1', maxInstances: 10 });

const db = admin.firestore();
const STARTING_CREDITS = 50;
const PROMPT_COST = 1;
const VIDEO_COST = 5;

function requireAuth(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'You must be signed in.');
  return request.auth.uid;
}

/** Reserve/deduct credits atomically. Throws if balance is too low. */
async function deductCredits(uid, cost) {
  const ref = db.collection('users').doc(uid);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('failed-precondition', 'Profile not found. Please sign in again.');
    const balance = snap.data().credits ?? 0;
    if (balance < cost) {
      throw new HttpsError('failed-precondition', `Not enough credits. This needs ${cost} but you have ${balance}.`);
    }
    tx.update(ref, { credits: balance - cost });
    return balance - cost;
  });
}

/** Check the balance without charging. Throws if balance is too low. */
async function checkCredits(uid, cost) {
  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists) throw new HttpsError('failed-precondition', 'Profile not found. Please sign in again.');
  const balance = snap.data().credits ?? 0;
  if (balance < cost) {
    throw new HttpsError('failed-precondition', `Not enough credits. This needs ${cost} but you have ${balance}.`);
  }
  return balance;
}

async function refundCredits(uid, cost) {
  await db.collection('users').doc(uid).update({
    credits: admin.firestore.FieldValue.increment(cost),
  });
}

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */

exports.ensureProfile = onCall(async (request) => {
  const uid = requireAuth(request);
  const ref = db.collection('users').doc(uid);
  const snap = await ref.get();
  if (snap.exists) return { created: false, credits: snap.data().credits ?? 0 };

  const { firstName = '', lastName = '', dateOfBirth = '' } = request.data || {};
  await ref.set({
    firstName: String(firstName).slice(0, 60),
    lastName: String(lastName).slice(0, 60),
    email: request.auth.token.email || '',
    dateOfBirth: String(dateOfBirth).slice(0, 10),
    credits: STARTING_CREDITS,
    createdAt: Date.now(),
  });
  return { created: true, credits: STARTING_CREDITS };
});

/* ------------------------------------------------------------------ */
/* Prompt generation (Gemini API)                                      */
/* ------------------------------------------------------------------ */

exports.generatePrompt = onCall(async (request) => {
  const uid = requireAuth(request);
  const idea = String((request.data || {}).idea || '').trim();
  if (!idea) throw new HttpsError('invalid-argument', 'Please describe your idea first.');
  if (idea.length > 500) throw new HttpsError('invalid-argument', 'Idea is too long (max 500 characters).');

  const check = moderateText(idea);
  if (!check.allowed) throw new HttpsError('invalid-argument', check.reason); // no credits spent

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new HttpsError('failed-precondition', 'GEMINI_API_KEY is not configured on the server.');
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  const credits = await deductCredits(uid, PROMPT_COST);
  try {
    const instruction = [
      'You are an expert video prompt writer for an AI video generator (Veo).',
      'Turn the user\'s basic idea into ONE detailed, ready-to-use video prompt.',
      'Cover all of these, each on its own labelled line:',
      'Scene, Subject & action, Setting, Dialogue (one short natural line if the subject speaks, otherwise state no dialogue),',
      'Music & sound, Camera (angle and movement), Lighting, Style.',
      'Keep it vivid but concise (under 220 words). Output only the prompt, no introduction.',
      '',
      `Idea: ${idea}`,
    ].join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: instruction }] }] }),
      },
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Gemini API error ${res.status}: ${detail.slice(0, 300)}`);
    }
    const data = await res.json();
    const prompt = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    if (!prompt) throw new Error('Gemini returned an empty prompt.');
    return { prompt, credits };
  } catch (err) {
    await refundCredits(uid, PROMPT_COST); // release reserved credits on failure
    throw new HttpsError('internal', `Prompt generation failed and your credit was refunded. ${err.message}`);
  }
});

/* ------------------------------------------------------------------ */
/* Video generation (Vertex AI Veo 3.1)                                */
/* ------------------------------------------------------------------ */

async function vertexAccessToken() {
  // Uses the Cloud Functions service account (Application Default Credentials).
  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  const client = await auth.getClient();
  const { token } = await client.getAccessToken();
  if (!token) throw new Error('Could not obtain a Google Cloud access token.');
  return token;
}

function vertexConfig(modelChoice) {
  // GOOGLE_CLOUD_PROJECT is reserved by Firebase (auto-populated at
  // runtime, forbidden in .env), so .env uses VERTEX_PROJECT_ID instead.
  const project = process.env.VERTEX_PROJECT_ID
    || process.env.GOOGLE_CLOUD_PROJECT
    || process.env.GCLOUD_PROJECT;
  const region = process.env.VERTEX_REGION || 'us-central1';
  const model = modelChoice === 'fast'
    ? (process.env.VEO_MODEL_FAST || 'veo-3.1-fast-generate-001')
    : (process.env.VEO_MODEL_LITE || 'veo-3.1-lite-generate-001');
  if (!project) throw new HttpsError('failed-precondition', 'VERTEX_PROJECT_ID is not configured on the server.');
  const base = `https://${region}-aiplatform.googleapis.com/v1/projects/${project}/locations/${region}/publishers/google/models/${model}`;
  return { base, model };
}


/* ------------------------------------------------------------------ */
/* Cloudinary video storage                                            */
/* ------------------------------------------------------------------ */

function cloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

function requireCloudinary() {
  const cfg = cloudinaryConfig();
  if (!cfg) {
    throw new HttpsError(
      'failed-precondition',
      'Cloudinary is not configured on the server (CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET).',
    );
  }
  return cfg;
}

/** Cloudinary signed-request signature: sorted params + API secret, SHA-1. */
function cloudinarySignature(params, apiSecret) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(toSign + apiSecret).digest('hex');
}

/**
 * Upload MP4 bytes to Cloudinary (signed upload, no SDK needed).
 * Returns { publicId, videoUrl, thumbnailUrl }.
 */
async function uploadVideoToCloudinary(cfg, uid, videoId, base64) {
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `vid-gen/${uid}`;
  const params = { folder, overwrite: 'true', public_id: videoId, timestamp };
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(base64, 'base64')], { type: 'video/mp4' }), `${videoId}.mp4`);
  form.append('api_key', cfg.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('public_id', videoId);
  form.append('overwrite', 'true');
  form.append('signature', cloudinarySignature(params, cfg.apiSecret));

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/video/upload`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    // Do not echo provider details/secrets to the client.
    throw new Error(`Cloudinary upload failed (HTTP ${res.status}).`);
  }
  const publicId = data.public_id || `${folder}/${videoId}`;
  // Derived JPG thumbnail from the 1-second frame of the stored video.
  const thumbnailUrl = data.secure_url
    .replace('/video/upload/', '/video/upload/so_1/')
    .replace(/\.[^.]+$/, '.jpg');
  return { publicId, videoUrl: data.secure_url, thumbnailUrl };
}

/** Destroy a Cloudinary video asset. Missing assets are tolerated. */
async function deleteFromCloudinary(cfg, publicId) {
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: publicId, timestamp };
  const form = new FormData();
  form.append('public_id', publicId);
  form.append('api_key', cfg.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('signature', cloudinarySignature(params, cfg.apiSecret));
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/video/destroy`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data.result !== 'ok' && data.result !== 'not found')) {
    throw new Error(`Cloudinary delete failed (HTTP ${res.status}).`);
  }
}

/**
 * Map the common setup failure (no Google Cloud billing / Vertex AI not
 * enabled / no local credentials) to a clear explanation instead of a
 * generic "internal" error. Returns null for other errors.
 */
function videoSetupError(err) {
  const detail = String((err && err.message) || '');
  if (/access token|credentials|billing|permission|Vertex AI error 40[13]/i.test(detail)) {
    return new HttpsError(
      'failed-precondition',
      'Video generation is not available yet: Google Cloud billing and Vertex AI '
      + 'are not enabled for this project. No credits were charged.',
    );
  }
  return null;
}

exports.generateVideo = onCall({ timeoutSeconds: 120 }, async (request) => {
  const uid = requireAuth(request);
  const data = request.data || {};
  const prompt = String(data.prompt || '').trim();
  const model = data.model === 'fast' ? 'fast' : 'lite';
  const aspectRatio = data.aspectRatio === '9:16' ? '9:16' : '16:9';
  const durationSeconds = [4, 6, 8].includes(Number(data.durationSeconds)) ? Number(data.durationSeconds) : 8;

  if (prompt.length < 10) throw new HttpsError('invalid-argument', 'Please write a more detailed prompt.');
  if (prompt.length > 2000) throw new HttpsError('invalid-argument', 'Prompt is too long (max 2000 characters).');

  const check = moderateText(prompt);
  if (!check.allowed) throw new HttpsError('invalid-argument', check.reason); // no credits spent

  const { base, model: modelId } = vertexConfig(model);
  requireCloudinary(); // fail before charging if video storage is not configured

  // Get the Google Cloud access token BEFORE charging credits, so a
  // billing/credentials setup failure never deducts anything.
  let token;
  try {
    token = await vertexAccessToken();
  } catch (err) {
    throw videoSetupError(err) || new HttpsError(
      'internal',
      `Video generation could not start. No credits were charged. ${err.message}`,
    );
  }

  // Check the balance now, but only charge after Vertex AI accepts the
  // job — a billing/Vertex setup failure then deducts nothing at all,
  // with no refund step to go wrong.
  await checkCredits(uid, VIDEO_COST);

  const videoRef = db.collection('videos').doc();
  let charged = false;
  try {
    const res = await fetch(`${base}:predictLongRunning`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: {
          aspectRatio,
          durationSeconds,
          generateAudio: true,
          // No storageUri: Vertex returns the MP4 inline (base64), and
          // getVideoStatus uploads it to Cloudinary.
          sampleCount: 1,
        },
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Vertex AI error ${res.status}: ${detail.slice(0, 300)}`);
    }
    const operation = await res.json();
    if (!operation.name) throw new Error('Vertex AI did not return an operation name.');

    // Vertex accepted the job: now charge the credits.
    await deductCredits(uid, VIDEO_COST);
    charged = true;

    await videoRef.set({
      ownerId: uid,
      prompt,
      model,
      modelId,
      aspectRatio,
      durationSeconds,
      status: 'processing',
      demo: false,
      operationName: operation.name,
      creditsCharged: VIDEO_COST,
      refunded: false,
      createdAt: Date.now(),
    });
    return { videoId: videoRef.id, operationName: operation.name };
  } catch (err) {
    if (charged) {
      await refundCredits(uid, VIDEO_COST).catch((refundErr) => {
        console.error('Credit refund failed:', refundErr.message);
      });
    }
    const setupError = videoSetupError(err);
    if (setupError) throw setupError;
    throw new HttpsError(
      'internal',
      charged
        ? `Video generation could not start and your credits were refunded. ${err.message}`
        : `Video generation could not start. No credits were charged. ${err.message}`,
    );
  }
});

exports.getVideoStatus = onCall({ timeoutSeconds: 300, memory: '512MiB' }, async (request) => {
  const uid = requireAuth(request);
  const videoId = String((request.data || {}).videoId || '');
  const ref = db.collection('videos').doc(videoId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerId !== uid) {
    throw new HttpsError('not-found', 'Video not found.');
  }
  const video = snap.data();
  if (video.status === 'completed') return { status: 'completed', video: { id: videoId, ...video } };
  if (video.status === 'failed') return { status: 'failed', error: video.error || 'Generation failed.' };

  const { base } = vertexConfig(video.model);
  const token = await vertexAccessToken();
  const res = await fetch(`${base}:fetchPredictOperation`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ operationName: video.operationName }),
  });
  if (!res.ok) {
    // Transient polling error: report still-processing so the client retries.
    return { status: 'processing' };
  }
  const operation = await res.json();
  if (!operation.done) return { status: 'processing' };

  if (operation.error) {
    const message = operation.error.message || 'Veo generation failed.';
    await ref.update({ status: 'failed', error: message });
    if (!video.refunded) {
      await refundCredits(uid, video.creditsCharged || VIDEO_COST);
      await ref.update({ refunded: true });
    }
    return { status: 'failed', error: `${message} Your credits were refunded.` };
  }

  // Vertex returns the finished MP4 inline (base64) because no
  // storageUri was requested. Response shapes vary by API version,
  // so check the documented variants defensively.
  const candidates = [
    operation.response?.videos?.[0],
    operation.response?.generatedVideos?.[0],
    operation.response?.predictions?.[0],
  ].filter(Boolean);
  let bytesBase64 = '';
  for (const c of candidates) {
    bytesBase64 = c.bytesBase64Encoded || c.video?.bytesBase64Encoded || c.encodedVideo || '';
    if (bytesBase64) break;
  }

  const failAndRefund = async (message) => {
    await ref.update({ status: 'failed', error: message });
    if (!video.refunded) {
      await refundCredits(uid, video.creditsCharged || VIDEO_COST);
      await ref.update({ refunded: true });
    }
    return { status: 'failed', error: `${message} Your credits were refunded.` };
  };

  if (!bytesBase64) {
    return failAndRefund('Veo finished but returned no video data.');
  }

  const cfg = cloudinaryConfig();
  if (!cfg) {
    return failAndRefund('Video storage (Cloudinary) is not configured on the server.');
  }

  let stored;
  try {
    stored = await uploadVideoToCloudinary(cfg, uid, videoId, bytesBase64);
  } catch (err) {
    console.warn('Cloudinary upload failed:', err.message);
    return failAndRefund('The generated video could not be stored.');
  }

  const completed = {
    status: 'completed',
    cloudinaryPublicId: stored.publicId,
    videoUrl: stored.videoUrl,
    thumbnailUrl: stored.thumbnailUrl,
  };
  await ref.update(completed);
  return { status: 'completed', video: { id: videoId, ...video, ...completed } };
});

exports.deleteVideo = onCall(async (request) => {
  const uid = requireAuth(request);
  const videoId = String((request.data || {}).videoId || '');
  const ref = db.collection('videos').doc(videoId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerId !== uid) {
    throw new HttpsError('not-found', 'Video not found.');
  }
  const publicId = snap.data().cloudinaryPublicId;
  if (publicId) {
    const cfg = cloudinaryConfig();
    if (cfg) {
      try {
        await deleteFromCloudinary(cfg, publicId);
      } catch (err) {
        console.warn('Could not delete Cloudinary asset:', err.message);
      }
    } else {
      console.warn('Cloudinary not configured; skipping asset delete for', publicId);
    }
  }
  await ref.delete();
  return { deleted: true };
});
