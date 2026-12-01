import { ChartLine, Table } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { useIsStale, useSummary } from '../hooks/streamContext.ts';
import { useTheme } from '../hooks/useTheme.ts';
import type { Series } from '../utils/aggregates.ts';
import { formatClock, formatCount, formatMs, NOT_AVAILABLE } from '../utils/helpers.ts';

const TABLE_ROWS = 60;

const toData = (series: Series): uPlot.AlignedData => [series.time, series.average, series.maximum];

/** Draws a dot where a value has no neighbour, which a line alone would hide. */
const isolatedPoints: uPlot.Series.Points.Filter = (plot, seriesIndex) => {
  const values = plot.data[seriesIndex] ?? [];
  const lonely: number[] = [];
  values.forEach((value, i) => {
    if (value != null && values[i - 1] == null && values[i + 1] == null) lonely.push(i);
  });
  return lonely.length ? lonely : null;
};

function createOptions(
  width: number,
  height: number,
  onHover: (index: number | null) => void,
): uPlot.Options {
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(name).trim();
  const axis: uPlot.Axis = {
    stroke: color('--text-muted'),
    grid: { stroke: color('--line'), width: 1 },
    ticks: { show: false },
    font: '12px "IBM Plex Sans", sans-serif',
  };
  const line = (label: string, stroke: string): uPlot.Series => ({
    label,
    stroke,
    width: 2,
    spanGaps: false,
    points: { show: false, size: 6, fill: stroke, filter: isolatedPoints },
  });

  return {
    width,
    height,
    legend: { show: false },
    cursor: { drag: { x: false, y: false }, y: false },
    scales: { y: { range: (_plot, _min, max) => [0, Math.max(100, max * 1.1)] } },
    axes: [
      { ...axis, space: 90, values: (_plot, ticks) => ticks.map((t) => formatClock(t * 1000)) },
      { ...axis, size: 64, values: (_plot, ticks) => ticks.map(formatCount) },
    ],
    series: [
      {},
      line('Average', color('--series-average')),
      line('Maximum', color('--series-maximum')),
    ],
    hooks: { setCursor: [(plot) => onHover(plot.cursor.idx ?? null)] },
  };
}

/** uPlot is imperative: create once, feed it data, destroy it on unmount. */
function Plot({ series, onHover }: { series: Series; onHover: (index: number | null) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const seriesRef = useRef(series);
  const { theme } = useTheme();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const size = () => ({
      width: Math.max(host.clientWidth, 200),
      height: host.clientHeight || 260,
    });
    const { width, height } = size();
    const plot = new uPlot(createOptions(width, height, onHover), toData(seriesRef.current), host);
    plotRef.current = plot;
    const observer = new ResizeObserver(() => plot.setSize(size()));
    observer.observe(host);
    return () => {
      observer.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
    // Recreated on theme change because the canvas holds resolved colours.
  }, [theme, onHover]);

  useEffect(() => {
    seriesRef.current = series;
    plotRef.current?.setData(toData(series));
  }, [series]);

  return <div ref={hostRef} className="plot" aria-hidden="true" />;
}

function SeriesTable({ series }: { series: Series }) {
  const rows = series.time
    .map((time, i) => ({ time, average: series.average[i], maximum: series.maximum[i] }))
    .filter((row) => row.average != null)
    .slice(-TABLE_ROWS)
    .reverse();
  const cell = (value: number | null | undefined) =>
    value == null ? NOT_AVAILABLE : formatMs(value);

  return (
    <div className="plot table-scroll" tabIndex={0} role="region" aria-label="Chart data">
      <table>
        <caption className="sr-only">
          Response time per {series.stepSeconds} second step, newest first
        </caption>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Average</th>
            <th scope="col">Maximum</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.time}>
              <td>{formatClock(row.time * 1000)}</td>
              <td>{cell(row.average)}</td>
              <td>{cell(row.maximum)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const latestIndex = (series: Series): number => series.average.findLastIndex((v) => v != null);

export function LiveChart() {
  const summary = useSummary();
  const stale = useIsStale();
  const [asTable, setAsTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  if (!summary) return null;

  const { series } = summary;
  const hovering = hover !== null && series.average[hover] != null;
  const index = hovering ? hover : latestIndex(series);
  const time = series.time[index];
  const value = (list: (number | null)[]) => {
    const found = list[index];
    return found == null ? NOT_AVAILABLE : formatMs(found);
  };
  const ToggleIcon = asTable ? ChartLine : Table;

  return (
    <section className={stale ? 'panel stale' : 'panel'} aria-labelledby="chart-title">
      <div className="panel-head">
        <div>
          <h2 id="chart-title">Response time</h2>
          <p className="panel-note">
            {time === undefined
              ? 'No values in this view'
              : `${hovering ? 'At' : 'Latest,'} ${formatClock(time * 1000)}`}
          </p>
        </div>
        <ul className="legend">
          <li>
            <span className="swatch swatch-average" aria-hidden="true" />
            Average <strong>{value(series.average)}</strong>
          </li>
          <li>
            <span className="swatch swatch-maximum" aria-hidden="true" />
            Maximum <strong>{value(series.maximum)}</strong>
          </li>
        </ul>
        <button type="button" className="button" onClick={() => setAsTable((v) => !v)}>
          <ToggleIcon size={16} aria-hidden="true" />
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>
      {asTable ? <SeriesTable series={series} /> : <Plot series={series} onHover={setHover} />}
    </section>
  );
}
