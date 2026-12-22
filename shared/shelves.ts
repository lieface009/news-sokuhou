/** 分野の棚。押すと、その分野の海外メディアと論文がまとめて使えるようになる */
export interface ShelfFeed {
  id: string;
  name: string;
  url: string;
  /** 紹介文が記事の中身ではない配信元（リンク集など） */
  titleOnly?: boolean;
}

export interface Shelf {
  id: string;
  name: string;
  /** 初めからオン */
  main: boolean;
  feeds: ShelfFeed[];
  papers?: { from: 'epmc' | 'arxiv'; query: string };
}

const SD = 'https://www.sciencedaily.com/rss';
const inTitle = (...words: string[]) => `(${words.map((w) => `TITLE:"${w}"`).join(' OR ')})`;

/**
 * 2026-12-22 に確認。ScienceDaily のAI・バイオ・宇宙・医療は配信元の一覧ページでURLを、
 * それ以外はRSSとして読めることまで確かめた。
 * ScienceDaily は、全文を載せず出典とリンクを付ければ使ってよいと明記している。
 *
 * 入れていないもの：
 *  - Nature 系の雑誌：RSSに「全権利留保」とある
 *  - The Spirits Business：自動取得を断っている
 *  - The Drinks Business：RSSが見つからなかった
 */
export const SHELVES: Shelf[] = [
  {
    id: 'plants', name: '植物', main: true,
    feeds: [
      { id: 'botanyone', name: 'Botany One', url: 'https://botany.one/feed/' },
      { id: 'sd-botany', name: 'ScienceDaily 植物', url: `${SD}/plants_animals/botany.xml` },
    ],
    papers: { from: 'epmc', query: inTitle('plant', 'plants', 'arabidopsis', 'crop', 'crops', 'photosynthesis', 'seed', 'root') },
  },
  {
    id: 'bio', name: 'バイオ', main: true,
    feeds: [
      { id: 'gen', name: 'GEN', url: 'https://www.genengnews.com/feed/' },
      { id: 'sd-bio', name: 'ScienceDaily バイオ', url: `${SD}/plants_animals/biotechnology.xml` },
    ],
    papers: { from: 'epmc', query: inTitle('synthetic biology', 'gene editing', 'CRISPR', 'biotechnology', 'metabolic engineering', 'enzyme engineering', 'microbiome', 'cultivated meat') },
  },
  {
    id: 'food', name: '食品', main: true,
    feeds: [
      { id: 'fooddive', name: 'Food Dive', url: 'https://www.fooddive.com/feeds/news/' },
      { id: 'foodsafety', name: 'Food Safety News', url: 'https://www.foodsafetynews.com/feed/' },
      { id: 'sd-food', name: 'ScienceDaily 食品', url: `${SD}/plants_animals/food.xml` },
    ],
    papers: { from: 'epmc', query: inTitle('food', 'foods', 'fermented', 'alternative protein', 'flavor', 'flavour', 'edible', 'dietary fiber') },
  },
  {
    id: 'drink', name: '飲料', main: true,
    feeds: [
      { id: 'bevnet', name: 'BevNET', url: 'https://www.bevnet.com/feed' },
      { id: 'coffee', name: 'Daily Coffee News', url: 'https://dailycoffeenews.com/feed/' },
    ],
    papers: { from: 'epmc', query: inTitle('beverage', 'beverages', 'coffee', 'green tea', 'black tea', 'tea', 'juice', 'kombucha', 'cocoa') },
  },
  {
    id: 'alcohol', name: '酒類', main: true,
    feeds: [
      { id: 'brewbound', name: 'Brewbound', url: 'https://www.brewbound.com/feed' },
      { id: 'vinepair', name: 'VinePair', url: 'https://vinepair.com/feed/' },
    ],
    papers: { from: 'epmc', query: inTitle('wine', 'wines', 'winemaking', 'beer', 'brewing', 'sake', 'whisky', 'whiskey', 'baijiu', 'distilled spirits', 'brewer\'s yeast') },
  },
  {
    id: 'ai', name: 'AI', main: false,
    feeds: [{ id: 'sd-ai', name: 'ScienceDaily AI', url: `${SD}/computers_math/artificial_intelligence.xml` }],
    papers: { from: 'arxiv', query: 'cat:cs.AI' },
  },
  {
    id: 'semi', name: '半導体', main: false,
    feeds: [{ id: 'semieng', name: 'Semiconductor Engineering', url: 'https://semiengineering.com/feed/' }],
    papers: { from: 'arxiv', query: 'all:semiconductor' },
  },
  {
    id: 'space', name: '宇宙', main: false,
    feeds: [
      { id: 'nasa', name: 'NASA', url: 'https://www.nasa.gov/news-release/feed/' },
      { id: 'sd-space', name: 'ScienceDaily 宇宙', url: `${SD}/space_time.xml` },
    ],
    papers: { from: 'arxiv', query: 'cat:astro-ph.EP OR cat:astro-ph.GA' },
  },
  {
    id: 'health', name: '医療・健康', main: false,
    feeds: [{ id: 'sd-health', name: 'ScienceDaily 医療', url: `${SD}/health_medicine.xml` }],
    papers: { from: 'epmc', query: inTitle('randomized trial', 'randomised trial', 'clinical trial', 'meta-analysis') },
  },
  {
    id: 'earth', name: '環境・気候', main: false,
    feeds: [{ id: 'sd-earth', name: 'ScienceDaily 環境', url: `${SD}/earth_climate.xml` }],
    papers: { from: 'epmc', query: inTitle('climate change', 'biodiversity', 'ecosystem') },
  },
  {
    id: 'tech', name: 'IT・技術', main: false,
    feeds: [{ id: 'hn', name: 'Hacker News', url: 'https://hnrss.org/frontpage', titleOnly: true }],
  },
  {
    id: 'games', name: 'ゲーム', main: false,
    feeds: [{ id: 'gamedev', name: 'Game Developer', url: 'https://www.gamedeveloper.com/rss.xml' }],
  },
];

export const SHELF_FEEDS = SHELVES.flatMap((s) => s.feeds);
