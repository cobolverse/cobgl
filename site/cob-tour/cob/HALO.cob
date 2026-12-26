       IDENTIFICATION DIVISION.
       PROGRAM-ID. HALO.
      *----------------------------------------------------------------
      * CALLed once for every pixel of a quarter-size picture called
      * HALO. It gathers the light around its place on PLATE, the
      * picture the stars, the lanes and the dust were drawn on, and
      * keeps only what is bright: that is the glow PRINT lays over
      * everything, as light spreads in a lens.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 THRESHOLD            COMP-1 VALUE 0.55.
          88 THRESHOLD-RANGE   VALUE 0 THRU 3.
       01 REACH                COMP-1 VALUE 6.
          88 REACH-RANGE       VALUE 1 THRU 16.
       LOCAL-STORAGE SECTION.
       01 CX                   COMP-1.
       01 CY                   COMP-1.
       01 I                    PIC S9(9) COMP-5.
       01 A                    COMP-1.
       01 RR                   COMP-1.
       01 WT                   COMP-1.
       01 SUM-W                COMP-1.
       01 COL-NO               PIC S9(9) COMP-5.
       01 ROW-NO               PIC S9(9) COMP-5.
       01 R                    COMP-1.
       01 G                    COMP-1.
       01 B                    COMP-1.
       01 LIT                  COMP-1.
       01 K                    COMP-1.
       LINKAGE SECTION.
       COPY EYE.
       01 PLATE.
          05 PLATE-ROW         OCCURS 4096.
             10 PLATE-COL      OCCURS 4096.
                15 PLATE-R     COMP-1.
                15 PLATE-G     COMP-1.
                15 PLATE-B     COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING EYE PLATE PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE CX = PIXEL-X * FULL-W / SCREEN-W
           COMPUTE CY = PIXEL-Y * FULL-H / SCREEN-H
           MOVE 0 TO OUT-R
           MOVE 0 TO OUT-G
           MOVE 0 TO OUT-B
           MOVE 0 TO SUM-W
      *    The middle, then two rings of six around it.
           MOVE 0 TO RR
           MOVE 0 TO A
           MOVE 1 TO WT
           PERFORM TAKE-ONE
           PERFORM VARYING I FROM 0 BY 1 UNTIL I > 5
               COMPUTE A = I * 1.0472
               COMPUTE RR = REACH
               MOVE 0.8 TO WT
               PERFORM TAKE-ONE
               COMPUTE A = I * 1.0472 + 0.5236
               COMPUTE RR = REACH * 2.2
               MOVE 0.5 TO WT
               PERFORM TAKE-ONE
           END-PERFORM
           COMPUTE OUT-R = OUT-R / SUM-W
           COMPUTE OUT-G = OUT-G / SUM-W
           COMPUTE OUT-B = OUT-B / SUM-W
           GOBACK.

       TAKE-ONE.
           COMPUTE COL-NO = 1 + FUNCTION MAX(0, FUNCTION MIN(
                   FULL-W - 1, CX + RR * FUNCTION COS(A)))
           COMPUTE ROW-NO = 1 + FUNCTION MAX(0, FUNCTION MIN(
                   FULL-H - 1, CY + RR * FUNCTION SIN(A)))
           MOVE PLATE-R(ROW-NO, COL-NO) TO R
           MOVE PLATE-G(ROW-NO, COL-NO) TO G
           MOVE PLATE-B(ROW-NO, COL-NO) TO B
           COMPUTE LIT = FUNCTION MAX(R, FUNCTION MAX(G, B))
           COMPUTE K = FUNCTION MAX(0, LIT - THRESHOLD)
                     / (LIT + 0.0001) * WT
           COMPUTE OUT-R = OUT-R + R * K
           COMPUTE OUT-G = OUT-G + G * K
           COMPUTE OUT-B = OUT-B + B * K
           COMPUTE SUM-W = SUM-W + WT.
