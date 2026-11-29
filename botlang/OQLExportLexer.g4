lexer grammar OQLExportLexer;

// 对外接口（宿主侧）的名字。全部写成独立 token 而不是复用 IDENTIFIER，好处是写错名字在解析期就报错；
// 代价是这些词不能再当变量名/函数名用（`let time = 1;` 会解析失败）。想扩展接口就在下面加一行，
// 同时在 OQLExport.g4 里补一条带参数个数的规则。
//
// 命名与 OpenQQ 现有积木（src/bot/blocks.mjs）一一对应，方便两套 Bot 语言互相转译。

// —— 控制台 / 日志 ——
EXPORT_PRINT        : 'print' ;
EXPORT_LOG          : 'log' ;

// —— 消息发送 ——
EXPORT_REPLY        : 'reply' ;
EXPORT_SEND         : 'send' ;
EXPORT_MEDIA        : 'media' ;
EXPORT_FACE         : 'face' ;

// —— 群管 / 会话动作 ——
EXPORT_POKE         : 'poke' ;
EXPORT_RECALL       : 'recall' ;
EXPORT_MUTE         : 'mute' ;
EXPORT_KICK         : 'kick' ;

// —— 通用兜底：任意 OneBot 动作 ——
EXPORT_ACTION       : 'action' ;

// —— AI ——
EXPORT_AI           : 'ai' ;
EXPORT_AI_REPLY     : 'ai_reply' ;

// —— 记忆 ——
EXPORT_MEMORY       : 'memory' ;
EXPORT_REMEMBER     : 'remember' ;
EXPORT_FORGET       : 'forget' ;
EXPORT_CLEAR_MEMORY : 'clear_memory' ;

// —— 上下文 / 时间 ——
EXPORT_EVENT        : 'event' ;
EXPORT_FLAG         : 'flag' ;
EXPORT_TIME         : 'time' ;

// —— 运行控制 ——
EXPORT_STOP         : 'stop' ;
