       IDENTIFICATION DIVISION.
       PROGRAM-ID. STAMP.
      * Draws one letter of the SWARM. CHAD and TINT come from that
      * program, and POINT-AT is where this pixel is in the point.
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 INK                  COMP-1.
       LINKAGE SECTION.
       01 CHAD.
          05 CHAD-LETTER       PIC X.
       01 TINT.
          05 TINT-R            COMP-1.
          05 TINT-G            COMP-1.
          05 TINT-B            COMP-1.
       01 POINT-AT.
          05 POINT-X           COMP-1.
          05 POINT-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
          05 OUT-A             COMP-1.
       PROCEDURE DIVISION USING CHAD TINT POINT-AT COLOR-OUT.
       MAIN-LINE.
           CALL "DRAW-TEXT" USING CHAD-LETTER POINT-AT INK
           MOVE TINT-R TO OUT-R
           MOVE TINT-G TO OUT-G
           MOVE TINT-B TO OUT-B
           COMPUTE OUT-A = INK * 0.85
           GOBACK.
