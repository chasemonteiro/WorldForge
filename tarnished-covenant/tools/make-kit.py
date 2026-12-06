"""Writes data/kit.json: the Kit roll's loadout pool (shields, spells, Ashes of
War, Spirit Ashes), each item with the app regions it can be found in.

Sources (not kept in this repo; pass their folders):
  --slots  thefifthmatt/SoulsRandomizers diste/Base (itemslots.txt, annotations.txt):
           every item placement with its map area, shop, or the enemy that drops it.
  --fanapi deliton/eldenring-api api/public/data (sorceries/incantations/spirits/ashes
           .json): base-game spell requirements and Ash of War weapon text.
Shield requirements come from the Build Lab's calculator data in this repo.
Shadow of the Erdtree spell requirements are typed in below (Fextralife tables).

Placement rules:
- An area maps to an app region (AREA_REGION, by the area name's first word).
- Roundtable Hold shops: an item unlocked by a prayerbook or scroll belongs to the
  region that book is found in; a Remembrance trade belongs to its boss's region
  (and is gated on that boss); anything else sold there counts as Limgrave's.
- An item dropped by a boss in that region's Covenant boss list is gated on it.
Usage: python tools/make-kit.py --slots <dir> --fanapi <dir>"""
import argparse, collections, gzip, json, re
from pathlib import Path
root = Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser(); ap.add_argument('--slots', required=True); ap.add_argument('--fanapi', required=True)
args = ap.parse_args()

AREA_REGION = {
  'chapel': 'Limgrave + Stormveil', 'graveyard': 'Limgrave + Stormveil', 'limgrave': 'Limgrave + Stormveil',
  'stormhill': 'Limgrave + Stormveil', 'stormveil': 'Limgrave + Stormveil',
  'peninsula': 'Weeping Peninsula',
  'academy': 'Liurnia of the Lakes', 'bellum': 'Liurnia of the Lakes', 'liurnia': 'Liurnia of the Lakes',
  'moonlight': 'Liurnia of the Lakes', 'precipice': 'Liurnia of the Lakes',
  'caelid': 'Caelid', 'dragonbarrow': 'Caelid',
  'siofra': 'Siofra River + Nokron', 'siofrabank': 'Siofra River + Nokron',
  'ainsel': 'Lake of Rot + Grand Cloister', 'lakeofrot': 'Lake of Rot + Grand Cloister',
  'deeproot': 'Deeproot Depths',
  'altus': 'Altus Plateau + Leyndell', 'outskirts': 'Altus Plateau + Leyndell', 'leyndell': 'Altus Plateau + Leyndell',
  'sewer': 'Altus Plateau + Leyndell', 'isolated': 'Altus Plateau + Leyndell',
  'gelmir': 'Mt. Gelmir', 'volcano': 'Mt. Gelmir',
  'mountaintops': 'Mountaintops of the Giants', 'flamepeak': 'Mountaintops of the Giants', 'snowfield': 'Mountaintops of the Giants',
  'mohgwyn': 'Mohgwyn Palace', 'haligtree': 'Miquella’s Haligtree', 'farumazula': 'Crumbling Farum Azula',
  'leyndell2': 'Leyndell, Ashen Capital',
  'gravesite': 'Gravesite Plain · DLC', 'ensis': 'Gravesite Plain · DLC', 'ellac': 'Gravesite Plain · DLC', 'belurat': 'Gravesite Plain · DLC',
  'cerulean': 'Cerulean Coast · DLC', 'charo': 'Cerulean Coast · DLC', 'fissure': 'Cerulean Coast · DLC', 'fingergrounds': 'Cerulean Coast · DLC',
  'jaggedpeak': 'Dragon’s Pit + Jagged Peak · DLC',
  'scadualtus': 'Scadu Altus + Shadow Keep · DLC', 'scadutree': 'Scadu Altus + Shadow Keep · DLC', 'scaduview': 'Scadu Altus + Shadow Keep · DLC',
  'shadowkeep': 'Scadu Altus + Shadow Keep · DLC', 'storehouse': 'Scadu Altus + Shadow Keep · DLC', 'westrampart': 'Scadu Altus + Shadow Keep · DLC',
  'hinterland': 'Scadu Altus + Shadow Keep · DLC',
  'abyssal': 'Abyssal Woods · DLC', 'midramanse': 'Abyssal Woods · DLC',
  'rauhbase': 'Ancient Ruins of Rauh · DLC', 'rauhruins': 'Ancient Ruins of Rauh · DLC',
  'enirilim': 'Enir-Ilim · DLC',
}
TEXT_REGION = {'Ashen Leyndell': 'Leyndell, Ashen Capital', 'Enir-Ilim': 'Enir-Ilim · DLC'}
# Remembrance trades at Enia: item -> (boss as the Covenant records it, region).
REMEMBRANCE = {
  "Rennala's Full Moon": ('Rennala, Queen of the Full Moon', 'Liurnia of the Lakes'),
  "Rykard's Rancor": ('Rykard, Lord of Blasphemy', 'Mt. Gelmir'),
  'Ash of War: Waves of Darkness': ('Astel, Naturalborn of the Void', 'Lake of Rot + Grand Cloister'),
  'Death Lightning': ('Lichdragon Fortissax', 'Deeproot Depths'),
  "Fortissax's Lightning Spear": ('Lichdragon Fortissax', 'Deeproot Depths'),
  'Burn, O Flame!': ('Fire Giant', 'Mountaintops of the Giants'),
  'Bloodboon': ('Mohg, Lord of Blood', 'Mohgwyn Palace'),
  'Scarlet Aeonia': ('Malenia, Blade of Miquella', 'Miquella’s Haligtree'),
  'Black Blade': ('Maliketh, the Black Blade', 'Crumbling Farum Azula'),
  "Placidusax's Ruin": ('Dragonlord Placidusax', 'Crumbling Farum Azula'),
  "Ash of War: Hoarah Loux's Earthshaker": ('Godfrey, First Elden Lord / Hoarah Loux', 'Leyndell, Ashen Capital'),
  'Ash of War: Divine Beast Frost Stomp': ('Divine Beast Dancing Lion', 'Gravesite Plain · DLC'),
  "Rellana's Twin Moons": ('Rellana, Twin Moon Knight', 'Gravesite Plain · DLC'),
  'Vortex of Putrescence': ('Putrescent Knight', 'Cerulean Coast · DLC'),
  'Blades of Stone': ('Commander Gaius', 'Scadu Altus + Shadow Keep · DLC'),
  'Land of Shadow': ('Scadutree Avatar', 'Scadu Altus + Shadow Keep · DLC'),
  "Messmer's Orb": ('Messmer the Impaler', 'Scadu Altus + Shadow Keep · DLC'),
  "Midra's Flame of Frenzy": ('Midra, Lord of Frenzied Flame', 'Abyssal Woods · DLC'),
  'Rotten Butterflies': ('Romina, Saint of the Bud', 'Ancient Ruins of Rauh · DLC'),
  'Light of Miquella': ('Promised Consort Radahn', 'Enir-Ilim · DLC'),
}
DLC_SPELLS = """sorcery|Glintblade Trio|28|0|0
sorcery|Rellana's Twin Moons|72|0|0
sorcery|Miriam's Vanishing|26|0|0
sorcery|Gravitational Missile|36|0|0
sorcery|Blades of Stone|48|0|0
sorcery|Glintstone Nail|18|0|0
sorcery|Glintstone Nails|32|0|0
sorcery|Fleeting Microcosm|42|0|0
sorcery|Cherishing Fingers|36|0|0
sorcery|Impenetrable Thorns|0|24|0
sorcery|Mantle of Thorns|0|20|0
sorcery|Mass of Putrescence|28|22|0
sorcery|Rings of Spectral Light|24|18|0
sorcery|Vortex of Putrescence|32|26|0
incantation|Wrath from Afar|0|34|0
incantation|Heal from Afar|0|18|0
incantation|Minor Erdtree|0|70|0
incantation|Aspects of the Crucible: Thorns|0|27|0
incantation|Aspects of the Crucible: Bloom|0|27|0
incantation|Land of Shadow|0|58|0
incantation|Multilayered Ring of Light|0|36|0
incantation|Light of Miquella|0|72|0
incantation|Knight's Lightning Spear|0|36|0
incantation|Electrocharge|0|30|0
incantation|Dragonbolt of Florissax|0|52|0
incantation|Golden Arcs|0|22|0
incantation|Giant Golden Arc|0|34|0
incantation|Spira|0|48|0
incantation|Watchful Spirit|0|26|0
incantation|Divine Bird Feathers|0|24|0
incantation|Divine Beast Tornado|0|28|0
incantation|Fire Serpent|0|16|0
incantation|Rain of Fire|0|52|0
incantation|Messmer's Orb|0|60|0
incantation|Roar of Rugalea|0|14|0
incantation|Furious Blade of Ansbach|0|19|27
incantation|Pest-Thread Spears|0|26|0
incantation|Rotten Butterflies|0|33|0
incantation|Midra's Flame of Frenzy|0|41|0
incantation|Ghostflame Breath|0|23|15
incantation|Bayle's Tyranny|0|0|49
incantation|Bayle's Flame Lightning|0|0|53
incantation|Assassin's Approach|0|10|0
incantation|Catch Flame|0|8|0
incantation|Flame Sling|0|10|0"""
FANAPI_ALIAS = {"ekzyke's decay": "Ekzykes's Decay", "ezykes's decay": "Ekzykes's Decay", 'aspect of the crucible: breath': 'Aspects of the Crucible: Breath',
  'burn o flame!': 'Burn, O Flame!', 'terra magicus': 'Terra Magica', "gurrang's beast claw": "Gurranq's Beast Claw", 'oracle bubble': 'Oracle Bubbles',
  'golden vow (spell)': 'Golden Vow'}
# Spell families the characters ask for (by name).
FAMILY = [
  ('fire', r"Flame|Fire|Fireball|Magma|Lava|Black Flame|Giantsflame|Burn|Catch Flame|Fell God|Rykard|Gelmir|Roiling|Dragonfire|Agheel|Smarag|Ekzykes|Greyoll|Placidusax|Messmer's Orb|Spira|Rain of Fire|Fire Serpent|Bayle's Flame"),
  ('blood', r"Blood|Swarm of Flies|Bloodboon|Bloodflame"),
  ('beast', r"Beast|Gurranq|Stone of Gurranq|Bestial|Roar of Rugalea"),
  ('dragon', r"Dragon|Agheel|Smarag|Ekzykes|Greyoll|Theodorix|Borealis|Rotten Breath|Glintstone Breath|Magma Breath|Placidusax|Bayle|Florissax|Ghostflame Breath"),
  ('godskin', r"Black Flame|Noble Presence|Scouring Black Flame|Godskin"),
  ('golden', r"Order|Golden|Erdtree|Heal|Aid|Blessing|Protection|Law of|Triple Rings|Radagon|Elden|Litany|Shadow|Ring of Light|Discus of Light|Immutable|Minor Erdtree|Wrath from Afar|Light of Miquella|Spira"),
  ('heal', r"Heal|Blessing|Aid\b|Golden Vow|Erdtree Heal|Rejection"),
  ('rot', r"Rot|Pest|Poison|Swarm|Decay|Scarlet|Butterflies|Putrescence|Bloom"),
  ('miquella', r"Miquella|Bloom|Thorns|Rings of Spectral|Light of Miquella|Pest|Butterflies"),
  ('light', r"Light|Star|Comet|Glintstone|Moon|Ring|Discus|Spectral|Lightning"),
]

def nk(n): return re.sub(r'\s+', ' ', str(n)).replace('’', "'").strip().lower()
B = Path(args.slots); FA = Path(args.fanapi)
ann = (B/'annotations.txt').read_text()
areas = {}
for b in ann[ann.index('\nAreas:'):ann.index('\nNewItems:')].split('\n- Name: ')[1:]:
  areas[b.split('\n')[0].strip()] = dict(re.findall(r'\n  (\w+): (.*)', b))
slots = []
for b in (B/'itemslots.txt').read_text().split('\n- Key: ')[1:]:
  g = lambda k: (re.search(rf'\n  {k}: (.*)', b) or [None, ''])[1].strip().strip("'\"")
  dbg = b[b.index('DebugText:'):].split('\n  Text:')[0] if 'DebugText:' in b else ''
  for line in re.findall(r'\n  - (.*)', dbg):
    line = line.strip().strip("'\"")
    m = re.match(r'(.+?) - (?:enemy )?(lot|shop) \d+(.*)', line)
    if not m: continue
    en = re.search(r'event enemy c\d+_\d+ \(([^)]*?) - id', m.group(3))
    slots.append({'item': m.group(1).replace("''", "'"), 'kind': m.group(2), 'area': g('Area'), 'quest': g('QuestReqs'), 'tags': g('Tags'), 'enemy': en.group(1) if en else ''})
by_item = collections.defaultdict(list)
for s in slots: by_item[nk(s['item'])].append(s)

def area_region(a):
  text = areas.get(a, {}).get('Text', '').split(' - ')[0]
  return TEXT_REGION.get(text) or AREA_REGION.get(a.split('_')[0])

pools = json.load(open(root/'data/boss-pools.json'))
pool_keys = {r: {nk(re.sub(r'\s*\(.*\)$', '', b)): b for b in bs} for r, bs in pools.items()}
def quest_region(q):
  # A prayerbook, scroll or bell bearing: where its own item lies.
  for s in slots:
    if s['kind'] == 'lot' and re.sub(r'[^a-z]', '', s['item'].lower()) == q:
      return '*' if s['area'].startswith('roundtable') else area_region(s['area'])
  return '*'

def placements(name):
  out = {}
  rem = REMEMBRANCE.get(name)
  for s in by_item.get(nk(name), []):
    if 'bosssoulshop' in s['tags']:
      if rem: out.setdefault(rem[1], {'gate': [{'name': rem[0], 'region': rem[1]}]})
      continue
    if s['area'].startswith('roundtable'):
      q = s['quest'].split()[0] if s['quest'] else ''
      region = quest_region(q) if q else '*'
      if region: out.setdefault(region, {})
      continue
    region = area_region(s['area'])
    if not region or region == 'The Erdtree': continue
    entry = {}
    if s['enemy']:
      boss = pool_keys.get(region, {}).get(nk(s['enemy']))
      if boss: entry['gate'] = [{'name': boss, 'region': region}]
    prev = out.get(region)
    if prev is None or ('gate' in prev and 'gate' not in entry): out[region] = entry
  return out

def finish(name, extra):
  pl = placements(name)
  if '*' in pl:  # Roundtable Hold stock: the Hold opens from Limgrave
    pl.setdefault('Limgrave + Stormveil', {}); pl.pop('*')
  if not pl: return None
  item = {'name': name, **extra, 'regions': sorted(pl)}
  gates = {r: v['gate'] for r, v in pl.items() if v.get('gate')}
  if gates: item['gates'] = gates
  return item

kit = {'shields': [], 'spells': [], 'ashes': [], 'spirits': [], 'missing': []}
# Shields.
data = json.load(gzip.open(root/'assets/build/weapon-data-v1.17.json.gz'))
size = {65: 'small', 67: 'medium', 69: 'great'}
seen = set()
for e in data['weapons']:
  t = size.get(e.get('weaponType')); n = e.get('weaponName')
  if not t or n in seen or e.get('affinityId') not in (-1, 0): continue
  seen.add(n); r = e.get('requirements') or {}
  it = finish(n, {'size': t, 'req': {k: r[k] for k in ('str', 'dex', 'int', 'fai', 'arc') if r.get(k)}})
  (kit['shields'].append(it) if it else kit['missing'].append(n))
# Spells.
spells = {}
for f, school in (('sorceries', 'sorcery'), ('incantations', 'incantation')):
  for x in json.load(open(FA/f'{f}.json')):
    n = FANAPI_ALIAS.get(x['name'].lower(), x['name']).replace(' Of ', ' of ')
    match = next((s['item'] for s in slots if nk(s['item']) == nk(n)), n)
    req = {q['name'][:3].lower().replace('fai', 'fai'): q['amount'] for q in x.get('requires') or [] if q.get('amount')}
    req = {{'int': 'int', 'fai': 'fai', 'arc': 'arc'}[k]: v for k, v in req.items()}
    spells[match] = (school, req)
spells["Briars of Punishment"] = ('incantation', spells.get("Briars of Punishment", ('', {'fai': 21}))[1])
for line in DLC_SPELLS.splitlines():
  school, n, i, fa, ar = line.split('|')
  spells[n] = (school, {k: int(v) for k, v in (('int', i), ('fai', fa), ('arc', ar)) if int(v)})
for n, (school, req) in sorted(spells.items()):
  fam = [k for k, rx in FAMILY if re.search(rx, n)]
  it = finish(n, {'school': school, 'req': req, **({'tags': fam} if fam else {})})
  (kit['spells'].append(it) if it else kit['missing'].append(n))
# Ashes of War: which weapon classes each fits.
G = {
  'M': ['*melee'], 'M-wfc': ['*melee', '-Whip', '-Fist', '-Claw', '-Beast Claw', '-Hand-to-Hand Art'], 'M-dtw': ['*melee', '-Dagger', '-Thrusting Sword', '-Whip'],
  'M-w': ['*melee', '-Whip'], 'M-cw': ['*melee', '-Colossal Sword', '-Colossal Weapon', '-Whip'],
  'SW': ['*swords'], 'SWT': ['*swords', 'Spear', 'Great Spear', 'Halberd'], 'SWT-s': ['*swords', 'Spear', 'Great Spear', 'Halberd', '-Dagger'],
  'SMS': ['Dagger', 'Straight Sword', 'Curved Sword', 'Katana', 'Thrusting Sword', 'Twinblade', 'Backhand Blade'],
  'SMS-tw': ['Dagger', 'Straight Sword', 'Curved Sword', 'Katana', 'Thrusting Sword', 'Backhand Blade'],
  'SAH': ['*swords', 'Colossal Sword', 'Axe', 'Greataxe', 'Hammer', 'Great Hammer', 'Colossal Weapon', 'Flail'],
  'SAH-small': ['*swords', 'Colossal Sword', 'Axe', 'Greataxe', 'Hammer', 'Great Hammer', 'Colossal Weapon', 'Flail', '-Dagger', '-Thrusting Sword'],
  'LSAH': ['Greatsword', 'Curved Greatsword', 'Colossal Sword', 'Great Katana', 'Heavy Thrusting Sword', 'Greataxe', 'Great Hammer', 'Colossal Weapon'],
  'LAH': ['Greataxe', 'Great Hammer', 'Colossal Weapon'],
  'AH': ['Axe', 'Greataxe', 'Hammer', 'Great Hammer', 'Flail'],
  'WILD': ['Axe', 'Greataxe', 'Hammer', 'Great Hammer', 'Flail', 'Curved Sword', 'Curved Greatsword', 'Greatsword'],
  'SAP': ['*swords', 'Axe', 'Greataxe', 'Spear', 'Great Spear', 'Halberd', 'Reaper'], 'SAPs': ['*swords', 'Axe', 'Greataxe', 'Halberd', 'Reaper'],
  'SA': ['*swords', 'Axe', 'Greataxe', '-Dagger'],
  'POL': ['Spear', 'Great Spear', 'Halberd', 'Reaper'], 'POL-gs': ['Spear', 'Halberd', 'Reaper'], 'POL-r': ['Spear', 'Great Spear', 'Halberd'],
  'POLTW': ['Spear', 'Great Spear', 'Halberd', 'Reaper', 'Twinblade'], 'POLTW-gs': ['Spear', 'Halberd', 'Reaper', 'Twinblade'],
  'PT': ['Spear', 'Great Spear', 'Heavy Thrusting Sword', 'Twinblade'],
  'THR': ['Dagger', 'Straight Sword', 'Thrusting Sword', 'Heavy Thrusting Sword', 'Spear', 'Great Spear', 'Halberd', 'Twinblade', 'Greatsword', 'Katana'],
  'THR-m': ['Straight Sword', 'Heavy Thrusting Sword', 'Spear', 'Great Spear', 'Halberd', 'Greatsword', 'Katana', 'Twinblade'],
  'GIANT': ['Greatsword', 'Colossal Sword', 'Heavy Thrusting Sword', 'Great Spear', 'Spear', 'Twinblade', 'Colossal Weapon'],
  'SPIN': ['Dagger', 'Straight Sword', 'Curved Sword', 'Katana', 'Thrusting Sword', 'Twinblade', 'Axe', 'Hammer', 'Spear', 'Halberd', 'Reaper', 'Glintstone Staff'],
  'SS': ['Straight Sword'], 'SSTS': ['Straight Sword', 'Thrusting Sword'], 'KAT': ['Katana'], 'FIST': ['Fist', 'Claw'],
  'PARRY': ['Dagger', 'Curved Sword', 'Thrusting Sword', 'Fist', 'Claw'],
  'BOWL': ['Light Bow', 'Bow'], 'BOWLL': ['Light Bow'], 'BOW': ['Light Bow', 'Bow', 'Greatbow'], 'GBOW': ['Greatbow'],
  'SHIELD': [], 'TORCH': ['Torch'], 'H2H': ['Hand-to-Hand Art'], 'THROW': ['Throwing Blade'], 'PERF': ['Perfume Bottle'],
  'BCLAW': ['Beast Claw'], 'BACK': ['Backhand Blade'], 'GKAT': ['Great Katana'], 'LGS': ['Light Greatsword'], 'TSHIELD': ['Thrusting Shield'],
  'POISON2': ['Dagger', 'Straight Sword', 'Thrusting Sword', 'Heavy Thrusting Sword'],
}
ASH = {
  'Aspects of the Crucible: Wings': 'M-w', "Assassin's Gambit": 'SSTS', 'Barbaric Roar': 'M-dtw', 'Barrage': 'BOWLL', 'Barricade Shield': 'SHIELD',
  "Beast's Roar": 'M-dtw', 'Black Flame Tornado': 'POLTW', 'Blinkbolt': 'M-w', 'Blood Blade': 'SMS', 'Blood Tax': 'THR', "Bloodhound's Step": 'M',
  'Bloody Slash': 'SW', 'Carian Grandeur': 'SW', 'Carian Greatsword': 'SW', 'Carian Retaliation': 'SHIELD', 'Carian Sovereignty': 'SWT',
  'Charge Forth': 'PT', 'Chilling Mist': 'M-wfc', 'Cragblade': 'M-w', 'Determination': 'M', 'Divine Beast Frost Stomp': 'LSAH', 'Double Slash': 'SAPs',
  'Dryleaf Whirlwind': 'H2H', 'Earthshaker': 'LAH', 'Enchanted Shot': 'BOWL', 'Endure': 'M', 'Eruption': 'LSAH', 'Flame Skewer': 'PT', 'Flame Spear': 'PT',
  'Flame of the Redmanes': 'M-wfc', 'Flaming Strike': 'M-cw', 'Ghostflame Call': 'M-w', 'Giant Hunt': 'GIANT', 'Glintstone Pebble': 'SWT',
  'Golden Land': 'M-wfc', 'Golden Parry': 'SHIELD', 'Golden Slam': 'LAH', 'Ground Slam': 'LAH', "Hoarah Loux's Earthshaker": 'FIST', 'Hoarfrost Stomp': 'M-wfc',
  'Holy Ground': 'SHIELD', 'Ice Spear': 'PT', 'Impaling Thrust': 'THR', 'Kick': 'M', 'Lifesteal Fist': 'FIST', 'Lightning Ram': 'M-wfc', 'Lightning Slash': 'SAH',
  "Lion's Claw": 'SAH-small', "Loretta's Slash": 'POLTW', 'Mighty Shot': 'BOWL', 'No Skill': 'TORCH', 'Parry': 'PARRY', 'Phantom Slash': 'POLTW-gs',
  'Piercing Throw': 'THROW', 'Poison Moth Flight': 'SMS-tw', 'Poisonous Mist': 'M-wfc', 'Prayerful Strike': 'AH', "Prelate's Charge": 'LAH',
  'Quickstep': 'M', 'Raging Beast': 'BCLAW', 'Rain of Arrows': 'BOW', 'Raptor of the Mists': 'M', 'Repeating Thrust': 'THR', 'Rolling Sparks': 'PERF',
  "Royal Knight's Resolve": 'M-wfc', 'Sacred Blade': 'M-wfc', 'Sacred Order': 'M-wfc', 'Sacred Ring of Light': 'POL-gs', "Savage Lion's Claw": 'SAH-small',
  'Scattershot Throw': 'THROW', 'Seppuku': 'SWT-s', 'Shared Order': 'M-wfc', 'Shield Bash': 'SHIELD', 'Shield Crash': 'SHIELD', 'Shriek of Sorrow': 'M-wfc',
  'Sky Shot': 'BOWL', 'Spectral Lance': 'POL-r', 'Spinning Slash': 'SAP', 'Spinning Weapon': 'SPIN', 'Square Off': 'SS', 'Stamp (Sweep)': 'LSAH',
  'Stamp (Upward Cut)': 'LSAH', 'Storm Assault': 'PT', 'Storm Blade': 'SW', 'Storm Stomp': 'M-w', 'Storm Wall': 'SHIELD', 'Stormcaller': 'SAP',
  'Swift Slash': 'BACK', 'Sword Dance': 'SAPs', 'The Poison Flower Blooms Twice': 'POISON2', "Thops's Barrier": 'SHIELD', 'Through and Through': 'GBOW',
  'Thunderbolt': 'M-wfc', "Troll's Roar": 'LSAH', 'Unsheathe': 'KAT', 'Vacuum Slice': 'SA', 'Vow of the Indomitable': 'SHIELD', 'Wall of Sparks': 'PERF',
  'War Cry': 'M-dtw', 'Waves of Darkness': 'LAH', "White Shadow's Lure": 'M', 'Wild Strikes': 'WILD', 'Wing Stance': 'LGS', 'Blind Spot': 'BACK',
  'Savage Claws': 'BCLAW', 'Palm Blast': 'H2H', 'Overhead Stance': 'GKAT', 'Shield Strike': 'TSHIELD', "Igon's Drake Hunt": 'GBOW',
  'Spinning Gravity Thrust': 'PT', 'Gravitas': 'LSAH', 'Golden Vow': 'M-wfc', 'Glintblade Phalanx': 'SWT', 'Sacred Phalanx': 'M-wfc',
}
for name in sorted(set(s['item'] for s in slots if s['item'].startswith('Ash of War: '))):
  short = name[len('Ash of War: '):]
  grp = ASH.get(short)
  if grp is None: kit['missing'].append(name + ' (no weapon classes)'); continue
  if grp in ('SHIELD', 'TSHIELD'): continue  # shields carry their own skills; the kit's Ash goes on the Covenant weapon
  it = finish(name, {'ash': short, 'on': G[grp]})
  (kit['ashes'].append(it) if it else kit['missing'].append(name))
# Spirit Ashes.
DLC_SPIRITS = ['Ancient Dragon Florissax', 'Bigmouth Imp Ashes', 'Black Knight Captain Huw', 'Black Knight Commander Andreas', "Bloodfiend Hexer's Ashes",
  'Curseblade Meera', 'Divine Bird Warrior Ornis', 'Fingercreeper Ashes', 'Fire Knight Hilde', 'Fire Knight Queelign', 'Gravebird Ashes', 'Inquisitor Ashes',
  'Man-Fly Ashes', 'Messmer Soldier Ashes', 'Spider Scorpion Ashes', 'Taylew the Golem Smith', 'Demi-Human Swordsman Yosh', 'Swordhand of Night Jolán',
  'Jolán and Anna', 'Horned Warrior Ashes', 'Ancient Dragon Knight Kristoff', 'Jori, Elder Inquisitor', 'Lhutel the Headless', 'Dolores the Sleeping Arrow Puppet']
names = [x['name'] for x in json.load(open(FA/'spirits.json'))] + DLC_SPIRITS
slot_names = {nk(s['item']): s['item'] for s in slots}
done = set()
for n in names:
  cands = [n, re.sub(r' Ashes$', '', n, flags=re.I), n + ' Ashes', n.replace('Demi-human', 'Demi-Human').replace('Man-serpent', 'Man-Serpent')]
  real = next((slot_names[nk(c)] for c in cands if nk(c) in slot_names), None)
  if not real: kit['missing'].append(n + ' (spirit)'); continue
  if real in done: continue
  done.add(real)
  it = finish(real, {})
  (kit['spirits'].append(it) if it else kit['missing'].append(real))
out = {k: v for k, v in kit.items() if k != 'missing'}
out['note'] = 'Generated by tools/make-kit.py; do not edit by hand.'
(root/'data/kit.json').write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n')
print({k: len(v) for k, v in kit.items()})
print('missing:', kit['missing'])
