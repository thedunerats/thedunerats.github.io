import { useEffect, useRef, useState, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import '../css/FEAPage.css';
import {
    createShapeMesh, getFilledVoxels,
    type FaceId, type DirId, type ShapeId,
} from '../lib/fem';
import type { FEARequest, FEAResponse } from '../workers/fea.worker';

// ── Constants ─────────────────────────────────────────────────────────────────
const MATERIALS = {
    steel:    { label: 'Steel',       E: 200_000, nu: 0.30 },
    aluminum: { label: 'Aluminum',    E:  69_000, nu: 0.33 },
    titanium: { label: 'Titanium',    E: 116_000, nu: 0.32 },
    abs:      { label: 'ABS Plastic', E:   2_300, nu: 0.35 },
} as const;

const MESH_SIZES = {
    coarse: { nx:  8, ny: 2, nz: 2 },
    medium: { nx: 16, ny: 4, nz: 4 },
    fine:   { nx: 24, ny: 6, nz: 6 },
} as const;

const SHAPE_LABELS: Record<ShapeId, string> = {
    box:      'Rectangular Prism',
    lBracket: 'L-Bracket',
    tBeam:    'T-Beam',
};

const FACE_LABELS: Record<FaceId, string> = {
    xMin: '−X (left)',  xMax: '+X (right)',
    yMin: '−Y (bottom)',yMax: '+Y (top)',
    zMin: '−Z (front)', zMax: '+Z (back)',
};

const DIR_LABELS: Record<DirId, string> = {
    'x+': '+X →', 'x-': '−X ←',
    'y+': '+Y ↑', 'y-': '−Y ↓',
    'z+': '+Z ·', 'z-': '−Z ·',
};

type MatKey  = keyof typeof MATERIALS;
type MeshKey = keyof typeof MESH_SIZES;

// ── Helpers ───────────────────────────────────────────────────────────────────
function jetColor(t: number): [number, number, number] {
    const stops: [number, number, number][] = [
        [0,0,1],[0,1,1],[0,1,0],[1,1,0],[1,0,0],
    ];
    const idx = Math.min(t * 4, 3.9999);
    const lo = Math.floor(idx), f = idx - lo;
    const a = stops[lo], b = stops[lo + 1];
    return [a[0]+f*(b[0]-a[0]), a[1]+f*(b[1]-a[1]), a[2]+f*(b[2]-a[2])];
}

function findNearestFace(pt: THREE.Vector3, L: number, H: number, W: number): FaceId {
    const d: [FaceId, number][] = [
        ['xMin', pt.x], ['xMax', L - pt.x],
        ['yMin', pt.y], ['yMax', H - pt.y],
        ['zMin', pt.z], ['zMax', W - pt.z],
    ];
    return d.sort((a, b) => a[1] - b[1])[0][0];
}

function analyticalCantilever(L: number, H: number, W: number, E: number, force: number) {
    const I = W * H ** 3 / 12;
    return { tip: force * L ** 3 / (3 * E * I), sig: 6 * force * L / (W * H ** 2) };
}

// ── Geometry builders (use grid structure directly — no elements needed) ──────
function nidFn(nx: number, ny: number) {
    return (i: number, j: number, k: number) =>
        i + j*(nx+1) + k*(nx+1)*(ny+1);
}

function buildMeshGeo(
    nodes: Float64Array,
    nx: number, ny: number, nz: number,
    nodalStress: Float32Array | null,
    displacements: Float64Array | null,
    deformScale: number,
    maxStress: number,
    isFilled: (ix: number, iy: number, iz: number) => boolean,
): THREE.BufferGeometry {
    const nNodes = nodes.length / 3;
    const pos = new Float32Array(nNodes * 3);
    const col = new Float32Array(nNodes * 3);
    for (let i = 0; i < nNodes; i++) {
        pos[3*i  ] = nodes[3*i  ] + (displacements ? displacements[3*i  ] * deformScale : 0);
        pos[3*i+1] = nodes[3*i+1] + (displacements ? displacements[3*i+1] * deformScale : 0);
        pos[3*i+2] = nodes[3*i+2] + (displacements ? displacements[3*i+2] * deformScale : 0);
        const t = nodalStress && maxStress > 0 ? Math.min(1, Math.max(0, nodalStress[i] / maxStress)) : 0.15;
        const [r, g, b] = jetColor(t);
        col[3*i] = r; col[3*i+1] = g; col[3*i+2] = b;
    }

    const indices: number[] = [];
    const q = (a: number, b: number, c: number, d: number) => indices.push(a,b,c,a,c,d);
    const nid = nidFn(nx, ny);

    for (let iz = 0; iz < nz; iz++)
        for (let iy = 0; iy < ny; iy++)
            for (let ix = 0; ix < nx; ix++) {
                if (!isFilled(ix, iy, iz)) continue;
                const n0=nid(ix,iy,iz),   n1=nid(ix+1,iy,iz),   n2=nid(ix+1,iy+1,iz), n3=nid(ix,iy+1,iz);
                const n4=nid(ix,iy,iz+1), n5=nid(ix+1,iy,iz+1), n6=nid(ix+1,iy+1,iz+1),n7=nid(ix,iy+1,iz+1);
                if (iy===0    || !isFilled(ix,iy-1,iz)) q(n0,n1,n5,n4);
                if (iy===ny-1 || !isFilled(ix,iy+1,iz)) q(n3,n2,n6,n7);
                if (ix===0    || !isFilled(ix-1,iy,iz)) q(n0,n3,n7,n4);
                if (ix===nx-1 || !isFilled(ix+1,iy,iz)) q(n1,n2,n6,n5);
                if (iz===0    || !isFilled(ix,iy,iz-1)) q(n0,n1,n2,n3);
                if (iz===nz-1 || !isFilled(ix,iy,iz+1)) q(n4,n5,n6,n7);
            }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color',    new THREE.BufferAttribute(col, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
}

function buildWireGeo(
    nodes: Float64Array,
    nx: number, ny: number, nz: number,
    displacements: Float64Array | null,
    deformScale: number,
    isFilled: (ix: number, iy: number, iz: number) => boolean,
): THREE.BufferGeometry {
    const nid = nidFn(nx, ny);
    const pts: number[] = [];
    const seen = new Set<string>();
    const EDGES: [number,number,number,number,number,number][] = [
        [0,0,0,1,0,0],[0,0,0,0,1,0],[0,0,0,0,0,1],
        [1,0,0,1,1,0],[1,0,0,1,0,1],[0,1,0,1,1,0],
        [0,1,0,0,1,1],[0,0,1,1,0,1],[0,0,1,0,1,1],
        [1,1,0,1,1,1],[1,0,1,1,1,1],[0,1,1,1,1,1],
    ];
    const P = (n: number, axis: number) =>
        nodes[3*n + axis] + (displacements ? displacements[3*n + axis] * deformScale : 0);

    for (let iz = 0; iz < nz; iz++)
        for (let iy = 0; iy < ny; iy++)
            for (let ix = 0; ix < nx; ix++) {
                if (!isFilled(ix, iy, iz)) continue;
                for (const [di0,dj0,dk0,di1,dj1,dk1] of EDGES) {
                    const na = nid(ix+di0, iy+dj0, iz+dk0);
                    const nb = nid(ix+di1, iy+dj1, iz+dk1);
                    const key = na < nb ? `${na}_${nb}` : `${nb}_${na}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    pts.push(P(na,0),P(na,1),P(na,2), P(nb,0),P(nb,1),P(nb,2));
                }
            }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    return geo;
}

function buildFaceHighlightGeo(
    nodes: Float64Array,
    nx: number, ny: number, nz: number,
    face: FaceId,
    displacements: Float64Array | null,
    deformScale: number,
    isFilled: (ix: number, iy: number, iz: number) => boolean,
): THREE.BufferGeometry {
    const nid = nidFn(nx, ny);
    const pts: number[] = [];
    const P = (n: number, a: number) =>
        nodes[3*n+a] + (displacements ? displacements[3*n+a] * deformScale : 0);
    const tri = (a: number, b: number, c: number) =>
        pts.push(P(a,0),P(a,1),P(a,2), P(b,0),P(b,1),P(b,2), P(c,0),P(c,1),P(c,2));
    const quad = (a: number, b: number, c: number, d: number) => { tri(a,b,c); tri(a,c,d); };

    for (let iz = 0; iz < nz; iz++)
        for (let iy = 0; iy < ny; iy++)
            for (let ix = 0; ix < nx; ix++) {
                if (!isFilled(ix, iy, iz)) continue;
                const n0=nid(ix,iy,iz),   n1=nid(ix+1,iy,iz),   n2=nid(ix+1,iy+1,iz), n3=nid(ix,iy+1,iz);
                const n4=nid(ix,iy,iz+1), n5=nid(ix+1,iy,iz+1), n6=nid(ix+1,iy+1,iz+1),n7=nid(ix,iy+1,iz+1);
                if (face==='yMin' && (iy===0    || !isFilled(ix,iy-1,iz))) quad(n0,n1,n5,n4);
                if (face==='yMax' && (iy===ny-1 || !isFilled(ix,iy+1,iz))) quad(n3,n2,n6,n7);
                if (face==='xMin' && (ix===0    || !isFilled(ix-1,iy,iz))) quad(n0,n3,n7,n4);
                if (face==='xMax' && (ix===nx-1 || !isFilled(ix+1,iy,iz))) quad(n1,n2,n6,n5);
                if (face==='zMin' && (iz===0    || !isFilled(ix,iy,iz-1))) quad(n0,n1,n2,n3);
                if (face==='zMax' && (iz===nz-1 || !isFilled(ix,iy,iz+1))) quad(n4,n5,n6,n7);
            }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    return geo;
}

// ── R3F components ────────────────────────────────────────────────────────────
function CameraInit({ L, H, W }: { L: number; H: number; W: number }) {
    const { camera } = useThree();
    useEffect(() => {
        camera.position.set(L * 2.2, L * 1.4, L * 2.0);
        camera.lookAt(L/2, H/2, W/2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return null;
}

interface ViewerProps {
    nodes: Float64Array;
    nodalStress: Float32Array | null;
    displacements: Float64Array | null;
    deformScale: number;
    maxStress: number;
    nx: number; ny: number; nz: number;
    isFilled: (ix: number, iy: number, iz: number) => boolean;
    fixedFace: FaceId;
    loadFace:  FaceId;
    pickMode: boolean;
    onMeshClick?: (face: FaceId) => void;
    onMeshHover?: (face: FaceId | null) => void;
    L: number; H: number; W: number;
}

function MeshViewer(p: ViewerProps) {
    const {
        nodes, nodalStress, displacements, deformScale, maxStress,
        nx, ny, nz, isFilled, fixedFace, loadFace,
        pickMode, onMeshClick, onMeshHover, L, H, W,
    } = p;

    const solidGeo = useMemo(() =>
        buildMeshGeo(nodes, nx, ny, nz, nodalStress, displacements, deformScale, maxStress, isFilled),
    [nodes, nx, ny, nz, nodalStress, displacements, deformScale, maxStress, isFilled]);

    const wireGeo = useMemo(() =>
        buildWireGeo(nodes, nx, ny, nz, displacements, deformScale, isFilled),
    [nodes, nx, ny, nz, displacements, deformScale, isFilled]);

    const fixedGeo = useMemo(() =>
        buildFaceHighlightGeo(nodes, nx, ny, nz, fixedFace, displacements, deformScale, isFilled),
    [nodes, nx, ny, nz, fixedFace, displacements, deformScale, isFilled]);

    const loadGeo = useMemo(() =>
        buildFaceHighlightGeo(nodes, nx, ny, nz, loadFace, displacements, deformScale, isFilled),
    [nodes, nx, ny, nz, loadFace, displacements, deformScale, isFilled]);

    useEffect(() => () => { solidGeo.dispose(); wireGeo.dispose(); fixedGeo.dispose(); loadGeo.dispose(); },
        [solidGeo, wireGeo, fixedGeo, loadGeo]);

    return (
        <group>
            <mesh
                geometry={solidGeo}
                onClick={pickMode ? (e) => {
                    e.stopPropagation();
                    onMeshClick?.(findNearestFace(e.point, L, H, W));
                } : undefined}
                onPointerMove={pickMode ? (e) => {
                    onMeshHover?.(findNearestFace(e.point, L, H, W));
                } : undefined}
                onPointerLeave={pickMode ? () => onMeshHover?.(null) : undefined}
            >
                <meshPhongMaterial vertexColors side={THREE.DoubleSide} shininess={25} />
            </mesh>
            <lineSegments geometry={wireGeo}>
                <lineBasicMaterial color="#0f172a" transparent opacity={0.5} />
            </lineSegments>
            {/* Fixed face — blue */}
            <mesh geometry={fixedGeo} renderOrder={1}>
                <meshBasicMaterial color="#3b82f6" transparent opacity={0.35}
                    side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            {/* Load face — orange */}
            <mesh geometry={loadGeo} renderOrder={2}>
                <meshBasicMaterial color="#f97316" transparent opacity={0.35}
                    side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
        </group>
    );
}

// ── Helper UI ─────────────────────────────────────────────────────────────────
function SliderRow({ label, value, min, max, step, unit, onChange }: {
    label: string; value: number; min: number; max: number; step: number; unit: string;
    onChange: (v: number) => void;
}) {
    return (
        <label className="fea-slider-row">
            <span className="fea-slider-label">{label}</span>
            <input type="range" min={min} max={max} step={step} value={value}
                onChange={e => onChange(Number(e.target.value))} className="fea-slider" />
            <span className="fea-slider-val">{value}{unit}</span>
        </label>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function FEAPage() {
    const [shape,    setShape]    = useState<ShapeId>('box');
    const [L, setL]              = useState(100);
    const [H, setH]              = useState(20);
    const [W, setW]              = useState(20);
    const [meshQ,    setMeshQ]   = useState<MeshKey>('coarse');
    const [material, setMat]     = useState<MatKey>('steel');
    const [fixedFace,setFixed]   = useState<FaceId>('xMin');
    const [loadFace, setLoad]    = useState<FaceId>('xMax');
    const [loadDir,  setDir]     = useState<DirId>('y-');
    const [force,    setForce]   = useState(1000);
    const [deformSc, setDeform]  = useState(10);
    const [pickMode, setPick]    = useState(false);
    const [hoverFace,setHover]   = useState<FaceId | null>(null);
    const [running,  setRunning] = useState(false);
    const [result,   setResult]  = useState<FEAResponse | null>(null);

    const workerRef = useRef<Worker | null>(null);

    useEffect(() => {
        workerRef.current = new Worker(
            new URL('../workers/fea.worker.ts', import.meta.url),
            { type: 'module' },
        );
        workerRef.current.onmessage = (e: MessageEvent<FEAResponse>) => {
            setResult(e.data); setRunning(false);
        };
        return () => workerRef.current?.terminate();
    }, []);

    // Clear results when shape or dimensions change
    useEffect(() => { setResult(null); }, [shape, L, H, W]);

    const isFilled = useMemo(() => {
        const { nx, ny, nz } = MESH_SIZES[meshQ];
        return getFilledVoxels(shape, nx, ny, nz);
    }, [shape, meshQ]);

    // Placeholder mesh nodes/dims (main-thread, fast — no solve)
    const previewNodes = useMemo(() => {
        const { nx, ny, nz } = MESH_SIZES[meshQ];
        return createShapeMesh(shape, nx, ny, nz, L, H, W).nodes;
    }, [shape, meshQ, L, H, W]);

    const { nx: pnx, ny: pny, nz: pnz } = MESH_SIZES[meshQ];
    const previewDisp = useMemo(() => new Float64Array(previewNodes.length), [previewNodes]);

    const runFEA = () => {
        if (running || !workerRef.current) return;
        setRunning(true);
        setResult(null);
        const { nx, ny, nz } = MESH_SIZES[meshQ];
        const { E, nu } = MATERIALS[material];
        const req: FEARequest = {
            shape, nx, ny, nz, L, H, W, E, nu,
            fixedFace, loadFace, loadDir, force,
        };
        workerRef.current.postMessage(req);
    };

    const handleFaceClick = (face: FaceId) => {
        setLoad(face);
        setPick(false);
        setHover(null);
    };

    const analytic =
        shape === 'box' && fixedFace === 'xMin' && loadFace === 'xMax'
        && (loadDir === 'y-' || loadDir === 'y+')
            ? analyticalCantilever(L, H, W, MATERIALS[material].E, force)
            : null;

    const viewNodes  = result ? result.nodes       : previewNodes;
    const viewDisp   = result ? result.displacements : previewDisp;
    const viewStress = result ? result.nodalStress  : null;
    const viewNx = result ? result.nx : pnx;
    const viewNy = result ? result.ny : pny;
    const viewNz = result ? result.nz : pnz;
    const viewFilled = result ? getFilledVoxels(result.shape, result.nx, result.ny, result.nz) : isFilled;
    const viewDeform = result ? deformSc : 0;
    const target: [number, number, number] = [L/2, H/2, W/2];

    // Effective load face for pick mode hover preview
    const effectiveLoad = pickMode && hoverFace ? hoverFace : loadFace;

    return (
        <div className="fea-page">
            <div aria-hidden="true" className="fea-bg-orbs">
                <span className="fea-orb fea-orb-1" /><span className="fea-orb fea-orb-2" /><span className="fea-orb fea-orb-3" />
            </div>

            <div className="relative z-10 fea-layout">
                {/* ── Viewport ── */}
                <div className={`fea-canvas-wrap${pickMode ? ' pick-mode' : ''}`}>
                    <Canvas>
                        <color attach="background" args={['#030c18']} />
                        <ambientLight intensity={0.5} />
                        <directionalLight position={[1, 2, 1.5]} intensity={0.9} />
                        <directionalLight position={[-1, -1, -1]} intensity={0.25} />
                        <OrbitControls makeDefault enabled={!pickMode} target={target} />
                        <CameraInit L={L} H={H} W={W} />
                        <axesHelper args={[Math.max(L, H, W) * 0.4]} />
                        <MeshViewer
                            nodes={viewNodes} nodalStress={viewStress} displacements={viewDisp}
                            deformScale={viewDeform} maxStress={result?.maxStress ?? 0}
                            nx={viewNx} ny={viewNy} nz={viewNz} isFilled={viewFilled}
                            fixedFace={fixedFace} loadFace={effectiveLoad}
                            pickMode={pickMode}
                            onMeshClick={handleFaceClick}
                            onMeshHover={setHover}
                            L={L} H={H} W={W}
                        />
                    </Canvas>

                    {result && (
                        <div className="fea-colorscale">
                            <span className="fea-cs-val">{result.maxStress.toFixed(1)}</span>
                            <div className="fea-cs-bar" />
                            <span className="fea-cs-val">0 MPa</span>
                        </div>
                    )}
                    {running && <div className="fea-solving-badge">Solving…</div>}
                    {pickMode && (
                        <div className="fea-pick-hint">
                            Click a face on the mesh to set the load face
                        </div>
                    )}
                </div>

                {/* ── Controls ── */}
                <aside className="fea-controls">
                    <h1 className="fea-title">FEA Viewer</h1>
                    <p className="fea-subtitle">Linear elastic · hex8 · browser-native</p>

                    {/* Shape */}
                    <section className="fea-section">
                        <h2 className="fea-section-title">Shape</h2>
                        <div className="fea-radio-row">
                            {(Object.keys(SHAPE_LABELS) as ShapeId[]).map(s => (
                                <label key={s} className={`fea-radio-btn ${shape===s?'active':''}`}>
                                    <input type="radio" name="shape" value={s} checked={shape===s}
                                        onChange={() => setShape(s)} />
                                    {SHAPE_LABELS[s]}
                                </label>
                            ))}
                        </div>
                    </section>

                    {/* Dimensions */}
                    <section className="fea-section">
                        <h2 className="fea-section-title">Dimensions</h2>
                        <SliderRow label="L" value={L} min={20}  max={500} step={5}  unit=" mm" onChange={setL} />
                        <SliderRow label="H" value={H} min={5}   max={100} step={1}  unit=" mm" onChange={setH} />
                        <SliderRow label="W" value={W} min={5}   max={100} step={1}  unit=" mm" onChange={setW} />
                    </section>

                    {/* Mesh */}
                    <section className="fea-section">
                        <h2 className="fea-section-title">Mesh Quality</h2>
                        <div className="fea-radio-row">
                            {(['coarse','medium','fine'] as MeshKey[]).map(k => (
                                <label key={k} className={`fea-radio-btn ${meshQ===k?'active':''}`}>
                                    <input type="radio" name="mesh" value={k} checked={meshQ===k}
                                        onChange={() => setMeshQ(k)} />
                                    {k[0].toUpperCase()+k.slice(1)}
                                </label>
                            ))}
                        </div>
                    </section>

                    {/* Material */}
                    <section className="fea-section">
                        <h2 className="fea-section-title">Material</h2>
                        <select className="fea-select" value={material}
                            onChange={e => setMat(e.target.value as MatKey)}>
                            {(Object.keys(MATERIALS) as MatKey[]).map(k => (
                                <option key={k} value={k}>
                                    {MATERIALS[k].label} — E = {MATERIALS[k].E.toLocaleString()} MPa
                                </option>
                            ))}
                        </select>
                    </section>

                    {/* Boundary conditions */}
                    <section className="fea-section">
                        <h2 className="fea-section-title">Boundary Conditions</h2>

                        <label className="fea-label">Fixed face <span className="fea-badge fea-badge-blue">■</span></label>
                        <select className="fea-select fea-select-sm" value={fixedFace}
                            onChange={e => setFixed(e.target.value as FaceId)}>
                            {(Object.keys(FACE_LABELS) as FaceId[]).map(f => (
                                <option key={f} value={f}>{FACE_LABELS[f]}</option>
                            ))}
                        </select>

                        <label className="fea-label" style={{ marginTop: '0.6rem' }}>
                            Load face <span className="fea-badge fea-badge-orange">■</span>
                        </label>
                        <div className="fea-row-gap">
                            <select className="fea-select fea-select-sm" value={loadFace}
                                onChange={e => setLoad(e.target.value as FaceId)}>
                                {(Object.keys(FACE_LABELS) as FaceId[]).map(f => (
                                    <option key={f} value={f}>{FACE_LABELS[f]}</option>
                                ))}
                            </select>
                            <button
                                className={`fea-pick-btn ${pickMode ? 'active' : ''}`}
                                onClick={() => setPick(p => !p)}
                                title="Click a face on the 3D mesh to select it"
                            >
                                {pickMode ? '× Cancel' : '⊕ Pick'}
                            </button>
                        </div>

                        <label className="fea-label" style={{ marginTop: '0.6rem' }}>Load direction</label>
                        <select className="fea-select fea-select-sm" value={loadDir}
                            onChange={e => setDir(e.target.value as DirId)}>
                            {(Object.keys(DIR_LABELS) as DirId[]).map(d => (
                                <option key={d} value={d}>{DIR_LABELS[d]}</option>
                            ))}
                        </select>
                    </section>

                    {/* Force */}
                    <section className="fea-section">
                        <h2 className="fea-section-title">Applied Force</h2>
                        <SliderRow label="F" value={force} min={100} max={50000} step={100} unit=" N" onChange={setForce} />
                    </section>

                    <button className="fea-run-btn" onClick={runFEA} disabled={running}>
                        {running ? 'Solving…' : 'Run FEA'}
                    </button>

                    {result && (
                        <section className="fea-section">
                            <SliderRow label="Deform ×" value={deformSc} min={1} max={200} step={1} unit="×" onChange={setDeform} />
                        </section>
                    )}

                    {result && (
                        <section className="fea-section fea-results">
                            <h2 className="fea-section-title">Results</h2>
                            <div className="fea-result-row">
                                <span>Max displacement</span>
                                <span className="fea-result-val">{result.maxDisp.toFixed(4)} mm</span>
                            </div>
                            <div className="fea-result-row">
                                <span>Max von Mises</span>
                                <span className="fea-result-val">{result.maxStress.toFixed(2)} MPa</span>
                            </div>
                            <div className="fea-result-row">
                                <span>Solve time</span>
                                <span className="fea-result-val">{result.solveTime.toFixed(0)} ms</span>
                            </div>
                            {analytic && (
                                <>
                                    <p className="fea-analytic-label">Euler–Bernoulli analytical</p>
                                    <div className="fea-result-row fea-analytic">
                                        <span>Tip deflection</span>
                                        <span className="fea-result-val">{analytic.tip.toFixed(4)} mm</span>
                                    </div>
                                    <div className="fea-result-row fea-analytic">
                                        <span>Max bending σ</span>
                                        <span className="fea-result-val">{analytic.sig.toFixed(2)} MPa</span>
                                    </div>
                                </>
                            )}
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}
