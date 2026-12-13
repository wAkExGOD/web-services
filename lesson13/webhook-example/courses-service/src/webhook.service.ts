import { Injectable, Logger } from '@nestjs/common';
import fetch from 'node-fetch';
import * as crypto from 'crypto';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);
  private secret = process.env.WEBHOOK_SECRET || 'secret';

  async send(url: string, body: Record<string, any>) {
    if (!url) return;

    const payload = JSON.stringify(body);
    const signature = crypto.createHmac('sha256', this.secret).update(payload).digest('hex');

    const headers = {
      'Content-Type': 'application/json',
      'X-Signature': signature,
    };

    try {
      const res = await fetch(url, { method: 'POST', headers, body: payload });
      if (res.ok) {
        this.logger.log(`Webhook sent to ${url}`);
      } else {
        this.logger.warn(`Webhook error: ${res.status}`);
      }
    } catch (e:any) {
      this.logger.error(`Webhook not delivered: ${e.message}`);
    }
  }
}
