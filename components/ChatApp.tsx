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
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Music,
  PanelLeft,
  Plus,
  Square,
  SquarePen,
  X,
} from "lucide-react";
import { ChatSidebar } from "@/components/ChatSidebar";
import { ClaudeLogo } from "@/components/ClaudeLogo";
import { MarkdownMessage } from "@/components/MarkdownMessage";
import { PinGate } from "@/components/PinGate";
import {
  deleteConversation,
  deriveConversationTitle,
  getClientConversationsSnapshot,
  getCurrentTimestamp,
  getServerConversationsSnapshot,
  subscribeToConversations,
  upsertConversation,
} from "@/lib/conversations";
import { processAudioBlob, processMediaFile } from "@/lib/media";
import { exportResponseToPdf } from "@/lib/pdf";
import type {
  ApiMessagePayload,
  ChatMessage,
  ChatResponseBody,
  Conversation,
  MediaAttachment,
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
    text: "Aide-moi à résumer un document PDF.",
  },
  {
    label: "العربية",
    text: "كيف داير الجو فمراكش اليوم؟",
  },
];

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  fallbackIdCounter += 1;
  return `id-${fallbackIdCounter}`;
}

function downloadBase64Image(image: { data: string; mimeType: string }) {
  const ext = image.mimeType.split("/")[1] || "png";
  const link = document.createElement("a");
  link.href = `data:${image.mimeType};base64,${image.data}`;
  link.download = `family-ai-image.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function AttachmentView({
  attachment,
  legacyImage,
}: {
  attachment?: MediaAttachment;
  legacyImage?: { data: string; mimeType: string };
}) {
  const media =
    attachment ??
    (legacyImage
      ? { ...legacyImage, kind: "image" as const }
      : undefined);

  if (!media) return null;

  const src = `data:${media.mimeType};base64,${media.data}`;

  if (media.kind === "image") {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={src}
        alt={media.name || "Uploaded image"}
        className="max-h-64 w-auto rounded-2xl object-contain"
      />
    );
  }

  if (media.kind === "pdf") {
    return (
      <div className="inline-flex items-center gap-2 rounded-xl border border-[#45443F] bg-[#242320] px-3 py-2 text-xs text-[#ECEBE4]">
        <FileText className="h-4 w-4 shrink-0 text-[#D97757]" />
        <span className="max-w-[200px] truncate">{media.name || "Document.pdf"}</span>
      </div>
    );
  }

  if (media.kind === "audio") {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 text-[11px] text-[#B5B3AA]">
          <Music className="h-3.5 w-3.5 text-[#D97757]" />
          <span className="max-w-[180px] truncate">{media.name || "Audio"}</span>
        </div>
        <audio controls src={src} className="h-9 max-w-[240px]" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 text-[11px] text-[#B5B3AA]">
        <Film className="h-3.5 w-3.5 text-[#D97757]" />
        <span className="max-w-[180px] truncate">{media.name || "Video"}</span>
      </div>
      <video
        controls
        src={src}
        className="max-h-56 w-auto max-w-full rounded-xl bg-black"
      />
    </div>
  );
}

export function ChatApp() {
  const storedPin = useSyncExternalStore(
    subscribeToPin,
    getClientPinSnapshot,
    getServerPinSnapshot
  );
  const conversations = useSyncExternalStore(
    subscribeToConversations,
    getClientConversationsSnapshot,
    getServerConversationsSnapshot
  );

  const [sessionPin, setSessionPin] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  const hydrated = storedPin !== undefined;
  const pin = storedPin ?? sessionPin;

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [referenceTime, setReferenceTime] = useState<number>(0);

  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [isLoadingModels, setIsLoadingModels] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<MediaAttachment | null>(null);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [imageMode, setImageMode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const activeRequestRef = useRef<AbortController | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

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
    setIsSidebarOpen(false);
    setActiveConversationId(null);
    setModels([]);
    setSelectedModel("");
    setMessages([]);
    setInput("");
    setAttachment(null);
    setImageMode(false);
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

  function handleToggleSidebar() {
    setReferenceTime(getCurrentTimestamp());
    setIsSidebarOpen((prev) => !prev);
  }

  function handleNewChat() {
    if (isLoading) return;
    setActiveConversationId(null);
    setMessages([]);
    setInput("");
    setAttachment(null);
    setImageMode(false);
    setError(null);
    textareaRef.current?.focus();
  }

  function handleSelectConversation(id: string) {
    if (isLoading) return;
    const found = conversations.find((c) => c.id === id);
    if (!found) return;
    setActiveConversationId(found.id);
    setMessages(found.messages);
    setInput("");
    setAttachment(null);
    setImageMode(false);
    setError(null);
  }

  function handleDeleteConversation(id: string) {
    deleteConversation(conversations, id);
    if (activeConversationId === id) {
      setActiveConversationId(null);
      setMessages([]);
    }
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

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsProcessingMedia(true);
    setError(null);

    try {
      const processed = await processMediaFile(file);
      setAttachment(processed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not attach this file."
      );
    } finally {
      setIsProcessingMedia(false);
    }
  }

  async function handleToggleRecording() {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Voice recording requires HTTPS (or localhost) and microphone permission."
      );
      return;
    }

    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size === 0) return;

        setIsProcessingMedia(true);
        try {
          const audioAttachment = await processAudioBlob(blob);
          setAttachment(audioAttachment);
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Could not save voice message."
          );
        } finally {
          setIsProcessingMedia(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setError("Microphone access was denied. Please allow mic permission.");
    }
  }

  function handleStopGenerating() {
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
  }

  async function sendMessage(overrideText?: string) {
    if (!pin || isLoading || isProcessingMedia || isRecording) return;

    const textToSend = (overrideText ?? input).trim();
    const mediaToSend = overrideText ? undefined : attachment ?? undefined;
    const modeToSend: "chat" | "image" =
      !overrideText && imageMode ? "image" : "chat";

    if (!textToSend && !mediaToSend) return;

    const userMessage: ChatMessage = {
      id: createId(),
      role: "user",
      text: textToSend,
      attachment: mediaToSend,
    };

    const convId = activeConversationId ?? createId();
    const existingConv = conversations.find((c) => c.id === convId);
    const convTitle =
      existingConv?.title ?? deriveConversationTitle(userMessage);

    const nextMessages = [...messages, userMessage];
    setActiveConversationId(convId);
    setMessages(nextMessages);
    setInput("");
    setAttachment(null);
    setImageMode(false);
    setError(null);
    setIsLoading(true);

    const payloadMessages: ApiMessagePayload[] = nextMessages.map((msg) => ({
      role: msg.role,
      text: msg.text,
      ...(msg.attachment ? { attachment: msg.attachment } : {}),
      ...(msg.image && !msg.attachment ? { image: msg.image } : {}),
    }));

    const controller = new AbortController();
    activeRequestRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 55_000);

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
          mode: modeToSend,
          messages: payloadMessages,
        }),
        signal: controller.signal,
      });

      if (response.status === 401) {
        handleLock("Your PIN is no longer valid. Please enter the family PIN.");
        return;
      }

      const data = (await response.json().catch(() => ({}))) as ChatResponseBody;

      if (!response.ok || (!data.reply && !data.generatedImage && !data.generatedPdf)) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setMessages(messages);
        if (!existingConv) {
          setActiveConversationId(null);
        }
        if (!overrideText) {
          setInput(textToSend);
          setAttachment(mediaToSend ?? null);
          if (modeToSend === "image") setImageMode(true);
        }
        return;
      }

      const assistantMessage: ChatMessage = {
        id: createId(),
        role: "model",
        text: data.reply ?? "",
        generatedImage: data.generatedImage,
        generatedPdf: data.generatedPdf,
        sources: data.sources,
      };

      const completedMessages = [...nextMessages, assistantMessage];
      setMessages(completedMessages);

      const now = getCurrentTimestamp();
      setReferenceTime(now);
      const updatedConversation: Conversation = {
        id: convId,
        title: convTitle,
        messages: completedMessages,
        updatedAt: now,
      };
      upsertConversation(conversations, updatedConversation);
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
      if (!existingConv) {
        setActiveConversationId(null);
      }
      if (!overrideText) {
        setInput(textToSend);
        setAttachment(mediaToSend ?? null);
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
    !isProcessingMedia &&
    !isRecording &&
    (input.trim().length > 0 || attachment !== null);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#1E1E1D] text-[#ECEBE4]">
      {/* Conversations History Sidebar */}
      <ChatSidebar
        isOpen={isSidebarOpen}
        conversations={conversations}
        activeId={activeConversationId}
        referenceTime={referenceTime}
        onClose={() => setIsSidebarOpen(false)}
        onSelect={handleSelectConversation}
        onNewChat={handleNewChat}
        onDelete={handleDeleteConversation}
        onLock={() => handleLock()}
      />

      {/* Main Chat Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Minimalist Claude-style Header */}
        <header className="shrink-0 bg-[#1E1E1D]/90 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3 sm:px-5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleSidebar}
                aria-label="Toggle conversations"
                title="Conversations"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#B5B3AA] transition hover:bg-[#2B2A27] hover:text-[#FAF9F5]"
              >
                <PanelLeft className="h-[19px] w-[19px]" />
              </button>
              <span className="hidden font-serif text-lg font-medium tracking-tight text-[#FAF9F5] sm:inline">
                Family AI
              </span>
            </div>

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
                  Darija, العربية, Français, or English — attach photos, PDFs,
                  audio, or video.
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
                          {(message.attachment || message.image) && (
                            <div className={message.text ? "mb-2.5" : ""}>
                              <AttachmentView
                                attachment={message.attachment}
                                legacyImage={message.image}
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
                        {message.generatedImage && (
                          <div className="mb-3 inline-flex flex-col gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`data:${message.generatedImage.mimeType};base64,${message.generatedImage.data}`}
                              alt="Generated by Gemini"
                              className="max-h-96 w-auto rounded-2xl border border-[#383733] object-contain"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                message.generatedImage &&
                                downloadBase64Image(message.generatedImage)
                              }
                              className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-[#3B3A36] bg-[#262624] px-3 py-1.5 text-xs font-medium text-[#ECEBE4] transition hover:border-[#D97757]/60 hover:bg-[#2F2E2B]"
                            >
                              <Download className="h-3.5 w-3.5 text-[#D97757]" />
                              <span>Download Image</span>
                            </button>
                          </div>
                        )}

                        {message.generatedPdf && (
                          <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-[#3E3D39] bg-[#262624] p-3.5">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D97757]/15 text-[#D97757]">
                                <FileText className="h-5 w-5" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-[#FAF9F5]">
                                  {message.generatedPdf.title}.pdf
                                </p>
                                <p className="text-xs text-[#9C9A92]">
                                  Ready to save or print as PDF
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                message.generatedPdf &&
                                exportResponseToPdf(
                                  message.generatedPdf.content,
                                  message.generatedPdf.title,
                                  message.generatedImage
                                )
                              }
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#D97757] px-3 py-2 text-xs font-medium text-[#FAF9F5] transition hover:bg-[#E08466]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Download PDF</span>
                            </button>
                          </div>
                        )}

                        {message.text && <MarkdownMessage content={message.text} />}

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

                        <div className="mt-2 flex items-center gap-1 opacity-75 transition sm:opacity-0 sm:group-hover:opacity-100">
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

                          <button
                            type="button"
                            onClick={() =>
                              exportResponseToPdf(
                                message.text,
                                "Family AI",
                                message.generatedImage
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#9C9A92] transition hover:bg-[#2B2A27] hover:text-[#ECEBE4]"
                            title="Save as PDF"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>PDF</span>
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
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf,audio/*,video/*"
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
            />

            <div className="rounded-[24px] border border-[#3B3A36] bg-[#2B2A27] px-3.5 pt-3 pb-2.5 shadow-lg transition focus-within:border-[#52504A]">
              {/* Pending Attachment Preview */}
              {(attachment || isProcessingMedia) && (
                <div className="mb-2.5 flex items-center gap-2">
                  {isProcessingMedia ? (
                    <div className="flex h-12 items-center gap-2 rounded-2xl border border-[#3E3D39] bg-[#22211F] px-3 text-xs text-[#9C9A92]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#D97757]" />
                      Preparing file...
                    </div>
                  ) : (
                    attachment && (
                      <div className="relative inline-flex items-center gap-2 rounded-2xl border border-[#44433E] bg-[#22211F] p-1.5 pr-7">
                        {attachment.kind === "image" ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={`data:${attachment.mimeType};base64,${attachment.data}`}
                            alt="Preview"
                            className="h-12 w-12 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2E2D2A] text-[#D97757]">
                            {attachment.kind === "pdf" ? (
                              <FileText className="h-5 w-5" />
                            ) : attachment.kind === "audio" ? (
                              <Music className="h-5 w-5" />
                            ) : (
                              <Film className="h-5 w-5" />
                            )}
                          </div>
                        )}
                        <div className="max-w-[170px] truncate text-xs text-[#ECEBE4]">
                          {attachment.name || attachment.kind.toUpperCase()}
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachment(null)}
                          aria-label="Remove attachment"
                          className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1E1E1D] text-[#ECEBE4] ring-1 ring-[#4A4944] transition hover:bg-[#D97757] hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}

              <textarea
                ref={textareaRef}
                rows={1}
                dir="auto"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  isRecording
                    ? "Recording voice... tap Mic to stop"
                    : imageMode
                      ? "Describe the image you want to create..."
                      : "Reply to Gemini..."
                }
                disabled={isLoading || isRecording}
                className="max-h-36 min-h-[32px] w-full resize-none bg-transparent px-1 text-[15.5px] leading-relaxed text-[#FAF9F5] placeholder:text-[#8A8880] focus:outline-none disabled:opacity-60"
              />

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {/* Attach Photo / PDF / Audio / Video */}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isLoading || isProcessingMedia || isRecording}
                    aria-label="Attach photo, PDF, audio, or video"
                    title="Attach Photo, PDF, Audio, or Video"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[#A6A49C] transition hover:bg-[#383733] hover:text-[#FAF9F5] disabled:opacity-40"
                  >
                    <Plus className="h-[18px] w-[18px]" />
                  </button>

                  {/* Mobile Camera */}
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={isLoading || isProcessingMedia || isRecording}
                    aria-label="Take a photo"
                    title="Take a photo"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[#A6A49C] transition hover:bg-[#383733] hover:text-[#FAF9F5] disabled:opacity-40 sm:hidden"
                  >
                    <Camera className="h-[17px] w-[17px]" />
                  </button>

                  {/* Voice Mic Recorder */}
                  <button
                    type="button"
                    onClick={() => void handleToggleRecording()}
                    disabled={isLoading || isProcessingMedia}
                    aria-label={isRecording ? "Stop recording" : "Record voice"}
                    title={isRecording ? "Stop recording" : "Record voice message"}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition disabled:opacity-40 ${
                      isRecording
                        ? "animate-pulse bg-[#D9534F] text-white"
                        : "text-[#A6A49C] hover:bg-[#383733] hover:text-[#FAF9F5]"
                    }`}
                  >
                    <Mic className="h-[17px] w-[17px]" />
                  </button>

                  {/* Create Image Toggle */}
                  <button
                    type="button"
                    onClick={() => setImageMode((prev) => !prev)}
                    disabled={isLoading || isRecording}
                    aria-pressed={imageMode}
                    title="Create image"
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition disabled:opacity-40 ${
                      imageMode
                        ? "bg-[#D97757]/20 text-[#E59277] ring-1 ring-[#D97757]/50"
                        : "text-[#A6A49C] hover:bg-[#383733] hover:text-[#FAF9F5]"
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Image</span>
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
    </div>
  );
}
