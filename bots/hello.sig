include 'bot.sigh';

### :brief OpenQQ 的 Sigil 脚本 Bot 示例
:note 只有这些外部可用：@ai / @memory.* / @chat.* / @send；消息走 when @get_message
###

# 参数：消息文本、昵称、QQ 号、消息 ID、是否群消息、群号、是否被 at
when @get_message(text, nick, qq, msgId, isGroup, groupId, atSelf) {
    let target = if isGroup { f'g:{groupId}' } else { f'p:{qq}' };

    if text == '/ping' {
        @send(target, if isGroup { 'group' } else { 'private' }, f'pong {nick}', false, '', false, '');
    } else if text == '/remember' {
        @chat.save(msgId);
        @send(target, if isGroup { 'group' } else { 'private' }, '记住了这条消息', false, '', false, '');
    } else if text == '/summary' {
        @send(target, if isGroup { 'group' } else { 'private' }, @chat.summary(), false, '', false, '');
    } else if atSelf {
        # 被 @ 时交给 AI（带人设和记忆），引用原消息并 @ 回提问的人
        let answer = @ai(f'{nick} 对你说：{text}');
        @send(target, if isGroup { 'group' } else { 'private' }, answer, true, msgId, true, qq);
    } else {
        # 其他消息进记忆，等 AI 以后参考
        @chat.save(msgId);
    };
};
