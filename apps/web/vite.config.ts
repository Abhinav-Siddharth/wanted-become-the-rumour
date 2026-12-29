import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const webRoot = fileURLToPath(new URL(".", import.meta.url));
const publicAssetsDir = join(webRoot, "public", "assets");

function scanAvailableAssets(dir: string, acc: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return acc;
  }
  for (const name of entries) {
    const fullPath = join(dir, name);
    let stats;
    try {
      stats = statSync(fullPath);
    } catch {
      continue;
    }
    if (stats.isDirectory()) {
      scanAvailableAssets(fullPath, acc);
    } else if (/\.(png|jpg|jpeg|webp|mp3|wav|ogg)$/i.test(name)) {
      const rel = relative(join(webRoot, "public"), fullPath).replace(/\\/g, "/");
      acc.push(`/${rel}`);
    }
  }
  return acc.sort();
}

const availableAssets = scanAvailableAssets(publicAssetsDir);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __WANTED_ASSET_MANIFEST__: JSON.stringify(availableAssets),
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8080",
      "/healthz": "http://127.0.0.1:8080",
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
});
