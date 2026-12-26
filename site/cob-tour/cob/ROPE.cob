       IDENTIFICATION DIVISION.
       PROGRAM-ID. ROPE.
      *----------------------------------------------------------------
      * Lights one lane of ARCS: brightest down the middle, with
      * pulses that run from the project that is used to the one that
      * uses it, the way a dependency flows.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 PULSE-SPEED          COMP-1 VALUE 0.32.
          88 PULSE-SPEED-RANGE VALUE 0 THRU 2.
       01 LANE-SHINE           COMP-1 VALUE 0.5.
          88 LANE-SHINE-RANGE  VALUE 0 THRU 2.
       LOCAL-STORAGE SECTION.
       01 ACROSS               COMP-1.
       01 PULSE                COMP-1.
       01 ENDS                 COMP-1.
       01 F                    COMP-1.
       01 K                    COMP-1.
       LINKAGE SECTION.
       COPY EYE.
       01 STRAND.
          05 STRAND-T          COMP-1.
          05 STRAND-SIDE       COMP-1.
          05 STRAND-HEAT       COMP-1.
          05 STRAND-PHASE      COMP-1.
       01 STRAND-HUE.
          05 SH-R              COMP-1.
          05 SH-G              COMP-1.
          05 SH-B              COMP-1.
          05 SH-A              COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
          05 OUT-A             COMP-1.
       PROCEDURE DIVISION USING EYE STRAND STRAND-HUE COLOR-OUT.
       MAIN-LINE.
           COMPUTE ACROSS = FUNCTION EXP(0 - STRAND-SIDE ** 2 * 3.2)
           COMPUTE F = FUNCTION FRACTION-PART(STRAND-T * 1.3
                     - CLOCK * PULSE-SPEED + STRAND-PHASE + 8)
           COMPUTE PULSE = FUNCTION EXP(0 - ((F - 0.5) * 9) ** 2)
           COMPUTE ENDS = FUNCTION MIN(1, STRAND-T * 14)
                        * FUNCTION MIN(1, (1 - STRAND-T) * 14)
           COMPUTE K = ACROSS * ENDS * LANE-SHINE * STRAND-HEAT
                     * (0.28 + 1.6 * PULSE)
           COMPUTE OUT-R = SH-R * K
           COMPUTE OUT-G = SH-G * K
           COMPUTE OUT-B = SH-B * K
           MOVE SH-A TO OUT-A
           GOBACK.
