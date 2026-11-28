import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, type Content, type Part } from "@google/genai";
import { isValidPin } from "@/lib/auth";
import {
  WEB_FUNCTION_DECLARATIONS,
  executeWebTool,
} from "@/lib/web-tools";
import type {
  ApiMessagePayload,
  ChatRequestBody,
  GroundingSource,
} from "@/lib/types";

export const maxDuration = 60;

const DEFAULT_MODEL = "gemini-4-hydrogen";
const FALLBACK_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
];
const IMAGE_GENERATION_MODELS = [
  "gemini-nano-banana-2.1",
  "gemini-3.1-flash-image",
  "gemini-2.5-flash-image",
  "gemini-3-pro-image",
];
const MODEL_ID_REGEX = /^[a-zA-Z0-9._-]+$/;
const PRIMARY_TIMEOUT_MS = 18_000;
const FINAL_TIMEOUT_MS = 25_000;

function buildSystemInstruction(): string {
  const now = new Date();
  const moroccoTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Casablanca",
    dateStyle: "full",
    timeStyle: "short",
  }).format(now);
  const utcTime = now.toISOString();

  return [
    "You are Gemini, a helpful, accurate, and knowledgeable AI assistant built by Google.",
    `Current live date and time: ${moroccoTime} (Morocco / Africa/Casablanca) | UTC: ${utcTime}.`,
    "Always reply naturally in the exact same language and dialect the user writes or speaks in — including Moroccan Darija (in Arabic or Latin script / Arabizi), Modern Standard Arabic, French, or English.",
    "You can analyze images, PDF documents, audio recordings, and videos attached by the user. When a user sends an audio message, listen carefully and respond directly in the same language/dialect.",
    "TOOL USAGE: When the user asks to create/draw/make a picture or photo (even in Darija like 'gad lia tswra', 'twra deal...', 'bghit tswra'), ALWAYS call `generate_image` with a detailed English prompt using the full conversation context. When the user asks to create/make a PDF document ('gad lia pdf', 'sawb pdf', 'create a PDF'), ALWAYS call `create_pdf` with the complete formatted content.",
    "IMPORTANT ACCURACY RULE: Never guess or make up current news, weather, sports scores, or recent facts. Whenever the user asks about today's news, weather, recent events, or anything requiring live information, ALWAYS call the appropriate tool (`search_news`, `get_weather`, or `search_web`) first and base your answer strictly on the live results.",
    "Format answers clearly using short paragraphs, bullet points, and bold highlights when helpful.",
  ].join("\n\n");
}

function isAllowedMimeType(mimeType: string): boolean {
  const lower = mimeType.toLowerCase();
  return (
    lower.startsWith("image/") ||
    lower === "application/pdf" ||
    lower.startsWith("audio/") ||
    lower.startsWith("video/")
  );
}

function formatGeminiError(error: unknown): { message: string; status: number } {
  const raw =
    error instanceof Error ? error.message : "Failed to get a response from Gemini.";

  let code: number | undefined;
  let apiMessage = raw;

  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; message?: string; status?: string };
    };
    if (parsed?.error) {
      code = parsed.error.code;
      if (parsed.error.message) {
        apiMessage = parsed.error.message;
      }
    }
  } catch {
    // Raw message is not JSON
  }

  const lower = apiMessage.toLowerCase();

  if (code === 429 || lower.includes("quota") || lower.includes("resource_exhausted")) {
    if (lower.includes("limit: 0")) {
      return {
        status: 429,
        message:
          "This model isn't available on the Free Tier (quota limit is 0). Enable Billing in Google AI Studio or pick another model from the menu above.",
      };
    }
    return {
      status: 429,
      message:
        "Rate limit reached for this model. Please wait a few seconds or switch to another model.",
    };
  }

  if (code === 503 || lower.includes("high demand") || lower.includes("unavailable")) {
    return {
      status: 503,
      message:
        "This model is temporarily busy due to high demand. Please try again in a few seconds or switch to another model.",
    };
  }

  if (code === 404 || lower.includes("not found") || lower.includes("no longer available")) {
    return {
      status: 404,
      message:
        "This model is not available for your API key. Please select a different model from the menu above.",
    };
  }

  return {
    status: 502,
    message: apiMessage,
  };
}

function buildGeminiContents(messages: ApiMessagePayload[]): Content[] {
  const contents: Content[] = [];

  for (const message of messages) {
    if (message.role !== "user" && message.role !== "model") {
      continue;
    }

    const parts: Part[] = [];
    const trimmedText = typeof message.text === "string" ? message.text.trim() : "";
    const media = message.attachment ?? message.image;

    if (
      media &&
      typeof media.data === "string" &&
      media.data.length > 0 &&
      typeof media.mimeType === "string" &&
      isAllowedMimeType(media.mimeType)
    ) {
      parts.push({
        inlineData: {
          mimeType: media.mimeType,
          data: media.data,
        },
      });
    }

    if (trimmedText.length > 0) {
      parts.push({ text: trimmedText });
    } else if (parts.length > 0 && message.role === "user") {
      const mime = media?.mimeType.toLowerCase() ?? "";
      if (mime === "application/pdf") {
        parts.push({
          text: "Please read and summarize this PDF document clearly.",
        });
      } else if (mime.startsWith("audio/")) {
        parts.push({
          text: "Please listen to this audio message and respond naturally in the same language and dialect.",
        });
      } else if (mime.startsWith("video/")) {
        parts.push({
          text: "Please watch this video and explain what is happening.",
        });
      } else {
        parts.push({
          text: "Please look at this image and help me understand it.",
        });
      }
    }

    if (parts.length > 0) {
      contents.push({
        role: message.role,
        parts,
      });
    }
  }

  return contents;
}

async function generateFreeFallbackImage(
  ai: GoogleGenAI,
  userPrompt: string
): Promise<{ data: string; mimeType: string }> {
  let englishPrompt = userPrompt.trim();

  // Translate Darija/Arabic/French into a clear English image prompt using Gemini Flash Lite
  try {
    const translated = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Translate and refine this image request into a concise, vivid English image-generation prompt (max 30 words, output ONLY the English prompt, no quotes):\n\n${userPrompt}`,
            },
          ],
        },
      ],
      config: { abortSignal: AbortSignal.timeout(8_000) },
    });
    const candidate = translated.text?.trim();
    if (candidate && candidate.length > 2) {
      englishPrompt = candidate;
    }
  } catch {
    // Fall back to raw prompt
  }

  const seed = Math.floor(Math.random() * 1_000_000);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(englishPrompt)}?width=768&height=768&nologo=true&seed=${seed}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(25_000),
    headers: { "User-Agent": "FamilyAI/1.0" },
  });

  if (!res.ok) {
    throw new Error(`Image generator returned HTTP ${res.status}`);
  }

  const contentType = (res.headers.get("content-type") || "image/jpeg").split(";")[0];
  if (!contentType.startsWith("image/")) {
    throw new Error("Image generator did not return a valid image.");
  }

  const arrayBuffer = await res.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  return { data: base64, mimeType: contentType };
}

async function generateImageResponse(
  ai: GoogleGenAI,
  contents: Content[],
  explicitEnglishPrompt?: string
): Promise<{
  reply: string;
  generatedImage?: { data: string; mimeType: string };
}> {
  // Build context-aware prompt from recent conversation turns if no explicit prompt was provided
  const recentContext = contents
    .slice(-4)
    .map((c) => {
      const txt = c.parts?.map((p) => p.text ?? "").join(" ").trim();
      return txt ? `${c.role}: ${txt}` : "";
    })
    .filter(Boolean)
    .join("\n");

  const promptText =
    explicitEnglishPrompt?.trim() ||
    recentContext ||
    "A beautiful scenic landscape";

  const imageContents: Content[] = explicitEnglishPrompt
    ? [{ role: "user", parts: [{ text: explicitEnglishPrompt }] }]
    : contents;

  // 1. Try Gemini native image models first (gemini-nano-banana-2.1, etc. — works automatically when Billing is enabled)
  for (const imageModel of IMAGE_GENERATION_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model: imageModel,
        contents: imageContents,
        config: {
          responseModalities: ["IMAGE", "TEXT"],
          abortSignal: AbortSignal.timeout(12_000),
        },
      });

      const responseParts = response.candidates?.[0]?.content?.parts ?? [];
      let generatedImage: { data: string; mimeType: string } | undefined;
      const textChunks: string[] = [];

      for (const part of responseParts) {
        if (part.inlineData?.data && part.inlineData?.mimeType) {
          generatedImage = {
            data: part.inlineData.data,
            mimeType: part.inlineData.mimeType,
          };
        } else if (part.text) {
          textChunks.push(part.text);
        }
      }

      if (generatedImage) {
        return {
          reply: textChunks.join("\n").trim() || "Here is your generated image.",
          generatedImage,
        };
      }
    } catch {
      // Fall through to next model / free fallback
    }
  }

  // 2. Automatic Free Tier fallback so image generation works even without Billing
  const fallbackImage = await generateFreeFallbackImage(ai, promptText);
  return {
    reply: "",
    generatedImage: fallbackImage,
  };
}

async function generateWithTools(
  ai: GoogleGenAI,
  model: string,
  contents: Content[],
  systemInstruction: string,
  timeoutMs: number
): Promise<{
  reply: string;
  sources: GroundingSource[];
  generatedImage?: { data: string; mimeType: string };
  generatedPdf?: { title: string; content: string };
}> {
  const supportsFunctionCalling = model.toLowerCase().startsWith("gemini-");
  const collectedSources: GroundingSource[] = [];
  const seenUrls = new Set<string>();
  let generatedImage: { data: string; mimeType: string } | undefined;
  let generatedPdf: { title: string; content: string } | undefined;

  const addSources = (items: GroundingSource[]) => {
    for (const s of items) {
      if (s.url && !seenUrls.has(s.url)) {
        seenUrls.add(s.url);
        collectedSources.push(s);
      }
    }
  };

  const conversation: Content[] = [...contents];

  for (let round = 0; round < 3; round++) {
    const allowTools = supportsFunctionCalling && round < 2;
    let response;
    try {
      response = await ai.models.generateContent({
        model,
        contents: conversation,
        config: {
          systemInstruction,
          ...(allowTools
            ? { tools: [{ functionDeclarations: WEB_FUNCTION_DECLARATIONS }] }
            : {}),
          abortSignal: AbortSignal.timeout(timeoutMs),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      if (allowTools && msg.includes("function")) {
        response = await ai.models.generateContent({
          model,
          contents: conversation,
          config: {
            systemInstruction,
            abortSignal: AbortSignal.timeout(timeoutMs),
          },
        });
      } else {
        throw err;
      }
    }

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      const reply = response.text?.trim() ?? "";
      return { reply, sources: collectedSources, generatedImage, generatedPdf };
    }

    const modelContent = response.candidates?.[0]?.content;
    const toolResults = await Promise.all(
      functionCalls.map(async (fc) => {
        const name = fc.name ?? "";
        const args = (fc.args ?? {}) as Record<string, unknown>;

        if (name === "generate_image") {
          const prompt = typeof args.prompt === "string" ? args.prompt : "";
          try {
            const imgRes = await generateImageResponse(ai, contents, prompt);
            if (imgRes.generatedImage) {
              generatedImage = imgRes.generatedImage;
              return {
                name,
                id: fc.id,
                response: { status: "success", prompt },
              };
            }
          } catch (imgErr) {
            return {
              name,
              id: fc.id,
              response: {
                error:
                  imgErr instanceof Error
                    ? imgErr.message
                    : "Failed to generate image.",
              },
            };
          }
        }

        if (name === "create_pdf") {
          const title =
            typeof args.title === "string" && args.title.trim()
              ? args.title.trim()
              : "Family AI Document";
          const content = typeof args.content === "string" ? args.content : "";
          if (content.trim()) {
            generatedPdf = { title, content };
            return {
              name,
              id: fc.id,
              response: { status: "success", title },
            };
          }
        }

        const result = await executeWebTool(name, args);
        addSources(result.sources);
        return {
          name,
          id: fc.id,
          response: result.data,
        };
      })
    );

    const functionResponseParts: Part[] = toolResults.map((tr) => ({
      functionResponse: {
        name: tr.name,
        ...(tr.id ? { id: tr.id } : {}),
        response: tr.response,
      },
    }));

    if (modelContent) {
      conversation.push(modelContent);
    }
    conversation.push({
      role: "user",
      parts: functionResponseParts,
    });
  }

  return { reply: "", sources: collectedSources, generatedImage, generatedPdf };
}

export async function POST(request: NextRequest) {
  const expectedPin = process.env.FAMILY_PIN;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!expectedPin) {
    return NextResponse.json(
      { error: "Server configuration error: FAMILY_PIN is not set." },
      { status: 500 }
    );
  }

  let body: ChatRequestBody;
  try {
    body = (await request.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const headerPin = request.headers.get("x-family-pin") ?? "";
  const providedPin =
    typeof body.pin === "string" && body.pin.length > 0 ? body.pin : headerPin;

  if (!isValidPin(providedPin, expectedPin)) {
    return NextResponse.json(
      { error: "Invalid family PIN. Please try again." },
      { status: 401 }
    );
  }

  if (body.verifyOnly) {
    return NextResponse.json({ ok: true });
  }

  if (!apiKey) {
    return NextResponse.json(
      { error: "Server configuration error: GEMINI_API_KEY is not set." },
      { status: 500 }
    );
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json(
      { error: "At least one message is required." },
      { status: 400 }
    );
  }

  const contents = buildGeminiContents(body.messages);
  if (contents.length === 0) {
    return NextResponse.json(
      { error: "Message content cannot be empty." },
      { status: 400 }
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  // Dedicated Image Generation mode
  if (body.mode === "image") {
    try {
      const imageResult = await generateImageResponse(ai, contents);
      return NextResponse.json(imageResult);
    } catch (error) {
      console.error("Gemini Image API error:", error);
      const { message, status } = formatGeminiError(error);
      return NextResponse.json({ error: message }, { status });
    }
  }

  const requestedModel =
    typeof body.model === "string"
      ? body.model.trim().replace(/^models\//, "")
      : "";
  const modelName =
    requestedModel && MODEL_ID_REGEX.test(requestedModel)
      ? requestedModel
      : DEFAULT_MODEL;

  try {
    const systemInstruction = buildSystemInstruction();

    const candidateModels = [
      modelName,
      ...FALLBACK_MODELS.filter((m) => m !== modelName),
    ];

    let result: {
      reply: string;
      sources: GroundingSource[];
      generatedImage?: { data: string; mimeType: string };
      generatedPdf?: { title: string; content: string };
    } | null = null;
    let lastError: unknown;

    for (let i = 0; i < candidateModels.length; i++) {
      const candidateModel = candidateModels[i];
      const isLast = i === candidateModels.length - 1;
      const attemptTimeout = isLast ? FINAL_TIMEOUT_MS : PRIMARY_TIMEOUT_MS;

      try {
        result = await generateWithTools(
          ai,
          candidateModel,
          contents,
          systemInstruction,
          attemptTimeout
        );
        break;
      } catch (candidateError) {
        lastError = candidateError;
        const { status } = formatGeminiError(candidateError);
        const isTimeout =
          candidateError instanceof Error &&
          (candidateError.name === "TimeoutError" ||
            candidateError.name === "AbortError");
        const isRetryableOnAnotherModel =
          isTimeout || status === 503 || status === 429 || status === 404;

        if (!isRetryableOnAnotherModel) {
          throw candidateError;
        }
      }
    }

    if (!result || (!result.reply && !result.generatedImage && !result.generatedPdf)) {
      if (lastError) throw lastError;
      return NextResponse.json(
        { error: "Gemini returned an empty response. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      reply: result.reply,
      ...(result.generatedImage ? { generatedImage: result.generatedImage } : {}),
      ...(result.generatedPdf ? { generatedPdf: result.generatedPdf } : {}),
      ...(result.sources.length > 0 ? { sources: result.sources } : {}),
    });
  } catch (error) {
    console.error("Gemini API error:", error);
    const { message, status } = formatGeminiError(error);

    return NextResponse.json({ error: message }, { status });
  }
}
