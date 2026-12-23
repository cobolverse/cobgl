       IDENTIFICATION DIVISION.
       PROGRAM-ID. MARQUEE.
      * Text in WORKING-STORAGE, drawn by another COBOL program:
      * DRAW-TEXT comes with cobgl. Change the words.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 MESSAGE-TEXT         PIC X(32) VALUE
          "PIC X, STRAIGHT FROM YOUR GPU. ".
       01 LINES-SHOWN          COMP-1 VALUE 6.
          88 LINES-RANGE       VALUE 2 THRU 24.
       01 SPEED                COMP-1 VALUE 1.2.
          88 SPEED-RANGE       VALUE -8 THRU 8.
       01 BEND                 COMP-1 VALUE 0.35.
          88 BEND-RANGE        VALUE 0 THRU 1.5.
       LOCAL-STORAGE SECTION.
       01 X                    COMP-1.
       01 Y                    COMP-1.
       01 LINE-NO              COMP-1.
       01 HUE                  COMP-1.
       01 SHINE                COMP-1.
       01 SPOT.
          05 SPOT-X            COMP-1.
          05 SPOT-Y            COMP-1.
       01 INK                  COMP-1.
       LINKAGE SECTION.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 CLOCK             COMP-1.
          05 POINTER-X         COMP-1.
          05 POINTER-Y         COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING FRAME PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE X = (PIXEL-X - SCREEN-W / 2) / SCREEN-H * LINES-SHOWN
           COMPUTE Y = PIXEL-Y / SCREEN-H * LINES-SHOWN
      *    Bend the page, then find the line and the place on it.
           COMPUTE Y = Y + BEND * FUNCTION SIN(X * 0.8 + CLOCK)
                     + POINTER-Y * X * 0.06
           COMPUTE SHINE = 0.8 + 0.4 * FUNCTION COS(X * 0.8 + CLOCK)
           COMPUTE LINE-NO = FUNCTION INTEGER(Y)
           COMPUTE SPOT-Y = (Y - LINE-NO - 0.1) / 0.8
           COMPUTE SPOT-X = X * 1.15 + LINE-NO * 5
                          + CLOCK * SPEED
                          * (1 - 2 * FUNCTION MOD(LINE-NO, 2))
           COMPUTE SPOT-X = FUNCTION MOD(SPOT-X,
                            FUNCTION LENGTH(MESSAGE-TEXT))
           CALL "DRAW-TEXT" USING MESSAGE-TEXT SPOT INK
           COMPUTE HUE = LINE-NO * 0.9 + X * 0.12
           IF INK = 1
               COMPUTE OUT-R = SHINE * (0.62 + 0.38
                             * FUNCTION SIN(HUE))
               COMPUTE OUT-G = SHINE * (0.55 + 0.40
                             * FUNCTION SIN(HUE + 2.1))
               COMPUTE OUT-B = SHINE * (0.55 + 0.45
                             * FUNCTION SIN(HUE + 4.2))
           ELSE
               COMPUTE OUT-R = 0.05 * SHINE
               COMPUTE OUT-G = 0.03 * SHINE
               COMPUTE OUT-B = 0.10 * SHINE
           END-IF
           GOBACK.
