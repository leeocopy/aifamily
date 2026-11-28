import type { ChatMessage, Conversation } from "@/lib/types";

const CONVERSATIONS_STORAGE_KEY = "family_ai_conversations_v1";
const CONVERSATIONS_CHANGE_EVENT = "family-ai-conversations-change";
const MAX_CONVERSATIONS = 40;

const EMPTY_LIST: Conversation[] = [];

let cachedRaw: string | null = null;
let cachedParsed: Conversation[] = EMPTY_LIST;

export function subscribeToConversations(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(CONVERSATIONS_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CONVERSATIONS_CHANGE_EVENT, callback);
  };
}

export function getClientConversationsSnapshot(): Conversation[] {
  try {
    const raw = window.localStorage.getItem(CONVERSATIONS_STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedParsed;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_LIST;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      cachedParsed = EMPTY_LIST;
      return cachedParsed;
    }
    cachedParsed = (parsed as Conversation[]).sort(
      (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
    );
    return cachedParsed;
  } catch {
    return EMPTY_LIST;
  }
}

export function getServerConversationsSnapshot(): Conversation[] {
  return EMPTY_LIST;
}

export function deriveConversationTitle(message: ChatMessage): string {
  const cleaned = message.text.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    const kind = message.attachment?.kind;
    if (kind === "pdf") return message.attachment?.name || "PDF document";
    if (kind === "audio") return "Voice message";
    if (kind === "video") return message.attachment?.name || "Video clip";
    if (kind === "image" || message.image) return "Photo chat";
    return "New conversation";
  }
  if (cleaned.length <= 44) return cleaned;
  return `${cleaned.slice(0, 44).trimEnd()}...`;
}

export function saveConversations(conversations: Conversation[]): void {
  const trimmed = [...conversations]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_CONVERSATIONS);

  try {
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(CONVERSATIONS_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = trimmed;
    window.dispatchEvent(new Event(CONVERSATIONS_CHANGE_EVENT));
    return;
  } catch {
    // Fallback if base64 images exceed localStorage ~5MB quota: strip images from older chats
  }

  try {
    const stripped = trimmed.map((conv, index) => ({
      ...conv,
      messages: conv.messages.map((msg) =>
        index === 0
          ? msg
          : {
              ...msg,
              image: undefined,
              attachment: undefined,
              generatedImage: undefined,
            }
      ),
    }));
    const serialized = JSON.stringify(stripped);
    window.localStorage.setItem(CONVERSATIONS_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = stripped;
    window.dispatchEvent(new Event(CONVERSATIONS_CHANGE_EVENT));
  } catch {
    // Ignore if storage is completely unavailable
  }
}

export function getCurrentTimestamp(): number {
  return Date.now();
}

export function upsertConversation(
  existing: Conversation[],
  conversation: Omit<Conversation, "updatedAt"> & { updatedAt?: number }
): Conversation[] {
  const stamped: Conversation = {
    ...conversation,
    updatedAt: conversation.updatedAt ?? Date.now(),
  };
  const filtered = existing.filter((c) => c.id !== stamped.id);
  const next = [stamped, ...filtered];
  saveConversations(next);
  return next;
}

export function deleteConversation(
  existing: Conversation[],
  id: string
): Conversation[] {
  const next = existing.filter((c) => c.id !== id);
  saveConversations(next);
  return next;
}

export interface ConversationGroup {
  label: string;
  items: Conversation[];
}

export function groupConversationsByDate(
  conversations: Conversation[],
  nowMs: number
): ConversationGroup[] {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - 86_400_000;
  const weekAgoMs = todayMs - 7 * 86_400_000;

  const groups: Record<string, Conversation[]> = {
    Today: [],
    Yesterday: [],
    "Previous 7 Days": [],
    Older: [],
  };

  for (const conv of conversations) {
    if (conv.updatedAt >= todayMs) {
      groups.Today.push(conv);
    } else if (conv.updatedAt >= yesterdayMs) {
      groups.Yesterday.push(conv);
    } else if (conv.updatedAt >= weekAgoMs) {
      groups["Previous 7 Days"].push(conv);
    } else {
      groups.Older.push(conv);
    }
  }

  return Object.entries(groups)
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}
