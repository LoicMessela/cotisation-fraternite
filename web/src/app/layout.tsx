import type { Metadata, Viewport } from 'next';
import React from 'react';
import { AppShell, SplashGate } from '@/components/AppShell';
import { BookProvider } from '@/context/BookContext';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cotisation Fraternité',
  description: 'Solidarité · Épargne · Confiance',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Cotisation Fraternité',
  },
  icons: {
    icon: '/icon-512.jpg',
    apple: '/icon-512.jpg',
  },
};

export const viewport: Viewport = {
  themeColor: '#14532D',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-[#F7F5F0] text-[#1A1916] antialiased">
        <BookProvider>
          <SplashGate>
            <AppShell>{children}</AppShell>
          </SplashGate>
        </BookProvider>
      </body>
    </html>
  );
}
