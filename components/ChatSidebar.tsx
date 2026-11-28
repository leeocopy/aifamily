"use client";

import { Lock, MessageSquare, Plus, Trash2, X } from "lucide-react";
import { ClaudeLogo } from "@/components/ClaudeLogo";
import { groupConversationsByDate } from "@/lib/conversations";
import type { Conversation } from "@/lib/types";

interface ChatSidebarProps {
  isOpen: boolean;
  conversations: Conversation[];
  activeId: string | null;
  referenceTime: number;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onLock: () => void;
}

export function ChatSidebar({
  isOpen,
  conversations,
  activeId,
  referenceTime,
  onClose,
  onSelect,
  onNewChat,
  onDelete,
  onLock,
}: ChatSidebarProps) {
  const groups = groupConversationsByDate(conversations, referenceTime);

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] transition-opacity lg:hidden"
        />
      )}

      {/* Sidebar Drawer (mobile overlay, desktop collapsible rail) */}
      <aside
        aria-label="Conversations"
        className={`fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-[#2E2D2A] bg-[#191918] text-[#ECEBE4] transition-transform duration-200 ease-out lg:static lg:z-auto lg:shrink-0 ${
          isOpen
            ? "translate-x-0"
            : "-translate-x-full lg:hidden"
        }`}
      >
        {/* Top Brand + Close */}
        <div className="flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <ClaudeLogo className="h-5 w-5 text-[#D97757]" />
            <span className="font-serif text-lg font-medium tracking-tight text-[#FAF9F5]">
              Family AI
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[#9C9A92] transition hover:bg-[#2B2A27] hover:text-[#FAF9F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* New Chat CTA */}
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (window.innerWidth < 1024) onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-2xl border border-[#353430] bg-[#242320] px-3.5 py-2.5 text-sm font-medium text-[#FAF9F5] transition hover:border-[#494843] hover:bg-[#2C2B28]"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#D97757] text-[#FAF9F5]">
              <Plus className="h-3.5 w-3.5" />
            </span>
            <span>New chat</span>
          </button>
        </div>

        {/* Saved Conversations List */}
        <div className="flex-1 overflow-y-auto px-2.5 pb-4">
          {groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <MessageSquare className="mb-2.5 h-6 w-6 text-[#575650]" />
              <p className="text-xs text-[#8A8880]">
                Your conversations will appear here and stay saved on this
                device.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((group) => (
                <div key={group.label}>
                  <p className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-[#7D7B74]">
                    {group.label}
                  </p>
                  <ul className="space-y-0.5">
                    {group.items.map((conv) => {
                      const isActive = conv.id === activeId;
                      return (
                        <li key={conv.id} className="group relative flex items-center">
                          <button
                            type="button"
                            onClick={() => {
                              onSelect(conv.id);
                              if (window.innerWidth < 1024) onClose();
                            }}
                            dir="auto"
                            className={`w-full truncate rounded-xl py-2 pl-2.5 pr-9 text-left text-[13.5px] transition ${
                              isActive
                                ? "bg-[#2B2A27] font-medium text-[#FAF9F5]"
                                : "text-[#C5C3BA] hover:bg-[#232220] hover:text-[#FAF9F5]"
                            }`}
                          >
                            {conv.title}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(conv.id);
                            }}
                            aria-label={`Delete ${conv.title}`}
                            title="Delete chat"
                            className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-lg text-[#7D7B74] opacity-75 transition hover:bg-[#353430] hover:text-[#F29B98] sm:opacity-0 sm:group-hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[#2B2A27] p-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] text-[#7D7B74]">
              Saved locally on this device
            </span>
            <button
              type="button"
              onClick={onLock}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#9C9A92] transition hover:bg-[#2B2A27] hover:text-[#F29B98]"
              title="Lock and clear PIN"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Lock</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

