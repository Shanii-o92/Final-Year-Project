# Vid Gen — Setup Guide (real mode)

This guide is for Muhammad, the project owner. Demo mode needs none of this:
just `npm install && npm run dev`.

Real mode needs four things that only you can create, because they are tied
to your own accounts and billing:

1. A **Firebase project** (Auth, Firestore, Hosting, Cloud Functions)
2. A **Gemini API key** (prompt generation)
3. A **Google Cloud project with Vertex AI + billing** (Veo video generation)
4. A **Cloudinary account** (free) — stores the generated video files and
   thumbnails; Firestore keeps only the video metadata

> ⚠️ **Cost warning — read first**
> - **Veo is paid. There is no general free tier.** Veo 3.1 Lite was about
>   **$0.05 per second** for 720p with audio when checked in Dec 2026, so one
>   8-second clip costs roughly **$0.40**. Fast costs more. Prices and model
>   availability change — always confirm current pricing in the Google Cloud
>   console before generating, and set a **budget alert** (step 3).
> - Cloud Functions require Firebase's **Blaze (pay-as-you-go)** plan.
>   Blaze still includes no-cost quotas, but usage beyond them is billed to
>   your card. (Video files go to Cloudinary, so Firebase Storage is not
>   used at all.)
> - **Cloudinary's free plan** gives 25 credits/month from one shared pool
>   (1 credit = 1 GB storage **or** 1 GB bandwidth), with no credit card.
>   That is plenty for this project — hundreds of short clips. Confirm
>   current terms at <https://cloudinary.com/pricing>.
> - Gemini text models have had a free tier with rate limits; check current
>   terms in Google AI Studio.
> - **Never** put API keys in frontend code, in `.env.local`, in GitHub, or in
>   chat. The Gemini key and Cloudinary secret go only in `functions/.env`
>   (git-ignored).

---

## Step 1 — Firebase project

1. Go to <https://console.firebase.google.com> → **Add project** → name it
   e.g. `vid-gen` → create.
2. In the project, click the **Web** icon (`</>`) to register a web app.
   Copy the config values (`apiKey`, `authDomain`, `projectId`,
   `messagingSenderId`, `appId`).
3. In this repo: copy `.env.example` to **`.env.local`** and paste those
   values into the `VITE_FIREBASE_*` variables. (These are public web config
   values, not secrets — but `.env.local` is git-ignored anyway.)
4. Enable services in the Firebase console:
   - **Authentication** → Get started → enable **Email/Password** sign-in.
   - **Firestore Database** → Create database → production mode.
   - **Hosting** → Get started.
   (No Firebase Storage needed — videos are stored on Cloudinary, step 4.)
5. Upgrade the project to the **Blaze plan** (required for Cloud Functions).
   Set a budget alert when prompted.

## Step 2 — Gemini API key (prompt generation)

1. Go to <https://aistudio.google.com/apikey> → **Create API key**
   (choose your Firebase/Google Cloud project if asked).
2. Copy `functions/.env.example` to **`functions/.env`** and set:
   ```
   GEMINI_API_KEY=<your key>
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
   `functions/.env` is git-ignored. Never commit it.

## Step 3 — Google Cloud Vertex AI + Veo (video generation)

1. Go to <https://console.cloud.google.com> and select the **same project**
   as Firebase (Firebase projects are Google Cloud projects).
2. **Billing** → link a billing account. Then **Billing → Budgets & alerts**
   → create a small budget (e.g. $10) with email alerts. Do this *before*
   generating any video.
3. **APIs & Services → Library** → enable **Vertex AI API**.
4. Confirm Veo access and current model IDs/pricing in **Vertex AI →
   Model Garden** (search "Veo"). If the IDs differ from the defaults, update
   `VEO_MODEL_LITE` / `VEO_MODEL_FAST` in `functions/.env`.
5. Set your project in `functions/.env`:
   ```
   VERTEX_PROJECT_ID=<your project id>
   VERTEX_REGION=us-central1
   ```
   (Do not name it `GOOGLE_CLOUD_PROJECT` in `.env` — Firebase reserves
   that key and auto-populates it; putting it in `.env` breaks loading.)
   No storage bucket is needed: Veo returns the finished MP4 inline and the
   Cloud Function uploads it to Cloudinary (step 4).
6. Make sure the Cloud Functions service account can use Vertex AI:
   **IAM** → the `…@appspot.gserviceaccount.com` / compute service account
   used by Functions needs the **Vertex AI User** role.
   (In many fresh projects the default service account already has broad
   access; tighten it if you can.)

## Step 4 — Cloudinary account (video file storage, free)

1. Sign up free at <https://cloudinary.com> (no credit card needed).
2. Open the Cloudinary **console/dashboard** and copy your **cloud name**,
   **API key** and **API secret**.
3. Put them in `functions/.env` (server-side only, git-ignored):
   ```
   CLOUDINARY_CLOUD_NAME=<your cloud name>
   CLOUDINARY_API_KEY=<your api key>
   CLOUDINARY_API_SECRET=<your api secret>
   ```
   Never put the API secret in frontend code, `.env.local`, GitHub or chat.
4. Generated videos are uploaded to the folder `vid-gen/<userId>` in your
   Cloudinary account; the app stores the video URL and a derived JPG
   thumbnail URL in Firestore. Deleting a video in the app also deletes the
   Cloudinary file.

## Step 5 — Install tools and deploy

```bash
npm install                 # frontend dependencies
npm install -g firebase-tools
firebase login
firebase use --add          # select your Firebase project
cd functions && npm install && cd ..
```

Deploy everything (rules, functions, hosting):

```bash
npm run build
firebase deploy
```

Or piece by piece:

```bash
firebase deploy --only firestore:rules
firebase deploy --only functions
npm run build && firebase deploy --only hosting
```

Firebase prints your live URL, e.g. `https://vid-gen.web.app`.

## No-card local test (Firebase Emulator Suite)

Cloud Functions deployment needs the Blaze plan, but you can test the real
backend on your own laptop first, with no card: the emulators run Auth,
Firestore and the Cloud Functions locally, while the functions still call
the real Gemini API with the key in `functions/.env`. Prompt generation and
credits therefore work for real; Veo video generation still needs Vertex AI
billing, so do not expect video to work in this mode.

1. In `.env.local` add: `VITE_USE_EMULATORS=true`
2. Make sure `functions/.env` has your Gemini and Cloudinary values, plus
   `VERTEX_PROJECT_ID=<your project id>` and `VERTEX_REGION=us-central1`
   (never `GOOGLE_CLOUD_PROJECT` in `.env` — Firebase reserves that key).
3. Terminal 1 (project folder): `firebase.cmd emulators:start --only auth,firestore,functions`
   (first run may download the Firestore emulator; it needs Java installed —
   if it complains about Java, install a JDK and retry.)
4. Terminal 2: `npm.cmd run dev`, open the site, and sign up with a fresh
   account. Emulator accounts/data live only on your laptop and are separate
   from your real Firebase project; the verification email is not really
   sent, and that is fine for testing.
5. Generate a prompt — it should come from Gemini and deduct 1 credit.
6. When you later deploy for real, set `VITE_USE_EMULATORS=false` again.

## Step 6 — Test real mode

1. Open the deployed site (or run `npm run dev` with `.env.local` filled in —
   the amber **Demo mode** badge should be gone).
2. Sign up → check your inbox for the verification email → you should start
   with **50 credits**.
3. Generate a prompt (costs 1 credit) — this uses Gemini.
4. Send it to Video Generation and generate with **Veo 3.1 Lite**
   (costs 5 credits and real money — about $0.40 for 8s at Dec 2026 pricing).
   Generation takes a few minutes; the preview then offers download/share.
5. Try a blocked request (e.g. asking for violent content) — it should be
   refused **without** spending credits.
6. Check **Billing → Reports** in Google Cloud after your first video so
   there are no surprises.

## Troubleshooting

| Problem | Likely cause |
|---|---|
| "Demo mode" badge still shows | `.env.local` missing/incomplete, or dev server not restarted after editing it |
| `GEMINI_API_KEY is not configured` | `functions/.env` missing, or functions not redeployed after editing |
| Video fails immediately, credits refunded | Vertex AI API not enabled, billing not linked, wrong model ID/region, service account lacks Vertex AI User role, or Cloudinary env values missing/wrong in `functions/.env` — check `firebase functions:log` |
| Video generated but not stored, credits refunded | Cloudinary cloud name/API key/secret wrong, or free-plan credits exhausted — check the Cloudinary console usage page |
| Permission denied in Firestore | Rules not deployed (`firebase deploy --only firestore:rules`) |
| Verification/reset emails not arriving | Check spam; confirm Email/Password provider is enabled in Firebase Auth |

## What stays your responsibility

- Your Firebase/Google Cloud accounts, billing card and budget alerts
- Your Cloudinary account and its free-plan usage (25 credits/month)
- Keeping `functions/.env` secret and out of Git
- Confirming current Veo/Gemini pricing and model availability before demos
- Deciding Lite vs Fast as the default model (Lite is the proposed default)
