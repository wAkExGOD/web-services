import { Module } from '@nestjs/common';
import { PostsService } from './posts.service';
import { PostsResolver } from './posts.resolver';
import { PubSubModule } from '../pubsub/pubsub.module';

@Module({
  imports: [PubSubModule],
  providers: [PostsService, PostsResolver],
  exports: [PostsService],
})
export class PostsModule {} 