       IDENTIFICATION DIVISION.
       PROGRAM-ID. STARS.
      *----------------------------------------------------------------
      * A vertex program: CALLed once for every project in the tour.
      * The page hands over where each one is (STAR-AT) and how it
      * looks (STAR-INK); this says how big it is on the screen and
      * how bright, and GLINT draws it. A star in the part of the tour
      * you are in burns brighter, the one you came to see brightest.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 STAR-SIZE            COMP-1 VALUE 1.
          88 STAR-SIZE-RANGE   VALUE 0.3 THRU 3.
       01 OTHERS-DIM           COMP-1 VALUE 0.42.
          88 OTHERS-DIM-RANGE  VALUE 0 THRU 1.
       LOCAL-STORAGE SECTION.
       01 N                    PIC S9(9) COMP-5.
       01 GRP                  COMP-1.
       01 HEAT                 COMP-1.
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
       01 STAR-AT.
          05 STAR-PLACE        OCCURS 64.
             10 ST-X           COMP-1.
             10 ST-Y           COMP-1.
             10 ST-Z           COMP-1.
             10 ST-SIZE        COMP-1.
       01 STAR-INK.
          05 STAR-PAINT        OCCURS 64.
             10 SI-R           COMP-1.
             10 SI-G           COMP-1.
             10 SI-B           COMP-1.
             10 SI-GROUP       COMP-1.
       PROCEDURE DIVISION USING EYE VERTEX PLACE POINT-SIZE HUE MARK.
       MAIN-LINE.
           COMPUTE N = VERTEX-NO + 1
           MOVE 9 TO PLACE-X
           MOVE 9 TO PLACE-Y
           MOVE 0 TO POINT-SIZE
           MOVE 0 TO HUE-HEAT
           IF ST-SIZE(N) <= 0
               GOBACK
           END-IF
           MOVE ST-X(N) TO HERE-X
           MOVE ST-Y(N) TO HERE-Y
           MOVE ST-Z(N) TO HERE-Z
           CALL "LOOK" USING EYE HERE SEEN
           IF SEEN-FRONT = 0 OR SEEN-Z < 0.6
               GOBACK
           END-IF
           MOVE SEEN-X TO PLACE-X
           MOVE SEEN-Y TO PLACE-Y
           COMPUTE POINT-SIZE = FUNCTION MIN(240, FUNCTION MAX(14,
                   ST-SIZE(N) * STAR-SIZE * EYE-LENS * SCREEN-H
                   * 0.9 / SEEN-Z))
      *    Which part of the tour it is in, and whether it has a site
      *    yet: the page puts a half on the group number for "soon".
           COMPUTE GRP = FUNCTION INTEGER(SI-GROUP(N))
           COMPUTE MARK-SOON = SI-GROUP(N) - GRP
           MOVE 0 TO MARK-FOCUS
           MOVE 0 TO MARK-HOVER
           IF GRP = GROUP-NO OR GROUP-NO = 0
               MOVE 1 TO HEAT
           ELSE
               MOVE OTHERS-DIM TO HEAT
           END-IF
           IF N = FOCUS-NO
               MOVE 1 TO MARK-FOCUS
               MOVE 1.5 TO HEAT
           END-IF
           IF N = HOVER-NO
               MOVE 1 TO MARK-HOVER
               COMPUTE HEAT = FUNCTION MAX(HEAT, 1.25)
           END-IF
           COMPUTE MARK-SEED = N * 1.37
           MOVE SI-R(N) TO HUE-R
           MOVE SI-G(N) TO HUE-G
           MOVE SI-B(N) TO HUE-B
           COMPUTE HUE-HEAT = HEAT * DAWN
           GOBACK.
