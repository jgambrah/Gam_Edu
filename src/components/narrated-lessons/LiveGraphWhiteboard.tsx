'use client';

import React, { Component, useMemo } from 'react';
import type { LiveGraphWhiteboardConfig, WhiteboardEvent } from '@/lib/narrated-lessons/types';

interface Props {
  config: LiveGraphWhiteboardConfig;
  audioCurrent: number;
  isPlaying: boolean;
  showAll: boolean;
}

interface BoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}
interface BoundaryState {
  hasError: boolean;
}

/**
 * Safety boundary so any unexpected runtime error in the live vector whiteboard
 * seamlessly falls back to the static sanitized SVG diagram.
 */
export class WhiteboardErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

const FONT = 'Arial, Helvetica, sans-serif';
const PLOT = { x0: 112, y0: 162, w: 625, h: 448 };

function toneColors(tone?: 'info' | 'success' | 'warning' | 'danger') {
  switch (tone) {
    case 'success':
      return { bg: '#DCFCE7', stroke: '#16A34A', text: '#166534' };
    case 'warning':
      return { bg: '#FEF3C7', stroke: '#D97706', text: '#92400E' };
    case 'danger':
      return { bg: '#FEE2E2', stroke: '#DC2626', text: '#991B1B' };
    default:
      return { bg: '#EFF6FF', stroke: '#2563EB', text: '#1E3A8A' };
  }
}

export function LiveGraphWhiteboard({ config, audioCurrent, isPlaying, showAll }: Props) {
  const px = (x: number) => PLOT.x0 + ((x - config.xMin) / (config.xMax - config.xMin)) * PLOT.w;
  const py = (y: number) => PLOT.y0 + PLOT.h - ((y - config.yMin) / (config.yMax - config.yMin)) * PLOT.h;

  const sortedEvents = useMemo(
    () => [...config.events].sort((a, b) => a.atSec - b.atSec),
    [config.events],
  );

  // Events that have already triggered at audioCurrent (or all events if showAll)
  const visibleEvents = useMemo(() => {
    if (showAll) return sortedEvents;
    return sortedEvents.filter((ev) => audioCurrent >= ev.atSec);
  }, [sortedEvents, audioCurrent, showAll]);

  // The single most recent event (for the live animated teacher pen + active axis trace!)
  const latestEvent: WhiteboardEvent | null =
    !showAll && visibleEvents.length > 0 ? visibleEvents[visibleEvents.length - 1] : null;

  // Compute where the glowing Teacher Pen / Pointer should rest right now
  const penPos = useMemo(() => {
    if (!latestEvent) return null;
    if (latestEvent.type === 'plot') {
      return { x: px(latestEvent.x), y: py(latestEvent.y), color: latestEvent.color ?? '#2563EB' };
    }
    if (latestEvent.type === 'drawLine') {
      return { x: px(latestEvent.x2), y: py(latestEvent.y2), color: latestEvent.color ?? '#16A34A' };
    }
    if (latestEvent.type === 'estimate') {
      return { x: px(latestEvent.x), y: py(latestEvent.y), color: '#16A34A' };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestEvent, config.xMin, config.xMax, config.yMin, config.yMax]);

  // Build concise live notepad entries from events that have a note or callout text
  const notepadItems = useMemo(() => {
    const items: Array<{
      id: string;
      text: string;
      tone: 'info' | 'success' | 'warning' | 'danger';
      active: boolean;
      done: boolean;
    }> = [];
    for (const ev of sortedEvents) {
      const triggered = showAll || audioCurrent >= ev.atSec;
      const isLatest = latestEvent?.id === ev.id;
      if (ev.type === 'callout') {
        items.push({
          id: ev.id,
          text: ev.text,
          tone: ev.tone ?? 'info',
          active: isLatest,
          done: triggered,
        });
      } else if (ev.note) {
        items.push({
          id: ev.id,
          text: ev.note,
          tone: ev.type === 'estimate' ? 'success' : 'info',
          active: isLatest,
          done: triggered,
        });
      }
    }
    return items.slice(0, 6);
  }, [sortedEvents, showAll, audioCurrent, latestEvent]);

  const pillW = Math.min(470, Math.max(260, (config.pillText?.length ?? 0) * 10 + 44));

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1280 720"
      role="img"
      aria-label={config.title}
      className="h-full w-full select-none"
    >
      <title>{config.title}</title>
      <rect x="0" y="0" width="1280" height="720" fill="#FFFDF7" />

      {/* Header bar */}
      <rect x="0" y="0" width="1280" height="114" fill="#EFF6FF" />
      <line x1="0" y1="114" x2="1280" y2="114" stroke="#BFDBFE" strokeWidth="3" />
      <text x="44" y="52" fontSize="34" fontFamily={FONT} fontWeight="bold" fill="#0F172A">
        {config.title}
      </text>
      {config.subtitle && (
        <text x="44" y="90" fontSize="19" fontFamily={FONT} fill="#475569">
          {config.subtitle}
        </text>
      )}
      {config.pillText && (
        <g>
          <rect
            x={1236 - pillW}
            y="28"
            width={pillW}
            height="56"
            rx="28"
            fill="#DBEAFE"
            stroke="#1D4ED8"
            strokeWidth="2.5"
          />
          <text
            x={1236 - pillW / 2}
            y="62"
            fontSize="18"
            fontFamily={FONT}
            fontWeight="bold"
            textAnchor="middle"
            fill="#1E3A8A"
          >
            {config.pillText}
          </text>
        </g>
      )}

      {/* Coordinate Grid */}
      <rect
        x={PLOT.x0}
        y={PLOT.y0}
        width={PLOT.w}
        height={PLOT.h}
        fill="#FFFFFF"
        stroke="#CBD5E1"
        strokeWidth="2"
      />
      {config.xTicks.map((xv) => {
        const x = px(xv);
        return (
          <g key={`xt-${xv}`}>
            <line x1={x} y1={PLOT.y0} x2={x} y2={PLOT.y0 + PLOT.h} stroke="#E2E8F0" strokeWidth="1.5" />
            <line x1={x} y1={PLOT.y0 + PLOT.h} x2={x} y2={PLOT.y0 + PLOT.h + 7} stroke="#334155" strokeWidth="2.5" />
            <text
              x={x}
              y={PLOT.y0 + PLOT.h + 28}
              fontSize="17"
              fontFamily={FONT}
              fontWeight="bold"
              textAnchor="middle"
              fill="#334155"
            >
              {xv}
            </text>
          </g>
        );
      })}
      {config.yTicks.map((yv) => {
        const y = py(yv);
        return (
          <g key={`yt-${yv}`}>
            <line x1={PLOT.x0} y1={y} x2={PLOT.x0 + PLOT.w} y2={y} stroke="#E2E8F0" strokeWidth="1.5" />
            <line x1={PLOT.x0 - 7} y1={y} x2={PLOT.x0} y2={y} stroke="#334155" strokeWidth="2.5" />
            <text
              x={PLOT.x0 - 14}
              y={y + 6}
              fontSize="17"
              fontFamily={FONT}
              fontWeight="bold"
              textAnchor="end"
              fill="#334155"
            >
              {yv}
            </text>
          </g>
        );
      })}
      {/* Bold axes */}
      <line x1={PLOT.x0} y1={PLOT.y0} x2={PLOT.x0} y2={PLOT.y0 + PLOT.h} stroke="#0F172A" strokeWidth="3.5" />
      <line
        x1={PLOT.x0}
        y1={PLOT.y0 + PLOT.h}
        x2={PLOT.x0 + PLOT.w}
        y2={PLOT.y0 + PLOT.h}
        stroke="#0F172A"
        strokeWidth="3.5"
      />
      <text
        x={PLOT.x0 + PLOT.w / 2}
        y={PLOT.y0 + PLOT.h + 58}
        fontSize="20"
        fontFamily={FONT}
        fontWeight="bold"
        textAnchor="middle"
        fill="#0F172A"
      >
        {config.xLabel}
      </text>
      <text
        x={PLOT.x0 - 58}
        y={PLOT.y0 + PLOT.h / 2}
        fontSize="20"
        fontFamily={FONT}
        fontWeight="bold"
        textAnchor="middle"
        fill="#0F172A"
        transform={`rotate(-90 ${PLOT.x0 - 58} ${PLOT.y0 + PLOT.h / 2})`}
      >
        {config.yLabel}
      </text>

      {/* Optional initial static points (t=0) */}
      {config.initialPoints?.map((pt, i) => {
        const cx = px(pt.x);
        const cy = py(pt.y);
        const col = pt.color ?? '#475569';
        return pt.marker === 'cross' ? (
          <g key={`init-pt-${i}`}>
            <line x1={cx - 7} y1={cy - 7} x2={cx + 7} y2={cy + 7} stroke={col} strokeWidth="3" strokeLinecap="round" />
            <line x1={cx - 7} y1={cy + 7} x2={cx + 7} y2={cy - 7} stroke={col} strokeWidth="3" strokeLinecap="round" />
          </g>
        ) : (
          <circle key={`init-pt-${i}`} cx={cx} cy={cy} r="7.5" fill={col} stroke="#FFFFFF" strokeWidth="2" />
        );
      })}

      {/* Optional initial fitted line (t=0) */}
      {config.initialLine && (
        <line
          x1={px(config.initialLine.x1)}
          y1={py(config.initialLine.y1)}
          x2={px(config.initialLine.x2)}
          y2={py(config.initialLine.y2)}
          stroke={config.initialLine.color ?? '#1E3A8A'}
          strokeWidth="4.5"
          strokeLinecap="round"
        />
      )}

      {/* Live animated lines & estimates */}
      {visibleEvents.map((ev) => {
        if (ev.type === 'drawLine') {
          const x1 = px(ev.x1);
          const y1 = py(ev.y1);
          const x2 = px(ev.x2);
          const y2 = py(ev.y2);
          const col = ev.color ?? '#16A34A';
          return (
            <g key={ev.id} className="wb-fade-in">
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={col}
                strokeWidth="4.8"
                strokeLinecap="round"
                strokeDasharray={ev.dashed ? '10 7' : undefined}
                className={ev.dashed ? undefined : 'wb-line-draw'}
              />
              {ev.label && (
                <text
                  x={(x1 + x2) / 2 + 12}
                  y={(y1 + y2) / 2 - 14}
                  fontSize="18"
                  fontFamily={FONT}
                  fontWeight="bold"
                  fill={col}
                >
                  {ev.label}
                </text>
              )}
            </g>
          );
        }

        if (ev.type === 'estimate') {
          const cx = px(ev.x);
          const cy = py(ev.y);
          const by = PLOT.y0 + PLOT.h;
          const lx = PLOT.x0;
          return (
            <g key={ev.id} className="wb-fade-in">
              {ev.direction === 'xToY' ? (
                <>
                  <path
                    d={`M ${cx} ${by} L ${cx} ${cy}`}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    className="wb-line-draw"
                  />
                  <path
                    d={`M ${cx} ${cy} L ${lx} ${cy}`}
                    fill="none"
                    stroke="#16A34A"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    className="wb-line-draw-delayed"
                  />
                  <circle cx={cx} cy={by} r="6.5" fill="#2563EB" />
                  <circle cx={lx} cy={cy} r="6.5" fill="#16A34A" />
                </>
              ) : (
                <>
                  <path
                    d={`M ${lx} ${cy} L ${cx} ${cy}`}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    className="wb-line-draw"
                  />
                  <path
                    d={`M ${cx} ${cy} L ${cx} ${by}`}
                    fill="none"
                    stroke="#16A34A"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    className="wb-line-draw-delayed"
                  />
                  <circle cx={lx} cy={cy} r="6.5" fill="#2563EB" />
                  <circle cx={cx} cy={by} r="6.5" fill="#16A34A" />
                </>
              )}
              <circle cx={cx} cy={cy} r="10.5" fill="#16A34A" stroke="#FFFFFF" strokeWidth="3" />
              {ev.label && (
                <text x={cx + 14} y={cy - 12} fontSize="19" fontFamily={FONT} fontWeight="bold" fill="#15803D">
                  {ev.label}
                </text>
              )}
            </g>
          );
        }

        if (ev.type === 'plot') {
          const cx = px(ev.x);
          const cy = py(ev.y);
          const col = ev.color ?? '#2563EB';
          const isCurrent = latestEvent?.id === ev.id;
          const labelX = cx > PLOT.x0 + PLOT.w - 90 ? cx - 64 : cx + 14;
          const labelY = cy < PLOT.y0 + 35 ? cy + 22 : cy - 10;
          return (
            <g key={ev.id} className="wb-pop-in">
              {/* Live axis-to-point trace guides while teacher is plotting THIS coordinate */}
              {ev.traceAxes && isCurrent && (
                <g opacity="0.85">
                  <line
                    x1={cx}
                    y1={PLOT.y0 + PLOT.h}
                    x2={cx}
                    y2={cy}
                    stroke={col}
                    strokeWidth="2.8"
                    strokeDasharray="7 5"
                  />
                  <line
                    x1={PLOT.x0}
                    y1={cy}
                    x2={cx}
                    y2={cy}
                    stroke={col}
                    strokeWidth="2.8"
                    strokeDasharray="7 5"
                  />
                  <circle cx={cx} cy={PLOT.y0 + PLOT.h} r="5.5" fill={col} />
                  <circle cx={PLOT.x0} cy={cy} r="5.5" fill={col} />
                </g>
              )}
              {/* Highlight ring on the currently spoken point */}
              {isCurrent && (
                <circle
                  cx={cx}
                  cy={cy}
                  r="17"
                  fill="none"
                  stroke={col}
                  strokeWidth="3"
                  opacity="0.45"
                />
              )}
              {ev.marker === 'cross' ? (
                <g>
                  <line x1={cx - 8} y1={cy - 8} x2={cx + 8} y2={cy + 8} stroke={col} strokeWidth="3.8" strokeLinecap="round" />
                  <line x1={cx - 8} y1={cy + 8} x2={cx + 8} y2={cy - 8} stroke={col} strokeWidth="3.8" strokeLinecap="round" />
                </g>
              ) : (
                <circle cx={cx} cy={cy} r="9.5" fill={col} stroke="#FFFFFF" strokeWidth="2.5" />
              )}
              {ev.label && (
                <text x={labelX} y={labelY} fontSize="18" fontFamily={FONT} fontWeight="bold" fill={col}>
                  {ev.label}
                </text>
              )}
            </g>
          );
        }

        return null;
      })}

      {/* Animated Teacher Pen / Live Pointer gliding smoothly to each coordinate */}
      {penPos && (
        <g
          style={{
            transform: `translate(${penPos.x}px, ${penPos.y}px)`,
            transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <circle
            cx="0"
            cy="0"
            r={isPlaying ? 14 : 11}
            fill={penPos.color}
            opacity="0.18"
          />
          {/* Minimal crisp pen nib pointing at (0,0) */}
          <path
            d="M 2 -2 L 24 -24 L 31 -17 L 9 5 L 1 7 Z"
            fill="#0F172A"
            stroke="#FFFFFF"
            strokeWidth="2"
          />
          <circle cx="0" cy="0" r="3.5" fill="#F59E0B" />
        </g>
      )}

      {/* Right-hand Live Teacher Notepad */}
      <g>
        <rect
          x="775"
          y="162"
          width="460"
          height="448"
          rx="18"
          fill="#F8FAFC"
          stroke="#93C5FD"
          strokeWidth="2.5"
        />
        <rect x="791" y="147" width="265" height="30" rx="15" fill="#1D4ED8" />
        <text
          x="923"
          y="168"
          fontSize="15"
          fontFamily={FONT}
          fontWeight="bold"
          textAnchor="middle"
          fill="#FFFFFF"
        >
          {config.notepadTitle ?? 'LIVE TEACHER STEPS'}
        </text>

        {notepadItems.map((item, idx) => {
          const y = 198 + idx * 64;
          const colors = toneColors(item.tone);
          return (
            <g
              key={item.id}
              style={{
                opacity: item.done ? 1 : 0.28,
                transition: 'opacity 320ms ease-out',
              }}
            >
              <rect
                x="797"
                y={y}
                width="416"
                height="52"
                rx="13"
                fill={item.done ? colors.bg : '#FFFFFF'}
                stroke={item.active ? '#0F172A' : item.done ? colors.stroke : '#CBD5E1'}
                strokeWidth={item.active ? '3' : '2'}
              />
              <text
                x="816"
                y={y + 32}
                fontSize="17"
                fontFamily={FONT}
                fontWeight="bold"
                fill={item.done ? colors.text : '#64748B'}
              >
                {item.done ? '✓ ' : '○ '}
                {item.text}
              </text>
            </g>
          );
        })}

        {visibleEvents.length === 0 && !showAll && (
          <text
            x="1005"
            y="592"
            fontSize="16"
            fontFamily={FONT}
            fontWeight="bold"
            textAnchor="middle"
            fill="#1D4ED8"
          >
            Press Play to watch Teacher Kore plot live ▶
          </text>
        )}
      </g>
    </svg>
  );
}
