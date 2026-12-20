import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type {
  AnnotationColor,
  AnnotationRecord,
  NormalizedPoint,
  ToolMode,
} from '../types';
import { ANNOTATION_COLORS } from '../types';
import { generateId } from '../utils/format';

interface AnnotationLayerProps {
  docId: string;
  pageNumber: number;
  width: number;
  height: number;
  annotations: AnnotationRecord[];
  toolMode: ToolMode;
  activeColor: AnnotationColor;
  selectedAnnotationId: string | null;
  onAddAnnotation: (ann: AnnotationRecord) => void;
  onDeleteAnnotation: (id: string) => void;
  onSelectAnnotation: (ann: AnnotationRecord) => void;
}

export function AnnotationLayer({
  docId,
  pageNumber,
  width,
  height,
  annotations,
  toolMode,
  activeColor,
  selectedAnnotationId,
  onAddAnnotation,
  onDeleteAnnotation,
  onSelectAnnotation,
}: AnnotationLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [draftPoints, setDraftPoints] = useState<NormalizedPoint[]>([]);
  const dragStartRef = useRef<NormalizedPoint | null>(null);
  const isDrawingRef = useRef(false);

  const toNormalized = (e: ReactPointerEvent): NormalizedPoint => {
    const rect = layerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (toolMode === 'select' || toolMode === 'eraser') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const pt = toNormalized(e);
    if (toolMode === 'note') {
      const now = Date.now();
      const newNote: AnnotationRecord = {
        id: generateId('note'),
        docId,
        page: pageNumber,
        type: 'note',
        color: activeColor,
        opacity: 1,
        x: pt.x,
        y: pt.y,
        title: '',
        content: '',
        createdAt: now,
        updatedAt: now,
      };
      onAddAnnotation(newNote);
      onSelectAnnotation(newNote);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    if (toolMode === 'highlight') {
      dragStartRef.current = pt;
      setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
    } else if (toolMode === 'ink') {
      setDraftPoints([pt]);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDrawingRef.current) return;
    const pt = toNormalized(e);

    if (toolMode === 'highlight' && dragStartRef.current) {
      const sx = dragStartRef.current.x;
      const sy = dragStartRef.current.y;
      setDraftRect({
        x: Math.min(sx, pt.x),
        y: Math.min(sy, pt.y),
        w: Math.abs(pt.x - sx),
        h: Math.abs(pt.y - sy),
      });
    } else if (toolMode === 'ink') {
      setDraftPoints((prev) => {
        const last = prev[prev.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.004) {
          return [...prev, pt];
        }
        return prev;
      });
    }
  };

  const finishDrawing = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const now = Date.now();

    if (toolMode === 'highlight' && draftRect) {
      if (draftRect.w > 0.015 && draftRect.h > 0.01) {
        const ann: AnnotationRecord = {
          id: generateId('hl'),
          docId,
          page: pageNumber,
          type: 'highlight',
          color: activeColor,
          opacity: 0.34,
          x: draftRect.x,
          y: draftRect.y,
          width: draftRect.w,
          height: draftRect.h,
          title: '',
          content: '',
          createdAt: now,
          updatedAt: now,
        };
        onAddAnnotation(ann);
      }
      setDraftRect(null);
      dragStartRef.current = null;
    } else if (toolMode === 'ink' && draftPoints.length > 1) {
      const ann: AnnotationRecord = {
        id: generateId('ink'),
        docId,
        page: pageNumber,
        type: 'ink',
        color: activeColor,
        opacity: activeColor === 'ink' ? 0.85 : 0.45,
        points: draftPoints,
        strokeWidth: activeColor === 'ink' ? 0.004 : 0.014,
        createdAt: now,
        updatedAt: now,
      };
      onAddAnnotation(ann);
      setDraftPoints([]);
    }
  };

  const pageAnns = annotations.filter((a) => !a.deleted && a.page === pageNumber);
  const notesOnPage = pageAnns.filter((a) => a.type === 'note');
  const cursorClass =
    toolMode === 'highlight' || toolMode === 'ink'
      ? 'cursor-crosshair touch-none'
      : toolMode === 'note'
        ? 'cursor-copy touch-none'
        : toolMode === 'eraser'
          ? 'cursor-pointer'
          : 'cursor-default';

  const toPolylinePoints = (pts: NormalizedPoint[]) =>
    pts.map((p) => `${(p.x * width).toFixed(1)},${(p.y * height).toFixed(1)}`).join(' ');

  return (
    <div
      ref={layerRef}
      data-testid={`annotation-layer-p${pageNumber}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrawing}
      onPointerCancel={finishDrawing}
      className={`absolute inset-0 select-none ${cursorClass}`}
      style={{ width, height }}
    >
      {/* Vector highlights and ink strokes */}
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="absolute inset-0 pointer-events-none"
      >
        {pageAnns.map((ann) => {
          const color = ANNOTATION_COLORS[ann.color] || ANNOTATION_COLORS.amber;
          const isSelected = selectedAnnotationId === ann.id;
          if (ann.type === 'highlight') {
            const rx = (ann.x ?? 0) * width;
            const ry = (ann.y ?? 0) * height;
            const rw = (ann.width ?? 0) * width;
            const rh = (ann.height ?? 0) * height;
            return (
              <rect
                key={ann.id}
                x={rx}
                y={ry}
                width={rw}
                height={rh}
                rx={3}
                fill={color.hex}
                fillOpacity={ann.opacity || 0.34}
                stroke={isSelected ? '#1B5E63' : color.strokeHex}
                strokeOpacity={isSelected ? 0.95 : 0.45}
                strokeWidth={isSelected ? 2 : 1}
                className="pointer-events-auto cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (toolMode === 'eraser') {
                    onDeleteAnnotation(ann.id);
                  } else {
                    onSelectAnnotation(ann);
                  }
                }}
              />
            );
          }
          if (ann.type === 'ink' && ann.points && ann.points.length > 1) {
            return (
              <polyline
                key={ann.id}
                fill="none"
                stroke={color.hex}
                strokeOpacity={ann.opacity || 0.55}
                strokeWidth={Math.max(2, (ann.strokeWidth || 0.01) * width)}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={toPolylinePoints(ann.points)}
                className="pointer-events-auto cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (toolMode === 'eraser') {
                    onDeleteAnnotation(ann.id);
                  } else {
                    onSelectAnnotation(ann);
                  }
                }}
              />
            );
          }
          return null;
        })}

        {/* Active drawing previews */}
        {draftRect && (
          <rect
            x={draftRect.x * width}
            y={draftRect.y * height}
            width={draftRect.w * width}
            height={draftRect.h * height}
            rx={3}
            fill={ANNOTATION_COLORS[activeColor].hex}
            fillOpacity={0.34}
            stroke={ANNOTATION_COLORS[activeColor].strokeHex}
            strokeWidth={1.25}
            strokeDasharray="4 3"
          />
        )}
        {draftPoints.length > 1 && (
          <polyline
            fill="none"
            stroke={ANNOTATION_COLORS[activeColor].hex}
            strokeOpacity={activeColor === 'ink' ? 0.85 : 0.45}
            strokeWidth={Math.max(2, (activeColor === 'ink' ? 0.004 : 0.014) * width)}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={toPolylinePoints(draftPoints)}
          />
        )}
      </svg>

      {/* Pinned Note Markers */}
      {notesOnPage.map((note, idx) => {
        const color = ANNOTATION_COLORS[note.color] || ANNOTATION_COLORS.amber;
        const isSelected = selectedAnnotationId === note.id;
        return (
          <button
            key={note.id}
            type="button"
            aria-label={note.title ? `Open note: ${note.title}` : `Open note ${idx + 1} on page ${pageNumber}`}
            onClick={(e) => {
              e.stopPropagation();
              if (toolMode === 'eraser') {
                onDeleteAnnotation(note.id);
              } else {
                onSelectAnnotation(note);
              }
            }}
            style={{
              left: `${(note.x ?? 0.5) * 100}%`,
              top: `${(note.y ?? 0.5) * 100}%`,
              backgroundColor: color.hex,
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border text-[11px] font-semibold font-mono-tabular flex items-center justify-center shadow-sm transition-transform hover:scale-110 ${
              note.color === 'ink' ? 'text-white border-white/80' : 'text-[#1C1B18] border-[#1C1B18]/40'
            } ${isSelected ? 'ring-2 ring-[#1B5E63] scale-110' : ''}`}
          >
            {idx + 1}
          </button>
        );
      })}
    </div>
  );
}
