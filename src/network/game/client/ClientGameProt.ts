export default class ClientGameProt {
    static byId: ClientGameProt[] = [];

    static readonly NO_TIMEOUT = new ClientGameProt(206, 0);

    static readonly IDLE_TIMER = new ClientGameProt(102, 0);
    static readonly EVENT_TRACKING = new ClientGameProt(19, -2);

    static readonly ANTICHEAT_OPLOGIC1 = new ClientGameProt(87, 4);
    static readonly ANTICHEAT_OPLOGIC2 = new ClientGameProt(95, 4);
    static readonly ANTICHEAT_OPLOGIC3 = new ClientGameProt(146, 3);
    static readonly ANTICHEAT_OPLOGIC4 = new ClientGameProt(186, 2);
    static readonly ANTICHEAT_OPLOGIC5 = new ClientGameProt(74, 0);
    static readonly ANTICHEAT_OPLOGIC6 = new ClientGameProt(250, 4);
    static readonly ANTICHEAT_OPLOGIC7 = new ClientGameProt(119, 4);
    static readonly ANTICHEAT_OPLOGIC8 = new ClientGameProt(171, 2);
    static readonly ANTICHEAT_OPLOGIC9 = new ClientGameProt(233, 1);

    static readonly ANTICHEAT_CYCLELOGIC1 = new ClientGameProt(136, 1);
    static readonly ANTICHEAT_CYCLELOGIC2 = new ClientGameProt(223, -1);
    static readonly ANTICHEAT_CYCLELOGIC3 = new ClientGameProt(181, 3);
    static readonly ANTICHEAT_CYCLELOGIC4 = new ClientGameProt(94, 4);
    static readonly ANTICHEAT_CYCLELOGIC5 = new ClientGameProt(63, 0);
    static readonly ANTICHEAT_CYCLELOGIC6 = new ClientGameProt(112, -1);

    static readonly OPOBJ1 = new ClientGameProt(113, 6);
    static readonly OPOBJ2 = new ClientGameProt(238, 6);
    static readonly OPOBJ3 = new ClientGameProt(55, 6);
    static readonly OPOBJ4 = new ClientGameProt(17, 6);
    static readonly OPOBJ5 = new ClientGameProt(247, 6);
    static readonly OPOBJT = new ClientGameProt(122, 8);
    static readonly OPOBJU = new ClientGameProt(143, 12);

    static readonly OPNPC1 = new ClientGameProt(180, 2);
    static readonly OPNPC2 = new ClientGameProt(252, 2);
    static readonly OPNPC3 = new ClientGameProt(196, 2);
    static readonly OPNPC4 = new ClientGameProt(107, 2);
    static readonly OPNPC5 = new ClientGameProt(43, 2);
    static readonly OPNPCT = new ClientGameProt(141, 4);
    static readonly OPNPCU = new ClientGameProt(14, 8);

    static readonly OPLOC1 = new ClientGameProt(1, 6);
    static readonly OPLOC2 = new ClientGameProt(219, 6);
    static readonly OPLOC3 = new ClientGameProt(226, 6);
    static readonly OPLOC4 = new ClientGameProt(204, 6);
    static readonly OPLOC5 = new ClientGameProt(86, 6);
    static readonly OPLOCT = new ClientGameProt(208, 8);
    static readonly OPLOCU = new ClientGameProt(147, 12);

    static readonly OPPLAYER1 = new ClientGameProt(135, 2);
    static readonly OPPLAYER2 = new ClientGameProt(165, 2);
    static readonly OPPLAYER3 = new ClientGameProt(172, 2);
    static readonly OPPLAYER4 = new ClientGameProt(54, 2);
    static readonly OPPLAYERT = new ClientGameProt(52, 4);
    static readonly OPPLAYERU = new ClientGameProt(210, 8);

    static readonly OPHELD1 = new ClientGameProt(104, 6);
    static readonly OPHELD2 = new ClientGameProt(193, 6);
    static readonly OPHELD3 = new ClientGameProt(115, 6);
    static readonly OPHELD4 = new ClientGameProt(194, 6);
    static readonly OPHELD5 = new ClientGameProt(9, 6);
    static readonly OPHELDT = new ClientGameProt(188, 8);
    static readonly OPHELDU = new ClientGameProt(126, 12);

    static readonly INV_BUTTON1 = new ClientGameProt(13, 6);
    static readonly INV_BUTTON2 = new ClientGameProt(58, 6);
    static readonly INV_BUTTON3 = new ClientGameProt(48, 6);
    static readonly INV_BUTTON4 = new ClientGameProt(183, 6);
    static readonly INV_BUTTON5 = new ClientGameProt(242, 6);

    static readonly IF_BUTTON = new ClientGameProt(177, 2);
    static readonly RESUME_PAUSEBUTTON = new ClientGameProt(239, 2);
    static readonly CLOSE_MODAL = new ClientGameProt(245, 0);
    static readonly RESUME_P_COUNTDIALOG = new ClientGameProt(241, 4);
    static readonly TUT_CLICKSIDE = new ClientGameProt(243, 1);

    static readonly MOVE_OPCLICK = new ClientGameProt(216, -1);
    static readonly REPORT_ABUSE = new ClientGameProt(205, 10);
    static readonly MOVE_MINIMAPCLICK = new ClientGameProt(198, -1);
    static readonly INV_BUTTOND = new ClientGameProt(7, 7);
    static readonly IGNORELIST_DEL = new ClientGameProt(4, 8);
    static readonly IGNORELIST_ADD = new ClientGameProt(20, 8);
    static readonly IDK_SAVEDESIGN = new ClientGameProt(150, 13);
    static readonly CHAT_SETMODE = new ClientGameProt(8, 3);
    static readonly MESSAGE_PRIVATE = new ClientGameProt(99, -1);
    static readonly FRIENDLIST_DEL = new ClientGameProt(61, 8);
    static readonly FRIENDLIST_ADD = new ClientGameProt(116, 8);
    static readonly CLIENT_CHEAT = new ClientGameProt(11, -1);
    static readonly MESSAGE_PUBLIC = new ClientGameProt(78, -1);
    static readonly MOVE_GAMECLICK = new ClientGameProt(182, -1);

    constructor(
        readonly id: number,
        readonly length: number
    ) {
        ClientGameProt.byId[id] = this;
    }
}
