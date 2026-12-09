"use client";

import { useEffect } from "react";
import { useAssistant } from "./assistant-context";
import { ChatView } from "./chat-view";

// The assistant page: the same conversation as the panel, but full size.
// While this page is open, the floating button is hidden.
export function FullPageChat() {
  const { setOnFullPage } = useAssistant();
  useEffect(() => {
    setOnFullPage(true);
    return () => setOnFullPage(false);
  }, [setOnFullPage]);
  return <ChatView variant="page" />;
}
