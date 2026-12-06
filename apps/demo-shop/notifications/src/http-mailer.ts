import type { Mail, Mailer } from './notify-customer.ts';

export class HttpMailer implements Mailer {
  private readonly mailApiUrl: string;

  constructor(mailApiUrl: string) {
    this.mailApiUrl = mailApiUrl;
  }

  async send(mail: Mail): Promise<void> {
    const response = await fetch(`${this.mailApiUrl}/mailer/v1/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: mail.to, kind: mail.template, fields: mail.variables }),
    });
    if (!response.ok) throw new Error(`the mail provider refused the mail: HTTP ${response.status}`);
  }
}
