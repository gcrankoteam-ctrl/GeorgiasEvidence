import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../appscript/LateHandover.gs',import.meta.url),'utf8');
test('late handover confirmation protects recipient and does not resend a recorded delivery',()=>{
 let sends=0,created=0,delivered;
 const c={next:{name:'Example'},helpers:{},recipientKey:'a'.repeat(64),key:'test',state:'',scheduled:'sent'};
 const scope={SUPPORT_WEB_REQUEST_:null,Error,NIGHT_plan_:(_,__,batch)=>({mail:batch}),SUPPORT_APP_createDayLink_:()=>{created++;return 'https://example.test';},NIGHT_once_:(_,mail)=>{sends++;delivered=mail;},};
 runInNewContext(src,scope);
 assert.throws(()=>scope.NIGHT_lateContext_('2026-12-08','b'.repeat(64),['Recorded'],true),/Owner access/);
 scope.NIGHT_lateContext_=()=>c;
 const preview=scope.SUPPORT_APP_personalLateHandoverPreview_('2026-12-08','b'.repeat(64),['Recorded'],true);
 assert.equal(preview.scheduled,'sent');assert.equal(sends,0);assert.equal(created,0);
 assert.throws(()=>scope.SUPPORT_APP_personalLateHandoverSend_('2026-12-08','b'.repeat(64),['Recorded'],true,'changed'),/changed/);
 c.scheduled='check_delivery';assert.throws(()=>scope.SUPPORT_APP_personalLateHandoverSend_('2026-12-08','b'.repeat(64),['Recorded'],true,c.recipientKey),/previous email delivery/);
 c.scheduled='sent';assert.equal(scope.SUPPORT_APP_personalLateHandoverSend_('2026-12-08','b'.repeat(64),['Recorded'],true,c.recipientKey,'#597eb6').sent,true);assert.equal(sends,1);assert.equal(delivered.shade,'#597eb6');
 c.state='sent';assert.equal(scope.SUPPORT_APP_personalLateHandoverSend_('2026-12-08','b'.repeat(64),['Recorded'],true,c.recipientKey).alreadySent,true);assert.equal(sends,1);
});

test('late email preview accepts complete written notes longer than a thousand characters', () => {
  const date = '2026-12-08';
  const cut = Date.parse(date + 'T10:00:00Z');
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [cut + 60000])); }
  }
  const owner = src.match(/SUPPORT_WEB_REQUEST_\.email\s*!==\s*'([^']+)'/)[1];
  const scope = {
    SUPPORT_WEB_REQUEST_: {email: owner},
    Date: FixedDate,
    NIGHT_day_: () => date,
    Utilities: {parseDate: () => new Date(cut), DigestAlgorithm: {}, Charset: {}, computeDigest: () => Array(32).fill(1)},
    SpreadsheetApp: {openById: () => ({})}, SUPPORT_APP_SHEET_ID: 'test-sheet',
    NDIA_APP: {nightHelpers_: () => ({
      next: () => ({name: 'Example', visitors: [{name: 'Example'}]}), address: () => 'example@example.test'
    })},
    PropertiesService: {getScriptProperties: () => ({getProperty: () => null})}
  };
  runInNewContext(src, scope);
  const longParagraph = 'A written detail. '.repeat(70) + 'Last line.';
  const preview = scope.SUPPORT_APP_personalLateHandoverPreview_(date, 'b'.repeat(64), ['First line.', longParagraph], false);
  assert.equal(preview.recipient, 'Example');
  assert.equal(preview.alreadySent, false);
});
