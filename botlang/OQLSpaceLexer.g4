lexer grammar OQLSpaceLexer;

// 空白全部丢弃：换行不是分隔符，语句只靠 ; 结束。
WS : [ \t\r\n]+ -> channel(HIDDEN) ;
