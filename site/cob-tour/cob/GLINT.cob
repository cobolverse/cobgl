       IDENTIFICATION DIVISION.
       PROGRAM-ID. GLINT.
      *----------------------------------------------------------------
      * Draws one star of STARS: a white-hot middle, a halo in the
      * star's own colour, four long rays and two short ones. The star
      * you came to see gets a ring that breathes, and one whose site
      * is still to come gets a ring of dashes that turns.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 RAYS                 COMP-1 VALUE 0.55.
          88 RAYS-RANGE        VALUE 0 THRU 2.
       01 HALO-SIZE            COMP-1 VALUE 5.5.
          88 HALO-SIZE-RANGE   VALUE 2 THRU 20.
       LOCAL-STORAGE SECTION.
       01 DX                   COMP-1.
       01 DY                   COMP-1.
       01 AX                   COMP-1.
       01 AY                   COMP-1.
       01 D                    COMP-1.
       01 CORE                 COMP-1.
       01 GLOW                 COMP-1.
       01 RAY                  COMP-1.
       01 RING                 COMP-1.
       01 R0                   COMP-1.
       01 A                    COMP-1.
       01 EDGE                 COMP-1.
       LINKAGE SECTION.
       COPY EYE.
       01 HUE.
          05 HUE-R             COMP-1.
          05 HUE-G             COMP-1.
          05 HUE-B             COMP-1.
          05 HUE-HEAT          COMP-1.
       01 MARK.
          05 MARK-FOCUS        COMP-1.
          05 MARK-SOON         COMP-1.
          05 MARK-HOVER        COMP-1.
          05 MARK-SEED         COMP-1.
       01 POINT-AT.
          05 POINT-X           COMP-1.
          05 POINT-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
          05 OUT-A             COMP-1.
       PROCEDURE DIVISION USING EYE HUE MARK POINT-AT COLOR-OUT.
       MAIN-LINE.
           COMPUTE DX = POINT-X * 2 - 1
           COMPUTE DY = POINT-Y * 2 - 1
           COMPUTE AX = FUNCTION ABS(DX)
           COMPUTE AY = FUNCTION ABS(DY)
           COMPUTE D = FUNCTION SQRT(DX * DX + DY * DY)
      *    Everything fades to nothing at the edge of the point, so no
      *    square ever shows.
           COMPUTE EDGE = FUNCTION MAX(0, 1 - D) ** 1.5
           COMPUTE CORE = FUNCTION EXP(-D * D * 160) * 2.8
                        + FUNCTION EXP(-D * D * 24) * 0.7
           COMPUTE GLOW = FUNCTION EXP(-D * HALO-SIZE) * 0.85
           COMPUTE RAY = (FUNCTION EXP(-AX * 70)
                       * FUNCTION EXP(-AY * 3.4)
                       + FUNCTION EXP(-AY * 70)
                       * FUNCTION EXP(-AX * 3.4)) * RAYS
           COMPUTE A = FUNCTION ABS(DX - DY) * 0.7071
           COMPUTE RAY = RAY + FUNCTION EXP(-A * 90)
                       * FUNCTION EXP(-D * 9) * RAYS * 0.5
           COMPUTE A = FUNCTION ABS(DX + DY) * 0.7071
           COMPUTE RAY = RAY + FUNCTION EXP(-A * 90)
                       * FUNCTION EXP(-D * 9) * RAYS * 0.5
           MOVE 0 TO RING
           IF MARK-FOCUS > 0
               COMPUTE R0 = 0.42 + 0.025 * FUNCTION SIN(CLOCK * 2.2)
               COMPUTE RING = FUNCTION EXP(0 - ((D - R0) * 42) ** 2)
                            * 1.1
      *        Gaps where the rays cross the ring.
               IF FUNCTION MIN(AX, AY) < 0.06
                   COMPUTE RING = RING * 0.15
               END-IF
               COMPUTE RING = RING + FUNCTION EXP(0 - ((D - R0 - 0.11)
                            * 60) ** 2) * 0.35
           END-IF
           IF MARK-SOON > 0
               COMPUTE A = FUNCTION ATAN(DY / (AX + 0.0001))
               IF DX < 0
                   COMPUTE A = 3.14159 - A
               END-IF
               IF FUNCTION SIN(A * 10 + CLOCK * 0.8) > 0.2
                   COMPUTE RING = RING + FUNCTION EXP(0 - ((D - 0.3)
                                * 50) ** 2) * 0.9
               END-IF
           END-IF
           IF MARK-HOVER > 0
               COMPUTE RING = RING + FUNCTION EXP(0 - ((D - 0.34)
                            * 30) ** 2) * 0.5
           END-IF
           COMPUTE OUT-R = (HUE-R * (GLOW + RAY + RING) + CORE)
                         * HUE-HEAT * EDGE
           COMPUTE OUT-G = (HUE-G * (GLOW + RAY + RING) + CORE)
                         * HUE-HEAT * EDGE
           COMPUTE OUT-B = (HUE-B * (GLOW + RAY + RING) + CORE)
                         * HUE-HEAT * EDGE
           MOVE 1 TO OUT-A
           GOBACK.
