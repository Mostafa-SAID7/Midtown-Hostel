import crypto from 'crypto';

export interface PaymentIntentRequest {
  bookingReference: string;
  amount: number;
  currency: string;
  idempotencyKey: string;
}

export interface PaymentIntentResult {
  provider: string;
  configured: boolean;
  status: 'pending_manual' | 'requires_action';
  providerIntentId: string | null;
  message: string;
}

export interface PaymentProviderAdapter {
  readonly providerName: string;
  isConfigured(): boolean;
  createPaymentIntent(req: PaymentIntentRequest): Promise<PaymentIntentResult>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean;
}

export class ManualConfirmationPaymentProvider implements PaymentProviderAdapter {
  readonly providerName = 'manual';

  isConfigured(): boolean {
    return true;
  }

  async createPaymentIntent(req: PaymentIntentRequest): Promise<PaymentIntentResult> {
    return {
      provider: this.providerName,
      configured: false,
      status: 'pending_manual',
      providerIntentId: `manual_${req.bookingReference}`,
      message: 'Online gateway is not configured; reservation recorded for front-desk confirmation or payment on arrival.',
    };
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
    const secret = process.env['PAYMENT_WEBHOOK_SECRET'];
    if (!secret || !signatureHeader) return false;
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(signatureHeader);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  }
}

export function getPaymentProvider(): PaymentProviderAdapter {
  return new ManualConfirmationPaymentProvider();
}

export interface ChannelManagerStatus {
  provider: string;
  configured: boolean;
  capabilities: string[];
  message: string;
}

export class BookingComChannelAdapter {
  getStatus(): ChannelManagerStatus {
    const configured = Boolean(process.env['CHANNEL_MANAGER_API_KEY']);
    return {
      provider: 'booking_com_pms_adapter',
      configured,
      capabilities: ['inventory_push', 'rate_sync', 'reservation_pull'],
      message: configured
        ? 'Channel manager API key detected; adapter ready for certified partner sync.'
        : 'Public Booking.com listing URL does not expose live API access. Configure CHANNEL_MANAGER_API_KEY from a certified connectivity partner to enable two-way inventory sync.',
    };
  }
}

export const channelManagerAdapter = new BookingComChannelAdapter();
