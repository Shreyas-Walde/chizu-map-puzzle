'use strict';
// Learning content. Japanese text uses "|" to split a word into kanji groups so each
// group gets its own furigana, e.g. 北|海|道 + ほっ|かい|どう. A word without "|" in the
// reading is shown with one reading over the whole word.

const REGIONS = [
  { en: 'Hokkaido',         jp: '北|海|道',     rd: 'ほっ|かい|どう', color: '#7fc0e3' },
  { en: 'Tohoku',           jp: '東|北',        rd: 'とう|ほく',      color: '#6fbf9c' },
  { en: 'Kanto',            jp: '関|東',        rd: 'かん|とう',      color: '#ad8cd3' },
  { en: 'Chubu',            jp: '中|部',        rd: 'ちゅう|ぶ',      color: '#e2b746' },
  { en: 'Kinki (Kansai)',   jp: '近|畿',        rd: 'きん|き',        color: '#e08aa0' },
  { en: 'Chugoku',          jp: '中|国',        rd: 'ちゅう|ごく',    color: '#8b9fd8' },
  { en: 'Shikoku',          jp: '四|国',        rd: 'し|こく',        color: '#aebd62' },
  { en: 'Kyushu & Okinawa', jp: '九|州|・|沖|縄', rd: 'きゅう|しゅう||おき|なわ', color: '#e99b66' },
];

// Shades per region, in prefecture order, so neighbours are distinguishable.
const SHADES = [
  ['#80c5e8'],
  ['#a2dfc4', '#65bca3', '#8ace9e', '#549f82', '#79cdb7', '#479b71'],
  ['#ca9edc', '#a588c9', '#d5b9ef', '#c198e6', '#866bab', '#965ab2', '#b77cce'],
  ['#e1bd53', '#cc9d2f', '#f8db78', '#ebc861', '#ffe7a7', '#c49239', '#f3d88c', '#d8b247', '#e7c04c'],
  ['#f8afbc', '#c86184', '#ed92ac', '#f5c8d2', '#d17892', '#e084a4', '#dba4b2'],
  ['#a7b9ee', '#7489c2', '#879be2', '#b9c4e2', '#6277b4'],
  ['#a5b75b', '#d0df8d', '#839b49', '#b8c971'],
  ['#ee9b67', '#f9c799', '#c77547', '#dd8e5c', '#fbb077', '#d29d7d', '#ce815d', '#f6b57e'],
];

const MAIN_ISLANDS = {
  hokkaido: { en: 'Hokkaido',       jp: '北|海|道',   rd: 'ほっ|かい|どう',       color: '#8cc6e4' },
  honshu:   { en: 'Honshu',         jp: '本|州',      rd: 'ほん|しゅう',          color: '#93c9ad' },
  shikoku:  { en: 'Shikoku',        jp: '四|国',      rd: 'し|こく',              color: '#bfd47f' },
  kyushu:   { en: 'Kyushu',         jp: '九|州',      rd: 'きゅう|しゅう',        color: '#eab88e' },
  ryukyu:   { en: 'Ryukyu Islands', jp: '琉|球|諸|島', rd: 'りゅう|きゅう|しょ|とう', color: '#d9a9dc' },
};

// [English, kanji, reading, capital kanji, capital reading, capital English]
const PREFECTURES = [
  ['Hokkaido',  '北|海|道',     'ほっ|かい|どう',     '札幌市',   'さっぽろし',   'Sapporo'],
  ['Aomori',    '青|森|県',     'あお|もり|けん',     '青森市',   'あおもりし',   'Aomori'],
  ['Iwate',     '岩|手|県',     'いわ|て|けん',       '盛岡市',   'もりおかし',   'Morioka'],
  ['Miyagi',    '宮|城|県',     'みや|ぎ|けん',       '仙台市',   'せんだいし',   'Sendai'],
  ['Akita',     '秋|田|県',     'あき|た|けん',       '秋田市',   'あきたし',     'Akita'],
  ['Yamagata',  '山|形|県',     'やま|がた|けん',     '山形市',   'やまがたし',   'Yamagata'],
  ['Fukushima', '福|島|県',     'ふく|しま|けん',     '福島市',   'ふくしまし',   'Fukushima'],
  ['Ibaraki',   '茨|城|県',     'いばら|き|けん',     '水戸市',   'みとし',       'Mito'],
  ['Tochigi',   '栃|木|県',     'とち|ぎ|けん',       '宇都宮市', 'うつのみやし', 'Utsunomiya'],
  ['Gunma',     '群|馬|県',     'ぐん|ま|けん',       '前橋市',   'まえばしし',   'Maebashi'],
  ['Saitama',   '埼|玉|県',     'さい|たま|けん',     'さいたま市', 'さいたまし', 'Saitama'],
  ['Chiba',     '千|葉|県',     'ち|ば|けん',         '千葉市',   'ちばし',       'Chiba'],
  ['Tokyo',     '東|京|都',     'とう|きょう|と',     '新宿区',   'しんじゅくく', 'Shinjuku'],
  ['Kanagawa',  '神|奈|川|県',  'か|な|がわ|けん',    '横浜市',   'よこはまし',   'Yokohama'],
  ['Niigata',   '新|潟|県',     'にい|がた|けん',     '新潟市',   'にいがたし',   'Niigata'],
  ['Toyama',    '富|山|県',     'と|やま|けん',       '富山市',   'とやまし',     'Toyama'],
  ['Ishikawa',  '石|川|県',     'いし|かわ|けん',     '金沢市',   'かなざわし',   'Kanazawa'],
  ['Fukui',     '福|井|県',     'ふく|い|けん',       '福井市',   'ふくいし',     'Fukui'],
  ['Yamanashi', '山|梨|県',     'やま|なし|けん',     '甲府市',   'こうふし',     'Kofu'],
  ['Nagano',    '長|野|県',     'なが|の|けん',       '長野市',   'ながのし',     'Nagano'],
  ['Gifu',      '岐|阜|県',     'ぎ|ふ|けん',         '岐阜市',   'ぎふし',       'Gifu'],
  ['Shizuoka',  '静|岡|県',     'しず|おか|けん',     '静岡市',   'しずおかし',   'Shizuoka'],
  ['Aichi',     '愛|知|県',     'あい|ち|けん',       '名古屋市', 'なごやし',     'Nagoya'],
  ['Mie',       '三|重|県',     'み|え|けん',         '津市',     'つし',         'Tsu'],
  ['Shiga',     '滋|賀|県',     'し|が|けん',         '大津市',   'おおつし',     'Otsu'],
  ['Kyoto',     '京|都|府',     'きょう|と|ふ',       '京都市',   'きょうとし',   'Kyoto'],
  ['Osaka',     '大|阪|府',     'おお|さか|ふ',       '大阪市',   'おおさかし',   'Osaka'],
  ['Hyogo',     '兵|庫|県',     'ひょう|ご|けん',     '神戸市',   'こうべし',     'Kobe'],
  ['Nara',      '奈|良|県',     'な|ら|けん',         '奈良市',   'ならし',       'Nara'],
  ['Wakayama',  '和|歌|山|県',  'わ|か|やま|けん',    '和歌山市', 'わかやまし',   'Wakayama'],
  ['Tottori',   '鳥|取|県',     'とっ|とり|けん',     '鳥取市',   'とっとりし',   'Tottori'],
  ['Shimane',   '島|根|県',     'しま|ね|けん',       '松江市',   'まつえし',     'Matsue'],
  ['Okayama',   '岡|山|県',     'おか|やま|けん',     '岡山市',   'おかやまし',   'Okayama'],
  ['Hiroshima', '広|島|県',     'ひろ|しま|けん',     '広島市',   'ひろしまし',   'Hiroshima'],
  ['Yamaguchi', '山|口|県',     'やま|ぐち|けん',     '山口市',   'やまぐちし',   'Yamaguchi'],
  ['Tokushima', '徳|島|県',     'とく|しま|けん',     '徳島市',   'とくしまし',   'Tokushima'],
  ['Kagawa',    '香|川|県',     'か|がわ|けん',       '高松市',   'たかまつし',   'Takamatsu'],
  ['Ehime',     '愛|媛|県',     'え|ひめ|けん',       '松山市',   'まつやまし',   'Matsuyama'],
  ['Kochi',     '高|知|県',     'こう|ち|けん',       '高知市',   'こうちし',     'Kochi'],
  ['Fukuoka',   '福|岡|県',     'ふく|おか|けん',     '福岡市',   'ふくおかし',   'Fukuoka'],
  ['Saga',      '佐|賀|県',     'さ|が|けん',         '佐賀市',   'さがし',       'Saga'],
  ['Nagasaki',  '長|崎|県',     'なが|さき|けん',     '長崎市',   'ながさきし',   'Nagasaki'],
  ['Kumamoto',  '熊|本|県',     'くま|もと|けん',     '熊本市',   'くまもとし',   'Kumamoto'],
  ['Oita',      '大|分|県',     'おお|いた|けん',     '大分市',   'おおいたし',   'Oita'],
  ['Miyazaki',  '宮|崎|県',     'みや|ざき|けん',     '宮崎市',   'みやざきし',   'Miyazaki'],
  ['Kagoshima', '鹿|児|島|県',  'か|ご|しま|けん',    '鹿児島市', 'かごしまし',   'Kagoshima'],
  ['Okinawa',   '沖|縄|県',     'おき|なわ|けん',     '那覇市',   'なはし',       'Naha'],
].map(([en, jp, rd, capJp, capRd, capEn], i) => {
  const id = i + 1;
  const region = id === 1 ? 0 : id <= 7 ? 1 : id <= 14 ? 2 : id <= 23 ? 3 : id <= 30 ? 4 : id <= 35 ? 5 : id <= 39 ? 6 : 7;
  const first = [1, 2, 8, 15, 24, 31, 36, 40][region];
  const island = id === 1 ? 'hokkaido' : id <= 35 ? 'honshu' : id <= 39 ? 'shikoku' : id <= 46 ? 'kyushu' : 'ryukyu';
  return { id, en, jp, rd, capJp, capRd, capEn, region, island, color: SHADES[region][id - first] };
});

const PREF_NOTES = {
  1: 'Hokkaido is a region, a prefecture and an island. Its name has no 県: it is a 道 (どう, “circuit”).',
  13: 'Tokyo is a 都 (と, “metropolis”). Its government sits in Shinjuku. Tokyo also governs the Izu and Ogasawara Islands far to the south.',
  24: 'Mie is grouped with Kinki here. Some statistics put it in the Tōkai area instead.',
  26: 'Kyoto and Osaka are 府 (ふ, “urban prefectures”).',
  27: 'Osaka is the second-smallest prefecture by area after Kagawa.',
  37: 'Kagawa is Japan’s smallest prefecture by area.',
  46: 'Kagoshima reaches far south: Yakushima, Tanegashima and the Amami Islands belong to it.',
  47: 'Okinawa Prefecture spans the Ryukyu Islands.',
};

// Islands: [prefecture id, kanji, reading, English, lon, lat, area km² or null, note]
// Readings and areas: Statistics Bureau of Japan, “Statistics of Japan 2026”, table 1-3
// (major islands of 65 km² or more, as of 1 July 2025), from GSI area survey data.
const ISLANDS = [
  [1,  '択捉島',     'えとろふとう',     'Etorofu (Iturup)',     147.62, 44.98, 3166.64, 'northern'],
  [1,  '国後島',     'くなしりとう',     'Kunashiri (Kunashir)', 146.17, 44.37, 1489.27, 'northern'],
  [1,  '利尻島',     'りしりとう',       'Rishiri',              141.24, 45.18, 182.08],
  [1,  '礼文島',     'れぶんとう',       'Rebun',                141.02, 45.39, 81.25],
  [1,  '奥尻島',     'おくしりとう',     'Okushiri',             139.47, 42.17, 142.70],
  [15, '佐渡島',     'さどしま',         'Sado',                 138.40, 38.05, 854.81],
  [13, '伊豆大島',   'いずおおしま',     'Izu Ōshima',           139.40, 34.73, 90.73],
  [13, '八丈島',     'はちじょうじま',   'Hachijōjima',          139.79, 33.10, 69.12],
  [13, '父島',       'ちちじま',         'Chichijima (Ogasawara)', 142.21, 27.07, null],
  [28, '淡路島',     'あわじしま',       'Awaji',                134.82, 34.35, 592.44],
  [32, '島後',       'どうご',           'Dōgo (Oki Islands)',   133.28, 36.24, 241.54],
  [35, '屋代島',     'やしろじま',       'Yashiro (Suō-Ōshima)', 132.27, 33.91, 128.51],
  [37, '小豆島',     'しょうどしま',     'Shōdoshima',           134.30, 34.50, 153.22],
  [42, '対馬',       'つしま',           'Tsushima',             129.32, 34.42, 695.74],
  [42, '壱岐島',     'いきしま',         'Iki',                  129.72, 33.78, 134.63],
  [42, '平戸島',     'ひらどしま',       'Hirado',               129.47, 33.29, 163.44],
  [42, '中通島',     'なかどおりしま',   'Nakadōri',             129.07, 32.98, 168.39],
  [42, '福江島',     'ふくえじま',       'Fukue (Gotō Islands)', 128.75, 32.69, 326.36],
  [43, '天|草|諸|島', 'あま|くさ|しょ|とう', 'Amakusa Islands',    130.16, 32.36, null, 'amakusa'],
  [46, '種子島',     'たねがしま',       'Tanegashima',          130.99, 30.61, 443.67],
  [46, '屋久島',     'やくしま',         'Yakushima',            130.51, 30.34, 504.25],
  [46, '奄美大島',   'あまみおおしま',   'Amami Ōshima',         129.45, 28.32, 712.42],
  [46, '徳之島',     'とくのしま',       'Tokunoshima',          128.96, 27.82, 247.85],
  [46, '沖永良部島', 'おきのえらぶじま', 'Okinoerabu',           128.58, 27.37, 93.65],
  [47, '沖縄島',     'おきなわじま',     'Okinawa Island',       127.95, 26.50, 1208.44],
  [47, '宮古島',     'みやこじま',       'Miyako',               125.32, 24.77, 158.54],
  [47, '石垣島',     'いしがきじま',     'Ishigaki',             124.17, 24.43, 222.24],
  [47, '西表島',     'いりおもてじま',   'Iriomote',             123.80, 24.34, 289.62],
].map(([pref, jp, rd, en, lon, lat, area, note]) => ({ pref, jp, rd, en, lon, lat, area, note }));

const ISLAND_NOTES = {
  amakusa: 'The two main islands are 上島 (かみしま, Kamishima, 225.85 km²) and 下島 (しもしま, Shimoshima, 574.95 km²). They are separated by a narrow strait, so this map draws them as one shape.',
  northern: 'One of the Northern Territories (北方領土 ほっぽうりょうど). Administered by Russia and claimed by Japan as part of Hokkaido.',
};

// Seas and other map labels. [kanji, reading, English, lon, lat, min zoom]
const SEAS = [
  ['日本海', 'にほんかい', 'Sea of Japan', 135.6, 39.6, 0],
  ['太平洋', 'たいへいよう', 'Pacific Ocean', 144.2, 35.2, 0],
  ['オホーツク海', 'オホーツクかい', 'Sea of Okhotsk', 146.2, 45.85, 0],
  ['東シナ海', 'ひがしシナかい', 'East China Sea', 128.75, 30.9, 1.4],
  ['瀬戸内海', 'せとないかい', 'Seto Inland Sea', 132.75, 33.98, 2.2],
];

const INSET_NAMES = {
  minamitori: ['南鳥島', 'みなみとりしま', 'Minami-Torishima'],
};
