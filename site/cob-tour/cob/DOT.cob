       IDENTIFICATION DIVISION.
       PROGRAM-ID. DOT.
      *----------------------------------------------------------------
      * Draws one grain of DUST: a soft round dot. TINT comes from
      * DUST, and POINT-AT is where this pixel is in the dot.
      *----------------------------------------------------------------
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 DX                   COMP-1.
       01 DY                   COMP-1.
       01 GLOW                 COMP-1.
       LINKAGE SECTION.
       01 TINT.
          05 TINT-R            COMP-1.
          05 TINT-G            COMP-1.
          05 TINT-B            COMP-1.
          05 TINT-A            COMP-1.
       01 POINT-AT.
          05 POINT-X           COMP-1.
          05 POINT-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
          05 OUT-A             COMP-1.
       PROCEDURE DIVISION USING TINT POINT-AT COLOR-OUT.
       MAIN-LINE.
           COMPUTE DX = POINT-X * 2 - 1
           COMPUTE DY = POINT-Y * 2 - 1
           COMPUTE GLOW = FUNCTION EXP(-(DX * DX + DY * DY) * 4.5)
           MOVE TINT-R TO OUT-R
           MOVE TINT-G TO OUT-G
           MOVE TINT-B TO OUT-B
           COMPUTE OUT-A = GLOW * TINT-A
           GOBACK.
