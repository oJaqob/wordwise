import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: { target: "es2022", rollupOptions: { input: "taskpane.html" } },
  server: { port: 3000 },
});
