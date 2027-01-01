import type { PromptItem, UserProfile, VideoItem, VideoOptions } from './types';
import { moderateText } from './moderation';
import { STARTING_CREDITS, PROMPT_COST, VIDEO_COST, deductCredits, refundCredits } from './credits';
import { buildDemoPrompt } from './demoPrompt';
import { generateDemoVideo } from './demoVideo';

export interface SignUpInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  dateOfBirth: string;
}

export interface VidGenService {
  mode: 'demo' | 'firebase';
  currentUser(): Promise<UserProfile | null>;
  refreshUser(): Promise<UserProfile | null>;
  signUp(input: SignUpInput): Promise<UserProfile>;
  signIn(email: string, password: string): Promise<UserProfile>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  resendVerification(): Promise<void>;
  updateProfile(patch: Partial<Pick<UserProfile, 'firstName' | 'lastName' | 'dateOfBirth'>>): Promise<UserProfile>;
  generatePrompt(idea: string, variation: number): Promise<{ prompt: string; credits: number }>;
  savePrompt(idea: string, prompt: string): Promise<PromptItem>;
  listPrompts(): Promise<PromptItem[]>;
  deletePrompt(id: string): Promise<void>;
  generateVideo(options: VideoOptions, onProgress: (percent: number, stage: string) => void): Promise<VideoItem>;
  listVideos(): Promise<VideoItem[]>;
  deleteVideo(id: string): Promise<void>;
}

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* Demo mode: everything local, zero accounts/keys.                    */
/* ------------------------------------------------------------------ */

interface DemoUser extends UserProfile { passwordHash: string; }

const LS = {
  users: 'vidgen.demo.users',
  session: 'vidgen.demo.session',
  prompts: 'vidgen.demo.prompts',
  videos: 'vidgen.demo.videos',
  emulatorVideos: 'vidgen.emulator.demoVideos',
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full: keep session usable */ }
}

async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(`vidgen-demo:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

class DemoService implements VidGenService {
  mode = 'demo' as const;

  private users(): DemoUser[] { return read<DemoUser[]>(LS.users, []); }
  private saveUsers(users: DemoUser[]) { write(LS.users, users); }
  private sessionUser(): DemoUser | null {
    const email = read<string | null>(LS.session, null);
    return this.users().find((u) => u.email === email) ?? null;
  }
  private requireUser(): DemoUser {
    const user = this.sessionUser();
    if (!user) throw new Error('You are not signed in.');
    return user;
  }
  private updateUser(id: string, patch: Partial<DemoUser>): DemoUser {
    const users = this.users();
    const idx = users.findIndex((u) => u.id === id);
    if (idx < 0) throw new Error('User not found.');
    users[idx] = { ...users[idx], ...patch };
    this.saveUsers(users);
    return users[idx];
  }
  private publicUser(u: DemoUser): UserProfile {
    const { passwordHash: _ignored, ...rest } = u;
    return rest;
  }

  async currentUser() { const u = this.sessionUser(); return u ? this.publicUser(u) : null; }
  async refreshUser() { return this.currentUser(); }

  async signUp(input: SignUpInput): Promise<UserProfile> {
    const email = input.email.trim().toLowerCase();
    if (this.users().some((u) => u.email === email)) {
      throw new Error('An account with this email already exists. Please sign in.');
    }
    const user: DemoUser = {
      id: uid(),
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email,
      dateOfBirth: input.dateOfBirth,
      credits: STARTING_CREDITS,
      emailVerified: true, // demo mode has no real email to verify
      createdAt: Date.now(),
      passwordHash: await hashPassword(input.password),
    };
    this.saveUsers([...this.users(), user]);
    write(LS.session, email);
    return this.publicUser(user);
  }

  async signIn(email: string, password: string): Promise<UserProfile> {
    const normalized = email.trim().toLowerCase();
    const user = this.users().find((u) => u.email === normalized);
    if (!user || user.passwordHash !== (await hashPassword(password))) {
      throw new Error('Invalid email or password.');
    }
    write(LS.session, normalized);
    return this.publicUser(user);
  }

  async signOut() { write(LS.session, null); }

  async resetPassword(email: string) {
    if (!this.users().some((u) => u.email === email.trim().toLowerCase())) {
      throw new Error('No demo account found for this email. (Demo mode cannot send real reset emails.)');
    }
    // Demo mode: no email is sent; the UI explains this.
  }

  async resendVerification() { /* demo accounts are pre-verified */ }

  async updateProfile(patch: Partial<Pick<UserProfile, 'firstName' | 'lastName' | 'dateOfBirth'>>) {
    const user = this.requireUser();
    return this.publicUser(this.updateUser(user.id, patch));
  }

  async generatePrompt(idea: string, variation: number) {
    const user = this.requireUser();
    const check = moderateText(idea);
    if (!check.allowed) throw new Error(check.reason);
    const credits = deductCredits(user.credits, PROMPT_COST);
    await sleep(900); // simulate AI latency
    this.updateUser(user.id, { credits });
    return { prompt: buildDemoPrompt(idea, variation), credits };
  }

  async savePrompt(idea: string, prompt: string): Promise<PromptItem> {
    const user = this.requireUser();
    const item: PromptItem = { id: uid(), ownerId: user.id, idea, prompt, createdAt: Date.now() };
    write(LS.prompts, [item, ...read<PromptItem[]>(LS.prompts, [])]);
    return item;
  }

  async listPrompts() {
    const user = this.requireUser();
    return read<PromptItem[]>(LS.prompts, []).filter((p) => p.ownerId === user.id);
  }

  async deletePrompt(id: string) {
    write(LS.prompts, read<PromptItem[]>(LS.prompts, []).filter((p) => p.id !== id));
  }

  async generateVideo(options: VideoOptions, onProgress: (percent: number, stage: string) => void): Promise<VideoItem> {
    const user = this.requireUser();
    const check = moderateText(options.prompt);
    if (!check.allowed) throw new Error(check.reason); // blocked: no credits spent
    const creditsAfter = deductCredits(user.credits, VIDEO_COST); // reserve
    this.updateUser(user.id, { credits: creditsAfter });
    try {
      onProgress(5, 'Sending prompt to the video model (demo simulation)…');
      const videoUrl = await generateDemoVideo(options.prompt, options.aspectRatio, (p) => {
        onProgress(Math.max(5, p), p < 60 ? 'Generating frames (demo simulation)…' : 'Rendering demo preview…');
      });
      const item: VideoItem = {
        id: uid(), ownerId: user.id, prompt: options.prompt, model: options.model,
        aspectRatio: options.aspectRatio, durationSeconds: options.durationSeconds,
        status: 'completed', demo: true, videoUrl, createdAt: Date.now(),
      };
      write(LS.videos, [item, ...read<VideoItem[]>(LS.videos, [])]);
      onProgress(100, 'Done');
      return item;
    } catch (err) {
      const fresh = this.requireUser();
      this.updateUser(user.id, { credits: refundCredits(fresh.credits, VIDEO_COST) });
      throw err instanceof Error ? err : new Error('Demo video generation failed. Your credits were refunded.');
    }
  }

  async listVideos() {
    const user = this.requireUser();
    return read<VideoItem[]>(LS.videos, []).filter((v) => v.ownerId === user.id);
  }

  async deleteVideo(id: string) {
    write(LS.videos, read<VideoItem[]>(LS.videos, []).filter((v) => v.id !== id));
  }
}

/* ------------------------------------------------------------------ */
/* Real mode: Firebase Auth + Firestore + callable Cloud Functions.    */
/* ------------------------------------------------------------------ */

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

class FirebaseService implements VidGenService {
  mode = 'firebase' as const;
  private ready: Promise<{
    auth: import('firebase/auth').Auth;
    db: import('firebase/firestore').Firestore;
    functions: import('firebase/functions').Functions;
  }> | null = null;

  private init() {
    if (!this.ready) {
      this.ready = (async () => {
        const { initializeApp } = await import('firebase/app');
        const { getAuth, connectAuthEmulator } = await import('firebase/auth');
        const { getFirestore, connectFirestoreEmulator } = await import('firebase/firestore');
        const { getFunctions, connectFunctionsEmulator } = await import('firebase/functions');
        const app = initializeApp(firebaseConfig);
        const auth = getAuth(app);
        const db = getFirestore(app);
        const functions = getFunctions(app);
        // Local no-card testing: set VITE_USE_EMULATORS=true in .env.local and
        // run `firebase emulators:start --only auth,firestore,functions`.
        // Auth/Firestore data then stays on this laptop; the Cloud Functions
        // still call the real Gemini API using functions/.env. Never enable
        // this in a deployed build.
        if (import.meta.env.VITE_USE_EMULATORS === 'true') {
          connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
          connectFirestoreEmulator(db, '127.0.0.1', 8080);
          connectFunctionsEmulator(functions, '127.0.0.1', 5001);
        }
        return { auth, db, functions };
      })();
    }
    return this.ready;
  }

  private async call<T>(name: string, data: unknown): Promise<T> {
    const { functions } = await this.init();
    const { httpsCallable } = await import('firebase/functions');
    const fn = httpsCallable(functions, name);
    const result = await fn(data);
    return result.data as T;
  }

  private async profileFromDoc(): Promise<UserProfile | null> {
    const { auth, db } = await this.init();
    const user = auth.currentUser;
    if (!user) return null;
    const { doc, getDoc } = await import('firebase/firestore');
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: user.uid,
      firstName: d.firstName ?? '',
      lastName: d.lastName ?? '',
      email: d.email ?? user.email ?? '',
      dateOfBirth: d.dateOfBirth ?? '',
      credits: d.credits ?? 0,
      emailVerified: user.emailVerified,
      createdAt: d.createdAt ?? Date.now(),
    };
  }

  async currentUser(): Promise<UserProfile | null> {
    const { auth } = await this.init();
    if (!auth.currentUser) {
      // Wait briefly for Firebase to restore a persisted session.
      const { onAuthStateChanged } = await import('firebase/auth');
      await new Promise<void>((resolve) => {
        const unsub = onAuthStateChanged(auth, () => { unsub(); resolve(); });
        setTimeout(resolve, 3000);
      });
    }
    return this.profileFromDoc();
  }

  async refreshUser() { return this.profileFromDoc(); }

  async signUp(input: SignUpInput): Promise<UserProfile> {
    const { auth } = await this.init();
    const { createUserWithEmailAndPassword, sendEmailVerification } = await import('firebase/auth');
    const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
    await sendEmailVerification(cred.user);
    // Profile + starting credits are created server-side (credits are not client-writable).
    await this.call('ensureProfile', {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      dateOfBirth: input.dateOfBirth,
    });
    const profile = await this.profileFromDoc();
    if (!profile) throw new Error('Account created, but the profile could not be loaded. Please sign in.');
    return profile;
  }

  async signIn(email: string, password: string): Promise<UserProfile> {
    const { auth } = await this.init();
    const { signInWithEmailAndPassword } = await import('firebase/auth');
    await signInWithEmailAndPassword(auth, email.trim(), password);
    await this.call('ensureProfile', {}); // creates profile if missing, otherwise no-op
    const profile = await this.profileFromDoc();
    if (!profile) throw new Error('Signed in, but the profile could not be loaded.');
    return profile;
  }

  async signOut() {
    const { auth } = await this.init();
    const { signOut } = await import('firebase/auth');
    await signOut(auth);
  }

  async resetPassword(email: string) {
    const { auth } = await this.init();
    const { sendPasswordResetEmail } = await import('firebase/auth');
    await sendPasswordResetEmail(auth, email.trim());
  }

  async resendVerification() {
    const { auth } = await this.init();
    if (!auth.currentUser) throw new Error('You are not signed in.');
    const { sendEmailVerification } = await import('firebase/auth');
    await sendEmailVerification(auth.currentUser);
  }

  async updateProfile(patch: Partial<Pick<UserProfile, 'firstName' | 'lastName' | 'dateOfBirth'>>) {
    const { auth, db } = await this.init();
    if (!auth.currentUser) throw new Error('You are not signed in.');
    const { doc, updateDoc } = await import('firebase/firestore');
    await updateDoc(doc(db, 'users', auth.currentUser.uid), patch);
    const profile = await this.profileFromDoc();
    if (!profile) throw new Error('Profile could not be reloaded.');
    return profile;
  }

  async generatePrompt(idea: string, _variation: number) {
    const check = moderateText(idea);
    if (!check.allowed) throw new Error(check.reason);
    return this.call<{ prompt: string; credits: number }>('generatePrompt', { idea });
  }

  async savePrompt(idea: string, prompt: string): Promise<PromptItem> {
    const { auth, db } = await this.init();
    if (!auth.currentUser) throw new Error('You are not signed in.');
    const { collection, addDoc } = await import('firebase/firestore');
    const item: Omit<PromptItem, 'id'> = {
      ownerId: auth.currentUser.uid, idea, prompt, createdAt: Date.now(),
    };
    const ref = await addDoc(collection(db, 'prompts'), item);
    return { id: ref.id, ...item };
  }

  async listPrompts(): Promise<PromptItem[]> {
    const { auth, db } = await this.init();
    if (!auth.currentUser) return [];
    const { collection, query, where, getDocs } = await import('firebase/firestore');
    const snap = await getDocs(query(collection(db, 'prompts'), where('ownerId', '==', auth.currentUser.uid)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PromptItem, 'id'>) }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async deletePrompt(id: string) {
    const { db } = await this.init();
    const { doc, deleteDoc } = await import('firebase/firestore');
    await deleteDoc(doc(db, 'prompts', id));
  }

  async generateVideo(options: VideoOptions, onProgress: (percent: number, stage: string) => void): Promise<VideoItem> {
    const check = moderateText(options.prompt);
    if (!check.allowed) throw new Error(check.reason);
    onProgress(5, 'Submitting to Veo 3.1 via Vertex AI…');
    let videoId: string;
    try {
      ({ videoId } = await this.call<{ videoId: string }>('generateVideo', options));
    } catch (err) {
      // Local emulator mode only: if Veo cannot run because Google Cloud
      // billing / Vertex AI is not enabled, show a clearly labelled demo
      // preview instead of an error, so the full flow can be demonstrated.
      // No credits are charged for the demo preview. A deployed build
      // never falls back — it shows the real error.
      const message = err instanceof Error ? err.message : '';
      const setupFailure = /billing|Vertex AI|not available yet/i.test(message);
      if (import.meta.env.VITE_USE_EMULATORS !== 'true' || !setupFailure) throw err;
      return this.demoFallbackVideo(options, onProgress);
    }
    const deadline = Date.now() + 10 * 60 * 1000;
    let percent = 10;
    while (Date.now() < deadline) {
      await sleep(6000);
      percent = Math.min(92, percent + 6);
      onProgress(percent, 'Veo is generating your video… this can take a few minutes.');
      const status = await this.call<{ status: string; video?: VideoItem; error?: string }>(
        'getVideoStatus', { videoId },
      );
      if (status.status === 'completed' && status.video) {
        onProgress(100, 'Done');
        return status.video;
      }
      if (status.status === 'failed') {
        throw new Error(status.error || 'Video generation failed. Your credits were refunded.');
      }
    }
    throw new Error('Video generation is taking longer than expected. Check your Library in a few minutes.');
  }

  /** Emulator-only labelled demo preview when Veo billing is not enabled. */
  private async demoFallbackVideo(
    options: VideoOptions,
    onProgress: (percent: number, stage: string) => void,
  ): Promise<VideoItem> {
    const { auth } = await this.init();
    onProgress(10, 'Veo billing is not enabled — preparing a labelled demo preview…');
    const videoUrl = await generateDemoVideo(options.prompt, options.aspectRatio, (p) => {
      onProgress(Math.max(10, p), p < 60 ? 'Generating demo preview frames…' : 'Rendering demo preview…');
    });
    const item: VideoItem = {
      id: `demo-${uid()}`, ownerId: auth.currentUser?.uid ?? 'emulator',
      prompt: options.prompt, model: options.model,
      aspectRatio: options.aspectRatio, durationSeconds: options.durationSeconds,
      status: 'completed', demo: true, videoUrl, createdAt: Date.now(),
    };
    write(LS.emulatorVideos, [item, ...read<VideoItem[]>(LS.emulatorVideos, [])]);
    onProgress(100, 'Done');
    return item;
  }

  async listVideos(): Promise<VideoItem[]> {
    const { auth, db } = await this.init();
    if (!auth.currentUser) return [];
    const { collection, query, where, getDocs } = await import('firebase/firestore');
    const snap = await getDocs(query(collection(db, 'videos'), where('ownerId', '==', auth.currentUser.uid)));
    const real = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VideoItem, 'id'>) }));
    const localDemo = read<VideoItem[]>(LS.emulatorVideos, [])
      .filter((v) => v.ownerId === auth.currentUser?.uid);
    return [...localDemo, ...real].sort((a, b) => b.createdAt - a.createdAt);
  }

  async deleteVideo(id: string) {
    const localDemo = read<VideoItem[]>(LS.emulatorVideos, []);
    if (localDemo.some((v) => v.id === id)) {
      write(LS.emulatorVideos, localDemo.filter((v) => v.id !== id));
      return;
    }
    await this.call('deleteVideo', { videoId: id });
  }
}

export const service: VidGenService = isFirebaseConfigured ? new FirebaseService() : new DemoService();
export const DEMO_MODE = service.mode === 'demo';
