export interface EmailInlineAttachment {
  filename: string;
  contentType: string;
  contentId: string;
  contentBytes: string; // Base64-encoded attachment content
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
  inlineAttachments?: EmailInlineAttachment[];
}

export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    readonly attempts: { graph?: string; smtp?: string },
  ) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}
