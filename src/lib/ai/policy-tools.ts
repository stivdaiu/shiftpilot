import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { embeddingsConfigured } from "@/lib/ai/model";
import { searchHandbook } from "@/lib/handbook/server";
import { searchHandbookTool } from "@/lib/ai/policy-agent";

export type {
  HandbookSource,
  SearchHandbookResult,
} from "@/lib/ai/policy-agent";

// The policy agent's tools in the app: the handbook search runs as the logged-in user,
// so it only ever sees their own company's handbook (hybrid search from Step 13A).
export function policyTools() {
  if (!embeddingsConfigured()) {
    return {
      search_handbook: tool({
        description:
          "Search the company's staff handbook. (Not set up on this server.)",
        inputSchema: z.object({ query: z.string() }),
        execute: async () => ({
          sources: [],
          note: "Handbook search isn't set up on this server. Tell the user to ask HR.",
        }),
      }),
    };
  }
  return {
    search_handbook: searchHandbookTool((query) => searchHandbook(query, 5)),
  };
}
