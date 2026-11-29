grammar TIECore;
import TIELexer;
options { language = CSharp; }

program : ( NEWLINE* statement* expr? ) EOF ;
endStatement : ';'? NEWLINE | ';' ;
statement : expr endStatement ;
varList : IDENTIFIER (',' NEWLINE* IDENTIFIER)* ;

block : NEWLINE* BRACE_LL NEWLINE* statement* NEWLINE* BRACE_LR NEWLINE* ;
list : BRACE_ML NEWLINE* expr (',' NEWLINE* expr)* NEWLINE* BRACE_MR ;
tuple : BRACE_SL NEWLINE* expr (',' NEWLINE* expr)* NEWLINE* BRACE_SR ;
paren : BRACE_SL NEWLINE* expr NEWLINE* BRACE_SR ;
slice : expr (':' expr)? (':' expr)? ;

letExpression : KEY_LET varList '=' expr (',' NEWLINE? expr)* ;
funcExpression : KEY_FUN tuple block ;
classExpression : KEY_CLASS tuple (':' NEWLINE? expr (',' NEWLINE? expr)*)? block ;
returnExpression : KEY_RETURN expr ;
whileExpression : KEY_WHILE expr block ;
dowhileExpression : KEY_DO block KEY_WHILE expr ;
ifelseExpression
	: KEY_IF expr block
	( KEY_ELSE KEY_IF expr block )*
	( KEY_ELSE block )?
	;
callExpression : IDENTIFIER tuple ;

expr
	: expr '.' IDENTIFIER tuple?                    # Invoke
	| expr BRACE_ML ( expr | slice ) BRACE_MR       # Select
	// 运算
    | ( OP_BIT_NEG | OP_LOG_NOT ) expr                                  # PrefixOperation
    | expr ( OP_INC | OP_DEC )                                          # PostfixOperation
    | <assoc=right> expr OP_POW expr                                    # InfixPowOperation
    | expr ( OP_MUL | OP_DIV | OP_EDIV | OP_MOD | OP_PMOD ) expr        # InfixMulDivOperation
    | expr ( OP_ADD | OP_SUB ) expr                                     # InfixAddSubOperation
    | expr ( OP_BIT_SL | OP_BIT_SR | OP_BIT_USR ) expr                  # BitShiftOperation
    | expr ( OP_BIT_AND | OP_BIT_OR | OP_BIT_XOR ) expr                 # BitLogicOperation
    | expr ( OP_LOG_LT | OP_LOG_GT | OP_LOG_LE | OP_LOG_GE ) expr       # LogicCompareOperation
    | expr ( OP_LOG_SEQ | OP_LOG_EQ | OP_LOG_NEQ ) expr                 # LogicEqualOperation
    | expr OP_LOG_AND expr                                              # LogicAndOperation
    | expr OP_LOG_OR expr                                               # LogicOrOperation
    // 表达式
    | letExpression         # LetExpr
	| funcExpression        # FuncExpr
	| classExpression       # ClassExpr
	| returnExpression      # ReturnExpr
	| whileExpression       # WhileExpr
	| dowhileExpression     # DoWhileExpr
	| ifelseExpression      # IfElseExpr
	| callExpression        # CallExpr
	// 字面量
	| IDENTIFIER                # IdentifierExpr
	| ( TRUE | FALSE )          # BoolExpr
	| ( '+' | '-' )? NUMBER     # NumberExpr
	| STRING                    # StringExpr
	| tuple                     # TupleExpr
	| list                      # ListExpr
	| paren                     # ParenExpr
    ;
