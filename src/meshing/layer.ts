import * as THREE from 'three';
import { ARC_SEGMENTS, BLOCK_SIZE } from '../shared/constants';
import { BlockType, isSolidBlock } from '../world/block_types';

export type BlockGrid = readonly (readonly BlockType[])[];

/** A full cube placed at a cell's arc position, facing away from the core. */
export interface CubeSpec {
  center: THREE.Vector3;
  angle: number;
  size: number;
  color: THREE.ColorRepresentation;
}

/** Everything a custom builder needs to place an object in its block cell. */
export interface BlockCell {
  column: number;
  row: number;
  type: BlockType;
  radius: number;
  innerRadius: number;
  outerRadius: number;
  startAngle: number;
  endAngle: number;
  bottom: number;
  top: number;
  size: number;
  color: THREE.ColorRepresentation;
}

/** An imported model placed in a block cell with a world-space transform. */
export interface ModelSpec {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  color: THREE.ColorRepresentation;
}

/** Any geometry a custom builder can emit into the merged chunk mesh. */
export type CustomBlockPart = CubeSpec | ModelSpec;

/** Swap this per block type when a real model or billboard replaces the cube. */
export type CustomBlockBuilder = (cell: BlockCell) => CustomBlockPart[];

function isModelSpec(part: CustomBlockPart): part is ModelSpec {
  return 'geometry' in part;
}

export interface LayerStats {
  solidBlocks: number;
  customBlocks: number;
  faces: number;
  vertices: number;
  triangles: number;
}

export interface LayerOptions {
  circumference: number;
  grid: BlockGrid;
  blockSize?: number;
  /** Global column where this mesh starts; defaults to the whole ring. */
  columnOffset?: number;
  /** Number of global columns this mesh covers; defaults to the whole ring. */
  columnSpan?: number;
  customBuilders?: ReadonlyMap<BlockType, CustomBlockBuilder>;
  material?: THREE.Material;
}

interface OpenFaces {
  left: boolean;
  right: boolean;
  bottom: boolean;
  top: boolean;
}

const BLOCK_COLORS: Record<BlockType, number> = {
  [BlockType.AIR]: 0xffffff,
  [BlockType.SOLID]: 0xffffff,
  [BlockType.RAMP_UP_RIGHT]: 0xffffff,
  [BlockType.RAMP_UP_LEFT]: 0xffffff,
  [BlockType.STAIRS_RIGHT]: 0xffffff,
  [BlockType.STAIRS_LEFT]: 0xffffff,
  [BlockType.ONE_WAY_PLATFORM]: 0xff0000,
  [BlockType.HAZARD_SPIKE]: 0xff0000,
  [BlockType.BOUNCE_PAD]: 0xff0000,
  [BlockType.CRUMBLE_PLATFORM]: 0xffffff,
  [BlockType.VINES]: 0xff0000,
  [BlockType.CHEST]: 0xff0000,
  [BlockType.PORTAL_START]: 0xff0000,
  [BlockType.PORTAL_EXIT]: 0xff0000,
  [BlockType.TORCH]: 0xffa35b,
};

const defaultCustomBuilder = (cell: BlockCell): CubeSpec[] => {
  const angle = (cell.startAngle + cell.endAngle) / 2;

  return [
    {
      center: new THREE.Vector3(
        Math.cos(angle) * cell.radius,
        (cell.bottom + cell.top) / 2,
        Math.sin(angle) * cell.radius
      ),
      angle,
      size: cell.size,
      color: cell.color,
    },
  ];
};

class GeometryBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  private readonly stats: LayerStats = {
    solidBlocks: 0,
    customBlocks: 0,
    faces: 0,
    vertices: 0,
    triangles: 0,
  };

  noteSolidBlock(): void {
    this.stats.solidBlocks += 1;
  }

  noteCustomBlock(): void {
    this.stats.customBlocks += 1;
  }

  getStats(): LayerStats {
    return { ...this.stats };
  }

  addWedge(cell: BlockCell, open: OpenFaces): void {
    this.addCurvedSurface(
      cell.outerRadius,
      cell.startAngle,
      cell.endAngle,
      cell.bottom,
      cell.top,
      true,
      cell.color
    );
    this.addCurvedSurface(
      cell.innerRadius,
      cell.startAngle,
      cell.endAngle,
      cell.bottom,
      cell.top,
      false,
      cell.color
    );

    if (open.bottom) {
      this.addHorizontalFace(cell.bottom, cell, false);
    }
    if (open.top) {
      this.addHorizontalFace(cell.top, cell, true);
    }
    if (open.left) {
      this.addSideFace(cell.startAngle, cell, false);
    }
    if (open.right) {
      this.addSideFace(cell.endAngle, cell, true);
    }
  }

  addCube(spec: CubeSpec): void {
    const half = spec.size / 2;
    const radial = new THREE.Vector3(Math.cos(spec.angle), 0, Math.sin(spec.angle));
    const tangent = new THREE.Vector3(-Math.sin(spec.angle), 0, Math.cos(spec.angle));
    const up = new THREE.Vector3(0, 1, 0);
    const at = (along: number, vertical: number, depth: number): THREE.Vector3 =>
      spec.center
        .clone()
        .addScaledVector(tangent, along * half)
        .addScaledVector(up, vertical * half)
        .addScaledVector(radial, depth * half);

    const backLeftBottom = at(-1, -1, -1);
    const backRightBottom = at(1, -1, -1);
    const backRightTop = at(1, 1, -1);
    const backLeftTop = at(-1, 1, -1);
    const frontLeftBottom = at(-1, -1, 1);
    const frontRightBottom = at(1, -1, 1);
    const frontRightTop = at(1, 1, 1);
    const frontLeftTop = at(-1, 1, 1);

    this.addQuad(frontLeftBottom, frontLeftTop, frontRightTop, frontRightBottom, radial, spec.color);
    this.addQuad(backLeftBottom, backRightBottom, backRightTop, backLeftTop, radial.clone().negate(), spec.color);
    this.addQuad(backRightBottom, frontRightBottom, frontRightTop, backRightTop, tangent, spec.color);
    this.addQuad(backLeftBottom, backLeftTop, frontLeftTop, frontLeftBottom, tangent.clone().negate(), spec.color);
    this.addQuad(backLeftTop, backRightTop, frontRightTop, frontLeftTop, up, spec.color);
    this.addQuad(backLeftBottom, frontLeftBottom, frontRightBottom, backRightBottom, up.clone().negate(), spec.color);
  }

  addModel(spec: ModelSpec): void {
    const positions = spec.geometry.getAttribute('position');
    if (!positions) return;

    const normals = spec.geometry.getAttribute('normal');
    const uvs = spec.geometry.getAttribute('uv');
    const index = spec.geometry.getIndex();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(spec.matrix);
    const flipWinding = spec.matrix.determinant() < 0;
    const vertexColor = new THREE.Color(spec.color);
    const point = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const vertexIndices: number[] = [];

    for (let vertex = 0; vertex < positions.count; vertex += 1) {
      point.fromBufferAttribute(positions, vertex).applyMatrix4(spec.matrix);
      if (normals) {
        normal.fromBufferAttribute(normals, vertex).applyMatrix3(normalMatrix).normalize();
      } else {
        normal.set(0, 1, 0);
      }
      vertexIndices.push(
        this.addVertex(
          point,
          normal,
          [uvs?.getX(vertex) ?? 0, uvs?.getY(vertex) ?? 0],
          vertexColor
        )
      );
    }

    const triangleCount = Math.floor((index?.count ?? positions.count) / 3);
    for (let triangle = 0; triangle < triangleCount; triangle += 1) {
      const i0 = index?.getX(triangle * 3) ?? triangle * 3;
      const i1 = index?.getX(triangle * 3 + 1) ?? triangle * 3 + 1;
      const i2 = index?.getX(triangle * 3 + 2) ?? triangle * 3 + 2;

      if (flipWinding) {
        this.addTriangle(vertexIndices[i0]!, vertexIndices[i2]!, vertexIndices[i1]!);
      } else {
        this.addTriangle(vertexIndices[i0]!, vertexIndices[i1]!, vertexIndices[i2]!);
      }
    }
    this.stats.faces += triangleCount;
  }

  toGeometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  private point(radius: number, angle: number, y: number): THREE.Vector3 {
    return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
  }

  private radialNormal(angle: number, inward: boolean): THREE.Vector3 {
    const sign = inward ? -1 : 1;
    return new THREE.Vector3(Math.cos(angle) * sign, 0, Math.sin(angle) * sign);
  }

  private tangentNormal(angle: number, positive: boolean): THREE.Vector3 {
    const sign = positive ? 1 : -1;
    return new THREE.Vector3(-Math.sin(angle) * sign, 0, Math.cos(angle) * sign);
  }

  private addVertex(
    position: THREE.Vector3,
    normal: THREE.Vector3,
    uv: readonly [number, number],
    color: THREE.Color
  ): number {
    const index = this.positions.length / 3;
    this.positions.push(position.x, position.y, position.z);
    this.normals.push(normal.x, normal.y, normal.z);
    this.uvs.push(uv[0], uv[1]);
    this.colors.push(color.r, color.g, color.b);
    this.stats.vertices += 1;
    return index;
  }

  private addTriangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
    this.stats.triangles += 1;
  }

  private addQuad(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    normal: THREE.Vector3,
    colorValue: THREE.ColorRepresentation
  ): void {
    const vertexColor = new THREE.Color(colorValue);
    const i0 = this.addVertex(a, normal, [0, 0], vertexColor);
    const i1 = this.addVertex(b, normal, [0, 1], vertexColor);
    const i2 = this.addVertex(c, normal, [1, 1], vertexColor);
    const i3 = this.addVertex(d, normal, [1, 0], vertexColor);

    this.addTriangle(i0, i1, i2);
    this.addTriangle(i0, i2, i3);
    this.stats.faces += 1;
  }

  private addCurvedSurface(
    radius: number,
    startAngle: number,
    endAngle: number,
    bottom: number,
    top: number,
    faceOutward: boolean,
    colorValue: THREE.ColorRepresentation
  ): void {
    const vertexColor = new THREE.Color(colorValue);

    for (let segment = 0; segment < ARC_SEGMENTS; segment += 1) {
      const angle0 = startAngle + ((endAngle - startAngle) * segment) / ARC_SEGMENTS;
      const angle1 = startAngle + ((endAngle - startAngle) * (segment + 1)) / ARC_SEGMENTS;
      const u0 = segment / ARC_SEGMENTS;
      const u1 = (segment + 1) / ARC_SEGMENTS;

      const p00 = this.point(radius, angle0, bottom);
      const p01 = this.point(radius, angle0, top);
      const p10 = this.point(radius, angle1, bottom);
      const p11 = this.point(radius, angle1, top);
      const n0 = this.radialNormal(angle0, !faceOutward);
      const n1 = this.radialNormal(angle1, !faceOutward);

      let a: number;
      let b: number;
      let c: number;
      let d: number;

      if (faceOutward) {
        a = this.addVertex(p00, n0, [u0, 0], vertexColor);
        b = this.addVertex(p01, n0, [u0, 1], vertexColor);
        c = this.addVertex(p11, n1, [u1, 1], vertexColor);
        d = this.addVertex(p10, n1, [u1, 0], vertexColor);
      } else {
        a = this.addVertex(p00, n0, [u0, 0], vertexColor);
        b = this.addVertex(p10, n1, [u1, 0], vertexColor);
        c = this.addVertex(p11, n1, [u1, 1], vertexColor);
        d = this.addVertex(p01, n0, [u0, 1], vertexColor);
      }

      this.addTriangle(a, b, c);
      this.addTriangle(a, c, d);
    }

    this.stats.faces += 1;
  }

  private addHorizontalFace(y: number, cell: BlockCell, isTop: boolean): void {
    const vertexColor = new THREE.Color(cell.color);
    const normal = new THREE.Vector3(0, isTop ? 1 : -1, 0);
    const i0 = this.point(cell.innerRadius, cell.startAngle, y);
    const i1 = this.point(cell.innerRadius, cell.endAngle, y);
    const o0 = this.point(cell.outerRadius, cell.startAngle, y);
    const o1 = this.point(cell.outerRadius, cell.endAngle, y);

    const [a, b, c, d] = isTop
      ? [
          this.addVertex(i0, normal, [0, 0], vertexColor),
          this.addVertex(i1, normal, [1, 0], vertexColor),
          this.addVertex(o1, normal, [1, 1], vertexColor),
          this.addVertex(o0, normal, [0, 1], vertexColor),
        ]
      : [
          this.addVertex(i0, normal, [0, 0], vertexColor),
          this.addVertex(o0, normal, [0, 1], vertexColor),
          this.addVertex(o1, normal, [1, 1], vertexColor),
          this.addVertex(i1, normal, [1, 0], vertexColor),
        ];

    this.addTriangle(a, b, c);
    this.addTriangle(a, c, d);
    this.stats.faces += 1;
  }

  private addSideFace(angle: number, cell: BlockCell, isRight: boolean): void {
    const vertexColor = new THREE.Color(cell.color);
    const normal = this.tangentNormal(angle, isRight);
    const innerBottom = this.point(cell.innerRadius, angle, cell.bottom);
    const outerBottom = this.point(cell.outerRadius, angle, cell.bottom);
    const outerTop = this.point(cell.outerRadius, angle, cell.top);
    const innerTop = this.point(cell.innerRadius, angle, cell.top);

    const [a, b, c, d] = isRight
      ? [
          this.addVertex(innerBottom, normal, [0, 0], vertexColor),
          this.addVertex(outerBottom, normal, [1, 0], vertexColor),
          this.addVertex(outerTop, normal, [1, 1], vertexColor),
          this.addVertex(innerTop, normal, [0, 1], vertexColor),
        ]
      : [
          this.addVertex(innerBottom, normal, [0, 0], vertexColor),
          this.addVertex(innerTop, normal, [0, 1], vertexColor),
          this.addVertex(outerTop, normal, [1, 1], vertexColor),
          this.addVertex(outerBottom, normal, [1, 0], vertexColor),
        ];

    this.addTriangle(a, b, c);
    this.addTriangle(a, c, d);
    this.stats.faces += 1;
  }
}

/** A cylindrical shell of blocks meshed into one geometry. */
export class Layer {
  readonly mesh: THREE.Mesh;
  readonly columnCount: number;
  readonly effectiveBlockSize: number;
  readonly radius: number;
  readonly innerRadius: number;
  readonly outerRadius: number;
  readonly angularWidth: number;
  readonly columnOffset: number;
  readonly columnSpan: number;

  private grid: BlockGrid;
  private stats: LayerStats;
  private readonly customBuilders: ReadonlyMap<BlockType, CustomBlockBuilder>;
  private readonly ownsMaterial: boolean;

  constructor(options: LayerOptions) {
    const circumference = options.circumference;
    const requestedBlockSize = options.blockSize ?? BLOCK_SIZE;

    if (!Number.isFinite(circumference) || circumference <= 0) {
      throw new Error('Layer circumference must be a positive number.');
    }
    if (!Number.isFinite(requestedBlockSize) || requestedBlockSize <= 0) {
      throw new Error('Layer blockSize must be a positive number.');
    }

    this.columnCount = Math.max(1, Math.round(circumference / requestedBlockSize));
    this.columnOffset = options.columnOffset ?? 0;
    this.columnSpan = options.columnSpan ?? this.columnCount;
    this.effectiveBlockSize = circumference / this.columnCount;
    this.radius = circumference / (2 * Math.PI);
    this.innerRadius = this.radius - this.effectiveBlockSize / 2;
    this.outerRadius = this.radius + this.effectiveBlockSize / 2;
    this.angularWidth = (2 * Math.PI) / this.columnCount;

    if (this.innerRadius <= 0) {
      throw new Error('Layer circumference is too small for the requested block size.');
    }
    if (
      !Number.isInteger(this.columnOffset) ||
      this.columnOffset < 0 ||
      this.columnOffset >= this.columnCount
    ) {
      throw new Error(`Layer columnOffset must be in [0, ${this.columnCount - 1}].`);
    }
    if (
      !Number.isInteger(this.columnSpan) ||
      this.columnSpan <= 0 ||
      this.columnOffset + this.columnSpan > this.columnCount
    ) {
      throw new Error('Layer columnSpan must fit inside the full ring.');
    }

    this.grid = options.grid;
    this.validateGrid(this.grid);
    this.customBuilders = options.customBuilders ?? new Map();

    const material =
      options.material ??
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0,
      });
    this.ownsMaterial = options.material === undefined;

    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.name = 'Layer';
    this.stats = {
      solidBlocks: 0,
      customBlocks: 0,
      faces: 0,
      vertices: 0,
      triangles: 0,
    };
    this.build();
  }

  /** Rebuilds the merged geometry from the current grid and returns the mesh. */
  build(): THREE.Mesh {
    const builder = new GeometryBuilder();

    for (let row = 0; row < this.grid.length; row += 1) {
      for (let localColumn = 0; localColumn < this.columnSpan; localColumn += 1) {
        const column = this.columnOffset + localColumn;
        const type = this.blockAt(column, row);
        if (type === undefined || type === BlockType.AIR) continue;

        const cell = this.cellAt(column, row, type);

        const customBuilder = this.customBuilders.get(type);
        if (customBuilder) {
          for (const part of customBuilder(cell)) {
            if (isModelSpec(part)) {
              builder.addModel(part);
            } else {
              builder.addCube(part);
            }
          }
          builder.noteCustomBlock();
        } else if (isSolidBlock(type)) {
          builder.addWedge(cell, {
            left: !this.isSolidNeighbor(column - 1, row),
            right: !this.isSolidNeighbor(column + 1, row),
            bottom: !this.isSolidNeighbor(column, row - 1),
            top: !this.isSolidNeighbor(column, row + 1),
          });
          builder.noteSolidBlock();
        } else {
          for (const cube of defaultCustomBuilder(cell)) {
            builder.addCube(cube);
          }
          builder.noteCustomBlock();
        }
      }
    }

    const geometry = builder.toGeometry();
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
    this.stats = builder.getStats();
    return this.mesh;
  }

  rebuild(): THREE.Mesh {
    return this.build();
  }

  setGrid(grid: BlockGrid): void {
    this.validateGrid(grid);
    this.grid = grid;
    this.rebuild();
  }

  getStats(): LayerStats {
    return { ...this.stats };
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    if (this.ownsMaterial) {
      const materials = Array.isArray(this.mesh.material) ? this.mesh.material : [this.mesh.material];
      for (const material of materials) material.dispose();
    }
    this.mesh.removeFromParent();
  }

  private validateGrid(grid: BlockGrid): void {
    for (let row = 0; row < grid.length; row += 1) {
      const cells = grid[row];
      if (!cells || cells.length !== this.columnCount) {
        throw new Error(
          `Layer grid row ${row} has ${cells?.length ?? 0} columns; expected ${this.columnCount}.`
        );
      }
    }
  }

  private blockAt(column: number, row: number): BlockType | undefined {
    const cells = this.grid[row];
    if (!cells) return undefined;
    const wrapped = ((column % this.columnCount) + this.columnCount) % this.columnCount;
    return cells[wrapped];
  }

  private isSolidNeighbor(column: number, row: number): boolean {
    const type = this.blockAt(column, row);
    return type !== undefined && isSolidBlock(type);
  }

  private cellAt(column: number, row: number, type: BlockType): BlockCell {
    return {
      column,
      row,
      type,
      radius: this.radius,
      innerRadius: this.innerRadius,
      outerRadius: this.outerRadius,
      startAngle: column * this.angularWidth,
      endAngle: (column + 1) * this.angularWidth,
      bottom: row * this.effectiveBlockSize,
      top: (row + 1) * this.effectiveBlockSize,
      size: this.effectiveBlockSize,
      color: BLOCK_COLORS[type],
    };
  }
}
