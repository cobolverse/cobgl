       IDENTIFICATION DIVISION.
       PROGRAM-ID. EGGS.
      * Three spheres on a floor. A ray leaves the eye for this pixel
      * and walks until SURVEY says something is close.
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 STEP-NO              PIC S9(9) COMP-5.
       01 EGG-NO               PIC S9(9) COMP-5.
       01 RAY-X                COMP-1.
       01 RAY-Y                COMP-1.
       01 RAY-Z                COMP-1.
       01 RAY-LEN              COMP-1.
       01 PX                   COMP-1.
       01 PY                   COMP-1.
       01 PZ                   COMP-1.
       01 WALKED               COMP-1.
       01 NEAREST              COMP-1.
       01 GAP                  COMP-1.
       01 EGG-X                COMP-1.
       01 EGG-Y                COMP-1.
       01 EGG-Z                COMP-1.
       01 HERE                 COMP-1.
       01 LIGHT                COMP-1.
       01 HAZE                 COMP-1.
       01 TILE                 COMP-1.
       LINKAGE SECTION.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 CLOCK             COMP-1.
          05 POINTER-X         COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING FRAME PIXEL COLOR-OUT.
       MAIN-LINE.
           PERFORM AIM
           MOVE 0 TO WALKED
           PERFORM VARYING STEP-NO FROM 1 BY 1 UNTIL STEP-NO > 70
               PERFORM STAND-THERE
               PERFORM SURVEY
               ADD NEAREST TO WALKED
               IF NEAREST < 0.004 OR WALKED > 24
                   EXIT PERFORM
               END-IF
           END-PERFORM
           PERFORM SHADE
           GOBACK.

       AIM.
           COMPUTE RAY-X = (2 * PIXEL-X - SCREEN-W) / SCREEN-H
                         + POINTER-X * 0.3
           COMPUTE RAY-Y = (2 * PIXEL-Y - SCREEN-H) / SCREEN-H - 0.12
           MOVE 1.8 TO RAY-Z
           COMPUTE RAY-LEN = FUNCTION SQRT(RAY-X * RAY-X
                           + RAY-Y * RAY-Y + RAY-Z * RAY-Z)
           DIVIDE RAY-LEN INTO RAY-X
           DIVIDE RAY-LEN INTO RAY-Y
           DIVIDE RAY-LEN INTO RAY-Z.

       STAND-THERE.
           COMPUTE PX = RAY-X * WALKED
           COMPUTE PY = RAY-Y * WALKED + 0.4
           COMPUTE PZ = RAY-Z * WALKED - 5.

       SURVEY.
      *    The floor is one below. Each egg bounces on its own beat.
           COMPUTE NEAREST = PY + 1
           PERFORM VARYING EGG-NO FROM 1 BY 1 UNTIL EGG-NO > 3
               COMPUTE EGG-X = (EGG-NO - 2) * 1.9
               COMPUTE EGG-Y = FUNCTION ABS(FUNCTION SIN(
                               CLOCK * 1.6 + EGG-NO)) * 0.8 - 0.2
               COMPUTE EGG-Z = 0.6 * FUNCTION SIN(EGG-NO * 2.0)
               COMPUTE GAP = FUNCTION SQRT((PX - EGG-X) ** 2
                   + (PY - EGG-Y) ** 2 + (PZ - EGG-Z) ** 2) - 0.8
               COMPUTE NEAREST = FUNCTION MIN(NEAREST, GAP)
           END-PERFORM.

       SHADE.
      *    Step towards the lamp: the more room there is, the brighter.
           MOVE NEAREST TO HERE
           ADD 0.23 TO PX
           ADD 0.32 TO PY
           SUBTRACT 0.20 FROM PZ
           PERFORM SURVEY
           COMPUTE LIGHT = FUNCTION MAX(0.05,
                           FUNCTION MIN(1, (NEAREST - HERE) / 0.44))
           COMPUTE HAZE = FUNCTION EXP(0 - WALKED * WALKED * 0.006)
           PERFORM STAND-THERE
           IF PY < -0.97
               COMPUTE TILE = FUNCTION INTEGER(PX)
                            + FUNCTION INTEGER(PZ)
               COMPUTE TILE = 0.35 + 0.35 * FUNCTION MOD(TILE, 2)
               COMPUTE OUT-R = TILE * LIGHT
               COMPUTE OUT-G = TILE * LIGHT * 0.86
               COMPUTE OUT-B = TILE * LIGHT * 0.72
           ELSE
               COMPUTE OUT-R = LIGHT * (0.95 - 0.12 * PX)
               COMPUTE OUT-G = LIGHT * 0.45
               COMPUTE OUT-B = LIGHT * (0.30 + 0.20 * PX)
           END-IF
           COMPUTE OUT-R = OUT-R * HAZE + 0.95 * (1 - HAZE)
           COMPUTE OUT-G = OUT-G * HAZE + 0.62 * (1 - HAZE)
           COMPUTE OUT-B = OUT-B * HAZE + 0.42 * (1 - HAZE).
