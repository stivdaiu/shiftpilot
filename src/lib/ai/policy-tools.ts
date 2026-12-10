import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { embeddingsConfigured } from "@/lib/ai/model";
import { searchHandbook } from "@/lib/handbook/server";

// The policy agent's tool: search the company handbook (hybrid search from Step 13A).
// Runs as the logged-in user, so it only ever sees their own company's handbook.
// Each section gets a short reference (S1, S2, …) that the answer cites, and the chat
// shows those references as sources. The numbers keep counting across searches in one reply.

export type HandbookSource = {
  ref: string;
  document: string;
  section: string | null;
  text: string;
};
export type SearchHandbookResult = { sources: HandbookSource[]; note?: string };

export function policyTools() {
  let counter = 0;
  return {
    search_handbook: tool({
      description:
        "Search the company's staff handbook and policies. Returns the most relevant sections, each with a ref like S1. " +
        "Write the query as a few keywords the handbook would use (e.g. 'sick leave doctor note', 'overtime pay rate'), not the whole question. " +
        "If the results don't answer the question, search once more with other words or in the other language (English/Albanian).",
      inputSchema: z.object({
        query: z.string().min(2).max(200).describe("Short search keywords"),
      }),
      execute: async ({ query }): Promise<SearchHandbookResult> => {
        if (!embeddingsConfigured())
          return {
            sources: [],
            note: "Handbook search isn't set up on this server. Tell the user to ask HR.",
          };
        try {
          const hits = await searchHandbook(query, 5);
          if (hits.length === 0)
            return {
              sources: [],
              note: "The company hasn't uploaded a handbook yet. Tell the user to ask HR.",
            };
          return {
            sources: hits.map((h) => ({
              ref: `S${++counter}`,
              document: h.documentTitle,
              section: h.section,
              text: h.content,
            })),
          };
        } catch {
          return {
            sources: [],
            note: "The handbook search failed. Tell the user to try again later or ask HR.",
          };
        }
      },
    }),
  };
}
