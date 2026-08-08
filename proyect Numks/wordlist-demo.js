/**
 * DEMO/FALLBACK ONLY — ~130 short words for local testing and as the
 * in-browser fallback if the real wordlist fails to load. The entropy
 * math (`wordCount * log2(listSize)`) is correct for WHATEVER wordlist
 * gets passed to the engine — but at 130 words each one only carries
 * ~7 bits, well under diceware standard.
 *
 * The real corpus (the genuine EFF Large Wordlist) now lives in
 * scripts/sources/eff_words_only.txt and gets built via
 * `npm run build:wordlist` — see docs/DATA-SOURCES.md for provenance,
 * licensing, and a known ~2-word transcription gap. No Bloom filter is
 * needed here (unlike the dictionary): passphrase mode needs to index
 * by random position, not just check membership.
 */
export const DEMO_WORDLIST = [
  'anchor','apple','arrow','autumn','badge','banjo','basil','beacon','beetle','birch',
  'bishop','blanket','bramble','bridge','bronze','bucket','bugle','cabin','candle','canyon',
  'cargo','carrot','castle','cedar','cellar','chalk','charm','cheddar','cherry','chess',
  'chimney','circuit','clover','cobalt','comet','compass','copper','coral','cotton','crater',
  'cricket','cruise','crystal','dagger','daisy','dolphin','domino','dragon','drift','eagle',
  'ember','engine','falcon','feather','fennel','ferry','fiddle','flame','flute','forest',
  'fossil','fountain','fringe','frost','garnet','gazebo','glacier','goblet','granite','gravel',
  'grove','guitar','gutter','hammer','harbor','hazel','heron','hollow','honey','horizon',
  'hydrant','iceberg','indigo','island','ivory','jacket','jasmine','jester','jigsaw','jungle',
  'kernel','kettle','kilo','knight','lagoon','lantern','laurel','lemon','lentil','linen',
  'lizard','lobster','locket','lumber','magnet','mallet','maple','marble','marsh','meadow',
  'melon','mint','mirror','mist','mitten','moose','mustard','nectar','needle','nickel',
  'nutmeg','oasis','oatmeal','olive','onyx','orbit','orchid','otter','oyster','paddle',
];
