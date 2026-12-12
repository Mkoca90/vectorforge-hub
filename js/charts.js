// Charts (Chart.js): thin lines, rounded bar tops, one axis, a tooltip on hover, colors from the CSS tokens so
// light and dark each get their own steps.

const live = [];

export function destroyCharts() {
  while (live.length) live.pop().destroy();
}

const v = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();

function options(count, o) {
  const muted = v('--muted'), ink = v('--ink'), card = v('--card');
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        display: count > 1,
        position: 'top',
        align: 'end',
        labels: { color: muted, boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'rectRounded', font: { size: 12 } },
      },
      tooltip: {
        backgroundColor: ink,
        titleColor: card,
        bodyColor: card,
        padding: 10,
        cornerRadius: 8,
        boxPadding: 4,
        usePointStyle: true,
        callbacks: { label: (it) => ` ${it.dataset.label}: ${o.fmt ? o.fmt(it.parsed.y, it.dataIndex) : it.formattedValue}` },
      },
    },
    scales: {
      x: {
        stacked: !!o.stacked,
        grid: { display: false },
        border: { color: v('--axis') },
        ticks: { color: muted, font: { size: 11 }, maxRotation: 0, autoSkipPadding: 14 },
      },
      y: {
        stacked: !!o.stacked,
        beginAtZero: true,
        max: o.max,
        grid: { color: v('--grid') },
        border: { display: false },
        ticks: { color: muted, font: { size: 11 }, maxTicksLimit: 5, callback: o.tick },
      },
    },
  };
}

// series: [{ label, data, slot }]; slot picks --series-N.
export function line(canvas, labels, series, o = {}) {
  const card = v('--card');
  const chart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: series.map((s) => ({
        label: s.label,
        data: s.data,
        borderColor: v(`--series-${s.slot}`),
        backgroundColor: v(`--series-${s.slot}`),
        borderWidth: 2,
        pointRadius: labels.length <= 2 ? 4 : 0,
        pointHoverRadius: 5,
        pointHoverBorderWidth: 2,
        pointHoverBorderColor: card,
        tension: 0.25,
        spanGaps: true,
      })),
    },
    options: options(series.length, o),
  });
  live.push(chart);
  return chart;
}

export function bars(canvas, labels, series, o = {}) {
  const card = v('--card');
  const last = series.length - 1;
  const chart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: series.map((s, i) => {
        const top = !o.stacked || i === last;
        return {
          label: s.label,
          data: s.data,
          backgroundColor: s.colors || v(`--series-${s.slot}`),
          borderRadius: top ? { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 } : 0,
          borderSkipped: false,
          // A 2px gap in the card's color between stacked parts.
          borderColor: card,
          borderWidth: o.stacked && i > 0 ? { top: 0, left: 0, right: 0, bottom: 2 } : 0,
          maxBarThickness: 30,
          categoryPercentage: 0.82,
          barPercentage: 0.92,
        };
      }),
    },
    options: options(series.length, o),
  });
  live.push(chart);
  return chart;
}
