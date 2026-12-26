       IDENTIFICATION DIVISION.
       PROGRAM-ID. ARCS.
      *----------------------------------------------------------------
      * A vertex program for the lanes between projects that use each
      * other: cobfront to the tools built on it, cobgl to the pages it
      * draws, and so on. Each lane is one instance, a ribbon of
      * SEGMENTS quads that arcs up out of the disc between two stars,
      * always turned to face the eye. ROPE lights it.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       78 SEGMENTS             VALUE 28.
       01 ARC-HEIGHT           COMP-1 VALUE 0.24.
          88 ARC-HEIGHT-RANGE  VALUE 0 THRU 1.
       01 ROPE-WIDTH           COMP-1 VALUE 1.
          88 ROPE-WIDTH-RANGE  VALUE 0.2 THRU 4.
       LOCAL-STORAGE SECTION.
       01 N                    PIC S9(9) COMP-5.
       01 SEG                  COMP-1.
       01 CORNER               COMP-1.
       01 STEP                 COMP-1.
       01 SIDE                 COMP-1.
       01 T                    COMP-1.
       01 T2                   COMP-1.
       01 LONG                 COMP-1.
       01 DX                   COMP-1.
       01 DY                   COMP-1.
       01 LEN                  COMP-1.
       01 W                    COMP-1.
       01 AT-X                 COMP-1.
       01 AT-Y                 COMP-1.
       01 AT-Z                 COMP-1.
       01 HERE.
          05 HERE-X            COMP-1.
          05 HERE-Y            COMP-1.
          05 HERE-Z            COMP-1.
       01 SEEN.
          05 SEEN-X            COMP-1.
          05 SEEN-Y            COMP-1.
          05 SEEN-Z            COMP-1.
          05 SEEN-FRONT        COMP-1.
       01 NEXT-SEEN.
          05 NEXT-X            COMP-1.
          05 NEXT-Y            COMP-1.
          05 NEXT-Z            COMP-1.
          05 NEXT-FRONT        COMP-1.
       LINKAGE SECTION.
       COPY EYE.
       01 VERTEX.
          05 VERTEX-NO         PIC S9(9) COMP-5.
          05 INSTANCE-NO       PIC S9(9) COMP-5.
       01 PLACE.
          05 PLACE-X           COMP-1.
          05 PLACE-Y           COMP-1.
       01 STRAND.
          05 STRAND-T          COMP-1.
          05 STRAND-SIDE       COMP-1.
          05 STRAND-HEAT       COMP-1.
          05 STRAND-PHASE      COMP-1.
       01 STRAND-HUE.
          05 SH-R              COMP-1.
          05 SH-G              COMP-1.
          05 SH-B              COMP-1.
          05 SH-A              COMP-1.
       01 LANE-FROM.
          05 LANE-A            OCCURS 64.
             10 LA-X           COMP-1.
             10 LA-Y           COMP-1.
             10 LA-Z           COMP-1.
             10 LA-PHASE       COMP-1.
       01 LANE-TO.
          05 LANE-B            OCCURS 64.
             10 LB-X           COMP-1.
             10 LB-Y           COMP-1.
             10 LB-Z           COMP-1.
             10 LB-ON          COMP-1.
       01 LANE-INK.
          05 LANE-PAINT        OCCURS 64.
             10 LI-R           COMP-1.
             10 LI-G           COMP-1.
             10 LI-B           COMP-1.
             10 LI-HEAT        COMP-1.
       PROCEDURE DIVISION USING EYE VERTEX PLACE STRAND STRAND-HUE.
       MAIN-LINE.
           COMPUTE N = INSTANCE-NO + 1
           MOVE 9 TO PLACE-X
           MOVE 9 TO PLACE-Y
           MOVE 0 TO SH-A
           IF LB-ON(N) <= 0
               GOBACK
           END-IF
      *    Six corners make a quad: two triangles across the ribbon.
           COMPUTE SEG = FUNCTION INTEGER(VERTEX-NO / 6)
           COMPUTE CORNER = FUNCTION MOD(VERTEX-NO, 6)
           EVALUATE CORNER
               WHEN 0 MOVE 0 TO STEP MOVE -1 TO SIDE
               WHEN 1 MOVE 1 TO STEP MOVE -1 TO SIDE
               WHEN 2 MOVE 0 TO STEP MOVE 1 TO SIDE
               WHEN 3 MOVE 0 TO STEP MOVE 1 TO SIDE
               WHEN 4 MOVE 1 TO STEP MOVE -1 TO SIDE
               WHEN OTHER MOVE 1 TO STEP MOVE 1 TO SIDE
           END-EVALUATE
           COMPUTE T = (SEG + STEP) / SEGMENTS
           COMPUTE DX = LB-X(N) - LA-X(N)
           COMPUTE DY = LB-Z(N) - LA-Z(N)
           COMPUTE LONG = FUNCTION SQRT(DX * DX + DY * DY
                        + (LB-Y(N) - LA-Y(N)) ** 2)
           PERFORM POINT-ON-THE-ARC
           CALL "LOOK" USING EYE HERE SEEN
      *    A little further along, to know which way the ribbon runs.
           IF T < 0.99
               COMPUTE T2 = T + 0.01
           ELSE
               COMPUTE T2 = T - 0.01
           END-IF
           MOVE T TO W
           MOVE T2 TO T
           PERFORM POINT-ON-THE-ARC
           CALL "LOOK" USING EYE HERE NEXT-SEEN
           MOVE W TO T
           IF SEEN-FRONT = 0 OR NEXT-FRONT = 0 OR SEEN-Z < 0.8
               GOBACK
           END-IF
           COMPUTE DX = (NEXT-X - SEEN-X) * SCREEN-W
           COMPUTE DY = (NEXT-Y - SEEN-Y) * SCREEN-H
           IF T2 < T
               COMPUTE DX = 0 - DX
               COMPUTE DY = 0 - DY
           END-IF
           COMPUTE LEN = FUNCTION SQRT(DX * DX + DY * DY) + 0.00001
      *    Wider when near, never thinner than a couple of pixels.
           COMPUTE W = FUNCTION MIN(14, FUNCTION MAX(2.2,
                   ROPE-WIDTH * EYE-LENS * SCREEN-H * 0.07 / SEEN-Z))
           COMPUTE PLACE-X = SEEN-X - DY / LEN * SIDE * W * 2 / SCREEN-W
           COMPUTE PLACE-Y = SEEN-Y + DX / LEN * SIDE * W * 2 / SCREEN-H
           MOVE T TO STRAND-T
           MOVE SIDE TO STRAND-SIDE
           MOVE LA-PHASE(N) TO STRAND-PHASE
           MOVE LI-HEAT(N) TO STRAND-HEAT
           MOVE LI-R(N) TO SH-R
           MOVE LI-G(N) TO SH-G
           MOVE LI-B(N) TO SH-B
           COMPUTE SH-A = DAWN * FUNCTION MIN(1, (SEEN-Z - 0.8) / 3)
           GOBACK.

       POINT-ON-THE-ARC.
      *    A curve that leaves one star, rises, and comes down on the
      *    other: from A to B through a point above the middle.
           COMPUTE AT-X = (LA-X(N) + LB-X(N)) / 2
           COMPUTE AT-Z = (LA-Z(N) + LB-Z(N)) / 2
           COMPUTE AT-Y = (LA-Y(N) + LB-Y(N)) / 2 + LONG * ARC-HEIGHT
           COMPUTE HERE-X = (1 - T) ** 2 * LA-X(N)
                          + 2 * T * (1 - T) * AT-X + T * T * LB-X(N)
           COMPUTE HERE-Y = (1 - T) ** 2 * LA-Y(N)
                          + 2 * T * (1 - T) * AT-Y + T * T * LB-Y(N)
           COMPUTE HERE-Z = (1 - T) ** 2 * LA-Z(N)
                          + 2 * T * (1 - T) * AT-Z + T * T * LB-Z(N).
