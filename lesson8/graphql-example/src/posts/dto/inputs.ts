import { InputType, Field } from '@nestjs/graphql';

@InputType()
export class CreatePostInput {
  @Field() text: string;
  @Field(() => String, { nullable: true }) attachedUrl?: string;
}
 