# Vid Gen — AI-Based Video Generator

Final Year Project by **Muhammad Arslan Rehmani** (The Islamia University of Bahawalpur),
supervised by Muhammad Omar Nazeer.

Vid Gen is a web application that turns a basic idea into a video in two workflows:

- **Workflow A — Prompt first:** basic idea → AI-generated detailed prompt
  (scene, subject, setting, action, dialogue, music/sound, camera, lighting, style)
  → review / copy / save / regenerate → send to video generation → generated video.
- **Workflow B — Own prompt:** dashboard → video generation → your own custom prompt
  → generated video.

## Features

- Sign-up (first name, last name, email, password, date of birth), login,
  email verification, password reset, profile management
- Dashboard with **Prompt Generation** and **Video Generation**
- Detailed prompt generation with copy / save / regenerate / send-to-video
- Video generation with model (Veo 3.1 Lite default, Fast optional),
  aspect ratio (16:9 / 9:16) and duration options
- Processing progress feedback, video preview, download, share, regenerate, delete
- Library/history for saved prompts and generated videos
- **Credits:** every user starts with **50 credits**; a prompt costs **1**,
  a video costs **5**; credits are refunded automatically if generation
  fails or the request is blocked
- Harmful/abusive content is blocked before any AI service is called
- **Demo mode:** runs end-to-end with zero accounts or API keys (see below)

## Tech stack (proposed in the FYP report)

| Layer | Technology |
|---|---|
| Frontend | React + Vite + TypeScript + Tailwind CSS |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Video file storage | Cloudinary (free plan) — files + thumbnails; Firestore keeps only metadata |
| Backend | Cloud Functions for Firebase (Node.js) |
| Prompt generation | Google Gemini API (server-side only) |
| Video generation | Veo 3.1 Lite (Fast optional) via Google Cloud Vertex AI |
| Hosting | Firebase Hosting |

## Quickstart — demo mode (no accounts, no keys)

```bash
npm install
npm run dev
```

Open the printed local URL. Because no Firebase configuration is present,
Vid Gen automatically runs in **demo mode** (amber "Demo mode" badge):

- Accounts, credits, prompts and videos are stored only in your browser
  (`localStorage`) — nothing leaves your computer.
- Prompt generation builds a detailed prompt locally.
- Video generation simulates processing and produces a clearly labelled
  **demo preview** clip in the browser. It is *not* real AI generation.

Demo mode is ideal for development and for showing the complete flow to a
supervisor before paid services are configured.

## Real mode

Add your Firebase web config to `.env.local` (see `.env.example`) and deploy
the Cloud Functions with your Gemini / Vertex AI / Cloudinary settings. Full step-by-step
instructions, including costs and billing warnings, are in **[SETUP.md](SETUP.md)**.

In real mode:

- Firebase Auth handles accounts, email verification and password reset.
- Firestore stores profiles, credits, prompts and video records.
  Credits are **not client-writable** (see `firestore.rules`); only the
  Cloud Functions change them, inside transactions.
- `functions/index.js` calls the Gemini API for prompts and Vertex AI
  Veo 3.1 for videos. Veo returns the finished MP4 inline; the function
  uploads it to **Cloudinary** (signed upload, folder `vid-gen/<uid>`) and
  stores the Cloudinary URL + derived JPG thumbnail on the Firestore video
  record. Deleting a video also destroys the Cloudinary asset. API keys and
  the Cloudinary secret live only on the server (`functions/.env`), never in
  frontend code.

## Project structure

```
src/
  App.tsx               All screens: auth, dashboard, prompt, video,
                        processing, preview, library, profile
  components/ui.tsx     Shared UI (buttons, fields, toasts, badges)
  lib/service.ts        Demo-mode + Firebase-mode service layer
  lib/moderation.ts     Harmful-content blocking (also enforced server-side)
  lib/credits.ts        Credit policy (50 start, prompt 1, video 5, refunds)
  lib/demoPrompt.ts     Local detailed-prompt builder for demo mode
  lib/demoVideo.ts      Local demo preview renderer (canvas recording)
  lib/*.test.ts         Vitest unit tests
functions/
  index.js              Callable Cloud Functions (Gemini, Veo, credits)
  moderation.js         Server-side moderation
firebase.json           Hosting / Functions / rules configuration
firestore.rules         Owner-only access; credits not client-writable
storage.rules           Legacy/unused (videos are stored on Cloudinary)
SETUP.md                Step-by-step real-mode setup for the project owner
```

## Scripts

```bash
npm run dev      # start the dev server (demo mode unless configured)
npm test         # run unit tests (moderation, credits, demo prompt builder)
npm run build    # type-check + production build into dist/
npm run preview  # preview the production build locally
```

## Notes on status

The application code is complete for both demo and real modes. Real AI
generation requires the project owner's own Firebase project, Gemini API key,
Google Cloud billing for Vertex AI/Veo, and a free Cloudinary account for
video storage — see SETUP.md. Veo is a paid
service with no general free tier, so check current pricing before enabling it.
