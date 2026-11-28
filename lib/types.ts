export interface ImageAttachment {
  /** Pure base64-encoded image data (without data URL prefix) */
  data: string;
  /** Valid image MIME type, e.g. image/jpeg, image/png, image/webp */
  mimeType: string;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  image?: ImageAttachment;
  sources?: GroundingSource[];
}

export interface ApiMessagePayload {
  role: "user" | "model";
  text: string;
  image?: ImageAttachment;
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
  messages?: ApiMessagePayload[];
}

export interface ChatResponseBody {
  ok?: boolean;
  reply?: string;
  sources?: GroundingSource[];
  error?: string;
}
