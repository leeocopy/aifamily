import type { MediaAttachment, MediaKind } from "@/lib/types";

const MAX_IMAGE_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
// Keep base64 safely under Vercel's 4.5MB serverless payload limit
const MAX_BASE64_LENGTH = 3_400_000;
const MAX_RAW_FILE_BYTES = 2_500_000; // ~2.5MB raw -> ~3.3MB base64

function readFileAsDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read file."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}

function splitDataUrl(
  dataUrl: string,
  fallbackMime: string
): { data: string; mimeType: string } {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) {
    throw new Error("Invalid file data.");
  }
  const header = dataUrl.slice(0, commaIdx);
  const data = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mimeType = mimeMatch?.[1] ?? fallbackMime;
  return { data, mimeType };
}

export function detectMediaKind(mimeType: string, fileName = ""): MediaKind | null {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();

  if (lowerMime.startsWith("image/")) return "image";
  if (lowerMime === "application/pdf" || lowerName.endsWith(".pdf")) return "pdf";
  if (
    lowerMime.startsWith("audio/") ||
    /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/.test(lowerName)
  ) {
    return "audio";
  }
  if (
    lowerMime.startsWith("video/") ||
    /\.(mp4|mov|webm|3gp|mkv)$/.test(lowerName)
  ) {
    return "video";
  }
  return null;
}

/**
 * Processes an image, PDF, audio, or video file into a base64 MediaAttachment
 * ready for `/api/chat` and Gemini `inlineData`.
 */
export async function processMediaFile(file: File): Promise<MediaAttachment> {
  const kind = detectMediaKind(file.type, file.name);
  if (!kind) {
    throw new Error(
      "Unsupported file type. Please attach an image, PDF, audio, or short video."
    );
  }

  if (kind === "image") {
    const rawDataUrl = await readFileAsDataUrl(file);
    try {
      const img = await loadImage(rawDataUrl);
      const scale = Math.min(
        1,
        MAX_IMAGE_DIMENSION / Math.max(img.width, img.height)
      );
      const targetWidth = Math.max(1, Math.round(img.width * scale));
      const targetHeight = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        const fallback = splitDataUrl(rawDataUrl, file.type || "image/jpeg");
        return { ...fallback, name: file.name, kind: "image" };
      }

      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      let compressed = splitDataUrl(
        canvas.toDataURL("image/jpeg", JPEG_QUALITY),
        "image/jpeg"
      );

      if (compressed.data.length > MAX_BASE64_LENGTH) {
        compressed = splitDataUrl(
          canvas.toDataURL("image/jpeg", 0.6),
          "image/jpeg"
        );
      }

      return { ...compressed, name: file.name, kind: "image" };
    } catch {
      const fallback = splitDataUrl(rawDataUrl, file.type || "image/jpeg");
      if (fallback.data.length > MAX_BASE64_LENGTH) {
        throw new Error("Image is too large. Please choose a smaller photo.");
      }
      return { ...fallback, name: file.name, kind: "image" };
    }
  }

  // Non-image files: PDF, Audio, Video
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error(
      `File is too large (${(file.size / 1_000_000).toFixed(1)} MB). Max size is 2.5 MB for PDF/audio/video.`
    );
  }

  const dataUrl = await readFileAsDataUrl(file);
  const fallbackMime =
    kind === "pdf"
      ? "application/pdf"
      : kind === "audio"
        ? "audio/mpeg"
        : "video/mp4";
  const parsed = splitDataUrl(dataUrl, file.type || fallbackMime);

  if (parsed.data.length > MAX_BASE64_LENGTH) {
    throw new Error("File is too large to send. Please use a smaller file (under 2.5 MB).");
  }

  return {
    data: parsed.data,
    mimeType: parsed.mimeType,
    name: file.name,
    kind,
  };
}

export async function processAudioBlob(blob: Blob): Promise<MediaAttachment> {
  if (blob.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Voice recording is too long. Please keep it under 2.5 MB.");
  }
  const cleanMime = (blob.type || "audio/webm").split(";")[0];
  const dataUrl = await readFileAsDataUrl(blob);
  const parsed = splitDataUrl(dataUrl, cleanMime);

  return {
    data: parsed.data,
    mimeType: cleanMime,
    name: "voice-message.webm",
    kind: "audio",
  };
}

