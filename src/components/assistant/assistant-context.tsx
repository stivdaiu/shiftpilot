"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { AssistantPanel } from "./assistant-panel";

type Chat = ReturnType<typeof useChat>;

type AssistantContextValue = {
  enabled: boolean;
  chat: Chat;
  busy: boolean;
  isOpen: boolean;
  /** Open the side panel; with a question, send it right away. */
  open: (question?: string) => void;
  close: () => void;
  /** Send a message in the current conversation. */
  ask: (question: string) => void;
  /** The full-page assistant hides the floating button while it's on screen. */
  setOnFullPage: (value: boolean) => void;
  onFullPage: boolean;
};

const AssistantContext = createContext<AssistantContextValue | null>(null);

// Lives in the app layout, so ONE conversation is shared by the floating panel,
// the dashboard card and the full page, and it survives moving between pages.
export function AssistantProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  const [transport] = useState(
    () => new DefaultChatTransport({ api: "/api/chat" }),
  );
  const chat = useChat({ transport });
  const [isOpen, setIsOpen] = useState(false);
  const [onFullPage, setOnFullPage] = useState(false);
  const busy = chat.status === "submitted" || chat.status === "streaming";

  const { sendMessage } = chat;
  const ask = useCallback(
    (question: string) => {
      const text = question.trim().slice(0, 1000);
      if (text && !busy) sendMessage({ text });
    },
    [busy, sendMessage],
  );
  const open = useCallback(
    (question?: string) => {
      setIsOpen(true);
      if (question) ask(question);
    },
    [ask],
  );
  const close = useCallback(() => setIsOpen(false), []);

  const value = useMemo(
    () => ({
      enabled,
      chat,
      busy,
      isOpen: isOpen && !onFullPage,
      open,
      close,
      ask,
      setOnFullPage,
      onFullPage,
    }),
    [enabled, chat, busy, isOpen, onFullPage, open, close, ask],
  );

  return (
    <AssistantContext value={value}>
      {children}
      {enabled && <AssistantPanel />}
    </AssistantContext>
  );
}

export function useAssistant() {
  const value = useContext(AssistantContext);
  if (!value)
    throw new Error("useAssistant must be used inside <AssistantProvider>");
  return value;
}
