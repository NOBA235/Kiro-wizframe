// Vercel function for POST /api/architect/stream (see server/architect-proxy.ts).
// The key is read from the project's GENUI_LLM_API_KEY environment variable on the server.
// Relative imports under api/ need the .js extension: Vercel runs these files unbundled as ESM.
import { handleArchitectStream, readArchitectProxyConfig } from "../../server/architect-proxy.js";

export function POST(request: Request): Promise<Response> {
  return handleArchitectStream(request, readArchitectProxyConfig(process.env));
}
