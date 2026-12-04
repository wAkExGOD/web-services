import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { join } from 'path';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { UsersModule } from './users/users.module';
import { PostsModule } from './posts/posts.module';
import { pubSubProvider } from './pubsub.provider';
import { DateTimeScalar } from './common/scalars/date-time.scalar';
import { PubSubModule } from './pubsub/pubsub.module';
 
@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: join(process.cwd(), 'schema.gql'),
      playground: true,
      subscriptions: { 
        'graphql-ws': true,
        'subscriptions-transport-ws': true,
      },
      sortSchema: true,
    }),
    PubSubModule,
    UsersModule,
    PostsModule,
  ],
  providers: [pubSubProvider, DateTimeScalar],
})
export class AppModule {}
