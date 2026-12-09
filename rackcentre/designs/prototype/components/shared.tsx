import { ArrowRight, ChevronDown, MoreHorizontal } from 'lucide-react'
import { type Visitor } from './visitor-data'
import { useDemo } from './demo-store'

export function Badge({ children }: { children: string }) {
  const tone = ['Checked in', 'Approved', 'Connected', 'Complete', 'Completed', 'Verified'].includes(children) ? 'positive' : ['Pending', 'Pre-check-in', 'Syncing', 'In progress'].includes(children) ? 'warning' : 'neutral'
  return <span className={`badge ${tone}`}><span className="badge-dot" />{children}</span>
}
export function Avatar({ visitor }: { visitor: Visitor }) { return <span className={`avatar ${visitor.color}`}>{visitor.initials}</span> }
export function PanelHeader({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return <div className="panel-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action && <button className="text-action" onClick={onAction}>{action}<ArrowRight size={14}/></button>}</div>
}
export function VisitorTable({ onSelect, limit, query = '' }: { onSelect: (v: Visitor) => void; limit?: number; query?: string }) {
  const { visitors } = useDemo()
  const rows = visitors.filter(v => `${v.name} ${v.company} ${v.host} ${v.status}`.toLowerCase().includes(query.toLowerCase())).slice(0, limit)
  return <div className="table-wrap"><table><thead><tr><th>VISITOR</th><th>HOST</th><th>TIME</th><th>LOCATION</th><th>STATUS</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{rows.map(v => <tr key={v.name}><td><button className="person" onClick={() => onSelect(v)}><Avatar visitor={v}/><span><strong>{v.name}</strong><small>{v.company}</small></span></button></td><td>{v.host}</td><td>{v.time}</td><td><span className="location-tag">{v.location}</span></td><td><Badge>{v.status}</Badge></td><td><button className="icon-button" aria-label={`View ${v.name}`} onClick={() => onSelect(v)}><MoreHorizontal size={17}/></button></td></tr>)}</tbody></table>{rows.length === 0 && <p className="empty">No visitors match your search.</p>}</div>
}
export function SelectButton({children}: {children: React.ReactNode}) { return <button className="select-button">{children}<ChevronDown size={14}/></button> }
