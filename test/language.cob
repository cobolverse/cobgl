       IDENTIFICATION DIVISION.
       PROGRAM-ID. LANGUAGE-TEST.
      *----------------------------------------------------------------
      * Everything cobgl claims to understand, one answer per cell.
      * GnuCOBOL runs this file too, and the answers have to match.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       78 HALF                 VALUE 0.5.
       78 MINUS-TWO            VALUE -2.
       01 STEADY               COMP-2 VALUE 1.25.
       LOCAL-STORAGE SECTION.
       01 I                    PIC S9(9) COMP-5.
       01 J                    PIC S9(9) COMP-5.
       01 T                    COMP-2 VALUE 0.
       01 HERE.
          05 X                 COMP-2 VALUE 1.
          05 Y                 COMP-2 VALUE 2.
       01 THERE.
          05 X                 COMP-2 VALUE 10.
          05 Y                 COMP-2 VALUE 20.
       01 BOARD.
          05 BOARD-ROW         OCCURS 3 TIMES.
             10 SQUARE         COMP-2 OCCURS 4 TIMES.
       01 PRICE                PIC S9(5)V99 COMP-5 VALUE 19.99.
       01 SHARE                PIC S9V9(4) COMP-5.
       01 STATE-NOW            PIC S9(9) COMP-5 VALUE 0.
          88 STATE-LOW         VALUE 1 THRU 3.
          88 STATE-ODD-ONE     VALUE 7 9.
          88 STATE-DONE        VALUE 42.
       LINKAGE SECTION.
       01 INPUTS.
          05 A                 COMP-2.
          05 B                 COMP-2.
       01 ANSWERS.
          05 ANS               COMP-2 OCCURS 60 TIMES.
       PROCEDURE DIVISION USING INPUTS ANSWERS.
       MAIN-LINE.
           PERFORM ARITHMETIC
           PERFORM INTRINSICS
           PERFORM DECISIONS
           PERFORM LOOPS
           PERFORM GROUPS
           PERFORM DECIMALS
           GOBACK.

       ARITHMETIC.
           COMPUTE ANS(1) = A + B * 2 - 3 / 4
           COMPUTE ANS(2) = - A ** 2
           COMPUTE ANS(3) = (A - B) ** 3
           COMPUTE ANS(4) = A * -1 - -2
      *    Whole numbers lose their fraction on the way in.
           COMPUTE I = A * 1.7
           MOVE I TO ANS(5)
           COMPUTE I ROUNDED = A * 1.7
           MOVE I TO ANS(6)
           COMPUTE J = 7 / 2
           MOVE J TO ANS(7)
           MOVE A TO T
           ADD 1 B TO T
           MOVE T TO ANS(8)
           SUBTRACT B 1 FROM T
           MOVE T TO ANS(9)
           MULTIPLY 3 BY T
           MOVE T TO ANS(10)
           DIVIDE 4 INTO T
           MOVE T TO ANS(11)
           ADD A TO B GIVING ANS(12)
           SUBTRACT A FROM B GIVING ANS(13)
           MULTIPLY A BY B GIVING ANS(14)
           DIVIDE A BY 8 GIVING ANS(15)
           DIVIDE 8 INTO B GIVING ANS(16)
           COMPUTE ANS(17) = STEADY * HALF + MINUS-TWO
           MOVE ZERO TO ANS(18).

       INTRINSICS.
           COMPUTE ANS(19) = FUNCTION SIN(A) + FUNCTION COS(B)
           COMPUTE ANS(20) = FUNCTION SQRT(FUNCTION ABS(A * B))
           COMPUTE ANS(21) = FUNCTION INTEGER(A)
           COMPUTE ANS(22) = FUNCTION INTEGER-PART(A)
           COMPUTE ANS(23) = FUNCTION MAX(A, B, 0.5)
           COMPUTE ANS(24) = FUNCTION MIN(A, - B)
           COMPUTE ANS(25) = FUNCTION EXP(B / 4)
           COMPUTE ANS(26) = FUNCTION LOG(FUNCTION ABS(A) + 1)
           COMPUTE I = A
           COMPUTE ANS(27) = FUNCTION MOD(I, 3)
           COMPUTE ANS(28) = FUNCTION REM(A, 2)
           COMPUTE ANS(29) = FUNCTION ATAN(A) + FUNCTION PI
      *    A comma at the end of a line is not there at all, so this is
      *    one subtraction and the larger of two numbers, not three.
           COMPUTE ANS(30) = FUNCTION MAX(0.25, A,
                                          - B).

       DECISIONS.
           INITIALIZE T
           IF A > -2 AND < 2 OR = 3
               ADD 1 TO T
           END-IF
           IF NOT A = B AND (A + B) * 2 > 1
               ADD 2 TO T
           ELSE
               ADD 4 TO T
           END-IF
           IF A IS POSITIVE OR B IS NOT LESS THAN 2
               ADD 8 TO T
           END-IF
           IF A IS GREATER THAN OR EQUAL TO B
               ADD 16 TO T
           END-IF
           MOVE T TO ANS(31)
           COMPUTE STATE-NOW = A + 5
           MOVE 0 TO T
           IF STATE-LOW
               ADD 1 TO T
           END-IF
           IF STATE-ODD-ONE
               ADD 2 TO T
           END-IF
           SET STATE-DONE TO TRUE
           IF STATE-DONE AND NOT STATE-LOW
               ADD 4 TO T
           END-IF
           MOVE T TO ANS(32)
           COMPUTE I = A
           EVALUATE I
               WHEN -3 THRU -1
                   MOVE 1 TO ANS(33)
               WHEN 0
               WHEN 2
                   MOVE 2 TO ANS(33)
               WHEN OTHER
                   MOVE 3 TO ANS(33)
           END-EVALUATE
           EVALUATE TRUE
               WHEN A < 0
                   MOVE 1 TO ANS(34)
               WHEN B < 0
                   MOVE 2 TO ANS(34)
               WHEN OTHER
                   MOVE 3 TO ANS(34)
           END-EVALUATE.

       LOOPS.
           MOVE 0 TO T
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > 10
               IF I = 3
                   EXIT PERFORM CYCLE
               END-IF
               IF I = 8
                   EXIT PERFORM
               END-IF
               ADD I TO T
           END-PERFORM
           COMPUTE ANS(35) = T * 100 + I
           PERFORM VARYING I FROM 10 BY -3 UNTIL I < 0
               CONTINUE
           END-PERFORM
           MOVE I TO ANS(36)
           MOVE 0 TO T
           PERFORM 5 TIMES
               ADD 2 TO T
           END-PERFORM
           PERFORM BUMP 3 TIMES
           MOVE T TO ANS(37)
           PERFORM WITH TEST AFTER UNTIL T > 0
               ADD 1000 TO T
           END-PERFORM
           MOVE T TO ANS(38)
           PERFORM BUMP UNTIL T > 1500
           MOVE T TO ANS(39)
           PERFORM WITH TEST AFTER VARYING I FROM 1 BY 1 UNTIL I = 4
               ADD 1 TO T
           END-PERFORM
           COMPUTE ANS(40) = T * 10 + I
           PERFORM LEAVE-EARLY
           MOVE T TO ANS(41).

       BUMP.
           ADD 100 TO T.

       LEAVE-EARLY.
           IF A > 0
               EXIT PARAGRAPH
           END-IF
           MOVE -1 TO T.

       GROUPS.
           ADD CORRESPONDING HERE TO THERE
           MOVE X OF THERE TO ANS(42)
           MOVE Y IN THERE TO ANS(43)
           MOVE THERE TO HERE
           COMPUTE ANS(44) = X OF HERE + Y OF HERE
           INITIALIZE HERE
           COMPUTE ANS(45) = X OF HERE + Y OF HERE
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > 3
               PERFORM VARYING J FROM 1 BY 1 UNTIL J > 4
                   COMPUTE SQUARE(I, J) = I * 10 + J
               END-PERFORM
           END-PERFORM
           MOVE 2 TO I
           COMPUTE ANS(46) = SQUARE(I + 1, 4) - SQUARE(1, I)
           MOVE SQUARE(2, 3) TO ANS(47) ANS(48).

      *    Fixed-point, which test/decimals.cob covers in full. These
      *    are the ones the C target has too.
       DECIMALS.
           COMPUTE I = A * 8
           DIVIDE I BY 30 GIVING SHARE ROUNDED
           MOVE SHARE TO ANS(49)
           COMPUTE PRICE ROUNDED = PRICE * SHARE
           MOVE PRICE TO ANS(50)
           ADD 0.015 TO PRICE ROUNDED
           MOVE PRICE TO ANS(51)
           COMPUTE J = PRICE * 100
           MOVE J TO ANS(52)
           MOVE 0 TO T
           IF PRICE < 1.5 OR SHARE = 0.1
               ADD 1 TO T
           END-IF
           IF PRICE >= SHARE
               ADD 2 TO T
           END-IF
           MOVE T TO ANS(53)
           COMPUTE T = I / 8
           COMPUTE PRICE ROUNDED = T * -1.5
           MOVE PRICE TO ANS(54)
           DIVIDE PRICE BY SHARE GIVING PRICE
           MOVE PRICE TO ANS(55).
