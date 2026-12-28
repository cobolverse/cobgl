       IDENTIFICATION DIVISION.
       PROGRAM-ID. BYTES-TEST.
      *----------------------------------------------------------------
      * Text, REDEFINES and every way COBOL writes a number down.
      * GnuCOBOL runs this file too, and the answers have to match.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 GREETING             PIC X(12) VALUE "HELLO, WORLD".
       01 DAYS-DATA.
          05 FILLER            PIC X(9) VALUE "MONTUEWED".
          05 FILLER            PIC X(6) VALUE "THUFRI".
          05 FILLER            PIC X(6) VALUE SPACES.
       01 DAYS-TABLE REDEFINES DAYS-DATA.
          05 DAY-NAME          PIC X(3) OCCURS 7 TIMES.
       01 CARD-IN.
          05 CARD-NO           PIC 9(5) VALUE 407.
          05 CARD-SUM          PIC S9(7) COMP-3 VALUE -1234567.
          05 CARD-BIG          PIC S9(4) COMP VALUE -2.
          05 CARD-HALF         COMP-1 VALUE 0.5.
          05 CARD-TEXT         PIC X(5) VALUE X"0041FF".
       01 CARD-BYTES REDEFINES CARD-IN.
          05 CARD-BYTE         PIC X OCCURS 20 TIMES.
       LOCAL-STORAGE SECTION.
       01 I                    PIC S9(9) COMP-5.
       01 J                    PIC S9(9) COMP-5.
       01 N                    PIC S9(9) COMP-5.
       01 T                    COMP-2.
       01 STORE.
          05 S-SHOWN           PIC 9(4).
          05 S-SIGNED          PIC S9(4).
          05 S-PACKED          PIC S9(4) COMP-3.
          05 S-PACKED-U        PIC 9(5) COMP-3.
          05 S-COMP            PIC S9(4) COMP.
          05 S-COMP-U          PIC 9(4) COMP.
          05 S-COMP-4          PIC S9(9) COMP.
          05 S-NATIVE          PIC S9(4) COMP-5.
          05 S-NATIVE-U        PIC 9(4) COMP-5.
          05 S-NATIVE-4        PIC S9(9) COMP-5.
          05 S-CHAR            BINARY-CHAR.
          05 S-SHORT           BINARY-SHORT UNSIGNED.
          05 S-LONG            BINARY-LONG.
          05 S-FLOAT           COMP-1.
          05 S-ODD             PIC X.
          05 S-FLOAT-2         COMP-1.
          05 S-LONG-2          PIC S9(8) COMP-5.
       01 STORE-BYTES REDEFINES STORE.
          05 STORE-BYTE        PIC X OCCURS 53 TIMES.
       01 STORE-WORDS REDEFINES STORE.
          05 STORE-WORD        PIC S9(9) COMP-5 OCCURS 13 TIMES.
       01 LINE-1               PIC X(20).
       01 SHOWN.
          05 SHOWN-1           PIC ZZ,ZZ9.99-.
          05 SHOWN-2           PIC $$$,$$9.99.
          05 SHOWN-3           PIC 9(3)CR.
          05 SHOWN-4           PIC -(5)9.
          05 SHOWN-5           PIC +9(3).
          05 SHOWN-6           PIC ZZZ.ZZ.
          05 SHOWN-7           PIC ***,**9.99.
          05 SHOWN-8           PIC 99/99/99.
          05 SHOWN-9           PIC ----9.9.
          05 SHOWN-10          PIC +++9.
          05 SHOWN-11          PIC ZZ9DB.
          05 SHOWN-12          PIC 9B9B9.
          05 SHOWN-13          PIC $ZZ9V99.
          05 SHOWN-14          PIC Z(4)9.
       01 SHOWN-BYTES REDEFINES SHOWN.
          05 SHOWN-BYTE        PIC X OCCURS 91 TIMES.
       01 SHOWN-MONEY          PIC S9(5)V99 COMP-5.
       01 SHOWN-BIG            PIC S9(7)V99 COMP-5.
       01 SHOWN-K              PIC S9(3) COMP-5.
       01 SHOWN-L              PIC S9(3) COMP-5.
       01 LINE-2               PIC X(8).
       01 PAGE-1.
          05 PAGE-LINE         OCCURS 4 TIMES.
             10 PAGE-NO        PIC 99.
             10 PAGE-TEXT      PIC X(5).
       01 MOOD                 PIC X VALUE "B".
          88 MOOD-GOOD         VALUE "A" "B".
          88 MOOD-BAD          VALUE "C" THRU "F".
       LINKAGE SECTION.
       01 INPUTS.
          05 A                 COMP-2.
          05 B                 COMP-2.
       01 ANSWERS.
          05 ANS               COMP-2 OCCURS 60 TIMES.
       PROCEDURE DIVISION USING INPUTS ANSWERS.
       MAIN-LINE.
           PERFORM CONSTANTS
           PERFORM NUMBER-MOVES
           PERFORM TEXT-MOVES
           PERFORM COMPARISONS
           PERFORM EDITED
           GOBACK.

      *    A sum that changes if any byte does, or moves.
       SUM-STORE.
           MOVE 0 TO N
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > 53
               COMPUTE N = FUNCTION MOD(N * 31
                         + FUNCTION ORD(STORE-BYTE(I)), 9973)
           END-PERFORM.

       SUM-LINE.
           MOVE 0 TO N
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > 20
               COMPUTE N = FUNCTION MOD(N * 31
                         + FUNCTION ORD(LINE-1(I:1)), 9973)
           END-PERFORM.

       CONSTANTS.
           MOVE 0 TO N
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > 20
               COMPUTE N = FUNCTION MOD(N * 31
                         + FUNCTION ORD(CARD-BYTE(I)), 9973)
           END-PERFORM
           MOVE N TO ANS(1)
           COMPUTE ANS(2) = CARD-NO + CARD-SUM + CARD-BIG + CARD-HALF
           COMPUTE ANS(3) = FUNCTION ORD(GREETING(8:1))
           COMPUTE ANS(4) = FUNCTION LENGTH(GREETING)
                          + FUNCTION LENGTH(DAYS-DATA) * 100
           COMPUTE I = FUNCTION MOD(FUNCTION INTEGER(A + 10), 7) + 1
           COMPUTE ANS(5) = FUNCTION ORD(DAY-NAME(I)(2:1)).

       NUMBER-MOVES.
           INITIALIZE STORE
           PERFORM SUM-STORE
           MOVE N TO ANS(6)
           COMPUTE J = A * 12345 - B * 77
           MOVE J TO S-SHOWN S-SIGNED S-PACKED-U S-COMP S-COMP-U
                     S-COMP-4 S-NATIVE-4 S-LONG S-LONG-2
      *    An even number of COMP-3 digits leaves half a byte over.
      *    GnuCOBOL 3.2 lets a fifth digit into it and 3.1 doesn't,
      *    so this one gets a number that fits.
           COMPUTE J = FUNCTION REM(J, 10000)
           MOVE J TO S-PACKED
           COMPUTE J = A * 9
           MOVE J TO S-NATIVE S-NATIVE-U S-CHAR S-SHORT
           MOVE A TO S-FLOAT
           COMPUTE S-FLOAT-2 = B / 4
           MOVE "Z" TO S-ODD
           PERFORM SUM-STORE
           MOVE N TO ANS(7)
           COMPUTE ANS(8) = S-SHOWN + S-SIGNED * 2 + S-PACKED * 3
           COMPUTE ANS(9) = S-PACKED-U + S-COMP * 2 + S-COMP-U * 3
           COMPUTE ANS(10) = S-COMP-4 + S-NATIVE + S-NATIVE-U
           COMPUTE ANS(11) = S-NATIVE-4 + S-CHAR + S-SHORT + S-LONG
           COMPUTE ANS(12) = S-FLOAT + S-FLOAT-2 * 2 + S-LONG-2
           ADD 1 TO S-SHOWN S-SIGNED S-PACKED S-COMP S-NATIVE-4
           COMPUTE S-SIGNED = S-SIGNED - 3
           PERFORM SUM-STORE
           MOVE N TO ANS(13)
      *    The same bytes, read as whole numbers.
           COMPUTE ANS(14) = FUNCTION MOD(STORE-WORD(1), 9973)
                           + FUNCTION MOD(STORE-WORD(11), 9973)
           COMPUTE I = B
           COMPUTE I = FUNCTION MOD(I, 5) + 6
           COMPUTE ANS(15) = FUNCTION MOD(STORE-WORD(I), 9973)
                           - FUNCTION MOD(STORE-WORD(I + 1), 9973).

       TEXT-MOVES.
           MOVE GREETING TO LINE-1
           PERFORM SUM-LINE
           MOVE N TO ANS(16)
           MOVE "A LITERAL, LONGER THAN IT FITS" TO LINE-1
           PERFORM SUM-LINE
           MOVE N TO ANS(17)
           MOVE GREETING TO LINE-2
           MOVE LINE-2 TO LINE-1(3:10)
           PERFORM SUM-LINE
           MOVE N TO ANS(18)
           COMPUTE J = FUNCTION MOD(FUNCTION INTEGER(B + 12), 6) + 2
           MOVE LINE-1(J:7) TO LINE-1(J + 2:9)
           PERFORM SUM-LINE
           MOVE N TO ANS(19)
           MOVE LINE-1(J + 1:J) TO LINE-1(2:)
           PERFORM SUM-LINE
           MOVE N TO ANS(20)
           MOVE ZEROS TO LINE-1(2:3)
           MOVE HIGH-VALUES TO LINE-1(5:2)
           MOVE "OK" TO LINE-1(J:J + 1)
           PERFORM SUM-LINE
           MOVE N TO ANS(21)
           INITIALIZE PAGE-1
           PERFORM VARYING J FROM 1 BY 1 UNTIL J > 4
               COMPUTE PAGE-NO(J) = J * 26 + A
               MOVE DAY-NAME(J) TO PAGE-TEXT(J)
           END-PERFORM
           MOVE PAGE-NO(4) TO PAGE-TEXT(1)(4:2)
           MOVE PAGE-LINE(2) TO PAGE-LINE(3)
           MOVE PAGE-1 TO LINE-1
           PERFORM SUM-LINE
           MOVE N TO ANS(22)
           MOVE PAGE-1(9:20) TO LINE-1
           PERFORM SUM-LINE
           MOVE N TO ANS(23).

       COMPARISONS.
           MOVE 0 TO T
           IF GREETING = "HELLO, WORLD   "
               ADD 1 TO T
           END-IF
           IF DAY-NAME(6) = SPACES AND DAY-NAME(1) NOT = SPACES
               ADD 2 TO T
           END-IF
           MOVE "HELLO" TO LINE-2
           IF LINE-2 < GREETING
               ADD 4 TO T
           END-IF
           IF LINE-2(1:5) = GREETING(1:5) AND LINE-2 = "HELLO"
               ADD 8 TO T
           END-IF
           IF MOOD-GOOD AND NOT MOOD-BAD
               ADD 16 TO T
           END-IF
           IF A > B
               MOVE "D" TO MOOD
           ELSE
               MOVE "X" TO MOOD
           END-IF
           IF MOOD-BAD
               ADD 32 TO T
           END-IF
           SET MOOD-GOOD TO TRUE
           EVALUATE MOOD
               WHEN "Z"
                   ADD 64 TO T
               WHEN "A"
                   ADD 128 TO T
           END-EVALUATE
           MOVE T TO ANS(24).

      *    Numbers edited for showing, from floats, decimals and whole
      *    numbers, both signs, zero, and too many digits.
       EDITED.
           COMPUTE J = A * 8
           COMPUTE I = B * 8
           COMPUTE T = J * 154.3125 - I
           PERFORM SHOW-T
           MOVE N TO ANS(25)
           COMPUTE T = J / 8 * 0.125 - 0.03125
           PERFORM SHOW-T
           MOVE N TO ANS(26)
           MOVE 0 TO T
           PERFORM SHOW-T
           MOVE N TO ANS(27)
      *    Too many digits for most of the pictures, in a decimal: a
      *    GPU's float doesn't hold it to the cent.
           MOVE J TO SHOWN-K
           MOVE I TO SHOWN-L
           COMPUTE SHOWN-BIG = SHOWN-K * 54012.5 - SHOWN-L * 1000.5
           PERFORM SHOW-BIG
           MOVE N TO ANS(28)
           COMPUTE SHOWN-MONEY = SHOWN-K * 1.5625 + SHOWN-L * 0.125
           MOVE SHOWN-MONEY TO SHOWN-1 SHOWN-2 SHOWN-6 SHOWN-7 SHOWN-9
           COMPUTE SHOWN-3 SHOWN-4 SHOWN-11 = SHOWN-MONEY * 3
           COMPUTE SHOWN-13 ROUNDED = SHOWN-MONEY / 1000
           ADD 5 TO SHOWN-MONEY GIVING SHOWN-14
           PERFORM SUM-SHOWN
           MOVE N TO ANS(29)
           MOVE SHOWN-1 TO LINE-1
           PERFORM SUM-LINE
           MOVE N TO ANS(30).

      *    GnuCOBOL's MOVE of a float into an edited picture doesn't
      *    always cut it as its MOVE into a decimal does, so the float
      *    goes to a decimal first.
       SHOW-T.
           MOVE T TO SHOWN-BIG
           PERFORM SHOW-BIG.

       SHOW-BIG.
           MOVE SHOWN-BIG TO SHOWN-1 SHOWN-2 SHOWN-3 SHOWN-4 SHOWN-5
           MOVE SHOWN-BIG TO SHOWN-6 SHOWN-7 SHOWN-8 SHOWN-9 SHOWN-10
           MOVE SHOWN-BIG TO SHOWN-11 SHOWN-12 SHOWN-13 SHOWN-14
           PERFORM SUM-SHOWN.

       SUM-SHOWN.
           MOVE 0 TO N
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > 91
               COMPUTE N = FUNCTION MOD(N * 31
                         + FUNCTION ORD(SHOWN-BYTE(I)), 9973)
           END-PERFORM.
