import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { isValidPin } from "@/lib/auth";
import type { ModelOption } from "@/lib/types";

export const maxDuration = 30;

const EXCLUDED_KEYWORDS = [
  "embedding",
  "aqa",
  "imagen",
  "veo",
  "tts",
  "audio-only",
  "bison",
  "gecko",
  "-image",
  "deep-research",
  "nano-banana",
  "antigravity-preview",
];

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const PROBE_TIMEOUT_MS = 10_000;

interface CachedModels {
  keyHash: string;
  expiresAt: number;
  models: ModelOption[];
}

let cachedModels: CachedModels | null = null;

function scoreModel(id: string): number {
  const lower = id.toLowerCase();
  let score = 0;

  if (lower === "gemini-4-hydrogen") return 500;
  if (lower.startsWith("gemini-4-")) score += 200;
  else if (lower.startsWith("gemini-")) score += 100;

  if (lower === "gemini-3.5-flash-lite") score += 70;
  else if (lower.includes("pro")) score += 40;
  else if (lower.includes("flash") && !lower.includes("lite")) score += 35;
  else if (lower.includes("flash-lite")) score += 25;

  const versionMatch = lower.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (versionMatch) {
    const major = Number(versionMatch[1] ?? 0);
    const minor = Number(versionMatch[2] ?? 0);
    score += major * 10 + minor;
  }

  if (lower.includes("exp") || lower.includes("preview")) score -= 3;
  if (/-\d{3,}$/.test(lower) || /-\d{2}-\d{2}/.test(lower)) score -= 5;

  return score;
}

async function isModelWorking(ai: GoogleGenAI, modelId: string): Promise<boolean> {
  try {
    const response = await ai.models.generateContent({
      model: modelId,
      contents: [{ role: "user", parts: [{ text: "Hi" }] }],
      config: {
        abortSignal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      },
    });
    return Boolean(response.candidates && response.candidates.length > 0);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    // Keep models that are enabled on this API key but only hit a temporary 503 traffic spike
    if (msg.includes('"code":503') || msg.includes("unavailable") || msg.includes("high demand")) {
      return true;
    }
    return false;
  }
}

export async function GET(request: NextRequest) {
  const expectedPin = process.env.FAMILY_PIN;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!expectedPin) {
    return NextResponse.json(
      { error: "Server configuration error: FAMILY_PIN is not set." },
      { status: 500 }
    );
  }

  const providedPin = request.headers.get("x-family-pin") ?? "";
  if (!isValidPin(providedPin, expectedPin)) {
    return NextResponse.json(
      { error: "Invalid family PIN. Please try again." },
      { status: 401 }
    );
  }

  if (!apiKey) {
    return NextResponse.json(
      { error: "Server configuration error: GEMINI_API_KEY is not set." },
      { status: 500 }
    );
  }

  const keyHash = crypto.createHash("sha256").update(apiKey).digest("hex");
  const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";

  if (
    !forceRefresh &&
    cachedModels &&
    cachedModels.keyHash === keyHash &&
    Date.now() < cachedModels.expiresAt
  ) {
    return NextResponse.json({ models: cachedModels.models });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const pager = await ai.models.list({ config: { pageSize: 100 } });

    const seen = new Set<string>();
    const candidates: ModelOption[] = [];

    for await (const model of pager) {
      const rawName = model.name ?? "";
      if (!rawName) continue;

      const actions = model.supportedActions ?? [];
      if (actions.length > 0 && !actions.includes("generateContent")) {
        continue;
      }

      const id = rawName.replace(/^models\//, "");
      const lowerId = id.toLowerCase();

      if (EXCLUDED_KEYWORDS.some((kw) => lowerId.includes(kw))) {
        continue;
      }

      if (seen.has(id)) continue;
      seen.add(id);

      candidates.push({
        id,
        displayName: model.displayName?.trim() || id,
        description: model.description?.trim() || undefined,
      });
    }

    // Probe all candidate models in parallel so ONLY working models appear in the list
    const probeResults = await Promise.all(
      candidates.map(async (model) => ({
        model,
        ok: await isModelWorking(ai, model.id),
      }))
    );

    const workingModels = probeResults
      .filter((r) => r.ok)
      .map((r) => r.model);

    workingModels.sort((a, b) => {
      const diff = scoreModel(b.id) - scoreModel(a.id);
      if (diff !== 0) return diff;
      return a.displayName.localeCompare(b.displayName);
    });

    if (workingModels.length > 0) {
      cachedModels = {
        keyHash,
        expiresAt: Date.now() + CACHE_TTL_MS,
        models: workingModels,
      };
    }

    return NextResponse.json({ models: workingModels });
  } catch (error) {
    console.error("Failed to list Gemini models:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load available models.";
    return NextResponse.json(
      { error: `Could not load models: ${message}` },
      { status: 502 }
    );
  }
}
