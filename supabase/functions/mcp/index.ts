// Bank Ledger's MCP server (docs/mcp.md): lets Claude or ChatGPT read and change one ledger as the
// person who approved it. POST / is MCP; /oauth/* and /.well-known/* are its own OAuth 2.1 server.
//
// It accepts one credential, an access token it issued itself (blma_…). A Supabase session, a
// scraper token or an API key gets the same 401 as nothing at all, and its tokens mean nothing to
// any other endpoint.

import { withSentry } from "../_shared/sentry.ts";
import { handler } from "./server.ts";

Deno.serve(withSentry("mcp", handler));
