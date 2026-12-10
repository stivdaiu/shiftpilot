import { tool } from "ai";
import { z } from "zod";

// The policy agent's tool, separate from the database so the eval script can run it
// with an in-memory handbook. The app wires it to the real search in policy-tools.ts.
// Each section gets a short reference (S1, S2, …) that the answer cites, and the chat
// shows those references as sources. The numbers keep counting across searches in one reply.

export type HandbookSource = {
  ref: string;
  document: string;
  section: string | null;
  text: string;
};
export type SearchHandbookResult = { sources: HandbookSource[]; note?: string };
export type SearchHit = {
  documentTitle: string;
  section: string | null;
  content: string;
};

export function searchHandbookTool(
  search: (query: string) => Promise<SearchHit[]>,
) {
  let counter = 0;
  return tool({
    description:
      "Search the company's staff handbook and policies. Returns the most relevant sections, each with a ref like S1. " +
      "Write the query as a few keywords the handbook would use (e.g. 'sick leave doctor note', 'overtime pay rate'), not the whole question. " +
      "If the results don't answer the question, search once more with other words or in the other language (English/Albanian).",
    inputSchema: z.object({
      query: z.string().min(2).max(200).describe("Short search keywords"),
    }),
    execute: async ({ query }): Promise<SearchHandbookResult> => {
      try {
        const hits = await search(query);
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
  });
}
