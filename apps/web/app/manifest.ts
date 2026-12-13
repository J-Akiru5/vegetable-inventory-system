import type { MetadataRoute } from "next";

const ICON = {
  src: "/icon-192.png",
  sizes: "192x192",
  type: "image/png",
} as const;

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Vegetable Inventory",
    short_name: "Veg Stock",
    description: "A local-first ledger for a small vegetable stall.",
    start_url: "/",
    scope: "/",
    // Standalone is the floor; Chrome on desktop may opt into the window
    // controls overlay where the installed window supports it.
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    background_color: "#f4f1e6",
    theme_color: "#2f5d3a",
    orientation: "portrait-primary",
    categories: ["business", "productivity", "utilities"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Receive stock",
        short_name: "Receive",
        description: "Book a delivery into the ledger.",
        url: "/receive",
        icons: [ICON],
      },
      {
        name: "Inventory",
        short_name: "Inventory",
        description: "Everything on hand, by product and lot.",
        url: "/inventory",
        icons: [ICON],
      },
    ],
  };
}
