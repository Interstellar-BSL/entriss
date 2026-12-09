import { AppShell } from '@/components/app-shell'
import { DemoProvider } from '@/components/demo-store'

export default function Page() {
  return <DemoProvider><AppShell /></DemoProvider>
}
