lexer grammar TIENumberLexer;

fragment BINARY_NUMBER  : '0' [bB] [01_]+ ;
fragment OCTAL_NUMBER   : '0' [oO] [0-7_]+ ;
fragment HEX_NUMBER     : '0' [xX] [0-9a-fA-F_]+ ;
fragment INTEGER        : [0-9_]+ ;
fragment INTEGER_DECIMAL_NUMBER
    : INTEGER '.' INTEGER?
    | '.' INTEGER
    ;
fragment BINARY_DECIMAL_NUMBER
    : BINARY_NUMBER '.' [01_]*
    | '0' [bB] '.' [01_]+
    ;
fragment OCTAL_DECIMAL_NUMBER
    : OCTAL_NUMBER '.' [0-7_]*
    | '0' [oO] '.' [0-7_]+
    ;
fragment HEX_DECIMAL_NUMBER
    : HEX_NUMBER '.' [0-9a-fA-F_]*
    | '0' [xX] '.' [0-9a-fA-F_]+
    ;
fragment INTEGER_NUMBER
    : INTEGER
    | INTEGER_DECIMAL_NUMBER
    ;
fragment OTHER_NUMBER
    : BINARY_NUMBER | BINARY_DECIMAL_NUMBER
    | OCTAL_NUMBER | OCTAL_DECIMAL_NUMBER
    | HEX_NUMBER | HEX_DECIMAL_NUMBER
    ;
fragment SCIENTIFIC_NUMBER
    : INTEGER_NUMBER [eE] [+-]? INTEGER
    | OTHER_NUMBER [pP] [+-]? INTEGER
    ;
NUMBER
    : OTHER_NUMBER
    | INTEGER_NUMBER
    | SCIENTIFIC_NUMBER
    ;
