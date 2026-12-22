# Baut css/fonts/inter-400.ttf und inter-700.ttf für die PDFs (js/pdf.js). Nur nötig, wenn Zeichen fehlen oder Inter erneuert wird.
# jsPDF kennt weder variable Schriften noch OpenType-Funktionen: deshalb zwei feste Schnitte, die gleich breiten Ziffern (tnum) sind fest eingebaut.
# Aufruf:  npm pack inter-ui@4.1.1 && tar xzf inter-ui-4.1.1.tgz && pip install fonttools brotli && python3 tools/pdfschriften.py package/web
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

QUELLE, ZIEL = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / 'css' / 'fonts'
# Latein mit Erweiterung A, Satzzeichen, Währung und Pfeile, Vergleichszeichen, Dreiecke, Haken
ZEICHEN = [*range(0x20, 0x7F), *range(0xA0, 0x180), 0x218, 0x219, 0x21A, 0x21B, 0x1E9E, *range(0x2010, 0x2016), *range(0x2018, 0x201F), 0x2020, 0x2022, 0x2026,
           0x2032, 0x2033, 0x2039, 0x203A, 0x20AC, 0x2116, 0x2122, *range(0x2190, 0x2194), 0x2212, 0x2248, 0x2260, 0x2264, 0x2265, 0x25B2, 0x25BC, 0x25CF, 0x2605, 0x2713, 0x2717]

for art, dicke in (('Regular', 400), ('Bold', 700)):
    f = TTFont(QUELLE / f'Inter-{art}.woff2')
    gsub, gleich_breit = f['GSUB'].table, {}
    for r in gsub.FeatureList.FeatureRecord:
        if r.FeatureTag == 'tnum':
            for i in r.Feature.LookupListIndex:
                for t in gsub.LookupList.Lookup[i].SubTable:
                    gleich_breit.update(getattr(getattr(t, 'ExtSubTable', t), 'mapping', {}))
    for tabelle in f['cmap'].tables:
        for z in range(0x30, 0x3A):
            if tabelle.cmap.get(z) in gleich_breit:
                tabelle.cmap[z] = gleich_breit[tabelle.cmap[z]]
    o = subset.Options()
    o.layout_features, o.hinting, o.notdef_outline, o.glyph_names, o.name_IDs = [], False, True, False, [0, 1, 2, 3, 4, 5, 6, 13, 14]
    o.drop_tables += ['GPOS', 'GSUB', 'GDEF']
    s = subset.Subsetter(o)
    s.populate(unicodes=ZEICHEN)
    s.subset(f)
    f.flavor = None
    f.save(ZIEL / f'inter-{dicke}.ttf')
    print(f'inter-{dicke}.ttf', (ZIEL / f'inter-{dicke}.ttf').stat().st_size, 'Byte')
