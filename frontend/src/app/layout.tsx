import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CompositionLM',
  description: 'A local-only, source-grounded AI assistant powered by LM Studio',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-[#12121e] text-white antialiased">
        {children}
      </body>
    </html>
  );
}