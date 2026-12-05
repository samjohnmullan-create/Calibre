# Native MCP discovery profiles

Production logs on Dec 5, 2026 confirmed a valid authenticated initialize and 158-tool tools/list response with HTTP 200, followed by no observed tool calls. Client acceptance is unverified; the full manifest is a possible compatibility issue.

- /mcp-native: compact initial catalogue with core read actions and search/describe/run tools. All actions available to the current OAuth caller remain discoverable on demand. The new generic action is conservatively annotated destructive and open-world, requires explicit approval, and still runs the original action's argument validation and permission/approval checks.
- /mcp-native-full: complete typed tool catalogue, for clients that can load it. Separate resource metadata and matching OAuth challenge.
- /mcp and /mcp-direct: unchanged.

Client setup: refresh the existing Native plugin after production deployment. Verify list_worlds and search_calibre_tools, then a read action. Verify a user-approved write separately. Do not mark the client connected based on HTTP discovery alone. Logs report only count, size, profile and safe action names; no tokens or world content.
