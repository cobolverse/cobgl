       IDENTIFICATION DIVISION.
       PROGRAM-ID. TEXT-TEST.
      *----------------------------------------------------------------
      * What the C target adds: text, bytes and the C library. The
      * C target and GnuCOBOL have to print the same lines.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 GREETING            PIC X(12) VALUE "Hello".
       01 SHORT-ONE           PIC X(3).
       01 LINE-OUT            PIC X(40).
       01 N                   BINARY-LONG.
       01 K                   BINARY-LONG.
       01 LEN                 BINARY-LONG.
       01 SMALL               BINARY-CHAR UNSIGNED.
       01 WIDE                BINARY-DOUBLE VALUE -5.
       01 COUNTER             PIC S9(4) COMP-5 VALUE 7.
       01 FLAG                PIC X VALUE "N".
          88 FLAG-ON          VALUE "Y".
          88 FLAG-OFF         VALUE "N".
       01 RECORD-A.
          05 RA-NAME          PIC X(6) VALUE "abc".
          05 RA-NUM           BINARY-LONG VALUE 258.
          05 FILLER           PIC X(2) VALUE X"0D0A".
       01 RECORD-B REDEFINES RECORD-A.
          05 RB-BYTE          BINARY-CHAR UNSIGNED OCCURS 12.
       01 TABLE-DATA.
          05 FILLER PIC X(5) VALUE "red".
          05 FILLER PIC X(5) VALUE "green".
          05 FILLER PIC X(5) VALUE "blue".
       01 TABLE-T REDEFINES TABLE-DATA.
          05 COLOUR           PIC X(5) OCCURS 3.
       01 BYTE-GRP.
          05 BYTE-X           PIC X.
       01 BYTE-N REDEFINES BYTE-GRP BINARY-CHAR UNSIGNED.
       01 C-STRING            PIC X(16) VALUE X"6869207468657265000000".
       01 SCAN-TEXT           PIC X(24)
                              VALUE "GET /pot-3 HTTP/1.1;x".
       01 STOP-BYTE           PIC X VALUE ";".
      * A literal that runs to column 72 goes on after the quote on
      * the next line, and a word that is cut goes on from its first
      * character there.
       01 LONG-TEXT           PIC X(72) VALUE "The quick brown fox jumps
      -    " over the lazy dog".
       01 SCAN-REC.
          05 SR-AT            BINARY-LONG VALUE 1.
          05 SR-TEXT          PIC X(8) VALUE "abc!def".
       01 SPAN-REC.
          05 FILLER PIC X(32) VALUE "Additions:     Cream;q=0.5,Rum  ".
          05 FILLER PIC X(32) VALUE "         Vanilla-and-Whisky,end!".
       01 SPAN-LIM            BINARY-LONG VALUE 40.
       01 TAB-BYTE            PIC X VALUE X"09".
       PROCEDURE DIVISION.
       FIRST-PARA.
           DISPLAY "[" GREETING "]"
           DISPLAY "[" LONG-TE
      -        XT "]"
           MOVE GREETING TO SHORT-ONE
           DISPLAY "[" SHORT-ONE "]"
           MOVE "wor" TO GREETING(7:3)
           MOVE "ld" TO GREETING(10:)
           DISPLAY GREETING
           MOVE SPACES TO LINE-OUT
           MOVE 1 TO N
           PERFORM VARYING K FROM 1 BY 1 UNTIL K > 3
               MOVE 5 TO LEN
               PERFORM UNTIL LEN < 1
                   OR COLOUR(K)(LEN:1) NOT = SPACE
                   SUBTRACT 1 FROM LEN
               END-PERFORM
               MOVE COLOUR(K)(1:LEN) TO LINE-OUT(N:LEN)
               ADD LEN TO N
               MOVE "," TO LINE-OUT(N:1)
               ADD 1 TO N
           END-PERFORM
           DISPLAY LINE-OUT(1:N - 2)
           PERFORM COMPARE-THINGS
           PERFORM BYTES-AND-CALLS
           PERFORM CHOOSE
           PERFORM SCANS
           PERFORM SPANS
           DISPLAY "the end" WITH NO ADVANCING
           DISPLAY "."
           STOP RUN.

       COMPARE-THINGS.
           IF GREETING = "Hello world"
               DISPLAY "padded equal"
           END-IF
           IF SHORT-ONE < "Hf"
               DISPLAY "Hel < Hf"
           END-IF
           IF COLOUR(2) > COLOUR(3) AND COLOUR(1) NOT = "red  "
               DISPLAY "wrong"
           ELSE
               DISPLAY "green > blue"
           END-IF
           IF LINE-OUT(1:3) = "red" AND LINE-OUT(40:1) = SPACE
               DISPLAY "ref-mod compares"
           END-IF
           MOVE "Mixed Case 123" TO LINE-OUT
           INSPECT LINE-OUT CONVERTING "abcdefghijklmnopqrstuvwxyz"
                                    TO "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
           DISPLAY LINE-OUT(1:14)
           IF FLAG-OFF
               SET FLAG-ON TO TRUE
           END-IF
           IF FLAG-ON AND FLAG = "Y"
               DISPLAY "flag " FLAG
           END-IF.

       BYTES-AND-CALLS.
           IF RB-BYTE(1) = 97 AND RB-BYTE(7) = 2 AND RB-BYTE(8) = 1
               DISPLAY "little-endian, packed"
           END-IF
           MOVE RB-BYTE(11) TO K
           IF K = 13
               DISPLAY "hex filler"
           END-IF
           MOVE "z" TO BYTE-X
           MOVE BYTE-N TO K
           SUBTRACT 100 FROM K
           IF K = 22
               DISPLAY "z is 122"
           END-IF
           MOVE 200 TO SMALL
           ADD 100 TO SMALL
           IF SMALL = 44
               DISPLAY "a byte wraps"
           END-IF
           ADD COUNTER TO WIDE
           IF WIDE = 2
               DISPLAY "binary-double"
           END-IF
           CALL "inet_addr" USING BY REFERENCE C-STRING RETURNING N
           IF N = -1
               DISPLAY "not an address"
           END-IF
           MOVE X"312E322E332E3400" TO C-STRING(1:8)
           CALL "inet_addr" USING BY REFERENCE C-STRING RETURNING N
           IF N = 67305985
               DISPLAY "inet_addr 1.2.3.4"
           END-IF
           MOVE 0 TO K
           CALL "inet_aton" USING BY REFERENCE C-STRING
                BY REFERENCE K RETURNING N
           IF N = 1 AND K = 67305985
               DISPLAY "inet_aton wrote K"
           END-IF
           CALL "htons" USING BY VALUE 258 RETURNING K
           IF K = 513
               DISPLAY "htons"
           END-IF
           CALL "ffs" USING BY VALUE COUNTER RETURNING K
           DISPLAY "ffs " WITH NO ADVANCING
           IF K = 1
               DISPLAY "1"
           END-IF.

       CHOOSE.
           MOVE 0 TO N
           PERFORM VARYING K FROM 1 BY 1 UNTIL K > 3
               EVALUATE COLOUR(K)(1:1)
                   WHEN "r"
                   WHEN "R"
                       ADD 1 TO N
                   WHEN "g"
                       ADD 10 TO N
                   WHEN OTHER
                       ADD 100 TO N
               END-EVALUATE
           END-PERFORM
           IF N = 111
               DISPLAY "evaluate on text"
           END-IF
           PERFORM EARLY-OUT
           DISPLAY "after early-out".

      * a byte at a time until the byte at the subscript is one byte
       SCANS.
           MOVE 1 TO N
           PERFORM UNTIL SCAN-TEXT(N:1) = SPACE
               ADD 1 TO N
           END-PERFORM
           MOVE N TO K
           PERFORM UNTIL SCAN-TEXT(K:1) = STOP-BYTE
               ADD 1 TO K
           END-PERFORM
           MOVE K TO LEN
           PERFORM UNTIL "x" = SCAN-TEXT(LEN:1)
               ADD 1 TO LEN
           END-PERFORM
           IF N = 4 AND K = 20 AND LEN = 21
               DISPLAY "scans stop at the byte"
           END-IF
      *    on the byte already: no step
           PERFORM UNTIL SCAN-TEXT(N:1) = " "
               ADD 1 TO N
           END-PERFORM
           MOVE 2 TO K
           MOVE 1 TO LEN
           PERFORM UNTIL COLOUR(K)(LEN:1) = "e"
               ADD 1 TO LEN
           END-PERFORM
      *    the subscript shares its record with the text
           PERFORM UNTIL SR-TEXT(SR-AT:1) = "!"
               ADD 1 TO SR-AT
           END-PERFORM
           IF N = 4 AND LEN = 3 AND SR-AT = 4
               DISPLAY "scans in a table and in one record"
           END-IF.

      * a byte at a time until the byte is one of a few, or none of
      * them, or the subscript is past a limit
       SPANS.
           MOVE 1 TO N
           PERFORM UNTIL SPAN-REC(N:1) = SPACE OR SPAN-REC(N:1) = ":"
               ADD 1 TO N
           END-PERFORM
           IF N = 10
               DISPLAY "span to the colon"
           END-IF
           ADD 1 TO N
           PERFORM UNTIL N > 64
               OR (SPAN-REC(N:1) NOT = SPACE
                   AND SPAN-REC(N:1) NOT = TAB-BYTE)
               ADD 1 TO N
           END-PERFORM
           IF N = 16
               DISPLAY "span past the spaces"
           END-IF
           PERFORM UNTIL N > 64
               OR SPAN-REC(N:1) = "," OR SPAN-REC(N:1) = ";"
               OR SPAN-REC(N:1) = SPACE OR SPAN-REC(N:1) = TAB-BYTE
               ADD 1 TO N
           END-PERFORM
           IF N = 21
               DISPLAY "span to the end of a name"
           END-IF
           MOVE 31 TO N
           PERFORM UNTIL SPAN-REC(N:1) NOT = SPACE
               ADD 1 TO N
           END-PERFORM
           IF N = 42
               DISPLAY "span over a block's end"
           END-IF
           MOVE 1 TO N
           PERFORM UNTIL N > SPAN-LIM OR SPAN-REC(N:1) = "!"
               ADD 1 TO N
           END-PERFORM
           IF N = 41
               DISPLAY "span to the limit"
           END-IF
           MOVE 42 TO N
           PERFORM UNTIL N >= SPAN-LIM OR SPAN-REC(N:1) = "!"
               ADD 1 TO N
           END-PERFORM
           IF N = 42
               DISPLAY "span already past the limit"
           END-IF
           MOVE 1 TO N
           PERFORM UNTIL SPAN-REC(N:1) = "!" OR SPAN-REC(N:1) = "#"
               ADD 1 TO N
           END-PERFORM
           IF N = 64
               DISPLAY "span to the last byte"
           END-IF
           MOVE 1 TO N
           PERFORM UNTIL N >= 64 OR SPAN-REC(N:1) = "!"
               ADD 1 TO N
           END-PERFORM
           IF N = 64
               DISPLAY "span stopped by the limit"
           END-IF.

       EARLY-OUT.
           IF N > 0
               EXIT PARAGRAPH
           END-IF
           DISPLAY "not shown".

       FALLS-THROUGH.
           DISPLAY "not reached: STOP RUN came first".
