       IDENTIFICATION DIVISION.
       PROGRAM-ID. DUMP.
      * One number, stored four ways, and the bytes of each. The
      * bytes are read through a REDEFINES, on the GPU.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 PER-SECOND           COMP-1 VALUE 1000.
          88 PER-SECOND-RANGE  VALUE -20000 THRU 20000.
       01 HEX-DIGITS           PIC X(16) VALUE "0123456789ABCDEF".
      * What to show: a title, its first byte, how many there are.
       01 ROW-DATA.
          05 FILLER            PIC X(20) VALUE "PIC S9(9)       0109".
          05 FILLER            PIC X(20) VALUE "PIC S9(9) COMP-31005".
          05 FILLER            PIC X(20) VALUE "PIC S9(9) COMP-51504".
          05 FILLER            PIC X(20) VALUE "COMP-1          1904".
       01 ROW-TABLE            REDEFINES ROW-DATA.
          05 ONE-ROW           OCCURS 4 TIMES.
             10 ROW-TITLE      PIC X(16).
             10 ROW-START      PIC 99.
             10 ROW-COUNT      PIC 99.
       LOCAL-STORAGE SECTION.
       01 SAME-NUMBER.
          05 AS-DISPLAY        PIC S9(9).
          05 AS-PACKED         PIC S9(9) COMP-3.
          05 AS-BINARY         PIC S9(9) COMP-5.
          05 AS-FLOAT          COMP-1.
       01 ITS-BYTES            REDEFINES SAME-NUMBER.
          05 ONE-BYTE          PIC X OCCURS 22 TIMES.
       01 HEX-PAIR             PIC X(2).
       01 ROW-NO               PIC S9(9) COMP-5.
       01 BYTE-NO              PIC S9(9) COMP-5.
       01 BYTE-VALUE           PIC S9(9) COMP-5.
       01 HIGH-HALF            PIC S9(9) COMP-5.
       01 LOW-HALF             PIC S9(9) COMP-5.
       01 CELL-SIZE            COMP-1.
       01 X                    COMP-1.
       01 Y                    COMP-1.
       01 HEAT                 COMP-1.
       01 SPOT.
          05 SPOT-X            COMP-1.
          05 SPOT-Y            COMP-1.
       01 INK                  COMP-1 VALUE 0.
       LINKAGE SECTION.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 CLOCK             COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING FRAME PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE AS-BINARY = CLOCK * PER-SECOND
           MOVE AS-BINARY TO AS-DISPLAY AS-PACKED AS-FLOAT
      *    X counts bytes from the left, Y rows from the top.
           COMPUTE CELL-SIZE = FUNCTION MIN(SCREEN-W / 10,
                                            SCREEN-H / 17.5)
           COMPUTE X = PIXEL-X / CELL-SIZE - 0.6
           COMPUTE Y = ((SCREEN-H - PIXEL-Y) / CELL-SIZE - 1.6) / 1.7
           COMPUTE ROW-NO = FUNCTION INTEGER(Y) + 1
           COMPUTE Y = FUNCTION MOD(Y, 1) * 1.7
           COMPUTE BYTE-NO = FUNCTION INTEGER(X) + 1
           MOVE 0.03 TO OUT-R OUT-G OUT-B
           IF ROW-NO >= 1 AND <= 4 AND X >= 0
               IF Y < 0.45
                   PERFORM SHOW-THE-TITLE
               ELSE
                   IF BYTE-NO <= ROW-COUNT(ROW-NO) AND Y < 1.45
                       PERFORM SHOW-A-BYTE
                   END-IF
               END-IF
           END-IF
           GOBACK.

       SHOW-THE-TITLE.
           COMPUTE SPOT-X = X * 2.9
           COMPUTE SPOT-Y = 1 - Y / 0.35
           CALL "DRAW-TEXT" USING ROW-TITLE(ROW-NO) SPOT INK
           IF INK = 1
               MOVE 1 TO OUT-R OUT-G OUT-B
           END-IF.

       SHOW-A-BYTE.
           COMPUTE BYTE-VALUE = FUNCTION ORD(
               ONE-BYTE(ROW-START(ROW-NO) + BYTE-NO - 1)) - 1
           COMPUTE HIGH-HALF = BYTE-VALUE / 16
           COMPUTE LOW-HALF = FUNCTION MOD(BYTE-VALUE, 16)
           MOVE HEX-DIGITS(HIGH-HALF + 1:1) TO HEX-PAIR(1:1)
           MOVE HEX-DIGITS(LOW-HALF + 1:1) TO HEX-PAIR(2:1)
           COMPUTE X = FUNCTION MOD(X, 1)
           COMPUTE Y = Y - 0.45
           IF X < 0.95 AND Y < 0.95
               COMPUTE HEAT = BYTE-VALUE / 255
               COMPUTE OUT-R = 0.16 + 1.1 * HEAT
               COMPUTE OUT-G = 0.12 + 0.75 * HEAT ** 1.5
               COMPUTE OUT-B = 0.42 - 0.35 * HEAT
               COMPUTE SPOT-X = (X - 0.115) / 0.36
               COMPUTE SPOT-Y = 1 - (Y - 0.28) / 0.42
               CALL "DRAW-TEXT" USING HEX-PAIR SPOT INK
               IF INK = 1
                   IF HEAT > 0.6
                       MOVE 0 TO OUT-R OUT-G OUT-B
                   ELSE
                       MOVE 1 TO OUT-R OUT-G OUT-B
                   END-IF
               END-IF
           END-IF.
