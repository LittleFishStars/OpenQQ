### :brief OpenQQ 的 Sigil 脚本 Bot 示例
:note 每个消息都会以 when @message 触发；token 用会话键，同一会话严格串行
###

# 消息参数：会话键（g:群号 / p:用户号）、文本、发送者 QQ、昵称
when @message(chat, text, who, nick) {
    if text == '/ping' {
        @send(chat, f'pong @{nick}');
    } else if text == '/time' {
        @send(chat, '示例脚本，时间由宿主提供（见 @now）');
    } else {
        # 其他消息只记日志，不回复
        @log(f'{chat} 来自 {nick}：{text}');
    };
};
