       IDENTIFICATION DIVISION.
       PROGRAM-ID. JULIA.
      * Square a number, add another, repeat. The pointer picks the
      * number, and the count before it escapes picks the ink.
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 STEP-NO              PIC S9(9) COMP-5.
       01 ZX                   COMP-1.
       01 ZY                   COMP-1.
       01 KEEP                 COMP-1.
       01 SEED-X               COMP-1.
       01 SEED-Y               COMP-1.
       01 SIZE-NOW             COMP-1.
       01 HEAT                 COMP-1.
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
           COMPUTE ZX = (2 * PIXEL-X - SCREEN-W) / SCREEN-H * 1.25
           COMPUTE ZY = (2 * PIXEL-Y - SCREEN-H) / SCREEN-H * 1.25
           COMPUTE SEED-X = -0.79 + 0.12 * POINTER-X
                          + 0.02 * FUNCTION SIN(CLOCK * 0.31)
           COMPUTE SEED-Y = 0.156 + 0.12 * POINTER-Y
                          + 0.02 * FUNCTION COS(CLOCK * 0.23)
           MOVE 0 TO HEAT
           PERFORM VARYING STEP-NO FROM 1 BY 1 UNTIL STEP-NO > 120
               COMPUTE KEEP = ZX * ZX - ZY * ZY + SEED-X
               COMPUTE ZY = 2 * ZX * ZY + SEED-Y
               MOVE KEEP TO ZX
               COMPUTE SIZE-NOW = ZX * ZX + ZY * ZY
               IF SIZE-NOW > 40
                   COMPUTE HEAT = (STEP-NO + 1
                       - FUNCTION LOG(FUNCTION LOG(SIZE-NOW))
                       / 0.6931) / 60
                   EXIT PERFORM
               END-IF
           END-PERFORM
           COMPUTE OUT-R = 1.9 * HEAT ** 0.75
           COMPUTE OUT-G = 1.3 * HEAT ** 1.4
           COMPUTE OUT-B = 0.10 + 0.9 * HEAT ** 2.4
           GOBACK.
