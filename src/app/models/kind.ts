/** A sort of place, in words that can be used in a sentence. */
export interface Kind {
  /** The Wikidata ID. More specific entries there belong to it too, such as a Gothic church. */
  readonly id: string;
  /** More IDs that mean the same, where Wikidata has no single one for all. */
  readonly also?: readonly string[];
  readonly one: string;
  readonly many: string;
  /** Covers so much that it only helps when nothing else fits, and it is true of every place. */
  readonly isVague?: boolean;
}

/**
 * The kinds we have words for. A place is often several of these at once, so the ones that say most
 * come first: Cuba is a country before it is an island.
 */
export const KINDS: readonly Kind[] = [
  { id: 'Q3624078', one: 'country', many: 'countries' },

  { id: 'Q2977', one: 'cathedral', many: 'cathedrals' },
  { id: 'Q108325', one: 'chapel', many: 'chapels' },
  { id: 'Q16970', one: 'church', many: 'churches' },
  { id: 'Q32815', one: 'mosque', many: 'mosques' },
  { id: 'Q34627', one: 'synagogue', many: 'synagogues' },
  { id: 'Q44613', one: 'monastery', many: 'monasteries' },
  // On Wikidata, every church is a temple too.
  { id: 'Q44539', one: 'temple', many: 'temples', isVague: true },

  { id: 'Q23413', one: 'castle', many: 'castles' },
  { id: 'Q16560', one: 'palace', many: 'palaces' },
  { id: 'Q879050', one: 'manor house', many: 'manor houses' },
  { id: 'Q1785071', one: 'fort', many: 'forts' },

  { id: 'Q39715', one: 'lighthouse', many: 'lighthouses' },
  { id: 'Q12280', one: 'bridge', many: 'bridges' },
  { id: 'Q44377', one: 'tunnel', many: 'tunnels' },
  { id: 'Q12323', one: 'dam', many: 'dams' },
  { id: 'Q12284', one: 'canal', many: 'canals' },
  { id: 'Q928830', one: 'metro station', many: 'metro stations' },
  { id: 'Q2175765', one: 'tram stop', many: 'tram stops' },
  { id: 'Q55488', one: 'railway station', many: 'railway stations' },
  { id: 'Q494829', one: 'bus station', many: 'bus stations' },
  { id: 'Q1248784', one: 'airport', many: 'airports' },
  { id: 'Q44782', one: 'port', many: 'ports' },

  { id: 'Q33506', one: 'museum', many: 'museums' },
  { id: 'Q24354', one: 'theatre', many: 'theatres' },
  { id: 'Q7075', one: 'library', many: 'libraries' },
  { id: 'Q3918', one: 'university', many: 'universities' },
  { id: 'Q3914', one: 'school', many: 'schools' },
  { id: 'Q16917', one: 'hospital', many: 'hospitals' },
  { id: 'Q25550691', one: 'town hall', many: 'town halls' },
  { id: 'Q1137809', one: 'courthouse', many: 'courthouses' },
  { id: 'Q861951', one: 'police station', many: 'police stations' },
  { id: 'Q40357', one: 'prison', many: 'prisons' },
  { id: 'Q483110', one: 'stadium', many: 'stadiums' },
  { id: 'Q1777138', one: 'race track', many: 'race tracks' },
  { id: 'Q43501', one: 'zoo', many: 'zoos' },
  { id: 'Q27686', one: 'hotel', many: 'hotels' },
  { id: 'Q11707', one: 'restaurant', many: 'restaurants' },
  { id: 'Q11315', one: 'shopping centre', many: 'shopping centres' },
  { id: 'Q159719', one: 'power station', many: 'power stations' },
  { id: 'Q820477', one: 'mine', many: 'mines' },
  { id: 'Q83405', one: 'factory', many: 'factories' },
  { id: 'Q245016', one: 'military base', many: 'military bases' },
  { id: 'Q62832', one: 'observatory', many: 'observatories' },
  { id: 'Q38720', one: 'windmill', many: 'windmills' },
  { id: 'Q11303', one: 'skyscraper', many: 'skyscrapers' },
  { id: 'Q12518', one: 'tower', many: 'towers' },

  { id: 'Q39614', one: 'cemetery', many: 'cemeteries' },
  { id: 'Q381885', one: 'tomb', many: 'tombs' },
  { id: 'Q839954', one: 'archaeological site', many: 'archaeological sites' },
  { id: 'Q179700', one: 'statue', many: 'statues' },
  { id: 'Q4989906', one: 'monument', many: 'monuments' },
  { id: 'Q852190', one: 'shipwreck', many: 'shipwrecks' },
  { id: 'Q744913', one: 'plane crash', many: 'plane crashes' },

  { id: 'Q8072', one: 'volcano', many: 'volcanoes' },
  { id: 'Q46831', one: 'mountain range', many: 'mountain ranges' },
  { id: 'Q8502', one: 'mountain', many: 'mountains' },
  { id: 'Q54050', one: 'hill', many: 'hills' },
  { id: 'Q35666', one: 'glacier', many: 'glaciers' },
  { id: 'Q35509', one: 'cave', many: 'caves' },
  { id: 'Q39816', one: 'valley', many: 'valleys' },
  { id: 'Q34038', one: 'waterfall', many: 'waterfalls' },
  { id: 'Q4022', one: 'river', many: 'rivers' },
  { id: 'Q131681', one: 'reservoir', many: 'reservoirs' },
  { id: 'Q23397', one: 'lake', many: 'lakes' },
  { id: 'Q39594', one: 'bay', many: 'bays' },
  { id: 'Q40080', one: 'beach', many: 'beaches' },
  { id: 'Q23442', one: 'island', many: 'islands' },
  { id: 'Q4421', one: 'forest', many: 'forests' },
  { id: 'Q46169', one: 'national park', many: 'national parks' },
  { id: 'Q179049', one: 'nature reserve', many: 'nature reserves' },
  { id: 'Q473972', one: 'protected area', many: 'protected areas' },
  { id: 'Q1107656', one: 'garden', many: 'gardens' },
  { id: 'Q22698', one: 'park', many: 'parks' },

  { id: 'Q350895', one: 'abandoned village', many: 'abandoned villages' },
  { id: 'Q5084', one: 'hamlet', many: 'hamlets' },
  { id: 'Q532', one: 'village', many: 'villages' },
  { id: 'Q515', one: 'city', many: 'cities' },
  { id: 'Q3957', one: 'town', many: 'towns' },
  { id: 'Q188509', one: 'suburb', many: 'suburbs' },
  { id: 'Q107390', one: 'state', many: 'states' },
  { id: 'Q34876', one: 'province', many: 'provinces' },
  { id: 'Q6465', one: 'department', many: 'departments' },
  { id: 'Q184188', also: ['Q18524218', 'Q23058'], one: 'canton', many: 'cantons' },
  { id: 'Q28575', also: ['Q47168'], one: 'county', many: 'counties' },
  { id: 'Q149621', also: ['Q1149652'], one: 'district', many: 'districts' },
  { id: 'Q102496', also: ['Q4976993'], one: 'parish', many: 'parishes' },
  { id: 'Q123705', one: 'neighbourhood', many: 'neighbourhoods' },
  { id: 'Q486972', also: ['Q15284'], one: 'town or village', many: 'towns and villages' },
  { id: 'Q174782', one: 'square', many: 'squares' },
  { id: 'Q79007', one: 'street', many: 'streets' },
  { id: 'Q34442', one: 'road', many: 'roads' },

  { id: 'Q1076486', one: 'sports venue', many: 'sports venues' },
  { id: 'Q3947', one: 'house', many: 'houses', isVague: true },
  { id: 'Q41176', one: 'building', many: 'buildings', isVague: true },
];
