       IDENTIFICATION DIVISION.
       PROGRAM-ID. WANDER.
      * Moves the spot before it tests where the spot is, so a test
      * the caller made round the CALL doesn't settle this one.
       DATA DIVISION.
       LINKAGE SECTION.
       01 SPOT.
          05 SPOT-X COMP-1.
          05 SPOT-Y COMP-1.
       01 RESULT COMP-2.
       PROCEDURE DIVISION USING SPOT RESULT.
       MAIN-LINE.
           ADD 2 TO SPOT-X
           IF SPOT-X > 1 AND SPOT-X < 3
               MOVE 1 TO RESULT
           ELSE
               MOVE 0 TO RESULT
           END-IF
           GOBACK.
