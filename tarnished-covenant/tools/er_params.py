"""Reads params straight from an Elden Ring regulation.bin (AES-CBC, DCX/zstd,
BND4) using soulsmods/Paramdex layouts (ER/Defs) and row names (ER/Names).
Used by tools/make-kit.py. Needs: cryptography, zstandard."""
import re, struct, xml.etree.ElementTree as ET
from pathlib import Path
KEY = bytes.fromhex('99BFFC366A6BC8C6F5827D093602D676C42892A01C207FB024D3AF4E493FEF99')
SIZES = {'s8': 1, 'u8': 1, 'dummy8': 1, 's16': 2, 'u16': 2, 's32': 4, 'u32': 4, 'f32': 4, 'angle32': 4, 'b32': 4, 'f64': 8, 'fixstr': 1, 'fixstrW': 2}
FMT = {'s8': 'b', 'u8': 'B', 's16': 'h', 'u16': 'H', 's32': 'i', 'u32': 'I', 'f32': 'f', 'angle32': 'f', 'b32': 'i', 'f64': 'd'}

class Regulation:
  def __init__(self, regulation, paramdex):
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    import zstandard
    data = Path(regulation).read_bytes()
    dec = Cipher(algorithms.AES(KEY), modes.CBC(data[:16])).decryptor()
    dcx = dec.update(data[16:]) + dec.finalize()
    assert dcx[:4] == b'DCX\0', 'not a regulation.bin'
    usize, csize = struct.unpack('>II', dcx[0x1c:0x24])
    bnd = zstandard.ZstdDecompressor().decompress(dcx[0x4c:0x4c + csize], max_output_size=usize)
    assert bnd[:4] == b'BND4'
    self.version = int(bnd[0x18:0x20].decode())
    self.files = {}
    for i in range(struct.unpack('<I', bnd[0xc:0x10])[0]):
      o = 0x40 + 36 * i
      csz = struct.unpack('<q', bnd[o + 8:o + 16])[0]
      off, _, noff = struct.unpack('<iii', bnd[o + 24:o + 36])
      end = noff
      while bnd[end:end + 2] != b'\0\0': end += 2
      self.files[bnd[noff:end].decode('utf-16le').split('\\')[-1]] = bnd[off:off + csz]
    self.dex = Path(paramdex)

  def _fields(self, defname):
    out = []
    for f in ET.parse(self.dex / 'Defs' / f'{defname}.xml').getroot().iter('Field'):
      first, removed = f.get('FirstRegVersion'), f.get('RemovedRegVersion')
      if (first and int(first) > self.version) or (removed and int(removed) <= self.version): continue
      m = re.match(r'(\w+)\s+(\w+)(?::(\d+))?(?:\[(\d+)\])?', f.get('Def').split('=')[0].strip())
      out.append((m.group(1), m.group(2), int(m.group(3)) if m.group(3) else None, int(m.group(4) or 1)))
    return out

  def _names(self, param):
    names = {}
    path = self.dex / 'Names' / f'{param}.txt'
    if path.exists():
      for line in path.read_text(encoding='utf-8').splitlines():
        a = line.split(' ', 1)
        if len(a) == 2 and a[0].lstrip('-').isdigit(): names[int(a[0])] = a[1]
    return names

  def rows(self, param, defname=None):
    raw = self.files[f'{param}.param']; fields = self._fields(defname or param); names = self._names(param)
    out = []
    for i in range(struct.unpack('<H', raw[0x0A:0x0C])[0]):
      rid, _, off, _ = struct.unpack('<iiqq', raw[0x40 + 24 * i:0x40 + 24 * (i + 1)])
      row = {'ID': rid, 'Name': names.get(rid, '')}; pos = 0; unit = None; bitpos = 0; val = 0
      for typ, name, bits, count in fields:
        size = SIZES[typ]
        if bits is not None:
          if unit != size or bitpos + bits > size * 8:
            val = int.from_bytes(raw[off + pos:off + pos + size], 'little'); pos += size; unit = size; bitpos = 0
          row[name] = (val >> bitpos) & ((1 << bits) - 1); bitpos += bits
          continue
        unit = None
        if typ in FMT and count == 1: row[name] = struct.unpack('<' + FMT[typ], raw[off + pos:off + pos + size])[0]
        else: row[name] = raw[off + pos:off + pos + size * count]
        pos += size * count
      out.append(row)
    return out
