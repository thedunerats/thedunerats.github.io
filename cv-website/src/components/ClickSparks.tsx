import { useState, useCallback, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import '../css/ClickSparks.css';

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

const SPARK_COLORS = ['#fff7ed', '#fde68a', '#fb923c', '#f97316', '#ef4444', '#fca5a5'];
const COUNT = 10;

function makeBurst(x: number, y: number): Burst {
    const particles: Particle[] = Array.from({ length: COUNT }, (_, i) => {
        const angle = ((i / COUNT) * 360 + (Math.random() - 0.5) * 36) * (Math.PI / 180);
        const dist = 32 + Math.random() * 54;
        return {
            dx: Math.cos(angle) * dist,
            dy: Math.sin(angle) * dist,
            size: 2 + Math.random() * 3.5,
            color: SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)],
        };
    });
    return { id: Date.now() + Math.random(), x, y, particles };
}

export default function ClickSparks() {
    const [bursts, setBursts] = useState<Burst[]>([]);
    const { pathname } = useLocation();

    const handleClick = useCallback((e: MouseEvent) => {
        const burst = makeBurst(e.clientX, e.clientY);
        setBursts(prev => [...prev, burst]);
        setTimeout(() => setBursts(prev => prev.filter(b => b.id !== burst.id)), 680);
    }, []);

    useEffect(() => {
        if (pathname.startsWith('/fea')) return;
        window.addEventListener('click', handleClick);
        return () => window.removeEventListener('click', handleClick);
    }, [handleClick, pathname]);

    return (
        <div className="click-sparks-root" aria-hidden="true">
            {bursts.map(burst => (
                <div
                    key={burst.id}
                    className="click-sparks-burst"
                    style={{ left: burst.x, top: burst.y }}
                >
                    {burst.particles.map((p, i) => (
                        <span
                            key={i}
                            className="click-spark"
                            style={{
                                '--dx': `${p.dx}px`,
                                '--dy': `${p.dy}px`,
                                width: `${p.size}px`,
                                height: `${p.size}px`,
                                background: `radial-gradient(circle at 30% 30%, #fff7ed, ${p.color})`,
                            } as React.CSSProperties}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}
