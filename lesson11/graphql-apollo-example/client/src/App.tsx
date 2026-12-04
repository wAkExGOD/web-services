import React from 'react';
import { client } from './apolloClient';
import { ApolloProvider } from '@apollo/client';
import Messages from './modules/message/Messages';

const App: React.FC = () => (
  <ApolloProvider client={client}>
    <div className='app-wrapper'>
      <h1>Chat App with GraphQL Subscriptions</h1>
      <Messages />
    </div>
  </ApolloProvider>
); 

export default App;