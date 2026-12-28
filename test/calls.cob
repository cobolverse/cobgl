       IDENTIFICATION DIVISION.
       PROGRAM-ID. CALLS-TEST.
      *----------------------------------------------------------------
      * CALL in all its forms, and the library's DRAW-TEXT.
      * GnuCOBOL runs this file too, and the answers have to match.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 TITLE-TEXT           PIC X(9) VALUE "STORAGE 7".
       LOCAL-STORAGE SECTION.
       01 I                    PIC S9(9) COMP-5.
       01 J                    PIC S9(9) COMP-5.
       01 T                    COMP-2.
       01 HERE.
          05 X                 COMP-1.
          05 Y                 COMP-1.
       01 INK                  COMP-1.
       01 TOTAL                COMP-2.
       01 PLACES.
          05 PLACE             OCCURS 4 TIMES.
             10 PLACE-X        COMP-1.
             10 PLACE-Y        COMP-1.
       01 SLOTS.
          05 SLOT              COMP-2 OCCURS 5 TIMES.
       01 PARTS.
          05 PART-A            PIC X(3) VALUE "ABC".
          05 PART-N            PIC 9(3) VALUE 12.
          05 PART-F            COMP-1 VALUE 2.5.
       LINKAGE SECTION.
       01 INPUTS.
          05 A                 COMP-2.
          05 B                 COMP-2.
       01 ANSWERS.
          05 ANS               COMP-2 OCCURS 60 TIMES.
       PROCEDURE DIVISION USING INPUTS ANSWERS.
       MAIN-LINE.
      *    BY REFERENCE changes the caller's item.
           MOVE 3 TO X
           MOVE 4 TO Y
           CALL "TWICE" USING HERE TOTAL
           COMPUTE ANS(1) = X * 100 + Y * 10 + TOTAL
      *    BY CONTENT doesn't.
           CALL "TWICE" USING BY CONTENT HERE BY REFERENCE TOTAL
           COMPUTE ANS(2) = X * 100 + Y * 10 + TOTAL
      *    The callee's LOCAL-STORAGE is fresh, and its
      *    WORKING-STORAGE isn't, whichever CALL it was.
           CALL "COUNTER" USING T
           MOVE T TO ANS(3)
           CALL "COUNTER" USING SLOT(2)
           MOVE SLOT(2) TO ANS(4)
           CALL "FORGETFUL" USING T
           CALL "FORGETFUL" USING T
           MOVE T TO ANS(5)
      *    The address is worked out once, before the CALL.
           INITIALIZE PLACES SLOTS
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > 4
               COMPUTE PLACE-X(I) = I + A
               COMPUTE PLACE-Y(I) = I * B
               CALL "TWICE" USING PLACE(I) SLOT(I + 1)
           END-PERFORM
           COMPUTE ANS(6) = PLACE-X(1) + PLACE-X(4) * 2 + PLACE-Y(3)
           COMPUTE ANS(7) = SLOT(2) + SLOT(3) * 2 + SLOT(5) * 4
           MOVE 2 TO I
           CALL "NEXT-ONE" USING I SLOT(I)
           COMPUTE ANS(8) = I * 1000 + SLOT(2) + SLOT(3)
           CALL "SUM-TABLE" USING SLOTS TOTAL
           MOVE TOTAL TO ANS(9)
      *    Text, whole, cut and literal, and a record with text.
           CALL "SUM-TEXT" USING TITLE-TEXT TOTAL
           MOVE TOTAL TO ANS(10)
           CALL "SUM-TEXT" USING TITLE-TEXT(3:4) TOTAL
           MOVE TOTAL TO ANS(11)
           CALL "SUM-TEXT" USING "LITERAL" TOTAL
           MOVE TOTAL TO ANS(12)
           PERFORM VARYING I FROM 1 BY 1 UNTIL I > 3
               CALL "SUM-TEXT" USING TITLE-TEXT(I:2) SLOT(I)
           END-PERFORM
           COMPUTE ANS(13) = SLOT(1) + SLOT(2) * 3 + SLOT(3) * 7
           CALL "CHANGE-PARTS" USING PARTS
           CALL "SUM-TEXT" USING PARTS TOTAL
           COMPUTE ANS(14) = TOTAL * 100 + PART-N + PART-F
           PERFORM DRAW-IT
           PERFORM SETTLED
           GOBACK.

       DRAW-IT.
           MOVE 0 TO TOTAL
           PERFORM VARYING J FROM 0 BY 1 UNTIL J > 9
               PERFORM VARYING I FROM 0 BY 1 UNTIL I > 81
                   COMPUTE X = (I + 0.5) / 8 - 0.5
                   COMPUTE Y = (J - 0.5) / 8
                   CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
                   COMPUTE TOTAL = FUNCTION MOD(TOTAL * 3
                                 + INK + 1, 99991)
               END-PERFORM
           END-PERFORM
           MOVE TOTAL TO ANS(15)
           COMPUTE X = 1.4 + A / 10
           COMPUTE Y = 0.45 + B / 20
           CALL "DRAW-TEXT" USING "COBOL" HERE INK
           MOVE INK TO ANS(16).

      *    A test that the IFs round it settle is made once, on a GPU.
      *    The answers are the ones the tests would give.
       SETTLED.
           MOVE 0 TO TOTAL
           PERFORM VARYING J FROM 0 BY 1 UNTIL J > 9
               PERFORM VARYING I FROM 0 BY 1 UNTIL I > 81
                   COMPUTE X = (I + 0.5) / 8 - 0.5 - A
                   COMPUTE Y = (J - 0.5) / 8
                   MOVE 0 TO INK
                   IF Y > 0 AND Y < 1 AND X > 0
                       EVALUATE TRUE
                           WHEN X < 7
                               CALL "DRAW-TEXT" USING "SETTLED"
                                    HERE INK
                           WHEN X < 9
                               ADD 0.5 TO INK
                       END-EVALUATE
                   END-IF
                   COMPUTE TOTAL = FUNCTION MOD(TOTAL * 3
                                 + INK * 2 + 1, 99991)
               END-PERFORM
           END-PERFORM
           MOVE TOTAL TO ANS(17)
      *    A write in between, and a CALL that writes, unsettle it.
           MOVE 0 TO TOTAL
           COMPUTE X = 2 + B / 100
           IF X > 1 AND X < 3
               CALL "WANDER" USING HERE T
               ADD T TO TOTAL
               IF X > 1
                   ADD 10 TO TOTAL
               END-IF
               COMPUTE X = X - 3
               IF X > 1
                   ADD 100 TO TOTAL
               END-IF
           END-IF
           MOVE TOTAL TO ANS(18)
      *    So does a loop that writes, even after the test.
           MOVE 0 TO TOTAL
           MOVE 5 TO I
           IF I > 2
               PERFORM 3 TIMES
                   IF I > 2
                       ADD 1 TO TOTAL
                   END-IF
                   SUBTRACT 2 FROM I
               END-PERFORM
               IF I > 2
                   ADD 10 TO TOTAL
               END-IF
           END-IF
           MOVE TOTAL TO ANS(19)
      *    An IF that is settled takes no ELSE, and a test that doesn't
      *    follow from the ones round it is still made.
           MOVE 0 TO TOTAL
           MOVE 4 TO J
           IF J >= 3 AND J < 9
               IF J > 2 AND J <= 9
                   ADD 1 TO TOTAL
               ELSE
                   ADD 10 TO TOTAL
               END-IF
               IF J > 3
                   ADD 100 TO TOTAL
               END-IF
               IF J NOT = 9 AND J <> 2
                   ADD 1000 TO TOTAL
               END-IF
           END-IF
           MOVE TOTAL TO ANS(20).
