import {
  layout,
  clamp,
  type Entity,
  type Point,
  type Edge,
  type Simulation,
  type Layout,
} from "@worldgraph/engine"
import { tone, shortName, money, relationNames, risk } from "./shared"

const anchors: Record<string, number[]> = {
  amer3: [0.463, 0.36],
  ligt3: [0.29, 0.14],
  raiz4: [0.734, 0.38],
  movi3: [0.567, 0.65],
  fidc_meli: [0.25, 0.55],
  fidc_cred: [0.17, 0.31],
  cri_cyre: [0.76, 0.68],
  fidc_sifra: [0.37, 0.7],
  sparta: [0.43, 0.93],
  kapitalo: [0.65, 0.91],
  arx_elb: [0.92, 0.82],
  btg_corp: [0.92, 0.24],
  bhia3: [0.077, 0.7],
  goll4: [0.065, 0.11],
  unigel: [0.24, 0.88],
  agxy3: [0.55, 0.065],
}
const strokes = {
  holds_debt: "#9caec4",
  owes_receivable: "#b4a6d7",
  provides_liquidity: "#77bfa6",
  co_holds_illiquid: "#c8b8ee",
}
type Box = { left: number; right: number; top: number; bottom: number }
const box = (x: number, y: number, w: number, h: number): Box => ({
  left: x - w / 2,
  right: x + w / 2,
  top: y - h / 2,
  bottom: y + h / 2,
})
function available(area: Box, occupied: Box[], width: number, height: number) {
  return (
    area.left >= 2 &&
    area.right <= width - 2 &&
    area.top >= 2 &&
    area.bottom <= height - 2 &&
    occupied.every(
      (other) =>
        area.right <= other.left ||
        area.left >= other.right ||
        area.bottom <= other.top ||
        area.top >= other.bottom,
    )
  )
}
type View = {
  sim: Simulation
  selected: string | null
  points?: boolean
  overlay: boolean
  labels: boolean
  search: string
  layout: Layout
  version: number
}
interface Curve {
  start: Point
  end: Point
  via: Point
  edge: Edge
  color: string
}
const bezier = (r: Curve, t: number) => ({
  x: (1 - t) ** 2 * r.start.x + 2 * t * (1 - t) * r.via.x + t * t * r.end.x,
  y: (1 - t) ** 2 * r.start.y + 2 * t * (1 - t) * r.via.y + t * t * r.end.y,
})
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const compact = (str: string, max: number) => (str.length > max ? str.slice(0, max - 1) + "…" : str)
function shape(ctx: CanvasRenderingContext2D, type: Entity["type"], r: number) {
  ctx.beginPath()
  if (type === "issuer") ctx.arc(0, 0, r, 0, Math.PI * 2)
  if (type === "originator") ctx.roundRect(-r * 0.86, -r * 0.86, 1.72 * r, 1.72 * r, r * 0.27)
  if (type === "vehicle" || type === "fund") {
    const corners = type === "vehicle" ? 4 : 6
    for (let i = 0; i < corners; i++) {
      const a = (i * Math.PI * 2) / corners - Math.PI / 2
      ctx.lineTo(Math.cos(a) * r * 1.08, Math.sin(a) * r * 1.08)
    }
    ctx.closePath()
  }
}

function positions(view: View) {
  const { nodes } = view.sim
  if (
    view.layout === "Clustered Columns" &&
    nodes.length === 16 &&
    nodes.every((n) => Object.hasOwn(anchors, n.id))
  ) {
    return new Map(nodes.map((n) => [n.id, { x: anchors[n.id][0], y: anchors[n.id][1] }]))
  }
  const coords = layout(view.sim, view.layout)
  // Split tall columns so dense universes stay selectable.
  if (view.layout === "Clustered Columns" && nodes.length > 24) {
    const columns = new Map<number, string[]>()
    for (const [id, p] of coords) columns.set(p.x, [...(columns.get(p.x) ?? []), id])
    const rows = Math.ceil(Math.sqrt(nodes.length * 1.2))
    const total = [...columns.values()].reduce((sum, col) => sum + Math.ceil(col.length / rows), 0)
    let offset = 0
    for (const ids of columns.values()) {
      const width = Math.ceil(ids.length / rows)
      ids.forEach((id, i) =>
        coords.set(id, {
          x: (offset + (i % width) + 0.5) / total,
          y: (Math.floor(i / width) + 0.5) / Math.ceil(ids.length / width),
        }),
      )
      offset += width
    }
  }
  return coords
}

export function mountNetwork(
  canvas: HTMLCanvasElement,
  packets: HTMLCanvasElement,
  hud: HTMLDivElement,
  zoomLabel: HTMLSpanElement,
  initial: View,
  select: (id: string | null) => void,
) {
  const ctx = canvas.getContext("2d")!,
    fx = packets.getContext("2d")!
  const zoomControls = zoomLabel.parentElement!
  let view = initial,
    coords = positions(initial)
  let width = 1,
    height = 1,
    pad = 28,
    zoom = 1,
    panX = 0,
    panY = 0
  let hovered: string | null = null,
    edgeHover: string | null = null
  let drag: { id?: string; x: number; y: number; start: Point; moved: boolean } | null = null
  let links: Curve[] = [],
    animated: Curve[] = []
  let frame = 0,
    pulseFrame = 0,
    pulseStart = 0
  const projected = new Map<string, Point>()
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches
  const nodeSize = (n: Entity) => {
    const factor = clamp(1.05 * Math.sqrt(16 / view.sim.nodes.length), 0.27, 1)
    return clamp(
      (14 + Math.sqrt(Math.min(1500, n.amount ?? 350)) * 0.25) *
        factor *
        Math.sqrt(zoom) *
        Math.min(1, width / 610, height / 425),
      4,
      38,
    )
  }
  const screen = (p: Point) => ({
    x: width / 2 + (p.x - 0.5) * (width - 2 * pad) * zoom + panX,
    y: height / 2 + (p.y - 0.5) * (height - 2 * pad) * zoom + panY,
  })
  function update() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function animate(t: number) {
    fx.clearRect(0, 0, width, height)
    const progress = (t - pulseStart) / 880
    if (progress >= 1 || reduceMotion) return
    for (const r of animated) {
      const p = bezier(r, progress)
      fx.beginPath()
      fx.arc(p.x, p.y, 3, 0, Math.PI * 2)
      fx.shadowBlur = 9
      fx.shadowColor = fx.fillStyle = r.color
      fx.fill()
    }
    pulseFrame = requestAnimationFrame(animate)
  }
  function draw() {
    frame = 0
    ctx.clearRect(0, 0, width, height)
    const { sim, selected, labels, overlay } = view
    const query = view.search.trim().toLowerCase()
    const focus = hovered ?? selected
    const highlighted = new Set<string>()
    const nodes = new Map(sim.nodes.map((n) => [n.id, n]))
    projected.clear()
    for (const n of sim.nodes) {
      projected.set(n.id, screen(coords.get(n.id)!))
      if (query && (n.name + " " + n.id + " " + n.sector).toLowerCase().includes(query))
        highlighted.add(n.id)
    }
    const adjacent = new Set<string>()
    links = []
    animated = []
    for (const e of sim.edges) {
      const a = projected.get(e.source)!,
        b = projected.get(e.target)!
      const from = nodes.get(e.source)!
      const connected =
        e.source === focus ||
        e.target === focus ||
        highlighted.has(e.source) ||
        highlighted.has(e.target) ||
        edgeHover === e.id
      if (connected) {
        adjacent.add(e.source)
        adjacent.add(e.target)
      }
      const dx = b.x - a.x,
        dy = b.y - a.y,
        len = Math.max(1, Math.hypot(dx, dy))
      const bend =
        Math.min(58, len * 0.12) *
        (e.type === "provides_liquidity" ? 1 : e.type === "owes_receivable" ? -1 : 1)
      const via = { x: (a.x + b.x) / 2 - (dy / len) * bend, y: (a.y + b.y) / 2 + (dx / len) * bend }
      const color = e.pruned
        ? "#897171"
        : e.firesale
          ? "#deb2ed"
          : from.z >= 0.45
            ? tone(from)
            : strokes[e.type]
      const curve = { start: a, end: b, via, color, edge: e }
      links.push(curve)
      if (sim.pulses.includes(e.id) && !e.pruned) animated.push(curve)
      ctx.globalAlpha = connected
        ? 0.98
        : focus || query || edgeHover
          ? 0.14
          : e.pruned
            ? 0.34
            : from.z >= 0.45
              ? 0.78
              : sim.nodes.length > 50
                ? 0.2
                : sim.nodes.length > 24
                  ? 0.32
                  : 0.5
      ctx.strokeStyle = color
      ctx.lineWidth =
        (connected ? 1.8 : sim.nodes.length > 50 ? 0.5 : 0.85) + e.weight * (e.firesale ? 3 : 1.4)
      ctx.setLineDash(
        e.pruned
          ? [2, 6]
          : e.type === "provides_liquidity"
            ? [6, 5]
            : e.type === "co_holds_illiquid"
              ? [2, 5]
              : [],
      )
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.quadraticCurveTo(via.x, via.y, b.x, b.y)
      ctx.stroke()
      ctx.setLineDash([])
      if (!e.pruned && (sim.nodes.length < 60 || connected)) {
        const end = bezier(curve, clamp(1 - (nodeSize(nodes.get(e.target)!) + 10) / len, 0.55, 0.97))
        ctx.save()
        ctx.translate(end.x, end.y)
        ctx.rotate(Math.atan2(b.y - via.y, b.x - via.x))
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.moveTo(3, 0)
        ctx.lineTo(-4, -3)
        ctx.lineTo(-4, 3)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }
    }
    // Protect nodes, controls and high-risk names before placing exposure labels.
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = zoomControls
    const occupied: Box[] = [
      {
        left: offsetLeft - 4,
        top: offsetTop - 4,
        right: offsetLeft + offsetWidth + 4,
        bottom: offsetTop + offsetHeight + 4,
      },
    ]
    const names: { n: Entity; priority: number; radius: number; opacity: number }[] = []
    const dense = sim.nodes.length > 24 && zoom < 1.4
    const small = width < 510
    for (const n of sim.nodes) {
      const p = projected.get(n.id)!,
        r = nodeSize(n),
        color = tone(n)
      const strong = focus === n.id || highlighted.has(n.id)
      const dim = (focus || query || edgeHover) && !strong && !adjacent.has(n.id)
      ctx.save()
      ctx.globalAlpha = dim ? 0.28 : 1
      ctx.translate(p.x, p.y)
      if (overlay && n.realized) {
        ctx.strokeStyle = "#ff9589"
        ctx.lineWidth = 1.3
        ctx.setLineDash([3.5, 4])
        ctx.beginPath()
        ctx.arc(0, 0, r + 8, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])
      }
      if (strong) {
        ctx.strokeStyle = "#f0f8e6"
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.arc(0, 0, r + 11, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.lineJoin = "round"
      shape(ctx, n.type, r)
      ctx.fillStyle = "#171a1b"
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.fillStyle = color + (n.z >= 0.45 ? "39" : "20")
      ctx.fill()
      ctx.strokeStyle = color
      ctx.lineWidth = r > 12 ? 1.8 : 1.2
      ctx.stroke()
      if (r >= 11) {
        ctx.lineWidth = 2
        ctx.strokeStyle = color + "40"
        ctx.beginPath()
        ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = n.z >= 0.45 ? color : "#bdeaa1"
        ctx.beginPath()
        ctx.arc(0, 0, r + 3.5, -Math.PI / 2, 2 * Math.PI * n.z - Math.PI / 2)
        ctx.stroke()
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.font = `500 ${clamp(r * 0.55, 10, 14)}px "IBM Plex Mono",monospace`
        ctx.fillStyle = n.z >= 0.45 ? color : "#f1f3ef"
        const score = n.z.toFixed(2)
        ctx.fillText(
          view.points
            ? String(Math.round(n.z * 100))
            : r < 17 && score.startsWith("0.")
              ? score.slice(1)
              : score,
          0,
          0,
        )
      }
      ctx.restore()
      if (p.x < -r || p.x > width + r || p.y < -r || p.y > height + r) continue
      const radius = r + (strong ? 12 : overlay && n.realized ? 9 : r >= 11 ? 5 : 2)
      occupied.push(box(p.x, p.y, radius * 2, radius * 2))
      const priority = strong
        ? 5
        : adjacent.has(n.id)
          ? 4
          : n.z >= 0.85
            ? 3
            : n.z >= 0.45
              ? 2
              : overlay && n.realized
                ? 1
                : 0
      if (priority > 0 || !dense || (!small && sim.nodes.length <= 44))
        names.push({ n, priority, radius, opacity: dim ? 0.36 : 1 })
    }
    ctx.save()
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.lineJoin = "round"
    const fontSize = dense || small ? 11.5 : 12.5
    names.sort((a, b) => b.priority - a.priority)
    function drawNames(important: boolean) {
      ctx.lineWidth = 4
      ctx.strokeStyle = "#101213"
      ctx.font = `530 ${fontSize}px "Inter Variable",sans-serif`
      for (const { n, priority, radius, opacity } of names) {
        if (priority >= 2 !== important) continue
        const p = projected.get(n.id)!
        const name = compact(shortName(n), priority === 5 ? 24 : dense ? 12 : small ? 14 : 20)
        const w = ctx.measureText(name).width + 8
        const center = clamp(p.x, w / 2 + 3, width - w / 2 - 3)
        if (Math.abs(center - p.x) > 30) continue
        const offset = radius + 11
        const shift = Math.min(30, w / 2 - 5)
        const options = priority >= 2 ? [center, center + shift, center - shift] : [center]
        const placement = options
          .flatMap((x) => [
            { x, y: p.y + offset },
            { x, y: p.y - offset },
          ])
          .find(({ x, y }) => available(box(x, y, w, fontSize + 6), occupied, width, height))
        if (!placement) continue
        const { x, y } = placement
        occupied.push(box(x, y, w, fontSize + 6))
        ctx.globalAlpha = opacity
        ctx.strokeText(name, x, y)
        ctx.fillStyle = n.z >= 0.45 ? tone(n) : "#e1e6e4"
        ctx.fillText(name, x, y)
      }
    }
    drawNames(true)
    if (labels) {
      const limit = focus || edgeHover || query ? 15 : Math.max(2, Math.floor((width * height) / 65000))
      const eligible = links
        .filter(({ edge: e }) => {
          if (e.pruned || e.amount == null) return false
          if (edgeHover) return edgeHover === e.id
          if (focus) return e.source === focus || e.target === focus
          if (query) return highlighted.has(e.source) || highlighted.has(e.target)
          return true
        })
        .sort((a, b) => b.edge.amount! - a.edge.amount!)
      ctx.globalAlpha = 1
      ctx.font = '500 11.5px "IBM Plex Mono",monospace'
      let shown = 0
      for (const link of eligible) {
        if (shown >= limit) break
        const text = money(link.edge.amount)
        const w = ctx.measureText(text).width + 12
        for (const t of [0.5, 0.37, 0.63, 0.28, 0.72, 0.19, 0.81, 0.44, 0.56]) {
          const { x, y } = bezier(link, t)
          const area = box(x, y, w + 6, 22)
          if (!available(area, occupied, width, height)) continue
          occupied.push(area)
          ctx.beginPath()
          ctx.roundRect(x - w / 2, y - 9, w, 18, 5)
          ctx.fillStyle = "#1e2223"
          ctx.fill()
          ctx.lineWidth = 1
          ctx.strokeStyle = link.color + "b0"
          ctx.stroke()
          ctx.fillStyle = "#f1f3ef"
          ctx.fillText(text, x, y)
          shown++
          break
        }
      }
    }
    drawNames(false)
    ctx.restore()
    ctx.globalAlpha = 1
  }
  const observer = new ResizeObserver(() => {
    const dpr = Math.min(window.devicePixelRatio, 2)
    width = canvas.clientWidth
    height = canvas.clientHeight
    pad = Math.min(width * 0.095, Math.max(30, height * 0.082))
    for (const c of [canvas, packets]) {
      c.width = width * dpr
      c.height = height * dpr
      c.getContext("2d")!.scale(dpr, dpr)
    }
    update()
  })
  observer.observe(canvas)
  const cursor = (e: MouseEvent) => ({
    x: e.clientX - canvas.getBoundingClientRect().left,
    y: e.clientY - canvas.getBoundingClientRect().top,
  })
  const hit = (p: Point) =>
    view.sim.nodes.find(
      (n) => projected.has(n.id) && distance(p, projected.get(n.id)!) <= nodeSize(n) + 7,
    )
  function zoomBy(factor: number, p = { x: width / 2, y: height / 2 }) {
    const next = clamp(factor * zoom, 0.45, 5),
      k = next / zoom
    panX = panX * k + (p.x - width / 2) * (1 - k)
    panY = panY * k + (p.y - height / 2) * (1 - k)
    zoom = next
    zoomLabel.textContent = Math.round(zoom * 100) + "%"
    update()
  }
  function fit() {
    panX = panY = 0
    zoom = 1
    zoomLabel.textContent = "100%"
    coords = positions(view)
    update()
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoomBy(Math.exp(-0.0015 * e.deltaY), cursor(e))
  }
  canvas.onpointerdown = (e) => {
    const p = cursor(e)
    drag = { id: hit(p)?.id, x: p.x, y: p.y, start: p, moved: false }
    canvas.setPointerCapture(e.pointerId)
    hud.hidden = true
    canvas.style.cursor = "grabbing"
  }
  canvas.onpointermove = (e) => {
    const p = cursor(e)
    if (drag) {
      if (distance(drag.start, p) > 3) drag.moved = true
      if (drag.moved) {
        const dx = p.x - drag.x,
          dy = p.y - drag.y
        if (drag.id) {
          const pos = coords.get(drag.id)!
          pos.x += dx / ((width - 2 * pad) * zoom)
          pos.y += dy / ((height - 2 * pad) * zoom)
        } else {
          panX += dx
          panY += dy
        }
        drag.x = p.x
        drag.y = p.y
        update()
      }
      return
    }
    const n = hit(p)
    let edge: Edge | undefined
    if (!n)
      outer: for (const curve of links) {
        const length = distance(curve.start, curve.end)
        if (length < 1) continue
        const t = distance(p, curve.start) / length
        if (t < 1 && distance(p, bezier(curve, t)) < 6) {
          edge = curve.edge
          break outer
        }
      }
    if (hovered !== (n?.id ?? null) || edgeHover !== (edge?.id ?? null)) {
      hovered = n?.id ?? null
      edgeHover = edge?.id ?? null
      update()
    }
    canvas.style.cursor = n ? "pointer" : edge ? "help" : "grab"
    hud.hidden = !n && !edge
    if (n || edge) {
      hud.textContent = n
        ? `${n.name}\n${risk(n)} · ${view.points ? (n.z * 100).toFixed(1) + " / 100" : "z = " + n.z.toFixed(3)}\n${n.sector} · ${money(n.amount)}`
        : `${shortName(view.sim.nodes.find((n) => n.id === edge!.source)!)} → ${shortName(view.sim.nodes.find((n) => n.id === edge!.target)!)}\n${relationNames[edge!.type]}\n${money(edge!.amount)} · w = ${edge!.weight.toFixed(2)}\n${edge!.pruned ? "Pruned" : edge!.firesale ? "Fire sale" : edge!.origin || "Modeled exposure"}`
      hud.style.left = Math.max(4, Math.min(width - hud.offsetWidth - 6, p.x + 18)) + "px"
      hud.style.top = Math.max(4, Math.min(height - hud.offsetHeight - 6, p.y + 18)) + "px"
    }
  }
  function clear() {
    hovered = edgeHover = null
    hud.hidden = true
    update()
  }
  canvas.onpointerup = () => {
    if (drag && !drag.moved) select(drag.id ?? null)
    drag = null
    clear()
    canvas.style.cursor = "grab"
  }
  canvas.onpointerleave = clear
  canvas.onpointercancel = () => {
    drag = null
    clear()
  }
  document.fonts.ready.then(update)
  return {
    zoomBy,
    fit,
    redraw(next: View) {
      const changed = view.version !== next.version || next.layout !== view.layout
      const moved = next.sim.step !== view.sim.step
      view = next
      if (changed) {
        fit()
        clear()
      }
      if (moved || changed) {
        cancelAnimationFrame(pulseFrame)
        pulseStart = performance.now()
        update()
        pulseFrame = requestAnimationFrame(animate)
      }
      update()
    },
    dispose() {
      observer.disconnect()
      cancelAnimationFrame(frame)
      cancelAnimationFrame(pulseFrame)
      canvas.onwheel =
        canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onpointerup =
        canvas.onpointerleave =
        canvas.onpointercancel =
          null
    },
  }
}
