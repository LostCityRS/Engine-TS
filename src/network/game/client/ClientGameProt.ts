export default class ClientGameProt {
    static byId: ClientGameProt[] = [];

    static readonly NO_TIMEOUT = new ClientGameProt(107, 0);

    static readonly IDLE_TIMER = new ClientGameProt(146, 0);
    static readonly EVENT_TRACKING = new ClientGameProt(217, -2);

    static readonly ANTICHEAT_OPLOGIC1 = new ClientGameProt(47, 4);
    static readonly ANTICHEAT_OPLOGIC2 = new ClientGameProt(218, 4);
    static readonly ANTICHEAT_OPLOGIC3 = new ClientGameProt(37, 3);
    static readonly ANTICHEAT_OPLOGIC4 = new ClientGameProt(34, 2);
    static readonly ANTICHEAT_OPLOGIC5 = new ClientGameProt(7, 0);
    static readonly ANTICHEAT_OPLOGIC6 = new ClientGameProt(177, 4);
    static readonly ANTICHEAT_OPLOGIC7 = new ClientGameProt(50, 4);
    static readonly ANTICHEAT_OPLOGIC8 = new ClientGameProt(100, 2);
    static readonly ANTICHEAT_OPLOGIC9 = new ClientGameProt(169, 1);

    static readonly ANTICHEAT_CYCLELOGIC1 = new ClientGameProt(46, 1);
    static readonly ANTICHEAT_CYCLELOGIC2 = new ClientGameProt(148, -1);
    static readonly ANTICHEAT_CYCLELOGIC3 = new ClientGameProt(144, 3);
    static readonly ANTICHEAT_CYCLELOGIC4 = new ClientGameProt(41, 4);
    static readonly ANTICHEAT_CYCLELOGIC5 = new ClientGameProt(232, 0);
    static readonly ANTICHEAT_CYCLELOGIC6 = new ClientGameProt(215, -1);

    static readonly OPOBJ1 = new ClientGameProt(231, 6);
    static readonly OPOBJ2 = new ClientGameProt(110, 6);
    static readonly OPOBJ3 = new ClientGameProt(27, 6);
    static readonly OPOBJ4 = new ClientGameProt(17, 6);
    static readonly OPOBJ5 = new ClientGameProt(225, 6);
    static readonly OPOBJT = new ClientGameProt(25, 8);
    static readonly OPOBJU = new ClientGameProt(111, 12);

    static readonly OPNPC1 = new ClientGameProt(222, 2);
    static readonly OPNPC2 = new ClientGameProt(84, 2);
    static readonly OPNPC3 = new ClientGameProt(132, 2);
    static readonly OPNPC4 = new ClientGameProt(229, 2);
    static readonly OPNPC5 = new ClientGameProt(102, 2);
    static readonly OPNPCT = new ClientGameProt(101, 4);
    static readonly OPNPCU = new ClientGameProt(52, 8);

    static readonly OPLOC1 = new ClientGameProt(238, 6);
    static readonly OPLOC2 = new ClientGameProt(38, 6);
    static readonly OPLOC3 = new ClientGameProt(19, 6);
    static readonly OPLOC4 = new ClientGameProt(55, 6);
    static readonly OPLOC5 = new ClientGameProt(243, 6);
    static readonly OPLOCT = new ClientGameProt(182, 8);
    static readonly OPLOCU = new ClientGameProt(106, 12);

    static readonly OPPLAYER1 = new ClientGameProt(211, 2);
    static readonly OPPLAYER2 = new ClientGameProt(219, 2);
    static readonly OPPLAYER3 = new ClientGameProt(64, 2);
    static readonly OPPLAYER4 = new ClientGameProt(43, 2);
    static readonly OPPLAYERT = new ClientGameProt(73, 4);
    static readonly OPPLAYERU = new ClientGameProt(48, 8);

    static readonly OPHELD1 = new ClientGameProt(228, 6);
    static readonly OPHELD2 = new ClientGameProt(166, 6);
    static readonly OPHELD3 = new ClientGameProt(221, 6);
    static readonly OPHELD4 = new ClientGameProt(6, 6);
    static readonly OPHELD5 = new ClientGameProt(133, 6);
    static readonly OPHELDT = new ClientGameProt(143, 8);
    static readonly OPHELDU = new ClientGameProt(58, 12);

    static readonly INV_BUTTON1 = new ClientGameProt(153, 6);
    static readonly INV_BUTTON2 = new ClientGameProt(193, 6);
    static readonly INV_BUTTON3 = new ClientGameProt(158, 6);
    static readonly INV_BUTTON4 = new ClientGameProt(204, 6);
    static readonly INV_BUTTON5 = new ClientGameProt(212, 6);

    static readonly IF_BUTTON = new ClientGameProt(39, 2);
    static readonly RESUME_PAUSEBUTTON = new ClientGameProt(11, 2);
    static readonly CLOSE_MODAL = new ClientGameProt(187, 0);
    static readonly RESUME_P_COUNTDIALOG = new ClientGameProt(190, 4);
    static readonly TUT_CLICKSIDE = new ClientGameProt(233, 1);

    static readonly MOVE_OPCLICK = new ClientGameProt(167, -1);
    static readonly REPORT_ABUSE = new ClientGameProt(251, 10);
    static readonly MOVE_MINIMAPCLICK = new ClientGameProt(56, -1);
    static readonly INV_BUTTOND = new ClientGameProt(81, 7);
    static readonly IGNORELIST_DEL = new ClientGameProt(207, 8);
    static readonly IGNORELIST_ADD = new ClientGameProt(203, 8);
    static readonly IDK_SAVEDESIGN = new ClientGameProt(8, 13);
    static readonly CHAT_SETMODE = new ClientGameProt(98, 3);
    static readonly MESSAGE_PRIVATE = new ClientGameProt(170, -1);
    static readonly FRIENDLIST_DEL = new ClientGameProt(69, 8);
    static readonly FRIENDLIST_ADD = new ClientGameProt(9, 8);
    static readonly CLIENT_CHEAT = new ClientGameProt(76, -1);
    static readonly MESSAGE_PUBLIC = new ClientGameProt(171, -1);
    static readonly MOVE_GAMECLICK = new ClientGameProt(63, -1);

    constructor(
        readonly id: number,
        readonly length: number
    ) {
        ClientGameProt.byId[id] = this;
    }
}
