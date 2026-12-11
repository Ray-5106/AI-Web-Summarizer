import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, calls to /api go to the Express backend on port 5000,
// so the frontend never has to hardcode the backend address.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:5000"
    }
  }
});
