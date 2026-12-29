import { gzipSync } from "node:zlib";
import { scannerManifest } from "./scanner-manifest";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import retailPotatoPrices from "./api/retail-potato-prices.mjs";
import todayAi from "./api/today-ai.mjs";
import { createBuyerRequests } from "./server/buyer-requests.mjs";
import { createPublicListings } from "./server/public-listings.mjs";
import { VitePWA } from "vite-plugin-pwa";
import { createAuthHandler } from "./api/auth/[action].mjs";
import { createAdminHandler } from "./api/admin.mjs";
import { createLocalAgents } from "./server/local-agents.mjs";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const serverEnv = loadEnv(mode, process.cwd(), ["OPENROUTER_", "GROQ_", "VITE_SUPABASE_"]);
  const groqKey = serverEnv.GROQ_FREE_CONFIRMED === "true" ? serverEnv.GROQ_API_KEY : "";
  const publicEnv = loadEnv(mode, process.cwd(), "VITE_");
  const searchEnv = loadEnv(mode, process.cwd(), "BRAVE_");
  let agents: ReturnType<typeof createLocalAgents> | undefined;
  const admin = createAdminHandler({ url: publicEnv.VITE_SUPABASE_URL, key: publicEnv.VITE_SUPABASE_PUBLISHABLE_KEY });
  const localAdmin = createAdminHandler({ localAccess: true, snapshot: () => agents?.snapshot() || { localAccess: true, checkedAt: new Date().toISOString(), runs: [], events: [], monitoringAvailable: false } });
  const auth = createAuthHandler({ url: publicEnv.VITE_SUPABASE_URL, key: publicEnv.VITE_SUPABASE_PUBLISHABLE_KEY, origins: ["http://127.0.0.1:4176", "http://localhost:4176", "http://127.0.0.1:4182", "http://127.0.0.1:8080", "http://localhost:8080"] });
  return ({
  build: {
    target: "es2022",
    rollupOptions: {
      input: { index: path.resolve(__dirname, "index.html"), mobile: path.resolve(__dirname, "src/mobile/runtime.ts") },
      output: { entryFileNames: chunk => chunk.name === "mobile" ? "mobile-runtime.js" : "assets/[name]-[hash].js" },
    },
  },
  define: {
    __ML_ASSETS__: scannerManifest,
  },
  // Avoid a mid-form dev reload when the lazy scanner is first discovered.
  optimizeDeps: { include: ['onnxruntime-web/wasm'] },
  server: {
    host: "::",
    port: 8080,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8765",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8765",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  plugins: [
    react(),
    {
      name: "compressed-scanner",
      apply: "build",
      generateBundle() {
        if (mode !== "production") return;
        for (const fileName of ["models/potato_object_clip.onnx","ort-wasm-simd-threaded.wasm"]) {
          const raw = readFileSync(path.resolve("public", fileName));
          this.emitFile({ type: "asset", fileName: fileName + ".packed", source: gzipSync(raw) });
        }
      },
    },
    { name: "admin-api", configureServer(server) { server.middlewares.use("/api/admin", (req, res) => void localAdmin(req, res)); }, configurePreviewServer(server) { server.middlewares.use("/api/admin", (req, res) => void admin(req, res)); } },
    { name: "build-identity", generateBundle() {
      const fingerprint = (folders: string[]) => {
        const files: string[] = [], walk = (folder: string) => { for (const item of readdirSync(folder, { withFileTypes: true })) { const file = path.join(folder, item.name); if (item.isDirectory()) walk(file); else if (item.isFile()) files.push(file.replaceAll("\\", "/")); } };
        folders.forEach(walk);
        return createHash("sha256").update(JSON.stringify(files.sort().map(file => [file, createHash("sha256").update(readFileSync(file)).digest("hex")]))).digest("hex");
      };
      this.emitFile({ type: "asset", fileName: "build-info.json", source: JSON.stringify({ source: fingerprint(["src", "public"]), server: fingerprint(["api"]), mode, builtAt: new Date().toISOString(), accountsEnabled: publicEnv.VITE_ENABLE_ACCOUNTS === "true" }) });
    } },
    { name: "account-api", configureServer(server) { server.middlewares.use("/api/auth", (req, res) => { req.url = `/api/auth${req.url}`; void auth(req, res); }); }, configurePreviewServer(server) { server.middlewares.use("/api/auth", (req, res) => { req.url = `/api/auth${req.url}`; void auth(req, res); }); } },
    { name: "shared-local-listings", configureServer(server) {
      const file = process.env.ALUSATHI_LISTINGS_DB || ".local-data/public-listings.sqlite";
      const requests = createBuyerRequests(file);
      const handler = createPublicListings(file, { onPublish: (lot, preferences) => agents?.enqueue(lot, preferences) });
      agents = createLocalAgents(file, { groqKey, aiKey: serverEnv.OPENROUTER_API_KEY || "", searchKey: searchEnv.BRAVE_SEARCH_API_KEY || "" });
      server.httpServer?.once("close", () => { handler.close(); requests.close(); void agents?.close(); });
      server.middlewares.use((req,res,next) => req.url?.split("?")[0] === "/api/buyer-requests" ? void requests(req,res).catch(() => { res.statusCode=503; res.end(); }) : next());
      server.middlewares.use("/api/local-agents", (request, response) => void agents!.handle(request, response).catch(() => { response.statusCode = 503; response.end(JSON.stringify({ error: "unavailable" })); }));
      server.middlewares.use((request, response, next) => request.url?.split("?")[0].startsWith("/api/public-listings") ? void handler(request,response).catch(() => { response.statusCode=503; response.end(JSON.stringify({error:"unavailable"})); }) : next());
    } },
    {
      name: "today-ai",
      configureServer(server) { server.middlewares.use("/api/today-ai", (request, response) => todayAi(request, response, serverEnv)); },
      configurePreviewServer(server) { server.middlewares.use("/api/today-ai", (request, response) => todayAi(request, response, serverEnv)); },
    },
    {
      name: "retail-potato-prices",
      configureServer(server) { server.middlewares.use("/api/retail-potato-prices", retailPotatoPrices); },
      configurePreviewServer(server) { server.middlewares.use("/api/retail-potato-prices", retailPotatoPrices); },
    },
    {
      name: "marketplace-directory-index",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          if (request.url?.split("?")[0] === "/mobile-runtime.js") request.url = "/src/mobile/runtime.ts";
          if (/^\/marketplace\/?(?:\?.*)?$/.test(request.url || "")) {
            request.url = "/marketplace/index.html";
          }
          next();
        });
      },
    },
    {
      name: "clear-preview-worker-in-dev",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use("/sw.js", (_request, response) => {
          response.setHeader("Content-Type", "application/javascript");
          response.setHeader("Cache-Control", "no-store");
          response.end(`
            self.addEventListener("install", () => self.skipWaiting());
            self.addEventListener("activate", event => event.waitUntil((async () => {
              await self.registration.unregister();
              for (const client of await self.clients.matchAll({ type: "window" })) {
                await client.navigate(client.url);
              }
            })()));
          `);
        });
      },
    },
    {
      name: "serve-onnx-runtime-in-dev",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use("/ort-wasm-simd-threaded.mjs", (_request, response) => {
          response.setHeader("Content-Type", "text/javascript");
          response.end(readFileSync(path.resolve(__dirname, "public/ort-wasm-simd-threaded.mjs")));
        });
      },
    },
    VitePWA({
      disable: mode === "mobile",
      registerType: "autoUpdate",
      includeAssets: ["alusathi-icon.svg", "pwa-192x192.png", "pwa-512x512.png", "robots.txt"],
      manifest: {
        name: "AluSathi FieldWatch",
        short_name: "AluSathi",
        description: "Potato photo checks and field care for Bangladesh's Farmers, in Bangla.",
        theme_color: "#112a20",
        background_color: "#f7f1df",
        display: "standalone",
        orientation: "portrait",
        scope: "/",
        start_url: "/",
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        importScripts: ["/push-events.js", "/ml-cache-cleanup.js"],
        navigateFallbackDenylist: [/^\/marketplace(?:\/|$)/],
        globPatterns: ["**/*.{js,mjs,css,html,ico,svg,woff2,ttf,json}"],
        // WOFF2 retains every glyph; keep TTF URLs as network fallbacks, not duplicate offline downloads.
        globIgnores: ["assets/Evidence-*","assets/Business-*","evidence*.json","fonts/*.ttf", "marketplace/fonts/anek-bangla-bn-latin.woff2"],
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === self.location.origin && (/^\/models\/.*\.(onnx|onnx\.packed|json)$/.test(url.pathname) || /^\/ort-wasm.*\.(wasm|wasm\.packed|mjs)$/.test(url.pathname)),
            handler: "CacheFirst",
            options: { cacheName: "ml-assets-v2", cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 12 } },
          },
          {
            urlPattern: ({ url }) => url.origin === self.location.origin && /\.(png|webp)$/.test(url.pathname),
            handler: "StaleWhileRevalidate",
            options: { cacheName: "images", expiration: { maxEntries: 40 }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: /^https:\/\/(api|geocoding-api)\.open-meteo\.com\/.*/i,
            handler: "NetworkFirst",
            options: {
              cacheName: "api-cache",
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60 * 24, // 24 hours
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "font-cache",
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    conditions: ["onnxruntime-web-use-extern-wasm"],
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  });
});
