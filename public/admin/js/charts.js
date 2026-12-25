import { el } from './dom.js';

export const PALETTE = [
  '#0d9488',
  '#0f4c5c',
  '#f59e0b',
  '#3b82f6',
  '#8b5cf6',
  '#ef4444',
  '#64748b',
  '#14b8a6',
  '#0ea5e9',
  '#a855f7',
];

const charts = new Set();
const observers = new Map();

function themeColors() {
  const styles = getComputedStyle(document.documentElement);
  return {
    grid: styles.getPropertyValue('--cs-chart-grid').trim() || 'rgba(100,116,139,.15)',
    text: styles.getPropertyValue('--cs-chart-text').trim() || '#475569',
    surface: styles.getPropertyValue('--cs-surface').trim() || '#ffffff',
  };
}

function baseOptions({ horizontal = false, legend = false, stacked = false } = {}) {
  const colors = themeColors();
  const axis = {
    grid: { color: colors.grid },
    border: { display: false },
    ticks: { color: colors.text, precision: 0 },
    stacked,
  };
  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: horizontal ? 'y' : 'x',
    animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 500 },
    plugins: {
      legend: {
        display: legend,
        position: 'bottom',
        labels: { color: colors.text, usePointStyle: true, boxWidth: 8 },
      },
      tooltip: { padding: 10, cornerRadius: 8 },
    },
    scales: { x: { ...axis, beginAtZero: true }, y: { ...axis, beginAtZero: true } },
  };
}

function mount(container, config, summary) {
  container.replaceChildren();
  const canvas = el('canvas', { role: 'img', 'aria-label': summary });
  container.append(canvas);
  const chart = new window.Chart(canvas, config);
  charts.add(chart);
  const observer = new ResizeObserver(() => {
    if (chart.canvas && Math.abs(container.clientWidth - chart.width) > 1) chart.resize();
  });
  observer.observe(container);
  observers.set(chart, observer);
  return chart;
}

function describe(labels, values) {
  return labels.map((labelText, index) => `${labelText}: ${values[index]}`).join('; ');
}

export function renderBarChart(container, { labels, values, label, horizontal = false, color = PALETTE[0] }) {
  return mount(
    container,
    {
      type: 'bar',
      data: {
        labels,
        datasets: [{ label, data: values, backgroundColor: color, borderRadius: 6, maxBarThickness: 36 }],
      },
      options: baseOptions({ horizontal }),
    },
    `${label}. ${describe(labels, values)}`
  );
}

export function renderStackedBarChart(container, { labels, datasets, horizontal = false }) {
  return mount(
    container,
    {
      type: 'bar',
      data: {
        labels,
        datasets: datasets.map((dataset, index) => ({
          ...dataset,
          backgroundColor: dataset.color ?? PALETTE[index],
          borderRadius: 4,
          maxBarThickness: 32,
        })),
      },
      options: baseOptions({ horizontal, legend: true, stacked: true }),
    },
    datasets.map((dataset) => `${dataset.label}: ${describe(labels, dataset.data)}`).join('. ')
  );
}

export function renderLineChart(container, { labels, values, label }) {
  return mount(
    container,
    {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label,
            data: values,
            borderColor: PALETTE[0],
            backgroundColor: 'rgba(13,148,136,0.15)',
            fill: true,
            tension: 0.35,
            pointRadius: 3,
          },
        ],
      },
      options: baseOptions(),
    },
    `${label}. ${describe(labels, values)}`
  );
}

export function renderDoughnutChart(container, { labels, values, colors }) {
  const theme = themeColors();
  return mount(
    container,
    {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          { data: values, backgroundColor: colors ?? PALETTE, borderColor: theme.surface, borderWidth: 2 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: { position: 'bottom', labels: { color: theme.text, usePointStyle: true, boxWidth: 8 } },
        },
      },
    },
    describe(labels, values)
  );
}

export function destroyCharts() {
  for (const chart of charts) {
    observers.get(chart)?.disconnect();
    chart.destroy();
  }
  observers.clear();
  charts.clear();
}

document.addEventListener('condosync:tema', () => {
  const colors = themeColors();
  for (const chart of charts) {
    const scales = chart.options.scales ?? {};
    for (const axis of Object.values(scales)) {
      if (axis.grid) axis.grid.color = colors.grid;
      if (axis.ticks) axis.ticks.color = colors.text;
    }
    if (chart.options.plugins?.legend?.labels) {
      chart.options.plugins.legend.labels.color = colors.text;
    }
    if (chart.config.type === 'doughnut') {
      chart.data.datasets[0].borderColor = colors.surface;
    }
    chart.update('none');
  }
});
