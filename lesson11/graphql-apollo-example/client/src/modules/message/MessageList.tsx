import React from 'react';
import { Message } from './Message';

interface MessageListProps {
  data: { messages: Message[] };
}
const MessageList: React.FC<MessageListProps> = ({ data }) => (
  <ul>
    {data.messages.length > 0 ? data?.messages.map((message: any) => (
      <li key={message.id}>
        {message.content}
      </li>
    )) : <></>}
  </ul>
);

export default MessageList;
