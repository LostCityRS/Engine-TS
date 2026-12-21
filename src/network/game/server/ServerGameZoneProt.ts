import ServerGameProt from '#/network/game/server/ServerGameProt.js';

export default class ServerGameZoneProt extends ServerGameProt {
    // zone protocol
    static readonly LOC_MERGE = new ServerGameZoneProt(188, 14);
    static readonly LOC_ANIM = new ServerGameZoneProt(71, 4);
    static readonly OBJ_DEL = new ServerGameZoneProt(13, 3);
    static readonly OBJ_REVEAL = new ServerGameZoneProt(190, 7);
    static readonly LOC_ADD_CHANGE = new ServerGameZoneProt(119, 4);
    static readonly MAP_PROJANIM = new ServerGameZoneProt(187, 15);
    static readonly LOC_DEL = new ServerGameZoneProt(198, 2);
    static readonly OBJ_COUNT = new ServerGameZoneProt(151, 7);
    static readonly MAP_ANIM = new ServerGameZoneProt(141, 6);
    static readonly OBJ_ADD = new ServerGameZoneProt(94, 5);
}
