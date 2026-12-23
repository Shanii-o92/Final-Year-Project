export interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  dateOfBirth: string;
  credits: number;
  emailVerified: boolean;
  createdAt: number;
}

export interface PromptItem {
  id: string;
  ownerId: string;
  idea: string;
  prompt: string;
  createdAt: number;
}

export type VideoStatus = 'processing' | 'completed' | 'failed';
export type VideoModel = 'lite' | 'fast';

export interface VideoItem {
  id: string;
  ownerId: string;
  prompt: string;
  model: VideoModel;
  aspectRatio: '16:9' | '9:16';
  durationSeconds: number;
  status: VideoStatus;
  /** True when produced by the local demo simulator, not a real AI model. */
  demo: boolean;
  videoUrl?: string;
  /** Cloudinary-derived JPG thumbnail (real mode). */
  thumbnailUrl?: string;
  /** Cloudinary public_id of the stored video file (real mode). */
  cloudinaryPublicId?: string;
  error?: string;
  createdAt: number;
}

export interface VideoOptions {
  prompt: string;
  model: VideoModel;
  aspectRatio: '16:9' | '9:16';
  durationSeconds: number;
}
