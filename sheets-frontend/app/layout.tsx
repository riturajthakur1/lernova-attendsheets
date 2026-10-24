import { headers } from "next/headers";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AuthProvider } from "@/lib/auth-context-email";
import { NetworkStatus } from './components/NetworkStatus';
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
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
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <NetworkStatus />
        <AuthProvider>
            {children}
        </AuthProvider>
      </body>
    </html>
  );
}
