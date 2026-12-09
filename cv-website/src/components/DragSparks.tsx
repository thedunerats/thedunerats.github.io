import { useState, useEffect, useRef } from 'react';
import '../css/DragSparks.css';

interface Particle {
    dx: number;
    dy: number;
    size: number;
    color: string;
}

interface Burst {
    id: number;
    x: number;
    y: number;
    particles: Particle[];
}

interface DragState {
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
}

const MIN_DRAG_PX   = 20;
const MAX_PARTICLES = 24;
const SPREAD        = 0.85; // radians — how wide the burst fans out
const DRAG_COLORS   = ['#f0f4ff', '#c4b5fd', '#a78bfa', '#818cf8', '#38bdf8', '#7dd3fc'];

function clamp(val: number, lo: number, hi: number) {
    return Math.max(lo, Math.min(hi, val));
}

function makeBurst(startX: number, startY: number, endX: number, endY: number): Burst | null {
    const dxVec = startX - endX;
    const dyVec = startY - endY;
    const dist  = Math.sqrt(dxVec * dxVec + dyVec * dyVec);
    if (dist < MIN_DRAG_PX) return null;

    const baseAngle  = Math.atan2(dyVec, dxVec);
    const count      = Math.floor(clamp(dist / 7, 6, MAX_PARTICLES));
    const speedScale = clamp(dist * 0.75, 40, 130);

    const particles: Particle[] = Array.from({ length: count }, () => {
        const a     = baseAngle + (Math.random() - 0.5) * SPREAD * 2;
        const speed = speedScale * (0.45 + Math.random() * 0.55);
        return {
            dx:    Math.cos(a) * speed,
            dy:    Math.sin(a) * speed,
            size:  2.5 + Math.random() * 4.5,
            color: DRAG_COLORS[Math.floor(Math.random() * DRAG_COLORS.length)],
        };
    });

    return { id: Date.now() + Math.random(), x: endX, y: endY, particles };
}

export default function DragSparks() {
    const [drag,   setDrag]   = useState<DragState | null>(null);
    const [bursts, setBursts] = useState<Burst[]>([]);
    // stable ref avoids recreating the event listeners when bursts change
    const createBurst = useRef(makeBurst);

    useEffect(() => {
        const INTERACTIVE = 'input, textarea, button, a, select, [role="button"], [data-no-drag]';

        const onDown = (e: MouseEvent) => {
            if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
            setDrag({ startX: e.clientX, startY: e.clientY, currentX: e.clientX, currentY: e.clientY });
        };

        const onMove = (e: MouseEvent) => {
            setDrag(prev => prev ? { ...prev, currentX: e.clientX, currentY: e.clientY } : null);
        };

        const onUp = (e: MouseEvent) => {
            // Skip if the user was just selecting text
            if (window.getSelection()?.type === 'Range') {
                setDrag(null);
                return;
            }
            setDrag(prev => {
                if (prev) {
                    const burst = createBurst.current(prev.startX, prev.startY, e.clientX, e.clientY);
                    if (burst) {
                        setBursts(bs => [...bs, burst]);
                        setTimeout(() => setBursts(bs => bs.filter(b => b.id !== burst.id)), 950);
                    }
                }
                return null;
            });
        };

        const onLeave = () => setDrag(null);

        window.addEventListener('mousedown',  onDown);
        window.addEventListener('mousemove',  onMove);
        window.addEventListener('mouseup',    onUp);
        document.addEventListener('mouseleave', onLeave);

        return () => {
            window.removeEventListener('mousedown',  onDown);
            window.removeEventListener('mousemove',  onMove);
            window.removeEventListener('mouseup',    onUp);
            document.removeEventListener('mouseleave', onLeave);
        };
    }, []);

    const dist    = drag ? Math.sqrt((drag.currentX - drag.startX) ** 2 + (drag.currentY - drag.startY) ** 2) : 0;
    const pulling = dist >= MIN_DRAG_PX;

    // Line opacity and thickness scale with pull distance
    const lineOpacity   = pulling ? clamp(0.35 + dist / 280, 0.35, 0.85) : 0;
    const lineWidth     = pulling ? clamp(1.5  + dist / 55,  1.5,  4.5)  : 0;
    const originRadius  = pulling ? clamp(5    + dist / 22,  5,    18)   : 0;

    return (
        <>
            {/* Rubber-band SVG — only visible while dragging past threshold */}
            {pulling && drag && (
                <svg className="drag-sparks-svg" aria-hidden="true">
                    <defs>
                        <linearGradient
                            id="drag-line-grad"
                            gradientUnits="userSpaceOnUse"
                            x1={drag.startX} y1={drag.startY}
                            x2={drag.currentX} y2={drag.currentY}
                        >
                            <stop offset="0%"   stopColor="rgba(248,113,113,0.9)" />
                            <stop offset="100%" stopColor="rgba(167,139,250,0.9)" />
                        </linearGradient>
                        <filter id="drag-glow" x="-40%" y="-40%" width="180%" height="180%">
                            <feGaussianBlur stdDeviation="2.5" result="blur" />
                            <feMerge>
                                <feMergeNode in="blur" />
                                <feMergeNode in="SourceGraphic" />
                            </feMerge>
                        </filter>
                    </defs>

                    {/* Glow line: red at origin → purple at tip */}
                    <line
                        x1={drag.startX}   y1={drag.startY}
                        x2={drag.currentX} y2={drag.currentY}
                        stroke={`url(#drag-line-grad)`}
                        strokeWidth={lineWidth}
                        strokeOpacity={lineOpacity}
                        strokeDasharray="7 5"
                        strokeLinecap="round"
                        filter="url(#drag-glow)"
                    />

                    {/* Origin anchor — red, pulses larger with distance */}
                    <circle
                        cx={drag.startX} cy={drag.startY}
                        r={originRadius}
                        fill={`rgba(248,113,113,${clamp(0.1 + dist / 400, 0.1, 0.35)})`}
                        stroke={`rgba(248,113,113,${lineOpacity})`}
                        strokeWidth="1.5"
                        filter="url(#drag-glow)"
                    />

                    {/* Tip dot — purple */}
                    <circle
                        cx={drag.currentX} cy={drag.currentY}
                        r={5}
                        fill={`rgba(167,139,250,${lineOpacity})`}
                        filter="url(#drag-glow)"
                    />
                </svg>
            )}

            {/* Release-burst particles */}
            <div className="drag-sparks-root" aria-hidden="true">
                {bursts.map(burst => (
                    <div
                        key={burst.id}
                        className="drag-sparks-burst"
                        style={{ left: burst.x, top: burst.y }}
                    >
                        {burst.particles.map((p, i) => (
                            <span
                                key={i}
                                className="drag-spark"
                                style={{
                                    '--dx':  `${p.dx}px`,
                                    '--dy':  `${p.dy}px`,
                                    width:  `${p.size}px`,
                                    height: `${p.size}px`,
                                    background: `radial-gradient(circle at 30% 30%, #fff, ${p.color})`,
                                } as React.CSSProperties}
                            />
                        ))}
                    </div>
                ))}
            </div>
        </>
    );
}
