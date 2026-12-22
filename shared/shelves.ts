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
const anyOf = (words: string) => `(${words.split(',').map((w) => `TITLE:"${w.trim()}"`).join(' OR ')})`;
/** 題名に words のどれかがあり、not のどれも無い論文。not は、実際に混ざってきた分野違いを外すためのもの */
const inTitle = (words: string, not: string) => `${anyOf(words)} NOT ${anyOf(not)}`;

/**
 * 2026-12-22 に、Vercel の確認用ページで、下の配信元すべてから記事が取れることを確認済み。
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
    papers: { from: 'epmc', query: inTitle(
      'plant, plants, arabidopsis, crop, crops, photosynthesis, stomatal, seedlings, plant roots, maize, tomato, soybean, horticulture, pollination',
      'power plant, power plants, treatment plant, treatment plants, implant, dental, molar, patients, hydrogen peroxide, carbon nitride, covalent organic, photocatalyst, biofuel',
    ) },
  },
  {
    id: 'bio', name: 'バイオ', main: true,
    feeds: [
      { id: 'gen', name: 'GEN', url: 'https://www.genengnews.com/feed/' },
      { id: 'sd-bio', name: 'ScienceDaily バイオ', url: `${SD}/plants_animals/biotechnology.xml` },
    ],
    papers: { from: 'epmc', query: inTitle(
      'synthetic biology, metabolic engineering, enzyme engineering, protein engineering, directed evolution, cell factory, cell factories, precision fermentation, cultivated meat, cultured meat, biomanufacturing, bioprocess, genome editing, gene editing, base editing, biocatalysis, microbial production',
      'cancer, tumor, tumour, carcinoma, patients, retinitis, SARS-CoV-2, surgery, sickle cell, thalassemia, diabetes',
    ) },
  },
  {
    id: 'food', name: '食品', main: true,
    feeds: [
      { id: 'fooddive', name: 'Food Dive', url: 'https://www.fooddive.com/feeds/news/' },
      { id: 'foodsafety', name: 'Food Safety News', url: 'https://www.foodsafetynews.com/feed/' },
      { id: 'sd-food', name: 'ScienceDaily 食品', url: `${SD}/plants_animals/food.xml` },
    ],
    papers: { from: 'epmc', query: inTitle(
      'fermented, plant-based, plant protein, plant proteins, alternative protein, alternative proteins, meat analogue, meat analogues, flavor, flavour, aroma, umami, sweetener, sweeteners, food processing, food packaging, food safety, food preservation, shelf life, functional food, functional foods, dietary fiber, edible insects',
      'insecurity, depressive, depression, tobacco, nicotine, endoscopic, fertilizer, rumen, advertising, cancer, patients',
    ) },
  },
  {
    id: 'drink', name: '飲料', main: true,
    feeds: [
      { id: 'bevnet', name: 'BevNET', url: 'https://www.bevnet.com/feed' },
      { id: 'coffee', name: 'Daily Coffee News', url: 'https://dailycoffeenews.com/feed/' },
    ],
    papers: { from: 'epmc', query: inTitle(
      'beverage, beverages, coffee, tea, matcha, juice, kombucha, kefir, cocoa, oat milk, soft drinks',
      'advertising, wastewater, electrochemical, hysterectomy, inpatient, patients, topical, tea tree, supercapacitor, coffee ring',
    ) },
  },
  {
    id: 'alcohol', name: '酒類', main: true,
    feeds: [
      { id: 'brewbound', name: 'Brewbound', url: 'https://www.brewbound.com/feed' },
      { id: 'vinepair', name: 'VinePair', url: 'https://vinepair.com/feed/' },
    ],
    papers: { from: 'epmc', query: inTitle(
      'wine, wines, winemaking, winery, beer, beers, brewing yeast, brewing yeasts, brewers, hops, sake yeast, sake brewing, japanese sake, rice wine, huangjiu, shochu, awamori, koji, whisky, whiskey, baijiu, distilled spirits, cider, mead',
      'port-wine, port wine, stain, beer-lambert, intraocular, implant, virus, cancer, patients',
    ) },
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
    papers: { from: 'epmc', query: inTitle(
      'randomized trial, randomised trial, clinical trial, meta-analysis',
      'protocol, animal model',
    ) },
  },
  {
    id: 'earth', name: '環境・気候', main: false,
    feeds: [{ id: 'sd-earth', name: 'ScienceDaily 環境', url: `${SD}/earth_climate.xml` }],
    papers: { from: 'epmc', query: inTitle(
      'climate change, biodiversity, ecosystem, ecosystems',
      'cancer, disease, diseases, medications, mental health, supplier',
    ) },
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
