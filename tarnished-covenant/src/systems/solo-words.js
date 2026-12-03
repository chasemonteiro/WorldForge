/* --- Solo wording ---
   Chaos, rites and debts are written for two Tarnished. In a solo Covenant the
   same text is stored (so tiers, families and repeat checks keep working) and
   only rewritten for display. Entries that need a second person are never
   dealt in solo: tcSoloNeedsTwo() filters them out of every pool. */
const TC_SOLO_NEEDS_TWO=/opposite sides?|each other|survivor|the other\b|other player|alternate|solo window|healing union|only one player|aggro swap|whoever|pass the boss|team wipe|personal space|side by side|while the other|both players are (?:hit|below)|both players have|chase or morgan|only chase|only morgan|chase may not|morgan may not|for chase|for morgan|one player (?:must )?point|crouches|until one player|if one player dies|either player has already|if either player dies|the next player hit|a player must disengage|shared cup|the other must|one player to remove all talismans; the other|group project|until the other player|chase must fight|morgan must fight/i;

function tcSoloNeedsTwo(text){return TC_SOLO_NEEDS_TWO.test(String(text||''));}

// Ordered: longer, more specific phrases first. Each pair is [pattern, replacement]
// written in lower case; case is restored from the matched text.
const TC_SOLO_SWAPS=[
  [/chase and morgan each/gi,'you'],
  [/\s*Appealing both at once creates two penalties\./g,''],
  [/either of you can/gi,'you can'],
  [/ and shows on both phones/gi,''],
  [/Changes from the other phone arrive on their own\.?/g,'Saved to the cloud as you play.'],
  [/on both phones/gi,'here'],
  [/each of you/gi,'you'],
  [/both of you/gi,'you'],
  [/if either player (\S+?)s, neither player may/gi,(m,v)=>`if you ${v}, you may not`],
  [/if either player (\S+?)s\b/gi,(m,v)=>`if you ${v}`],
  [/the player who gets first aggro must/gi,'once you have aggro, you must'],
  [/one of the two currently assigned weapons/gi,'your assigned weapon'],
  [/the assigned weapons’ native/gi,'your assigned weapon’s native'],
  [/and gets hit/gi,'and get hit'],
  [/range and attacks/gi,'range and attack'],
  [/and loses sprinting/gi,'and lose sprinting'],
  [/until they land/gi,'until you land'],
  [/each may ignore/gi,'you may ignore'],
  [/chase and morgan/gi,'you'],
  [/when either player successfully parries/gi,'when you successfully parry'],
  [/when either player is knocked/gi,'when you are knocked'],
  [/when either player reaches/gi,'when you reach'],
  [/when either player applies/gi,'when you apply'],
  [/when either player falls/gi,'when you fall'],
  [/when either player dies/gi,'when you die'],
  [/when either player (\S+?)s\b/gi,(m,v)=>`when you ${v}`],
  [/the boss grabs either player/gi,'the boss grabs you'],
  [/procs on a player/gi,'procs on you'],
  [/hit on a player/gi,'hit on you'],
  [/procs on either player, that player/gi,'procs on you, you'],
  [/when a player reaches/gi,'when you reach'],
  [/after the first player damages/gi,'after you first damage'],
  [/after the first player takes/gi,'after you first take'],
  [/when the team (\S+?)s\b/gi,(m,v)=>`when you ${v}`],
  [/the team gets/gi,'you get'],
  [/the team lands/gi,'you land'],
  [/until the team lands/gi,'until you land'],
  [/the team\b/gi,'you'],
  [/neither player may/gi,'you may not'],
  [/nobody may/gi,'you may not'],
  [/nobody heals until both players have/gi,'you may not heal until you have'],
  [/at least one player must/gi,'you must'],
  [/one randomly chosen player must/gi,'you must'],
  [/one randomly chosen player begins/gi,'you begin'],
  [/randomly choose one player\. they/gi,'you'],
  [/randomly choose one player\. remove/gi,'remove'],
  [/one player must/gi,'you must'],
  [/both players must/gi,'you must'],
  [/both players may not/gi,'you may not'],
  [/both players may/gi,'you may'],
  [/both players (lose|remove|turn|stop|use|fight|perform|crouch)\b/gi,(m,v)=>`you ${v}`],
  [/both players\b/gi,'you'],
  [/each player’s/gi,'your'],
  [/each player'?s\b/gi,'your'],
  [/each player voluntarily loses/gi,'you voluntarily lose'],
  [/each player (removes|loses|gets)\b/gi,(m,v)=>`you ${v.replace(/s$/,'')}`],
  [/each player must/gi,'you must'],
  [/by each player/gi,'by you'],
  [/each player\b/gi,'you'],
  [/after either player dodges they/gi,'after you dodge you'],
  [/if either player jumps, neither player may/gi,'if you jump, you may not'],
  [/before either (?:player )?(?:damages|attacks)/gi,'before you attack'],
  [/before either (?:player )?(can|may)/gi,(m,v)=>`before you ${v}`],
  [/before anyone may/gi,'before you may'],
  [/until one player lands/gi,'until you land'],
  [/somebody must/gi,'you must'],
  [/that player may not/gi,'you may not'],
  [/that player must/gi,'you must'],
  [/that person must/gi,'you must'],
  [/either player\b/gi,'you'],
  [/\btheir (assigned|next|helmets?|weapon|last|inventory|current)/gi,(m,w)=>`your ${w==='helmets'?'helmet':w}`],
  [/\bthey remove\b/gi,'you remove'],
  [/\bthey must\b/gi,'you must']
];
function tcSoloMatchCase(source,out){
  if(source===source.toUpperCase()&&/[A-Z]/.test(source))return out.toUpperCase();
  if(/^[A-Z]/.test(source))return out.charAt(0).toUpperCase()+out.slice(1);
  return out;
}
function tcSoloWords(text){
  let out=String(text??'');
  if(!out)return out;
  for(const [pattern,replacement] of TC_SOLO_SWAPS){
    out=out.replace(pattern,(...args)=>{
      const match=args[0];
      const value=typeof replacement==='function'?replacement(...args):replacement;
      return tcSoloMatchCase(match,value);
    });
  }
  return out;
}
/* --- End solo wording --- */
