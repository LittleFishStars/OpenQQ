lexer grammar OQLLiteralLexer;

// 字面量词。必须排在 IDENTIFIER 之前导入，否则 true/null 会被当成标识符。
BOOLEAN : 'true' | 'false' ;
NULL    : 'null' ;
