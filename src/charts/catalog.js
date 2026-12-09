// Registry of supported chart types and the column "shape" each one needs.
// `fits(shape)` decides whether a type is selectable for the chosen columns;
// `score(shape)` ranks how well it suits them (drives the ★ recommended marker).
//
// shape = { dims, measures, temporal }  (counts of each column role currently selected)

import { tr, trn } from '../i18n.js';

export const CHART_TYPES = [
  { id: 'column',   label: tr('Column'),   icon: 'column',   group: tr('Comparison'),
    fits: (s) => s.dims >= 1 && s.measures >= 1, score: (s) => (s.dims === 1 && s.measures >= 1 ? 9 : 6) },
  { id: 'bar',      label: tr('Bar'),      icon: 'bar',      group: tr('Comparison'),
    fits: (s) => s.dims >= 1 && s.measures >= 1, score: (s) => (s.dims === 1 && s.measures >= 1 ? 8 : 6) },
  { id: 'line',     label: tr('Line'),     icon: 'line',     group: tr('Trend'),
    fits: (s) => s.dims >= 1 && s.measures >= 1, score: (s) => (s.temporal >= 1 ? 10 : 5) },
  { id: 'area',     label: tr('Area'),     icon: 'area',     group: tr('Trend'),
    fits: (s) => s.dims >= 1 && s.measures >= 1, score: (s) => (s.temporal >= 1 ? 9 : 4) },
  { id: 'pie',      label: tr('Pie'),      icon: 'pie',      group: tr('Composition'),
    fits: (s) => s.dims >= 1 && s.measures >= 1, score: (s) => (s.dims === 1 && s.measures === 1 ? 8 : 3) },
  { id: 'doughnut', label: tr('Doughnut'), icon: 'doughnut', group: tr('Composition'),
    fits: (s) => s.dims >= 1 && s.measures >= 1, score: (s) => (s.dims === 1 && s.measures === 1 ? 8 : 3) },
  { id: 'treemap',  label: tr('Treemap'),  icon: 'treemap',  group: tr('Composition'),
    fits: (s) => s.dims >= 1 && s.measures >= 1, score: (s) => (s.dims >= 1 ? 6 : 2) },
  // Two ways to build a funnel, and they are not equally good. Stages as MEASURES — impressions,
  // then the clicks among them, then the leads among those — is what the shape means, so it scores
  // high enough to be recommended the moment someone picks two or more values and no category.
  // Stages from a category column only works where that column is genuinely cumulative, which is
  // rare (a status field partitions the total rather than nesting), so it stays selectable but
  // never recommended.
  { id: 'funnel',   label: tr('Funnel'),   icon: 'funnel',   group: tr('Composition'),
    fits: (s) => (s.dims === 0 && s.measures >= 2) || (s.dims >= 1 && s.measures >= 1),
    score: (s) => (s.dims === 0 && s.measures >= 2 ? 8 : 4) },
  { id: 'radar',    label: tr('Radar'),    icon: 'radar',    group: tr('Distribution'),
    fits: (s) => s.dims >= 1 && s.measures >= 1, score: (s) => (s.measures >= 3 || s.dims >= 3 ? 7 : 3) },
  { id: 'scatter',  label: tr('Scatter'),  icon: 'scatter',  group: tr('Correlation'),
    fits: (s) => s.measures >= 2, score: (s) => (s.measures >= 2 ? 9 : 0) },
  { id: 'gauge',    label: tr('Gauge'),    icon: 'gauge',    group: tr('KPI'),
    fits: (s) => s.measures >= 1, score: (s) => (s.measures === 1 && s.dims === 0 ? 6 : 2) },
];

export const getChartType = (id) => CHART_TYPES.find((c) => c.id === id) || CHART_TYPES[0];

// Types that read a category dimension + measures the "grouped" way.
export const CARTESIAN = new Set(['column', 'bar', 'line', 'area']);
export const SINGLE_SERIES = new Set(['pie', 'doughnut', 'treemap', 'funnel']);
