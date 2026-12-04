import React from 'react';
import Button from '../../components/Button/Button';
import Alert from '../../components/Alert/Alert';

const MessageInput: React.FC<{ 
  content: string,
  setContent: (content: string) => void,
  handleAddMessage: (content: string) => void,
  errorMessage: string,
  setErrorMessage: (message: string) => void
}> = ({ content, setContent, handleAddMessage, errorMessage }) => {
  const handleSubmit = () => {
    handleAddMessage(content);
    setContent('');
  };

  return (<>
    <div>
      <input
        type="text"
        value={content}
        onChange={e => setContent(e.target.value)}
      />
      <Button label='Add Message' onClick={handleSubmit} />
    </div>
    <div>
      {errorMessage && (
        <Alert message={errorMessage} />
      )}
    </div>
  </>
  );
};

export default MessageInput;
