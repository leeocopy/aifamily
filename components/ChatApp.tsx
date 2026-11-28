"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  Lock,
  Plus,
  Square,
  SquarePen,
  X,
} from "lucide-react";
import { ClaudeLogo } from "@/components/ClaudeLogo";
import { MarkdownMessage } from "@/components/MarkdownMessage";
import { PinGate } from "@/components/PinGate";
import { processImageFile } from "@/lib/image";
import type {
  ApiMessagePayload,
  ChatMessage,
  ChatResponseBody,
  ImageAttachment,
  ModelOption,
  ModelsResponseBody,
} from "@/lib/types";

const PIN_STORAGE_KEY = "family_ai_pin";
const MODEL_STORAGE_KEY = "family_ai_model";
const PIN_CHANGE_EVENT = "family-ai-pin-change";

let fallbackIdCounter = 0;

function subscribeToPin(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(PIN_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(PIN_CHANGE_EVENT, callback);
  };
}

function getClientPinSnapshot(): string | null {
  try {
    const saved = window.localStorage.getItem(PIN_STORAGE_KEY);
    return saved && saved.trim().length > 0 ? saved.trim() : null;
  } catch {
    return null;
  }
}

function getServerPinSnapshot(): string | null | undefined {
  return undefined;
}

const STARTER_PROMPTS = [
  {
    label: "Darija",
    text: "3tini fikra l chi 3cha sahl w bnin l youm.",
  },
  {
    label: "Akhbar",
    text: "Chnou akhir l-akhbar f l-Maghrib lyoum?",
  },
  {
    label: "Français",
    text: "Aide-moi à résumer un texte simplement.",
  },
  {
    label: "العربية",
    text: "كيف داير الجو فمراكش اليوم؟",
  },
];

function createMessageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  fallbackIdCounter += 1;
  return `msg-${fallbackIdCounter}`;
}

export function ChatApp() {
  const storedPin = useSyncExternalStore(
    subscribeToPin,
    getClientPinSnapshot,
    getServerPinSnapshot
  );
  const [sessionPin, setSessionPin] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  const hydrated = storedPin !== undefined;
  const pin = storedPin ?? sessionPin;

  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [isLoadingModels, setIsLoadingModels] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<ImageAttachment | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const activeRequestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!pin) return;

    let cancelled = false;
    const controller = new AbortController();

    async function fetchAvailableModels() {
      setIsLoadingModels(true);
      try {
        const response = await fetch("/api/models", {
          headers: {
            "x-family-pin": pin as string,
          },
          signal: controller.signal,
        });

        if (cancelled) return;

        if (response.status === 401) {
          try {
            window.localStorage.removeItem(PIN_STORAGE_KEY);
            window.dispatchEvent(new Event(PIN_CHANGE_EVENT));
          } catch {
            // Ignore storage errors
          }
          setSessionPin(null);
          setPinError("Your PIN is no longer valid. Please enter the family PIN.");
          return;
        }

        const data = (await response.json().catch(() => ({}))) as ModelsResponseBody;
        if (!response.ok || !Array.isArray(data.models)) {
          setError(data.error ?? "Could not load available AI models.");
          return;
        }

        const list = data.models;
        setModels(list);

        if (list.length > 0) {
          let savedModel: string | null = null;
          try {
            savedModel = window.localStorage.getItem(MODEL_STORAGE_KEY);
          } catch {
            // Ignore storage errors
          }

          const hasSaved = savedModel && list.some((m) => m.id === savedModel);
          const nextModel = hasSaved ? (savedModel as string) : list[0].id;
          setSelectedModel(nextModel);
        }
      } catch (err) {
        if (!cancelled && !(err instanceof DOMException && err.name === "AbortError")) {
          setError("Could not fetch available models. Check your connection.");
        }
      } finally {
        if (!cancelled) {
          setIsLoadingModels(false);
        }
      }
    }

    void fetchAvailableModels();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [pin]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 152)}px`;
  }, [input]);

  function handleUnlock(verifiedPin: string) {
    try {
      window.localStorage.setItem(PIN_STORAGE_KEY, verifiedPin);
      window.dispatchEvent(new Event(PIN_CHANGE_EVENT));
    } catch {
      // Proceed even if localStorage is unavailable
    }
    setSessionPin(verifiedPin);
    setPinError(null);
  }

  function handleLock(reason?: string) {
    try {
      window.localStorage.removeItem(PIN_STORAGE_KEY);
      window.dispatchEvent(new Event(PIN_CHANGE_EVENT));
    } catch {
      // Ignore storage errors
    }
    setSessionPin(null);
    setPinError(reason ?? null);
    setModels([]);
    setSelectedModel("");
    setMessages([]);
    setInput("");
    setAttachment(null);
    setError(null);
  }

  function handleModelChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextModel = event.target.value;
    setSelectedModel(nextModel);
    try {
      window.localStorage.setItem(MODEL_STORAGE_KEY, nextModel);
    } catch {
      // Ignore storage errors
    }
  }

  function handleNewChat() {
    if (isLoading) return;
    setMessages([]);
    setInput("");
    setAttachment(null);
    setError(null);
    textareaRef.current?.focus();
  }

  async function handleCopy(message: ChatMessage) {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopiedId(message.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === message.id ? null : current));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleImageSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsProcessingImage(true);
    setError(null);

    try {
      const processed = await processImageFile(file);
      setAttachment(processed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not attach this photo."
      );
    } finally {
      setIsProcessingImage(false);
    }
  }

  function handleStopGenerating() {
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
  }

  async function sendMessage(overrideText?: string) {
    if (!pin || isLoading || isProcessingImage) return;

    const textToSend = (overrideText ?? input).trim();
    const imageToSend = overrideText ? undefined : attachment ?? undefined;

    if (!textToSend && !imageToSend) return;

    const userMessage: ChatMessage = {
      id: createMessageId(),
      role: "user",
      text: textToSend,
      image: imageToSend,
    };

    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput("");
    setAttachment(null);
    setError(null);
    setIsLoading(true);

    const payloadMessages: ApiMessagePayload[] = nextMessages.map((msg) => ({
      role: msg.role,
      text: msg.text,
      ...(msg.image ? { image: msg.image } : {}),
    }));

    const controller = new AbortController();
    activeRequestRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 35_000);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-family-pin": pin,
        },
        body: JSON.stringify({
          pin,
          model: selectedModel || undefined,
          messages: payloadMessages,
        }),
        signal: controller.signal,
      });

      if (response.status === 401) {
        handleLock("Your PIN is no longer valid. Please enter the family PIN.");
        return;
      }

      const data = (await response.json().catch(() => ({}))) as ChatResponseBody;

      if (!response.ok || !data.reply) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setMessages(messages);
        if (!overrideText) {
          setInput(textToSend);
          setAttachment(imageToSend ?? null);
        }
        return;
      }

      const assistantMessage: ChatMessage = {
        id: createMessageId(),
        role: "model",
        text: data.reply,
        sources: data.sources,
      };

      setMessages([...nextMessages, assistantMessage]);
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      if (isAbort) {
        setError(
          timedOut
            ? "This model took too long to respond. Please try again or switch models."
            : "Request cancelled."
        );
      } else {
        setError("Network error. Please check your internet connection.");
      }
      setMessages(messages);
      if (!overrideText) {
        setInput(textToSend);
        setAttachment(imageToSend ?? null);
      }
    } finally {
      window.clearTimeout(timeoutId);
      activeRequestRef.current = null;
      setIsLoading(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  if (!hydrated) {
    return (
      <div
        suppressHydrationWarning
        className="flex h-dvh w-full items-center justify-center bg-[#1E1E1D] text-[#D97757]"
      >
        <ClaudeLogo className="h-7 w-7 animate-spin" />
      </div>
    );
  }

  if (!pin) {
    return <PinGate initialError={pinError} onUnlock={handleUnlock} />;
  }

  const canSend =
    !isLoading &&
    !isProcessingImage &&
    (input.trim().length > 0 || attachment !== null);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#1E1E1D] text-[#ECEBE4]">
      {/* Minimalist Claude-style Header */}
      <header className="shrink-0 bg-[#1E1E1D]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3 sm:px-5">
          {/* Left: Brand mark */}
          <button
            type="button"
            onClick={handleNewChat}
            className="flex items-center gap-2 rounded-xl px-1.5 py-1 text-left transition hover:bg-[#2B2A27]"
            title="Family AI"
          >
            <ClaudeLogo className="h-5 w-5 text-[#D97757]" />
            <span className="hidden font-serif text-lg font-medium tracking-tight text-[#FAF9F5] sm:inline">
              Family AI
            </span>
          </button>

          {/* Center: Clean pill Model Selector */}
          <div className="relative max-w-[210px] flex-1 sm:max-w-[260px]">
            <select
              aria-label="Select AI model"
              value={selectedModel}
              onChange={handleModelChange}
              disabled={isLoadingModels || models.length === 0 || isLoading}
              className="w-full appearance-none truncate rounded-full border border-transparent bg-[#292825] py-1.5 pl-3.5 pr-8 text-center text-xs font-medium text-[#E5E4DC] transition hover:border-[#3D3C38] hover:bg-[#2F2E2B] focus:border-[#D97757]/60 focus:outline-none disabled:opacity-60"
            >
              {isLoadingModels ? (
                <option value="" className="bg-[#262624]">
                  Loading models...
                </option>
              ) : models.length === 0 ? (
                <option value="" className="bg-[#262624]">
                  No models available
                </option>
              ) : (
                models.map((m) => (
                  <option
                    key={m.id}
                    value={m.id}
                    className="bg-[#262624] text-[#ECEBE4]"
                  >
                    {m.displayName}
                  </option>
                ))
              )}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9C9A92]" />
          </div>

          {/* Right: New Chat & Lock icon buttons */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleNewChat}
              disabled={isLoading || messages.length === 0}
              aria-label="New chat"
              title="New chat"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#B5B3AA] transition hover:bg-[#2B2A27] hover:text-[#FAF9F5] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <SquarePen className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => handleLock()}
              aria-label="Lock app"
              title="Lock and clear PIN"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9C9A92] transition hover:bg-[#2B2A27] hover:text-[#F29B98]"
            >
              <Lock className="h-[17px] w-[17px]" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Conversation Area */}
      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col px-4 py-4 sm:px-6 sm:py-6">
          {messages.length === 0 ? (
            <div className="my-auto flex flex-col items-center py-6 text-center">
              <div className="mb-5 text-[#D97757]">
                <ClaudeLogo className="h-10 w-10" />
              </div>
              <h2 className="font-serif text-3xl font-normal tracking-tight text-[#FAF9F5] sm:text-4xl">
                How can I help you today?
              </h2>
              <p className="mt-2.5 max-w-md text-sm text-[#9C9A92]">
                Darija, العربية, Français, or English — ask anything or snap a
                photo.
              </p>

              <div className="mt-7 flex w-full max-w-xl flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt.label}
                    type="button"
                    onClick={() => void sendMessage(prompt.text)}
                    dir="auto"
                    className="rounded-2xl border border-[#383733] bg-[#262624]/80 px-4 py-2.5 text-left text-sm text-[#D6D5CD] transition hover:border-[#4D4C47] hover:bg-[#2E2D2A] hover:text-[#FAF9F5]"
                  >
                    {prompt.text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 pb-4">
              {messages.map((message) => {
                const isUser = message.role === "user";

                if (isUser) {
                  return (
                    <div key={message.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-[22px] bg-[#2F2E2B] px-4 py-3 text-[#FAF9F5] sm:max-w-[78%]">
                        {message.image && (
                          <div className={message.text ? "mb-2.5" : ""}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`data:${message.image.mimeType};base64,${message.image.data}`}
                              alt="Uploaded attachment"
                              className="max-h-64 w-auto rounded-2xl object-contain"
                            />
                          </div>
                        )}
                        {message.text && (
                          <p
                            dir="auto"
                            className="whitespace-pre-wrap break-words text-[15.5px] leading-relaxed"
                          >
                            {message.text}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={message.id} className="group flex items-start gap-3">
                    <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center text-[#D97757]">
                      <ClaudeLogo className="h-[18px] w-[18px]" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <MarkdownMessage content={message.text} />

                      {message.sources && message.sources.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {message.sources.slice(0, 5).map((source) => (
                            <a
                              key={source.url}
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-[230px] items-center truncate rounded-full border border-[#3B3A36] bg-[#262624] px-3 py-1 text-[11px] text-[#C8C6BD] transition hover:border-[#D97757]/60 hover:text-[#FAF9F5]"
                            >
                              {source.title}
                            </a>
                          ))}
                        </div>
                      )}

                      <div className="mt-2 flex items-center gap-1 opacity-70 transition sm:opacity-0 sm:group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => void handleCopy(message)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#9C9A92] transition hover:bg-[#2B2A27] hover:text-[#ECEBE4]"
                          title="Copy response"
                        >
                          {copiedId === message.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#D97757]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {isLoading && (
                <div className="flex items-center gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center text-[#D97757]">
                    <ClaudeLogo className="h-[18px] w-[18px] animate-spin [animation-duration:3s]" />
                  </div>
                  <span className="text-sm text-[#9C9A92]">Thinking...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </main>

      {/* Error Banner */}
      {error && (
        <div className="shrink-0 px-4 pb-2 sm:px-6">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 rounded-2xl border border-[#D9534F]/30 bg-[#D9534F]/10 px-4 py-2.5 text-xs text-[#F29B98] sm:text-sm">
            <span className="break-words">{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="shrink-0 rounded-lg p-1 text-[#F29B98] hover:bg-[#D9534F]/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Claude-style Rounded Composer Card */}
      <footer className="shrink-0 bg-[#1E1E1D] px-3 pt-1 pb-[max(0.85rem,env(safe-area-inset-bottom))] sm:px-6">
        <form onSubmit={handleFormSubmit} className="mx-auto max-w-3xl">
          {/* Hidden File Inputs */}
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleImageSelected(e)}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handleImageSelected(e)}
            className="hidden"
          />

          <div className="rounded-[24px] border border-[#3B3A36] bg-[#2B2A27] px-3.5 pt-3 pb-2.5 shadow-lg transition focus-within:border-[#52504A]">
            {/* Image Preview inside Composer */}
            {(attachment || isProcessingImage) && (
              <div className="mb-2.5 flex items-center gap-2">
                {isProcessingImage ? (
                  <div className="flex h-14 items-center gap-2 rounded-2xl border border-[#3E3D39] bg-[#22211F] px-3 text-xs text-[#9C9A92]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#D97757]" />
                    Preparing photo...
                  </div>
                ) : (
                  attachment && (
                    <div className="relative inline-block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`data:${attachment.mimeType};base64,${attachment.data}`}
                        alt="Selected preview"
                        className="h-16 w-16 rounded-2xl object-cover ring-1 ring-[#4A4944]"
                      />
                      <button
                        type="button"
                        onClick={() => setAttachment(null)}
                        aria-label="Remove image"
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1E1E1D] text-[#ECEBE4] ring-1 ring-[#4A4944] transition hover:bg-[#D97757] hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )
                )}
              </div>
            )}

            {/* Textarea */}
            <textarea
              ref={textareaRef}
              rows={1}
              dir="auto"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Reply to Gemini..."
              disabled={isLoading}
              className="max-h-36 min-h-[32px] w-full resize-none bg-transparent px-1 text-[15.5px] leading-relaxed text-[#FAF9F5] placeholder:text-[#8A8880] focus:outline-none disabled:opacity-60"
            />

            {/* Bottom Action Bar inside Composer */}
            <div className="mt-2 flex items-center justify-between">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={isLoading || isProcessingImage}
                  aria-label="Attach photo"
                  title="Attach photo"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#A6A49C] transition hover:bg-[#383733] hover:text-[#FAF9F5] disabled:opacity-40"
                >
                  <Plus className="h-[18px] w-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isLoading || isProcessingImage}
                  aria-label="Take a photo"
                  title="Take a photo"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#A6A49C] transition hover:bg-[#383733] hover:text-[#FAF9F5] disabled:opacity-40 sm:hidden"
                >
                  <Camera className="h-[17px] w-[17px]" />
                </button>
              </div>

              {isLoading ? (
                <button
                  type="button"
                  onClick={handleStopGenerating}
                  aria-label="Stop generating"
                  title="Stop"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#3E3D39] text-[#FAF9F5] transition hover:bg-[#4F4E49] active:scale-95"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send message"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#D97757] text-[#FAF9F5] transition hover:bg-[#E08466] active:scale-95 disabled:cursor-not-allowed disabled:bg-[#3A3935] disabled:text-[#6E6C66]"
                >
                  <ArrowUp className="h-[18px] w-[18px]" />
                </button>
              )}
            </div>
          </div>
        </form>
      </footer>
    </div>
  );
}
