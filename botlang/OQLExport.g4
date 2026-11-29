parser grammar OQLExport;

exportExpression
	// —— 控制台 / 日志 ——
	: '@' EXPORT_PRINT '(' ( expr ( ',' expr )* )? ')'			// 输出到控制台/运行日志，任意个参数，返回拼接后的文本
	| '@' EXPORT_LOG '(' expr ',' expr ')'						// @log(级别, 内容)，级别取 'debug' 'info' 'warn' 'error'
	// —— 发消息 ——
	| '@' EXPORT_REPLY '(' expr ( ',' expr )* ')'				// @reply(内容[, 是否 @ 发送者[, 是否引用原消息]])
	| '@' EXPORT_SEND '(' expr ',' expr ',' expr ')'			// @send(范围, 号码, 内容)，范围取 'private' 'group'
	| '@' EXPORT_MEDIA '(' expr ',' expr ')'					// @media(类型, 来源)，类型取 'image' 'voice' 'video' 'file'
	| '@' EXPORT_FACE '(' expr ')'								// @face(QQ 表情编号)
	// —— 群管 / 会话动作 ——
	| '@' EXPORT_POKE '(' expr ',' expr ')'						// @poke(范围, 号码)，戳一戳
	| '@' EXPORT_RECALL '(' expr ')'							// @recall(消息 ID)
	| '@' EXPORT_MUTE '(' expr ',' expr ',' expr ')'			// @mute(群号, 号码, 秒数)，秒数为 0 表示解除禁言
	| '@' EXPORT_KICK '(' expr ',' expr ')'						// @kick(群号, 号码)
	| '@' EXPORT_ACTION '(' expr ',' expr ')'					// @action(动作名, 参数对象)，兜底到 OneBot 全部动作
	// —— AI ——
	| '@' EXPORT_AI '(' expr ( ',' expr )* ')'					// @ai(提示[, 记住对话[, 系统提示]])，返回 AI 的文本
	| '@' EXPORT_AI_REPLY '(' expr ( ',' expr )* ')'			// @ai_reply(提示[, 记住对话[, 是否引用]])，让 AI 回复并直接发出
	// —— 记忆 ——
	| '@' EXPORT_MEMORY '(' expr ',' expr ')'					// @memory(范围, 键)，范围取 'chat' 'bot'，返回记住的内容
	| '@' EXPORT_REMEMBER '(' expr ',' expr ',' expr ')'		// @remember(范围, 键, 值)
	| '@' EXPORT_FORGET '(' expr ',' expr ')'					// @forget(范围, 键)
	| '@' EXPORT_CLEAR_MEMORY '(' expr ')'						// @clear_memory(范围)，清空该范围全部记忆
	// —— 上下文 / 时间 ——
	| '@' EXPORT_EVENT '(' expr ')'								// @event(字段)，如 'text' 'sender_id' 'group_id' 'message_id' 'args'
	| '@' EXPORT_FLAG '(' expr ')'								// @flag(特征)，如 'group' 'private' 'mentioned' 'image'，返回布尔
	| '@' EXPORT_TIME '(' expr ')'								// @time(部分)，如 'hour' 'minute' 'weekday' 'date' 'clock'
	// —— 运行控制 ——
	| '@' EXPORT_STOP '(' ')'									// @stop()，停止本次运行
	;
