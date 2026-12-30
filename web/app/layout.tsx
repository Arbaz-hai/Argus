import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "ARGUS — Reverse Engineer a Business Failure",
  description:
    "ARGUS reconstructs why companies fail: an evidence-linked timeline, financial signals, competing explanations and a cited research assistant.",
  icons: { icon: "/argus-mark.webp", apple: "/argus-mark.webp" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
