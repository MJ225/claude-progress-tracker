// The only thing this mod ever tells Claude. It never changes, so after a chat's first message it is read from the cache.
import type { Prefs } from '../types'

export const CHART_NOTE = {
  id: 'mj-look:charts',
  scope: 'session' as const,
  text:
    'A `mermaid` block in your reply is drawn as a picture here. Add one unasked, beside your words, for steps that branch, dates in a row, amounts to weigh or parts that fit together. ' +
    'These draw: flowchart (no subgraphs), journey, gitGraph, gantt, timeline, xychart-beta, pie, radar-beta, sankey-beta, treemap-beta, mindmap, quadrantChart, kanban, architecture-beta, C4Context, block-beta, packet-beta. ' +
    'At most 15 items, 3 levels deep, short labels, no styling. Radar: 10 measures, 4 curves. Where arrows branch: 2 in and 2 out of each at most, a flowchart 7 steps, C4Context 6 boxes. A title goes above the chart: `title: Bread sold` between two `---` lines.',
}

/** Whether Claude is told: only where charts are drawn and seen, and the person wants it. */
export const isTold = (surfaces: readonly string[], { isOn, hasCharts, hasChartNote }: Prefs) => surfaces.includes('desktop') && isOn && hasCharts && hasChartNote
