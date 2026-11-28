import type { ImageAttachment } from "@/lib/types";

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const MAX_BASE64_BYTES = 3_200_000; // Stay safely under Vercel's 4.5MB body limit

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read image file."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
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

function splitDataUrl(dataUrl: string): ImageAttachment {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) {
    throw new Error("Invalid image data.");
  }
  const header = dataUrl.slice(0, commaIdx);
  const data = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mimeType = mimeMatch?.[1] ?? "image/jpeg";
  return { data, mimeType };
}

/**
 * Converts a selected or captured photo to a compressed base64 ImageAttachment
 * suitable for sending to `/api/chat` and Gemini `inlineData`.
 */
export async function processImageFile(file: File): Promise<ImageAttachment> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file.");
  }

  const rawDataUrl = await readFileAsDataUrl(file);

  try {
    const img = await loadImage(rawDataUrl);
    const { width, height } = img;
    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return splitDataUrl(rawDataUrl);
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const compressedUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    const attachment = splitDataUrl(compressedUrl);

    if (attachment.data.length > MAX_BASE64_BYTES) {
      const tighterUrl = canvas.toDataURL("image/jpeg", 0.6);
      return splitDataUrl(tighterUrl);
    }

    return attachment;
  } catch {
    const fallback = splitDataUrl(rawDataUrl);
    if (fallback.data.length > MAX_BASE64_BYTES) {
      throw new Error("Image is too large. Please choose a smaller photo.");
    }
    return fallback;
  }
}

