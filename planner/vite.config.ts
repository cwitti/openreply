import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  base: "/planner-ui/",
  plugins: [tailwindcss(), react()],
  resolve: { dedupe: ["react", "react-dom"], alias: { "@": path.resolve(import.meta.dirname, "src") } },
  build: { outDir: "../public/planner-ui", emptyOutDir: true },
})
