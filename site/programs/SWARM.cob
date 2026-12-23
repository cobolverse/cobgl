       IDENTIFICATION DIVISION.
       PROGRAM-ID. SWARM.
      * A vertex program: CALLed once for each of 1,500 letters, it
      * says where the letter is. The letter itself goes on to
      * STAMP, the program that draws it, in the record CHAD.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 WORD-TO-FLY          PIC X(8) VALUE "COBOL*85".
       01 TWIST                COMP-1 VALUE 3.
          88 TWIST-RANGE       VALUE 0 THRU 12.
       01 RADIUS               COMP-1 VALUE 1.
          88 RADIUS-RANGE      VALUE 0.2 THRU 2.
       01 LETTER-SIZE          COMP-1 VALUE 32.
          88 LETTER-SIZE-RANGE VALUE 4 THRU 90.
       01 TURNING              COMP-1 VALUE 0.25.
          88 TURNING-RANGE     VALUE -2 THRU 2.
       LOCAL-STORAGE SECTION.
       01 RING                 COMP-1.
       01 TUBE                 COMP-1.
       01 WOBBLE               COMP-1.
       01 X                    COMP-1.
       01 Y                    COMP-1.
       01 Z                    COMP-1.
       01 FAR                  COMP-1.
       01 SHADE                COMP-1.
       LINKAGE SECTION.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 CLOCK             COMP-1.
          05 POINTER-X         COMP-1.
          05 POINTER-Y         COMP-1.
       01 VERTEX.
          05 VERTEX-NO         PIC S9(9) COMP-5.
       01 PLACE.
          05 PLACE-X           COMP-1.
          05 PLACE-Y           COMP-1.
       01 POINT-SIZE           COMP-1.
       01 CHAD.
          05 CHAD-LETTER       PIC X.
       01 TINT.
          05 TINT-R            COMP-1.
          05 TINT-G            COMP-1.
          05 TINT-B            COMP-1.
       PROCEDURE DIVISION USING FRAME VERTEX PLACE POINT-SIZE
                                CHAD TINT.
       PLACE-A-LETTER.
      *    Around the ring, and around the tube the ring is made of.
           COMPUTE RING = VERTEX-NO * 0.0041888 + CLOCK * TURNING
           COMPUTE TUBE = VERTEX-NO * 2.39996 + RING * TWIST + CLOCK
           COMPUTE WOBBLE = 0.40 + 0.12
                          * FUNCTION SIN(RING * 5 - CLOCK * 2)
           COMPUTE X = (RADIUS + WOBBLE * FUNCTION COS(TUBE))
                     * FUNCTION COS(RING)
           COMPUTE Z = (RADIUS + WOBBLE * FUNCTION COS(TUBE))
                     * FUNCTION SIN(RING)
           COMPUTE Y = WOBBLE * FUNCTION SIN(TUBE)
      *    Lean the ring towards the eye, then look at it.
           COMPUTE FAR = 2.9 + Z * 0.8 - Y * 0.6 + POINTER-Y * 0.6
           COMPUTE Y = Y * 0.8 + Z * 0.6
           COMPUTE PLACE-X = X * 1.9 / FAR * SCREEN-H / SCREEN-W
                           - 0.34 * FUNCTION MIN(1,
                             FUNCTION MAX(0, SCREEN-W / SCREEN-H - 1))
                           + POINTER-X * 0.05
           COMPUTE PLACE-Y = Y * 1.9 / FAR + 0.15
           COMPUTE POINT-SIZE = LETTER-SIZE / FAR * SCREEN-H / 400
           MOVE WORD-TO-FLY(FUNCTION MOD(VERTEX-NO, 8) + 1:1)
             TO CHAD-LETTER
           COMPUTE SHADE = 5 / FAR ** 2
           COMPUTE TINT-R = SHADE * (0.60 + 0.4 * FUNCTION SIN(TUBE))
           COMPUTE TINT-G = SHADE * (0.45 + 0.3
                          * FUNCTION SIN(RING * 2))
           COMPUTE TINT-B = SHADE * (0.55 - 0.4 * FUNCTION SIN(TUBE))
           GOBACK.
