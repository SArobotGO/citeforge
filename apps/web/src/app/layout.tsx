import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CiteForge · Citation-Grounded Hybrid RAG & Study Workbench",
  description:
    "Local-first Hybrid RAG knowledge base with BM25 + Vector RRF fusion, click-to-highlight source grounding, and SM-2 spaced repetition flashcards.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
        {children}
      </body>
    </html>
  );
}
