import { useState } from "react"
import { Dialog } from "./shared"

const chapters = ["Nodes & edges", "System KPIs", "Backtest & GDD", "Graph-RSSM"]
export default function GuideModal() {
  const [tab, setTab] = useState(0)
  return (
    <Dialog
      title="Guide & math reference"
      subtitle="Brazilian credit transmission · scenario simulation"
    >
      <div className="tabs">
        {chapters.map((name, i) => (
          <button aria-pressed={tab === i} key={name} onClick={() => setTab(i)}>
            {name}
          </button>
        ))}
      </div>
      <article className="guide stack">
        {tab === 0 && (
          <>
            <h2>Read stress from the center out</h2>
            <p>
              The number inside a node is latent stress z, on a scale of zero to one. The ring fills as
              stress increases. Amber starts at 0.45. At 0.85 a node defaults and turns rose. The dashed
              halo marks a reference event in the selected year.
            </p>
            <div className="note">
              <b>Circle · issuer　 Diamond · vehicle　 Hexagon · fund　 Square · originator</b>
              <p>
                Size reflects exposure in R$ millions when available. Catalog values are modeled using
                R$400M × node exposure weight and R$850M × link weight. Filed SILO market values are
                converted from reais. Missing amounts remain undisclosed.
              </p>
            </div>
            <h3>Follow the arrows in the direction losses travel</h3>
            <p>
              Blue debt links carry issuer losses to investors. Violet receivables connect debtors to
              vehicles. Dashed green liquidity lines run from lenders to borrowers. Dotted shared-paper
              links transmit fire-sale pressure in both directions. Inferred overlap is a hypothesis
              about liquidity.
            </p>
            <p>
              Drag to rearrange nodes, pan on empty space and scroll to zoom. Search and press Enter to
              open the inspector. Select a counterparty to follow a link. Fit graph restores the layout.
            </p>
            <h3>Shortcuts</h3>
            <p>
              Space plays or pauses. Right arrow or S advances one step. R resets to the starting state.
              F expands the network on a desktop. Escape closes a panel, clears selection or leaves Focus
              view. Focus a chart and use the arrow keys to read its values.
            </p>
          </>
        )}
        {tab === 1 && (
          <>
            <h2>Monitor the cascade</h2>
            <p>
              Stressed nodes have 0.45 ≤ z &lt; 0.85. Defaults have z ≥ 0.85. The distressed LCC counts
              the largest connected group of stressed or defaulted nodes using active links in either
              direction.
            </p>
            <p>
              Pruned lines no longer supply liquidity. The live GDD proxy shows the root-mean-square
              change in weighted degree from the original edge weights. Use Benchmark for the full
              distribution comparison.
            </p>
            <h3>Exposure-weighted NAV drawdown</h3>
            <code>100 × Σᵢ wᵢ lossᵢ / Σᵢ wᵢ</code>
            <p>
              Loss is zero below stress, 0.55 × (z − 0.35) while stressed, and 65% after default. NAV
              error measures absolute distance from the reference drawdown in percentage points. These
              are model assumptions.
            </p>
            <p>
              The cascade chart counts entities. Solid lines show completed steps. Dashed paths project
              future steps using the current seed, parameters and scheduled actions. The benchmark fan
              shows exposure-weighted drawdown across random seeds.
            </p>
          </>
        )}
        {tab === 2 && (
          <>
            <h2>Keep reference labels separate from filings</h2>
            <p>
              The 2022–2026 catalog uses illustrative historical regimes, seeded shocks and NAV targets.
              Its labels include restructurings and stress events. Overlap with seeded shocks makes the
              score descriptive. It cannot validate an out-of-sample forecast.
            </p>
            <code>F1 = 2 × matches / (model defaults + reference events)</code>
            <p>
              SILO graph samples use dated observations, available release dates, and exact identifiers
              for RJ matches. Unmatched filings and anonymous ranks never establish an issuer default.
              Missing publication timestamps, truncated feeds and revised data limit point-in-time
              inference.
            </p>
            <h3>Graph distribution discrepancy at steps 1, 3, 6 and 12</h3>
            <p>
              Per relation, compare degree, clustering, normalized Laplacian spectrum, distressed LCC,
              density, default assortativity, cumulative defaults, inter-default gaps and recovery. Two
              rounds of labeled Weisfeiler–Lehman refinement compare distressed neighborhoods.
            </p>
            <code>K = meanₛ exp(−W₁ / (s σ))　 s ∈ [0.1, 0.5, 1, 2, 5]</code>
            <p>
              Histogram distance integrates the gap between cumulative distributions. Aligned curves use
              mean absolute distance. Each bandwidth uses the median pairwise distance on an independent
              observation calibration panel. Constant features and the frozen demo use fixed 0.1 units.
            </p>
            <p>
              GDD is the square root of the biased kernel two-sample statistic. The p-value is (1 +
              extreme shuffles) / 1,001. Small values suggest a mismatch if comparison paths are
              exchangeable. The drift ratio must stay below 3. A zero k1 score gives no defined ratio.
            </p>
            <h3>Observation file</h3>
            <p>
              Download the template from Benchmark and retain the ID arrays. Supply a source name and
              independent reference and calibration arrays. Each has 2–100 paths. Each path holds exactly
              12 frames sharing the starting graph. Provide one stress value per node and one nonnegative
              active weight per edge, with zero for a removed edge.
            </p>
            <code>{'{"z":[0.18,0.92],"weights":[0.4]}'}</code>
          </>
        )}
        {tab === 3 && (
          <>
            <h2>Graph recurrent state-space model</h2>
            <p>
              This simulator uses explicit coefficients inspired by Graph-RSSM. The coefficients have not
              been trained or fitted. Each step starts with scheduled interventions, then passes messages
              using the same pre-transition states.
            </p>
            <code>
              u = max(0, Selic − base) / 100
              <br />
              mᵢ = Σⱼ φᵣ(zⱼ, wⱼᵢ)
              <br />
              qᵢ = clip(baseZᵢ + 2.2 u Lᵢ / max(0.4, Cᵢ) + mᵢ − 0.045(Cᵢ − 1))
            </code>
            <p>
              L is effective leverage and C is the liquidity cushion. Debt and receivable losses rise
              with counterparty stress. Healthy lenders reduce pressure. Shared illiquid holdings amplify
              spillovers under stress.
            </p>
            <code>
              h′ = clip(0.62 h + 0.38 q + 0.45 m)
              <br />
              z′ = clip(0.42 z + 0.58 h′ + 0.45 σ ε)　 ε ∼ N(0, 1)
            </code>
            <p>
              The absorbing mask keeps a previously defaulted node at or above 0.90 and blocks rescue
              after default. Turning it off allows spontaneous recovery. A deliberate bailout is recorded
              as an intervention.
            </p>
            <p>
              WorldGraph removes lines when lender stress exceeds 0.55 or a borrower defaults. A loan
              withdrawal adds pressure to the borrower. At stress above 0.60, a shared-paper link carries
              2.5 times its usual weight. Static GWM freezes those adjustments. Independent hazard also
              suppresses messages.
            </p>
          </>
        )}
      </article>
    </Dialog>
  )
}
