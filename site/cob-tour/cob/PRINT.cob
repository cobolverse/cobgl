       IDENTIFICATION DIVISION.
       PROGRAM-ID. PRINT.
      *----------------------------------------------------------------
      * The last program of every frame, CALLed once for every pixel
      * of the screen. It lays the three pictures on each other: SKY
      * behind, PLATE with the stars on it, and HALO's glow over both,
      * widened once more. Then it develops the frame as film would:
      * light that would burn out rolls off softly instead, the
      * corners darken, and a little grain keeps the dark alive.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 EXPOSURE             COMP-1 VALUE 1.15.
          88 EXPOSURE-RANGE    VALUE 0.2 THRU 4.
       01 BLOOM                COMP-1 VALUE 1.1.
          88 BLOOM-RANGE       VALUE 0 THRU 4.
       01 VIGNETTE             COMP-1 VALUE 0.55.
          88 VIGNETTE-RANGE    VALUE 0 THRU 1.5.
       01 GRAIN                COMP-1 VALUE 0.018.
          88 GRAIN-RANGE       VALUE 0 THRU 0.1.
       LOCAL-STORAGE SECTION.
       01 COL-NO               PIC S9(9) COMP-5.
       01 ROW-NO               PIC S9(9) COMP-5.
       01 R                    COMP-1.
       01 G                    COMP-1.
       01 B                    COMP-1.
       01 SX                   COMP-1.
       01 SY                   COMP-1.
       01 FX                   COMP-1.
       01 FY                   COMP-1.
       01 X0                   COMP-1.
       01 Y0                   COMP-1.
       01 PIC-W                COMP-1.
       01 PIC-H                COMP-1.
       01 WT                   COMP-1.
       01 K                    COMP-1.
       01 V                    COMP-1.
       01 N                    COMP-1.
       01 HOP                  COMP-1.
       01 TAKE-R               COMP-1.
       01 TAKE-G               COMP-1.
       01 TAKE-B               COMP-1.
       LINKAGE SECTION.
       COPY EYE.
       01 PLATE.
          05 PLATE-ROW         OCCURS 4096.
             10 PLATE-COL      OCCURS 4096.
                15 PLATE-R     COMP-1.
                15 PLATE-G     COMP-1.
                15 PLATE-B     COMP-1.
       01 SKY.
          05 SKY-ROW           OCCURS 4096.
             10 SKY-COL        OCCURS 4096.
                15 SKY-R       COMP-1.
                15 SKY-G       COMP-1.
                15 SKY-B       COMP-1.
       01 HALO.
          05 HALO-ROW          OCCURS 4096.
             10 HALO-COL       OCCURS 4096.
                15 HALO-R      COMP-1.
                15 HALO-G      COMP-1.
                15 HALO-B      COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING EYE PLATE SKY HALO PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE COL-NO = 1 + FUNCTION MIN(SCREEN-W - 1,
                   FUNCTION INTEGER(PIXEL-X))
           COMPUTE ROW-NO = 1 + FUNCTION MIN(SCREEN-H - 1,
                   FUNCTION INTEGER(PIXEL-Y))
           MOVE PLATE-R(ROW-NO, COL-NO) TO R
           MOVE PLATE-G(ROW-NO, COL-NO) TO G
           MOVE PLATE-B(ROW-NO, COL-NO) TO B
      *    The sky is half size and the halo a quarter: read each
      *    between its pixels, so neither shows its squares.
           MOVE 0.5 TO K
           MOVE 0 TO HOP
           PERFORM READ-THE-SKY
           ADD TAKE-R TO R
           ADD TAKE-G TO G
           ADD TAKE-B TO B
           MOVE 0.25 TO K
           PERFORM READ-THE-HALO
           COMPUTE R = R + TAKE-R * BLOOM
           COMPUTE G = G + TAKE-G * BLOOM
           COMPUTE B = B + TAKE-B * BLOOM
      *    And the halo once more, wider and fainter.
           MOVE 3 TO HOP
           MOVE 0.25 TO K
           PERFORM READ-THE-HALO
           COMPUTE R = R + TAKE-R * BLOOM * 0.7
           COMPUTE G = G + TAKE-G * BLOOM * 0.7
           COMPUTE B = B + TAKE-B * BLOOM * 0.7
           PERFORM DEVELOP
           GOBACK.

       READ-THE-SKY.
           PERFORM WHERE-BETWEEN
           MOVE 0 TO TAKE-R
           MOVE 0 TO TAKE-G
           MOVE 0 TO TAKE-B
           PERFORM VARYING N FROM 0 BY 1 UNTIL N > 3
               PERFORM CORNER-OF-FOUR
               COMPUTE TAKE-R = TAKE-R + SKY-R(ROW-NO, COL-NO) * WT
               COMPUTE TAKE-G = TAKE-G + SKY-G(ROW-NO, COL-NO) * WT
               COMPUTE TAKE-B = TAKE-B + SKY-B(ROW-NO, COL-NO) * WT
           END-PERFORM.

       READ-THE-HALO.
           PERFORM WHERE-BETWEEN
           MOVE 0 TO TAKE-R
           MOVE 0 TO TAKE-G
           MOVE 0 TO TAKE-B
           PERFORM VARYING N FROM 0 BY 1 UNTIL N > 3
               PERFORM CORNER-OF-FOUR
               COMPUTE TAKE-R = TAKE-R + HALO-R(ROW-NO, COL-NO) * WT
               COMPUTE TAKE-G = TAKE-G + HALO-G(ROW-NO, COL-NO) * WT
               COMPUTE TAKE-B = TAKE-B + HALO-B(ROW-NO, COL-NO) * WT
           END-PERFORM.

       WHERE-BETWEEN.
      *    Where this pixel falls on a picture K times the size, and
      *    how far between that picture's pixels. HOP spreads the four
      *    reads out for a wider blur.
           COMPUTE PIC-W = FUNCTION INTEGER(SCREEN-W * K + 0.5)
           COMPUTE PIC-H = FUNCTION INTEGER(SCREEN-H * K + 0.5)
           COMPUTE SX = PIXEL-X * K - 0.5
           COMPUTE SY = PIXEL-Y * K - 0.5
           COMPUTE X0 = FUNCTION INTEGER(SX)
           COMPUTE Y0 = FUNCTION INTEGER(SY)
           COMPUTE FX = SX - X0
           COMPUTE FY = SY - Y0.

       CORNER-OF-FOUR.
           IF HOP > 0
               COMPUTE COL-NO = X0 + 1 + (FUNCTION MOD(N, 2) * 2 - 1)
                              * HOP
               COMPUTE ROW-NO = Y0 + 1 + (FUNCTION INTEGER(N / 2)
                              * 2 - 1) * HOP
               MOVE 0.25 TO WT
           ELSE
               COMPUTE COL-NO = X0 + 1 + FUNCTION MOD(N, 2)
               COMPUTE ROW-NO = Y0 + 1 + FUNCTION INTEGER(N / 2)
               IF FUNCTION MOD(N, 2) = 0
                   COMPUTE WT = 1 - FX
               ELSE
                   MOVE FX TO WT
               END-IF
               IF N < 2
                   COMPUTE WT = WT * (1 - FY)
               ELSE
                   COMPUTE WT = WT * FY
               END-IF
           END-IF
           COMPUTE COL-NO = FUNCTION MAX(1,
                   FUNCTION MIN(PIC-W, COL-NO))
           COMPUTE ROW-NO = FUNCTION MAX(1,
                   FUNCTION MIN(PIC-H, ROW-NO)).

       DEVELOP.
           COMPUTE R = 1 - FUNCTION EXP(-R * EXPOSURE)
           COMPUTE G = 1 - FUNCTION EXP(-G * EXPOSURE)
           COMPUTE B = 1 - FUNCTION EXP(-B * EXPOSURE)
           COMPUTE SX = PIXEL-X / SCREEN-W - 0.5
           COMPUTE SY = PIXEL-Y / SCREEN-H - 0.5
           COMPUTE V = 1 - VIGNETTE * (SX * SX + SY * SY) * 1.6
           COMPUTE N = FUNCTION FRACTION-PART(FUNCTION ABS(FUNCTION SIN(
                   PIXEL-X * 0.1271 + PIXEL-Y * 0.3117
                 + FUNCTION FRACTION-PART(CLOCK * 7.1) * 31.7)
                 * 4375.85)) - 0.5
           COMPUTE OUT-R = FUNCTION MAX(0, R * V + N * GRAIN)
           COMPUTE OUT-G = FUNCTION MAX(0, G * V + N * GRAIN)
           COMPUTE OUT-B = FUNCTION MAX(0, B * V + N * GRAIN * 1.2).
