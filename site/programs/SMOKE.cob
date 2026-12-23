       IDENTIFICATION DIVISION.
       PROGRAM-ID. SMOKE.
      * Every pixel remembers. SOOT is in WORKING-STORAGE, so it is
      * still there on the next CALL, a frame later. LAST-FRAME is
      * the picture before this one: the smoke moves by looking
      * there a little way off. Move the pointer.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 SOOT                 COMP-1 VALUE 0.
       01 FADE                 COMP-1 VALUE 0.985.
          88 FADE-RANGE        VALUE 0.9 THRU 0.999.
       01 SWIRL                COMP-1 VALUE 2.4.
          88 SWIRL-RANGE       VALUE 0 THRU 8.
       01 RISE                 COMP-1 VALUE 1.5.
          88 RISE-RANGE        VALUE -4 THRU 6.
       LOCAL-STORAGE SECTION.
       01 X                    COMP-1.
       01 Y                    COMP-1.
       01 FROM-X               COMP-1.
       01 FROM-Y               COMP-1.
       01 COL-NO               PIC S9(9) COMP-5.
       01 ROW-NO               PIC S9(9) COMP-5.
       01 PART-X               COMP-1.
       01 PART-Y               COMP-1.
       01 PUFF                 COMP-1.
       01 PUFF-NO              PIC S9(9) COMP-5.
       01 PUFF-X               COMP-1.
       01 PUFF-Y               COMP-1.
       LINKAGE SECTION.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 CLOCK             COMP-1.
          05 POINTER-X         COMP-1.
          05 POINTER-Y         COMP-1.
       01 LAST-FRAME.
          05 LAST-ROW          OCCURS 4096 TIMES.
             10 LAST-DOT       OCCURS 4096 TIMES.
                15 LAST-R      COMP-1.
                15 LAST-G      COMP-1.
                15 LAST-B      COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING FRAME LAST-FRAME PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE X = (2 * PIXEL-X - SCREEN-W) / SCREEN-H
           COMPUTE Y = (2 * PIXEL-Y - SCREEN-H) / SCREEN-H
           PERFORM FIND-WHERE-IT-CAME-FROM
           PERFORM LOOK-THERE
           PERFORM BLOW-SMOKE VARYING PUFF-NO FROM 1 BY 1
                   UNTIL PUFF-NO > 3
      *    Where smoke has been, soot stays for a while.
           COMPUTE SOOT = FUNCTION MAX(SOOT * 0.998,
                          0.10 * (OUT-R + OUT-G + OUT-B))
           COMPUTE OUT-R = FUNCTION MAX(OUT-R, SOOT * 0.32)
           COMPUTE OUT-G = FUNCTION MAX(OUT-G, SOOT * 0.22)
           COMPUTE OUT-B = FUNCTION MAX(OUT-B, SOOT * 0.42)
           GOBACK.

       FIND-WHERE-IT-CAME-FROM.
           COMPUTE FROM-X = PIXEL-X - SWIRL
               * FUNCTION SIN(Y * 5.1 + CLOCK * 0.7)
               - SWIRL * 0.7 * FUNCTION SIN(Y * 11 - X * 4 + CLOCK)
           COMPUTE FROM-Y = PIXEL-Y - RISE - SWIRL
               * FUNCTION SIN(X * 4.3 - CLOCK * 0.6)
               - SWIRL * 0.7 * FUNCTION COS(X * 9 + Y * 5 - CLOCK).

      *    Four dots around the place, each as much as it is near.
       LOOK-THERE.
           COMPUTE COL-NO = FUNCTION INTEGER(FROM-X + 0.5)
           COMPUTE ROW-NO = FUNCTION INTEGER(FROM-Y + 0.5)
           COMPUTE PART-X = FROM-X + 0.5 - COL-NO
           COMPUTE PART-Y = FROM-Y + 0.5 - ROW-NO
           COMPUTE OUT-R = FADE * (
               (LAST-R(ROW-NO, COL-NO) * (1 - PART-X)
               + LAST-R(ROW-NO, COL-NO + 1) * PART-X) * (1 - PART-Y)
               + (LAST-R(ROW-NO + 1, COL-NO) * (1 - PART-X)
               + LAST-R(ROW-NO + 1, COL-NO + 1) * PART-X) * PART-Y)
           COMPUTE OUT-G = FADE * (
               (LAST-G(ROW-NO, COL-NO) * (1 - PART-X)
               + LAST-G(ROW-NO, COL-NO + 1) * PART-X) * (1 - PART-Y)
               + (LAST-G(ROW-NO + 1, COL-NO) * (1 - PART-X)
               + LAST-G(ROW-NO + 1, COL-NO + 1) * PART-X) * PART-Y)
           COMPUTE OUT-B = FADE * (
               (LAST-B(ROW-NO, COL-NO) * (1 - PART-X)
               + LAST-B(ROW-NO, COL-NO + 1) * PART-X) * (1 - PART-Y)
               + (LAST-B(ROW-NO + 1, COL-NO) * (1 - PART-X)
               + LAST-B(ROW-NO + 1, COL-NO + 1) * PART-X) * PART-Y).

       BLOW-SMOKE.
           EVALUATE PUFF-NO
               WHEN 1
                   COMPUTE PUFF-X = POINTER-X * SCREEN-W / SCREEN-H
                   MOVE POINTER-Y TO PUFF-Y
               WHEN 2
                   COMPUTE PUFF-X = -0.9 + 0.5 * FUNCTION SIN(CLOCK)
                   COMPUTE PUFF-Y = 0.3 * FUNCTION COS(CLOCK * 1.7)
               WHEN OTHER
                   COMPUTE PUFF-X = 0.7 * FUNCTION COS(CLOCK * 0.8)
                   COMPUTE PUFF-Y = 0.6 * FUNCTION SIN(CLOCK * 1.3)
           END-EVALUATE
           COMPUTE PUFF = FUNCTION EXP(-260 * ((X - PUFF-X) ** 2
                        + (Y - PUFF-Y) ** 2))
           EVALUATE PUFF-NO
               WHEN 1
                   ADD PUFF TO OUT-R
                   COMPUTE OUT-G = OUT-G + PUFF * 0.75
                   COMPUTE OUT-B = OUT-B + PUFF * 0.3
               WHEN 2
                   COMPUTE OUT-R = OUT-R + PUFF * 0.9
                   COMPUTE OUT-G = OUT-G + PUFF * 0.15
                   COMPUTE OUT-B = OUT-B + PUFF * 0.3
               WHEN OTHER
                   COMPUTE OUT-R = OUT-R + PUFF * 0.1
                   COMPUTE OUT-G = OUT-G + PUFF * 0.45
                   ADD PUFF TO OUT-B
           END-EVALUATE.
