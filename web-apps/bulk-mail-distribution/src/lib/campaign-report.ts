import type { Recipient, ValidationRow } from './campaigns';

export function reportIsFinal(status: string): boolean {
  return ['stopped', 'completed', 'completed_with_errors'].includes(status);
}

/** Preserve source ordinals: identifiers can repeat in held input rows. */
export function campaignReportRows(campaignId: string, appType: string, validation: ValidationRow[], recipients: Recipient[]) {
  const byIdentifier = new Map(recipients.map(row => [row.identifier, row]));
  return validation.map(row => {
    const recipient = row.validation_status === 'matched' ? byIdentifier.get(row.identifier) : undefined;
    return {
      'Source Row': row.ordinal,
      'Campaign ID': campaignId,
      Application: appType,
      Identifier: row.identifier,
      'Student Name': row.student_name,
      Email: row.email,
      'WhatsApp Mobile': row.whatsapp_mobile,
      PDF: row.original_filename,
      'Attachment SHA-256': row.attachment_sha256,
      Validation: row.validation_status,
      Status: row.validation_status === 'matched' ? (recipient?.status ?? 'not persisted for sending') : 'held',
      Reason: row.validation_reason || recipient?.error_message || '',
      'Retry Count': recipient ? Math.max(0, recipient.retry_count - 1) : 0,
      'Provider ID': recipient?.provider_message_id || '',
      Updated: recipient?.updated_at || '',
    };
  });
}
