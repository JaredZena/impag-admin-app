/// <reference types="vitest" />
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { fileURLToPath } from "url";
import tsconfigPaths from "vite-tsconfig-paths";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => ({
  server: {
    proxy: {
      "/api": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/products": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
      "/categories": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
      "/suppliers": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
      "/variants": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
      "/quotations": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
      "/tasks": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
      "/task-categories": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
      "/task-users": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
      "/campaigns": {
        target: "https://jviqbiahqd.us-east-1.awsapprunner.com",
        changeOrigin: true,
        secure: true,
      },
    },
    hmr: {
      overlay: true,
    },
    watch: {
      usePolling: true,
    },
  },
  plugins: [react(), tsconfigPaths()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  optimizeDeps: {
    force: true,
  },
  build: {
    sourcemap: true,
  },
  test: {
    globals: true,
    // e2e/ belongs to Playwright (npm run test:e2e).
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    environment: 'happy-dom',
    setupFiles: ['./src/test/setup.ts'],
    typecheck: {
      tsconfig: './tsconfig.json'
    },
    coverage: {
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'src/test/', 'src/assets/', 'src/lib/']
    }
  }
}));
