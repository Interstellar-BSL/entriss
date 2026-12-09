import type { Metadata, Viewport } from 'next'
import { Geist } from 'next/font/google'
import './globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
export const metadata: Metadata = { title: 'Rack Centre | Visitor Management', description: 'A unified visitor management workspace for Rack Centre.' }
export const viewport: Viewport = { themeColor: '#f4f6f9', colorScheme: 'light' }
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className="bg-background"><body className={`${geist.variable} font-sans antialiased`}>{children}</body></html>
}
