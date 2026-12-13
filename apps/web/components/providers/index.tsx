"use client";

import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { AuthProvider } from "./auth-provider";
import { LanguageProvider } from "./language-provider";
import { type ThemeChoice, ThemeProvider } from "./theme-provider";

export function AppProviders({
  initialLocale,
  initialTheme,
  hasSavedLocale = true,
  children,
}: {
  initialLocale: Locale;
  initialTheme: ThemeChoice;
  hasSavedLocale?: boolean;
  children: ReactNode;
}) {
  return (
    <ThemeProvider initialTheme={initialTheme}>
      <LanguageProvider initialLocale={initialLocale} hasSavedLocale={hasSavedLocale}>
        <AuthProvider>{children}</AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
