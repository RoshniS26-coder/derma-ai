import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
  title: "Derma-AI",
  description:
    "Before/after visualization and treatment tracking for dermatologists",
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0284c7",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <header className="border-b border-slate-200 bg-white/90 backdrop-blur sticky top-0 z-20 shadow-sm">
          <nav className="mx-auto max-w-5xl flex items-center gap-6 px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold text-sky-700">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="" className="h-7 w-7" />
              Derma-AI
            </Link>
            <Link href="/" className="text-sm text-slate-600 hover:text-slate-900">
              Procedures
            </Link>
            <Link href="/patients" className="text-sm text-slate-600 hover:text-slate-900">
              All Patients
            </Link>
            <Link href="/how-ai-works" className="text-sm text-slate-600 hover:text-slate-900">
              How the AI works
            </Link>
            <span className="ml-auto text-xs text-slate-400">POC · Pilot Clinic</span>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
