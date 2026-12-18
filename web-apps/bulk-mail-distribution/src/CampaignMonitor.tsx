import { useCallback, useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download } from 'lucide-react';
import { supabase } from './lib/supabase';
import { apps, type MailApp } from './lib/apps';
import { activeStatuses, fetchRecipients, fetchValidationRows, type Campaign, type CampaignEvent } from './lib/campaigns';
import { campaignReportRows, reportIsFinal } from './lib/campaign-report';
import { workerHealthLabel, type WorkerHealth } from './lib/worker-health';

export function useCampaignList(userId: string) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [error, setError] = useState('');
  const [workerHealth, setWorkerHealth] = useState<WorkerHealth | null>(null);
  const latestHealthRequest = useRef(0);
  const refresh = useCallback(async () => {
    if (!userId) return;
    const request = ++latestHealthRequest.current;
    const startedAt = performance.now();
    const [result, health] = await Promise.all([supabase.rpc('dmcfs_campaign_summaries'), supabase.rpc('dmcfs_worker_status')]);
    if (result.error) setError(`Campaign status unavailable: ${result.error.message}`);
    else { setCampaigns(result.data as Campaign[]); setError(''); }
    if (request === latestHealthRequest.current) {
      const row = Array.isArray(health.data) ? health.data[0] : null;
      if (health.error || !row || typeof row.healthy !== 'boolean' || typeof row.worker_enabled !== 'boolean' || performance.now() - startedAt > 15000) setWorkerHealth(null);
      else setWorkerHealth({ ...row, observedAt: performance.now() } as WorkerHealth);
    }
  }, [userId]);
  useEffect(() => {
    if (!userId) { setCampaigns([]); setWorkerHealth(null); latestHealthRequest.current++; return; }
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    const channel = supabase.channel(`campaign-list-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'dmcfs_campaigns' }, () => void refresh()).subscribe();
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [userId, refresh]);
  return { campaigns, error, refresh, workerHealth };
}

export function CampaignIndicator({ campaigns, onView }: { campaigns: Campaign[]; onView: (campaign: Campaign) => void }) {
  const active = campaigns.filter(c => activeStatuses.has(c.status));
  return <div className="campaign-indicator"><strong>{active.length} active campaign{active.length === 1 ? '' : 's'}</strong>{active.map(c => { const minutes=(Date.now()-new Date(c.queued_at || c.created_at).getTime())/60000; const rate=minutes>0?Number(c.accepted)/minutes:0; return <button key={c.id} type="button" onClick={() => onView(c)}>{apps.find(a => a.id === c.app_type)?.short || c.app_type} · {c.accepted}/{c.total} accepted · {c.status.replace(/_/g, ' ')} · {rate.toFixed(1)}/min avg · View Campaign</button>; })}</div>;
}

export function CampaignMonitor({ app, campaigns, selectedId, onSelect, onRefresh, workerHealth }: { app: MailApp; campaigns: Campaign[]; selectedId: string; onSelect: (id: string) => void; onRefresh: () => Promise<void>; workerHealth: WorkerHealth | null }) {
  const available = campaigns.filter(c => c.app_type === app.id);
  const campaign = available.find(c => c.id === selectedId) || available[0];
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [error, setError] = useState('');
  const [controlBusy, setControlBusy] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [, setNow] = useState(() => performance.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(performance.now()), 5000); return () => window.clearInterval(timer); }, []);
  const refresh = useCallback(async () => {
    if (!campaign) return;
    try {
      const eventResult = await supabase.from('dmcfs_campaign_events').select('*').eq('campaign_id', campaign.id).order('created_at', { ascending: false }).limit(50);
      if (eventResult.error) throw eventResult.error;
      setEvents(eventResult.data as CampaignEvent[]); setError('');
    } catch (e) { setError(`Campaign detail unavailable: ${e instanceof Error ? e.message : String(e)}`); }
  }, [campaign?.id]);
  useEffect(() => {
    setEvents([]);
    if (!campaign) return;
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    let debounce: number | undefined;
    const scheduleRefresh = () => { window.clearTimeout(debounce); debounce = window.setTimeout(() => void refresh(), 2000); };
    const channel = supabase.channel(`campaign-detail-${campaign.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'dmcfs_campaign_events', filter: `campaign_id=eq.${campaign.id}` }, scheduleRefresh).subscribe();
    return () => { window.clearInterval(timer); window.clearTimeout(debounce); void supabase.removeChannel(channel); };
  }, [campaign?.id, refresh]);
  if (!campaign) return <div className="bg-white rounded-lg border border-slate-200 p-6"><h2 className="text-xl font-semibold">Campaign monitor</h2><p className="text-slate-600 mt-3">No persisted campaigns for this application.</p></div>;
  const counts = { total:Number(campaign.total),accepted:Number(campaign.accepted),delivered:0,failed:Number(campaign.failed),unknown:Number(campaign.unknown),cancelled:Number(campaign.cancelled),remaining:Number(campaign.remaining),retries:Number(campaign.retries) };
  const settled = counts.accepted + counts.failed + counts.unknown + counts.cancelled;
  const progress = counts.total ? Math.round(settled / counts.total * 100) : 0;
  const elapsedMinutes = (Date.now() - new Date(campaign.queued_at || campaign.created_at).getTime()) / 60000;
  const rate = elapsedMinutes > 0 ? counts.accepted / elapsedMinutes : 0;
  const eta = rate > 0 ? `${Math.ceil(counts.remaining / rate)} min (based on lifetime average)` : 'Not available';
  const workerLabel = workerHealthLabel(workerHealth, performance.now());
  const finalReport = reportIsFinal(campaign.status);
  const doControl = async (action: 'pause' | 'resume' | 'stop') => {
    if (action === 'stop' && !window.confirm(`Stop this campaign permanently? Last reported: ${counts.accepted} accepted; ${counts.remaining} remaining. In-flight requests may still settle. Emails already accepted by Resend cannot be recalled.`)) return;
    setControlBusy(true); setError('');
    try {
      const result = await supabase.rpc('dmcfs_control_campaign', { p_campaign_id: campaign.id, p_action: action });
      if (result.error) throw result.error;
      await Promise.all([onRefresh(), refresh()]);
    } catch (e) { setError(`Request could not be confirmed: ${e instanceof Error ? e.message : String(e)}. Refresh campaign status before trying again.`); }
    finally { setControlBusy(false); }
  };
  const report = async () => {
    setReportBusy(true);
    try {
      const [recipients, validation] = await Promise.all([fetchRecipients(campaign.id), fetchValidationRows(campaign.id)]);
      if (campaign.input_total === null || validation.length !== Number(campaign.input_total)) throw new Error('The saved validation report is incomplete. Do not treat this draft as a complete campaign report.');
      const rows = campaignReportRows(campaign.id, campaign.app_type, validation, recipients);
      const book = XLSX.utils.book_new();
      const context = [{ 'Campaign ID':campaign.id, 'Status at download':campaign.status, 'Downloaded at':new Date().toISOString(), 'Report type':finalReport ? 'Final report' : 'Changing snapshot', 'Report note':finalReport ? 'Campaign was in a terminal state when this report was requested.' : 'This report was assembled from multiple reads while the campaign could change. Counts and statuses may not represent one point in time.' }];
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(context), 'Report Information');
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), 'Campaign Report'); XLSX.writeFile(book, `${campaign.app_type}_${campaign.id}_${finalReport?'final_report':'snapshot'}.xlsx`);
    } catch(e) { setError(`Report unavailable: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setReportBusy(false); }
  };
  return <div className="bg-white rounded-lg border border-slate-200 p-6 space-y-4"><div className="flex items-start justify-between gap-3 flex-wrap"><div><h2 className="text-xl font-semibold">Campaign monitor</h2><p className="text-sm text-slate-500">{campaign.id} · {campaign.status.replace(/_/g, ' ')}</p></div><select aria-label="Select campaign" value={campaign.id} onChange={e => onSelect(e.target.value)} className="input-base max-w-full">{available.map(c => <option key={c.id} value={c.id}>{new Date(c.created_at).toLocaleString()} · {c.status.replace(/_/g, ' ')}</option>)}</select></div>
    {campaign.status === 'queued' && <p className="bg-blue-50 text-blue-900 rounded p-3">The campaign is queued. It is waiting for a background worker to begin processing.</p>}
    {campaign.status === 'running' && workerLabel === 'Recent heartbeat' && <p className="bg-blue-50 text-blue-900 rounded p-3">Your campaign is running securely in the background. You may refresh or close this page without interrupting email distribution.</p>}
    {activeStatuses.has(campaign.status) && workerLabel !== 'Recent heartbeat' && <p role="status" className="bg-amber-50 text-amber-900 rounded p-3">Worker health is {workerLabel.toLowerCase()}. The persisted campaign may be delayed; check worker scheduling and this monitor.</p>}
    {error && <p role="alert" className="bg-red-50 text-red-800 rounded p-3">{error}</p>}
    <div className="h-3 bg-slate-200 rounded overflow-hidden"><div className="h-full bg-blue-600" style={{ width: `${progress}%` }} /></div><p className="text-sm text-slate-600">{progress}% settled · {counts.total} recipients · {counts.accepted} accepted by Resend · Confirmed deliveries: unavailable · {counts.failed} failed · {counts.unknown} unknown · {counts.remaining} remaining · {counts.cancelled} cancelled · {counts.retries} retries</p><p className="text-sm text-slate-600">Average accepted rate: {rate.toFixed(1)}/min · Estimated remaining: {eta} · Background worker status: {workerLabel}</p><p className="text-xs text-slate-500">A recent heartbeat confirms only a recent worker invocation, not future scheduler availability. Confirmed delivery tracking is not configured. Unknown results require review; they are not automatically retried. The campaign report includes saved validation-held rows and queued recipients.</p>
    <p className="text-sm text-slate-600">{finalReport ? 'Final report: the campaign is in a terminal state.' : 'Snapshot: this campaign may change while the report is assembled from multiple reads; its rows may not reflect one point in time.'}</p><p className="text-sm text-slate-600">Saved validation rows: {campaign.persisted_validation_total} / {campaign.input_total ?? 'not yet recorded'}</p><div className="flex flex-wrap gap-3"><button className="btn-secondary" disabled={controlBusy || !['queued','running','resuming'].includes(campaign.status)} onClick={() => void doControl('pause')}>Pause</button><button className="btn-secondary" disabled={controlBusy || campaign.status !== 'paused'} onClick={() => void doControl('resume')}>Resume</button><button className="px-4 py-2 rounded-lg bg-red-700 text-white font-medium disabled:opacity-50" disabled={controlBusy || !activeStatuses.has(campaign.status) || campaign.status === 'stopping'} onClick={() => void doControl('stop')}>Stop Campaign</button><button className="btn-secondary flex items-center gap-2" disabled={reportBusy} onClick={() => void report()}><Download size={16}/> {finalReport ? 'Download Final Report' : 'Download Snapshot'}</button></div>
    <div><h3 className="font-semibold">Activity timeline</h3>{events.length ? <ul className="mt-2 space-y-1 text-sm text-slate-600">{events.map(e => <li key={e.id}>{new Date(e.created_at).toLocaleString()} · {e.message || e.event_type}</li>)}</ul> : <p className="text-sm text-slate-500">No activity events available.</p>}</div>
  </div>;
}
