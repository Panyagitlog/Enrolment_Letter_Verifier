export const apps = [
 {id:'enrollment', title:'Enrollment Letters', short:'Enrollment', identifier:'Enrollment Number', endpoint:'send-emails', bucket:'enrollment-private', operatorApp:'', description:'Distribute verified student enrollment letters.', example:'DMCFSJU12345_Student Name.pdf', attachment:'Enrollment Letter (PDF)', team:'Enrolment Team'},
 {id:'jain_certificate', title:'JAIN University Certificates', short:'JAIN Certificates', identifier:'Register Number', endpoint:'send-jain-certificates', bucket:'jain-certificates-private', operatorApp:'jain', description:'Distribute university certificates to students.', example:'REGISTER12345_Student Name.pdf', attachment:'JAIN University Certificate (PDF)', team:'Certificate Distribution Team'},
 {id:'stipend_payslip', title:'Stipend Payslips', short:'Stipend Payslips', identifier:'Maxus Code', endpoint:'smooth-responder', bucket:'stipend-payslips-private', operatorApp:'stipend', description:'Distribute confidential stipend payslips.', example:'DMCWP12345_Stipend Payslip.pdf', attachment:'Stipend Payslip (PDF)', team:'Accounts Team'},
] as const;
export type MailApp = typeof apps[number];

/** Fixed route selection; never derive an endpoint from uploaded files or user text. */
export function selectApp(current:MailApp, direction:number, locked:boolean):MailApp {
  if(locked||!direction)return current;
  const position=apps.findIndex(a=>a.id===current.id);
  return apps[Math.max(0,Math.min(apps.length-1,position+Math.sign(direction)))];
}
export function getSendRequest(appId:MailApp['id'], campaignId:string, records:unknown[]) {
  const app=apps.find(a=>a.id===appId);
  if(!app)throw new Error('Unknown mail application');
  return {endpoint:app.endpoint,body:{app_type:app.id,campaign_id:campaignId,records}};
}
