import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../public/auth.js',import.meta.url),'utf8');
const {signedInDestination}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('normal sign in takes only the verified owner directly to My Day',async()=>{
 assert.equal(await signedInDestination('',async()=>true),'/app.html?view=my-day#personal');
 assert.equal(await signedInDestination('?view=personal',async()=>true),'/app.html#personal');
 assert.equal(await signedInDestination('?view=my-day',async()=>true),'/app.html?view=my-day#personal');
 assert.equal(await signedInDestination('',async()=>false),'/app.html');
 assert.equal(await signedInDestination('',async()=>{throw Error('Unavailable')}),'/app.html');
 assert.equal(await signedInDestination('?view=support',async()=>true),'/app.html#support');
 assert.equal(await signedInDestination('?view=note&noteRow=8',async()=>true),'/note.html?noteRow=8');
 assert.match(await signedInDestination('?view=shift&date=2026-12-09&worker=Test',async()=>true),/#submit$/);
});
