       IDENTIFICATION DIVISION.
       PROGRAM-ID. DECIMALS-TEST.
      *----------------------------------------------------------------
      * Fixed-point decimals, PIC 9V99, which cobgl works out in whole
      * numbers. GnuCOBOL runs this file too, and the answers have to
      * match.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       78 TAX-RATE             VALUE 0.0875.
       01 FEE                  PIC S9(3)V99 COMP-5 VALUE 2.50.
       01 PRICES.
          05 PRICE-NAME        PIC X(4) VALUE "TEAS".
          05 PRICE-ONE         PIC 9(4)V99 VALUE 12.34.
          05 PRICE-TWO         PIC S9(5)V99 COMP-3 VALUE -98.76.
          05 PRICE-THREE       PIC S9(4)V9 COMP VALUE -7.5.
          05 PRICE-RATE        PIC SV999 VALUE -.125.
       01 PRICE-BYTES REDEFINES PRICES.
          05 PRICE-BYTE        PIC X OCCURS 21 TIMES.
       LOCAL-STORAGE SECTION.
       01 I                    PIC S9(9) COMP-5.
       01 J                    PIC S9(9) COMP-5.
       01 N                    PIC S9(9) COMP-5.
       01 P                    PIC S9(3)V99 COMP-5.
       01 Q                    PIC S9(3)V99 COMP-5.
       01 R                    PIC S9(3)V9(4) COMP-5.
       01 W                    PIC S9(2)V99 COMP-5.
       01 U                    PIC 9(3)V9 COMP-5.
       01 T                    COMP-2.
       01 BIG-A                PIC S9(7)V99 COMP-5.
       01 BIG-B                PIC S9(7)V99 COMP-5.
       01 BIG-C                PIC S9(7)V99 COMP-5.
       01 BIG-T                PIC S9(7)V99 COMP-5.
       01 MONEY.
          05 M-NAME            PIC X(3).
          05 M-SHOWN           PIC S9(4)V99.
          05 M-PACKED          PIC S9(5)V999 COMP-3.
          05 M-BIG             PIC S9(7)V99 COMP.
          05 M-UNSIGNED        PIC 9(2)V9.
       01 MONEY-BYTES REDEFINES MONEY.
          05 MONEY-BYTE        PIC X OCCURS 21 TIMES.
       01 TOTALS.
          05 TOTAL-A           PIC S9(5)V99 COMP-5.
          05 TOTAL-B           PIC S9(3)V9 COMP-5.
       01 OTHER-TOTALS.
          05 TOTAL-A           PIC S9(5)V9(3) COMP-5.
          05 TOTAL-B           PIC S9(5)V99 COMP-5.
       01 STRIDE               PIC S9V99 COMP-5.
          88 STRIDE-SMALL      VALUE 0 THRU 0.5.
          88 STRIDE-HALF       VALUE 0.5.
       LINKAGE SECTION.
       01 INPUTS.
          05 A                 COMP-2.
          05 B                 COMP-2.
       01 ANSWERS.
          05 ANS               COMP-2 OCCURS 60 TIMES.
       PROCEDURE DIVISION USING INPUTS ANSWERS.
       MAIN-LINE.
      *    Eighths of A and B: numbers with up to three decimals.
           COMPUTE I = A * 8
           COMPUTE J = B * 8
           PERFORM ARITHMETIC
           PERFORM MOVES
           PERFORM IN-BYTES
           PERFORM DECISIONS
           PERFORM WIDE-NUMBERS
           GOBACK.

       ARITHMETIC.
           COMPUTE P = I / 8
           MOVE P TO ANS(1)
           COMPUTE P ROUNDED = I / 8
           MOVE P TO ANS(2)
           COMPUTE Q ROUNDED = (I - 3) / 8
           MOVE Q TO ANS(3)
           DIVIDE J BY 8 GIVING Q
           MOVE Q TO ANS(4)
           ADD P TO Q
           MOVE Q TO ANS(5)
           SUBTRACT 0.005 FROM Q ROUNDED
           MOVE Q TO ANS(6)
      *    Five digits times five is more than a GPU's whole numbers
      *    hold, so this one is five digits times four.
           DIVIDE J BY 8 GIVING W
           MULTIPLY P BY W GIVING R
           MOVE R TO ANS(7)
           MULTIPLY 3 BY P
           MOVE P TO ANS(8)
           DIVIDE 7 INTO P ROUNDED
           MOVE P TO ANS(9)
      *    A price times a rate: too big a number on the way, but not
      *    once the decimals that aren't kept are gone.
           COMPUTE R = P * TAX-RATE
           MOVE R TO ANS(10)
           COMPUTE R ROUNDED = Q * TAX-RATE
           MOVE R TO ANS(11)
      *    And a division with more decimals than a whole number holds.
           COMPUTE TOTAL-A OF OTHER-TOTALS = P * 1.5
           COMPUTE R ROUNDED = TOTAL-A OF OTHER-TOTALS / FEE
           MOVE R TO ANS(12)
      *    Dividing by zero leaves the answer where it was.
           MOVE 1.5 TO R
           COMPUTE R = P / J
           MOVE R TO ANS(13)
           COMPUTE P = FUNCTION ABS(Q) + FUNCTION MAX(P, 1.5, Q)
                     - FUNCTION MIN(P, 0.25)
           MOVE P TO ANS(14)
           COMPUTE U = FUNCTION ABS(I) / 8
           COMPUTE W = U ** 2 - 0.5
           MOVE W TO ANS(15)
           COMPUTE T = P * 2 + 0.1
           MOVE T TO ANS(16)
           COMPUTE P = -1.005 + Q - (P - 0.5) * 2
           MOVE P TO ANS(17).

       MOVES.
      *    A float to a decimal: what is cut, and what is rounded.
           COMPUTE T = I / 8
           MOVE T TO Q
           MOVE Q TO ANS(18)
           COMPUTE Q ROUNDED = T * -1.5
           MOVE Q TO ANS(19)
           COMPUTE Q = T * 1.5
           MOVE Q TO ANS(20)
           COMPUTE I = Q
           MOVE I TO ANS(21)
           COMPUTE I ROUNDED = Q
           MOVE I TO ANS(22)
           COMPUTE I = Q * 100
           MOVE I TO ANS(23)
           MOVE J TO P
           MOVE P TO ANS(24)
           COMPUTE R = Q / 7
           MOVE R TO Q
           MOVE Q TO ANS(25)
           MOVE 1.25 TO TOTAL-A OF TOTALS
           MOVE R TO TOTAL-B OF TOTALS
           MOVE 2.125 TO TOTAL-A OF OTHER-TOTALS
           MOVE -3 TO TOTAL-B OF OTHER-TOTALS
           ADD CORRESPONDING TOTALS TO OTHER-TOTALS
           COMPUTE ANS(26) = TOTAL-A OF OTHER-TOTALS
                           + TOTAL-B OF OTHER-TOTALS * 10
           MOVE CORRESPONDING OTHER-TOTALS TO TOTALS
           COMPUTE ANS(27) = TOTAL-A OF TOTALS + TOTAL-B OF TOTALS * 10
           MOVE FEE TO T
           MOVE T TO ANS(28).

      *    A sum that changes if any byte does, or moves.
       SUM-PRICES.
           MOVE 0 TO N
           PERFORM VARYING J FROM 1 BY 1 UNTIL J > 21
               COMPUTE N = FUNCTION MOD(N * 31
                         + FUNCTION ORD(PRICE-BYTE(J)), 9973)
           END-PERFORM.

       SUM-MONEY.
           MOVE 0 TO N
           PERFORM VARYING J FROM 1 BY 1 UNTIL J > 21
               COMPUTE N = FUNCTION MOD(N * 31
                         + FUNCTION ORD(MONEY-BYTE(J)), 9973)
           END-PERFORM.

       IN-BYTES.
           PERFORM SUM-PRICES
           MOVE N TO ANS(29)
           COMPUTE ANS(30) = PRICE-ONE + PRICE-TWO + PRICE-THREE
                           + PRICE-RATE
           INITIALIZE MONEY
           PERFORM SUM-MONEY
           MOVE N TO ANS(31)
           MOVE "ABC" TO M-NAME
           COMPUTE M-SHOWN = P * 3
           COMPUTE M-PACKED ROUNDED = Q / 3
           COMPUTE M-BIG = P * 1000 + PRICE-ONE
      *    Too many digits for M-UNSIGNED: the ones on the left go, and
      *    so does the sign.
           COMPUTE M-UNSIGNED = Q * -100
           PERFORM SUM-MONEY
           MOVE N TO ANS(32)
           COMPUTE ANS(33) = M-SHOWN + M-PACKED
           COMPUTE ANS(34) = M-BIG / 1000
           MOVE M-UNSIGNED TO ANS(35)
           ADD 0.5 TO M-SHOWN M-PACKED M-BIG M-UNSIGNED
           PERFORM SUM-MONEY
           MOVE N TO ANS(36)
           COMPUTE M-SHOWN ROUNDED = M-PACKED * PRICE-RATE
           MOVE M-SHOWN TO ANS(37).

       DECISIONS.
           MOVE 0 TO N
           IF P > 1.5 AND Q <= -0.25
               ADD 1 TO N
           END-IF
           IF Q = R OR P < Q
               ADD 2 TO N
           END-IF
           IF PRICE-ONE > 12.339 AND PRICE-ONE < 12.341
               ADD 4 TO N
           END-IF
           IF PRICE-RATE < 0 AND PRICE-THREE = -7.50
               ADD 8 TO N
           END-IF
           MOVE N TO ANS(38)
           MOVE 0 TO N
           PERFORM VARYING STRIDE FROM 0.25 BY 0.25 UNTIL STRIDE > 1.5
               ADD 1 TO N
               IF STRIDE-SMALL
                   ADD 10 TO N
               END-IF
           END-PERFORM
           MOVE N TO ANS(39)
           MOVE STRIDE TO ANS(40)
           SET STRIDE-HALF TO TRUE
           MOVE STRIDE TO ANS(41)
           EVALUATE P
               WHEN -1 THRU 0.5
                   MOVE 1 TO ANS(42)
               WHEN 0.51 THRU 2.75
                   MOVE 2 TO ANS(42)
               WHEN OTHER
                   MOVE 3 TO ANS(42)
           END-EVALUATE.

      *    Past nine digits along the way: sums of three nine-digit
      *    items, a product of two, and a wide number over a narrow one.
      *    The answers are small, so that a GPU's floats hold them.
       WIDE-NUMBERS.
           COMPUTE BIG-A = I / 8
           ADD 9000000.01 TO BIG-A
           COMPUTE BIG-B = J / 8
           ADD 8000000.25 TO BIG-B
           MOVE -6999999.50 TO BIG-C
           COMPUTE BIG-T = BIG-A + BIG-B + BIG-C - 9999999.99
           COMPUTE ANS(43) = BIG-T - 1000000
           COMPUTE ANS(44) = BIG-A + BIG-B + BIG-C - 10000000
           MOVE 0 TO N
           IF BIG-A + BIG-B + BIG-C > 10000000.25
               ADD 1 TO N
           END-IF
           IF BIG-A + BIG-B + BIG-A < 26000000
               ADD 10 TO N
           END-IF
           IF BIG-A * BIG-B > 72000000000000
               ADD 100 TO N
           END-IF
           EVALUATE BIG-A + BIG-B + BIG-B
               WHEN 25000000.51
                   ADD 1000 TO N
               WHEN OTHER
                   ADD 2000 TO N
           END-EVALUATE
           MOVE N TO ANS(45)
      *    A price times a rate, the rate with zeros on the end.
           COMPUTE BIG-T = BIG-A * 0.0006000
           COMPUTE ANS(46) = BIG-T - 5400
           COMPUTE BIG-T ROUNDED = BIG-A * 0.00060
           COMPUTE ANS(47) = BIG-T - 5400
           COMPUTE BIG-T ROUNDED = BIG-B * BIG-C / 1000000000
           COMPUTE ANS(48) = BIG-T + 56000
      *    A wide number over a narrow one, cut and rounded.
           COMPUTE BIG-T = (BIG-A + BIG-B + BIG-C) / 7
           COMPUTE ANS(49) = BIG-T - 1428571
           COMPUTE BIG-T ROUNDED = (BIG-A + BIG-B) / -3
           COMPUTE ANS(50) = BIG-T + 5666666
      *    Signs both ways, and the biggest number along the way.
           COMPUTE BIG-T = BIG-C + BIG-C - BIG-A + 21000000
           COMPUTE ANS(51) = BIG-T + 2000000
           COMPUTE T = BIG-A * BIG-B
           COMPUTE ANS(52) = T / 10000000000000
           COMPUTE ANS(53) = FUNCTION MAX(BIG-A + BIG-B,
                             BIG-C + 25000000) - 17000000
      *    The digits on the left that don't fit go, as in GnuCOBOL.
           COMPUTE M-SHOWN = BIG-A + BIG-B + BIG-C
           MOVE M-SHOWN TO ANS(54).
