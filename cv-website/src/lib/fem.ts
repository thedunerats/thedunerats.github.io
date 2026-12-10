/**
 * Linear elastic FEM solver — 8-node hexahedral elements on a structured grid.
 *
 * Unit system: mm · N · MPa (consistent throughout).
 * All indices are 0-based. DOF ordering per node: [u, v, w] (x, y, z).
 */

// ── Natural coordinates of the 8 hex nodes ──────────────────────────────────
const NC_XI   = new Float64Array([-1,  1,  1, -1, -1,  1,  1, -1]);
const NC_ETA  = new Float64Array([-1, -1,  1,  1, -1, -1,  1,  1]);
const NC_ZETA = new Float64Array([-1, -1, -1, -1,  1,  1,  1,  1]);

// ── 2×2×2 Gauss points (all weights = 1) ─────────────────────────────────────
const G = 1 / Math.sqrt(3);
const GP_XI   = [-G,  G, -G,  G, -G,  G, -G,  G];
const GP_ETA  = [-G, -G,  G,  G, -G, -G,  G,  G];
const GP_ZETA = [-G, -G, -G, -G,  G,  G,  G,  G];

// ── Types ─────────────────────────────────────────────────────────────────────
export interface Mesh {
    nodes:    Float64Array; // flat [x0,y0,z0, ...] nNodes×3
    elements: Uint32Array;  // flat [n0..n7, ...] nElem×8
    nx: number; ny: number; nz: number;
    nNodes: number; nElem: number;
    dx: number; dy: number; dz: number;
}

export type LoadType = 'cantilever' | 'compression';

// ── Mesh generation ───────────────────────────────────────────────────────────
export function createBeamMesh(
    nx: number, ny: number, nz: number,
    L: number,  H: number,  W: number,
): Mesh {
    const nNodes = (nx+1) * (ny+1) * (nz+1);
    const nElem  = nx * ny * nz;
    const nodes    = new Float64Array(nNodes * 3);
    const elements = new Uint32Array(nElem * 8);
    const dx = L/nx, dy = H/ny, dz = W/nz;

    let ni = 0;
    for (let k = 0; k <= nz; k++)
        for (let j = 0; j <= ny; j++)
            for (let i = 0; i <= nx; i++) {
                nodes[3*ni  ] = i * dx;
                nodes[3*ni+1] = j * dy;
                nodes[3*ni+2] = k * dz;
                ni++;
            }

    const nid = (i: number, j: number, k: number) =>
        i + j*(nx+1) + k*(nx+1)*(ny+1);

    let ei = 0;
    for (let k = 0; k < nz; k++)
        for (let j = 0; j < ny; j++)
            for (let i = 0; i < nx; i++) {
                elements[8*ei  ] = nid(i,   j,   k  );
                elements[8*ei+1] = nid(i+1, j,   k  );
                elements[8*ei+2] = nid(i+1, j+1, k  );
                elements[8*ei+3] = nid(i,   j+1, k  );
                elements[8*ei+4] = nid(i,   j,   k+1);
                elements[8*ei+5] = nid(i+1, j,   k+1);
                elements[8*ei+6] = nid(i+1, j+1, k+1);
                elements[8*ei+7] = nid(i,   j+1, k+1);
                ei++;
            }

    return { nodes, elements, nx, ny, nz, nNodes, nElem, dx, dy, dz };
}

// ── Element stiffness matrix (24×24) ─────────────────────────────────────────
// Identical for every element in a uniform mesh.
export function computeKe(dx: number, dy: number, dz: number, E: number, nu: number): Float64Array {
    const Ke   = new Float64Array(576); // 24×24, row-major
    const c    = E / ((1 + nu) * (1 - 2*nu));
    const c1   = c*(1-nu), c2 = c*nu, c3 = c*(1-2*nu)*0.5;
    const D    = [c1,c2,c2,0,0,0, c2,c1,c2,0,0,0, c2,c2,c1,0,0,0,
                  0,0,0,c3,0,0,   0,0,0,0,c3,0,   0,0,0,0,0,c3];
    const detJ = dx*dy*dz / 8;
    const r2dx = 2/dx, r2dy = 2/dy, r2dz = 2/dz;
    const B    = new Float64Array(144); // 6×24
    const DB   = new Float64Array(144);

    for (let gp = 0; gp < 8; gp++) {
        const xi = GP_XI[gp], eta = GP_ETA[gp], zeta = GP_ZETA[gp];

        B.fill(0);
        for (let i = 0; i < 8; i++) {
            const ni = NC_XI[i], ei = NC_ETA[i], zi = NC_ZETA[i];
            const dNdx = r2dx * ni * (1 + ei*eta)  * (1 + zi*zeta)  / 8;
            const dNdy = r2dy * (1 + ni*xi) * ei   * (1 + zi*zeta)  / 8;
            const dNdz = r2dz * (1 + ni*xi) * (1 + ei*eta) * zi     / 8;
            const col  = 3 * i;
            B[col      ] = dNdx;              // row 0: εx
            B[24+col+1 ] = dNdy;              // row 1: εy
            B[48+col+2 ] = dNdz;              // row 2: εz
            B[72+col   ] = dNdy; B[72+col+1 ] = dNdx; // row 3: γxy
            B[96+col+1 ] = dNdz; B[96+col+2 ] = dNdy; // row 4: γyz
            B[120+col  ] = dNdz; B[120+col+2] = dNdx; // row 5: γxz
        }

        // DB = D · B
        for (let r = 0; r < 6; r++)
            for (let c = 0; c < 24; c++) {
                let s = 0;
                for (let k = 0; k < 6; k++) s += D[6*r+k] * B[24*k+c];
                DB[24*r+c] = s;
            }

        // Ke += Bᵀ · DB · detJ
        for (let a = 0; a < 24; a++)
            for (let b = 0; b < 24; b++) {
                let s = 0;
                for (let k = 0; k < 6; k++) s += B[24*k+a] * DB[24*k+b];
                Ke[24*a+b] += s * detJ;
            }
    }
    return Ke;
}

// ── Boundary conditions & force assembly ─────────────────────────────────────
export function assembleCantilever(mesh: Mesh, force: number) {
    const { nx, ny, nz, nNodes } = mesh;
    const f = new Float64Array(nNodes * 3);
    const fixed = new Set<number>();
    const nid = (i: number, j: number, k: number) =>
        i + j*(nx+1) + k*(nx+1)*(ny+1);

    // Fix all DOFs at x=0 face
    for (let j = 0; j <= ny; j++)
        for (let k = 0; k <= nz; k++) {
            const n = nid(0, j, k);
            fixed.add(3*n); fixed.add(3*n+1); fixed.add(3*n+2);
        }

    // Distribute downward (-Y) force over x=L face
    const perNode = force / ((ny+1) * (nz+1));
    for (let j = 0; j <= ny; j++)
        for (let k = 0; k <= nz; k++)
            f[3*nid(nx, j, k) + 1] = -perNode;

    return { f, fixed };
}

export function assembleCompression(mesh: Mesh, force: number) {
    const { nx, ny, nz, nNodes } = mesh;
    const f = new Float64Array(nNodes * 3);
    const fixed = new Set<number>();
    const nid = (i: number, j: number, k: number) =>
        i + j*(nx+1) + k*(nx+1)*(ny+1);

    for (let j = 0; j <= ny; j++)
        for (let k = 0; k <= nz; k++) {
            const n = nid(0, j, k);
            fixed.add(3*n); fixed.add(3*n+1); fixed.add(3*n+2);
        }

    const perNode = force / ((ny+1) * (nz+1));
    for (let j = 0; j <= ny; j++)
        for (let k = 0; k <= nz; k++)
            f[3*nid(nx, j, k)] = -perNode; // -X (compressive)

    return { f, fixed };
}

// ── Matrix-free K·v ───────────────────────────────────────────────────────────
function matvec(
    Ke: Float64Array,
    v: Float64Array,
    mesh: Mesh,
    fixed: Set<number>,
    penalty: number,
): Float64Array {
    const { elements, nElem } = mesh;
    const out = new Float64Array(v.length);
    const ue  = new Float64Array(24);

    for (let e = 0; e < nElem; e++) {
        for (let i = 0; i < 8; i++) {
            const gn = elements[8*e+i];
            ue[3*i  ] = v[3*gn  ];
            ue[3*i+1] = v[3*gn+1];
            ue[3*i+2] = v[3*gn+2];
        }
        for (let r = 0; r < 24; r++) {
            let s = 0;
            for (let c = 0; c < 24; c++) s += Ke[24*r+c] * ue[c];
            const gn = elements[8*e + (r/3|0)];
            out[3*gn + (r%3)] += s;
        }
    }
    for (const d of fixed) out[d] += penalty * v[d];
    return out;
}

// ── Preconditioned CG (Jacobi diagonal preconditioner) ───────────────────────
export function cgSolve(
    Ke: Float64Array,
    f: Float64Array,
    mesh: Mesh,
    fixed: Set<number>,
    maxIter = 2000,
    tol = 1e-9,
): Float64Array {
    const penalty = 1e12;
    const n = f.length;

    // Jacobi preconditioner: diagonal of K̃
    const { elements, nElem } = mesh;
    const diag = new Float64Array(n);
    for (let e = 0; e < nElem; e++)
        for (let i = 0; i < 8; i++) {
            const gn = elements[8*e+i];
            for (let d = 0; d < 3; d++)
                diag[3*gn+d] += Ke[24*(3*i+d) + (3*i+d)];
        }
    for (const d of fixed) diag[d] += penalty;

    const u = new Float64Array(n);
    const r = new Float64Array(f);
    for (const d of fixed) r[d] = 0;

    // z = M⁻¹ r
    const z = r.map((v, i) => diag[i] > 0 ? v / diag[i] : v);
    for (const d of fixed) z[d] = 0;

    const p  = new Float64Array(z);
    let  rz  = dot(r, z);
    const r0 = Math.sqrt(dot(r, r));

    for (let iter = 0; iter < maxIter; iter++) {
        if (r0 < 1e-30 || Math.sqrt(dot(r, r)) / r0 < tol) break;

        const Kp  = matvec(Ke, p, mesh, fixed, penalty);
        const pKp = dot(p, Kp);
        if (Math.abs(pKp) < 1e-30) break;

        const alpha = rz / pKp;
        for (let i = 0; i < n; i++) u[i] += alpha * p[i];
        for (let i = 0; i < n; i++) r[i] -= alpha * Kp[i];
        for (const d of fixed) r[d] = 0;

        // z = M⁻¹ r
        for (let i = 0; i < n; i++) z[i] = diag[i] > 0 ? r[i] / diag[i] : r[i];
        for (const d of fixed) z[d] = 0;

        const rzNew = dot(r, z);
        const beta  = rzNew / rz;
        for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
        rz = rzNew;
    }
    return u;
}

function dot(a: Float64Array, b: Float64Array): number {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
}

// ── Von Mises stress — evaluated at element centroid, averaged to nodes ───────
export function computeNodalStress(mesh: Mesh, u: Float64Array, E: number, nu: number): Float32Array {
    const { nodes: _n, elements, nElem, nNodes, dx, dy, dz } = mesh;
    const c  = E / ((1+nu)*(1-2*nu));
    const c1 = c*(1-nu), c2 = c*nu, c3 = c*(1-2*nu)*0.5;
    const D  = [c1,c2,c2,0,0,0, c2,c1,c2,0,0,0, c2,c2,c1,0,0,0,
                0,0,0,c3,0,0,   0,0,0,0,c3,0,   0,0,0,0,0,c3];

    // Centroid derivatives: dNi/dxi = NC_XI[i]/8, then multiply by 2/dx etc.
    const r2dx = 2/dx, r2dy = 2/dy, r2dz = 2/dz;
    const dNdx = NC_XI.map(v => r2dx * v / 8);
    const dNdy = NC_ETA.map(v => r2dy * v / 8);
    const dNdz = NC_ZETA.map(v => r2dz * v / 8);

    // B at centroid (6×24, row-major) — same for every element on uniform mesh
    const Bc = new Float64Array(144);
    for (let i = 0; i < 8; i++) {
        const col = 3*i;
        Bc[col      ] = dNdx[i];
        Bc[24+col+1 ] = dNdy[i];
        Bc[48+col+2 ] = dNdz[i];
        Bc[72+col   ] = dNdy[i]; Bc[72+col+1 ] = dNdx[i];
        Bc[96+col+1 ] = dNdz[i]; Bc[96+col+2 ] = dNdy[i];
        Bc[120+col  ] = dNdz[i]; Bc[120+col+2] = dNdx[i];
    }

    const nodeSum   = new Float64Array(nNodes);
    const nodeCount = new Uint32Array(nNodes);
    const ue = new Float64Array(24);
    const eps = new Float64Array(6);
    const sig = new Float64Array(6);

    for (let e = 0; e < nElem; e++) {
        for (let i = 0; i < 8; i++) {
            const gn = elements[8*e+i];
            ue[3*i  ] = u[3*gn  ];
            ue[3*i+1] = u[3*gn+1];
            ue[3*i+2] = u[3*gn+2];
        }

        // ε = Bc · ue
        for (let r = 0; r < 6; r++) {
            let s = 0;
            for (let c = 0; c < 24; c++) s += Bc[24*r+c] * ue[c];
            eps[r] = s;
        }

        // σ = D · ε
        for (let r = 0; r < 6; r++) {
            let s = 0;
            for (let c = 0; c < 6; c++) s += D[6*r+c] * eps[c];
            sig[r] = s;
        }

        const sx = sig[0], sy = sig[1], sz = sig[2];
        const txy = sig[3], tyz = sig[4], txz = sig[5];
        const vm = Math.sqrt(
            sx*sx + sy*sy + sz*sz - sx*sy - sy*sz - sx*sz
            + 3*(txy*txy + tyz*tyz + txz*txz),
        );

        for (let i = 0; i < 8; i++) {
            const gn = elements[8*e+i];
            nodeSum[gn]   += vm;
            nodeCount[gn] += 1;
        }
    }

    const out = new Float32Array(nNodes);
    for (let i = 0; i < nNodes; i++)
        out[i] = nodeCount[i] > 0 ? nodeSum[i] / nodeCount[i] : 0;
    return out;
}

// ── Shape & face types ────────────────────────────────────────────────────────
export type FaceId  = 'xMin' | 'xMax' | 'yMin' | 'yMax' | 'zMin' | 'zMax';
export type DirId   = 'x+' | 'x-' | 'y+' | 'y-' | 'z+' | 'z-';
export type ShapeId = 'box' | 'lBracket' | 'tBeam';

// ── Voxel fill predicate for each shape ──────────────────────────────────────
export function getFilledVoxels(
    shape: ShapeId, nx: number, ny: number, _nz: number,
): (ix: number, iy: number, iz: number) => boolean {
    switch (shape) {
        case 'lBracket':
            // bottom half: full width; top half: left-third post
            return (ix, iy) => iy < Math.ceil(ny / 2) || ix < Math.ceil(nx / 3);
        case 'tBeam':
            // top quarter: full width (flange); below: middle-third web
            return (ix, iy) =>
                iy >= Math.floor(ny * 3 / 4) ||
                (ix >= Math.floor(nx / 3) && ix < Math.ceil(nx * 2 / 3));
        default: return () => true;
    }
}

// ── Voxel-based mesh (uniform grid, only filled voxels become elements) ───────
export function createShapeMesh(
    shape: ShapeId,
    nx: number, ny: number, nz: number,
    L: number, H: number, W: number,
): Mesh {
    if (shape === 'box') return createBeamMesh(nx, ny, nz, L, H, W);

    const isFilled = getFilledVoxels(shape, nx, ny, nz);
    const nNodes   = (nx+1) * (ny+1) * (nz+1);
    const dx = L/nx, dy = H/ny, dz = W/nz;
    const nodes = new Float64Array(nNodes * 3);

    let ni = 0;
    for (let k = 0; k <= nz; k++)
        for (let j = 0; j <= ny; j++)
            for (let i = 0; i <= nx; i++) {
                nodes[3*ni  ] = i * dx; nodes[3*ni+1] = j * dy; nodes[3*ni+2] = k * dz; ni++;
            }

    const nid = (i: number, j: number, k: number) =>
        i + j*(nx+1) + k*(nx+1)*(ny+1);

    let nElem = 0;
    for (let k = 0; k < nz; k++)
        for (let j = 0; j < ny; j++)
            for (let i = 0; i < nx; i++)
                if (isFilled(i, j, k)) nElem++;

    const elements = new Uint32Array(nElem * 8);
    let ei = 0;
    for (let k = 0; k < nz; k++)
        for (let j = 0; j < ny; j++)
            for (let i = 0; i < nx; i++) {
                if (!isFilled(i, j, k)) continue;
                elements[8*ei  ] = nid(i,   j,   k  ); elements[8*ei+1] = nid(i+1, j,   k  );
                elements[8*ei+2] = nid(i+1, j+1, k  ); elements[8*ei+3] = nid(i,   j+1, k  );
                elements[8*ei+4] = nid(i,   j,   k+1); elements[8*ei+5] = nid(i+1, j,   k+1);
                elements[8*ei+6] = nid(i+1, j+1, k+1); elements[8*ei+7] = nid(i,   j+1, k+1);
                ei++;
            }

    return { nodes, elements, nx, ny, nz, nNodes, nElem, dx, dy, dz };
}

// ── General BC & force assembly (replaces assembleCantilever/Compression) ─────
export function assembleGeneral(
    mesh: Mesh,
    fixedFace: FaceId, loadFace: FaceId, loadDir: DirId, force: number,
): { f: Float64Array; fixed: Set<number> } {
    const { nx, ny, nz, nNodes, elements, nElem } = mesh;
    const f     = new Float64Array(nNodes * 3);
    const fixed = new Set<number>();

    const active = new Set<number>();
    for (let e = 0; e < nElem; e++)
        for (let i = 0; i < 8; i++) active.add(elements[8*e+i]);

    const nid = (i: number, j: number, k: number) =>
        i + j*(nx+1) + k*(nx+1)*(ny+1);

    function getFaceNodes(face: FaceId): number[] {
        const ns: number[] = [];
        switch (face) {
            case 'xMin': for (let j=0;j<=ny;j++) for (let k=0;k<=nz;k++) ns.push(nid(0,  j,k)); break;
            case 'xMax': for (let j=0;j<=ny;j++) for (let k=0;k<=nz;k++) ns.push(nid(nx, j,k)); break;
            case 'yMin': for (let i=0;i<=nx;i++) for (let k=0;k<=nz;k++) ns.push(nid(i,  0,k)); break;
            case 'yMax': for (let i=0;i<=nx;i++) for (let k=0;k<=nz;k++) ns.push(nid(i, ny,k)); break;
            case 'zMin': for (let i=0;i<=nx;i++) for (let j=0;j<=ny;j++) ns.push(nid(i,  j, 0)); break;
            case 'zMax': for (let i=0;i<=nx;i++) for (let j=0;j<=ny;j++) ns.push(nid(i,  j,nz)); break;
        }
        return ns.filter(n => active.has(n));
    }

    for (const n of getFaceNodes(fixedFace)) {
        fixed.add(3*n); fixed.add(3*n+1); fixed.add(3*n+2);
    }

    const loadNodes = getFaceNodes(loadFace);
    if (loadNodes.length > 0) {
        const dof  = loadDir[0] === 'x' ? 0 : loadDir[0] === 'y' ? 1 : 2;
        const sign = loadDir[1] === '+' ? 1 : -1;
        const perN = force / loadNodes.length * sign;
        for (const n of loadNodes) f[3*n + dof] += perN;
    }
    return { f, fixed };
}
