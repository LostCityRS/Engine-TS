import { CollisionFlag, LocAngle, LocShape } from '#/engine/routefinder/flags.js';

export default class CollisionEngine {
    private static readonly ZONE_TILE_COUNT = 64;
    private static readonly MAPSQUARE_ZONE_COUNT = 64;
    private static readonly MAPSQUARE_COUNT = 256 * 256 * 4;

    // a chunk holds the flags of 1024 zones
    private static readonly CHUNK_SHIFT = 16;
    private static readonly CHUNK_SIZE = 1 << CollisionEngine.CHUNK_SHIFT;
    private static readonly CHUNK_MASK = CollisionEngine.CHUNK_SIZE - 1;
    private static readonly UNALLOCATED = 0;

    // Storage only grows with the zones that exist:
    // mapsquareSlots: mapsquare on a level -> start of its 64 zone slots in zoneOffsets
    // zoneOffsets: zone slot -> offset of that zone's 8x8 block of flags
    // chunks: the flags, an offset picks the chunk with its high bits and the block inside it with the rest
    // The first group of zone slots and the first block of flags stay unused so that 0 can mean unallocated.
    private readonly mapsquareSlots = new Int32Array(CollisionEngine.MAPSQUARE_COUNT);
    private zoneOffsets = new Int32Array(CollisionEngine.MAPSQUARE_ZONE_COUNT * 256);
    private readonly chunks: Uint32Array[] = [new Uint32Array(CollisionEngine.CHUNK_SIZE)];
    private nextZoneSlots = CollisionEngine.MAPSQUARE_ZONE_COUNT;
    private nextOffset = CollisionEngine.ZONE_TILE_COUNT;
    private readonly freeOffsets: number[] = [];
    private allocatedZones = 0;

    private static mapsquareIndex(x: number, z: number, y: number): number {
        return ((z >> 6) & 0xff) | (((x >> 6) & 0xff) << 8) | ((y & 0x3) << 16);
    }

    private static zoneInMapsquare(x: number, z: number): number {
        return ((x >> 3) & 0x7) | (((z >> 3) & 0x7) << 3);
    }

    // index of a tile inside the chunk that holds its zone
    private static flagIndex(offset: number, x: number, z: number): number {
        return (offset & CollisionEngine.CHUNK_MASK) + ((x & 0x7) | ((z & 0x7) << 3));
    }

    // a mapsquare without zone slots reads from the unused first group, which is always unallocated
    private zoneOffset(x: number, z: number, y: number): number {
        return this.zoneOffsets[this.mapsquareSlots[CollisionEngine.mapsquareIndex(x, z, y)] + CollisionEngine.zoneInMapsquare(x, z)];
    }

    private allocateZoneIfAbsent(x: number, z: number, y: number): number {
        const mapsquare = CollisionEngine.mapsquareIndex(x, z, y);
        let slots = this.mapsquareSlots[mapsquare];
        if (slots === CollisionEngine.UNALLOCATED) {
            if (this.nextZoneSlots === this.zoneOffsets.length) {
                const grown = new Int32Array(this.zoneOffsets.length * 2);
                grown.set(this.zoneOffsets);
                this.zoneOffsets = grown;
            }
            slots = this.nextZoneSlots;
            this.nextZoneSlots += CollisionEngine.MAPSQUARE_ZONE_COUNT;
            this.mapsquareSlots[mapsquare] = slots;
        }

        const slot = slots + CollisionEngine.zoneInMapsquare(x, z);
        let offset = this.zoneOffsets[slot];
        if (offset === CollisionEngine.UNALLOCATED) {
            const freed = this.freeOffsets.pop();
            if (freed !== undefined) {
                offset = freed;
            } else {
                if (this.nextOffset === this.chunks.length << CollisionEngine.CHUNK_SHIFT) {
                    this.chunks.push(new Uint32Array(CollisionEngine.CHUNK_SIZE));
                }
                offset = this.nextOffset;
                this.nextOffset += CollisionEngine.ZONE_TILE_COUNT;
            }
            this.zoneOffsets[slot] = offset;
            this.allocatedZones++;
        }
        return offset;
    }

    allocateIfAbsent(x: number, z: number, y: number): void {
        this.allocateZoneIfAbsent(x, z, y);
    }

    deallocateIfPresent(x: number, z: number, y: number): void {
        const slot = this.mapsquareSlots[CollisionEngine.mapsquareIndex(x, z, y)] + CollisionEngine.zoneInMapsquare(x, z);
        const offset = this.zoneOffsets[slot];
        if (offset !== CollisionEngine.UNALLOCATED) {
            const start = offset & CollisionEngine.CHUNK_MASK;
            this.chunks[offset >> CollisionEngine.CHUNK_SHIFT].fill(CollisionFlag.OPEN, start, start + CollisionEngine.ZONE_TILE_COUNT);
            this.freeOffsets.push(offset);
            this.zoneOffsets[slot] = CollisionEngine.UNALLOCATED;
            this.allocatedZones--;
        }
    }

    isZoneAllocated(x: number, z: number, y: number): boolean {
        return this.zoneOffset(x, z, y) !== CollisionEngine.UNALLOCATED;
    }

    get(x: number, z: number, y: number): number {
        const offset = this.zoneOffset(x, z, y);
        return offset === CollisionEngine.UNALLOCATED ? CollisionFlag.NULL : this.chunks[offset >> CollisionEngine.CHUNK_SHIFT][CollisionEngine.flagIndex(offset, x, z)];
    }

    isFlagged(x: number, z: number, y: number, masks: number): boolean {
        const offset = this.zoneOffset(x, z, y);
        return offset !== CollisionEngine.UNALLOCATED && (this.chunks[offset >> CollisionEngine.CHUNK_SHIFT][CollisionEngine.flagIndex(offset, x, z)] & masks) !== CollisionFlag.OPEN;
    }

    set(x: number, z: number, y: number, mask: number): void {
        const offset = this.allocateZoneIfAbsent(x, z, y);
        this.chunks[offset >> CollisionEngine.CHUNK_SHIFT][CollisionEngine.flagIndex(offset, x, z)] = mask;
    }

    add(x: number, z: number, y: number, mask: number): void {
        const offset = this.allocateZoneIfAbsent(x, z, y);
        this.chunks[offset >> CollisionEngine.CHUNK_SHIFT][CollisionEngine.flagIndex(offset, x, z)] |= mask;
    }

    remove(x: number, z: number, y: number, mask: number): void {
        const offset = this.allocateZoneIfAbsent(x, z, y);
        this.chunks[offset >> CollisionEngine.CHUNK_SHIFT][CollisionEngine.flagIndex(offset, x, z)] &= ~mask;
    }

    changeFloor(x: number, z: number, y: number, add: boolean): void {
        if (add) {
            this.add(x, z, y, CollisionFlag.FLOOR);
        } else {
            this.remove(x, z, y, CollisionFlag.FLOOR);
        }
    }

    changeRoof(x: number, z: number, y: number, add: boolean): void {
        if (add) {
            this.add(x, z, y, CollisionFlag.ROOF);
        } else {
            this.remove(x, z, y, CollisionFlag.ROOF);
        }
    }

    changeNpc(x: number, z: number, y: number, size: number, add: boolean): void {
        this.changeSquare(x, z, y, size, CollisionFlag.NPC_OCC, add);
    }

    changeBlock(x: number, z: number, y: number, size: number, add: boolean): void {
        this.changeSquare(x, z, y, size, CollisionFlag.BLOCK_NPC_AND_PLAYERS, add);
    }

    changePlayerOcc(x: number, z: number, y: number, size: number, add: boolean): void {
        this.changeSquare(x, z, y, size, CollisionFlag.PLAYER_OCC, add);
    }

    changeLoc(x: number, z: number, y: number, width: number, length: number, blockrange: boolean, add: boolean): void {
        let mask = CollisionFlag.LOC;
        if (blockrange) {
            mask |= CollisionFlag.LOC_PROJ_BLOCKER;
        }

        const area = width * length;
        for (let index = 0; index < area; index++) {
            const dx = x + (index % width);
            const dz = z + ((index / width) | 0);
            if (add) {
                this.add(dx, dz, y, mask);
            } else {
                this.remove(dx, dz, y, mask);
            }
        }
    }

    changeWall(x: number, z: number, y: number, angle: number, shape: number, blockrange: boolean, add: boolean): void {
        if (shape === LocShape.WALL_STRAIGHT) {
            this.changeWallStraight(x, z, y, angle, blockrange, add);
        } else if (shape === LocShape.WALL_DIAGONAL_CORNER || shape === LocShape.WALL_SQUARE_CORNER) {
            this.changeWallCorner(x, z, y, angle, blockrange, add);
        } else if (shape === LocShape.WALL_L) {
            this.changeWallL(x, z, y, angle, blockrange, add);
        }
    }

    zoneCount(): number {
        return this.allocatedZones;
    }

    private changeSquare(x: number, z: number, y: number, size: number, mask: number, add: boolean): void {
        const area = size * size;
        for (let index = 0; index < area; index++) {
            const dx = x + (index % size);
            const dz = z + ((index / size) | 0);
            if (add) {
                this.add(dx, dz, y, mask);
            } else {
                this.remove(dx, dz, y, mask);
            }
        }
    }

    private changeWallStraight(x: number, z: number, y: number, angle: number, blockrange: boolean, add: boolean): void {
        const west = this.wallMask(CollisionFlag.WALL_WEST, CollisionFlag.WALL_WEST_PROJ_BLOCKER, blockrange);
        const east = this.wallMask(CollisionFlag.WALL_EAST, CollisionFlag.WALL_EAST_PROJ_BLOCKER, blockrange);
        const north = this.wallMask(CollisionFlag.WALL_NORTH, CollisionFlag.WALL_NORTH_PROJ_BLOCKER, blockrange);
        const south = this.wallMask(CollisionFlag.WALL_SOUTH, CollisionFlag.WALL_SOUTH_PROJ_BLOCKER, blockrange);

        if (angle === LocAngle.WEST) {
            this.applyWallPair(x, z, y, west, x - 1, z, y, east, add);
        } else if (angle === LocAngle.NORTH) {
            this.applyWallPair(x, z, y, north, x, z + 1, y, south, add);
        } else if (angle === LocAngle.EAST) {
            this.applyWallPair(x, z, y, east, x + 1, z, y, west, add);
        } else if (angle === LocAngle.SOUTH) {
            this.applyWallPair(x, z, y, south, x, z - 1, y, north, add);
        }

        if (blockrange) {
            this.changeWallStraight(x, z, y, angle, false, add);
        }
    }

    private changeWallCorner(x: number, z: number, y: number, angle: number, blockrange: boolean, add: boolean): void {
        const northWest = this.wallMask(CollisionFlag.WALL_NORTH_WEST, CollisionFlag.WALL_NORTH_WEST_PROJ_BLOCKER, blockrange);
        const southEast = this.wallMask(CollisionFlag.WALL_SOUTH_EAST, CollisionFlag.WALL_SOUTH_EAST_PROJ_BLOCKER, blockrange);
        const northEast = this.wallMask(CollisionFlag.WALL_NORTH_EAST, CollisionFlag.WALL_NORTH_EAST_PROJ_BLOCKER, blockrange);
        const southWest = this.wallMask(CollisionFlag.WALL_SOUTH_WEST, CollisionFlag.WALL_SOUTH_WEST_PROJ_BLOCKER, blockrange);

        if (angle === LocAngle.WEST) {
            this.applyWallPair(x, z, y, northWest, x - 1, z + 1, y, southEast, add);
        } else if (angle === LocAngle.NORTH) {
            this.applyWallPair(x, z, y, northEast, x + 1, z + 1, y, southWest, add);
        } else if (angle === LocAngle.EAST) {
            this.applyWallPair(x, z, y, southEast, x + 1, z - 1, y, northWest, add);
        } else if (angle === LocAngle.SOUTH) {
            this.applyWallPair(x, z, y, southWest, x - 1, z - 1, y, northEast, add);
        }

        if (blockrange) {
            this.changeWallCorner(x, z, y, angle, false, add);
        }
    }

    private changeWallL(x: number, z: number, y: number, angle: number, blockrange: boolean, add: boolean): void {
        const west = this.wallMask(CollisionFlag.WALL_WEST, CollisionFlag.WALL_WEST_PROJ_BLOCKER, blockrange);
        const east = this.wallMask(CollisionFlag.WALL_EAST, CollisionFlag.WALL_EAST_PROJ_BLOCKER, blockrange);
        const north = this.wallMask(CollisionFlag.WALL_NORTH, CollisionFlag.WALL_NORTH_PROJ_BLOCKER, blockrange);
        const south = this.wallMask(CollisionFlag.WALL_SOUTH, CollisionFlag.WALL_SOUTH_PROJ_BLOCKER, blockrange);

        if (angle === LocAngle.WEST) {
            this.applyWallSingle(x, z, y, north | west, add);
            this.applyWallSingle(x - 1, z, y, east, add);
            this.applyWallSingle(x, z + 1, y, south, add);
        } else if (angle === LocAngle.NORTH) {
            this.applyWallSingle(x, z, y, north | east, add);
            this.applyWallSingle(x, z + 1, y, south, add);
            this.applyWallSingle(x + 1, z, y, west, add);
        } else if (angle === LocAngle.EAST) {
            this.applyWallSingle(x, z, y, south | east, add);
            this.applyWallSingle(x + 1, z, y, west, add);
            this.applyWallSingle(x, z - 1, y, north, add);
        } else if (angle === LocAngle.SOUTH) {
            this.applyWallSingle(x, z, y, south | west, add);
            this.applyWallSingle(x, z - 1, y, north, add);
            this.applyWallSingle(x - 1, z, y, east, add);
        }

        if (blockrange) {
            this.changeWallL(x, z, y, angle, false, add);
        }
    }

    private wallMask(normal: number, projectile: number, blockrange: boolean): number {
        if (blockrange) {
            return projectile;
        }
        return normal;
    }

    private applyWallPair(srcX: number, srcZ: number, srcY: number, srcMask: number, dstX: number, dstZ: number, dstY: number, dstMask: number, add: boolean): void {
        this.applyWallSingle(srcX, srcZ, srcY, srcMask, add);
        this.applyWallSingle(dstX, dstZ, dstY, dstMask, add);
    }

    private applyWallSingle(x: number, z: number, y: number, mask: number, add: boolean): void {
        if (add) {
            this.add(x, z, y, mask);
        } else {
            this.remove(x, z, y, mask);
        }
    }
}
