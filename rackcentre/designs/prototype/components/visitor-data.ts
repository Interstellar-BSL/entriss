export type Visitor = { name: string; initials: string; company: string; host: string; time: string; location: string; status: string; color: string; email: string }
export const visitors: Visitor[] = [
  { name: 'David Okonkwo', initials: 'DO', company: 'MainOne', host: 'Adebayo Johnson', time: '09:42 AM', location: 'LGS1', status: 'Checked in', color: 'blue', email: 'david.okonkwo@mainone.com' },
  { name: 'Sarah Williams', initials: 'SW', company: 'Microsoft', host: 'Ngozi Eze', time: '09:28 AM', location: 'LGS2', status: 'Checked in', color: 'purple', email: 'sarah.williams@microsoft.com' },
  { name: 'Emeka Nwosu', initials: 'EN', company: 'MTN Nigeria', host: 'Tolu Akinyemi', time: '09:15 AM', location: 'LGS1', status: 'Pre-check-in', color: 'orange', email: 'emeka.nwosu@mtn.com' },
  { name: 'Amina Bello', initials: 'AB', company: 'Equinix', host: 'Chidi Okafor', time: '08:56 AM', location: 'LGS2', status: 'Checked out', color: 'teal', email: 'amina.bello@equinix.com' },
  { name: 'James Cooper', initials: 'JC', company: 'Google Cloud', host: 'Ngozi Eze', time: '08:34 AM', location: 'LGS1', status: 'Checked in', color: 'slate', email: 'james.cooper@google.com' },
]
export const requests = [
  { id: 'AR-2026-0842', company: 'MainOne', host: 'Adebayo Johnson', date: '24 June 2026', location: 'LGS1', count: 4, status: 'Approved' },
  { id: 'AR-2026-0841', company: 'Microsoft', host: 'Ngozi Eze', date: '24 June 2026', location: 'LGS2', count: 2, status: 'Approved' },
  { id: 'AR-2026-0840', company: 'MTN Nigeria', host: 'Tolu Akinyemi', date: '24 June 2026', location: 'LGS1', count: 3, status: 'Pending' },
  { id: 'AR-2026-0839', company: 'Equinix', host: 'Chidi Okafor', date: '25 June 2026', location: 'LGS2', count: 1, status: 'Approved' },
  { id: 'AR-2026-0838', company: 'Google Cloud', host: 'Ngozi Eze', date: '25 June 2026', location: 'LGS1', count: 2, status: 'Pending' },
]
export const integrations = [
  { name: 'Odoo SH', description: 'Access requests', status: 'Connected', sync: '2 min ago', mark: 'O' },
  { name: 'BioStar 2', description: 'Biometric access', status: 'Connected', sync: '4 min ago', mark: 'B' },
  { name: 'HID Manager', description: 'Identity management', status: 'Connected', sync: '5 min ago', mark: 'H' },
  { name: 'Kantech', description: 'Access control', status: 'Syncing', sync: 'Just now', mark: 'K' },
  { name: 'Identity Verification', description: 'Identity verification', status: 'Connected', sync: '8 min ago', mark: 'ID' },
]
export const trends = [
  { day: 'Mon', visitors: 65, previous: 51 }, { day: 'Tue', visitors: 88, previous: 70 }, { day: 'Wed', visitors: 77, previous: 60 }, { day: 'Thu', visitors: 102, previous: 74 }, { day: 'Fri', visitors: 85, previous: 67 }, { day: 'Sat', visitors: 45, previous: 35 }, { day: 'Sun', visitors: 53, previous: 40 },
]
