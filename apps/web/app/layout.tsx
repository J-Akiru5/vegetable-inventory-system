import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter } from "next/font/google";
import { cookies, headers } from "next/headers";
import { AppProviders } from "@/components/providers";
import type { ThemeChoice } from "@/components/providers/theme-provider";
import { resolveInitialLocale } from "@/lib/i18n/locale";
import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Vegetable Inventory",
    template: "%s · Vegetable Inventory",
  },
  description: "A local-first ledger for a small vegetable stall.",
  applicationName: "Vegetable Inventory",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon-192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Vegetable Inventory",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The provider and the pre-paint script own the single theme-color meta tag.
  themeColor: "#f4f1e6",
  colorScheme: "light dark",
};

function themeCookie(value: string | undefined): ThemeChoice {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const headerStore = await headers();
  // A saved choice wins; otherwise the phone defaults to Hiligaynon and the
  // desktop to English. The server resolves it so SSR and hydration agree.
  const locale = resolveInitialLocale({
    localeCookie: cookieStore.get("vis_locale")?.value,
    acceptLanguage: headerStore.get("accept-language"),
    userAgent: headerStore.get("user-agent"),
  });
  const initialTheme = themeCookie(cookieStore.get("vis_theme")?.value);
  const initialThemeResolved = initialTheme === "system" ? "light" : initialTheme;

  return (
    <html
      lang={locale === "tl" ? "fil" : locale}
      data-theme={initialThemeResolved}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${sans.variable} ${mono.variable}`}
    >
      <head>
        <script
          // Resolve system theme before paint; the provider keeps it in sync.
          // biome-ignore lint/security/noDangerouslySetInnerHtml: a tiny, static, first-party script prevents a theme flash.
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var c=document.cookie.match(/(?:^|; )vis_theme=([^;]+)/);var s=c?decodeURIComponent(c[1]):(localStorage.getItem('vis-theme')||'system');var d=s==='dark'||(s!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.style.colorScheme=d?'dark':'light';var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement('meta');m.setAttribute('name','theme-color');document.head.appendChild(m);}m.setAttribute('content',d?'#0f1712':'#f4f1e6');}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <AppProviders
          initialLocale={locale}
          initialTheme={initialTheme}
          hasSavedLocale={Boolean(cookieStore.get("vis_locale")?.value)}
        >
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
