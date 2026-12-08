const fs=require('node:fs');let s=fs.readFileSync('scripts/test-input-browser.cjs','utf8');const add=`
 for(const width of [320,360]) {
 await page.setViewportSize({width,height:740});await page.goto(url+'?screen=settings');
 const input=page.getByRole('textbox',{name:'시작 칩',exact:true});await input.fill('1000001');await input.press('Enter');
 const error=page.getByText('100~1,000,000칩, 빅 블라인드의 10배 이상이어야 해요.');await error.waitFor();
 const note=page.getByText('100~1,000,000 · 빅 블라인드의 10배 이상',{exact:true});
 const rects={width,note:await note.boundingBox(),error:await error.boundingBox(),input:await input.boundingBox()};
 for(const r of [rects.note,rects.error,rects.input])assert.ok(r.x>=0&&r.x+r.width<=width+1,JSON.stringify(rects));
 assert.ok(rects.note.y+rects.note.height<=rects.input.y+1);assert.ok(rects.input.y+rects.input.height<=rects.error.y+1);
 console.log('settings-layout',JSON.stringify(rects));await page.screenshot({path:path.join(out,'settings-'+width+'.png')});
 await input.fill('1000000');await input.press('Enter');await page.waitForFunction(()=>actions.length===1);assert.equal(await page.evaluate(()=>actions[0].startingChips),1000000);
 }
`;
s=s.replace('assert.deepEqual(errors,[]);console.log',add+'assert.deepEqual(errors,[]);console.log');fs.writeFileSync('scripts/audit-settings.cjs',s);
