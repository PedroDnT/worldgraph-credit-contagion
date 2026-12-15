import { useEffect, useRef, type ReactNode } from "react"
import { CircleHelp, X } from "lucide-react"
import { useSim } from "../store/useSimStore"
import type { Entity, Relation } from "@worldgraph/engine"

export const typeLabels = {
  issuer: "Issuer",
  vehicle: "Vehicle",
  fund: "Fund",
  originator: "Originator",
}
export const palette = { issuer: "#69b1ff", vehicle: "#b19afa", fund: "#41d7ba", originator: "#79cde9" }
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
  return n.z >= 0.85 ? "#ff6a80" : n.z >= 0.45 ? "#ffc569" : palette[n.type]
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
  return (
    <span className="explain">
      <button className="ghost" aria-label={label + " information"}>
        <CircleHelp size={13} />
      </button>
      <span role="tooltip">{children}</span>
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
