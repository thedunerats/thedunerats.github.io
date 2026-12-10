import {
    createShapeMesh, computeKe, assembleGeneral, cgSolve, computeNodalStress,
    type FaceId, type DirId, type ShapeId,
} from '../lib/fem';

export interface FEARequest {
    shape: ShapeId;
    nx: number; ny: number; nz: number;
    L: number;  H: number;  W: number;
    E: number;  nu: number;
    fixedFace: FaceId;
    loadFace:  FaceId;
    loadDir:   DirId;
    force:     number;
}

export interface FEAResponse {
    shape: ShapeId;
    nodes: Float64Array; elements: Uint32Array;
    nx: number; ny: number; nz: number;
    displacements: Float64Array;
    nodalStress:   Float32Array;
    maxDisp: number; maxStress: number; solveTime: number;
}

self.onmessage = (e: MessageEvent<FEARequest>) => {
    const { shape, nx, ny, nz, L, H, W, E, nu, fixedFace, loadFace, loadDir, force } = e.data;
    const t0 = performance.now();

    const mesh = createShapeMesh(shape, nx, ny, nz, L, H, W);
    const Ke   = computeKe(mesh.dx, mesh.dy, mesh.dz, E, nu);
    const { f, fixed } = assembleGeneral(mesh, fixedFace, loadFace, loadDir, force);
    const displacements = cgSolve(Ke, f, mesh, fixed);
    const nodalStress   = computeNodalStress(mesh, displacements, E, nu);

    let maxDisp = 0, maxStress = 0;
    for (let i = 0; i < displacements.length; i++) {
        const v = Math.abs(displacements[i]);
        if (v > maxDisp) maxDisp = v;
    }
    for (let i = 0; i < nodalStress.length; i++)
        if (nodalStress[i] > maxStress) maxStress = nodalStress[i];

    const resp: FEAResponse = {
        shape, nodes: mesh.nodes, elements: mesh.elements, nx, ny, nz,
        displacements, nodalStress, maxDisp, maxStress,
        solveTime: performance.now() - t0,
    };
    (self as unknown as Worker).postMessage(resp, [
        mesh.nodes.buffer, mesh.elements.buffer,
        displacements.buffer, nodalStress.buffer,
    ]);
};
