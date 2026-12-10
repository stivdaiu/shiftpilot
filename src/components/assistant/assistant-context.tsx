"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { loadAssistantHistory } from "@/app/(app)/time-off/assistant/actions";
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
  /** Start a new, empty conversation (the old one stays saved for 30 days). */
  newChat: () => void;
  /** Messages loaded from an earlier visit (their "Send request" cards can't be sent again). */
  pastIds: Set<string>;
  /** The full-page assistant hides the floating button while it's on screen. */
  setOnFullPage: (value: boolean) => void;
  onFullPage: boolean;
};

const AssistantContext = createContext<AssistantContextValue | null>(null);

// This browser remembers which conversation it's in, so "New chat" survives a refresh.
const STORAGE_KEY = "shiftpilot-assistant-conversation";
const remembered = () => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};
const remember = (id: string) => {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // private mode etc.: it just won't survive a refresh
  }
};

// Lives in the app layout, so ONE conversation is shared by the floating panel,
// the dashboard card and the full page, and it survives moving between pages.
// The conversation is saved on the server; after a refresh the latest one is loaded again.
export function AssistantProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  // Which conversation new messages belong to. Set from the saved history, or new.
  const conversationRef = useRef<string | null>(null);
  const [transport] = useState(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        // Send only the new message: the server reads the earlier ones from the database.
        prepareSendMessagesRequest: ({ messages, body }) => ({
          body: {
            conversationId: body?.conversationId,
            message: messages.at(-1),
          },
        }),
      }),
  );
  const chat = useChat({ transport });
  const [pastIds, setPastIds] = useState<Set<string>>(() => new Set());
  const [isOpen, setIsOpen] = useState(false);
  const [onFullPage, setOnFullPage] = useState(false);
  const busy = chat.status === "submitted" || chat.status === "streaming";

  const { sendMessage, setMessages, stop } = chat;

  // Load the latest saved conversation once. If the user already started chatting, keep that.
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadAssistantHistory(remembered()).then((saved) => {
      if (cancelled || conversationRef.current || !saved.conversationId) return;
      conversationRef.current = saved.conversationId;
      remember(saved.conversationId);
      setPastIds(new Set(saved.messages.map((m) => m.id)));
      setMessages(saved.messages);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, setMessages]);

  const ask = useCallback(
    (question: string) => {
      const text = question.trim().slice(0, 1000);
      if (!text || busy) return;
      if (!conversationRef.current) {
        conversationRef.current = crypto.randomUUID();
        remember(conversationRef.current);
      }
      sendMessage(
        { text },
        { body: { conversationId: conversationRef.current } },
      );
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
  const newChat = useCallback(() => {
    stop();
    conversationRef.current = crypto.randomUUID();
    remember(conversationRef.current);
    setPastIds(new Set());
    setMessages([]);
  }, [stop, setMessages]);

  const value = useMemo(
    () => ({
      enabled,
      chat,
      busy,
      isOpen: isOpen && !onFullPage,
      open,
      close,
      ask,
      newChat,
      pastIds,
      setOnFullPage,
      onFullPage,
    }),
    [
      enabled,
      chat,
      busy,
      isOpen,
      onFullPage,
      open,
      close,
      ask,
      newChat,
      pastIds,
    ],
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
