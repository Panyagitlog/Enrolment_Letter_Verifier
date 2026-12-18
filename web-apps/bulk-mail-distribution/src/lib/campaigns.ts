import { supabase } from './supabase';
import type { MailApp } from './apps';

export interface Campaign { id: string; app_type: MailApp['id']; status: string; created_at: string; updated_at: string; queued_at: string | null; input_total: number | null; persisted_validation_total: number; total: number; accepted: number; failed: number; unknown: number; cancelled: number; remaining: number; retries: number }
export interface Recipient { id: string; campaign_id: string; identifier: string; student_name: string; email: string; document_path: string; attachment_sha256: string; status: string; retry_count: number; provider_message_id: string | null; error_message: string | null; created_at: string; updated_at: string }
export interface CampaignEvent { id: string; campaign_id: string; event_type: string; message: string; created_at: string }
export interface ValidationRow { campaign_id: string; ordinal: number; identifier: string; student_name: string; email: string; whatsapp_mobile: string; original_filename: string; attachment_sha256: string | null; validation_status: string; validation_reason: string }

// PostgREST normally caps responses at 1,000 rows. Fetch every page for accurate reports.
export async function fetchRecipients(campaignId: string): Promise<Recipient[]> {
  const rows: Recipient[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase.from('dmcfs_campaign_recipients').select('*').eq('campaign_id', campaignId).order('id').range(start, start + 999);
    if (error) throw error;
    rows.push(...(data as Recipient[]));
    if (data.length < 1000) return rows;
  }
}

export async function fetchValidationRows(campaignId: string): Promise<ValidationRow[]> {
  const rows: ValidationRow[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase.from('dmcfs_campaign_validation_rows').select('*').eq('campaign_id', campaignId).order('ordinal').range(start, start + 999);
    if (error) throw error;
    rows.push(...(data as ValidationRow[]));
    if (data.length < 1000) return rows;
  }
}

export const activeStatuses = new Set(['queued', 'running', 'pausing', 'paused', 'resuming', 'stopping']);
export function recipientCounts(rows: Recipient[]) {
  const count = (statuses: string[]) => rows.filter(row => statuses.includes(row.status)).length;
  return { total: rows.length, accepted: count(['accepted', 'sent', 'delivered']), delivered: count(['delivered']), failed: count(['failed']), unknown: count(['unknown']), cancelled: count(['cancelled']), remaining: count(['pending', 'queued', 'retry', 'retry_wait', 'claimed', 'leased', 'submitting', 'sending', 'processing']), retries: rows.reduce((sum, row) => sum + (row.retry_count || 0), 0) };
}
