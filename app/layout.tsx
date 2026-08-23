import type { Metadata } from "next";
import "./globals.css";
import { AccessCodeGate } from "@/lib/AccessCodeContext";

export const metadata: Metadata = {
  title: "Vishwa's Brief",
  description: "Case-law research and brief preparer",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8">
          <AccessCodeGate>{children}</AccessCodeGate>
        </main>
      </body>
    </html>
  );
}
