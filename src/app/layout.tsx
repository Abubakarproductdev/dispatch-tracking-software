import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { Suspense } from 'react';
import { AppSidebar } from '@/components/layout/AppSidebar';
import { ActiveBar } from '@/components/workspace/ActiveBar';
import { WorkspaceProvider } from '@/components/workspace/Workspace';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Dispatch Desk',
  description:
    'For truck dispatchers: carriers, loads, broker calls and dispatch, step by step.',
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
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col lg:flex-row">
        <Suspense fallback={null}>
          <AppSidebar />
        </Suspense>
        {/* Each page renders its own <main>. */}
        <WorkspaceProvider>
          <div className="flex min-w-0 flex-1 flex-col">
            <ActiveBar />
            {children}
          </div>
        </WorkspaceProvider>
      </body>
    </html>
  );
}
