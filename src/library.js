// Programs that come with cobgl, so that any program can CALL them. They are
// COBOL like yours: GnuCOBOL compiles them too, and test/ checks that it agrees.

export const LIBRARY = {
  'DRAW-TEXT': `       IDENTIFICATION DIVISION.
       PROGRAM-ID. DRAW-TEXT.
      *----------------------------------------------------------------
      * Is there ink here? SPOT says where, measured in characters:
      * X goes from 0 at the left end of LETTERS to its length, and Y
      * from 0 at the bottom of the line to 1 at the top. INK comes
      * back 1 or 0. Scale, bend or turn the text by changing SPOT.
      *
      * The letters are eight dots by eight, one byte to a row and the
      * low bit on the left: the IBM VGA font, public domain, as
      * Marcel Sondaar and Daniel Hepper wrote it down (font8x8).
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 GLYPH-DATA.
          05 FILLER            PIC X(8) VALUE X"0000000000000000".
          05 FILLER            PIC X(8) VALUE X"183C3C1818001800".
          05 FILLER            PIC X(8) VALUE X"3636000000000000".
          05 FILLER            PIC X(8) VALUE X"36367F367F363600".
          05 FILLER            PIC X(8) VALUE X"0C3E031E301F0C00".
          05 FILLER            PIC X(8) VALUE X"006333180C666300".
          05 FILLER            PIC X(8) VALUE X"1C361C6E3B336E00".
          05 FILLER            PIC X(8) VALUE X"0606030000000000".
          05 FILLER            PIC X(8) VALUE X"180C0606060C1800".
          05 FILLER            PIC X(8) VALUE X"060C1818180C0600".
          05 FILLER            PIC X(8) VALUE X"00663CFF3C660000".
          05 FILLER            PIC X(8) VALUE X"000C0C3F0C0C0000".
          05 FILLER            PIC X(8) VALUE X"00000000000C0C06".
          05 FILLER            PIC X(8) VALUE X"0000003F00000000".
          05 FILLER            PIC X(8) VALUE X"00000000000C0C00".
          05 FILLER            PIC X(8) VALUE X"6030180C06030100".
          05 FILLER            PIC X(8) VALUE X"3E63737B6F673E00".
          05 FILLER            PIC X(8) VALUE X"0C0E0C0C0C0C3F00".
          05 FILLER            PIC X(8) VALUE X"1E33301C06333F00".
          05 FILLER            PIC X(8) VALUE X"1E33301C30331E00".
          05 FILLER            PIC X(8) VALUE X"383C36337F307800".
          05 FILLER            PIC X(8) VALUE X"3F031F3030331E00".
          05 FILLER            PIC X(8) VALUE X"1C06031F33331E00".
          05 FILLER            PIC X(8) VALUE X"3F3330180C0C0C00".
          05 FILLER            PIC X(8) VALUE X"1E33331E33331E00".
          05 FILLER            PIC X(8) VALUE X"1E33333E30180E00".
          05 FILLER            PIC X(8) VALUE X"000C0C00000C0C00".
          05 FILLER            PIC X(8) VALUE X"000C0C00000C0C06".
          05 FILLER            PIC X(8) VALUE X"180C0603060C1800".
          05 FILLER            PIC X(8) VALUE X"00003F00003F0000".
          05 FILLER            PIC X(8) VALUE X"060C1830180C0600".
          05 FILLER            PIC X(8) VALUE X"1E3330180C000C00".
          05 FILLER            PIC X(8) VALUE X"3E637B7B7B031E00".
          05 FILLER            PIC X(8) VALUE X"0C1E33333F333300".
          05 FILLER            PIC X(8) VALUE X"3F66663E66663F00".
          05 FILLER            PIC X(8) VALUE X"3C66030303663C00".
          05 FILLER            PIC X(8) VALUE X"1F36666666361F00".
          05 FILLER            PIC X(8) VALUE X"7F46161E16467F00".
          05 FILLER            PIC X(8) VALUE X"7F46161E16060F00".
          05 FILLER            PIC X(8) VALUE X"3C66030373667C00".
          05 FILLER            PIC X(8) VALUE X"3333333F33333300".
          05 FILLER            PIC X(8) VALUE X"1E0C0C0C0C0C1E00".
          05 FILLER            PIC X(8) VALUE X"7830303033331E00".
          05 FILLER            PIC X(8) VALUE X"6766361E36666700".
          05 FILLER            PIC X(8) VALUE X"0F06060646667F00".
          05 FILLER            PIC X(8) VALUE X"63777F7F6B636300".
          05 FILLER            PIC X(8) VALUE X"63676F7B73636300".
          05 FILLER            PIC X(8) VALUE X"1C36636363361C00".
          05 FILLER            PIC X(8) VALUE X"3F66663E06060F00".
          05 FILLER            PIC X(8) VALUE X"1E3333333B1E3800".
          05 FILLER            PIC X(8) VALUE X"3F66663E36666700".
          05 FILLER            PIC X(8) VALUE X"1E33070E38331E00".
          05 FILLER            PIC X(8) VALUE X"3F2D0C0C0C0C1E00".
          05 FILLER            PIC X(8) VALUE X"3333333333333F00".
          05 FILLER            PIC X(8) VALUE X"33333333331E0C00".
          05 FILLER            PIC X(8) VALUE X"6363636B7F776300".
          05 FILLER            PIC X(8) VALUE X"6363361C1C366300".
          05 FILLER            PIC X(8) VALUE X"3333331E0C0C1E00".
          05 FILLER            PIC X(8) VALUE X"7F6331184C667F00".
          05 FILLER            PIC X(8) VALUE X"1E06060606061E00".
          05 FILLER            PIC X(8) VALUE X"03060C1830604000".
          05 FILLER            PIC X(8) VALUE X"1E18181818181E00".
          05 FILLER            PIC X(8) VALUE X"081C366300000000".
          05 FILLER            PIC X(8) VALUE X"00000000000000FF".
          05 FILLER            PIC X(8) VALUE X"0C0C180000000000".
          05 FILLER            PIC X(8) VALUE X"00001E303E336E00".
          05 FILLER            PIC X(8) VALUE X"0706063E66663B00".
          05 FILLER            PIC X(8) VALUE X"00001E3303331E00".
          05 FILLER            PIC X(8) VALUE X"3830303E33336E00".
          05 FILLER            PIC X(8) VALUE X"00001E333F031E00".
          05 FILLER            PIC X(8) VALUE X"1C36060F06060F00".
          05 FILLER            PIC X(8) VALUE X"00006E33333E301F".
          05 FILLER            PIC X(8) VALUE X"0706366E66666700".
          05 FILLER            PIC X(8) VALUE X"0C000E0C0C0C1E00".
          05 FILLER            PIC X(8) VALUE X"300030303033331E".
          05 FILLER            PIC X(8) VALUE X"070666361E366700".
          05 FILLER            PIC X(8) VALUE X"0E0C0C0C0C0C1E00".
          05 FILLER            PIC X(8) VALUE X"0000337F7F6B6300".
          05 FILLER            PIC X(8) VALUE X"00001F3333333300".
          05 FILLER            PIC X(8) VALUE X"00001E3333331E00".
          05 FILLER            PIC X(8) VALUE X"00003B66663E060F".
          05 FILLER            PIC X(8) VALUE X"00006E33333E3078".
          05 FILLER            PIC X(8) VALUE X"00003B6E66060F00".
          05 FILLER            PIC X(8) VALUE X"00003E031E301F00".
          05 FILLER            PIC X(8) VALUE X"080C3E0C0C2C1800".
          05 FILLER            PIC X(8) VALUE X"0000333333336E00".
          05 FILLER            PIC X(8) VALUE X"00003333331E0C00".
          05 FILLER            PIC X(8) VALUE X"0000636B7F7F3600".
          05 FILLER            PIC X(8) VALUE X"000063361C366300".
          05 FILLER            PIC X(8) VALUE X"00003333333E301F".
          05 FILLER            PIC X(8) VALUE X"00003F190C263F00".
          05 FILLER            PIC X(8) VALUE X"380C0C070C0C3800".
          05 FILLER            PIC X(8) VALUE X"1818180018181800".
          05 FILLER            PIC X(8) VALUE X"070C0C380C0C0700".
          05 FILLER            PIC X(8) VALUE X"6E3B000000000000".
       01 GLYPH-TABLE REDEFINES GLYPH-DATA.
          05 GLYPH             OCCURS 95 TIMES.
             10 GLYPH-ROW      PIC X OCCURS 8 TIMES.
       LOCAL-STORAGE SECTION.
       01 LETTER-NO            PIC S9(9) COMP-5.
       01 GLYPH-NO             PIC S9(9) COMP-5.
       01 ROW-NO               PIC S9(9) COMP-5.
       01 DOT-NO               PIC S9(9) COMP-5.
       01 DOTS                 PIC S9(9) COMP-5.
       LINKAGE SECTION.
       01 LETTERS              PIC X ANY LENGTH.
       01 SPOT.
          05 SPOT-X            COMP-1.
          05 SPOT-Y            COMP-1.
       01 INK                  COMP-1.
       PROCEDURE DIVISION USING LETTERS SPOT INK.
       FIND-THE-DOT.
           MOVE 0 TO INK
           IF SPOT-X >= 0 AND SPOT-Y > 0 AND SPOT-Y <= 1
              AND SPOT-X < FUNCTION LENGTH(LETTERS)
               COMPUTE LETTER-NO = FUNCTION INTEGER(SPOT-X) + 1
               COMPUTE GLYPH-NO =
                       FUNCTION ORD(LETTERS(LETTER-NO:1)) - 32
               IF GLYPH-NO > 1 AND GLYPH-NO < 96
                   PERFORM READ-THE-DOT
               END-IF
           END-IF
           GOBACK.

       READ-THE-DOT.
           COMPUTE ROW-NO = FUNCTION INTEGER((1 - SPOT-Y) * 8) + 1
           COMPUTE DOT-NO = FUNCTION INTEGER(
                            (SPOT-X - LETTER-NO + 1) * 8)
           COMPUTE DOTS = FUNCTION ORD(GLYPH-ROW(GLYPH-NO, ROW-NO)) - 1
           PERFORM DOT-NO TIMES
               COMPUTE DOTS = FUNCTION INTEGER(DOTS / 2)
           END-PERFORM
           COMPUTE INK = FUNCTION MOD(DOTS, 2).
`,
};

// What the stage draws with when a pass has no vertex program: one triangle that
// covers the picture. And how a picture gets from the stage to the canvas.
export const FULL_SCREEN = `       IDENTIFICATION DIVISION.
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
`;

export const SHOW_PICTURE = `       IDENTIFICATION DIVISION.
       PROGRAM-ID. SHOW-PICTURE.
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 ROW-NO               PIC S9(9) COMP-5.
       01 COL-NO               PIC S9(9) COMP-5.
       LINKAGE SECTION.
       01 PICTURE-IN.
          05 PICTURE-ROW       OCCURS 8192 TIMES.
             10 DOT            OCCURS 8192 TIMES.
                15 DOT-R       COMP-1.
                15 DOT-G       COMP-1.
                15 DOT-B       COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING PICTURE-IN PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE COL-NO = PIXEL-X + 0.5
           COMPUTE ROW-NO = PIXEL-Y + 0.5
           MOVE DOT-R(ROW-NO, COL-NO) TO OUT-R
           MOVE DOT-G(ROW-NO, COL-NO) TO OUT-G
           MOVE DOT-B(ROW-NO, COL-NO) TO OUT-B
           GOBACK.
`;
