// Vercel function for GET /api/architect/status (see server/architect-proxy.ts).
// Relative imports under api/ need the .js extension: Vercel runs these files unbundled as ESM.
import { handleArchitectStatus, readArchitectProxyConfig } from "../../server/architect-proxy.js";

export function GET(request: Request): Response {
  return handleArchitectStatus(request, readArchitectProxyConfig(process.env));
}
