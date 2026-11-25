import { createRoot } from "react-dom/client";
import "../index.css";
import app from "../App.module.css";
import shell from "../routes/AppShell.module.css";
import dash from "../components/dashboard/Dashboard.module.css";
import { QuickViewsGrid, type QuickViewItem } from "../components/dashboard/QuickViewsGrid";
import { COMPETITION_METRICS } from "../metrics/competitionMetrics";
import { HEALTH_METRICS } from "../metrics/healthMetrics";

// Dev-only page for tools/style-parity: the real grid, fixed data, the
// dashboard's own containers. Not part of the production build.
const s = (...vals: Array<number | null>) => vals.map((value, i) => ({ date: `2026-11-${10 + i}`, value }));
const icon = (id: string) => HEALTH_METRICS.find((m) => m.id === id)?.Icon;
const competitionIcon = (id: string) => COMPETITION_METRICS.find((m) => m.id === id)?.Icon;
const empty: null[] = Array(7).fill(null);

const ITEMS: QuickViewItem[] = [
  { id: "hydration", name: "Hydration", Icon: icon("hydration"), period: "daily", series: s(2.6, 2.6, 2.7, 2.7, 4.4, 4.4, 4.5) },
  // The app's one protein metric is the prototype's relative (g/kg) one.
  { id: "proteinIntake", name: "Protein Intake", Icon: icon("protein"), period: "daily", series: s(...empty) },
  { id: "protein", name: "Relative Protein Intake", Icon: icon("protein"), period: "daily", series: s(1.4, 1.4, 1.4, 1.4, 1.45, 1.45, 1.47) },
  { id: "leanMass", name: "Lean Mass", Icon: icon("leanMass"), period: "daily", series: s(...empty) },
  { id: "sleepTime", name: "Total Sleep Time", Icon: icon("sleepTime"), period: "daily", series: s(7.6, 7.6, 7.6, 7.6, 7.6, 7.6, 7.6) },
  { id: "sleepEfficiency", name: "Sleep Efficiency", Icon: icon("sleepEfficiency"), period: "daily", series: s(84, 84, 84, 84, 80.6, 80.6, 80.6) },
  { id: "availability", name: "Availability", Icon: icon("availability"), period: "daily", series: s(100, 100, 100, 100, 100, 100, 100) },
  { id: "mood", name: "Mood", Icon: icon("mood"), period: "daily", series: s(3, 3.3, 3.4, 3.5, 3.7, 3.7, 3.7) },
  { id: "winningPercentage", name: "Winning Percentage", Icon: competitionIcon("winningPercentage"), period: "daily", series: s(...empty) },
  { id: "scores", name: "Scores", Icon: competitionIcon("scores"), period: "daily", series: s(...empty) },
  { id: "times", name: "Times", Icon: competitionIcon("times"), period: "daily", series: s(...empty) },
  { id: "goals", name: "Points/Goals", Icon: competitionIcon("goals"), period: "daily", series: s(1.8, 1.8, 1.9, 1.9, 2.2, 2.2, 2.26) },
];

createRoot(document.getElementById("root")!).render(
  <div className={app.app}>
    <div className={shell.shell}>
      <main className={shell.main}>
        <div className={dash.dashboardScreen}>
          <div className={dash.screenContent}>
            <div className={dash.dashLogSection}>
              <QuickViewsGrid items={ITEMS} />
            </div>
          </div>
        </div>
      </main>
    </div>
  </div>,
);
