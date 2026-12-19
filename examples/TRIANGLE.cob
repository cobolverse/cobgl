       IDENTIFICATION DIVISION.
       PROGRAM-ID. TRIANGLE.
      * One triangle big enough to cover the screen. The name VERTEX
      * makes this a vertex program.
       DATA DIVISION.
       LINKAGE SECTION.
       01 VERTEX.
          05 VERTEX-NO         PIC S9(9) COMP-5.
       01 CORNER.
          05 CORNER-X          COMP-1.
          05 CORNER-Y          COMP-1.
       PROCEDURE DIVISION USING VERTEX CORNER.
       PLACE-THE-CORNER.
           MOVE -1.0 TO CORNER-X CORNER-Y
           IF VERTEX-NO = 1
               MOVE 3.0 TO CORNER-X
           END-IF
           IF VERTEX-NO = 2
               MOVE 3.0 TO CORNER-Y
           END-IF
           GOBACK.
