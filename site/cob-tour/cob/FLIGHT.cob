       IDENTIFICATION DIVISION.
       PROGRAM-ID. FLIGHT.
      *----------------------------------------------------------------
      * The flight plan. Run in JavaScript for every frame: given the
      * view of the stop you are leaving (A), the view of the one you
      * are going to (B) and how far along the leg you are (LEG-T,
      * from 0 to 1), it says where the eye is. It eases out and in,
      * climbs on a long leg to see where it is going, banks into its
      * turns and widens the lens while it is fast.
      *
      * The page adds a little of its own afterwards: how far you
      * have dragged the view round (SWING-YAW, SWING-PITCH, ZOOM).
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 CLIMB                COMP-1 VALUE 0.7.
       01 BANK                 COMP-1 VALUE 0.22.
       01 WIDEN                COMP-1 VALUE 0.2.
       LOCAL-STORAGE SECTION.
       01 S                    COMP-1.
       01 ARC                  COMP-1.
       01 REACH                COMP-1.
       01 TURN                 COMP-1.
       01 DIST                 COMP-1.
       01 YAW                  COMP-1.
       01 PITCH                COMP-1.
       01 FX                   COMP-1.
       01 FY                   COMP-1.
       01 FZ                   COMP-1.
       LINKAGE SECTION.
       01 LEG.
          05 A-X               COMP-1.
          05 A-Y               COMP-1.
          05 A-Z               COMP-1.
          05 A-YAW             COMP-1.
          05 A-PITCH           COMP-1.
          05 A-DIST            COMP-1.
          05 B-X               COMP-1.
          05 B-Y               COMP-1.
          05 B-Z               COMP-1.
          05 B-YAW             COMP-1.
          05 B-PITCH           COMP-1.
          05 B-DIST            COMP-1.
          05 LEG-T             COMP-1.
          05 SWING-YAW         COMP-1.
          05 SWING-PITCH       COMP-1.
          05 ZOOM              COMP-1.
          05 BASE-LENS         COMP-1.
       01 VIEW.
          05 V-X               COMP-1.
          05 V-Y               COMP-1.
          05 V-Z               COMP-1.
          05 V-YAW             COMP-1.
          05 V-PITCH           COMP-1.
          05 V-ROLL            COMP-1.
          05 V-LENS            COMP-1.
          05 V-SPEED           COMP-1.
       PROCEDURE DIVISION USING LEG VIEW.
       MAIN-LINE.
           COMPUTE S = FUNCTION MAX(0, FUNCTION MIN(1, LEG-T))
      *    Smootherstep: no jolt as it leaves, none as it lands.
           COMPUTE S = S * S * S * (S * (S * 6 - 15) + 10)
           COMPUTE ARC = FUNCTION SIN(S * 3.14159265)
           COMPUTE REACH = FUNCTION SQRT((B-X - A-X) ** 2
                         + (B-Y - A-Y) ** 2 + (B-Z - A-Z) ** 2)
           COMPUTE REACH = FUNCTION MIN(1.6, REACH / 35)
      *    Turn the short way round.
           COMPUTE TURN = FUNCTION MOD(B-YAW - A-YAW + 3.14159265,
                          6.2831853) - 3.14159265
           COMPUTE YAW = A-YAW + TURN * S + SWING-YAW
           COMPUTE PITCH = A-PITCH + (B-PITCH - A-PITCH) * S
                         - 0.32 * ARC * FUNCTION MIN(1, REACH)
                         + SWING-PITCH
           COMPUTE PITCH = FUNCTION MAX(-1.45, FUNCTION MIN(0.5,
                           PITCH))
           COMPUTE DIST = FUNCTION EXP(FUNCTION LOG(A-DIST)
                        + (FUNCTION LOG(B-DIST)
                        - FUNCTION LOG(A-DIST)) * S)
                        * (1 + CLIMB * ARC * REACH) * ZOOM
           COMPUTE FX = FUNCTION SIN(YAW) * FUNCTION COS(PITCH)
           COMPUTE FY = FUNCTION SIN(PITCH)
           COMPUTE FZ = FUNCTION COS(YAW) * FUNCTION COS(PITCH)
           COMPUTE V-X = A-X + (B-X - A-X) * S - FX * DIST
           COMPUTE V-Y = A-Y + (B-Y - A-Y) * S - FY * DIST
           COMPUTE V-Z = A-Z + (B-Z - A-Z) * S - FZ * DIST
           MOVE YAW TO V-YAW
           MOVE PITCH TO V-PITCH
           COMPUTE V-ROLL = FUNCTION MAX(-0.5, FUNCTION MIN(0.5,
                            TURN)) * BANK * ARC
           COMPUTE V-SPEED = ARC * FUNCTION MIN(1, REACH)
           COMPUTE V-LENS = BASE-LENS * (1 - WIDEN * V-SPEED)
           GOBACK.
