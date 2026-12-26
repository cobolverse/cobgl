       IDENTIFICATION DIVISION.
       PROGRAM-ID. DUST.
      *----------------------------------------------------------------
      * A vertex program: CALLed once for every grain of the galaxy,
      * sixteen thousand of them. A grain is worked out from its number
      * alone, so there is no table of them anywhere: four arms that
      * wind out from a bright middle, and a bulge in the middle. One
      * grain in seven is a puff of gas instead, big and faint, and
      * the puffs together are the glow of the arms. DOT draws them.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
      * Change these while it flies.
       01 ARMS                 COMP-1 VALUE 4.
          88 ARMS-RANGE        VALUE 1 THRU 8.
       01 WINDING              COMP-1 VALUE 2.1.
          88 WINDING-RANGE     VALUE 0 THRU 5.
       01 SPREAD               COMP-1 VALUE 0.62.
          88 SPREAD-RANGE      VALUE 0.05 THRU 2.
       01 GRAIN-SIZE           COMP-1 VALUE 1.
          88 GRAIN-SIZE-RANGE  VALUE 0.2 THRU 4.
       01 SHINE                COMP-1 VALUE 1.
          88 SHINE-RANGE       VALUE 0 THRU 3.
       01 HAZE                 COMP-1 VALUE 1.
          88 HAZE-RANGE        VALUE 0 THRU 4.
       LOCAL-STORAGE SECTION.
       01 N                    COMP-1.
       01 U1                   COMP-1.
       01 U2                   COMP-1.
       01 U3                   COMP-1.
       01 U4                   COMP-1.
       01 R                    COMP-1.
       01 A                    COMP-1.
       01 H                    COMP-1.
       01 K                    COMP-1.
       01 FADE                 COMP-1.
       01 HERE.
          05 HERE-X            COMP-1.
          05 HERE-Y            COMP-1.
          05 HERE-Z            COMP-1.
       01 SEEN.
          05 SEEN-X            COMP-1.
          05 SEEN-Y            COMP-1.
          05 SEEN-Z            COMP-1.
          05 SEEN-FRONT        COMP-1.
       LINKAGE SECTION.
       COPY EYE.
       01 VERTEX.
          05 VERTEX-NO         PIC S9(9) COMP-5.
       01 PLACE.
          05 PLACE-X           COMP-1.
          05 PLACE-Y           COMP-1.
       01 POINT-SIZE           COMP-1.
       01 TINT.
          05 TINT-R            COMP-1.
          05 TINT-G            COMP-1.
          05 TINT-B            COMP-1.
          05 TINT-A            COMP-1.
       PROCEDURE DIVISION USING EYE VERTEX PLACE POINT-SIZE TINT.
       MAIN-LINE.
           PERFORM DEAL-FOUR-NUMBERS
           IF FUNCTION MOD(VERTEX-NO, 5) = 0
               PERFORM IN-THE-BULGE
           ELSE
               PERFORM IN-AN-ARM
           END-IF
           CALL "LOOK" USING EYE HERE SEEN
           MOVE 9 TO PLACE-X
           MOVE 9 TO PLACE-Y
           MOVE 0 TO POINT-SIZE
           MOVE 0 TO TINT-A
           IF SEEN-FRONT = 0
               GOBACK
           END-IF
           MOVE SEEN-X TO PLACE-X
           MOVE SEEN-Y TO PLACE-Y
           IF FUNCTION MOD(VERTEX-NO, 7) = 3
               PERFORM A-PUFF
           ELSE
               PERFORM A-GRAIN
           END-IF
           COMPUTE TINT-A = TINT-A * DAWN
           GOBACK.

       A-GRAIN.
           COMPUTE K = GRAIN-SIZE * (0.55 + U4) * EYE-LENS
                     * SCREEN-H / (SEEN-Z * 70)
           COMPUTE POINT-SIZE = FUNCTION MIN(7, FUNCTION MAX(1.5, K))
      *    A grain smaller than a pixel is fainter, not smaller, but
      *    only so far: far off, the arms are many grains together.
      *    One that is almost in your eye fades out of the way.
           COMPUTE FADE = FUNCTION MIN(1, FUNCTION MAX(0.4, K / 1.5))
                        * FUNCTION MIN(1, FUNCTION MAX(0,
                          (SEEN-Z - 1.5) / 6))
           COMPUTE TINT-A = FADE * SHINE * (0.72 + 0.28
                        * FUNCTION SIN(CLOCK * (0.7 + U2 * 2.3)
                        + U1 * 40)).

       A-PUFF.
           COMPUTE K = (3 + U4 * 5) * EYE-LENS * SCREEN-H / SEEN-Z
           COMPUTE POINT-SIZE = FUNCTION MIN(160, FUNCTION MAX(3, K))
           COMPUTE FADE = FUNCTION MIN(1, FUNCTION MAX(0,
                          (SEEN-Z - 4) / 12))
      *    A puff spread over a big point is fainter in each pixel.
           COMPUTE TINT-A = HAZE * FADE * 0.05
                        * FUNCTION MIN(1, 900 / (K * K + 1)) ** 0.5
           COMPUTE TINT-R = TINT-R * 0.9
           COMPUTE TINT-B = TINT-B * 1.15.

       DEAL-FOUR-NUMBERS.
      *    The same grain gets the same numbers every frame: steps of
      *    the golden ratio and its cousins, stirred once.
           COMPUTE N = VERTEX-NO
           COMPUTE U1 = FUNCTION FRACTION-PART(N * 0.6180339887)
           COMPUTE U2 = FUNCTION FRACTION-PART(N * 0.7548776662)
           COMPUTE U3 = FUNCTION FRACTION-PART(N * 0.5698402910)
           COMPUTE U4 = FUNCTION FRACTION-PART(FUNCTION ABS(
                   FUNCTION SIN(U1 * 91.31 + U2 * 17.73) * 4375.85))
           COMPUTE U2 = FUNCTION FRACTION-PART(U2 + FUNCTION ABS(
                   FUNCTION SIN(U3 * 63.7 + U1 * 9.1) * 127.1)).

       IN-AN-ARM.
           COMPUTE R = 7 + 92 * U1 ** 0.9
           COMPUTE A = FUNCTION MOD(VERTEX-NO, ARMS) * 6.2831853
                     / ARMS + FUNCTION LOG(R / 7) * WINDING
                     + (U2 - 0.5) * SPREAD * (1.25 - R / 140)
           COMPUTE H = (U3 + U4 - 1) * (1.6 + R * 0.03)
           COMPUTE HERE-X = R * FUNCTION COS(A)
           COMPUTE HERE-Z = R * FUNCTION SIN(A)
           COMPUTE HERE-Y = H
           IF U4 > 0.965
      *        A knot where stars are being born.
               MOVE 1.0 TO TINT-R
               MOVE 0.42 TO TINT-G
               MOVE 0.72 TO TINT-B
           ELSE
               COMPUTE K = FUNCTION MIN(1, R / 45)
               COMPUTE TINT-R = 1.0 - 0.45 * K
               COMPUTE TINT-G = 0.78 - 0.05 * K
               COMPUTE TINT-B = 0.55 + 0.45 * K
           END-IF
           COMPUTE K = 0.55 + 0.6 * (1 - U1)
           COMPUTE TINT-R = TINT-R * K
           COMPUTE TINT-G = TINT-G * K
           COMPUTE TINT-B = TINT-B * K.

       IN-THE-BULGE.
           COMPUTE R = 11 * U1 ** 1.7
           COMPUTE A = U2 * 6.2831853
           COMPUTE H = (U3 * 2 - 1) * 0.55
           COMPUTE K = FUNCTION SQRT(1 - H * H)
           COMPUTE HERE-X = R * K * FUNCTION COS(A)
           COMPUTE HERE-Z = R * K * FUNCTION SIN(A)
           COMPUTE HERE-Y = R * H
           MOVE 1.0 TO TINT-R
           MOVE 0.80 TO TINT-G
           MOVE 0.52 TO TINT-B.
