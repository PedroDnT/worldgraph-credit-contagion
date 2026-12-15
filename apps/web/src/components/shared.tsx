import { useEffect, useRef, useId, type ReactNode, type KeyboardEvent } from "react"
import { Info as InfoIcon, X } from "lucide-react"
import { useSim } from "../store/useSimStore"
import type { Entity, Relation } from "@worldgraph/engine"

export const typeLabels = {
  issuer: "Issuer",
  vehicle: "Vehicle",
  fund: "Fund",
  originator: "Originator",
}
export const palette = { issuer: "#abc7ef", vehicle: "#c4b8ee", fund: "#8ad9bd", originator: "#becbcb" }
export const relationNames: Record<Relation, string> = {
  holds_debt: "Debt holding",
  owes_receivable: "Receivable",
  provides_liquidity: "Liquidity line",
  co_holds_illiquid: "Shared paper",
}
export function risk(n: Entity) {
  return n.z >= 0.85 ? "Defaulted" : n.z >= 0.45 ? "Stressed" : "Healthy"
}
export function tone(n: Entity) {
  return n.z >= 0.85 ? "#ff8c82" : n.z >= 0.45 ? "#f5ca7b" : palette[n.type]
}
export const money = (n: number | null) =>
  n == null ? "Undisclosed" : `R$ ${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}M`
export const shortName = (n: Entity) =>
  n.name
    .replace(/ \(.*\)$/, "")
    .replace("FIDC ", "")
    .replace(" Debêntures", "")
    .replace("Mercado Crédito", "Mercado")
    .replace("Creditas Auto", "Creditas")
    .replace("Linhas Aéreas", "")
    .trim()
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Unable to complete request")
export function Dialog({
  title,
  subtitle,
  children,
  variant = "",
}: {
  title: string
  subtitle?: string
  children: ReactNode
  variant?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const open = useSim((s) => s.open)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={variant}
      onCancel={(e) => {
        e.preventDefault()
        open(null)
      }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) open(null)
      }}
    >
      <div className="dialog-body">
        <header>
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon ghost" aria-label="Close" onClick={() => open(null)}>
            <X />
          </button>
        </header>
        <div className="dialog-content">{children}</div>
      </div>
    </dialog>
  )
}

export function Info({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return (
    <span className="explain">
      <button className="ghost" aria-describedby={id} aria-label={label + " information"}>
        <InfoIcon size={14} />
      </button>
      <span id={id} role="tooltip">
        {children}
      </span>
    </span>
  )
}

export function download(name: string, value: unknown) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  )
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function chartKeys(
  event: KeyboardEvent<SVGSVGElement>,
  index: number,
  count: number,
  setPoint: (n: number) => void,
) {
  const next: Record<string, number> = {
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    Home: 0,
    End: count - 1,
  }
  if (!Object.hasOwn(next, event.key)) return
  event.preventDefault()
  setPoint(Math.max(0, Math.min(count - 1, next[event.key])))
}
