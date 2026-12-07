import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/data": "http://localhost:3001",
      "/photo": "http://localhost:3001",
      "/backup": "http://localhost:3001",
      "/health": "http://localhost:3001",
    },
  },
});
