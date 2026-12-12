import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vegetable Inventory",
    short_name: "Veg Stock",
    description: "A local-first ledger for a small vegetable stall.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f1e6",
    theme_color: "#2f5d3a",
    orientation: "portrait",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
