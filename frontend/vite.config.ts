import { defineConfig, type Connect, type Plugin } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

// Mirrors the /privacy rewrite in vercel.json for local dev and preview.
const rewritePrivacy: Connect.NextHandleFunction = (req, _res, next) => {
  if (req.url === "/privacy") req.url = "/privacy.html";
  next();
};
const privacyRoute: Plugin = {
  name: "privacy-route",
  configureServer: (server) => void server.middlewares.use(rewritePrivacy),
  configurePreviewServer: (server) =>
    void server.middlewares.use(rewritePrivacy),
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), privacyRoute],
  server: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    },
  },
});
