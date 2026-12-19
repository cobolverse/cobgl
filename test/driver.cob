       IDENTIFICATION DIVISION.
       PROGRAM-ID. DRIVER.
      * Runs language.cob under GnuCOBOL and prints every answer.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 ARG                  PIC X(20).
       01 K                    PIC S9(9) COMP-5.
       01 SHOWN                PIC -(9)9.9(9).
       01 INPUTS.
          05 A                 COMP-2.
          05 B                 COMP-2.
       01 ANSWERS.
          05 ANS               COMP-2 OCCURS 60 TIMES.
       PROCEDURE DIVISION.
       MAIN-LINE.
           ACCEPT ARG FROM ARGUMENT-VALUE
           COMPUTE A = FUNCTION NUMVAL(ARG)
           ACCEPT ARG FROM ARGUMENT-VALUE
           COMPUTE B = FUNCTION NUMVAL(ARG)
           INITIALIZE ANSWERS
           CALL "LANGUAGE-TEST" USING INPUTS ANSWERS
           PERFORM VARYING K FROM 1 BY 1 UNTIL K > 60
               MOVE ANS(K) TO SHOWN
               DISPLAY SHOWN
           END-PERFORM
           STOP RUN.
