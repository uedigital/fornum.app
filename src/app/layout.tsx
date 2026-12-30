import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Fornum", template: "%s · Fornum" },
  description: "Gestão de pedidos, entrega e cardápio para pizzarias.",
};

export const viewport: Viewport = { themeColor: "#8C2A15" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
