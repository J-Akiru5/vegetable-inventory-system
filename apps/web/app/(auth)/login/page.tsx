"use client";

import { Leaf } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export default function LoginPage() {
  const router = useRouter();
  const pinRef = useRef<HTMLInputElement>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pinRef.current?.focus();
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!response.ok) {
        setError("That PIN does not match. Try again.");
        setBusy(false);
        return;
      }
      const next = new URLSearchParams(window.location.search).get("next");
      const target = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
      router.push(target);
      router.refresh();
    } catch {
      setError("The local server did not answer. Check that it is running.");
      setBusy(false);
    }
  }

  return (
    <main className="min-h-dvh bg-paper lg:grid lg:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden overflow-hidden bg-leaf-deep px-12 py-10 text-paper lg:flex lg:flex-col lg:justify-between">
        <div className="paper-grid absolute inset-0 opacity-20" aria-hidden="true" />
        <div className="relative flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-celery text-leaf-deep">
            <Leaf size={18} strokeWidth={1.8} />
          </span>
          <div>
            <div className="font-display text-lg leading-none">Vegetable Inventory</div>
            <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-paper/55">
              Local ledger · v0.1.0
            </div>
          </div>
        </div>

        <div className="relative max-w-lg">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-celery">
            Market ledger
          </p>
          <h1 className="mt-4 font-display text-5xl leading-[1.04] tracking-[-0.02em]">
            Fresh stock,
            <br />
            counted.
          </h1>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-paper/70">
            Receive crates, record what spoiled, and know what is left — even when the signal drops.
          </p>
        </div>

        <div className="relative grid grid-cols-3 gap-4 border-t border-paper/15 pt-5 font-mono text-[10px] uppercase tracking-[0.14em] text-paper/45">
          <span>Ledger first</span>
          <span>Kilograms &amp; pieces</span>
          <span>Works offline</span>
        </div>
      </section>

      <section className="flex min-h-dvh flex-col px-6 py-8 sm:px-10 lg:justify-center lg:px-16">
        <div className="mb-12 flex items-center gap-2.5 lg:hidden">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-leaf text-celery">
            <Leaf size={16} strokeWidth={1.8} />
          </span>
          <div className="font-display text-base">Vegetable Inventory</div>
        </div>

        <div className="w-full max-w-sm">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
            Staff access
          </p>
          <h2 className="mt-3 font-display text-3xl tracking-[-0.02em]">Enter the stall PIN</h2>
          <p className="mt-2 text-sm text-ink-soft">
            Four digits. The session lasts seven days on this device.
          </p>

          <form onSubmit={submit} className="mt-8">
            <label
              htmlFor="pin"
              className="mb-2 block font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft"
            >
              PIN
            </label>
            <input
              ref={pinRef}
              id="pin"
              name="pin"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
              className="h-14 w-full rounded border border-line bg-raised px-4 font-mono text-2xl tracking-[0.35em] text-ink shadow-sm outline-none transition focus:border-leaf"
              placeholder="••••"
            />
            {error ? (
              <p role="alert" className="mt-3 text-sm text-beet">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="mt-5 flex h-12 w-full items-center justify-center rounded bg-leaf px-4 text-sm font-semibold text-paper transition hover:bg-leaf-deep disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "Checking…" : "Open the ledger"}
            </button>
          </form>

          <p className="mt-8 border-t border-line pt-4 font-mono text-[10px] leading-relaxed text-ink-soft">
            Local demo PIN <span className="text-ink">2468</span>. Change <code>APP_PIN</code> in{" "}
            <code>.env.local</code> before using real stock.
          </p>
        </div>
      </section>
    </main>
  );
}
