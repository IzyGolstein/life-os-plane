import path from "node:path";
import type { ClientRequest } from "node:http";
import * as dotenv from "dotenv";
import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

dotenv.config({ path: path.resolve(__dirname, ".env") });

const disabledLifeOsValues = new Set(["0", "false", "off"]);
const isLifeOsMode = !disabledLifeOsValues.has((process.env.VITE_LIFE_OS_PLANE_MODE ?? "").toLowerCase());
const lifeOsBridgeTarget = process.env.VITE_LIFE_OS_BRIDGE_TARGET || (isLifeOsMode ? "http://127.0.0.1:8765" : undefined);
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || (isLifeOsMode ? lifeOsBridgeTarget : undefined);
const apiProxyOrigin = apiProxyTarget ? new URL(apiProxyTarget).origin : undefined;

type ProxyServerWithRequestHook = {
  on: (event: "proxyReq", listener: (proxyReq: ClientRequest) => void) => void;
};

// Expose only vars starting with VITE_
const viteEnv = Object.keys(process.env)
  .filter((k) => k.startsWith("VITE_"))
  .reduce<Record<string, string>>((a, k) => {
    a[k] = process.env[k] ?? "";
    return a;
  }, {});

export default defineConfig(() => ({
  define: {
    "process.env": JSON.stringify(viteEnv),
  },
  build: {
    assetsInlineLimit: 0,
  },
  plugins: [reactRouter(), tsconfigPaths({ projects: [path.resolve(__dirname, "tsconfig.json")] })],
  resolve: {
    alias: {
      // Next.js compatibility shims used within web
      "next/link": path.resolve(__dirname, "app/compat/next/link.tsx"),
      "next/navigation": path.resolve(__dirname, "app/compat/next/navigation.ts"),
      "next/script": path.resolve(__dirname, "app/compat/next/script.tsx"),
      "@plane/types": path.resolve(__dirname, "../../packages/types/src/index.ts"),
    },
    dedupe: ["react", "react-dom", "@headlessui/react"],
  },
  server: {
    host: "127.0.0.1",
    proxy:
      apiProxyTarget || lifeOsBridgeTarget
        ? {
            ...(apiProxyTarget
              ? {
                  "/api": {
                    target: apiProxyTarget,
                    changeOrigin: true,
                  },
                  "/auth": {
                    target: apiProxyTarget,
                    changeOrigin: true,
                    autoRewrite: true,
                    configure: (proxy: ProxyServerWithRequestHook) => {
                      proxy.on("proxyReq", (proxyReq) => {
                        if (!apiProxyOrigin) return;
                        proxyReq.setHeader("origin", apiProxyOrigin);
                        proxyReq.setHeader("referer", `${apiProxyOrigin}/`);
                      });
                    },
                  },
                }
              : {}),
            ...(lifeOsBridgeTarget
              ? {
                  "/life-api": {
                    target: lifeOsBridgeTarget,
                    changeOrigin: true,
                    rewrite: (proxyPath: string) => proxyPath.replace(/^\/life-api/, "/api"),
                  },
                  "/life-files": {
                    target: lifeOsBridgeTarget,
                    changeOrigin: true,
                  },
                }
              : {}),
          }
        : undefined,
  },
  // No SSR-specific overrides needed; alias resolves to ESM build
}));
