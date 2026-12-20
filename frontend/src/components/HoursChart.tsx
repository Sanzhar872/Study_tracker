import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { EntryWithContext, Subject } from "../types";
import {
  aggregateBySubject,
  aggregateTotal,
  bucketRange,
  formatHours,
  getBuckets,
  EMPTY_PERIOD_LABELS,
  getYScale,
  SHOW_Y_LABELS,
  Y_BASE_MAX,
  type Granularity,
} from "../utils/chartBuckets";
import { formatDuration } from "../utils/duration";
import { IconBarChart } from "./Icons";

const MAX_SUBJECTS = 5;
const MIN_WIDTH = 260;
const DEFAULT_WIDTH = 680;
const COMPACT_BREAKPOINT = 480;
const HEIGHT = 264;
const HEIGHT_COMPACT = 216;
const PAD_L_WITH_LABELS = 36;
const PAD_R = 14;
const PAD_T = 20;
const PAD_B = 30;
const BAR_RADIUS = 7;
const BAR_FILL_RATIO = 0.54;
const BAR_MAX_W = 52;

const SHORT_GRANULARITY_LABELS: Record<Granularity, string> = {
  day: "7 дн",
  week: "5 нед",
  month: "6 мес",
};

type ViewMode = "total" | "subjects";

interface Props {
  subjects: Subject[];
  refreshKey?: number;
}

function topRoundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0 || w <= 0) return "";
  const radius = Math.min(r, w / 2, h);
  if (radius <= 0) return `M ${x},${y} h ${w} v ${h} h ${-w} Z`;
  return `M ${x},${y + radius}
    A ${radius},${radius} 0 0 1 ${x + radius},${y}
    L ${x + w - radius},${y}
    A ${radius},${radius} 0 0 1 ${x + w},${y + radius}
    L ${x + w},${y + h}
    L ${x},${y + h}
    Z`;
}

export default function HoursChart({ subjects, refreshKey }: Props) {
  const [mode, setMode] = useState<ViewMode>("total");
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [entries, setEntries] = useState<EntryWithContext[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);

  const wrapRef = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const gradientId = useId();
  const hasSubjects = subjects.length > 0;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(Math.max(Math.round(el.clientWidth), MIN_WIDTH));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasSubjects]);

  useEffect(() => {
    if (!initialized.current && subjects.length > 0) {
      setSelectedIds(subjects.slice(0, MAX_SUBJECTS).map((s) => s.id));
      initialized.current = true;
    }
  }, [subjects]);

  const buckets = useMemo(() => getBuckets(granularity), [granularity]);

  useEffect(() => {
    setActiveIndex(null);
  }, [granularity, mode]);

  useEffect(() => {
    const { startISO, endISO } = bucketRange(buckets);
    let cancelled = false;
    setLoading(true);
    api.entries
      .listRange(startISO, endISO)
      .then((data) => {
        if (!cancelled) setEntries(data);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [buckets, refreshKey]);

  const totalSeries = useMemo(() => aggregateTotal(entries, buckets), [entries, buckets]);

  const subjectSeries = useMemo(
    () => aggregateBySubject(entries, buckets, selectedIds),
    [entries, buckets, selectedIds]
  );

  // Breakdown across ALL subjects for the selected chart period
  const breakdown = useMemo(() => {
    const byId = new Map<number, { subject: Subject; hours: number }>();
    let total = 0;
    for (const entry of entries) {
      total += entry.hours;
      const subj = entry.topic.subject;
      const existing = byId.get(subj.id);
      if (existing) {
        existing.hours += entry.hours;
      } else {
        byId.set(subj.id, { subject: subj, hours: entry.hours });
      }
    }
    const items = Array.from(byId.values()).sort((a, b) => b.hours - a.hours);
    return { total, items };
  }, [entries]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const visibleSubjects = useMemo(
    () => subjects.filter((s) => selectedSet.has(s.id)),
    [subjects, selectedSet]
  );

  const grandTotal =
    mode === "total"
      ? totalSeries.reduce((a, b) => a + b, 0)
      : selectedIds.reduce(
          (sum, id) => sum + (subjectSeries[id]?.reduce((a, b) => a + b, 0) ?? 0),
          0
        );

  const yScale = useMemo(() => {
    let max = 0;
    if (mode === "total") {
      for (const v of totalSeries) max = Math.max(max, v);
    } else {
      for (const id of selectedIds) {
        for (const v of subjectSeries[id] ?? []) max = Math.max(max, v);
      }
    }
    return getYScale(max, Y_BASE_MAX[granularity]);
  }, [mode, granularity, totalSeries, subjectSeries, selectedIds]);

  function toggleSubject(id: number) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_SUBJECTS) return prev;
      return [...prev, id];
    });
  }

  const height = width < COMPACT_BREAKPOINT ? HEIGHT_COMPACT : HEIGHT;
  const showYLabels = SHOW_Y_LABELS[granularity];
  const padL = showYLabels ? PAD_L_WITH_LABELS : PAD_R;
  const plotW = width - padL - PAD_R;
  const plotH = height - PAD_T - PAD_B;
  const bandW = plotW / buckets.length;
  const barW = Math.min(bandW * BAR_FILL_RATIO, BAR_MAX_W);

  function yForValue(v: number): number {
    return PAD_T + plotH - (v / yScale.max) * plotH;
  }

  function bandCenterX(i: number): number {
    return padL + (i + 0.5) * bandW;
  }

  const baseY = yForValue(0);
  const blockedBySelection = mode === "subjects" && selectedIds.length === 0;
  const avgPerBucket = buckets.length > 0 ? breakdown.total / buckets.length : 0;

  // Clamp tooltip position inside container so it never clips off edges
  const tooltipLeft =
    activeIndex !== null
      ? Math.max(88, Math.min(width - 88, bandCenterX(activeIndex)))
      : 0;

  return (
    <section className="analytics-bento" aria-label="Аналитика учёбы">
      <div className="surface-card chart-card">
        <div className="chart-header">
          <div className="chart-title-group">
            <h2 className="section-title">
              <IconBarChart size={17} />
              <span>Активность</span>
            </h2>
            {!loading && grandTotal > 0 ? (
              <span className="chart-total-pill">{formatDuration(grandTotal)}</span>
            ) : null}
          </div>

          <div className="chart-controls">
            <div className="segmented" role="group" aria-label="Режим графика">
              <button
                type="button"
                className={`segmented-btn ${mode === "total" ? "is-active" : ""}`}
                onClick={() => setMode("total")}
              >
                Всего
              </button>
              <button
                type="button"
                className={`segmented-btn ${mode === "subjects" ? "is-active" : ""}`}
                onClick={() => setMode("subjects")}
              >
                По предметам
              </button>
            </div>

            <div className="segmented" role="group" aria-label="Период графика">
              {(["day", "week", "month"] as Granularity[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`segmented-btn ${granularity === g ? "is-active" : ""}`}
                  onClick={() => setGranularity(g)}
                >
                  {SHORT_GRANULARITY_LABELS[g]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {subjects.length === 0 ? (
          <div className="chart-empty">
            Сначала добавьте предметы на вкладке «Предметы и темы».
          </div>
        ) : (
          <>
            {mode === "subjects" ? (
              <div className="chart-chips">
                {subjects.map((s) => {
                  const active = selectedSet.has(s.id);
                  const disabled = !active && selectedIds.length >= MAX_SUBJECTS;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`chart-chip ${active ? "is-active" : ""}`}
                      style={{ "--chip-color": s.color } as React.CSSProperties}
                      disabled={disabled}
                      onClick={() => toggleSubject(s.id)}
                      title={disabled ? "Можно выбрать не больше 5 предметов" : s.name}
                    >
                      <span className="chart-chip-dot" aria-hidden="true" />
                      <span>{s.name}</span>
                    </button>
                  );
                })}
                <span className="chart-chip-count">
                  {selectedIds.length} / {MAX_SUBJECTS}
                </span>
              </div>
            ) : null}

            <div
              className="chart-svg-wrap"
              ref={wrapRef}
              onMouseLeave={() => setActiveIndex(null)}
            >
              {blockedBySelection ? (
                <div className="chart-empty">Выберите хотя бы один предмет</div>
              ) : loading ? (
                <div className="chart-empty" role="status" aria-live="polite">
                  Загрузка данных…
                </div>
              ) : grandTotal === 0 ? (
                <div className="chart-empty">Нет записей {EMPTY_PERIOD_LABELS[granularity]}</div>
              ) : (
                <svg
                  viewBox={`0 0 ${width} ${height}`}
                  width={width}
                  height={height}
                  className="chart-svg"
                  role="img"
                  aria-label={`График учёбы: всего ${formatDuration(grandTotal)}`}
                >
                  <defs>
                    <linearGradient id={`${gradientId}-bar`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1B6B50" />
                      <stop offset="100%" stopColor="#3B8E70" />
                    </linearGradient>
                    <linearGradient id={`${gradientId}-bar-hover`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#14553F" />
                      <stop offset="100%" stopColor="#1B6B50" />
                    </linearGradient>
                  </defs>

                  {yScale.ticks.map((hour) => {
                    const y = yForValue(hour);
                    return (
                      <g key={hour}>
                        <line
                          x1={padL}
                          x2={width - PAD_R}
                          y1={y}
                          y2={y}
                          className={hour === 0 ? "chart-baseline" : "chart-gridline"}
                        />
                        {showYLabels ? (
                          <text
                            x={padL - 9}
                            y={y}
                            className="chart-axis-label"
                            textAnchor="end"
                            dy="0.32em"
                          >
                            {hour}ч
                          </text>
                        ) : null}
                      </g>
                    );
                  })}

                  {activeIndex !== null ? (
                    <rect
                      x={padL + activeIndex * bandW + 2}
                      y={PAD_T}
                      width={Math.max(bandW - 4, 0)}
                      height={plotH}
                      rx={8}
                      className="chart-hover-band"
                    />
                  ) : null}

                  {buckets.map((b, i) => (
                    <text
                      key={b.key}
                      x={bandCenterX(i)}
                      y={height - PAD_B + 18}
                      className={`chart-axis-label ${activeIndex === i ? "is-active" : ""}`}
                      textAnchor="middle"
                    >
                      {b.label}
                    </text>
                  ))}

                  {mode === "total"
                    ? buckets.map((b, i) => {
                        const value = totalSeries[i] ?? 0;
                        const barX = bandCenterX(i) - barW / 2;
                        const topY = yForValue(value);
                        const barH = Math.max(baseY - topY, 0);
                        const isHovered = activeIndex === i;
                        const isDimmed = activeIndex !== null && !isHovered;

                        return (
                          <g
                            key={b.key}
                            className={`chart-bar-group ${isDimmed ? "is-dimmed" : ""}`}
                          >
                            {value > 0 ? (
                              <path
                                d={topRoundedRectPath(barX, topY, barW, barH, BAR_RADIUS)}
                                fill={
                                  isHovered
                                    ? `url(#${gradientId}-bar-hover)`
                                    : `url(#${gradientId}-bar)`
                                }
                              />
                            ) : (
                              <rect
                                x={barX}
                                y={baseY - 3}
                                width={barW}
                                height={3}
                                rx={1.5}
                                className="chart-zero-bar"
                              />
                            )}
                            <rect
                              x={padL + i * bandW}
                              y={PAD_T}
                              width={bandW}
                              height={plotH}
                              fill="transparent"
                              tabIndex={0}
                              role="button"
                              aria-label={`${b.fullLabel}: ${formatHours(value)} ч`}
                              className="chart-hit-zone"
                              onMouseEnter={() => setActiveIndex(i)}
                              onFocus={() => setActiveIndex(i)}
                              onClick={() => setActiveIndex((prev) => (prev === i ? null : i))}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setActiveIndex(i);
                                }
                              }}
                            />
                          </g>
                        );
                      })
                    : null}

                  {mode === "subjects" ? (
                    <>
                      {visibleSubjects.map((s) => {
                        const values = subjectSeries[s.id] ?? [];
                        const d = values
                          .map((v, i) => `${i === 0 ? "M" : "L"} ${bandCenterX(i)},${yForValue(v)}`)
                          .join(" ");
                        return (
                          <g key={s.id}>
                            <path d={d} className="chart-line" stroke={s.color} />
                            {values.map((v, i) => (
                              <circle
                                key={i}
                                cx={bandCenterX(i)}
                                cy={yForValue(v)}
                                r={activeIndex === i ? 5.5 : 3.5}
                                fill={s.color}
                                className="chart-point"
                              />
                            ))}
                          </g>
                        );
                      })}

                      {activeIndex !== null ? (
                        <line
                          x1={bandCenterX(activeIndex)}
                          x2={bandCenterX(activeIndex)}
                          y1={PAD_T}
                          y2={height - PAD_B}
                          className="chart-crosshair"
                        />
                      ) : null}

                      {buckets.map((b, i) => (
                        <rect
                          key={b.key}
                          x={padL + i * bandW}
                          y={PAD_T}
                          width={bandW}
                          height={plotH}
                          fill="transparent"
                          tabIndex={0}
                          role="button"
                          aria-label={`${b.fullLabel}`}
                          className="chart-hit-zone"
                          onMouseEnter={() => setActiveIndex(i)}
                          onFocus={() => setActiveIndex(i)}
                          onClick={() => setActiveIndex((prev) => (prev === i ? null : i))}
                        />
                      ))}
                    </>
                  ) : null}
                </svg>
              )}

              {activeIndex !== null && !blockedBySelection && grandTotal > 0 ? (
                <div className="chart-tooltip" style={{ left: tooltipLeft }}>
                  <div className="chart-tooltip-title">{buckets[activeIndex].fullLabel}</div>
                  {mode === "total" ? (
                    <div className="chart-tooltip-total">
                      {formatDuration(totalSeries[activeIndex] ?? 0)}
                    </div>
                  ) : (
                    visibleSubjects.map((s) => (
                      <div key={s.id} className="chart-tooltip-row">
                        <span className="chart-chip-dot" style={{ background: s.color }} />
                        <span className="chart-tooltip-name">{s.name}</span>
                        <span className="chart-tooltip-value">
                          {formatHours(subjectSeries[s.id]?.[activeIndex] ?? 0)}&nbsp;ч
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>

      <aside className="surface-card breakdown-card" aria-label="Распределение по предметам">
        <div className="breakdown-header">
          <h2 className="section-title">По предметам</h2>
          <span className="breakdown-period">{SHORT_GRANULARITY_LABELS[granularity]}</span>
        </div>

        {breakdown.items.length === 0 ? (
          <div className="breakdown-empty">
            Здесь появится доля времени по каждому предмету за выбранный период.
          </div>
        ) : (
          <ul className="breakdown-list">
            {breakdown.items.map(({ subject, hours }) => {
              const pct = breakdown.total > 0 ? Math.round((hours / breakdown.total) * 100) : 0;
              return (
                <li key={subject.id} className="breakdown-item">
                  <div className="breakdown-row">
                    <span className="breakdown-name-wrap">
                      <span
                        className="breakdown-dot"
                        style={{ background: subject.color }}
                        aria-hidden="true"
                      />
                      <span className="breakdown-name">{subject.name}</span>
                    </span>
                    <span className="breakdown-metrics">
                      <strong>{formatDuration(hours)}</strong>
                      <span className="breakdown-pct">{pct}%</span>
                    </span>
                  </div>
                  <div className="breakdown-track" aria-hidden="true">
                    <div
                      className="breakdown-fill"
                      style={{ width: `${pct}%`, background: subject.color }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <footer className="breakdown-footer">
          <div className="breakdown-stat">
            <span>Среднее</span>
            <strong>{avgPerBucket > 0 ? formatDuration(avgPerBucket) : "0 мин"}</strong>
          </div>
          <div className="breakdown-stat">
            <span>Всего за период</span>
            <strong>{breakdown.total > 0 ? formatDuration(breakdown.total) : "0 мин"}</strong>
          </div>
        </footer>
      </aside>
    </section>
  );
}
