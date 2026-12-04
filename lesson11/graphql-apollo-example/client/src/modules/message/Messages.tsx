import React, { useState } from 'react';
import MessageList from './MessageList';
import MessageInput from './MessageInput';
import { useMessages } from '../../hooks/useMessages';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const Messages: React.FC = () => {
  const {
    data,
    loading,
    error,
    errorMessage,
    handleAddMessage,
    setErrorMessage,
  } = useMessages();

  const [content, setContent] = useState('');

  if (loading) return <p>Loading...</p>;
  if (error) return <p>Error :</p>;

  return (
    <div>
      <ToastContainer/>
      <MessageList data={data} />
      <MessageInput
        content={content}
        setContent={setContent}
        handleAddMessage={() => handleAddMessage(content)}
        errorMessage={errorMessage}
        setErrorMessage={setErrorMessage}
      />
    </div>
  );
};

export default Messages;
