       IDENTIFICATION DIVISION.
       PROGRAM-ID. FAR.
      *----------------------------------------------------------------
      * A vertex program for the stars that are not the cobolverse:
      * two thousand of them, so far away that they move only when
      * the eye turns. Like DUST, each is worked out from its number.
      * DOT draws them.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 FAR-SHINE            COMP-1 VALUE 1.
          88 FAR-SHINE-RANGE   VALUE 0 THRU 3.
       LOCAL-STORAGE SECTION.
       01 N                    COMP-1.
       01 U1                   COMP-1.
       01 U2                   COMP-1.
       01 U3                   COMP-1.
       01 U4                   COMP-1.
       01 Q                    COMP-1.
       01 K                    COMP-1.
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
           COMPUTE N = VERTEX-NO + 0.5
           COMPUTE U1 = FUNCTION FRACTION-PART(N * 0.7548776662)
           COMPUTE U2 = FUNCTION FRACTION-PART(N * 0.5698402910)
           COMPUTE U3 = FUNCTION FRACTION-PART(FUNCTION ABS(
                   FUNCTION SIN(U1 * 77.7 + U2 * 31.3) * 3758.5))
           COMPUTE U4 = FUNCTION FRACTION-PART(FUNCTION ABS(
                   FUNCTION SIN(U2 * 51.9 + U1 * 13.1) * 2917.3))
      *    A point on a ball round the eye, far beyond everything.
           COMPUTE Q = U1 * 2 - 1
           COMPUTE K = FUNCTION SQRT(1 - Q * Q)
           COMPUTE HERE-X = EYE-X + 900 * K * FUNCTION COS(U2 * 6.28318)
           COMPUTE HERE-Z = EYE-Z + 900 * K * FUNCTION SIN(U2 * 6.28318)
           COMPUTE HERE-Y = EYE-Y + 900 * Q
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
           COMPUTE POINT-SIZE = (1.6 + U3 ** 6 * 3) * SCREEN-H / 700
      *    Few bright ones, many faint ones, and every colour from a
      *    red dwarf to a blue giant.
           COMPUTE TINT-R = 0.75 + 0.25 * U4
           COMPUTE TINT-G = 0.78 + 0.1 * U4
           COMPUTE TINT-B = 1.0 - 0.4 * U4
           COMPUTE TINT-A = FAR-SHINE * DAWN * (0.12 + 0.9 * U3 ** 5)
                          * (0.8 + 0.2 * FUNCTION SIN(CLOCK
                          * (1 + U1 * 3) + U2 * 90))
           GOBACK.
