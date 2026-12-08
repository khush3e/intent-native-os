import type { Metadata } from "next";
import "@xyflow/react/dist/style.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "WebIntentOS — Intent-Native Enterprise Operations Console",
  description:
    "Goal-driven web application kernel with shortest-path DAG synthesis, RBAC pre-flight validation, real-time state manipulation, self-healing recovery, and cryptographic audit trails.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
        {children}
      </body>
    </html>
  );
}
