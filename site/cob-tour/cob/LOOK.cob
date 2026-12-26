       IDENTIFICATION DIVISION.
       PROGRAM-ID. LOOK.
      *----------------------------------------------------------------
      * Where a point of the cobolverse is, seen from the eye. Every
      * program that puts something in the sky CALLs this one: on the
      * graphics card for the dust, the lanes and the stars, and in
      * JavaScript for the names the page writes next to them, so the
      * names sit exactly where the stars are drawn.
      *
      * SEEN-X and SEEN-Y go from -1 to 1 across the screen, SEEN-Z is
      * how far in front of the eye the point is, and SEEN-FRONT is 1
      * if the point is in front of the eye at all.
      *----------------------------------------------------------------
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 VX                   COMP-1.
       01 VY                   COMP-1.
       01 VZ                   COMP-1.
       01 T                    COMP-1.
       LINKAGE SECTION.
       COPY EYE.
       01 SPOT.
          05 SPOT-X            COMP-1.
          05 SPOT-Y            COMP-1.
          05 SPOT-Z            COMP-1.
       01 SEEN.
          05 SEEN-X            COMP-1.
          05 SEEN-Y            COMP-1.
          05 SEEN-Z            COMP-1.
          05 SEEN-FRONT        COMP-1.
       PROCEDURE DIVISION USING EYE SPOT SEEN.
       MAIN-LINE.
           COMPUTE VX = SPOT-X - EYE-X
           COMPUTE VY = SPOT-Y - EYE-Y
           COMPUTE VZ = SPOT-Z - EYE-Z
      *    Turn the world, not the eye: first round, then up or down,
      *    then the lean of a turn.
           COMPUTE T = VX * FUNCTION COS(EYE-YAW)
                     - VZ * FUNCTION SIN(EYE-YAW)
           COMPUTE VZ = VZ * FUNCTION COS(EYE-YAW)
                      + VX * FUNCTION SIN(EYE-YAW)
           MOVE T TO VX
           COMPUTE T = VY * FUNCTION COS(EYE-PITCH)
                     - VZ * FUNCTION SIN(EYE-PITCH)
           COMPUTE VZ = VZ * FUNCTION COS(EYE-PITCH)
                      + VY * FUNCTION SIN(EYE-PITCH)
           MOVE T TO VY
           COMPUTE T = VX * FUNCTION COS(EYE-ROLL)
                     + VY * FUNCTION SIN(EYE-ROLL)
           COMPUTE VY = VY * FUNCTION COS(EYE-ROLL)
                      - VX * FUNCTION SIN(EYE-ROLL)
           MOVE T TO VX
           MOVE VZ TO SEEN-Z
           MOVE 0 TO SEEN-FRONT
           MOVE 9 TO SEEN-X
           MOVE 9 TO SEEN-Y
           IF VZ > 0.05
               MOVE 1 TO SEEN-FRONT
               COMPUTE SEEN-X = VX * EYE-LENS / VZ
                              * SCREEN-H / SCREEN-W
               COMPUTE SEEN-Y = VY * EYE-LENS / VZ
           END-IF
           GOBACK.
