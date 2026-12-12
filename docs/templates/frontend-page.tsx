"use client";

import { useEffect, useState } from "react";

type Item = { id: string; name: string };

export default function TemplatePage() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/template")
      .then(async (response) => {
        if (!response.ok) throw new Error("Request failed");
        return (await response.json()) as { items: Item[] };
      })
      .then((data) => {
        if (!cancelled) setItems(data.items);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load this list.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return <p className="border-l-2 border-beet pl-3 text-sm text-beet">{error}</p>;
  }
  if (!items) {
    return <div className="h-24 animate-pulse border border-line bg-raised/60" />;
  }
  if (items.length === 0) {
    return <p className="text-sm text-muted">Nothing here yet.</p>;
  }

  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((item) => (
        <li key={item.id} className="py-3 text-sm">
          {item.name}
        </li>
      ))}
    </ul>
  );
}
