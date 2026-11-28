export type MediaKind = "image" | "pdf" | "audio" | "video";

export interface MediaAttachment {
  /** Pure base64-encoded file data (without data URL prefix) */
  data: string;
  /** Valid MIME type, e.g. image/jpeg, application/pdf, audio/webm, video/mp4 */
  mimeType: string;
  /** Original filename for display */
  name?: string;
  /** Media category for UI rendering */
  kind: MediaKind;
}

/** @deprecated Use MediaAttachment */
export type ImageAttachment = MediaAttachment;

export interface GroundingSource {
  title: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  /** Backwards-compatible legacy image field */
  image?: { data: string; mimeType: string };
  /** Multimodal attachment (image, PDF, audio, or video) */
  attachment?: MediaAttachment;
  /** AI-generated image returned by the model */
  generatedImage?: { data: string; mimeType: string };
  /** AI-generated downloadable PDF document */
  generatedPdf?: { title: string; content: string };
  sources?: GroundingSource[];
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface ApiMessagePayload {
  role: "user" | "model";
  text: string;
  image?: { data: string; mimeType: string };
  attachment?: MediaAttachment;
}

export interface ModelOption {
  id: string;
  displayName: string;
  description?: string;
}

export interface ModelsResponseBody {
  models?: ModelOption[];
  error?: string;
}

export interface ChatRequestBody {
  pin?: string;
  verifyOnly?: boolean;
  model?: string;
  mode?: "chat" | "image";
  messages?: ApiMessagePayload[];
}

export interface ChatResponseBody {
  ok?: boolean;
  reply?: string;
  generatedImage?: { data: string; mimeType: string };
  generatedPdf?: { title: string; content: string };
  sources?: GroundingSource[];
  error?: string;
}
