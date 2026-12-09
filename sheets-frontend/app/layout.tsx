import { headers } from "next/headers";
import type { Metadata } from "next";
import { Geist_Mono, Inter, Newsreader } from "next/font/google";
import { AuthProvider } from "@/lib/auth-context-email";
import { NetworkStatus } from './components/NetworkStatus';
import "./globals.css";

// Notion serves Inter (variable, with optical sizing) as NotionInter across
// notion.com for headings, navigation, and UI body text.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  display: "swap",
  fallback: [
    "-apple-system",
    "BlinkMacSystemFont",
    "Segoe UI",
    "Helvetica",
    "Apple Color Emoji",
    "Arial",
    "sans-serif",
    "Segoe UI Emoji",
    "Segoe UI Symbol",
  ],
});

// Optical-size editorial serif standing in for Notion's commercial Lyon Text.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  display: "swap",
  fallback: ["Georgia", "serif"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Lernova Attendsheets — Precision Attendance & Anti-Proxy QR Tracking",
  description: "Track classroom attendance with rotating QR codes, device fingerprint verification, live monthly matrices, and automated risk insights for educators and students.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") || undefined;
  return (
    <html lang="en">
      <head><meta name="csp-nonce" content={nonce}/></head>
      <body className={`${inter.variable} ${newsreader.variable} ${geistMono.variable}`}>
        <NetworkStatus />
        <AuthProvider>
            {children}
        </AuthProvider>
      </body>
    </html>
  );
}
