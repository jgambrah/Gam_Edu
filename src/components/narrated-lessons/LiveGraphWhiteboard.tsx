'use client';

import React, { Component, useMemo } from 'react';
import type {
  AlgebraStepsWhiteboardConfig,
  BarWhiteboardConfig,
  LiveGraphWhiteboardConfig,
  NumberLineWhiteboardConfig,
  PieWhiteboardConfig,
  ScatterWhiteboardConfig,
  VennWhiteboardConfig,
  WaffleWhiteboardConfig,
  WhiteboardEvent,
} from '@/lib/narrated-lessons/types';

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

type Tone = 'info' | 'success' | 'warning' | 'danger';
interface NotepadItem {
  id: string;
  text: string;
  tone: Tone;
  active: boolean;
  done: boolean;
}

function toneColors(tone?: Tone) {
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

function WhiteboardHeader({ title, subtitle, pillText }: { title: string; subtitle?: string; pillText?: string }) {
  const pillW = Math.min(470, Math.max(260, (pillText?.length ?? 0) * 10 + 44));
  return (
    <g>
      <rect x="0" y="0" width="1280" height="114" fill="#EFF6FF" />
      <line x1="0" y1="114" x2="1280" y2="114" stroke="#BFDBFE" strokeWidth="3" />
      <text x="44" y="52" fontSize="34" fontFamily={FONT} fontWeight="bold" fill="#0F172A">
        {title}
      </text>
      {subtitle && (
        <text x="44" y="90" fontSize="19" fontFamily={FONT} fill="#475569">
          {subtitle}
        </text>
      )}
      {pillText && (
        <g>
          <rect x={1236 - pillW} y="28" width={pillW} height="56" rx="28" fill="#DBEAFE" stroke="#1D4ED8" strokeWidth="2.5" />
          <text x={1236 - pillW / 2} y="62" fontSize="18" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#1E3A8A">
            {pillText}
          </text>
        </g>
      )}
    </g>
  );
}

function TeacherNotepad({
  title,
  items,
  showPlayHint,
}: {
  title?: string;
  items: NotepadItem[];
  showPlayHint: boolean;
}) {
  return (
    <g>
      <rect x="775" y="162" width="460" height="448" rx="18" fill="#F8FAFC" stroke="#93C5FD" strokeWidth="2.5" />
      <rect x="791" y="147" width="265" height="30" rx="15" fill="#1D4ED8" />
      <text x="923" y="168" fontSize="15" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#FFFFFF">
        {title ?? 'LIVE TEACHER STEPS'}
      </text>
      {items.slice(0, 6).map((item, idx) => {
        const y = 198 + idx * 64;
        const colors = toneColors(item.tone);
        return (
          <g key={item.id} style={{ opacity: item.done ? 1 : 0.28, transition: 'opacity 320ms ease-out' }}>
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
            <text x="816" y={y + 32} fontSize="17" fontFamily={FONT} fontWeight="bold" fill={item.done ? colors.text : '#64748B'}>
              {item.done ? '✓ ' : '○ '}
              {item.text}
            </text>
          </g>
        );
      })}
      {showPlayHint && (
        <text x="1005" y="592" fontSize="16" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#1D4ED8">
          Press Play to watch Teacher Kore live ▶
        </text>
      )}
    </g>
  );
}

function TeacherPen({ x, y, color, isPlaying }: { x: number; y: number; color: string; isPlaying: boolean }) {
  return (
    <g
      style={{
        transform: `translate(${x}px, ${y}px)`,
        transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <circle cx="0" cy="0" r={isPlaying ? 14 : 11} fill={color} opacity="0.18" />
      <path d="M 2 -2 L 24 -24 L 31 -17 L 9 5 L 1 7 Z" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2" />
      <circle cx="0" cy="0" r="3.5" fill="#F59E0B" />
    </g>
  );
}

/* ============================================================================
 * 1. SCATTER PLOT WHITEBOARD
 * ============================================================================ */
function ScatterWhiteboard({
  config,
  audioCurrent,
  isPlaying,
  showAll,
}: {
  config: ScatterWhiteboardConfig;
  audioCurrent: number;
  isPlaying: boolean;
  showAll: boolean;
}) {
  const px = (x: number) => PLOT.x0 + ((x - config.xMin) / (config.xMax - config.xMin)) * PLOT.w;
  const py = (y: number) => PLOT.y0 + PLOT.h - ((y - config.yMin) / (config.yMax - config.yMin)) * PLOT.h;

  const sortedEvents = useMemo(() => [...config.events].sort((a, b) => a.atSec - b.atSec), [config.events]);
  const visibleEvents = useMemo(
    () => (showAll ? sortedEvents : sortedEvents.filter((ev) => audioCurrent >= ev.atSec)),
    [sortedEvents, audioCurrent, showAll],
  );
  const latestEvent: WhiteboardEvent | null = !showAll && visibleEvents.length > 0 ? visibleEvents[visibleEvents.length - 1] : null;

  const penPos = useMemo(() => {
    if (!latestEvent) return null;
    if (latestEvent.type === 'plot') return { x: px(latestEvent.x), y: py(latestEvent.y), color: latestEvent.color ?? '#2563EB' };
    if (latestEvent.type === 'drawLine') return { x: px(latestEvent.x2), y: py(latestEvent.y2), color: latestEvent.color ?? '#16A34A' };
    if (latestEvent.type === 'estimate') return { x: px(latestEvent.x), y: py(latestEvent.y), color: '#16A34A' };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestEvent, config.xMin, config.xMax, config.yMin, config.yMax]);

  const notepadItems: NotepadItem[] = useMemo(() => {
    const items: NotepadItem[] = [];
    for (const ev of sortedEvents) {
      const done = showAll || audioCurrent >= ev.atSec;
      const active = latestEvent?.id === ev.id;
      if (ev.type === 'callout') items.push({ id: ev.id, text: ev.text, tone: ev.tone ?? 'info', active, done });
      else if (ev.note) items.push({ id: ev.id, text: ev.note, tone: ev.type === 'estimate' ? 'success' : 'info', active, done });
    }
    return items;
  }, [sortedEvents, showAll, audioCurrent, latestEvent]);

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" role="img" aria-label={config.title} className="h-full w-full select-none">
      <title>{config.title}</title>
      <rect x="0" y="0" width="1280" height="720" fill="#FFFDF7" />
      <WhiteboardHeader title={config.title} subtitle={config.subtitle} pillText={config.pillText} />

      <rect x={PLOT.x0} y={PLOT.y0} width={PLOT.w} height={PLOT.h} fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
      {config.xTicks.map((xv) => {
        const x = px(xv);
        return (
          <g key={`xt-${xv}`}>
            <line x1={x} y1={PLOT.y0} x2={x} y2={PLOT.y0 + PLOT.h} stroke="#E2E8F0" strokeWidth="1.5" />
            <line x1={x} y1={PLOT.y0 + PLOT.h} x2={x} y2={PLOT.y0 + PLOT.h + 7} stroke="#334155" strokeWidth="2.5" />
            <text x={x} y={PLOT.y0 + PLOT.h + 28} fontSize="17" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#334155">{xv}</text>
          </g>
        );
      })}
      {config.yTicks.map((yv) => {
        const y = py(yv);
        return (
          <g key={`yt-${yv}`}>
            <line x1={PLOT.x0} y1={y} x2={PLOT.x0 + PLOT.w} y2={y} stroke="#E2E8F0" strokeWidth="1.5" />
            <line x1={PLOT.x0 - 7} y1={y} x2={PLOT.x0} y2={y} stroke="#334155" strokeWidth="2.5" />
            <text x={PLOT.x0 - 14} y={y + 6} fontSize="17" fontFamily={FONT} fontWeight="bold" textAnchor="end" fill="#334155">{yv}</text>
          </g>
        );
      })}
      <line x1={PLOT.x0} y1={PLOT.y0} x2={PLOT.x0} y2={PLOT.y0 + PLOT.h} stroke="#0F172A" strokeWidth="3.5" />
      <line x1={PLOT.x0} y1={PLOT.y0 + PLOT.h} x2={PLOT.x0 + PLOT.w} y2={PLOT.y0 + PLOT.h} stroke="#0F172A" strokeWidth="3.5" />
      <text x={PLOT.x0 + PLOT.w / 2} y={PLOT.y0 + PLOT.h + 58} fontSize="20" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#0F172A">{config.xLabel}</text>
      <text x={PLOT.x0 - 58} y={PLOT.y0 + PLOT.h / 2} fontSize="20" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#0F172A" transform={`rotate(-90 ${PLOT.x0 - 58} ${PLOT.y0 + PLOT.h / 2})`}>{config.yLabel}</text>

      {config.initialPoints?.map((pt, i) => {
        const cx = px(pt.x), cy = py(pt.y), col = pt.color ?? '#475569';
        return pt.marker === 'cross' ? (
          <g key={`init-pt-${i}`}>
            <line x1={cx - 7} y1={cy - 7} x2={cx + 7} y2={cy + 7} stroke={col} strokeWidth="3" strokeLinecap="round" />
            <line x1={cx - 7} y1={cy + 7} x2={cx + 7} y2={cy - 7} stroke={col} strokeWidth="3" strokeLinecap="round" />
          </g>
        ) : (
          <circle key={`init-pt-${i}`} cx={cx} cy={cy} r="7.5" fill={col} stroke="#FFFFFF" strokeWidth="2" />
        );
      })}
      {config.initialLine && (
        <line x1={px(config.initialLine.x1)} y1={py(config.initialLine.y1)} x2={px(config.initialLine.x2)} y2={py(config.initialLine.y2)} stroke={config.initialLine.color ?? '#1E3A8A'} strokeWidth="4.5" strokeLinecap="round" />
      )}

      {visibleEvents.map((ev) => {
        if (ev.type === 'drawLine') {
          const x1 = px(ev.x1), y1 = py(ev.y1), x2 = px(ev.x2), y2 = py(ev.y2), col = ev.color ?? '#16A34A';
          return (
            <g key={ev.id} className="wb-fade-in">
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth="4.8" strokeLinecap="round" strokeDasharray={ev.dashed ? '10 7' : undefined} className={ev.dashed ? undefined : 'wb-line-draw'} />
              {ev.label && <text x={(x1 + x2) / 2 + 12} y={(y1 + y2) / 2 - 14} fontSize="18" fontFamily={FONT} fontWeight="bold" fill={col}>{ev.label}</text>}
            </g>
          );
        }
        if (ev.type === 'estimate') {
          const cx = px(ev.x), cy = py(ev.y), by = PLOT.y0 + PLOT.h, lx = PLOT.x0;
          return (
            <g key={ev.id} className="wb-fade-in">
              {ev.direction === 'xToY' ? (
                <>
                  <path d={`M ${cx} ${by} L ${cx} ${cy}`} fill="none" stroke="#2563EB" strokeWidth="3.5" strokeLinecap="round" className="wb-line-draw" />
                  <path d={`M ${cx} ${cy} L ${lx} ${cy}`} fill="none" stroke="#16A34A" strokeWidth="3.5" strokeLinecap="round" className="wb-line-draw-delayed" />
                  <circle cx={cx} cy={by} r="6.5" fill="#2563EB" />
                  <circle cx={lx} cy={cy} r="6.5" fill="#16A34A" />
                </>
              ) : (
                <>
                  <path d={`M ${lx} ${cy} L ${cx} ${cy}`} fill="none" stroke="#2563EB" strokeWidth="3.5" strokeLinecap="round" className="wb-line-draw" />
                  <path d={`M ${cx} ${cy} L ${cx} ${by}`} fill="none" stroke="#16A34A" strokeWidth="3.5" strokeLinecap="round" className="wb-line-draw-delayed" />
                  <circle cx={lx} cy={cy} r="6.5" fill="#2563EB" />
                  <circle cx={cx} cy={by} r="6.5" fill="#16A34A" />
                </>
              )}
              <circle cx={cx} cy={cy} r="10.5" fill="#16A34A" stroke="#FFFFFF" strokeWidth="3" />
              {ev.label && <text x={cx + 14} y={cy - 12} fontSize="19" fontFamily={FONT} fontWeight="bold" fill="#15803D">{ev.label}</text>}
            </g>
          );
        }
        if (ev.type === 'plot') {
          const cx = px(ev.x), cy = py(ev.y), col = ev.color ?? '#2563EB', isCurrent = latestEvent?.id === ev.id;
          const labelX = cx > PLOT.x0 + PLOT.w - 90 ? cx - 64 : cx + 14;
          const labelY = cy < PLOT.y0 + 35 ? cy + 22 : cy - 10;
          return (
            <g key={ev.id} className="wb-pop-in">
              {ev.traceAxes && isCurrent && (
                <g opacity="0.85">
                  <line x1={cx} y1={PLOT.y0 + PLOT.h} x2={cx} y2={cy} stroke={col} strokeWidth="2.8" strokeDasharray="7 5" />
                  <line x1={PLOT.x0} y1={cy} x2={cx} y2={cy} stroke={col} strokeWidth="2.8" strokeDasharray="7 5" />
                  <circle cx={cx} cy={PLOT.y0 + PLOT.h} r="5.5" fill={col} />
                  <circle cx={PLOT.x0} cy={cy} r="5.5" fill={col} />
                </g>
              )}
              {isCurrent && <circle cx={cx} cy={cy} r="17" fill="none" stroke={col} strokeWidth="3" opacity="0.45" />}
              {ev.marker === 'cross' ? (
                <g>
                  <line x1={cx - 8} y1={cy - 8} x2={cx + 8} y2={cy + 8} stroke={col} strokeWidth="3.8" strokeLinecap="round" />
                  <line x1={cx - 8} y1={cy + 8} x2={cx + 8} y2={cy - 8} stroke={col} strokeWidth="3.8" strokeLinecap="round" />
                </g>
              ) : (
                <circle cx={cx} cy={cy} r="9.5" fill={col} stroke="#FFFFFF" strokeWidth="2.5" />
              )}
              {ev.label && <text x={labelX} y={labelY} fontSize="18" fontFamily={FONT} fontWeight="bold" fill={col}>{ev.label}</text>}
            </g>
          );
        }
        return null;
      })}

      {penPos && <TeacherPen x={penPos.x} y={penPos.y} color={penPos.color} isPlaying={isPlaying} />}
      <TeacherNotepad title={config.notepadTitle} items={notepadItems} showPlayHint={visibleEvents.length === 0 && !showAll} />
    </svg>
  );
}

/* ============================================================================
 * 2. PIE CHART WHITEBOARD (sectors fill in live around the circle)
 * ============================================================================ */
function pieSectorPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const rad = (d: number) => ((d - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startDeg));
  const y1 = cy + r * Math.sin(rad(startDeg));
  const x2 = cx + r * Math.cos(rad(endDeg));
  const y2 = cy + r * Math.sin(rad(endDeg));
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}

function PieWhiteboard({
  config,
  audioCurrent,
  isPlaying,
  showAll,
}: {
  config: PieWhiteboardConfig;
  audioCurrent: number;
  isPlaying: boolean;
  showAll: boolean;
}) {
  const cx = 395, cy = 395, r = 205;
  const sectors = useMemo(() => {
    let acc = 0;
    return config.slices.map((s) => {
      const startDeg = (acc / config.total) * 360;
      acc += s.value;
      const endDeg = (acc / config.total) * 360;
      const midRad = (((startDeg + endDeg) / 2 - 90) * Math.PI) / 180;
      return {
        ...s,
        startDeg,
        endDeg,
        lx: cx + r * 0.62 * Math.cos(midRad),
        ly: cy + r * 0.62 * Math.sin(midRad),
        penX: cx + r * 0.78 * Math.cos(midRad),
        penY: cy + r * 0.78 * Math.sin(midRad),
      };
    });
  }, [config.slices, config.total]);

  const visibleSlices = showAll ? sectors : sectors.filter((s) => audioCurrent >= s.atSec);
  const latestSlice = !showAll && visibleSlices.length > 0 ? visibleSlices[visibleSlices.length - 1] : null;

  const notepadItems: NotepadItem[] = useMemo(() => {
    const all: Array<{ atSec: number; item: NotepadItem }> = [];
    for (const s of sectors) {
      const done = showAll || audioCurrent >= s.atSec;
      all.push({
        atSec: s.atSec,
        item: { id: s.id, text: s.note ?? `${s.label}: ${s.displayValue ?? s.value}`, tone: 'info', active: latestSlice?.id === s.id, done },
      });
    }
    for (const c of config.callouts ?? []) {
      const done = showAll || audioCurrent >= c.atSec;
      all.push({ atSec: c.atSec, item: { id: c.id, text: c.text, tone: c.tone ?? 'success', active: false, done } });
    }
    return all.sort((a, b) => a.atSec - b.atSec).map((x) => x.item);
  }, [sectors, config.callouts, showAll, audioCurrent, latestSlice]);

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" role="img" aria-label={config.title} className="h-full w-full select-none">
      <title>{config.title}</title>
      <rect x="0" y="0" width="1280" height="720" fill="#FFFDF7" />
      <WhiteboardHeader title={config.title} subtitle={config.subtitle} pillText={config.pillText} />

      {/* Base empty circle with quarter guides */}
      <circle cx={cx} cy={cy} r={r} fill="#FFFFFF" stroke="#94A3B8" strokeWidth="3.5" />
      <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} stroke="#E2E8F0" strokeWidth="2" strokeDasharray="6 6" />
      <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke="#E2E8F0" strokeWidth="2" strokeDasharray="6 6" />

      {visibleSlices.map((s) => (
        <g key={s.id} className="wb-pop-in">
          <path d={pieSectorPath(cx, cy, r, s.startDeg, s.endDeg)} fill={s.color} stroke="#FFFFFF" strokeWidth="4" />
          <text x={s.lx} y={s.ly - 6} fontSize="21" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#FFFFFF">
            {s.label}
          </text>
          {s.displayValue && (
            <text x={s.lx} y={s.ly + 20} fontSize="18" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#FFFFFF">
              {s.displayValue}
            </text>
          )}
        </g>
      ))}
      <circle cx={cx} cy={cy} r="6" fill="#0F172A" />

      {latestSlice && <TeacherPen x={latestSlice.penX} y={latestSlice.penY} color={latestSlice.color} isPlaying={isPlaying} />}
      <TeacherNotepad title={config.notepadTitle ?? 'LIVE PIE SECTORS'} items={notepadItems} showPlayHint={visibleSlices.length === 0 && !showAll} />
    </svg>
  );
}

/* ============================================================================
 * 3. WAFFLE DIAGRAM WHITEBOARD (10x10 = 100-square grid fills live!)
 * ============================================================================ */
function WaffleWhiteboard({
  config,
  audioCurrent,
  isPlaying,
  showAll,
}: {
  config: WaffleWhiteboardConfig;
  audioCurrent: number;
  isPlaying: boolean;
  showAll: boolean;
}) {
  const isCompare = Boolean(config.compareBlocks && config.compareBlocks.length > 0);

  const renderGrid = (
    blocks: WaffleWhiteboardConfig['blocks'],
    originX: number,
    originY: number,
    cellSize: number,
    gap: number,
    label?: string,
  ) => {
    // Assign each of the 100 cells (0..99) to its block
    const cellColors: Array<{ color: string; visible: boolean }> = [];
    for (const b of blocks) {
      const visible = showAll || audioCurrent >= b.atSec;
      for (let k = 0; k < b.cells && cellColors.length < 100; k++) {
        cellColors.push({ color: b.color, visible });
      }
    }
    while (cellColors.length < 100) cellColors.push({ color: '#F1F5F9', visible: false });
    const gridW = 10 * cellSize + 9 * gap;

    return (
      <g>
        {label && (
          <text x={originX + gridW / 2} y={originY - 14} fontSize="19" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#0F172A">
            {label}
          </text>
        )}
        <rect x={originX - 10} y={originY - 10} width={gridW + 20} height={gridW + 20} rx="14" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2.5" />
        {cellColors.map((cell, idx) => {
          const row = Math.floor(idx / 10);
          const col = idx % 10;
          const x = originX + col * (cellSize + gap);
          const y = originY + row * (cellSize + gap);
          return (
            <rect
              key={idx}
              x={x}
              y={y}
              width={cellSize}
              height={cellSize}
              rx="4"
              fill={cell.visible ? cell.color : '#F1F5F9'}
              stroke={cell.visible ? '#FFFFFF' : '#CBD5E1'}
              strokeWidth="1.2"
              style={{ transition: 'fill 320ms ease-out' }}
            />
          );
        })}
      </g>
    );
  };

  const allBlocks = [...config.blocks, ...(config.compareBlocks ?? [])];
  const visibleBlocks = showAll ? allBlocks : allBlocks.filter((b) => audioCurrent >= b.atSec);
  const latestBlock = !showAll && visibleBlocks.length > 0 ? visibleBlocks[visibleBlocks.length - 1] : null;

  const notepadItems: NotepadItem[] = useMemo(() => {
    const all: Array<{ atSec: number; item: NotepadItem }> = [];
    for (const b of allBlocks) {
      const done = showAll || audioCurrent >= b.atSec;
      all.push({
        atSec: b.atSec,
        item: { id: b.id, text: b.note ?? `${b.label}: ${b.cells}% (${b.cells} cells)`, tone: 'info', active: latestBlock?.id === b.id, done },
      });
    }
    for (const c of config.callouts ?? []) {
      const done = showAll || audioCurrent >= c.atSec;
      all.push({ atSec: c.atSec, item: { id: c.id, text: c.text, tone: c.tone ?? 'success', active: false, done } });
    }
    return all.sort((a, b) => a.atSec - b.atSec).map((x) => x.item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, showAll, audioCurrent, latestBlock]);

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" role="img" aria-label={config.title} className="h-full w-full select-none">
      <title>{config.title}</title>
      <rect x="0" y="0" width="1280" height="720" fill="#FFFDF7" />
      <WhiteboardHeader title={config.title} subtitle={config.subtitle} pillText={config.pillText} />

      {isCompare ? (
        <>
          {renderGrid(config.blocks, 68, 240, 26, 4, config.gridLabel ?? 'Group A')}
          {renderGrid(config.compareBlocks!, 420, 240, 26, 4, config.compareLabel ?? 'Group B')}
        </>
      ) : (
        renderGrid(config.blocks, 175, 192, 38, 5, config.gridLabel ?? '10 × 10 Waffle Grid (1 cell = 1%)')
      )}

      {latestBlock && (
        <TeacherPen x={isCompare ? 360 : 580} y={395} color={latestBlock.color} isPlaying={isPlaying} />
      )}
      <TeacherNotepad title={config.notepadTitle ?? 'LIVE WAFFLE CELLS'} items={notepadItems} showPlayHint={visibleBlocks.length === 0 && !showAll} />
    </svg>
  );
}

/* ============================================================================
 * 4. BAR CHART WHITEBOARD (bars rise live from 0 baseline)
 * ============================================================================ */
function BarWhiteboard({
  config,
  audioCurrent,
  isPlaying,
  showAll,
}: {
  config: BarWhiteboardConfig;
  audioCurrent: number;
  isPlaying: boolean;
  showAll: boolean;
}) {
  const py = (v: number) => PLOT.y0 + PLOT.h - (v / config.yMax) * PLOT.h;
  const n = config.bars.length;
  const slotW = PLOT.w / Math.max(1, n);
  const barW = Math.min(72, slotW * 0.58);

  const visibleBars = showAll ? config.bars : config.bars.filter((b) => audioCurrent >= b.atSec);
  const latestBar = !showAll && visibleBars.length > 0 ? visibleBars[visibleBars.length - 1] : null;
  const latestIdx = latestBar ? config.bars.findIndex((b) => b.id === latestBar.id) : -1;

  const notepadItems: NotepadItem[] = useMemo(() => {
    const all: Array<{ atSec: number; item: NotepadItem }> = [];
    for (const b of config.bars) {
      if (!b.note) continue;
      const done = showAll || audioCurrent >= b.atSec;
      all.push({ atSec: b.atSec, item: { id: b.id, text: b.note, tone: 'info', active: latestBar?.id === b.id, done } });
    }
    for (const c of config.callouts ?? []) {
      const done = showAll || audioCurrent >= c.atSec;
      all.push({ atSec: c.atSec, item: { id: c.id, text: c.text, tone: c.tone ?? 'success', active: false, done } });
    }
    return all.sort((a, b) => a.atSec - b.atSec).map((x) => x.item);
  }, [config.bars, config.callouts, showAll, audioCurrent, latestBar]);

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" role="img" aria-label={config.title} className="h-full w-full select-none">
      <title>{config.title}</title>
      <rect x="0" y="0" width="1280" height="720" fill="#FFFDF7" />
      <WhiteboardHeader title={config.title} subtitle={config.subtitle} pillText={config.pillText} />

      <rect x={PLOT.x0} y={PLOT.y0} width={PLOT.w} height={PLOT.h} fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
      {config.yTicks.map((yv) => {
        const y = py(yv);
        return (
          <g key={`byt-${yv}`}>
            <line x1={PLOT.x0} y1={y} x2={PLOT.x0 + PLOT.w} y2={y} stroke="#E2E8F0" strokeWidth="1.5" />
            <text x={PLOT.x0 - 14} y={y + 6} fontSize="17" fontFamily={FONT} fontWeight="bold" textAnchor="end" fill="#334155">{yv}</text>
          </g>
        );
      })}
      <line x1={PLOT.x0} y1={PLOT.y0} x2={PLOT.x0} y2={PLOT.y0 + PLOT.h} stroke="#0F172A" strokeWidth="3.5" />
      <line x1={PLOT.x0} y1={PLOT.y0 + PLOT.h} x2={PLOT.x0 + PLOT.w} y2={PLOT.y0 + PLOT.h} stroke="#0F172A" strokeWidth="3.5" />
      <text x={PLOT.x0 + PLOT.w / 2} y={PLOT.y0 + PLOT.h + 58} fontSize="20" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#0F172A">{config.xLabel}</text>
      <text x={PLOT.x0 - 58} y={PLOT.y0 + PLOT.h / 2} fontSize="20" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#0F172A" transform={`rotate(-90 ${PLOT.x0 - 58} ${PLOT.y0 + PLOT.h / 2})`}>{config.yLabel}</text>

      {config.bars.map((b, i) => {
        const cx = PLOT.x0 + slotW * (i + 0.5);
        const visible = showAll || audioCurrent >= b.atSec;
        const topY = py(b.value);
        const h = Math.max(0, PLOT.y0 + PLOT.h - topY);
        return (
          <g key={b.id}>
            <text x={cx} y={PLOT.y0 + PLOT.h + 28} fontSize="17" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#334155">
              {b.label}
            </text>
            {visible && (
              <g className="wb-pop-in">
                <rect x={cx - barW / 2} y={topY} width={barW} height={h} rx="8" fill={b.color} />
                <text x={cx} y={topY - 10} fontSize="20" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill={b.color}>
                  {b.value}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {latestBar && latestIdx >= 0 && (
        <TeacherPen x={PLOT.x0 + slotW * (latestIdx + 0.5)} y={py(latestBar.value)} color={latestBar.color} isPlaying={isPlaying} />
      )}
      <TeacherNotepad title={config.notepadTitle ?? 'LIVE FREQUENCY BARS'} items={notepadItems} showPlayHint={visibleBars.length === 0 && !showAll} />
    </svg>
  );
}

/* ============================================================================
 * 5. VENN DIAGRAM WHITEBOARD (overlapping regions illuminate live)
 * ============================================================================ */
function VennWhiteboard({
  config,
  audioCurrent,
  isPlaying,
  showAll,
}: {
  config: VennWhiteboardConfig;
  audioCurrent: number;
  isPlaying: boolean;
  showAll: boolean;
}) {
  const visibleRegions = showAll ? config.regions : config.regions.filter((r) => audioCurrent >= r.atSec);
  const latestRegion = !showAll && visibleRegions.length > 0 ? visibleRegions[visibleRegions.length - 1] : null;

  const coords: Record<'left' | 'both' | 'right' | 'outside', { x: number; y: number; color: string }> = {
    left: { x: 225, y: 395, color: '#2563EB' },
    both: { x: 375, y: 395, color: '#DC2626' },
    right: { x: 525, y: 395, color: '#16A34A' },
    outside: { x: 665, y: 245, color: '#D97706' },
  };

  const notepadItems: NotepadItem[] = useMemo(() => {
    const all: Array<{ atSec: number; item: NotepadItem }> = [];
    for (const r of config.regions) {
      const done = showAll || audioCurrent >= r.atSec;
      all.push({
        atSec: r.atSec,
        item: { id: r.id, text: r.note ?? `${r.label ?? r.region}: ${r.value}`, tone: r.region === 'both' ? 'danger' : 'info', active: latestRegion?.id === r.id, done },
      });
    }
    for (const c of config.callouts ?? []) {
      const done = showAll || audioCurrent >= c.atSec;
      all.push({ atSec: c.atSec, item: { id: c.id, text: c.text, tone: c.tone ?? 'success', active: false, done } });
    }
    return all.sort((a, b) => a.atSec - b.atSec).map((x) => x.item);
  }, [config.regions, config.callouts, showAll, audioCurrent, latestRegion]);

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" role="img" aria-label={config.title} className="h-full w-full select-none">
      <title>{config.title}</title>
      <rect x="0" y="0" width="1280" height="720" fill="#FFFDF7" />
      <WhiteboardHeader title={config.title} subtitle={config.subtitle} pillText={config.pillText} />

      {/* Universal rectangle */}
      <rect x="52" y="162" width="690" height="448" rx="18" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="2.5" />
      {/* Two overlapping circles */}
      <circle cx="295" cy="395" r="155" fill="#DBEAFE" fillOpacity="0.55" stroke="#2563EB" strokeWidth="4" />
      <circle cx="455" cy="395" r="155" fill="#DCFCE7" fillOpacity="0.55" stroke="#16A34A" strokeWidth="4" />
      <text x="235" y="218" fontSize="21" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#1D4ED8">{config.leftTitle}</text>
      <text x="515" y="218" fontSize="21" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#15803D">{config.rightTitle}</text>

      {visibleRegions.map((r) => {
        const pos = coords[r.region];
        return (
          <g key={r.id} className="wb-pop-in">
            {r.region === 'outside' && (
              <rect x={pos.x - 56} y={pos.y - 44} width="112" height="92" rx="14" fill="#FEF3C7" stroke="#D97706" strokeWidth="2.5" />
            )}
            <text x={pos.x} y={pos.y + 12} fontSize="48" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill={pos.color}>
              {r.value}
            </text>
            {r.label && (
              <text x={pos.x} y={pos.y + 38} fontSize="16" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill={pos.color}>
                {r.label}
              </text>
            )}
          </g>
        );
      })}

      {latestRegion && (
        <TeacherPen x={coords[latestRegion.region].x} y={coords[latestRegion.region].y} color={coords[latestRegion.region].color} isPlaying={isPlaying} />
      )}
      <TeacherNotepad title={config.notepadTitle ?? 'LIVE VENN REGIONS'} items={notepadItems} showPlayHint={visibleRegions.length === 0 && !showAll} />
    </svg>
  );
}

/* ============================================================================
 * 6. ALGEBRA & WORKED-STEPS WHITEBOARD (equation lines appear one by one!)
 *    Automatically renders fractions (e.g. 3/4, (3 × 3)/(4 × 3), 1 7/12) as
 *    true stacked textbook/KaTeX-style fractions in pure scalable SVG!
 * ============================================================================ */
type MathToken =
  | { kind: 'text'; text: string }
  | { kind: 'frac'; num: string; den: string };

const FRAC_TOKEN_RE = /(\([^()]+\)|[0-9?]+)\s*\/\s*(\([^()]+\)|[0-9?]+)/g;

function tokenizeMathExpr(expr: string): MathToken[] {
  const tokens: MathToken[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  FRAC_TOKEN_RE.lastIndex = 0;
  while ((m = FRAC_TOKEN_RE.exec(expr)) !== null) {
    if (m.index > last) {
      tokens.push({ kind: 'text', text: expr.slice(last, m.index) });
    }
    const stripParens = (s: string) =>
      s.startsWith('(') && s.endsWith(')') ? s.slice(1, -1).trim() : s.trim();
    tokens.push({ kind: 'frac', num: stripParens(m[1]), den: stripParens(m[2]) });
    last = m.index + m[0].length;
  }
  if (last < expr.length) {
    tokens.push({ kind: 'text', text: expr.slice(last) });
  }
  return tokens;
}

function estimateTextWidth(text: string, fontSize: number): number {
  let w = 0;
  for (const ch of text) {
    if (ch === ' ') w += fontSize * 0.28;
    else if ('·.,:;!|()'.includes(ch)) w += fontSize * 0.34;
    else if ('1ilI'.includes(ch)) w += fontSize * 0.42;
    else if ('MW%'.includes(ch)) w += fontSize * 0.85;
    else w += fontSize * 0.58;
  }
  return w;
}

function SvgMathLine({
  expr,
  x,
  cy,
  fontSize,
  color,
  maxWidth,
}: {
  expr: string;
  x: number;
  cy: number;
  fontSize: number;
  color: string;
  maxWidth: number;
}) {
  const tokens = useMemo(() => tokenizeMathExpr(expr), [expr]);
  const hasFrac = tokens.some((t) => t.kind === 'frac');

  if (!hasFrac) {
    return (
      <text x={x} y={cy + fontSize * 0.34} fontSize={fontSize} fontFamily={FONT} fontWeight="bold" fill={color}>
        {expr}
      </text>
    );
  }

  const fracFont = Math.max(13, Math.round(fontSize * 0.68));
  let cursor = 0;
  const positioned = tokens.map((tok, i) => {
    if (tok.kind === 'text') {
      const w = estimateTextWidth(tok.text, fontSize);
      const start = cursor;
      cursor += w;
      return { tok, start, w, key: `t-${i}` };
    }
    const numW = estimateTextWidth(tok.num, fracFont);
    const denW = estimateTextWidth(tok.den, fracFont);
    const w = Math.max(numW, denW) + 12;
    const start = cursor + 4;
    cursor += w + 8;
    return { tok, start, w, key: `f-${i}` };
  });

  const scale = cursor > maxWidth && cursor > 0 ? maxWidth / cursor : 1;

  return (
    <g transform={`translate(${x}, ${cy}) scale(${scale.toFixed(3)})`}>
      {positioned.map(({ tok, start, w, key }) => {
        if (tok.kind === 'text') {
          return (
            <text
              key={key}
              x={start}
              y={fontSize * 0.34}
              fontSize={fontSize}
              fontFamily={FONT}
              fontWeight="bold"
              fill={color}
            >
              {tok.text}
            </text>
          );
        }
        const midX = start + w / 2;
        return (
          <g key={key}>
            <text
              x={midX}
              y={-5}
              fontSize={fracFont}
              fontFamily="Georgia, 'Times New Roman', serif"
              fontWeight="bold"
              textAnchor="middle"
              fill={color}
            >
              {tok.num}
            </text>
            <line x1={start + 2} y1={0} x2={start + w - 2} y2={0} stroke={color} strokeWidth="2.2" strokeLinecap="round" />
            <text
              x={midX}
              y={fracFont + 3}
              fontSize={fracFont}
              fontFamily="Georgia, 'Times New Roman', serif"
              fontWeight="bold"
              textAnchor="middle"
              fill={color}
            >
              {tok.den}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function AlgebraStepsWhiteboard({
  config,
  audioCurrent,
  isPlaying,
  showAll,
}: {
  config: AlgebraStepsWhiteboardConfig;
  audioCurrent: number;
  isPlaying: boolean;
  showAll: boolean;
}) {
  const sortedSteps = useMemo(() => [...config.steps].sort((a, b) => a.atSec - b.atSec), [config.steps]);
  const visibleSteps = useMemo(
    () => (showAll ? sortedSteps : sortedSteps.filter((s) => audioCurrent >= s.atSec)),
    [sortedSteps, audioCurrent, showAll],
  );
  const latestStep = !showAll && visibleSteps.length > 0 ? visibleSteps[visibleSteps.length - 1] : null;
  const latestIdx = latestStep ? sortedSteps.findIndex((s) => s.id === latestStep.id) : -1;

  const rowH = sortedSteps.length > 5 ? 68 : 78;
  const startY = 240;

  const notepadItems: NotepadItem[] = useMemo(() => {
    return sortedSteps
      .filter((s) => Boolean(s.note))
      .map((s) => ({
        id: s.id,
        text: s.note!,
        tone: s.tone ?? 'info',
        active: latestStep?.id === s.id,
        done: showAll || audioCurrent >= s.atSec,
      }));
  }, [sortedSteps, showAll, audioCurrent, latestStep]);

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" role="img" aria-label={config.title} className="h-full w-full select-none">
      <title>{config.title}</title>
      <rect x="0" y="0" width="1280" height="720" fill="#FFFDF7" />
      <WhiteboardHeader title={config.title} subtitle={config.subtitle} pillText={config.pillText} />

      {/* Main Worked-Steps Chalkboard */}
      <rect x="44" y="144" width="702" height="532" rx="20" fill="#FFFFFF" stroke="#93C5FD" strokeWidth="2.5" />

      {/* Pinned Problem Banner (always visible from t=0, supports stacked fractions!) */}
      <rect x="64" y="162" width="662" height="62" rx="14" fill="#1E3A8A" />
      <SvgMathLine expr={config.problem} x={86} cy={193} fontSize={21} color="#FFFFFF" maxWidth={618} />

      {/* Step-by-step equation lines */}
      {sortedSteps.map((step, idx) => {
        const visible = showAll || audioCurrent >= step.atSec;
        if (!visible) return null;
        const y = startY + idx * rowH;
        const boxH = rowH - 10;
        const midY = y + boxH / 2;
        const colors = toneColors(step.tone);
        const isCurrent = latestStep?.id === step.id;
        const tagW = step.opTag ? Math.min(165, Math.max(78, step.opTag.length * 10.5 + 26)) : 0;
        const exprMaxW = step.opTag ? 574 - tagW : 584;

        return (
          <g key={step.id} className="wb-pop-in">
            <rect
              x="64"
              y={y}
              width="662"
              height={boxH}
              rx="14"
              fill={step.tone === 'success' ? '#DCFCE7' : isCurrent ? '#EFF6FF' : '#F8FAFC'}
              stroke={isCurrent ? '#1D4ED8' : step.tone === 'success' ? '#16A34A' : '#CBD5E1'}
              strokeWidth={isCurrent || step.tone === 'success' ? '3' : '2'}
            />
            {/* Step number badge */}
            <circle cx="94" cy={midY} r="16" fill={step.tone === 'success' ? '#16A34A' : '#1D4ED8'} />
            <text x="94" y={midY + 6} fontSize="16" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#FFFFFF">
              {idx + 1}
            </text>

            {/* Main math expression with automatic stacked KaTeX-style fractions */}
            <SvgMathLine
              expr={step.expr}
              x={124}
              cy={midY}
              fontSize={sortedSteps.length > 5 ? 20 : 23}
              color={step.tone === 'success' ? '#166534' : '#0F172A'}
              maxWidth={exprMaxW}
            />

            {/* Optional right-hand operation tag */}
            {step.opTag && (
              <g>
                <rect
                  x={710 - tagW}
                  y={midY - 17}
                  width={tagW}
                  height="34"
                  rx="17"
                  fill={colors.bg}
                  stroke={colors.stroke}
                  strokeWidth="2"
                />
                <text
                  x={710 - tagW / 2}
                  y={midY + 6}
                  fontSize="16"
                  fontFamily={FONT}
                  fontWeight="bold"
                  textAnchor="middle"
                  fill={colors.text}
                >
                  {step.opTag}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Gliding Teacher Pen pointing to the active equation line */}
      {latestStep && latestIdx >= 0 && (
        <TeacherPen x={726} y={startY + latestIdx * rowH + (rowH - 10) / 2} color="#1D4ED8" isPlaying={isPlaying} />
      )}

      <TeacherNotepad
        title={config.notepadTitle ?? 'WHY EACH STEP WORKS'}
        items={notepadItems}
        showPlayHint={visibleSteps.length === 0 && !showAll}
      />
    </svg>
  );
}

/* ============================================================================
 * 7. NUMBER LINE ENGINE (animated points, curved jump arcs, distance brackets)
 * ============================================================================ */
function formatNumberLineTick(v: number, tickLabels?: Record<string, string>): string {
  const clean = Math.abs(v) < 1e-9 ? 0 : Math.round(v * 10000) / 10000;
  const key = String(clean);
  if (tickLabels && tickLabels[key] !== undefined) return tickLabels[key];
  return clean < 0 ? `−${Math.abs(clean)}` : String(clean);
}

function NumberLineWhiteboard({
  config,
  audioCurrent,
  isPlaying,
  showAll,
}: Props & { config: NumberLineWhiteboardConfig }) {
  const visibleEvents = useMemo(
    () => config.events.filter((ev) => showAll || audioCurrent >= ev.atSec),
    [config.events, audioCurrent, showAll],
  );
  const latest = visibleEvents[visibleEvents.length - 1];

  const xStart = 76;
  const xEnd = 708;
  const axisY = 418;
  const span = Math.max(config.max - config.min, 1e-6);
  const valToX = (v: number) => {
    const clamped = Math.max(config.min, Math.min(config.max, v));
    return xStart + ((clamped - config.min) / span) * (xEnd - xStart);
  };

  const ticks = useMemo(() => {
    const out: number[] = [];
    const step = config.step > 0 ? config.step : 1;
    const count = Math.min(40, Math.floor((config.max - config.min) / step + 1e-6) + 1);
    for (let i = 0; i < count; i++) {
      const val = Math.round((config.min + i * step) * 10000) / 10000;
      if (val <= config.max + 1e-6) out.push(Math.abs(val) < 1e-9 ? 0 : val);
    }
    return out;
  }, [config.min, config.max, config.step]);

  const hasZero = config.min <= 0 && config.max >= 0;
  const zeroX = hasZero ? valToX(0) : null;
  const leftCue = config.leftCue ?? (config.min < 0 ? '← Smaller (move left −)' : '← Smaller');
  const rightCue = config.rightCue ?? (config.min < 0 ? 'Bigger (move right +) →' : 'Bigger →');

  const notepadItems: NotepadItem[] = visibleEvents
    .filter((ev) => ev.note)
    .map((ev) => ({
      id: ev.id,
      text: ev.note!,
      tone: ev.tone ?? (ev.type === 'jump' ? 'warning' : ev.type === 'gap' ? 'success' : 'info'),
      active: latest?.id === ev.id,
      done: latest?.id !== ev.id,
    }));

  const jumps = visibleEvents.filter((e) => e.type === 'jump');
  const gaps = visibleEvents.filter((e) => e.type === 'gap');
  const points = visibleEvents.filter((e) => e.type === 'point');
  const ranges = visibleEvents.filter((e) => e.type === 'range');

  // Track latest pen target
  let penX = (xStart + xEnd) / 2;
  let penY = axisY;
  if (latest) {
    if (latest.type === 'point') {
      penX = valToX(latest.value);
      penY = axisY - 12;
    } else if (latest.type === 'jump') {
      penX = valToX(latest.to);
      penY = axisY - 12;
    } else {
      penX = (valToX(latest.from) + valToX(latest.to)) / 2;
      penY = axisY + 52;
    }
  }

  return (
    <svg viewBox="0 0 1280 720" width="100%" height="100%" role="img" aria-label={config.title}>
      <rect x="0" y="0" width="1280" height="720" fill="#FFFFFF" />
      <WhiteboardHeader
        title={config.title}
        subtitle={config.subtitle}
        pillText={config.pillText ?? 'Live Number Line'}
      />

      {/* Main Number Line Canvas */}
      <rect x="34" y="132" width="716" height="548" rx="18" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2.5" />

      {/* Optional pinned problem banner */}
      {config.problem && (
        <g>
          <rect x="52" y="148" width="680" height="58" rx="12" fill="#0F172A" />
          <text x="72" y="170" fontSize="13" fontFamily={FONT} fontWeight="bold" fill="#93C5FD" letterSpacing="1">
            PROBLEM
          </text>
          <SvgMathLine x={72} y={195} text={config.problem} fontSize={21} fill="#FFFFFF" fontWeight="bold" />
        </g>
      )}

      {/* Direction cue pills */}
      <g>
        <rect x="52" y={config.problem ? 222 : 154} width="268" height="34" rx="17" fill="#FEE2E2" stroke="#FCA5A5" strokeWidth="1.5" />
        <text x="186" y={config.problem ? 244 : 176} fontSize="15" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#991B1B">
          {leftCue}
        </text>
        <rect x="464" y={config.problem ? 222 : 154} width="268" height="34" rx="17" fill="#DCFCE7" stroke="#86EFAC" strokeWidth="1.5" />
        <text x="598" y={config.problem ? 244 : 176} fontSize="15" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#166534">
          {rightCue}
        </text>
      </g>

      {/* Shaded range bands on the line */}
      {ranges.map((r) => {
        const x1 = valToX(Math.min(r.from, r.to));
        const x2 = valToX(Math.max(r.from, r.to));
        const col = r.color ?? toneColors(r.tone ?? 'success').stroke;
        const fill = toneColors(r.tone ?? 'success').bg;
        const midX = (x1 + x2) / 2;
        const lblW = Math.max(110, (r.label?.length ?? 0) * 10 + 28);
        return (
          <g key={r.id} className="wb-pop">
            <rect x={x1} y={axisY - 22} width={Math.max(8, x2 - x1)} height="44" rx="10" fill={fill} stroke={col} strokeWidth="2.5" opacity="0.88" />
            {r.label && (
              <g>
                <rect x={midX - lblW / 2} y={axisY - 76} width={lblW} height="32" rx="16" fill={col} />
                <text x={midX} y={axisY - 55} fontSize="15" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#FFFFFF">
                  {r.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Highlighted Zero vertical reference guide */}
      {zeroX !== null && (
        <g>
          <line x1={zeroX} y1={axisY - 125} x2={zeroX} y2={axisY + 64} stroke="#94A3B8" strokeWidth="2" strokeDasharray="6 5" />
          <rect x={zeroX - 18} y={axisY + 26} width="36" height="28" rx="8" fill="#0F172A" />
          <text x={zeroX} y={axisY + 45} fontSize="16" fontFamily={FONT} fontWeight="bold" textAnchor="middle" fill="#FFFFFF">
            0
          </text>
        </g>
      )}

      {/* Main Number Line Axis with double arrowheads */}
      <line x1={xStart - 22} y1={axisY} x2={xEnd + 22} y2={axisY} stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
      <polygon points={`${xStart - 28},${axisY} ${xStart - 12},${axisY - 9} ${xStart - 12},${axisY + 9}`} fill="#1E293B" />
      <polygon points={`${xEnd + 28},${axisY} ${xEnd + 12},${axisY - 9} ${xEnd + 12},${axisY + 9}`} fill="#1E293B" />

      {/* Ticks and Tick Labels */}
      {ticks.map((v, i) => {
        const x = valToX(v);
        const isZero = Math.abs(v) < 1e-9;
        const label = formatNumberLineTick(v, config.tickLabels);
        const crowded = ticks.length > 14 && i % 2 === 1 && !isZero && i !== ticks.length - 1;
        return (
          <g key={`tick-${i}`}>
            <line
              x1={x}
              y1={axisY - (isZero ? 14 : 9)}
              x2={x}
              y2={axisY + (isZero ? 14 : 9)}
              stroke={isZero ? '#0F172A' : '#475569'}
              strokeWidth={isZero ? 3.5 : 2.2}
            />
            {!isZero && !crowded && (
              <text
                x={x}
                y={axisY + 34}
                fontSize={ticks.length > 12 ? 14 : 16}
                fontFamily={FONT}
                fontWeight="bold"
                textAnchor="middle"
                fill={v < 0 ? '#991B1B' : '#1E293B'}
              >
                {label}
              </text>
            )}
          </g>
        );
      })}

      {/* Animated Curved Jump Arcs with Arrowheads */}
      {jumps.map((j, idx) => {
        const x1 = valToX(j.from);
        const x2 = valToX(j.to);
        const dirRight = x2 >= x1;
        const isDown = j.arcDir === 'down';
        const dist = Math.abs(x2 - x1);
        const arcH = Math.min(132, Math.max(54, dist * 0.34)) + (idx % 2) * 18;
        const cx = (x1 + x2) / 2;
        const cy = isDown ? axisY + arcH * 1.45 : axisY - arcH * 1.45;
        const peakY = isDown ? axisY + arcH * 0.72 : axisY - arcH * 0.72;
        const startY = isDown ? axisY + 8 : axisY - 8;
        const endY = isDown ? axisY + 12 : axisY - 12;
        const col = j.color ?? (dirRight ? '#2563EB' : '#DC2626');
        const lblW = Math.max(66, (j.label?.length ?? 0) * 10 + 24);
        // Arrowhead angled smoothly onto the number line
        const ax = x2;
        const ay = endY;
        const tipShift = dirRight ? -12 : 12;
        const arrowPts = isDown
          ? `${ax},${ay} ${ax + tipShift},${ay + 13} ${ax + tipShift * 0.2},${ay + 16}`
          : `${ax},${ay} ${ax + tipShift},${ay - 13} ${ax + tipShift * 0.2},${ay - 16}`;
        return (
          <g key={j.id}>
            <path
              d={`M ${x1} ${startY} Q ${cx} ${cy} ${x2} ${endY}`}
              fill="none"
              stroke={col}
              strokeWidth="4.5"
              strokeLinecap="round"
              pathLength={1}
              className="wb-draw-line"
            />
            <polygon points={arrowPts} fill={col} className="wb-pop" />
            {j.label && (
              <g className="wb-pop">
                <rect
                  x={Math.max(46, Math.min(738 - lblW, cx - lblW / 2))}
                  y={peakY - 18}
                  width={lblW}
                  height="32"
                  rx="16"
                  fill={col}
                />
                <text
                  x={Math.max(46 + lblW / 2, Math.min(738 - lblW / 2, cx))}
                  y={peakY + 4}
                  fontSize="16"
                  fontFamily={FONT}
                  fontWeight="bold"
                  textAnchor="middle"
                  fill="#FFFFFF"
                >
                  {j.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Animated Distance / Gap Brackets below the axis */}
      {gaps.map((g, idx) => {
        const x1 = valToX(Math.min(g.from, g.to));
        const x2 = valToX(Math.max(g.from, g.to));
        const by = axisY + 86 + idx * 64;
        const col = g.color ?? '#0D9488';
        const midX = (x1 + x2) / 2;
        const lblW = Math.max(108, (g.label?.length ?? 0) * 10 + 28);
        return (
          <g key={g.id} className="wb-pop">
            <line x1={x1} y1={axisY + 44} x2={x1} y2={by} stroke={col} strokeWidth="2.5" strokeDasharray="4 4" />
            <line x1={x2} y1={axisY + 44} x2={x2} y2={by} stroke={col} strokeWidth="2.5" strokeDasharray="4 4" />
            <line x1={x1} y1={by} x2={x2} y2={by} stroke={col} strokeWidth="4" pathLength={1} className="wb-draw-line" />
            <polygon points={`${x1},${by} ${x1 + 11},${by - 7} ${x1 + 11},${by + 7}`} fill={col} />
            <polygon points={`${x2},${by} ${x2 - 11},${by - 7} ${x2 - 11},${by + 7}`} fill={col} />
            {g.label && (
              <g>
                <rect
                  x={Math.max(46, Math.min(738 - lblW, midX - lblW / 2))}
                  y={by + 10}
                  width={lblW}
                  height="32"
                  rx="16"
                  fill="#CCFBF1"
                  stroke={col}
                  strokeWidth="2"
                />
                <text
                  x={Math.max(46 + lblW / 2, Math.min(738 - lblW / 2, midX))}
                  y={by + 31}
                  fontSize="16"
                  fontFamily={FONT}
                  fontWeight="bold"
                  textAnchor="middle"
                  fill="#115E59"
                >
                  {g.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Animated Points / Markers on the axis */}
      {points.map((pt, idx) => {
        const x = valToX(pt.value);
        const col = pt.color ?? toneColors(pt.tone ?? 'info').stroke;
        const isLatest = latest?.id === pt.id;
        const lbl = pt.label ?? formatNumberLineTick(pt.value, config.tickLabels);
        const lblW = Math.max(54, lbl.length * 10 + 22);
        const placeBelow = jumps.length > 0 && gaps.length === 0;
        const badgeY = placeBelow
          ? axisY + (idx % 2 === 0 ? 54 : 90)
          : axisY - (idx % 2 === 0 ? 54 : 92);
        return (
          <g key={pt.id} className="wb-pop">
            {isLatest && <circle cx={x} cy={axisY} r="17" fill={col} opacity="0.22" />}
            <line
              x1={x}
              y1={placeBelow ? axisY + 10 : axisY - 10}
              x2={x}
              y2={placeBelow ? badgeY : badgeY + 26}
              stroke={col}
              strokeWidth="2.5"
            />
            <circle cx={x} cy={axisY} r="9" fill={col} stroke="#FFFFFF" strokeWidth="3" />
            <rect
              x={Math.max(44, Math.min(740 - lblW, x - lblW / 2))}
              y={badgeY}
              width={lblW}
              height="28"
              rx="14"
              fill={col}
            />
            <text
              x={Math.max(44 + lblW / 2, Math.min(740 - lblW / 2, x))}
              y={badgeY + 19}
              fontSize="15"
              fontFamily={FONT}
              fontWeight="bold"
              textAnchor="middle"
              fill="#FFFFFF"
            >
              {lbl}
            </text>
          </g>
        );
      })}

      {/* Gliding Teacher Pen */}
      {visibleEvents.length > 0 && (
        <TeacherPen x={penX} y={penY} color="#1D4ED8" isPlaying={isPlaying} />
      )}

      <TeacherNotepad
        title={config.notepadTitle ?? 'LIVE NUMBER LINE NOTES'}
        items={notepadItems}
        showPlayHint={visibleEvents.length === 0 && !showAll}
      />
    </svg>
  );
}

/* ============================================================================
 * PUBLIC DISPATCHER
 * ============================================================================ */
export function LiveGraphWhiteboard(props: Props) {
  switch (props.config.kind) {
    case 'scatter-plot':
      return <ScatterWhiteboard {...props} config={props.config} />;
    case 'pie-chart':
      return <PieWhiteboard {...props} config={props.config} />;
    case 'waffle-grid':
      return <WaffleWhiteboard {...props} config={props.config} />;
    case 'bar-chart':
      return <BarWhiteboard {...props} config={props.config} />;
    case 'venn-diagram':
      return <VennWhiteboard {...props} config={props.config} />;
    case 'algebra-steps':
      return <AlgebraStepsWhiteboard {...props} config={props.config} />;
    case 'number-line':
      return <NumberLineWhiteboard {...props} config={props.config} />;
    default:
      return null;
  }
}
