"use client";

import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { AuthProvider } from "./auth-provider";
import { LanguageProvider } from "./language-provider";
import { type ThemeChoice, ThemeProvider } from "./theme-provider";

export function AppProviders({
  initialLocale,
  initialTheme,
  children,
}: {
  initialLocale: Locale;
  initialTheme: ThemeChoice;
  children: ReactNode;
}) {
  return (
    <ThemeProvider initialTheme={initialTheme}>
      <LanguageProvider initialLocale={initialLocale}>
        <AuthProvider>{children}</AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
