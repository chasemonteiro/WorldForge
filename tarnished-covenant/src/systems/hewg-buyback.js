/* --- Hewg buys back ---
   Covenant documents that Hewg's Surplus sells can be traded back to him for
   half their price, rounded down, while the Surplus is open. No limit. Only
   shop documents: reward-only items (Vetoes, Blank Amendments, tickets, Writs,
   Masterwork credits) are not bought back.
   A sale goes through commit() like a purchase: built from the latest saved
   state, revision-checked, and recorded once on smithing.shopLog as
   {id, item, sold:qty, pay, cost:0, by, at, detail}. cost stays 0 so nothing
   reads a sale as money spent. */
const TC_BUYBACK_FIELDS={appeal:'appealWaivers',clemency:'clemencies',joint:'jointAppeals',chaos:'chaosRefreshes',rite:'riteRefreshes',freeboss:'freeBossKills'};
const TC_BUYBACK_PLURALS={appeal:'Appeal Waivers',clemency:'Letters of Clemency',joint:'Joint Appeals',chaos:'Chaos Refreshes',rite:'Rite Refreshes',freeboss:'Sanctioned Boss Kills'};
function tcBuybackPrice(itemId){const item=tcShopItem(itemId);return item&&Object.hasOwn(TC_BUYBACK_FIELDS,itemId)?Math.floor(item.cost/2):0;}
function tcBuybackHeld(state,itemId){const f=Object.hasOwn(TC_BUYBACK_FIELDS,itemId)?TC_BUYBACK_FIELDS[itemId]:null;return f?Math.max(0,Math.floor(Number(smithingData(state)[f])||0)):0;}
function tcBuybackLabel(itemId,qty){const item=tcShopItem(itemId);if(!item)return '';return qty>1?`${qty} ${TC_BUYBACK_PLURALS[itemId]||item.label}`:`${/^[AEIOU]/.test(item.label)?'an':'a'} ${item.label}`;}
// Builds a sale from the latest saved state. Returns null when it no longer applies.
function tcBuildShopSale(latest,saleId,itemId,qty,actor){
  if(!latest||!saleId)return null;
  const item=tcShopItem(itemId),pay=tcBuybackPrice(itemId);if(!item||pay<1)return null;
  const count=Number(qty);if(!Number.isInteger(count)||count<1)return null;
  if(!tcShopOpen(latest)||tcShopBusy(latest))return null;
  if(tcShopLog(latest).some(entry=>entry?.id===saleId))return null;
  const field=TC_BUYBACK_FIELDS[itemId],sm=smithingData(latest),held=tcBuybackHeld(latest,itemId);
  if(held<count)return null;
  const next=tcShopCopy(latest),total=pay*count;
  next.smithing[field]=held-count;
  next.smithing.favor=sm.favor+total;
  tcShopRecord(next,{id:saleId,item:item.id,sold:count,pay:total,cost:0,by:actor,at:new Date().toISOString(),detail:count>1?`${count} ${TC_BUYBACK_PLURALS[itemId]}`:item.label});
  next.lastAction=`${actor} sold ${tcBuybackLabel(itemId,count)} back to Hewg for ${total} Favor.`;
  return next;
}
function tcShopLogLine(e,state){
  const who=personalizePlayers(e?.by||'',state),what=e?.detail||tcShopItem(e?.item)?.label||e?.item||'';
  return e?.sold?`${who} sold ${what} back for ${Number(e.pay)||0} Favor.`:`${who} bought ${what} for ${Number(e?.cost)||0} Favor.`;
}
async function tcShopSellCommit(itemId,qty){
  if(tcShopBusyClick)return null;
  const saleId='sell-'+(crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)),actor=playerName();
  const build=latest=>tcBuildShopSale(latest,saleId,itemId,qty,actor);
  const staged=build(run.state);
  if(!staged){setToast('That trade is no longer available.');return null;}
  tcShopBusyClick=true;
  try{
    const saved=await commit(staged,{retryBuilder:build,successToast:`Sold to Hewg: +${tcBuybackPrice(itemId)*qty} Favor.`});
    if(!saved)return null;
    return tcShopLog(run.state).find(e=>e.id===saleId)||null;
  }finally{tcShopBusyClick=false;}
}
function tcOpenSellConfirm(itemId){
  const state=run?.state,item=tcShopItem(itemId),pay=tcBuybackPrice(itemId),held=tcBuybackHeld(state,itemId);
  if(!item||pay<1)return;
  if(!held)return setToast(`You hold no ${TC_BUYBACK_PLURALS[itemId]}.`);
  if(!tcShopOpen(state))return setToast('Hewg’s Surplus isn’t open yet.');
  if(tcShopBusy(state))return setToast('Resolve the shared Covenant reward first.');
  let qty=1;const favor=smithingData(state).favor;
  const el=tcStrategicOverlay(`Sell to Hewg`,`<div class="tc-sell">
      <span class="tc-forge-seal">${tcForgeSigil(itemId)}</span>
      <p class="tc-sell-what">${h(item.label)}<small>You hold ${held}. Hewg pays ${pay} Favor each, half what he charges.</small></p>
      <div class="tc-sell-qty"><button type="button" data-sell-step="-1" aria-label="One fewer">−</button><b data-sell-qty>1</b><button type="button" data-sell-step="1" aria-label="One more">+</button></div>
      <p class="tc-sell-sum" data-sell-sum></p>
    </div>${typeof tcQuip==='function'?tcQuip('Hewg turns it over twice and pays half. He calls that generous.'):''}`,`<button type="button" class="btn gold" data-sell-confirm></button>`);
  el.querySelector('.tc-kicker').textContent='Hewg’s Surplus';
  const go=el.querySelector('[data-sell-confirm]');
  const draw=()=>{
    el.querySelector('[data-sell-qty]').textContent=String(qty);
    el.querySelector('[data-sell-sum]').textContent=`Favor ${favor} → ${favor+pay*qty}. ${held-qty} left after.`;
    go.textContent=`Sell ${qty>1?qty:'one'} for ${pay*qty} Favor`;
    el.querySelector('[data-sell-step="-1"]').disabled=qty<=1;
    el.querySelector('[data-sell-step="1"]').disabled=qty>=held;
  };
  draw();
  el.querySelectorAll('[data-sell-step]').forEach(b=>b.addEventListener('click',()=>{qty=Math.max(1,Math.min(held,qty+Number(b.dataset.sellStep)));draw();}));
  go.addEventListener('click',async()=>{
    el.querySelectorAll('button').forEach(b=>{b.disabled=true;});
    await tcShopSellCommit(itemId,qty);
    el.remove();
  });
}
document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-shop-sell]');if(!btn||btn.disabled)return;
  event.preventDefault();tcOpenSellConfirm(btn.dataset.shopSell);
});

// Forge: a "Hewg buys back" shelf under the sealed lot, and sales in the log.
function tcForgeBuybackMarkup(state){
  const held=Object.keys(TC_BUYBACK_FIELDS).map(id=>({id,item:tcShopItem(id),n:tcBuybackHeld(state,id)})).filter(x=>x.item&&x.n>0);
  if(!held.length)return `<h4 class="tc-forge-h">Hewg buys back</h4><p class="tc-forge-sell-empty">Nothing to sell. Hewg buys back any document from his shelf at half what he charges.</p>`;
  const busy=tcShopBusy(state);
  return `<h4 class="tc-forge-h">Hewg buys back</h4>
    <p class="tc-forge-sell-help">Half price for anything from his shelf you won’t use.</p>
    <div class="tc-forge-docs tc-forge-sell">${held.map(({id,item,n})=>`<button type="button" class="tc-forge-ware doc sell ware-${id}" data-shop-sell="${id}" ${busy?'disabled':''}>
      <span class="tc-forge-seal">${tcForgeSigil(id)}<b class="tc-sell-count">${n}</b></span>
      <strong>${h(item.label)}</strong>
      <span class="tc-forge-price">pays <b>${tcBuybackPrice(id)}</b></span>
      ${busy?'<em>Resolve the shared reward first.</em>':''}
    </button>`).join('')}</div>`;
}
const tcForgeShopMarkupBeforeBuyback=tcForgeShopMarkup;
tcForgeShopMarkup=function(state){
  let html=tcForgeShopMarkupBeforeBuyback(state);
  const last=tcShopLog(state).slice(-3).reverse();
  const recentAt=html.indexOf('<div class="tc-forge-recent">');
  if(recentAt>=0)html=html.slice(0,recentAt);
  return `${html}${tcForgeBuybackMarkup(state)}${last.length?`<div class="tc-forge-recent"><h4 class="tc-forge-h">At the counter lately</h4>${last.map(e=>`<p>${h(tcShopLogLine(e,state))}</p>`).join('')}</div>`:''}`;
};
// The Ledger's Surplus markup shows the log too.
const tcShopMarkupBeforeBuyback=tcShopMarkup;
tcShopMarkup=function(state,options={}){
  const html=tcShopMarkupBeforeBuyback(state,options);
  if(!tcShopLog(state).slice(-3).some(e=>e?.sold))return html;
  const at=html.indexOf('<div class="tc-shop-log">');if(at<0)return html;
  const end=html.indexOf('</div>\n  </div>',at);
  const lines=tcShopLog(state).slice(-3).reverse().map(e=>`<div>${h(tcShopLogLine(e,state))}</div>`).join('');
  return end<0?html:`${html.slice(0,at)}<div class="tc-shop-log">${lines}${html.slice(end)}`;
};
// Satchel: each shop document offers a trade-in under its own actions.
const tcSatchelCardBeforeBuyback=tcSatchelCard;
tcSatchelCard=function(item){
  const html=tcSatchelCardBeforeBuyback(item),state=run?.state;
  const pay=tcBuybackPrice(item?.id);
  if(!pay||!state||!(Number(item.count)>0)||!tcShopOpen(state))return html;
  const sell=`<button type="button" class="tc-satchel-sell" data-shop-sell="${h(item.id)}" ${tcShopBusy(state)?'disabled':''}>Sell to Hewg · ${pay} each</button>`;
  return html.replace(/<\/div>\s*<\/div>\s*$/,`</div>${sell}</div>`);
};
/* --- End Hewg buys back --- */
