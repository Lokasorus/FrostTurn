import { whatsApp } from '../src/domain/grower-text.ts';

export interface NotificationPort {
  available: boolean;
  link(phone: string | undefined, message: string): string | null;
}

export class WhatsAppLinkAdapter implements NotificationPort {
  readonly available = true;
  link(phone: string | undefined, message: string) { return whatsApp(phone, message); }
}

export class AwsSmsDltAdapter implements NotificationPort {
  readonly available = false;
  readonly reason = 'Direct SMS requires India DLT registration, a PEID, sender ID, provider chain, and approved template IDs.';
  link() { return null; }
}
