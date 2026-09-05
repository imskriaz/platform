import type { Metadata, Viewport } from "next";
import "./globals.css";

const APP_NAME = "Riverside Alumni Platform";
const APP_DESC =
  "The official home of the Riverside University Alumni Association — connect with 12,400+ alumni, discover jobs and events, lead chapters and governance, and give back through fundraising.";

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} — RUAA`,
    template: "%s — RUAA",
  },
  description: APP_DESC,
  applicationName: APP_NAME,
  metadataBase: new URL("https://riverside-alumni.org"),
  openGraph: {
    title: APP_NAME,
    description: APP_DESC,
    type: "website",
    siteName: APP_NAME,
  },
  twitter: { card: "summary" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* no-flash theme boot: resolves system dark/light (or the persisted choice) before first paint */}
        <script dangerouslySetInnerHTML={{
          __html: `(function(){try{var a=localStorage.getItem("ruaa-appearance")||"system";var m=a==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):a;var d=document.documentElement;d.dataset.appearance=m;d.style.colorScheme=m;}catch(e){}})();`,
        }} />
      </head>
      <body className="antialiased selection:bg-[var(--st-accent)] selection:text-white">{children}</body>
    </html>
  );
}
