// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { loadEnv, type ConfigEnv } from "vite";
import { workflow } from "workflow/vite";
import path from 'node:path';
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";

// Server routes need non-VITE_ env vars (e.g. SUPABASE_SERVICE_ROLE_KEY).
// The wrapper already injects VITE_* vars for client code; this loads the
// rest into process.env for server-side code only — never into envDefine.
const serverEnv = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");
Object.assign(process.env, serverEnv);

const calibreConfig = defineConfig({
  // Vercel requires its own Nitro preset; keep the existing cPanel build as a fallback.
  nitro: process.env.VERCEL === "1"
    ? { preset: "vercel" }
    : { preset: "node-server", output: { dir: ".output", serverDir: ".output/server", publicDir: ".output/public" } },
  vite: {
    plugins: [mcpPlugin()],
    resolve: { alias: [
      { find: 'entities/lib/decode.js', replacement: path.resolve(process.cwd(), 'node_modules/entities/lib/decode.js') },
      { find: 'entities/lib/encode.js', replacement: path.resolve(process.cwd(), 'node_modules/entities/lib/encode.js') },
      { find: /^entities$/, replacement: path.resolve(process.cwd(), 'node_modules/entities') },
    ] },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});

// Workflow transforms must precede the framework plugins installed by Lovable.
export default async (env: ConfigEnv) => {
  const config = await calibreConfig(env);
  return { ...config, plugins: [workflow(), ...(config.plugins ?? [])] };
};
