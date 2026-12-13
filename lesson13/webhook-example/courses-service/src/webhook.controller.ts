import { Controller, Post, Body, Logger } from '@nestjs/common';

@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  @Post('course')
  handleIncoming(@Body() payload: any) {
    this.logger.log(`Get an external webhook: ${JSON.stringify(payload)}`);
    return { received: true };
  }
}
