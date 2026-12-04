import { useState } from 'react';
import { useQuery, useMutation, useSubscription } from '@apollo/client';
import { gql } from '@apollo/client';
import { toast } from 'react-toastify';
import {
  GET_MESSAGES,
  ADD_MESSAGE,
  MESSAGE_ADDED,
} from '../graphql/operations';

export const useMessages = () => {
  const [errorMessage, setErrorMessage] = useState('');
  const { data, loading, error } = useQuery(GET_MESSAGES, {
    fetchPolicy: 'cache-and-network',
  });

  const [addMessage] = useMutation(ADD_MESSAGE, {
    onCompleted: () => {
      toast.success('Message added successfully!');
    },
  });

  useSubscription(MESSAGE_ADDED, {
    onData: ({ client, data: subscriptionData }) => {
      client.cache.modify({
        fields: {
          messages(existingMessages = []) {
            const newMessageRef = client.cache.writeFragment({
              data: subscriptionData.data.messageAdded,
              fragment: gql`
                fragment NewMessage on Message {
                  id
                  content
                }
              `,
            });
            return [...existingMessages, newMessageRef];
          },
        },
      });
    },
  });

  const handleAddMessage = (content: string) => {
    if (!content.trim()) {
      setErrorMessage('Message cannot be empty. Please enter your message.');
      return;
    }
    addMessage({ variables: { content } });
    setErrorMessage('');
  };

  return {
    data,
    loading,
    error,
    errorMessage,
    handleAddMessage,
    setErrorMessage,
  };
};
