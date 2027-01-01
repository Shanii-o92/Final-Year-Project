import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { PromptItem, UserProfile, VideoItem, VideoModel } from './lib/types';
import { service, DEMO_MODE } from './lib/service';
import { APP_VERSION } from './version';
import { PROMPT_COST, VIDEO_COST } from './lib/credits';
import {
  Button, CreditsPill, DemoBadge, EmptyState, ErrorBox, Field, Logo, Spinner, Toasts,
} from './components/ui';
import type { Toast } from './components/ui';

type Route =
  | 'login' | 'signup' | 'dashboard' | 'prompt' | 'prompt-result'
  | 'video' | 'processing' | 'preview' | 'library' | 'profile';

const AUTH_ROUTES: Route[] = ['login', 'signup'];

function routeFromHash(): Route {
  const raw = window.location.hash.replace('#/', '').replace('#', '');
  const known: Route[] = ['login', 'signup', 'dashboard', 'prompt', 'prompt-result', 'video', 'processing', 'preview', 'library', 'profile'];
  return known.includes(raw as Route) ? (raw as Route) : 'dashboard';
}

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Invalid email or password.',
    'auth/user-not-found': 'No account found for this email.',
    'auth/wrong-password': 'Invalid email or password.',
    'auth/email-already-in-use': 'An account with this email already exists. Please sign in.',
    'auth/weak-password': 'Password is too weak. Use at least 6 characters.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
  };
  for (const [code, text] of Object.entries(map)) if (msg.includes(code)) return text;
  return msg.replace(/^FirebaseError:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\.?$/, '');
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [route, setRoute] = useState<Route>(routeFromHash());
  const [toasts, setToasts] = useState<Toast[]>([]);

  const [idea, setIdea] = useState('');
  const [generatedPrompt, setGeneratedPrompt] = useState('');
  const [variation, setVariation] = useState(0);
  const [videoPrompt, setVideoPrompt] = useState('');
  const [currentVideo, setCurrentVideo] = useState<VideoItem | null>(null);
  const [processing, setProcessing] = useState<{ percent: number; stage: string } | null>(null);

  const toastId = useRef(0);
  const notify = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const navigate = useCallback((r: Route) => {
    window.location.hash = `/${r}`;
    setRoute(r);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    service.currentUser()
      .then((u) => setUser(u))
      .catch(() => setUser(null))
      .finally(() => setBooting(false));
  }, []);

  useEffect(() => {
    if (booting) return;
    if (!user && !AUTH_ROUTES.includes(route)) navigate('login');
    if (user && AUTH_ROUTES.includes(route)) navigate('dashboard');
  }, [booting, user, route, navigate]);

  const refreshUser = useCallback(async () => {
    const u = await service.refreshUser().catch(() => null);
    if (u) setUser(u);
    return u;
  }, []);

  const runVideoGeneration = useCallback(
    async (options: { prompt: string; model: VideoModel; aspectRatio: '16:9' | '9:16'; durationSeconds: number }) => {
      setProcessing({ percent: 0, stage: 'Preparing…' });
      navigate('processing');
      try {
        const video = await service.generateVideo(options, (percent, stage) =>
          setProcessing({ percent, stage }),
        );
        setCurrentVideo(video);
        await refreshUser();
        notify('success', video.demo
          ? 'Demo preview ready — Veo billing is not enabled, so no credits were charged.'
          : 'Your video is ready.');
        navigate('preview');
      } catch (err) {
        await refreshUser();
        notify('error', friendlyError(err));
        navigate('video');
      } finally {
        setProcessing(null);
      }
    },
    [navigate, notify, refreshUser],
  );

  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <Logo />
        <Spinner />
        <p className="text-sm text-slate-400">Loading Vid Gen…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 py-5">
        <button onClick={() => navigate(user ? 'dashboard' : 'login')} aria-label="Vid Gen home">
          <Logo />
        </button>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {DEMO_MODE && <DemoBadge />}
          {user && (
            <>
              <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
                {(['dashboard', 'prompt', 'video', 'library', 'profile'] as Route[]).map((r) => (
                  <button
                    key={r}
                    onClick={() => navigate(r)}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium capitalize transition ${
                      route === r ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {r === 'prompt' ? 'Prompt' : r === 'video' ? 'Video' : r}
                  </button>
                ))}
              </nav>
              <CreditsPill credits={user.credits} />
              <button
                onClick={() => navigate('profile')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-600 font-bold text-white"
                aria-label={`Profile of ${user.firstName} ${user.lastName}`}
                title={`${user.firstName} ${user.lastName}`}
              >
                {(user.firstName[0] ?? 'U').toUpperCase()}
              </button>
            </>
          )}
        </div>
      </header>

      {user && !user.emailVerified && !DEMO_MODE && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          <span>Please verify your email address to secure your account.</span>
          <button
            className="font-semibold underline"
            onClick={async () => {
              try { await service.resendVerification(); notify('success', 'Verification email sent.'); }
              catch (e) { notify('error', friendlyError(e)); }
            }}
          >
            Resend verification email
          </button>
        </div>
      )}

      <main className="flex-1 pb-16">
        {!user && route === 'login' && (
          <LoginView
            onDone={(u) => { setUser(u); navigate('dashboard'); }}
            goSignup={() => navigate('signup')}
            notify={notify}
          />
        )}
        {!user && route === 'signup' && (
          <SignUpView
            onDone={(u) => { setUser(u); navigate('dashboard'); }}
            goLogin={() => navigate('login')}
            notify={notify}
          />
        )}

        {user && route === 'dashboard' && (
          <DashboardView
            user={user}
            navigate={navigate}
            openVideo={(v) => { setCurrentVideo(v); navigate('preview'); }}
            usePrompt={(p) => { setVideoPrompt(p); navigate('video'); }}
          />
        )}

        {user && route === 'prompt' && (
          <PromptGenerationView
            user={user}
            idea={idea}
            setIdea={setIdea}
            onGenerated={async (prompt) => {
              setGeneratedPrompt(prompt);
              setVariation(0);
              await refreshUser();
              navigate('prompt-result');
            }}
            notify={notify}
          />
        )}

        {user && route === 'prompt-result' && (
          <GeneratedPromptView
            idea={idea}
            prompt={generatedPrompt}
            credits={user.credits}
            onRegenerate={async () => {
              const next = variation + 1;
              const { prompt } = await service.generatePrompt(idea, next);
              setVariation(next);
              setGeneratedPrompt(prompt);
              await refreshUser();
            }}
            onSendToVideo={() => { setVideoPrompt(generatedPrompt); navigate('video'); }}
            onBack={() => navigate('prompt')}
            notify={notify}
          />
        )}

        {user && route === 'video' && (
          <VideoGenerationView
            user={user}
            prompt={videoPrompt}
            setPrompt={setVideoPrompt}
            onGenerate={runVideoGeneration}
          />
        )}

        {user && route === 'processing' && (
          <ProcessingView percent={processing?.percent ?? 0} stage={processing?.stage ?? 'Preparing…'} />
        )}

        {user && route === 'preview' && currentVideo && (
          <VideoPreviewView
            video={currentVideo}
            onRegenerate={() =>
              runVideoGeneration({
                prompt: currentVideo.prompt,
                model: currentVideo.model,
                aspectRatio: currentVideo.aspectRatio,
                durationSeconds: currentVideo.durationSeconds,
              })
            }
            onDelete={async () => {
              await service.deleteVideo(currentVideo.id);
              notify('success', 'Video deleted.');
              navigate('library');
            }}
            onNew={() => navigate('video')}
            notify={notify}
          />
        )}
        {user && route === 'preview' && !currentVideo && (
          <EmptyState title="No video selected" hint="Generate a video or pick one from your library.">
            <Button onClick={() => navigate('library')}>Open Library</Button>
          </EmptyState>
        )}

        {user && route === 'library' && (
          <LibraryView
            openVideo={(v) => { setCurrentVideo(v); navigate('preview'); }}
            usePrompt={(p) => { setVideoPrompt(p); navigate('video'); }}
            navigate={navigate}
            notify={notify}
          />
        )}

        {user && route === 'profile' && (
          <ProfileView
            user={user}
            onUpdated={setUser}
            onSignedOut={() => { setUser(null); navigate('login'); }}
            notify={notify}
          />
        )}
      </main>

      <footer className="border-t border-white/10 py-5 text-center text-xs text-slate-500">
        Vid Gen v{APP_VERSION} — AI-Based Video Generator · Final Year Project by Muhammad Arslan Rehmani
        {DEMO_MODE && ' · Demo mode: AI output is simulated locally, no data leaves your browser.'}
      </footer>

      <Toasts toasts={toasts} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Auth views                                                          */
/* ------------------------------------------------------------------ */

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto mt-6 w-full max-w-md">
      <div className="mb-6 text-center">
        <h1 className="text-3xl font-extrabold">{title}</h1>
        <p className="mt-2 text-sm text-slate-400">{subtitle}</p>
        {DEMO_MODE && (
          <p className="mx-auto mt-4 max-w-sm rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2.5 text-xs text-amber-200">
            Demo mode is on: create any account — it is stored only in this browser.
            Add your Firebase config (see SETUP.md) for real accounts.
          </p>
        )}
      </div>
      <div className="card p-6 sm:p-8">{children}</div>
    </div>
  );
}

function LoginView({ onDone, goSignup, notify }: {
  onDone: (u: UserProfile) => void;
  goSignup: () => void;
  notify: (k: Toast['kind'], t: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (resetMode) {
        await service.resetPassword(email);
        notify('success', DEMO_MODE
          ? 'Demo mode cannot send emails. Sign up again or use your existing password.'
          : 'Password reset email sent. Check your inbox.');
        setResetMode(false);
      } else {
        const u = await service.signIn(email, password);
        notify('success', `Welcome back, ${u.firstName}!`);
        onDone(u);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={resetMode ? 'Reset password' : 'Welcome back'}
      subtitle={resetMode ? 'Enter your email and we will send a reset link.' : 'Sign in to continue creating videos with Vid Gen.'}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        {error && <ErrorBox message={error} />}
        <Field label="Email" type="email" autoComplete="email" required
          value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        {!resetMode && (
          <Field label="Password" type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" />
        )}
        <Button type="submit" loading={busy} className="w-full">
          {resetMode ? 'Send reset link' : 'Sign in'}
        </Button>
        <div className="flex items-center justify-between text-sm">
          <button type="button" className="text-violet-300 hover:underline" onClick={() => setResetMode(!resetMode)}>
            {resetMode ? 'Back to sign in' : 'Forgot password?'}
          </button>
          <button type="button" className="text-violet-300 hover:underline" onClick={goSignup}>
            Create account
          </button>
        </div>
      </form>
    </AuthShell>
  );
}

function SignUpView({ onDone, goLogin, notify }: {
  onDone: (u: UserProfile) => void;
  goLogin: () => void;
  notify: (k: Toast['kind'], t: string) => void;
}) {
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', dateOfBirth: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (new Date(form.dateOfBirth) >= new Date()) { setError('Date of birth must be in the past.'); return; }
    setBusy(true);
    try {
      const u = await service.signUp(form);
      notify('success', DEMO_MODE
        ? 'Demo account created. You have 50 credits.'
        : 'Account created. Please verify your email. You have 50 credits.');
      onDone(u);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Create your account" subtitle="Start with 50 free credits for prompt and video generation.">
      <form onSubmit={submit} className="flex flex-col gap-4">
        {error && <ErrorBox message={error} />}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="First name" autoComplete="given-name" required value={form.firstName} onChange={set('firstName')} placeholder="Enter your first name" />
          <Field label="Last name" autoComplete="family-name" required value={form.lastName} onChange={set('lastName')} placeholder="Enter your last name" />
        </div>
        <Field label="Email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} placeholder="you@example.com" />
        <Field label="Password" type="password" autoComplete="new-password" required value={form.password} onChange={set('password')} placeholder="At least 6 characters" />
        <Field label="Date of birth" type="date" autoComplete="bday" required value={form.dateOfBirth} onChange={set('dateOfBirth')} />
        <Button type="submit" loading={busy} className="w-full">Create account</Button>
        <p className="text-center text-sm text-slate-400">
          Already have an account?{' '}
          <button type="button" className="text-violet-300 hover:underline" onClick={goLogin}>Sign in</button>
        </p>
      </form>
    </AuthShell>
  );
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

function DashboardView({ user, navigate, openVideo, usePrompt }: {
  user: UserProfile;
  navigate: (r: Route) => void;
  openVideo: (v: VideoItem) => void;
  usePrompt: (p: string) => void;
}) {
  const [videos, setVideos] = useState<VideoItem[] | null>(null);
  const [prompts, setPrompts] = useState<PromptItem[] | null>(null);

  useEffect(() => {
    service.listVideos().then((v) => setVideos(v.slice(0, 3))).catch(() => setVideos([]));
    service.listPrompts().then((p) => setPrompts(p.slice(0, 3))).catch(() => setPrompts([]));
  }, []);

  return (
    <div className="flex flex-col gap-8">
      <section className="pt-4 text-center sm:pt-10">
        <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">
          Turn an idea into a <span className="gradient-text">video</span>, {user.firstName}.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-slate-400">
          Vid Gen first writes a detailed AI prompt from your basic idea — scene, subject, dialogue,
          music, camera, lighting and style — then generates the video from it.
          Or skip straight to video generation with your own prompt.
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <CreditsPill credits={user.credits} />
          <span className="text-sm text-slate-400">Prompt = {PROMPT_COST} credit · Video = {VIDEO_COST} credits</span>
        </div>
      </section>

      <section className="grid gap-5 md:grid-cols-2" aria-label="Create">
        <button
          onClick={() => navigate('prompt')}
          className="card group p-7 text-left transition hover:border-violet-400/50 hover:bg-panel2"
        >
          <div className="text-4xl" aria-hidden>✨</div>
          <h2 className="mt-4 text-2xl font-bold">Prompt Generation</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Workflow A — Describe a basic idea and AI expands it into a detailed, ready-to-use
            video prompt. Review it, copy it, save it, regenerate it, or send it to video generation.
          </p>
          <span className="mt-5 inline-block font-semibold text-violet-300 group-hover:underline">
            Generate a prompt · {PROMPT_COST} credit →
          </span>
        </button>
        <button
          onClick={() => navigate('video')}
          className="card group p-7 text-left transition hover:border-pink-400/50 hover:bg-panel2"
        >
          <div className="text-4xl" aria-hidden>🎥</div>
          <h2 className="mt-4 text-2xl font-bold">Video Generation</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Workflow B — Paste your own prompt (or a generated one) and create a video with
            Veo 3.1. Preview, download, share, regenerate or delete it from your library.
          </p>
          <span className="mt-5 inline-block font-semibold text-pink-300 group-hover:underline">
            Generate a video · {VIDEO_COST} credits →
          </span>
        </button>
      </section>

      <section aria-label="Recent activity" className="grid gap-5 md:grid-cols-2">
        <div className="card p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-bold">Recent videos</h3>
            <button className="text-sm text-violet-300 hover:underline" onClick={() => navigate('library')}>View library</button>
          </div>
          {videos === null && <p className="flex items-center gap-2 text-sm text-slate-400"><Spinner /> Loading…</p>}
          {videos?.length === 0 && <p className="text-sm text-slate-400">No videos yet. Generate your first one above.</p>}
          <ul className="flex flex-col gap-3">
            {videos?.map((v) => (
              <li key={v.id}>
                <button onClick={() => openVideo(v)} className="w-full rounded-xl bg-white/5 px-4 py-3 text-left transition hover:bg-white/10">
                  <span className="line-clamp-1 text-sm font-medium">{v.prompt}</span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {new Date(v.createdAt).toLocaleString()} · {v.aspectRatio} · {v.demo ? 'Demo preview' : `Veo 3.1 ${v.model}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-bold">Saved prompts</h3>
            <button className="text-sm text-violet-300 hover:underline" onClick={() => navigate('library')}>View library</button>
          </div>
          {prompts === null && <p className="flex items-center gap-2 text-sm text-slate-400"><Spinner /> Loading…</p>}
          {prompts?.length === 0 && <p className="text-sm text-slate-400">No saved prompts yet.</p>}
          <ul className="flex flex-col gap-3">
            {prompts?.map((p) => (
              <li key={p.id}>
                <button onClick={() => usePrompt(p.prompt)} className="w-full rounded-xl bg-white/5 px-4 py-3 text-left transition hover:bg-white/10">
                  <span className="line-clamp-1 text-sm font-medium">{p.idea}</span>
                  <span className="mt-1 block text-xs text-slate-500">{new Date(p.createdAt).toLocaleString()} · tap to use for video</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Prompt generation                                                   */
/* ------------------------------------------------------------------ */

function PromptGenerationView({ user, idea, setIdea, onGenerated, notify }: {
  user: UserProfile;
  idea: string;
  setIdea: (v: string) => void;
  onGenerated: (prompt: string) => Promise<void>;
  notify: (k: Toast['kind'], t: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { prompt } = await service.generatePrompt(idea, 0);
      notify('success', `Detailed prompt generated. ${PROMPT_COST} credit used.`);
      await onGenerated(prompt);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const examples = [
    'A young chef cooking street food in old Lahore at sunset',
    'A robot learning to dance in a neon city',
    'A cricketer hitting the winning six in a packed stadium',
  ];

  return (
    <div className="mx-auto w-full max-w-3xl">
      <h1 className="text-3xl font-extrabold">✨ Prompt Generation</h1>
      <p className="mt-2 text-slate-400">
        Describe your basic idea. {DEMO_MODE ? 'In demo mode a detailed prompt is built locally.' : 'Gemini AI'} will
        expand it into a detailed prompt covering scene, subject, setting, action, dialogue,
        music &amp; sound, camera, lighting and style.
      </p>
      <form onSubmit={submit} className="card mt-6 flex flex-col gap-4 p-6 sm:p-8">
        {error && <ErrorBox message={error} />}
        <div>
          <label htmlFor="idea" className="mb-1.5 block text-sm font-medium text-slate-300">Your idea</label>
          <textarea
            id="idea"
            className="input min-h-32 resize-y"
            required
            maxLength={500}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            placeholder="e.g. A cat astronaut exploring a colourful planet…"
          />
          <p className="mt-1 text-right text-xs text-slate-500">{idea.length}/500</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {examples.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setIdea(ex)}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 transition hover:bg-white/10"
            >
              {ex}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-slate-400">Cost: {PROMPT_COST} credit · Balance: {user.credits}</span>
          <Button type="submit" loading={busy} disabled={!idea.trim() || user.credits < PROMPT_COST}>
            {busy ? 'Generating prompt…' : 'Generate detailed prompt'}
          </Button>
        </div>
        {user.credits < PROMPT_COST && <ErrorBox message="You do not have enough credits for prompt generation." />}
      </form>
    </div>
  );
}

function GeneratedPromptView({ idea, prompt, credits, onRegenerate, onSendToVideo, onBack, notify }: {
  idea: string;
  prompt: string;
  credits: number;
  onRegenerate: () => Promise<void>;
  onSendToVideo: () => void;
  onBack: () => void;
  notify: (k: Toast['kind'], t: string) => void;
}) {
  const [busy, setBusy] = useState<'regen' | 'save' | null>(null);
  const [saved, setSaved] = useState(false);

  if (!prompt) {
    return (
      <EmptyState title="No prompt yet" hint="Generate a prompt from your idea first.">
        <Button onClick={onBack}>Go to Prompt Generation</Button>
      </EmptyState>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      notify('success', 'Prompt copied to clipboard.');
    } catch {
      notify('error', 'Copy failed. Select the text and copy it manually.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <h1 className="text-3xl font-extrabold">Your detailed prompt</h1>
      <p className="mt-2 text-slate-400">From your idea: <span className="text-slate-200">“{idea}”</span></p>

      <div className="card mt-6 p-6 sm:p-8">
        <h2 className="sr-only">Generated prompt</h2>
        <pre className="whitespace-pre-wrap font-sans text-[15px] leading-relaxed text-slate-100">{prompt}</pre>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <Button onClick={onSendToVideo}>🎥 Send to Video Generation</Button>
        <Button variant="ghost" onClick={copy}>Copy prompt</Button>
        <Button
          variant="ghost"
          loading={busy === 'save'}
          disabled={saved}
          onClick={async () => {
            setBusy('save');
            try {
              await service.savePrompt(idea, prompt);
              setSaved(true);
              notify('success', 'Prompt saved to your library.');
            } catch (e) { notify('error', friendlyError(e)); }
            finally { setBusy(null); }
          }}
        >
          {saved ? '✓ Saved' : 'Save prompt'}
        </Button>
        <Button
          variant="ghost"
          loading={busy === 'regen'}
          disabled={credits < PROMPT_COST}
          onClick={async () => {
            setBusy('regen');
            setSaved(false);
            try {
              await onRegenerate();
              notify('success', `New variation generated. ${PROMPT_COST} credit used.`);
            } catch (e) { notify('error', friendlyError(e)); }
            finally { setBusy(null); }
          }}
        >
          ↻ Regenerate ({PROMPT_COST} credit)
        </Button>
        <Button variant="ghost" onClick={onBack}>← New idea</Button>
      </div>
      <p className="mt-4 text-sm text-slate-500">Balance: {credits} credits. Prompt editing is planned for a future version.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Video generation / processing / preview                             */
/* ------------------------------------------------------------------ */

function VideoGenerationView({ user, prompt, setPrompt, onGenerate }: {
  user: UserProfile;
  prompt: string;
  setPrompt: (v: string) => void;
  onGenerate: (o: { prompt: string; model: VideoModel; aspectRatio: '16:9' | '9:16'; durationSeconds: number }) => Promise<void>;
}) {
  const [model, setModel] = useState<VideoModel>('lite');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [duration, setDuration] = useState(8);
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (prompt.trim().length < 10) { setError('Please write a more detailed prompt (at least 10 characters).'); return; }
    void onGenerate({ prompt: prompt.trim(), model, aspectRatio, durationSeconds: duration });
  };

  const selectClass = 'input appearance-none';

  return (
    <div className="mx-auto w-full max-w-3xl">
      <h1 className="text-3xl font-extrabold">🎥 Video Generation</h1>
      <p className="mt-2 text-slate-400">
        Use a generated prompt or write your own.{' '}
        {DEMO_MODE
          ? 'In demo mode a labelled demo preview is simulated locally — no real AI video is generated.'
          : 'Videos are generated with Veo 3.1 through Google Cloud Vertex AI.'}
      </p>
      <form onSubmit={submit} className="card mt-6 flex flex-col gap-5 p-6 sm:p-8">
        {error && <ErrorBox message={error} />}
        <div>
          <label htmlFor="video-prompt" className="mb-1.5 block text-sm font-medium text-slate-300">Video prompt</label>
          <textarea
            id="video-prompt"
            className="input min-h-40 resize-y"
            required
            maxLength={2000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the scene, subject, action, dialogue, music, camera, lighting and style…"
          />
          <p className="mt-1 text-right text-xs text-slate-500">{prompt.length}/2000</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="model" className="mb-1.5 block text-sm font-medium text-slate-300">Model</label>
            <select id="model" className={selectClass} value={model} onChange={(e) => setModel(e.target.value as VideoModel)}>
              <option value="lite">Veo 3.1 Lite (default, cheaper)</option>
              <option value="fast">Veo 3.1 Fast (optional)</option>
            </select>
          </div>
          <div>
            <label htmlFor="aspect" className="mb-1.5 block text-sm font-medium text-slate-300">Aspect ratio</label>
            <select id="aspect" className={selectClass} value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16')}>
              <option value="16:9">16:9 Widescreen</option>
              <option value="9:16">9:16 Vertical</option>
            </select>
          </div>
          <div>
            <label htmlFor="duration" className="mb-1.5 block text-sm font-medium text-slate-300">Duration</label>
            <select id="duration" className={selectClass} value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              <option value={4}>4 seconds</option>
              <option value={6}>6 seconds</option>
              <option value={8}>8 seconds</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-slate-400">
            Cost: {VIDEO_COST} credits · Balance: {user.credits}
            <span className="block text-xs text-slate-500">Credits are refunded if generation fails or the request is blocked.</span>
          </span>
          <Button type="submit" disabled={!prompt.trim() || user.credits < VIDEO_COST}>
            Generate video
          </Button>
        </div>
        {user.credits < VIDEO_COST && <ErrorBox message="You do not have enough credits for video generation." />}
      </form>
    </div>
  );
}

function ProcessingView({ percent, stage }: { percent: number; stage: string }) {
  return (
    <div className="mx-auto mt-10 w-full max-w-xl text-center">
      <div className="card p-8 sm:p-10">
        <div className="text-6xl pulse-soft" aria-hidden>🎬</div>
        <h1 className="mt-5 text-2xl font-extrabold">Generating your video…</h1>
        <p className="mt-2 text-sm text-slate-400" aria-live="polite">{stage}</p>
        <div
          className="mt-7 h-3 overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Video generation progress"
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${percent}%`, backgroundImage: 'linear-gradient(90deg,#7c3aed,#db2777)' }}
          />
        </div>
        <p className="mt-3 font-semibold">{percent}%</p>
        <p className="mt-4 text-xs text-slate-500">
          Please keep this tab open. {DEMO_MODE ? 'Demo rendering takes a few seconds.' : 'Real Veo generation can take a few minutes.'}
        </p>
      </div>
    </div>
  );
}

function VideoPreviewView({ video, onRegenerate, onDelete, onNew, notify }: {
  video: VideoItem;
  onRegenerate: () => Promise<void>;
  onDelete: () => Promise<void>;
  onNew: () => void;
  notify: (k: Toast['kind'], t: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const isWebm = video.videoUrl?.includes('video/webm');
  const ext = isWebm ? 'webm' : 'mp4';

  const share = async () => {
    const shareData: ShareData = { title: 'Vid Gen video', text: `Generated with Vid Gen: ${video.prompt.slice(0, 140)}` };
    if (video.videoUrl?.startsWith('http')) shareData.url = video.videoUrl;
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(shareData.url ? `${shareData.text} ${shareData.url}` : `${shareData.text}`);
        notify('success', 'Share text copied. Download the video to share the file itself.');
      }
    } catch { /* user cancelled share sheet */ }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-extrabold">Your video</h1>
        {video.demo && (
          <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
            Demo preview — not real AI generation
          </span>
        )}
      </div>

      <div className="card mt-6 overflow-hidden p-3">
        {video.videoUrl ? (
          <video
            src={video.videoUrl}
            poster={video.thumbnailUrl}
            controls
            autoPlay
            loop
            playsInline
            className={`mx-auto w-full rounded-xl bg-black ${video.aspectRatio === '9:16' ? 'max-w-sm' : ''}`}
            aria-label="Generated video preview"
          />
        ) : (
          <p className="p-8 text-center text-slate-400">Video file is not available yet. Check the Library shortly.</p>
        )}
      </div>

      <div className="card mt-5 p-5">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-400">Prompt</h2>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">{video.prompt}</p>
        <p className="mt-3 text-xs text-slate-500">
          {new Date(video.createdAt).toLocaleString()} · {video.aspectRatio} · {video.durationSeconds}s ·{' '}
          {video.demo ? 'Demo simulation' : `Veo 3.1 ${video.model === 'lite' ? 'Lite' : 'Fast'}`}
        </p>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        {video.videoUrl && (
          <a
            href={video.videoUrl}
            download={`vidgen-video.${ext}`}
            className="gradient-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 font-semibold text-white shadow-lg shadow-fuchsia-900/30"
          >
            ⬇ Download
          </a>
        )}
        <Button variant="ghost" onClick={share}>Share</Button>
        <Button variant="ghost" onClick={() => void onRegenerate()}>↻ Regenerate ({VIDEO_COST} credits)</Button>
        <Button variant="ghost" onClick={onNew}>New video</Button>
        <Button
          variant="danger"
          loading={busy}
          onClick={async () => {
            if (!window.confirm('Delete this video permanently?')) return;
            setBusy(true);
            try { await onDelete(); }
            catch (e) { notify('error', friendlyError(e)); setBusy(false); }
          }}
        >
          Delete
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Library                                                             */
/* ------------------------------------------------------------------ */

function LibraryView({ openVideo, usePrompt, navigate, notify }: {
  openVideo: (v: VideoItem) => void;
  usePrompt: (p: string) => void;
  navigate: (r: Route) => void;
  notify: (k: Toast['kind'], t: string) => void;
}) {
  const [tab, setTab] = useState<'videos' | 'prompts'>('videos');
  const [videos, setVideos] = useState<VideoItem[] | null>(null);
  const [prompts, setPrompts] = useState<PromptItem[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [v, p] = await Promise.all([service.listVideos(), service.listPrompts()]);
      setVideos(v);
      setPrompts(p);
    } catch (e) {
      setError(friendlyError(e));
      setVideos([]);
      setPrompts([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div>
      <h1 className="text-3xl font-extrabold">Library</h1>
      <p className="mt-2 text-slate-400">Your generated videos and saved prompts.</p>

      <div className="mt-6 inline-flex rounded-xl border border-white/10 bg-white/5 p-1" role="tablist" aria-label="Library sections">
        {(['videos', 'prompts'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-5 py-2 font-semibold capitalize transition ${tab === t ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {error && <div className="mt-5"><ErrorBox message={error} /></div>}

      {tab === 'videos' && (
        <div className="mt-6">
          {videos === null && <p className="flex items-center gap-2 text-slate-400"><Spinner /> Loading videos…</p>}
          {videos?.length === 0 && (
            <EmptyState title="No videos yet" hint="Generate your first video from an idea or your own prompt.">
              <Button onClick={() => navigate('video')}>Generate a video</Button>
            </EmptyState>
          )}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {videos?.map((v) => (
              <article key={v.id} className="card overflow-hidden">
                {v.thumbnailUrl ? (
                  <img src={v.thumbnailUrl} alt="Video thumbnail" loading="lazy" className="aspect-video w-full bg-black object-cover" />
                ) : v.videoUrl ? (
                  <video src={v.videoUrl} muted playsInline preload="metadata" className="aspect-video w-full bg-black object-cover" aria-label="Video thumbnail" />
                ) : (
                  <div className="flex aspect-video items-center justify-center bg-black/60 text-slate-500">Processing…</div>
                )}
                <div className="p-4">
                  <p className="line-clamp-2 text-sm font-medium">{v.prompt}</p>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {new Date(v.createdAt).toLocaleString()} · {v.aspectRatio} · {v.demo ? 'Demo preview' : `Veo 3.1 ${v.model}`}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button className="px-4 py-1.5 text-sm" onClick={() => openVideo(v)}>Preview</Button>
                    <Button
                      variant="danger"
                      className="px-4 py-1.5 text-sm"
                      onClick={async () => {
                        if (!window.confirm('Delete this video permanently?')) return;
                        try {
                          await service.deleteVideo(v.id);
                          notify('success', 'Video deleted.');
                          await load();
                        } catch (e) { notify('error', friendlyError(e)); }
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {tab === 'prompts' && (
        <div className="mt-6 flex flex-col gap-4">
          {prompts === null && <p className="flex items-center gap-2 text-slate-400"><Spinner /> Loading prompts…</p>}
          {prompts?.length === 0 && (
            <EmptyState title="No saved prompts yet" hint="Generate a detailed prompt from an idea and save it here.">
              <Button onClick={() => navigate('prompt')}>Generate a prompt</Button>
            </EmptyState>
          )}
          {prompts?.map((p) => (
            <article key={p.id} className="card p-5">
              <h3 className="font-bold">{p.idea}</h3>
              <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-slate-400">{p.prompt}</p>
              <p className="mt-2 text-xs text-slate-500">{new Date(p.createdAt).toLocaleString()}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button className="px-4 py-1.5 text-sm" onClick={() => usePrompt(p.prompt)}>Use for video</Button>
                <Button
                  variant="ghost"
                  className="px-4 py-1.5 text-sm"
                  onClick={async () => {
                    try { await navigator.clipboard.writeText(p.prompt); notify('success', 'Prompt copied.'); }
                    catch { notify('error', 'Copy failed.'); }
                  }}
                >
                  Copy
                </Button>
                <Button
                  variant="danger"
                  className="px-4 py-1.5 text-sm"
                  onClick={async () => {
                    if (!window.confirm('Delete this saved prompt?')) return;
                    try {
                      await service.deletePrompt(p.id);
                      notify('success', 'Prompt deleted.');
                      await load();
                    } catch (e) { notify('error', friendlyError(e)); }
                  }}
                >
                  Delete
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */

function ProfileView({ user, onUpdated, onSignedOut, notify }: {
  user: UserProfile;
  onUpdated: (u: UserProfile) => void;
  onSignedOut: () => void;
  notify: (k: Toast['kind'], t: string) => void;
}) {
  const [form, setForm] = useState({
    firstName: user.firstName,
    lastName: user.lastName,
    dateOfBirth: user.dateOfBirth,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const updated = await service.updateProfile(form);
      onUpdated(updated);
      notify('success', 'Profile updated.');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="text-3xl font-extrabold">Profile</h1>
      <div className="card mt-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-violet-600 text-2xl font-bold text-white" aria-hidden>
            {(user.firstName[0] ?? 'U').toUpperCase()}
          </span>
          <div>
            <p className="text-xl font-bold">{user.firstName} {user.lastName}</p>
            <p className="text-sm text-slate-400">
              {user.email} · {user.emailVerified ? '✓ Email verified' : 'Email not verified'}
              {DEMO_MODE && ' (demo account)'}
            </p>
          </div>
          <span className="ml-auto"><CreditsPill credits={user.credits} /></span>
        </div>

        <form onSubmit={save} className="mt-7 flex flex-col gap-4">
          {error && <ErrorBox message={error} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" required value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            <Field label="Last name" required value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
          </div>
          <Field label="Email (cannot be changed here)" type="email" value={user.email} readOnly disabled />
          <Field label="Date of birth" type="date" required value={form.dateOfBirth}
            onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={busy}>Save changes</Button>
            {!user.emailVerified && !DEMO_MODE && (
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  try { await service.resendVerification(); notify('success', 'Verification email sent.'); }
                  catch (e) { notify('error', friendlyError(e)); }
                }}
              >
                Resend verification email
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={async () => {
                try {
                  await service.resetPassword(user.email);
                  notify('success', DEMO_MODE ? 'Demo mode cannot send reset emails.' : 'Password reset email sent.');
                } catch (e) { notify('error', friendlyError(e)); }
              }}
            >
              Reset password
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={async () => {
                await service.signOut();
                notify('info', 'Signed out.');
                onSignedOut();
              }}
            >
              Sign out
            </Button>
          </div>
        </form>
      </div>
      <p className="mt-4 text-sm text-slate-500">
        Credits: every account starts with 50. Prompt generation costs {PROMPT_COST} credit and
        video generation costs {VIDEO_COST} credits, refunded automatically if generation fails.
      </p>
    </div>
  );
}
