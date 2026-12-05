# Calibre Direct MCP connection

Production candidate: `https://calibreco.com.au/mcp-direct` (after deployment).
Discovery: `/.well-known/oauth-protected-resource/mcp-direct`.

This separately owned Vercel route bypasses Lovable-generated routing and preserves the existing installed MCP SDK, Supabase OAuth issuer, user identity, permissions, world ownership checks and complete tool catalogue. It does not create a separate authentication provider or change the old /mcp endpoint. Lovable usage metrics remain optional and are not required for requests.

Acceptance checks:
- Unauthenticated request returns 401 with a Bearer challenge referencing the direct metadata path.
- Direct resource metadata resolves to the exact endpoint and current Supabase issuer.
- Connect as a new client with OAuth and inspect initialize / tools/list / list_worlds / get_mcp_access_report.
- Test a user-scoped write only after explicit approval and confirm no cross-world or paid-tool permission changes.
- If authorization completes but tool discovery still fails, collect the client's exact error and compare protocol responses, schema size and OAuth resource binding. Do not weaken audience or owner checks to force a connection.
