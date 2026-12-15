import {
  DEFAULT,
  STRESS,
  funds,
  target,
  cutoff,
  horizon,
  pairCode,
  pair,
  pairs,
  possible,
  tape,
  observed,
  simulate,
  infer,
  openCase,
  sensitivity,
} from "./model.js"
const $ = (id) => document.getElementById(id)
const mobile = window.matchMedia("(max-width: 600px), (max-width: 950px) and (max-height: 800px)")
const quiet = window.matchMedia("(prefers-reduced-motion: reduce)")
const state = {
  stage: 0,
  muted: null,
  static: false,
  matches: null,
  opened: null,
  timer: 0,
  step: cutoff,
  running: false,
}
const fmt = (n) => n.toLocaleString("en-US")
const radius = 223,
  cx = 352,
  cy = 304
const layout = [7, 4, 3, 2, 1, 0, 5, 6]
const coords = layout.map((n) => [
  cx + radius * Math.sin((n * Math.PI) / 4),
  cy - radius * Math.cos((n * Math.PI) / 4),
])
const ray = (ax, ay, bx, by) => `M${ax} ${ay}L${bx} ${by}`
function lines(edges, cls) {
  return edges
    .map((code) => {
      const [a, b] = pair(code)
      const source = a === 1 || a === 7 ? b : a
      const dest = source === a ? b : a
      const d = ray(...coords[source], ...coords[dest])
      return `<path class="${cls}" d="${d}" pathLength="1"/>`
    })
    .join("")
}
function createMap() {
  const svg = $("map")
  let ticks = ""
  for (let n = 0; n < 120; n++) {
    const r = n % 15 === 0 ? 151 : n % 5 === 0 ? 145 : 142
    ticks += `<path d="M0 138V${r}" transform="rotate(${n * 3})"/>`
  }
  svg.innerHTML = `
  <defs>
    <pattern id="mesh" width="21" height="21" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1.1" fill="#a2dfc5" opacity=".16"/></pattern>
    <radialGradient id="fade"><stop stop-color="white"/><stop offset=".67" stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient>
    <radialGradient id="lens"><stop stop-color="#1e4540" stop-opacity=".35"/><stop offset="1" stop-color="#163735" stop-opacity="0"/></radialGradient>
    <mask id="cut"><rect width="704" height="612" fill="url(#fade)"/></mask>
    <radialGradient id="heat"><stop stop-color="#ff8a69" stop-opacity=".2"/><stop offset="1" stop-color="#ff8a69" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="704" height="612" fill="url(#lens)"/><rect width="704" height="612" fill="url(#mesh)" mask="url(#cut)"/>
  <g class="orbit" transform="translate(${cx} ${cy})">
    <circle r="${radius}"/><circle r="134"/><circle r="270" class="outer"/>
    <g class="ticks">${ticks}</g>
  </g>
  <g id="network"></g>
  <g id="direct"></g>
  <g transform="translate(${cx} ${cy})">
    <circle r="110" fill="url(#heat)"/>
    <circle r="63" class="issuer-ring"/>
    <circle r="50" fill="#321f1b" stroke="#f28a72" stroke-width="1.8"/>
    <text y="-4" class="issuer">Luma</text>
    <text y="19" class="default-tag">Default</text>
  </g>
  <g id="nodes"></g>`
}
function renderMap() {
  const { stage, muted, matches, opened, step } = state
  const small = mobile.matches
  $("map").setAttribute("viewBox", small ? "15 -11 674 644" : "0 0 704 612")
  const showTruth = stage === 2
  const current = showTruth
    ? (state.static ? opened.staticRows : opened.rows)[step - 1]
    : observed(muted)[cutoff - 1]
  const uncertain = stage === 1 && matches.votes[target] !== matches.count
  const hi = [pairCode(0, target), pairCode(target, 4)]
  let paths = ""
  if (stage === 0) {
    paths = lines([...pairs.keys()], "candidate")
  } else if (stage === 1) {
    const set = new Set(matches.graphs.flat())
    paths = lines(
      [...set].filter((c) => !matches.shared.includes(c)),
      "possible",
    )
    if (uncertain) {
      paths += lines(
        [pairCode(0, target), pairCode(target, 4), pairCode(muted, 0), pairCode(muted, 4)],
        "unsure",
      )
    } else {
      paths += lines(matches.shared, "inferred")
    }
  } else {
    paths = lines(
      opened.edges.filter((c) => !hi.includes(c)),
      "revealed",
    )
    paths += lines(hi, state.static ? "revealed" : step === opened.at ? "real danger" : "real")
  }
  $("network").innerHTML = paths
  $("direct").innerHTML = [0, 4]
    .map((i) => {
      const [x, y] = coords[i]
      const tx = (cx + x) / 2,
        ty = (cy + y) / 2
      return `<path class="debt" d="${ray(cx, cy, x, y)}"/><text x="${tx}" y="${ty}" dy=".35em" class="percent">30%</text>`
    })
    .join("")
  const q = small ? 42 : 35
  $("nodes").innerHTML = funds
    .map((name, i) => {
      const [x, y] = coords[i]
      const val = current[i]
      const missing = val === null,
        focus = missing || i === target
      const tone = missing
        ? uncertain
          ? "split"
          : "unknown"
        : val >= DEFAULT * 100
          ? "failed"
          : val >= STRESS * 100
            ? "stressed"
            : "steady"
      const labelY = (y < cy ? -1 : 1) * (q + (small ? 33 : 26)) + (small ? 8 : 6)
      const value = missing ? "?" : Math.round(val)
      const annulus = focus
        ? `<circle class="beacon" r="${q + 9}" /><circle class="beacon rim" r="${q + 17}"/>`
        : ""
      return `<g class="fund ${tone}${focus ? " focus" : ""}" data-fund="${name}" transform="translate(${x},${y})">
    ${stage === 1 && i !== target ? "<title>" + (muted === i ? "Restore " : "Hide ") + name + "’s feed</title>" : ""}${annulus}
    <circle class="base" r="${q}" />
    <circle class="reading" r="${q}" pathLength="100" stroke-dasharray="${missing ? "2 4" : val + " 100"}" transform="rotate(-90)"/>
    <text class="number" y=".35em">${value}</text>
    <text class="fund-name" y="${labelY}">${name}</text>
  </g>`
    })
    .join("")
  const stepDescription = showTruth ? "Revealed" : stage === 0 ? "Readings" : "Inference"
  $("moment").textContent = "Step " + String(step).padStart(2, "0")
  $("meaning").textContent = showTruth
    ? state.static
      ? "No amplification"
      : "Default at 85"
    : stage === 1
      ? uncertain
        ? "Uncertain links"
        : "Inferred links"
      : "Missing feed"
  $("diagram").dataset.mode = showTruth
    ? "revealed"
    : stage === 1
      ? uncertain
        ? "ambiguous"
        : "inferred"
      : "missing"
  const summary = current
    .map((v, i) => funds[i] + " " + (v === null ? "unobserved" : Math.round(v)))
    .join(", ")
  const inference =
    stage === 1
      ? uncertain
        ? "Beacon or " + funds[muted] + " may share assets with both sellers."
        : "Every match links Beacon to Atlas and Echo."
      : showTruth
        ? "Beacon shares assets with both Atlas and Echo."
        : "Co-holdings are unknown."
  $("map").setAttribute(
    "aria-label",
    stepDescription +
      " at step " +
      step +
      ". Luma defaulted. Atlas and Echo each invested 30% in Luma. " +
      inference +
      " Stress scores. " +
      summary +
      ".",
  )
}
function presentation(head, end, first, second = "") {
  return `<h1>${head}<br><em>${end}</em></h1><p>${first}</p>${second ? `<p class="takeaway">${second}</p>` : ""}`
}
function renderStory() {
  const { stage, muted, matches, opened } = state
  const index = stage
  document.querySelector(".page").dataset.scene = index
  $("chapter").textContent = ["The blind test", "The forecast", "The reveal"][index]
  document.querySelectorAll(".progress i").forEach((el, i) => el.classList.toggle("past", i <= index))
  let text
  if (index === 0) {
    text = presentation(
      "The silent",
      "fund.",
      "Luma defaulted. Atlas and Echo must sell assets. Beacon held no Luma debt, and its stress readings are missing.",
      "Will Beacon be among the first funds to fail?",
    )
  } else if (index === 1 && matches.votes[target] === matches.count) {
    text = presentation(
      fmt(matches.count) + " networks.",
      "One warning.",
      (muted === null
        ? "Only " + matches.count + " of " + fmt(possible.length) + " networks fit the data. "
        : "Even without " + funds[muted] + "’s feed, " + matches.count + " networks fit. ") +
        "In every one, Beacon shares assets with both sellers.",
      "All predict Beacon will default alongside them at step " + matches.date + ".",
    )
  } else if (index === 1) {
    const noFailures = matches.calls.filter((c) => !c.at).length
    text = presentation(
      fmt(matches.count) + " networks.",
      "No clear call.",
      noFailures
        ? "With " +
            funds[muted] +
            " offline too, only " +
            matches.votes[target] +
            " matches put Beacon in the first wave. In " +
            noFailures +
            ", no fund fails by step " +
            horizon +
            "."
        : "With " +
            funds[muted] +
            " offline too, " +
            matches.votes[target] +
            " matches put Beacon in the first wave of defaults. The other " +
            matches.votes[muted] +
            " put " +
            funds[muted] +
            " there instead.",
      "Restore " + funds[muted] + "’s feed to resolve the uncertainty.",
    )
  } else if (state.static) {
    const counter = opened.staticRows[opened.at - 1]
    text = presentation(
      "Same shock.",
      "All eight hold.",
      "Without that extra selling pressure, Beacon’s stress reaches " +
        Math.round(counter[target]) +
        " instead of " +
        Math.round(opened.rows[opened.at - 1][target]) +
        ". All eight funds stay below the default threshold of 85 through step " +
        opened.at +
        ".",
    )
  } else {
    const prediction =
      matches.votes[target] !== matches.count
        ? "With two missing feeds, the model withheld its call."
        : "The model flagged Beacon " + (opened.at - cutoff) + " steps earlier, without its readings."
    text = presentation(
      "Step " + opened.at + ".",
      "Beacon fails.",
      "Atlas and Echo sold different assets. Beacon held both. Its stress reached " +
        Math.round(opened.rows[opened.at - 1][target]) +
        ", crossing the default threshold of 85.",
      prediction,
    )
  }
  $("copy").innerHTML = text
  $("back").hidden = index === 0
  $("workbench").hidden = index !== 2
  if (location.protocol === "file:") $("workbench").href = "https://the-silent-fund.vercel.app/workbench"
  $("choice").hidden = index !== 2
  $("dataChoice").hidden = index !== 1
  $("mask").value = muted === null ? "" : String(muted)
  $("toggle").checked = state.static
  $("choiceText").textContent = "Remove extra pressure from forced sales"
  $("explain").hidden = index === 0
  $("sweep").hidden = index !== 2 || muted !== null
  if ($("sweep").hidden) $("sweep").open = false
  if (index > 0) {
    $("reason").textContent =
      matches.votes[target] !== matches.count
        ? "The remaining readings fit different assignments of the two sellers’ positions. Some place both links at Beacon. Others place both at " +
          funds[muted] +
          ". Because they disagree about Beacon, the model withholds its call."
        : "The two sellers have four shared positions between them. If they shared an asset with each other, both would score 76. The available readings rule that out. Delta and Harbor each show the impact of one seller. The other three reporting funds outside this group are unchanged. Only Beacon can account for the two remaining links."
  }
  $("go").querySelector("span").textContent = ["Infer the links", "Reveal the outcome", "Start over"][
    index
  ]
  $("go")
    .querySelector("path")
    .setAttribute("d", index === 2 ? "M3 12a9 9 0 1 0 2-5M3 3v6h6" : "M4 12h16m-7-7 7 7-7 7")
  $("inputs").innerHTML =
    '<thead><tr><th scope="col">Fund</th>' +
    tape.map((_, i) => '<th scope="col">' + (i + 1) + "</th>").join("") +
    "</tr></thead><tbody>" +
    funds
      .map(
        (name, i) =>
          '<tr><th scope="row">' +
          name +
          "</th>" +
          observed(muted)
            .map((row) => "<td>" + (row[i] ?? "–") + "</td>")
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody>"
}
function render() {
  renderStory()
  renderMap()
}
function cancel() {
  clearTimeout(state.timer)
  state.running = false
  $("go").removeAttribute("aria-busy")
  $("go").removeAttribute("aria-disabled")
  $("toggle").disabled = false
  $("mask").disabled = false
}
function lock(text) {
  state.running = true
  $("go").querySelector("span").textContent = text
  $("go").setAttribute("aria-busy", "true")
  $("go").setAttribute("aria-disabled", "true")
  $("toggle").disabled = true
  $("mask").disabled = true
}
function reset() {
  cancel()
  Object.assign(state, {
    stage: 0,
    muted: null,
    matches: null,
    opened: null,
    step: cutoff,
    static: false,
  })
  render()
}
function next() {
  if (state.running) return
  if (state.stage === 0) {
    lock("Testing " + fmt(possible.length) + " graphs")
    state.timer = setTimeout(
      () => {
        state.matches = infer(observed())
        state.stage = 1
        cancel()
        render()
      },
      quiet.matches ? 0 : 75,
    )
  } else if (state.stage === 1) {
    lock("Opening the record")
    state.opened = openCase()
    state.opened.staticRows = simulate(state.opened.edges, horizon, false)
    state.stage = 2
    state.step = quiet.matches ? state.opened.at : cutoff
    function tick() {
      renderMap()
      if (state.step >= state.opened.at) {
        cancel()
        renderStory()
        return
      }
      state.timer = setTimeout(() => {
        state.step++
        tick()
      }, 330)
    }
    tick()
  } else reset()
}
function back() {
  if (state.stage === 2) {
    cancel()
    state.stage = 1
    state.step = cutoff
    state.static = false
    render()
  } else reset()
}
$("go").addEventListener("click", next)
$("back").addEventListener("click", back)
$("toggle").addEventListener("change", (event) => {
  if (state.stage === 2) {
    state.static = event.target.checked
    render()
  }
})
funds.forEach((name, i) => {
  if (i !== target) $("mask").add(new Option(name, String(i)))
})
function maskFeed(index) {
  if (state.stage !== 1 || state.running || index === target) return
  state.muted = index
  state.matches = infer(observed(state.muted))
  render()
}
$("mask").addEventListener("change", (e) =>
  maskFeed(e.target.value === "" ? null : Number(e.target.value)),
)
$("map").addEventListener("click", (e) => {
  const node = e.target.closest("[data-fund]")
  if (!node) return
  const index = funds.indexOf(node.dataset.fund)
  maskFeed(index === state.muted ? null : index)
})
$("method").onclick = () => $("notes").showModal()
$("close").onclick = () => $("notes").close()
$("notes").addEventListener("click", (e) => {
  if (e.target !== $("notes")) return
  const r = e.target.getBoundingClientRect()
  if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom)
    e.target.close()
})
$("expand").hidden = !document.fullscreenEnabled
$("expand").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    $("expand").hidden = true
  }
}
document.addEventListener("fullscreenchange", () => {
  const full = !!document.fullscreenElement,
    name = full ? "Exit full screen" : "Full screen"
  $("expand").setAttribute("aria-label", name)
  $("expand").title = name
  $("expand")
    .querySelector("path")
    .setAttribute(
      "d",
      full ? "M8 3v5H3M21 8h-5V3M3 16h5v5m8 0v-5h5" : "M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5",
    )
})
document.addEventListener("keydown", (e) => {
  if (e.target === $("mask") || e.altKey || e.metaKey || e.ctrlKey || e.repeat || $("notes").open) return
  if (e.key === "ArrowRight" && state.stage < 2) next()
  if (e.key === "ArrowLeft" && state.stage > 0) back()
})
let sweeping = false
$("sweep").addEventListener("toggle", async () => {
  if (!$("sweep").open || sweeping) return
  sweeping = true
  $("sweepProgress").textContent = "Checking all 3,507 networks at five weights…"
  for (let w = 18; w <= 22; w++) {
    await new Promise((done) => requestAnimationFrame(done))
    const r = sensitivity(w)
    $("weights").insertAdjacentHTML(
      "beforeend",
      '<tr><th scope="row">' +
        r.percent +
        "%</th><td>" +
        r.count +
        "</td><td>" +
        (r.both ? "Both" : "Unclear") +
        "</td><td>" +
        r.steps.join(", ") +
        "</td><td>" +
        (r.first ? "Yes" : "No") +
        "</td></tr>",
    )
  }
  $("sweepProgress").textContent =
    "Both links persist across all five weights. The timing changes. At 22%, Beacon defaults one step after the two sellers."
})
mobile.addEventListener("change", renderMap)
createMap()
render()
