import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ICE Auth",
  description: "ICE Client authentication"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
