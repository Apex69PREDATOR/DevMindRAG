import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DevMind - understand your codebase",
  description: "Ask questions about your repositories and get answers grounded in your code.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
