import fs from 'fs';

import rsmod, { CollisionFlag, CollisionType, LocAngle, LocLayer } from '#/engine/routefinder/index.js';

import LocType from '#/cache/config/LocType.js';
import NpcType from '#/cache/config/NpcType.js';
import ObjType from '#/cache/config/ObjType.js';
import { CoordGrid } from '#/engine/CoordGrid.js';
import { EntityLifeCycle } from '#/engine/entity/EntityLifeCycle.js';
import Loc from '#/engine/entity/Loc.js';
import Npc from '#/engine/entity/Npc.js';
import Obj from '#/engine/entity/Obj.js';
import World from '#/engine/World.js';
import Zone from '#/engine/zone/Zone.js';
import ZoneGrid from '#/engine/zone/ZoneGrid.js';
import ZoneMap from '#/engine/zone/ZoneMap.js';
import BlobStore from '#/io/BlobStore.js';
import Packet from '#/io/Packet.js';
import Environment from '#/util/Environment.js';
import type { MapChange } from '#tools/pack/core/Packer.js';
import { printDebug, printError, printFatalError, printWarning } from '#/util/Logger.js';

export type RouteCoordinates = { x: number; z: number };

export default class GameMap {
    private static readonly OPEN: number = 0x0;
    private static readonly BLOCK_MAP_SQUARE: number = 0x1;
    private static readonly LINK_BELOW: number = 0x2;
    private static readonly REMOVE_ROOFS: number = 0x4;
    private static readonly VISIBLE_BELOW: number = 0x8;
    private static readonly NOT_LOW_DETAIL: number = 0x10;

    private static readonly Y: number = 4;
    private static readonly X: number = 64;
    private static readonly Z: number = 64;

    private static readonly MAPSQUARE: number = GameMap.X * GameMap.Y * GameMap.Z;

    private readonly members: boolean;
    private readonly zonemap: ZoneMap;
    private readonly multimap: Set<number>;
    private readonly freemap: Set<number>;
    private readonly reloadedLocTypes: Map<string, LocType[]> = new Map();
    private initialLocTypes: LocType[] = [];
    private reportInvalid: (message: string) => void = printFatalError;

    constructor(members: boolean) {
        this.members = members;
        this.zonemap = new ZoneMap();
        this.multimap = new Set();
        this.freemap = new Set();
    }

    init(): void {
        if (!fs.existsSync(`${Environment.build.srcDir}/maps`)) {
            return;
        }

        printDebug('Loading game map');

        if (fs.existsSync(`${Environment.build.srcDir}/maps/multiway.csv`)) {
            this.loadCsvMap(this.multimap, fs.readFileSync(`${Environment.build.srcDir}/maps/multiway.csv`, 'ascii').split(/\r?\n/));
        }

        if (fs.existsSync(`${Environment.build.srcDir}/maps/free2play.csv`)) {
            this.loadCsvMap(this.freemap, fs.readFileSync(`${Environment.build.srcDir}/maps/free2play.csv`, 'ascii').split(/\r?\n/));
        }

        this.initialLocTypes = LocType.configs;

        const store = new BlobStore('data/pack/server/maps', true);
        try {
            for (const key of Array.from(store.keys('m'))) {
                const [mx, mz] = key.substring(1).split('_').map(Number);
                const mapsquareX: number = mx << 6;
                const mapsquareZ: number = mz << 6;

                this.loadNpcs(new Packet(store.get(`n${mx}_${mz}`) ?? new Uint8Array()), mapsquareX, mapsquareZ);
                this.loadObjs(new Packet(store.get(`o${mx}_${mz}`) ?? new Uint8Array()), mapsquareX, mapsquareZ);
                const lands: Int8Array = new Int8Array(GameMap.MAPSQUARE);
                this.loadGround(lands, new Packet(store.get(key)!), mapsquareX, mapsquareZ);
                this.loadLocations(lands, new Packet(store.get(`l${mx}_${mz}`)!), mapsquareX, mapsquareZ);
            }
        } finally {
            store.close();
        }
        this.reportInvalid = printError;

        printDebug(`${World.getTotalNpcs()}/${Environment.runtime.maxNpcs} static NPCs added`);
    }

    isMulti(coord: number): boolean {
        const pos: CoordGrid = CoordGrid.unpackCoord(coord);
        return this.multimap.has(ZoneMap.zoneIndex(pos.x, pos.z, pos.level));
    }

    isFreeToPlay(x: number, z: number): boolean {
        return this.freemap.has(ZoneMap.zoneIndex(x, z, 0)); // level does not matter here.
    }

    getZone(x: number, z: number, level: number): Zone {
        return this.zonemap.zone(x, z, level);
    }

    getZoneIndex(zoneIndex: number): Zone {
        return this.zonemap.zoneByIndex(zoneIndex);
    }

    getZoneGrid(level: number): ZoneGrid {
        return this.zonemap.grid(level);
    }

    getTotalZones(): number {
        return this.zonemap.zoneCount();
    }

    getTotalLocs(): number {
        return this.zonemap.locCount();
    }

    getTotalObjs(): number {
        return this.zonemap.objCount();
    }

    applyMapChange(xz: string, change: MapChange): void {
        const [mx, mz] = xz.split('_').map(Number);
        const mapsquareX: number = mx << 6;
        const mapsquareZ: number = mz << 6;
        const oldTypes: LocType[] = this.reloadedLocTypes.get(xz) ?? this.initialLocTypes;

        if (change.m || change.l) {
            for (let level: number = 0; level < GameMap.Y; level++) {
                for (let x: number = 0; x < GameMap.X; x += 8) {
                    for (let z: number = 0; z < GameMap.Z; z += 8) {
                        const zone: Zone = this.getZone(mapsquareX + x, mapsquareZ + z, level);
                        for (const loc of zone.getStaticLocs()) {
                            const type: LocType | undefined = oldTypes[loc.type] ?? LocType.get(loc.type);
                            if (loc.isActive && type?.blockwalk) {
                                changeLocCollision(loc.shape, loc.angle, type.blockrange, type.length, type.width, type.active, loc.x, loc.z, loc.level, false);
                            }
                            zone.removeStaticLoc(loc);
                        }
                    }
                }
            }

            const [oldLand, newLand] = change.m ?? [null, null];
            const [oldLocs, newLocs] = change.l ?? [null, null];
            if (oldLand) {
                const lands: Int8Array = new Int8Array(GameMap.MAPSQUARE);
                this.loadGround(lands, new Packet(oldLand), mapsquareX, mapsquareZ, false);
                if (oldLocs) {
                    this.loadLocations(lands, new Packet(oldLocs), mapsquareX, mapsquareZ, false, oldTypes);
                }
            }
            this.reloadedLocTypes.set(xz, LocType.configs);
            if (newLand) {
                const lands: Int8Array = new Int8Array(GameMap.MAPSQUARE);
                this.loadGround(lands, new Packet(newLand), mapsquareX, mapsquareZ, true);
                if (newLocs) {
                    this.loadLocations(lands, new Packet(newLocs), mapsquareX, mapsquareZ, true);
                }
            }
        }

        if (change.n) {
            this.diffSpawns(
                change.n,
                false,
                mapsquareX,
                mapsquareZ,
                (level, x, z, id) => {
                    for (const npc of World.npcs) {
                        if (npc.lifecycle === EntityLifeCycle.RESPAWN && npc.baseType === id && npc.startX === x && npc.startZ === z && npc.startLevel === level) {
                            World.removeStaticNpc(npc);
                            return;
                        }
                    }
                },
                (level, x, z, id) => this.spawnNpc(level, x, z, id)
            );
        }

        if (change.o) {
            this.diffSpawns(
                change.o,
                true,
                mapsquareX,
                mapsquareZ,
                (level, x, z, id, count) => {
                    const zone: Zone = this.getZone(x, z, level);
                    const obj: Obj | null = zone.getStaticObj(x, z, id, count);
                    if (obj) {
                        zone.removeStaticObj(obj);
                        World.trackZone(zone);
                    }
                },
                (level, x, z, id, count) => {
                    const obj: Obj | null = this.spawnObj(level, x, z, id, count);
                    if (obj) {
                        const zone: Zone = this.getZone(x, z, level);
                        zone.revealStaticObj(obj);
                        World.trackZone(zone);
                    }
                }
            );
        }
    }

    private diffSpawns(
        [oldData, newData]: [Uint8Array | null, Uint8Array | null],
        counts: boolean,
        mapsquareX: number,
        mapsquareZ: number,
        remove: (level: number, x: number, z: number, id: number, count: number) => void,
        add: (level: number, x: number, z: number, id: number, count: number) => void
    ): void {
        const read = (data: Uint8Array | null): Map<string, number> => {
            const spawns: Map<string, number> = new Map();
            const packet: Packet = new Packet(data ?? new Uint8Array());
            while (packet.available > 0) {
                const coord: number = packet.g2();
                const total: number = packet.g1();
                for (let index: number = 0; index < total; index++) {
                    const key: string = `${coord}:${packet.g2()}:${counts ? packet.g1() : 0}`;
                    spawns.set(key, (spawns.get(key) ?? 0) + 1);
                }
            }
            return spawns;
        };

        const before: Map<string, number> = read(oldData);
        const after: Map<string, number> = read(newData);
        const apply = (from: Map<string, number>, to: Map<string, number>, action: (level: number, x: number, z: number, id: number, count: number) => void) => {
            for (const [key, total] of from) {
                const [coord, id, count] = key.split(':').map(Number);
                const { x, z, level } = this.unpackCoord(coord);
                for (let index: number = to.get(key) ?? 0; index < total; index++) {
                    action(level, mapsquareX + x, mapsquareZ + z, id, count);
                }
            }
        };
        apply(before, after, remove);
        apply(after, before, add);
    }

    private loadNpcs(packet: Packet, mapsquareX: number, mapsquareZ: number): void {
        while (packet.available > 0) {
            const { x, z, level } = this.unpackCoord(packet.g2());
            const count: number = packet.g1();
            for (let index: number = 0; index < count; index++) {
                this.spawnNpc(level, mapsquareX + x, mapsquareZ + z, packet.g2());
            }
        }
    }

    private spawnNpc(level: number, absoluteX: number, absoluteZ: number, id: number): void {
        if (!this.members && !this.isFreeToPlay(absoluteX, absoluteZ)) {
            return;
        }
        const npcType: NpcType = NpcType.get(id);
        if (!npcType) {
            this.reportInvalid(`Invalid npc type ${id} in map m${absoluteX >> 6}_${absoluteZ >> 6}.jm2`);
            return;
        }
        if ((npcType.members && this.members) || !npcType.members) {
            const size: number = npcType.size;
            const npc: Npc = new Npc(level, absoluteX, absoluteZ, size, size, EntityLifeCycle.RESPAWN, World.getNextNid(), npcType.id, npcType.blockwalk);
            World.addNpc(npc, -1);
        }
    }

    private loadObjs(packet: Packet, mapsquareX: number, mapsquareZ: number): void {
        while (packet.available > 0) {
            const { x, z, level } = this.unpackCoord(packet.g2());
            const count: number = packet.g1();
            for (let index: number = 0; index < count; index++) {
                const id: number = packet.g2();
                this.spawnObj(level, mapsquareX + x, mapsquareZ + z, id, packet.g1());
            }
        }
    }

    private spawnObj(level: number, absoluteX: number, absoluteZ: number, id: number, count: number): Obj | null {
        if (!this.members && !this.isFreeToPlay(absoluteX, absoluteZ)) {
            return null;
        }
        const objType: ObjType = ObjType.get(id);
        if (!objType) {
            this.reportInvalid(`Invalid obj type ${id} in map m${absoluteX >> 6}_${absoluteZ >> 6}.jm2`);
            return null;
        }
        if ((objType.members && this.members) || !objType.members) {
            const obj: Obj = new Obj(level, absoluteX, absoluteZ, EntityLifeCycle.RESPAWN, objType.id, count);
            this.getZone(obj.x, obj.z, obj.level).addStaticObj(obj);
            return obj;
        }
        return null;
    }

    private loadGround(lands: Int8Array, packet: Packet, mapsquareX: number, mapsquareZ: number, add: boolean = true): void {
        for (let level: number = 0; level < GameMap.Y; level++) {
            for (let x: number = 0; x < GameMap.X; x++) {
                for (let z: number = 0; z < GameMap.Z; z++) {
                    while (true) {
                        const opcode: number = packet.g1();
                        if (opcode === 0) {
                            break;
                        } else if (opcode === 1) {
                            packet.pos++;
                            break;
                        }

                        if (opcode <= 49) {
                            packet.pos++;
                        } else if (opcode <= 81) {
                            lands[this.packCoord(x, z, level)] = opcode - 49;
                        }
                    }
                }
            }
        }
        for (let level: number = 0; level < GameMap.Y; level++) {
            for (let x: number = 0; x < GameMap.X; x++) {
                const absoluteX: number = x + mapsquareX;

                for (let z: number = 0; z < GameMap.Z; z++) {
                    const absoluteZ: number = z + mapsquareZ;

                    if (!this.members && !this.isFreeToPlay(absoluteX, absoluteZ) && !this.bordersFreeToPlay(absoluteX, absoluteZ)) {
                        continue;
                    }

                    if (add && x % 7 === 0 && z % 7 === 0) {
                        // allocate per zone
                        rsmod.allocateIfAbsent(absoluteX, absoluteZ, level);
                    }

                    const land: number = lands[this.packCoord(x, z, level)];

                    if ((land & GameMap.REMOVE_ROOFS) !== GameMap.OPEN) {
                        changeRoofCollision(absoluteX, absoluteZ, level, add);
                    }

                    if ((land & GameMap.BLOCK_MAP_SQUARE) !== GameMap.BLOCK_MAP_SQUARE) {
                        continue;
                    }

                    const bridged: boolean = (level === 1 ? land & GameMap.LINK_BELOW : lands[this.packCoord(x, z, 1)] & GameMap.LINK_BELOW) === GameMap.LINK_BELOW;
                    const actualLevel: number = bridged ? level - 1 : level;
                    if (actualLevel < 0) {
                        continue;
                    }

                    changeLandCollision(absoluteX, absoluteZ, actualLevel, add);
                }
            }
        }
    }

    private loadLocations(lands: Int8Array, packet: Packet, mapsquareX: number, mapsquareZ: number, add: boolean = true, types: LocType[] = LocType.configs): void {
        let locId: number = -1;
        let locIdOffset: number = packet.gsmarts();
        while (locIdOffset !== 0) {
            locId += locIdOffset;

            let coord: number = 0;
            let coordOffset: number = packet.gsmarts();

            while (coordOffset !== 0) {
                const { x, z, level } = this.unpackCoord((coord += coordOffset - 1));

                const info: number = packet.g1();
                coordOffset = packet.gsmarts();

                const absoluteX: number = x + mapsquareX;
                const absoluteZ: number = z + mapsquareZ;

                if (!this.members && !this.isFreeToPlay(absoluteX, absoluteZ) && !this.bordersFreeToPlay(absoluteX, absoluteZ)) {
                    continue;
                }

                const bridged: boolean = (level === 1 ? lands[coord] & GameMap.LINK_BELOW : lands[this.packCoord(x, z, 1)] & GameMap.LINK_BELOW) === GameMap.LINK_BELOW;
                const actualLevel: number = bridged ? level - 1 : level;
                if (actualLevel < 0) {
                    continue;
                }

                const type: LocType = types[locId];
                if (!type) {
                    this.reportInvalid(`Invalid loc type ${locId} in map m${mapsquareX >> 6}_${mapsquareZ >> 6}.jm2`);
                    continue;
                }

                const width: number = type.width;
                const length: number = type.length;
                const shape: number = info >> 2;
                const angle: number = info & 0x3;

                if (type.blockwalk && (add || !type.active)) {
                    changeLocCollision(shape, angle, type.blockrange, length, width, type.active, absoluteX, absoluteZ, actualLevel, add);
                }

                if (add && type.active) {
                    this.getZone(absoluteX, absoluteZ, actualLevel).addStaticLoc(new Loc(actualLevel, absoluteX, absoluteZ, width, length, EntityLifeCycle.RESPAWN, locId, shape, angle));
                }
            }
            locIdOffset = packet.gsmarts();
        }
    }

    private loadCsvMap(map: Set<number>, csv: string[]): void {
        // easiest solution for the time being
        for (let index: number = 0; index < csv.length; index++) {
            const line: string = csv[index];
            if (line.startsWith('//') || !line.length) {
                continue;
            }
            const [y, mx, mz, lx, lz] = line.split('_').map(Number);
            if (lx % 8 !== 0 || lz % 8 !== 0) {
                printWarning('CSV map line is not aligned to a zone: ' + line);
            }
            map.add(ZoneMap.zoneIndex((mx << 6) + lx, (mz << 6) + lz, y));
        }
    }

    private packCoord(x: number, z: number, level: number): number {
        return (z & 0x3f) | ((x & 0x3f) << 6) | ((level & 0x3) << 12);
    }

    private unpackCoord(packed: number): CoordGrid {
        const z: number = packed & 0x3f;
        const x: number = (packed >> 6) & 0x3f;
        const level: number = (packed >> 12) & 0x3;
        return { x, z, level };
    }

    private bordersFreeToPlay(x: number, z: number): boolean {
        return this.isFreeToPlay(x + 1, z) || this.isFreeToPlay(x - 1, z) || this.isFreeToPlay(x, z + 1) || this.isFreeToPlay(x, z - 1);
    }
}

// ---- rsmod wasm exports.

/**
 * Change collision at a specified Position for lands/floors.
 * @param x The x pos.
 * @param z The z pos.
 * @param level The level pos.
 * @param add True if adding this collision. False if removing.
 */
export function changeLandCollision(x: number, z: number, level: number, add: boolean): void {
    rsmod.changeFloor(x, z, level, add);
}

/**
 * Change collision at a specified Position for locs.
 * @param shape The shape of the loc to change.
 * @param angle The angle of the loc to change.
 * @param blockrange If this loc blocks range.
 * @param length The length of this loc.
 * @param width The width of this loc.
 * @param active If this loc is active.
 * @param x The x pos.
 * @param z The z pos.
 * @param level The level pos.
 * @param add True if adding this collision. False if removing.
 */
export function changeLocCollision(shape: number, angle: number, blockrange: boolean, length: number, width: number, active: number, x: number, z: number, level: number, add: boolean): void {
    const locLayer: LocLayer = rsmod.locShapeLayer(shape);
    if (locLayer === LocLayer.WALL) {
        rsmod.changeWall(x, z, level, angle, shape, blockrange, add);
    } else if (locLayer === LocLayer.GROUND) {
        if (angle === LocAngle.NORTH || angle === LocAngle.SOUTH) {
            rsmod.changeLoc(x, z, level, length, width, blockrange, add);
        } else {
            rsmod.changeLoc(x, z, level, width, length, blockrange, add);
        }
    } else if (locLayer === LocLayer.GROUND_DECOR) {
        if (active === 1) {
            rsmod.changeFloor(x, z, level, add);
        }
    }
}
export function findNaivePath(level: number, srcX: number, srcZ: number, destX: number, destZ: number, srcWidth: number, srcHeight: number, destWidth: number, destHeight: number, extraFlag: number, collision: CollisionType): Uint32Array {
    return rsmod.findNaivePath(level, srcX, srcZ, destX, destZ, srcWidth, srcHeight, destWidth, destHeight, extraFlag, collision);
}

/**
 * Change collision at a specified Position for npcs.
 * @param size The size square of this npc. (1x1, 2x2, etc).
 * @param x The x pos.
 * @param z The z pos.
 * @param level The level pos.
 * @param add True if adding this collision. False if removing.
 */
export function changeNpcCollision(size: number, x: number, z: number, level: number, add: boolean): void {
    rsmod.changeNpc(x, z, level, size, add);
}

/**
 * Change collision at a specified Position for players.
 * @param size The size square of this npc. (1x1, 2x2, etc).
 * @param x The x pos.
 * @param z The z pos.
 * @param level The level pos.
 * @param add True if adding this collision. False if removing.
 */
export function changeBlockCollision(size: number, x: number, z: number, level: number, add: boolean): void {
    rsmod.changeBlock(x, z, level, size, add);
}

/**
 * Change player-occupancy collision at a specified Position.
 * @param size The size square of this entity. (1x1, 2x2, etc).
 * @param x The x pos.
 * @param z The z pos.
 * @param level The level pos.
 * @param add True if adding this collision. False if removing.
 */
export function changePlayerOccCollision(size: number, x: number, z: number, level: number, add: boolean): void {
    rsmod.changePlayerOcc(x, z, level, size, add);
}

/**
 * Change collision at a specified Position for roofs.
 * @param x The x pos.
 * @param z The z pos.
 * @param level The level pos.
 * @param add True if adding this collision. False if removing.
 */
export function changeRoofCollision(x: number, z: number, level: number, add: boolean): void {
    rsmod.changeRoof(x, z, level, add);
}

export function findPath(level: number, srcX: number, srcZ: number, destX: number, destZ: number): Uint32Array {
    return rsmod.findPath(level, srcX, srcZ, destX, destZ, 1, 1, 1, 0, -1, true, 0, 25, CollisionType.NORMAL);
}

export function findPathToEntity(level: number, srcX: number, srcZ: number, destX: number, destZ: number, srcSize: number, destWidth: number, destHeight: number): Uint32Array {
    return rsmod.findPath(level, srcX, srcZ, destX, destZ, srcSize, destWidth, destHeight, 0, -2, true, 0, 25, CollisionType.NORMAL);
}

export function findPathToLoc(level: number, srcX: number, srcZ: number, destX: number, destZ: number, srcSize: number, destWidth: number, destHeight: number, angle: number, shape: number, blockAccessFlags: number): Uint32Array {
    return rsmod.findPath(level, srcX, srcZ, destX, destZ, srcSize, destWidth, destHeight, angle, shape, true, blockAccessFlags, 25, CollisionType.NORMAL);
}

export function reachedEntity(level: number, srcX: number, srcZ: number, destX: number, destZ: number, destWidth: number, destHeight: number, srcSize: number): boolean {
    return rsmod.reached(level, srcX, srcZ, destX, destZ, destWidth, destHeight, srcSize, 0, -2, 0);
}

export function reachedLoc(level: number, srcX: number, srcZ: number, destX: number, destZ: number, destWidth: number, destHeight: number, srcSize: number, angle: number, shape: number, blockAccessFlags: number): boolean {
    return rsmod.reached(level, srcX, srcZ, destX, destZ, destWidth, destHeight, srcSize, angle, shape, blockAccessFlags);
}

export function reachedObj(level: number, srcX: number, srcZ: number, destX: number, destZ: number, destWidth: number, destHeight: number, srcSize: number): boolean {
    return rsmod.reached(level, srcX, srcZ, destX, destZ, destWidth, destHeight, srcSize, 0, -1, 0);
}

export function canTravel(level: number, x: number, z: number, offsetX: number, offsetZ: number, size: number, extraFlag: number, collision: CollisionType): boolean {
    if (!Environment.node.members && !World.gameMap.isFreeToPlay(x + offsetX, z + offsetZ)) {
        return false;
    }
    return rsmod.canTravel(level, x, z, offsetX, offsetZ, size, extraFlag, collision);
}

export function isMapBlocked(x: number, z: number, level: number): boolean {
    return isFlagged(x, z, level, CollisionFlag.WALK_BLOCKED);
}

export function isIndoors(x: number, z: number, level: number): boolean {
    return isFlagged(x, z, level, CollisionFlag.ROOF);
}

export function isFlagged(x: number, z: number, level: number, masks: number): boolean {
    return rsmod.isFlagged(x, z, level, masks);
}

export function isLineOfWalk(level: number, srcX: number, srcZ: number, destX: number, destZ: number): boolean {
    return rsmod.hasLineOfWalk(level, srcX, srcZ, destX, destZ, 1, 1, 1, 1, 0);
}

export function isLineOfSight(level: number, srcX: number, srcZ: number, destX: number, destZ: number): boolean {
    return rsmod.hasLineOfSight(level, srcX, srcZ, destX, destZ, 1, 1, 1, 1, 0);
}

export function isApproached(level: number, srcX: number, srcZ: number, destX: number, destZ: number, srcWidth: number, srcHeight: number, destWidth: number, destHeight: number): boolean {
    return rsmod.hasLineOfSight(level, srcX, srcZ, destX, destZ, srcWidth, srcHeight, destWidth, destHeight, CollisionFlag.BLOCK_NPC_AND_PLAYERS);
}

export function layerForLocShape(shape: number): LocLayer {
    return rsmod.locShapeLayer(shape);
}

export function isZoneAllocated(level: number, x: number, z: number): boolean {
    return rsmod.isZoneAllocated(x, z, level);
}
