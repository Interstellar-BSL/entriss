'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { requests as seedRequests, visitors as seedVisitors, type Visitor } from './visitor-data'

export type DemoVisitor = Visitor & { requestId: string; hseComplete: boolean; hseUntil: string; devices: string; phone: string; photoName: string; identityVerified: boolean; policyAccepted: boolean; precheckComplete: boolean; fingerprint: boolean; card: string; code: string }
export type DemoRequest = (typeof seedRequests)[number] & { visitDate: string; start: string; end: string }
export type DemoActivity = { id: string; action: string; subject: string; time: string; module: string; reason: string }
type PrecheckInput = { email: string; phone: string; devices: string; photoName: string; identity: boolean; policy: boolean; hse: boolean }
type DemoStore = {
  visitors: DemoVisitor[]; requests: DemoRequest[]; activity: DemoActivity[]
  addVisitor: (input: { requestId: string; name: string; email: string; company: string; reason: string }) => string | null
  approveRequest: (id: string) => void
  setWindow: (id: string, date: string, start: string, end: string) => string | null
  precheck: (input: PrecheckInput) => string | null
  resendInvitation: (email: string) => void
  enroll: (email: string) => void
  assignCard: (email: string, card: string) => string | null
  changeVisit: (email: string, status: 'Checked in' | 'Checked out') => string | null
  requirements: (visitor: DemoVisitor) => string[]
}
const Context = createContext<DemoStore | null>(null)
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const expiry = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export function DemoProvider({ children }: { children: ReactNode }) {
  const [visitors, setVisitors] = useState<DemoVisitor[]>(() => seedVisitors.map((v, index) => ({ ...v, requestId: seedRequests.find(r => r.company === v.company)?.id ?? '', hseComplete: false, hseUntil: '', devices: '', phone: '', photoName: '', identityVerified: false, policyAccepted: false, precheckComplete: false, fingerprint: false, card: '', code: `DEMO-VISITOR-${index + 1}` })))
  const [requests, setRequests] = useState<DemoRequest[]>(() => seedRequests.map(r => ({ ...r, date: 'Today (demo)', visitDate: '', start: '00:00', end: '23:59' })))
  const [activity, setActivity] = useState<DemoActivity[]>([])
  function log(action: string, subject: string, module: string, reason = '') { setActivity(current => [{ id: crypto.randomUUID(), action, subject, module, reason, time: new Date().toLocaleString() }, ...current]) }
  function addVisitor(input: { requestId: string; name: string; email: string; company: string; reason: string }) {
    const request = requests.find(r => r.id === input.requestId && r.status === 'Approved')
    if (!request) return 'Choose an approved request.'
    const name = input.name.trim(), email = input.email.trim().toLowerCase()
    if (!name || !input.company.trim() || !input.reason.trim() || !email) return 'Complete all fields.'
    const existing = visitors.find(v => v.email.toLowerCase() === email)
    if (existing && existing.status !== 'Checked out') return 'This visitor already has an active demo visit.'
    const common = { name, initials: name.split(/\s+/).slice(0, 2).map(part => part[0].toUpperCase()).join(''), email, company: input.company.trim(), host: request.host, location: request.location, requestId: request.id, status: 'Registered', time: '—', color: 'blue', devices: '', phone: existing?.phone ?? '', photoName: '', identityVerified: false, policyAccepted: false, precheckComplete: false, fingerprint: false, card: '', code: `DEMO-${crypto.randomUUID()}` }
    const visitor: DemoVisitor = { ...common, hseComplete: !!existing?.hseUntil && existing.hseUntil >= today(), hseUntil: existing?.hseUntil ?? '' }
    setVisitors(current => existing ? current.map(v => v.email.toLowerCase() === email ? visitor : v) : [visitor, ...current])
    setRequests(current => current.map(r => r.id === request.id ? { ...r, count: r.count + 1 } : r))
    log(existing ? 'Returning visitor registered' : 'Visitor registered', name, 'Registration', input.reason.trim())
    return null
  }
  function approveRequest(id: string) { setRequests(current => current.map(r => r.id === id && r.status === 'Pending' ? { ...r, status: 'Approved' } : r)); log('Request approved', id, 'Request') }
  function setWindow(id: string, date: string, start: string, end: string) { if (!date || !start || !end || start >= end) return 'Enter a date and an end time after the start time.'; setRequests(current => current.map(r => r.id === id ? { ...r, visitDate: date, date, start, end } : r)); log('Visit window updated', id, 'Request'); return null }
  function precheck(input: PrecheckInput) {
    const v = visitors.find(v => v.email === input.email), r = requests.find(r => r.id === v?.requestId)
    if (!v || r?.status !== 'Approved' || !['Registered', 'Pre-check-in'].includes(v.status)) return 'An active approved demo registration is required.'
    if (!input.phone.trim() || !input.photoName || !input.identity || !input.policy || (!input.hse && !(v.hseUntil && v.hseUntil >= today()))) return 'Complete all required demo steps.'
    setVisitors(current => current.map(item => item.email === input.email ? { ...item, phone: input.phone.trim(), devices: input.devices.trim(), photoName: input.photoName, identityVerified: true, policyAccepted: true, precheckComplete: true, hseComplete: true, hseUntil: item.hseUntil && item.hseUntil >= today() ? item.hseUntil : expiry(), status: 'Pre-check-in' } : item))
    log('Pre-check-in completed', v.name, 'Pre-check-in'); return null
  }
  function resendInvitation(email: string) { const v = visitors.find(item => item.email === email); if (v) log('Demo invitation resent', v.name, 'Invitation', 'Simulated; no email sent') }
  function enroll(email: string) { const v = visitors.find(item => item.email === email); if (!v || !['Registered', 'Pre-check-in'].includes(v.status)) return; setVisitors(current => current.map(item => item.email === email ? { ...item, fingerprint: true } : item)); log('Demo fingerprint enrollment', v.name, 'Check-in') }
  function requirements(v: DemoVisitor) {
    const r = requests.find(item => item.id === v.requestId), missing: string[] = []
    if (!r || r.status !== 'Approved') missing.push('Approved request')
    if (!v.precheckComplete) missing.push('Pre-check-in')
    if (!v.identityVerified) missing.push('Simulated identity verification')
    if (!v.policyAccepted) missing.push('Policy acknowledgement')
    if (!v.photoName) missing.push('Photo selection')
    if (!v.hseComplete || !v.hseUntil || v.hseUntil < today()) missing.push('Valid demo HSE')
    if (!v.fingerprint) missing.push('Simulated fingerprint enrollment')
    if (r) { const date = r.visitDate || today(); const now = new Date(); const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`; if (today() < date || (today() === date && current < r.start)) missing.push('Arrival is before the approved window'); else if (today() > date || (today() === date && current > r.end)) missing.push('Arrival is after the approved window') }
    return missing
  }
  function changeVisit(email: string, status: 'Checked in' | 'Checked out') {
    const visitor = visitors.find(v => v.email === email)
    if (!visitor) return 'Visitor not found.'
    if (status === 'Checked in') { if (!['Registered', 'Pre-check-in'].includes(visitor.status)) return 'This visitor cannot check in.'; const missing = requirements(visitor); if (missing.length) return `Cannot check in: ${missing.join(', ')}.` }
    else if (visitor.status !== 'Checked in') return 'Only checked-in visitors can check out.'
    setVisitors(current => current.map(v => v.email === email ? { ...v, status, card: status === 'Checked out' ? '' : v.card, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) } : v))
    log(`Visitor ${status.toLowerCase()}`, visitor.name, status === 'Checked in' ? 'Check-in' : 'Check-out'); return null
  }
  function assignCard(email: string, card: string) { const v = visitors.find(item => item.email === email); if (!v || v.status !== 'Checked in') return 'Only checked-in demo visitors can be assigned a card.'; const value = card.trim(); if (!value) return 'Enter a demo card number.'; if (visitors.some(item => item.email !== email && item.status === 'Checked in' && item.card.toLowerCase() === value.toLowerCase())) return 'This demo card is already assigned.'; setVisitors(current => current.map(item => item.email === email ? { ...item, card: value } : item)); log('Demo card assigned', v.name, 'Reception', value); return null }
  return <Context.Provider value={{ visitors, requests, activity, addVisitor, approveRequest, setWindow, precheck, resendInvitation, enroll, assignCard, changeVisit, requirements }}>{children}</Context.Provider>
}
export function useDemo() { const value = useContext(Context); if (!value) throw new Error('DemoProvider is required'); return value }
