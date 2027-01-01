# Vid Gen Changelog

Version numbers follow semantic versioning (`MAJOR.MINOR.PATCH`):
- **MAJOR** — big/breaking changes
- **MINOR** — new features
- **PATCH** — bug fixes and small UI tweaks

The version lives in `package.json` (`"version"` field) and is shown in the
app footer automatically. On every update: bump the version in
`package.json`, add an entry here, then push.

## 1.2.0 — 2027-01-01
- Local emulator mode: when Veo cannot run because Google Cloud billing /
  Vertex AI is not enabled, video generation now shows a clearly labelled
  demo preview (processing, preview, download, library) instead of an
  error, and charges no credits. Deployed builds never fall back.

## 1.1.4 — 2027-01-01
- Dropdown options (model, aspect ratio, duration) now have a dark
  background with clear light text; native controls use the dark scheme.

## 1.1.3 — 2027-01-01
- Video credits are now charged only after Vertex AI accepts the job, so a
  billing/Vertex AI setup failure deducts nothing (no refund step needed).

## 1.1.2 — 2027-01-01
- Video generation checks Google Cloud credentials before charging credits,
  so a billing/Vertex AI setup failure deducts nothing.

## 1.1.1 — 2027-01-01
- Video generation now shows a clear message when Google Cloud billing /
  Vertex AI is not enabled yet, instead of a generic "internal" error.
  Credits are still refunded automatically.

## 1.1.0 — 2027-01-01
- Added local emulator mode (`VITE_USE_EMULATORS=true`): Auth, Firestore and
  Cloud Functions run on the laptop, real Gemini prompt generation and credit
  deduction work with no card/Blaze plan.
- Fixed `functions/.env` loading: `GOOGLE_CLOUD_PROJECT` is a Firebase
  reserved key, renamed to `VERTEX_PROJECT_ID` (runtime fallback kept).
- Updated Gemini model default to `gemini-3.5-flash-lite`
  (`gemini-2.5-flash` was retired on 2026-12-01).
- Sign-up form: generic first/last name placeholders.
- App version now shown in the footer, sourced from `package.json`.

## 1.0.0 — 2026-12-23
- First complete release: login/sign-up, dashboard, AI prompt generation
  (Gemini), AI video generation (Vertex AI Veo 3.1 Lite/Fast), processing,
  preview/download/share/regenerate/delete, library/history, 50 credits per
  user (prompt 1, video 5), content moderation, demo mode, and Cloudinary
  video storage.
