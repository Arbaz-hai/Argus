import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ARGUS — Agent-based Root-cause & Governance Understanding System",
  description: "ARGUS reconstructs why companies fail: an evidence-linked timeline, financial signals, competing explanations and a cited research assistant.",
  icons: { icon: "/argus-mark.webp", apple: "/argus-mark.webp" },
};

export const viewport: Viewport = { themeColor: "#050a1a" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* Fonts degrade to the system stack when offline. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Michroma&display=swap" rel="stylesheet" />
      </head>
      <body>
        {children}
        <footer style={{ padding: "1rem", textAlign: "center" }}>
          {process.env.NEXT_PUBLIC_API_BASE_URL === "" && <a href="/account">Account · </a>}<small>&copy; 2026 Arbaz · <a href="https://github.com/Arbaz-hai/Argus/issues">Report an issue</a></small>
        </footer>
      </body>
    </html>
  );
}
