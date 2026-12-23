// Side quests, tarot look (v2.11): the markup for offers, the held card, an
// Ordeal's boons and the Ledger's reading. Synthetic states; markup only.
const assert=require('node:assert/strict');
const {runtime}=require('./runtime.cjs');
const app=runtime();
app.run(`
  var s=initialRunState({region:'Cerulean Coast · DLC',severity:'standard',includeDlc:true,playerNames:['Chorg','Morg']});
  s.createdBy='test';
  s.history=[{name:'Dancer of Ranah',region:'Cerulean Coast · DLC'}];
  var offers=tcQuestOffers(s,'chase');
`);
const has=(expr,re,msg)=>assert.match(app.run(expr),re,msg);
const lacks=(expr,re,msg)=>assert.doesNotMatch(app.run(expr),re,msg);

// Offers: all three cards in one sideways deal, the middle one in focus.
app.run(`tcQuestFocus=null;var board=tcQuestBoardMarkup(s);`);
has('board',/Draw a Writ/);
has('board',/data-quest-deal/);
assert.equal((app.run('board').match(/data-quest-card=/g)||[]).length,3,'every offer is its own card in the deal');
assert.equal((app.run('board').match(/data-quest-take=/g)||[]).length,3,'each card can be taken');
lacks('board',/tc-tarot-side/,'no side cards behind any more');
has('board',new RegExp(`data-quest-focus="${app.run('offers[1].id')}" aria-pressed="true"`),'the middle offer is in focus by default');
app.run(`tcQuestFocus=offers[2].id;var board2=tcQuestBoardMarkup(s);`);
has('board2',new RegExp(`data-quest-focus="${app.run('offers[2].id')}" aria-pressed="true"`),'focus follows the card turned to');
has('board2',/Accept the Ordeal/);
has('board2',/<details class="tc-tarot-steps"><summary>What it takes · \d+<\/summary><ul class="tc-quest-steps">/,'a dealt Ordeal folds its steps away');
app.run(`tcQuestFocus='no-such-card';`);
has('tcQuestBoardMarkup(s)',new RegExp(`data-quest-focus="${app.run('offers[1].id')}" aria-pressed="true"`),'a stale focus falls back to the middle card');
has('tcQuestBoardMarkup(s)',/Reshuffle the deck/);
app.run(`var heldO=tcBuildTakeQuest(s,'chase',offers[2].id,'Chase');`);
has('tcQuestBoardMarkup(heldO)',/<\/div>\s*<ul class="tc-quest-steps">|<p class="tc-quest-task">[^<]*<\/p><ul class="tc-quest-steps">/,'the held card shows its steps open');
lacks('tcQuestBoardMarkup(heldO)',/tc-tarot-steps/);

// Holding a card: Fulfilled and Cast aside, the partner as a tag.
app.run(`var t=tcBuildTakeQuest(s,'chase',offers[1].id,'Chase');var m=tcBuildTakeQuest(t,'morgan',tcQuestOffers(t,'morgan')[0].id,'Morgan');`);
has('tcQuestBoardMarkup(m)',/Your Card/);
has('tcQuestBoardMarkup(m)',/data-quest-done[^>]*>Fulfilled</);
has('tcQuestBoardMarkup(m)',/data-quest-drop[^>]*>Cast aside</);
has('tcQuestBoardMarkup(m)',/class="tc-tarot-tag /,'the partner\'s card shows as a tag');
has('tcQuestBoardMarkup(m)',/Fulfilling pays 3 Favor/);
lacks('tcQuestTagMarkup(m,"morgan")',/data-quest-(done|drop)/,'no buttons on the partner\'s card');

// An Ordeal fulfilled: three boons, nothing chosen until tapped.
app.run(`
  var o=tcBuildTakeQuest(s,'chase',offers[2].id,'Chase');
  var oc=tcBuildClaimOrdeal(o,'chase','Chase',tcOrdealCandidates(o));
  tcQuestBoon=null;var boons=tcQuestBoardMarkup(oc);
`);
has('boons',/Three Boons Turned/);
assert.equal((app.run('boons').match(/data-quest-boon=/g)||[]).length,3);
has('boons',/data-quest-pick=""\s*disabled/,'Take is disabled until a boon is chosen');
app.run(`tcQuestBoon={id:oc.sideQuests.active.chase.id,i:2};var chosen=tcQuestBoardMarkup(oc);`);
has('chosen',/data-quest-pick="2"/);
has('chosen',/aria-checked="true" class="tc-tarot-boon chosen" data-quest-boon="2"/);
has('chosen',new RegExp(app.run('oc.sideQuests.active.chase.claim.candidates[2].reward.label').replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'the chosen boon is named on the button');
app.run(`tcQuestBoon={id:'another-quest',i:1};`);
has('tcQuestBoardMarkup(oc)',/data-quest-pick=""\s*disabled/,'a choice from another quest does not carry over');

// Ledger: upright kept, reversed dropped, burnt left; Favor tallied.
app.run(`
  var l=structuredClone(s);
  l.sideQuests={active:{chase:null,morgan:null},rerolls:{},log:[
    {id:'CC-E4',title:'Pot Shopping',tier:'errand',region:'Cerulean Coast · DLC',slot:'morgan',player:'Morg',outcome:'done',reward:'+1 Favor'},
    {id:'CC-L6',title:'Down the Hole',tier:'labor',region:'Cerulean Coast · DLC',slot:'chase',player:'Chorg',outcome:'dropped',reward:''},
    {id:'CC-O1',title:'Rancor, Homemade',tier:'ordeal',region:'Cerulean Coast · DLC',slot:'chase',player:'Chorg',outcome:'done',reward:'+2 Smithing Favor'},
    {id:'AW-E1',title:'Something',tier:'errand',region:'Abyssal Woods · DLC',slot:'morgan',player:'Morg',outcome:'left',reward:''}
  ]};
  var led=tcQuestLedgerMarkup(l);
`);
has('led',/<dt>Kept<\/dt><dd>2<\/dd>/);
has('led',/<dt>Reversed<\/dt><dd>1<\/dd>/);
has('led',/<dt>Burnt<\/dt><dd>1<\/dd>/);
has('led',/<dt>Favor<\/dt><dd>\+3<\/dd>/,'+1 Favor and +2 Smithing Favor add up');
has('led',/tc-tarot-mini labor reversed/);
has('led',/tc-tarot-mini errand burnt/);
assert.ok(app.run('led').indexOf('Abyssal Woods')<app.run('led').indexOf('Cerulean Coast'),'newest region first');
has('led',/class="tc-quest-log tc-tarot-log"/,'still the quest log the Dossier filter hides');
assert.equal(app.run('tcQuestLedgerMarkup(s)'),'','no log, no section');
console.log('quest tarot: ok');
