// Shared helpers for the API functions. Files starting with "_" are not routes on Vercel.

// Extra info per country: IKEA site (only where IKEA sells there) and Amazon site (if any).
// Any other 2-letter country code also works: shops then come from the AI's web search.
const IKEA = {
  TR: "tr/tr", AE: "ae/en", GB: "gb/en", DE: "de/de", FR: "fr/fr", US: "us/en",
  AT: "at/de", BE: "be/fr", HR: "hr/hr", CZ: "cz/cs", DK: "dk/da", EE: "ee/et", FI: "fi/fi", HU: "hu/hu",
  IE: "ie/en", IT: "it/it", LV: "lv/lv", LT: "lt/lt", NL: "nl/nl", NO: "no/no", PL: "pl/pl", PT: "pt/pt",
  RO: "ro/ro", RS: "rs/sr", SK: "sk/sk", SI: "si/sl", ES: "es/es", SE: "se/sv", CH: "ch/de",
  SA: "sa/en", QA: "qa/en", KW: "kw/en", BH: "bh/en", OM: "om/en", JO: "jo/en", IL: "il/he", EG: "eg/en",
  MA: "ma/fr", IN: "in/en", CN: "cn/zh", JP: "jp/ja", KR: "kr/ko", SG: "sg/en", MY: "my/en", TH: "th/en",
  ID: "id/id", PH: "ph/en", CA: "ca/en", MX: "mx/es", CL: "cl/es", CO: "co/es", AU: "au/en", NZ: "nz/en"
};
const AMAZON = {
  TR: "amazon.com.tr", AE: "amazon.ae", GB: "amazon.co.uk", DE: "amazon.de", FR: "amazon.fr", US: "amazon.com",
  CA: "amazon.ca", MX: "amazon.com.mx", BR: "amazon.com.br", AU: "amazon.com.au", IN: "amazon.in", JP: "amazon.co.jp",
  SG: "amazon.sg", SA: "amazon.sa", EG: "amazon.eg", NL: "amazon.nl", ES: "amazon.es", IT: "amazon.it",
  PL: "amazon.pl", SE: "amazon.se", BE: "amazon.com.be", IE: "amazon.ie", AT: "amazon.de", LU: "amazon.fr"
};
const country = (cc, name) => ({ code: cc, name: name || cc, gl: cc.toLowerCase(), ikea: IKEA[cc], amazon: AMAZON[cc] });
const validCode = v => (/^[A-Z]{2}$/.test(String(v || "")) ? v : "US");
const validCurrency = v => (/^[A-Z]{3}$/.test(String(v || "")) ? v : "USD");

// Shops checked to operate in each country (Nov 2026). "site" only where the domain is certain.
// price: 1 budget, 2 mid, 3 premium.  sells: what they are good for.
// kind: store (default) | online (online marketplace) | bazaar (furniture market/complex) | used (second-hand classifieds)
const STORES = {
  AZ: [
    { name: "JYSK", sells: "Beds, mattresses, textiles, basics", price: 1 },
    { name: "Embawood", sells: "Flat-pack furniture, sofas, kitchens", price: 2 },
    { name: "Perla Furniture", sells: "Living and bedroom furniture", price: 2 },
    { name: "Saloglu", site: "saloglu.com", sells: "Sofas, armchairs, mattresses", price: 2 },
    { name: "English Home", sells: "Textiles, decor, small furniture", price: 2 },
    { name: "Trendyol", site: "trendyol.com", kind: "online", sells: "Online marketplace, home and decor", price: 1 },
    { name: "Birmarket", site: "birmarket.az", kind: "online", sells: "Online marketplace (was Umico)", price: 1 },
    { name: "Tap.az", site: "tap.az", kind: "used", sells: "Classifieds, new and used", price: 1 },
    { name: "Lalafo.az", site: "lalafo.az", kind: "used", sells: "Classifieds, new and used", price: 1 }
  ],
  TR: [
    { name: "IKEA", site: "ikea.com", sells: "Everything for the home", price: 1 },
    { name: "Koçtaş", site: "koctas.com.tr", sells: "DIY, paint, lighting, storage", price: 1 },
    { name: "İstikbal", site: "istikbal.com.tr", sells: "Sofas, beds, dining sets", price: 2 },
    { name: "Bellona", site: "bellona.com.tr", sells: "Sofas, bedroom furniture", price: 2 },
    { name: "Vivense", site: "vivense.com", sells: "Online furniture and decor", price: 2 },
    { name: "English Home", site: "englishhome.com", sells: "Textiles, decor", price: 2 },
    { name: "Madame Coco", site: "madamecoco.com", sells: "Decor, textiles, tableware", price: 1 },
    { name: "Trendyol", site: "trendyol.com", kind: "online", sells: "Biggest online market in Türkiye", price: 1 },
    { name: "Hepsiburada", site: "hepsiburada.com", kind: "online", sells: "Online market", price: 1 },
    { name: "Masko", kind: "bazaar", sells: "Furniture complex with hundreds of shops (Istanbul)", price: 2 },
    { name: "Modoko", kind: "bazaar", sells: "Furniture centre (Istanbul, Ümraniye)", price: 2 },
    { name: "Sahibinden", site: "sahibinden.com", kind: "used", sells: "Classifieds, new and used", price: 1 }
  ],
  GE: [
    { name: "JYSK", site: "jysk.ge", sells: "Beds, mattresses, textiles, basics", price: 1 },
    { name: "Danish House", sells: "Furniture and home goods", price: 2 },
    { name: "Embawood", site: "embawood.ge", sells: "Flat-pack furniture, sofas, kitchens", price: 2 },
    { name: "MyMarket.ge", site: "mymarket.ge", kind: "online", sells: "Online marketplace, new and used", price: 1 },
    { name: "Lilo Mall", kind: "bazaar", sells: "Huge market near Tbilisi, furniture zone, cash", price: 1 },
    { name: "SS.ge", site: "ss.ge", kind: "used", sells: "Classifieds, new and used", price: 1 }
  ],
  KZ: [
    { name: "Lemana PRO", site: "lemanapro.kz", sells: "DIY, paint, lighting, storage (was Leroy Merlin)", price: 1 },
    { name: "OBI", sells: "DIY, garden, home basics", price: 1 },
    { name: "Kaspi.kz", site: "kaspi.kz", kind: "online", sells: "Online marketplace with home delivery", price: 1 },
    { name: "Armada", kind: "bazaar", sells: "Big furniture mall with many shops", price: 2 },
    { name: "OLX.kz", site: "olx.kz", kind: "used", sells: "Classifieds, new and used", price: 1 }
  ],
  AE: [
    { name: "IKEA", site: "ikea.com", sells: "Everything for the home", price: 1 },
    { name: "Home Centre", site: "homecentre.com", sells: "Furniture and decor", price: 2 },
    { name: "Danube Home", site: "danubehome.com", sells: "Furniture, decor, outdoor", price: 1 },
    { name: "Pan Home", site: "panemirates.com", sells: "Furniture and decor (was Pan Emirates)", price: 2 },
    { name: "Crate & Barrel", site: "crateandbarrel.me", sells: "Premium furniture and decor", price: 3 },
    { name: "Noon", site: "noon.com", kind: "online", sells: "Online market", price: 1 },
    { name: "Amazon.ae", site: "amazon.ae", kind: "online", sells: "Online market", price: 1 },
    { name: "Dragon Mart", kind: "bazaar", sells: "Huge market, home goods (Dubai)", price: 1 },
    { name: "Dubizzle", site: "dubizzle.com", kind: "used", sells: "Classifieds, new and used", price: 1 }
  ],
  GB: [
    { name: "IKEA", site: "ikea.com", sells: "Everything for the home", price: 1 },
    { name: "Dunelm", site: "dunelm.com", sells: "Furniture, curtains, textiles", price: 1 },
    { name: "John Lewis", site: "johnlewis.com", sells: "Furniture, lighting, rugs", price: 3 },
    { name: "Argos", site: "argos.co.uk", sells: "Budget furniture, fast delivery", price: 1 },
    { name: "B&Q", site: "diy.com", sells: "Paint, shelving, DIY", price: 1 },
    { name: "Amazon UK", site: "amazon.co.uk", kind: "online", sells: "Online market", price: 1 },
    { name: "eBay", site: "ebay.co.uk", kind: "used", sells: "New and used, auctions", price: 1 },
    { name: "Gumtree", site: "gumtree.com", kind: "used", sells: "Local classifieds", price: 1 }
  ],
  DE: [
    { name: "IKEA", site: "ikea.com", sells: "Everything for the home", price: 1 },
    { name: "XXXLutz", site: "xxxlutz.de", sells: "Large furniture store", price: 2 },
    { name: "Höffner", site: "hoeffner.de", sells: "Furniture and kitchens", price: 2 },
    { name: "home24", site: "home24.de", sells: "Online furniture", price: 2 },
    { name: "OBI", site: "obi.de", sells: "Paint, DIY, storage", price: 1 },
    { name: "Amazon.de", site: "amazon.de", kind: "online", sells: "Online market", price: 1 },
    { name: "Otto", site: "otto.de", kind: "online", sells: "Online furniture and home", price: 2 },
    { name: "Kleinanzeigen", site: "kleinanzeigen.de", kind: "used", sells: "Local classifieds", price: 1 }
  ],
  FR: [
    { name: "IKEA", site: "ikea.com", sells: "Everything for the home", price: 1 },
    { name: "Maisons du Monde", site: "maisonsdumonde.com", sells: "Furniture and decor", price: 2 },
    { name: "Conforama", site: "conforama.fr", sells: "Budget furniture", price: 1 },
    { name: "BUT", site: "but.fr", sells: "Furniture and appliances", price: 1 },
    { name: "Leroy Merlin", site: "leroymerlin.fr", sells: "Paint, DIY, lighting", price: 1 },
    { name: "Amazon.fr", site: "amazon.fr", kind: "online", sells: "Online market", price: 1 },
    { name: "Cdiscount", site: "cdiscount.com", kind: "online", sells: "Online market", price: 1 },
    { name: "Leboncoin", site: "leboncoin.fr", kind: "used", sells: "Local classifieds", price: 1 }
  ],
  US: [
    { name: "IKEA", site: "ikea.com", sells: "Everything for the home", price: 1 },
    { name: "Target", site: "target.com", sells: "Budget furniture and decor", price: 1 },
    { name: "Wayfair", site: "wayfair.com", sells: "Online furniture, huge range", price: 2 },
    { name: "West Elm", site: "westelm.com", sells: "Modern furniture", price: 3 },
    { name: "Crate & Barrel", site: "crateandbarrel.com", sells: "Premium furniture and decor", price: 3 },
    { name: "The Home Depot", site: "homedepot.com", sells: "Paint, lighting, DIY", price: 1 },
    { name: "Amazon", site: "amazon.com", kind: "online", sells: "Online market", price: 1 },
    { name: "Etsy", site: "etsy.com", kind: "online", sells: "Handmade decor and furniture", price: 2 },
    { name: "Craigslist", site: "craigslist.org", kind: "used", sells: "Local classifieds", price: 1 }
  ]
};

// More countries (big, well-known names; kind as above). Verify list: see README "Checking the shop lists".
const S = (name, kind, sells, price = 1, site) => ({ name, kind, sells, price, ...(site ? { site } : {}) });
Object.assign(STORES, {
  SA: [S("Home Centre", "store", "Furniture and decor", 2, "homecentre.com"), S("Abyat", "store", "Home, furniture, DIY", 2, "abyat.com"), S("SACO", "store", "DIY, storage, tools", 1),
       S("Noon", "online", "Online market", 1, "noon.com"), S("Haraj", "used", "Classifieds, new and used", 1, "haraj.com.sa")],
  QA: [S("Home Centre", "store", "Furniture and decor", 2, "homecentre.com"), S("Qatar Living", "used", "Classifieds", 1, "qatarliving.com")],
  KW: [S("Home Centre", "store", "Furniture and decor", 2, "homecentre.com")],
  BH: [S("Home Centre", "store", "Furniture and decor", 2, "homecentre.com")],
  OM: [S("Home Centre", "store", "Furniture and decor", 2, "homecentre.com")],
  EG: [S("Noon", "online", "Online market", 1, "noon.com"), S("Dubizzle Egypt", "used", "Classifieds (was OLX)", 1, "dubizzle.com.eg")],
  IN: [S("Pepperfry", "online", "Online furniture", 2, "pepperfry.com"), S("Urban Ladder", "online", "Online furniture", 2, "urbanladder.com"),
       S("Home Centre", "store", "Furniture and decor", 2, "homecentre.in"), S("Flipkart", "online", "Online market", 1, "flipkart.com"),
       S("OLX India", "used", "Classifieds", 1, "olx.in")],
  PK: [S("Interwood", "store", "Furniture, kitchens, wardrobes", 2, "interwood.pk"), S("Habitt", "store", "Furniture and decor", 2, "habitt.com"), S("Daraz", "online", "Online market", 1, "daraz.pk"),
       S("OLX Pakistan", "used", "Classifieds", 1, "olx.com.pk")],
  CA: [S("Structube", "store", "Modern furniture", 2, "structube.com"), S("The Brick", "store", "Furniture, mattresses", 2, "thebrick.com"),
       S("Leon's", "store", "Furniture, appliances", 2, "leons.ca"), S("Canadian Tire", "store", "Home, storage, tools", 1, "canadiantire.ca"),
       S("Wayfair Canada", "online", "Online furniture", 2, "wayfair.ca"), S("Kijiji", "used", "Classifieds", 1, "kijiji.ca")],
  AU: [S("Freedom", "store", "Furniture and decor", 2, "freedom.com.au"), S("Fantastic Furniture", "store", "Budget furniture", 1, "fantasticfurniture.com.au"),
       S("Kmart", "store", "Cheap home basics", 1, "kmart.com.au"), S("Bunnings", "store", "Paint, DIY, storage", 1, "bunnings.com.au"),
       S("Temple & Webster", "online", "Online furniture", 2, "templeandwebster.com.au"), S("Gumtree", "used", "Classifieds", 1, "gumtree.com.au")],
  NZ: [S("Briscoes", "store", "Homeware, textiles", 1, "briscoes.co.nz"), S("Mitre 10", "store", "Paint, DIY", 1, "mitre10.co.nz"),
       S("Trade Me", "used", "Marketplace, new and used", 1, "trademe.co.nz")],
  NL: [S("Leen Bakker", "store", "Budget furniture", 1, "leenbakker.nl"), S("Kwantum", "store", "Furniture, curtains, floors", 1, "kwantum.nl"),
       S("Gamma", "store", "Paint, DIY", 1, "gamma.nl"), S("bol", "online", "Online market", 1, "bol.com"), S("Marktplaats", "used", "Classifieds", 1, "marktplaats.nl")],
  BE: [S("bol", "online", "Online market", 1, "bol.com"), S("2dehands", "used", "Classifieds", 1, "2dehands.be")],
  ES: [S("Leroy Merlin", "store", "Paint, DIY, lighting", 1, "leroymerlin.es"), S("Conforama", "store", "Budget furniture", 1, "conforama.es"),
       S("Maisons du Monde", "store", "Furniture and decor", 2, "maisonsdumonde.com"), S("Wallapop", "used", "Second-hand app", 1, "wallapop.com"),
       S("Milanuncios", "used", "Classifieds", 1, "milanuncios.com")],
  IT: [S("Mondo Convenienza", "store", "Budget furniture", 1, "mondoconv.it"), S("Leroy Merlin", "store", "Paint, DIY, lighting", 1, "leroymerlin.it"),
       S("Maisons du Monde", "store", "Furniture and decor", 2, "maisonsdumonde.com"), S("Subito", "used", "Classifieds", 1, "subito.it")],
  PT: [S("Leroy Merlin", "store", "Paint, DIY, lighting", 1, "leroymerlin.pt"), S("Conforama", "store", "Budget furniture", 1, "conforama.pt"),
       S("OLX Portugal", "used", "Classifieds", 1, "olx.pt")],
  PL: [S("Black Red White", "store", "Furniture", 2, "brw.pl"), S("Agata Meble", "store", "Furniture", 2, "agatameble.pl"), S("JYSK", "store", "Beds, textiles, basics", 1, "jysk.pl"),
       S("Castorama", "store", "Paint, DIY", 1, "castorama.pl"), S("Allegro", "online", "Biggest online market in Poland", 1, "allegro.pl"), S("OLX", "used", "Classifieds", 1, "olx.pl")],
  CZ: [S("JYSK", "store", "Beds, textiles, basics", 1, "jysk.cz"), S("XXXLutz", "store", "Large furniture store", 2, "xxxlutz.cz"), S("Bazoš", "used", "Classifieds", 1, "bazos.cz")],
  RO: [S("JYSK", "store", "Beds, textiles, basics", 1, "jysk.ro"), S("Dedeman", "store", "DIY, paint, home", 1, "dedeman.ro"), S("Mobexpert", "store", "Furniture", 2, "mobexpert.ro"),
       S("eMAG", "online", "Online market", 1, "emag.ro"), S("OLX", "used", "Classifieds", 1, "olx.ro")],
  HU: [S("JYSK", "store", "Beds, textiles, basics", 1, "jysk.hu"), S("XXXLutz", "store", "Large furniture store", 2, "xxxlutz.hu"), S("OBI", "store", "Paint, DIY", 1, "obi.hu")],
  UA: [S("JYSK", "store", "Beds, textiles, basics", 1, "jysk.ua"), S("Epicentr", "store", "Huge home and DIY stores", 1, "epicentrk.ua"),
       S("Rozetka", "online", "Online market", 1, "rozetka.com.ua"), S("Prom.ua", "online", "Online market", 1, "prom.ua"), S("OLX", "used", "Classifieds", 1, "olx.ua")],
  RU: [S("Hoff", "store", "Furniture and home", 2, "hoff.ru"), S("Lemana PRO", "store", "DIY, paint (was Leroy Merlin)", 1, "lemanapro.ru"),
       S("Ozon", "online", "Online market", 1, "ozon.ru"), S("Wildberries", "online", "Online market", 1, "wildberries.ru"), S("Avito", "used", "Classifieds", 1, "avito.ru")],
  UZ: [S("Uzum Market", "online", "Online market", 1, "uzum.uz"), S("OLX", "used", "Classifieds", 1, "olx.uz")],
  AM: [S("JYSK", "store", "Beds, textiles, basics", 1), S("List.am", "used", "Classifieds", 1, "list.am")],
  IL: [S("Yad2", "used", "Classifieds", 1, "yad2.co.il")],
  MA: [S("Kitea", "store", "Furniture and decor", 2, "kitea.com"), S("Avito", "used", "Classifieds", 1, "avito.ma")],
  ZA: [S("Coricraft", "store", "Furniture", 2, "coricraft.co.za"), S("@home", "store", "Homeware, textiles", 2), S("Mr Price Home", "store", "Budget homeware", 1, "mrphome.com"),
       S("Builders", "store", "DIY, paint", 1, "builders.co.za"), S("Takealot", "online", "Online market", 1, "takealot.com"), S("Gumtree", "used", "Classifieds", 1, "gumtree.co.za")],
  NG: [S("Jumia", "online", "Online market", 1, "jumia.com.ng"), S("Jiji", "used", "Classifieds", 1, "jiji.ng")],
  KE: [S("Jumia", "online", "Online market", 1, "jumia.co.ke"), S("Jiji", "used", "Classifieds", 1, "jiji.co.ke")],
  BR: [S("Tok&Stok", "store", "Modern furniture", 2, "tokstok.com.br"), S("Leroy Merlin", "store", "Paint, DIY", 1, "leroymerlin.com.br"),
       S("Magazine Luiza", "online", "Online market", 1, "magazineluiza.com.br"), S("MadeiraMadeira", "online", "Online furniture", 1, "madeiramadeira.com.br"),
       S("Mercado Livre", "online", "Online market", 1, "mercadolivre.com.br"), S("OLX", "used", "Classifieds", 1, "olx.com.br")],
  MX: [S("Liverpool", "store", "Department store, furniture", 2, "liverpool.com.mx"), S("Coppel", "store", "Budget furniture", 1, "coppel.com"),
       S("The Home Depot", "store", "Paint, DIY", 1, "homedepot.com.mx"), S("Mercado Libre", "online", "Online market", 1, "mercadolibre.com.mx")],
  AR: [S("Easy", "store", "DIY, home", 1, "easy.com.ar"), S("Mercado Libre", "online", "Online market", 1, "mercadolibre.com.ar")],
  CL: [S("Sodimac", "store", "DIY, home, furniture", 1, "sodimac.cl"), S("Falabella", "store", "Department store, furniture", 2, "falabella.com"),
       S("Mercado Libre", "online", "Online market", 1, "mercadolibre.cl")],
  CO: [S("Homecenter", "store", "DIY, home, furniture", 1, "homecenter.com.co"), S("Falabella", "store", "Department store, furniture", 2, "falabella.com.co"),
       S("Mercado Libre", "online", "Online market", 1, "mercadolibre.com.co")],
  JP: [S("Nitori", "store", "Budget furniture, biggest chain", 1, "nitori-net.jp"), S("Muji", "store", "Simple furniture and storage", 2, "muji.com"),
       S("Rakuten", "online", "Online market", 1, "rakuten.co.jp"), S("Mercari", "used", "Second-hand app", 1, "https://jp.mercari.com")],
  KR: [S("Hanssem", "store", "Furniture and kitchens", 2, "hanssem.com"), S("Coupang", "online", "Online market", 1, "coupang.com"), S("Karrot", "used", "Local second-hand app", 1, "daangn.com")],
  CN: [S("Taobao", "online", "Online market", 1, "taobao.com"), S("JD.com", "online", "Online market", 1, "jd.com"), S("Xianyu", "used", "Second-hand app", 1, "goofish.com")],
  SG: [S("Courts", "store", "Furniture, appliances", 2, "courts.com.sg"), S("Castlery", "online", "Online furniture", 2, "castlery.com"),
       S("Shopee", "online", "Online market", 1, "shopee.sg"), S("Lazada", "online", "Online market", 1, "lazada.sg"), S("Carousell", "used", "Second-hand app", 1, "carousell.sg")],
  MY: [S("Courts", "store", "Furniture, appliances", 2, "courts.com.my"), S("Shopee", "online", "Online market", 1, "shopee.com.my"),
       S("Lazada", "online", "Online market", 1, "lazada.com.my"), S("Mudah.my", "used", "Classifieds", 1, "mudah.my")],
  TH: [S("Index Living Mall", "store", "Furniture", 2, "indexlivingmall.com"), S("HomePro", "store", "Home and DIY", 1, "homepro.co.th"),
       S("Shopee", "online", "Online market", 1, "shopee.co.th"), S("Lazada", "online", "Online market", 1, "lazada.co.th")],
  ID: [S("Informa", "store", "Furniture", 2, "informa.co.id"), S("Tokopedia", "online", "Online market", 1, "tokopedia.com"), S("Shopee", "online", "Online market", 1, "shopee.co.id")],
  PH: [S("SM Home", "store", "Homeware", 1), S("Mandaue Foam", "store", "Furniture, mattresses", 2, "mandauefoam.ph"),
       S("Shopee", "online", "Online market", 1, "shopee.ph"), S("Lazada", "online", "Online market", 1, "lazada.com.ph"), S("Carousell", "used", "Second-hand app", 1, "carousell.ph")],
  VN: [S("Shopee", "online", "Online market", 1, "shopee.vn"), S("Lazada", "online", "Online market", 1, "lazada.vn"), S("Chợ Tốt", "used", "Classifieds", 1, "chotot.com")]
});

// Amazon Associates: set AMAZON_TAG (or AMAZON_TAG_DE, AMAZON_TAG_UK…) on Vercel to earn a small fee.
function affTag(domain) {
  const cc = { "amazon.co.uk": "UK", "amazon.de": "DE", "amazon.fr": "FR", "amazon.com.tr": "TR", "amazon.ae": "AE" }[domain];
  const t = (cc && process.env[`AMAZON_TAG_${cc}`]) || (domain === "amazon.com" && process.env.AMAZON_TAG) || "";
  return /^[\w-]{3,40}$/.test(t) ? `&tag=${t}` : "";
}

const maps = text => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;
const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

// One store's links for one search
function storeLinks(store, query, c, city) {
  const q = encodeURIComponent(query);
  const domain = store.site?.replace(/^https:\/\//, "");
  let search;
  if (store.name === "IKEA" && c.ikea) search = `https://www.ikea.com/${c.ikea}/search/?q=${q}`;
  else if (domain) search = `https://www.google.com/search?q=${encodeURIComponent(`site:${domain} ${query}`)}`;
  else search = `https://www.google.com/search?q=${encodeURIComponent(`${store.name} ${query} ${city}`)}`;
  const site = domain ? (domain === store.site ? `https://www.${domain}` : store.site) : null;
  return { search, site, map: maps(`${store.name} ${city}, ${c.name}`) };
}

// The rest of the world (Dec 2026). Big chains, marketplaces and classifieds people really use.
// Sites only where the domain is well known; small countries fall back to Facebook Marketplace.
const FB = S("Facebook Marketplace", "used", "Local second-hand and new furniture", 1, "facebook.com/marketplace");
const JY = site => S("JYSK", "store", "Beds, mattresses, textiles, basics", 1, site);
const CA_ = S("CoinAfrique", "used", "Classifieds, new and used", 1, "coinafrique.com");
const E24 = S("Encuentra24", "used", "Classifieds, new and used", 1, "encuentra24.com");
const SOOQ = S("OpenSooq", "used", "Classifieds, new and used", 1, "opensooq.com");
const ML = site => S("Mercado Libre", "online", "Biggest online market", 1, site);
const JIJI = site => S("Jiji", "used", "Classifieds, new and used", 1, site);
const JUMIA = site => S("Jumia", "online", "Online market", 1, site);
const DARAZ = site => S("Daraz", "online", "Online market", 1, site);
Object.assign(STORES, {
  // Europe
  AT: [S("XXXLutz", "store", "Big furniture store", 2, "xxxlutz.at"), S("Möbelix", "store", "Budget furniture", 1, "moebelix.at"), S("mömax", "store", "Young, cheap furniture", 1, "moemax.at"),
       JY("jysk.at"), S("OBI", "store", "DIY, paint, lighting", 1, "obi.at"), S("Hornbach", "store", "DIY, paint, flooring", 1, "hornbach.at"), S("willhaben", "used", "Classifieds, new and used", 1, "willhaben.at")],
  CH: [S("Pfister", "store", "Furniture and decor", 3, "pfister.ch"), S("Micasa", "store", "Furniture (Migros)", 2, "micasa.ch"), S("Conforama", "store", "Budget furniture", 1, "conforama.ch"),
       JY("jysk.ch"), S("Galaxus", "online", "Online market", 2, "galaxus.ch"), S("Ricardo", "used", "Auctions, new and used", 1, "ricardo.ch"), S("tutti.ch", "used", "Classifieds", 1, "tutti.ch")],
  LI: [S("Pfister", "store", "Furniture and decor (Swiss)", 3, "pfister.ch"), S("Galaxus", "online", "Online market", 2, "galaxus.ch"), S("tutti.ch", "used", "Classifieds", 1, "tutti.ch")],
  LU: [S("IKEA", "store", "Everything for the home", 1, "ikea.com"), S("Amazon", "online", "Online market", 1, "amazon.fr"), FB],
  MC: [S("IKEA", "store", "Everything for the home (Nice)", 1, "ikea.com"), S("Leboncoin", "used", "Classifieds (France)", 1, "leboncoin.fr")],
  AD: [S("Leroy Merlin", "store", "DIY, paint (Spain/France)", 1, "leroymerlin.es"), S("Wallapop", "used", "Second-hand app (Spain)", 1, "wallapop.com"), FB],
  SM: [S("Mondo Convenienza", "store", "Budget furniture (Italy)", 1, "mondoconv.it"), S("Subito", "used", "Classifieds (Italy)", 1, "subito.it")],
  IE: [S("Harvey Norman", "store", "Furniture, beds, appliances", 2, "harveynorman.ie"), S("DFS", "store", "Sofas", 2, "dfs.ie"), JY("jysk.ie"),
       S("Woodie's", "store", "DIY, paint, garden", 1, "woodies.ie"), S("DoneDeal", "used", "Classifieds, new and used", 1, "donedeal.ie"), S("Adverts.ie", "used", "Second-hand", 1, "adverts.ie")],
  DK: [JY("jysk.dk"), S("ILVA", "store", "Furniture and decor", 2, "ilva.dk"), S("Søstrene Grene", "store", "Cheap decor", 1, "sostrenegrene.com"),
       S("Bauhaus", "store", "DIY, paint", 1, "bauhaus.dk"), S("DBA", "used", "Classifieds, new and used", 1, "dba.dk")],
  SE: [JY("jysk.se"), S("Mio", "store", "Furniture", 2, "mio.se"), S("Rusta", "store", "Cheap home basics", 1, "rusta.com"), S("Clas Ohlson", "store", "Lighting, storage, tools", 1, "clasohlson.com"),
       S("Bauhaus", "store", "DIY, paint", 1, "bauhaus.se"), S("Blocket", "used", "Classifieds, new and used", 1, "blocket.se")],
  NO: [JY("jysk.no"), S("Bohus", "store", "Furniture", 2, "bohus.no"), S("Skeidar", "store", "Furniture", 2, "skeidar.no"), S("Clas Ohlson", "store", "Lighting, storage, tools", 1, "clasohlson.com"),
       S("FINN.no", "used", "Classifieds, new and used", 1, "finn.no")],
  FI: [JY("jysk.fi"), S("Asko", "store", "Furniture", 2, "asko.fi"), S("Sotka", "store", "Furniture", 2, "sotka.fi"), S("Clas Ohlson", "store", "Lighting, storage, tools", 1, "clasohlson.com"),
       S("Tori.fi", "used", "Classifieds, new and used", 1, "tori.fi")],
  IS: [S("IKEA", "store", "Everything for the home", 1, "ikea.is"), JY("jysk.is"), S("Bland.is", "used", "Classifieds", 1, "bland.is")],
  EE: [JY("jysk.ee"), S("Bauhof", "store", "DIY, paint", 1, "bauhof.ee"), S("Hansapost", "online", "Online market", 1, "hansapost.ee"), S("Okidoki", "used", "Classifieds", 1, "okidoki.ee")],
  LV: [JY("jysk.lv"), S("Depo", "store", "DIY, paint, home", 1, "depo.lv"), S("220.lv", "online", "Online market", 1, "220.lv"), S("SS.com", "used", "Classifieds", 1, "ss.com")],
  LT: [JY("jysk.lt"), S("Senukai", "store", "DIY, home, furniture", 1, "senukai.lt"), S("Pigu.lt", "online", "Online market", 1, "pigu.lt"), S("Skelbiu.lt", "used", "Classifieds", 1, "skelbiu.lt")],
  SK: [JY("jysk.sk"), S("Möbelix", "store", "Budget furniture", 1, "moebelix.sk"), S("Hornbach", "store", "DIY, paint", 1, "hornbach.sk"), S("Bazoš", "used", "Classifieds", 1, "bazos.sk")],
  SI: [JY("jysk.si"), S("Lesnina", "store", "Furniture", 2, "lesnina.si"), S("Merkur", "store", "DIY, home", 1, "merkur.si"), S("Bolha", "used", "Classifieds", 1, "bolha.com")],
  HR: [JY("jysk.hr"), S("Lesnina", "store", "Furniture", 2, "lesnina.hr"), S("Emmezeta", "store", "Furniture and home", 1, "emmezeta.hr"), S("Pevex", "store", "DIY, home", 1, "pevex.hr"),
       S("Njuškalo", "used", "Classifieds, new and used", 1, "njuskalo.hr")],
  RS: [JY("jysk.rs"), S("Forma Ideale", "store", "Local furniture maker", 2, "formaideale.rs"), S("Emmezeta", "store", "Furniture and home", 1, "emmezeta.rs"),
       S("KupujemProdajem", "used", "Classifieds, new and used", 1, "kupujemprodajem.com")],
  BA: [JY("jysk.ba"), S("OLX.ba", "used", "Classifieds, new and used", 1, "olx.ba"), FB],
  ME: [S("JYSK", "store", "Beds, textiles, basics", 1), FB],
  MK: [JY("jysk.mk"), S("Pazar3", "used", "Classifieds", 1, "pazar3.mk"), FB],
  AL: [JY("jysk.al"), S("Merrjep", "used", "Classifieds", 1, "merrjep.al"), FB],
  XK: [S("JYSK", "store", "Beds, textiles, basics", 1), FB],
  BG: [S("IKEA", "store", "Everything for the home", 1, "ikea.bg"), JY("jysk.bg"), S("Praktiker", "store", "DIY, paint", 1, "praktiker.bg"), S("Mr. Bricolage", "store", "DIY, home", 1, "mr-bricolage.bg"),
       S("eMAG", "online", "Online market", 1, "emag.bg"), S("OLX.bg", "used", "Classifieds", 1, "olx.bg")],
  GR: [S("IKEA", "store", "Everything for the home", 1, "ikea.gr"), JY("jysk.gr"), S("Leroy Merlin", "store", "DIY, paint", 1, "leroymerlin.gr"), S("Praktiker", "store", "DIY, home", 1, "praktiker.gr"),
       S("Skroutz", "online", "Price compare + online market", 1, "skroutz.gr"), FB],
  CY: [S("IKEA", "store", "Everything for the home", 1, "ikea.com.cy"), S("Bazaraki", "used", "Classifieds, new and used", 1, "bazaraki.com"), FB],
  MT: [S("JYSK", "store", "Beds, textiles, basics", 1), S("MaltaPark", "used", "Classifieds", 1, "maltapark.com"), FB],
  MD: [JY("jysk.md"), S("999.md", "used", "Classifieds, new and used", 1, "999.md")],
  BY: [S("OMA", "store", "DIY, home, furniture", 1, "oma.by"), S("Onliner", "online", "Online catalog and shops", 1, "onliner.by"), S("Kufar", "used", "Classifieds, new and used", 1, "kufar.by")],
  // Middle East and Asia
  JO: [S("Home Centre", "store", "Furniture and decor", 2, "homecentre.com"), SOOQ],
  LB: [S("Dubizzle Lebanon", "used", "Classifieds (was OLX)", 1, "dubizzle.com.lb"), FB],
  IQ: [SOOQ, FB], SY: [SOOQ, FB], YE: [SOOQ, FB], LY: [SOOQ, FB], PS: [SOOQ, FB],
  IR: [S("Digikala", "online", "Biggest online market", 1, "digikala.com"), S("Divar", "used", "Classifieds, new and used", 1, "divar.ir")],
  AF: [FB],
  BD: [S("Hatil", "store", "Furniture", 2, "hatil.com"), S("Otobi", "store", "Furniture", 2, "otobi.com"), DARAZ("daraz.com.bd"), S("Bikroy", "used", "Classifieds", 1, "bikroy.com")],
  LK: [S("Damro", "store", "Furniture", 1, "damro.lk"), DARAZ("daraz.lk"), S("ikman", "used", "Classifieds", 1, "ikman.lk")],
  NP: [DARAZ("daraz.com.np"), S("Hamrobazar", "used", "Classifieds", 1, "hamrobazaar.com"), FB],
  BT: [FB], MV: [FB], MM: [FB], LA: [FB], BN: [FB], TL: [FB], TM: [FB],
  KH: [S("Khmer24", "used", "Classifieds, new and used", 1, "khmer24.com"), FB],
  MN: [S("Unegui.mn", "used", "Classifieds", 1, "unegui.mn"), FB],
  TW: [S("IKEA", "store", "Everything for the home", 1, "ikea.com.tw"), S("HOLA", "store", "Home and decor", 2), S("Shopee", "online", "Online market", 1, "shopee.tw"), FB],
  HK: [S("IKEA", "store", "Everything for the home", 1, "ikea.com.hk"), S("Pricerite", "store", "Small-flat furniture, storage", 1, "pricerite.com.hk"),
       S("HKTVmall", "online", "Online market", 1, "hktvmall.com"), S("Carousell", "used", "Second-hand app", 1, "carousell.com.hk")],
  MO: [S("IKEA", "store", "Everything for the home", 1), FB],
  KG: [S("Lalafo", "used", "Classifieds, new and used", 1, "lalafo.kg"), FB],
  TJ: [S("JYSK", "store", "Beds, textiles, basics", 1), S("Somon.tj", "used", "Classifieds", 1, "somon.tj")],
  // Africa
  DZ: [S("Ouedkniss", "used", "Classifieds, new and used", 1, "ouedkniss.com"), FB],
  TN: [S("Tayara", "used", "Classifieds, new and used", 1, "tayara.tn"), FB],
  GH: [JUMIA("jumia.com.gh"), JIJI("jiji.com.gh"), FB],
  UG: [JUMIA("jumia.ug"), JIJI("jiji.ug"), FB],
  TZ: [JIJI("jiji.co.tz"), FB],
  ET: [JIJI("jiji.com.et"), FB],
  CI: [JUMIA("jumia.ci"), CA_, FB],
  SN: [CA_, FB], CM: [CA_, FB], BJ: [CA_, FB], TG: [CA_, FB], ML: [CA_, FB], BF: [CA_, FB], GN: [CA_, FB], GA: [CA_, FB], CG: [CA_, FB], CD: [CA_, FB],
  NE: [CA_, FB], TD: [CA_, FB], CF: [FB], MR: [FB], GM: [FB], GW: [FB], SL: [FB], LR: [FB], CV: [FB], ST: [FB], GQ: [FB],
  RW: [FB], BI: [FB], ZM: [FB], ZW: [FB], MW: [FB], MZ: [FB], AO: [FB], NA: [FB], BW: [FB], LS: [FB], SZ: [FB], MG: [FB], MU: [FB], SC: [FB], KM: [FB],
  SD: [FB], SS: [FB], SO: [FB], ER: [FB], DJ: [FB],
  // Americas
  PE: [S("Sodimac", "store", "DIY, furniture, home", 1, "sodimac.com.pe"), S("Promart", "store", "DIY, home", 1, "promart.pe"), S("Falabella", "online", "Department store and online", 2, "falabella.com.pe"), ML("mercadolibre.com.pe")],
  UY: [S("Sodimac", "store", "DIY, furniture, home", 1, "sodimac.com.uy"), ML("mercadolibre.com.uy")],
  EC: [ML("mercadolibre.com.ec"), FB], VE: [ML("mercadolibre.com.ve"), FB], BO: [FB], PY: [FB],
  GT: [S("Cemaco", "store", "Home, furniture, DIY", 2, "cemaco.com"), E24, FB],
  CR: [E24, FB], PA: [E24, FB], HN: [E24, FB], SV: [E24, FB], NI: [E24, FB],
  DO: [S("IKEA", "store", "Everything for the home", 1, "ikea.com.do"), S("Corotos", "used", "Classifieds, new and used", 1, "corotos.com.do"), FB],
  PR: [S("IKEA", "store", "Everything for the home", 1), S("The Home Depot", "store", "DIY, paint, storage", 1, "homedepot.com"), S("Amazon", "online", "Online market", 1, "amazon.com"), FB],
  CU: [S("Revolico", "used", "Classifieds", 1, "revolico.com")],
  HT: [FB], JM: [FB], TT: [FB], BB: [FB], BS: [FB], BZ: [FB], GY: [FB], SR: [FB], AG: [FB], DM: [FB], GD: [FB], KN: [FB], LC: [FB], VC: [FB],
  // Pacific
  FJ: [FB], PG: [FB], WS: [FB], TO: [FB], VU: [FB]
});

// Checked shops for a country (IKEA added wherever it sells)
const KINDS = ["store", "online", "bazaar", "used"];
const KIND_WORDS = { store: "big furniture and home stores", online: "online marketplaces", bazaar: "bazaars and furniture markets", used: "second-hand classifieds" };
function validKinds(v) {
  const k = (Array.isArray(v) ? v : []).filter(x => KINDS.includes(x));
  return k.length ? [...new Set(k)] : ["store", "online"];
}
function knownStores(c, kinds = KINDS) {
  const list = STORES[c.code] ? [...STORES[c.code]] : [];
  if (c.ikea && !list.some(s => s.name === "IKEA")) list.unshift({ name: "IKEA", site: "ikea.com", sells: "Everything for the home", price: 1 });
  if (c.amazon && !list.some(s => /amazon/i.test(s.name))) list.push({ name: "Amazon", site: c.amazon, kind: "online", sells: "Online market", price: 1 });
  return list.map(s => ({ kind: "store", ...s })).filter(s => kinds.includes(s.kind));
}

// The shop directory sent to the browser: checked shops first, then shops the AI found
function directory(c, city, items = [], kinds = KINDS) {
  const out = knownStores(c, kinds).map(s => {
    const l = storeLinks(s, "", c, city);
    return { name: s.name, kind: s.kind, sells: s.sells, price: s.price, site: l.site, map: l.map, known: true };
  });
  items.forEach(it => (it.shops || []).forEach(sh => {
    if (!out.some(o => norm(o.name) === norm(sh.name)))
      out.push({ name: sh.name, kind: "store", sells: "Found by AI web search. Check before you go.", site: null, map: sh.map, known: false });
  }));
  out.forEach(o => (o.items = items.filter(it => (it.shops || []).some(sh => norm(sh.name) === norm(o.name))).map(it => it.name)));
  const rank = o => (o.items.length ? 0 : 2) + (o.known ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || b.items.length - a.items.length).slice(0, 12);
}

// Turn an AI item into a safe item with real links (never trust AI-made URLs)
function buildItem(it, country, city) {
  const query = it.search || it.name;
  const q = encodeURIComponent(query);
  const links = [{ label: "Compare prices online", url: `https://www.google.com/search?tbm=shop&gl=${country.gl}&q=${q}` }];
  if (country.ikea) links.push({ label: "IKEA", url: `https://www.ikea.com/${country.ikea}/search/?q=${q}` });
  if (country.amazon) links.push({ label: "Amazon", url: `https://www.${country.amazon}/s?k=${q}${affTag(country.amazon)}` });
  links.push({ label: "Shops on map", url: maps(`${it.category || "furniture"} store ${city}, ${country.name}`) });
  const known = knownStores(country);  // all kinds, so names still match
  const shops = (it.shops || []).map(n => {
    const s = known.find(k => norm(k.name) === norm(n)) || { name: n };
    const l = storeLinks(s, query, country, city);
    return { name: s.name, url: l.search, map: l.map, known: Boolean(s.sells) };
  });
  const { search, ...rest } = it;
  return { ...rest, shops, links };
}

function cleanItem(i) {
  const price = Number(i?.price);
  return {
    size: str(i?.size, 40),
    fit: str(i?.fit, 160),
    fits: i?.fits === false ? false : undefined,
    name: str(i?.name, 80),
    category: str(i?.category, 40),
    why: str(i?.why, 220),
    placement: str(i?.placement, 160),
    price: Number.isFinite(price) ? Math.max(0, price) : 0,
    search: str(i?.search, 80),
    shops: (Array.isArray(i?.shops) ? i.shops : []).map(x => str(x, 40)).filter(Boolean).slice(0, 3)
  };
}

// Call OpenAI-compatible chat/completions (supports text + inline_data images)
async function openaiChat(parts, { temperature = 0.6, maxTokens, json = false } = {}) {
  const apiKey = process.env.OPENAI_API_KEY;
  const base = String(process.env.OPENAI_API_BASE || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.OPENAI_VISION_MODEL || "davidplanhome/gpt-6-luna";
  const content = parts.map(p => {
    if (p.inline_data?.data) {
      const mime = p.inline_data.mime_type || "image/jpeg";
      return { type: "image_url", image_url: { url: `data:${mime};base64,${p.inline_data.data}` } };
    }
    return { type: "text", text: p.text || "" };
  });
  const body = { model, messages: [{ role: "user", content }], temperature };
  if (maxTokens) body.max_tokens = maxTokens;
  if (json) body.response_format = { type: "json_object" };
  const r = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body)
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j?.choices?.[0]?.message?.content || "";
}

// Ask Gemini (or OpenAI-compatible vision/chat when OPENAI_API_KEY is set). Returns parsed JSON or null.
async function geminiJson(key, model, parts, grounded) {
  if (process.env.OPENAI_API_KEY) {
    const text = await openaiChat(parts, { temperature: 0.6, json: true });
    return safeJson(text) || safeJson(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      ...(grounded
        ? { tools: [{ google_search: {} }], generationConfig: { temperature: 0.6 } }
        : { generationConfig: { response_mime_type: "application/json", temperature: 0.6 } })
    })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  const text = j?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
  return safeJson(text) || safeJson(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
}

let embawoodUrls = null;
let embawoodAt = 0;

async function getEmbawoodUrls(signal) {
  if (embawoodUrls && Date.now() - embawoodAt < 3600e3) return embawoodUrls;
  const r = await fetch("https://embawood.az/sitemap.xml", {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
    signal
  });
  if (!r.ok) return [];
  const xml = await r.text();
  embawoodUrls = [...xml.matchAll(/<loc>(https:\/\/embawood\.az\/[^<]+)<\/loc>/gi)]
    .map(m => m[1])
    .filter(u => !/sitemap|robots|privacy|about|contact|shops/i.test(u));
  embawoodAt = Date.now();
  return embawoodUrls;
}

const AZ_TERMS = [
  [/sofa|couch|sectional|loveseat/, ["divan"], ["divan", "divanlar"]],
  [/armchair|accent chair|lounge chair|chair/, ["kreslo", "stul"], ["kreslo", "stul"]],
  [/coffee table|side table|end table|dining table|desk|table/, ["masa", "jurnal masa"], ["masa", "jurnal", "stol"]],
  [/rug|carpet|runner/, ["xalca", "xalça"], []],
  [/floor lamp|table lamp|pendant|chandelier|lamp|light/, ["torsher", "cilciraq", "masa lampası"], []],
  [/nightstand|bedside/, ["tumba"], ["tumba"]],
  [/bed\b|headboard|bed frame/, ["carpayi", "çarpayı"], ["carpayi"]],
  [/bookcase|bookshelf|shelf|shelving/, ["kitab dolabi", "dolab"], ["kitab", "dolab"]],
  [/cabinet|sideboard|dresser|console|tv stand|storage|wardrobe/, ["komod", "dolab", "tv stend"], ["dolab", "komod", "tv"]],
  [/mirror/, ["guzgu", "güzgü"], []],
  [/plant|tree|botanical/, ["dibcek gulu", "otaq bitkisi"], []],
  [/curtain|drape/, ["perde", "pərdə"], []],
  [/art|print|poster|painting|canvas/, ["tablo", "rəsm"], []]
];

function azKeywords(query) {
  const q = String(query || "").toLowerCase();
  for (const [re, lalafoQs, embSlugs] of AZ_TERMS) {
    if (re.test(q)) return { lalafoQs, embSlugs };
  }
  const clean = q.replace(/[^a-z0-9\s]+/g, " ").trim().split(/\s+/).filter(w => w.length > 2).slice(0, 2).join(" ");
  return { lalafoQs: clean ? [clean] : [], embSlugs: [] };
}

async function searchAzProducts(query, maxPrice, kinds, timeoutMs, city) {
  const { lalafoQs, embSlugs } = azKeywords(query);
  const now = new Date().toISOString();
  const ua = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" };
  const results = [];
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), Math.min(timeoutMs, 12000));

  try {
    // 1. Embawood (official AZ furniture store JSON-LD pages; no classifieds/Lalafo)
    if (embSlugs.length && kinds.includes("store")) {
      const urls = await getEmbawoodUrls(ac.signal).catch(() => []);
      const matches = urls.filter(u => embSlugs.some(s => u.toLowerCase().includes(s)));
      const picks = matches.slice(0, 6);
      const pages = await Promise.allSettled(picks.map(async u => {
        const pr = await fetch(u, { headers: ua, signal: ac.signal });
        if (!pr.ok) return null;
        const html = await pr.text();
        const ldRaw = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
        const ld = safeJson(ldRaw);
        const offer = Array.isArray(ld?.offers) ? ld.offers[0] : ld?.offers;
        const price = Number(offer?.price);
        const img = Array.isArray(ld?.image) ? ld.image[0] : ld?.image;
        if (!ld?.name || !/^https:\/\//i.test(img || "") || !Number.isFinite(price) || price <= 0) return null;
        if (String(offer?.priceCurrency || "").toUpperCase() !== "AZN") return null;
        if (/OutOfStock/i.test(String(offer?.availability || ""))) return null;
        if (maxPrice > 0 && price > maxPrice) return null;
        return {
          title: str(ld.name.replace(/&amp;/g, "&"), 120),
          url: u,
          shop: "Embawood",
          price,
          currency: "AZN",
          image: img,
          sizeText: "",
          widthCm: null,
          depthCm: null,
          checkedAt: now
        };
      }));
      pages.forEach(p => { if (p.status === "fulfilled" && p.value) results.push(p.value); });
    }
  } catch (e) {
    console.error("[searchRealProduct:AZ] failed:", query, e?.message);
  } finally {
    clearTimeout(tm);
  }
  return results.slice(0, 5);
}

// GPT (OpenAI-compatible, e.g. octotech) with web search. Tries the Responses API web_search tool,
// then chat/completions web_search_options. Returns the model's text, or "" if search is not available.
const searchLog = (...a) => { if (process.env.VERCEL) return; (globalThis.__phSearchLog ||= []).push(a.map(x => String(x).slice(0, 200)).join(" ")); };
async function gptSearchText(prompt, signal) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return "";
  const base = String(process.env.OPENAI_API_BASE || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.OPENAI_SEARCH_MODEL || process.env.OPENAI_VISION_MODEL || "gpt-5.4-mini";
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` };
  try {
    const r = await fetch(`${base}/responses`, {
      method: "POST", headers, signal,
      body: JSON.stringify({ model, input: prompt, tools: [{ type: "web_search" }] })
    });
    if (r.ok) {
      const j = await r.json();
      const text = j.output_text || (j.output || []).filter(o => o.type === "message")
        .flatMap(o => o.content || []).map(c => c.text || "").join("");
      if (text) return text;
    } else {
      { const t = (await r.text().catch(() => "")).slice(0, 160); console.error("[gptSearch] responses", r.status, t); searchLog("responses", r.status, t); }
    }
  } catch (e) { if (e?.name === "AbortError") return ""; console.error("[gptSearch] responses", e?.message); }
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: "POST", headers, signal,
      body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], web_search_options: {} })
    });
    if (r.ok) return (await r.json())?.choices?.[0]?.message?.content || "";
    { const t = (await r.text().catch(() => "")).slice(0, 160); console.error("[gptSearch] chat", r.status, t); searchLog("chat", r.status, t); }
  } catch (e) { if (e?.name !== "AbortError") console.error("[gptSearch] chat", e?.message); }
  return "";
}

// Open the product page and confirm it is real: loads OK and shows the price. Fills a missing image from og:image.
async function verifyProductPage(p, signal) {
  try {
    const r = await fetch(p.url, { signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" } });
    if (!r.ok) return null;
    const html = (await r.text()).slice(0, 600000);
    const digits = String(Math.round(p.price));
    const flat = html.replace(/[\s\u00a0.,']/g, "");
    if (!flat.includes(digits)) return null; // price not on the page: likely made up
    if (!/^https:\/\//i.test(p.image || "")) {
      const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1]
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1];
      if (!/^https:\/\//i.test(og || "")) return null;
      p.image = og;
    }
    return p;
  } catch { return null; }
}

// Search for real products: GPT web search when OPENAI_API_KEY is set (Gemini google_search only as a
// fallback when there is no OpenAI key). Every result is opened and checked. AZ: Embawood fallback.
// Returns array of checked candidates or empty array on failure/timeout.
async function searchRealProduct(key, model, query, countryName, city, kinds, maxPrice, maxWidthCm, maxDepthCm, timeoutMs = 20000, { currency, shops } = {}) {
  const isAZ = currency === "AZN" || /azerbaijan|azərbaycan|\baz\b/i.test(countryName || "") || /baku|bakı/i.test(city || "");
  const kindWords = kinds.map(k => KIND_WORDS[k]).join(", ");
  const prompt = `Find up to 5 real product pages for "${query}" sold in ${city}, ${countryName}.
Only from: ${kindWords}.${shops ? ` Prefer these known shops if they sell this kind of item: ${shops}.` : ""}
${currency ? `Only include prices listed by the shop in ${currency}. Exclude products that need a currency conversion.` : ""}
${maxPrice > 0 ? `Maximum listed price: ${maxPrice}${currency ? ` ${currency}` : ""}.` : ""}
For each product, extract from the page: title, price (number), currency, direct product image URL, size/dimensions if listed, shop name, and whether it is in stock.
Set widthCm and depthCm to the listed physical dimensions converted to centimeters. Use null for any dimension whose axis or unit is unclear. Do not guess or use package dimensions.
Return ONLY JSON (no markdown):
{"products": [{"title": "", "url": "", "shop": "", "price": 0, "currency": "", "image": "", "sizeText": "", "widthCm": null, "depthCm": null, "inStock": true}]}`;
  const azFallback = () => isAZ ? searchAzProducts(query, maxPrice, kinds, timeoutMs, city) : Promise.resolve([]);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let text = "";
    if (process.env.OPENAI_API_KEY) {
      text = await gptSearchText(prompt + "\nThe product must be the same kind of item as asked (a coffee table is not a dining table, a floor lamp is not a ceiling light). Only real pages you found in search. Never invent URLs.", controller.signal);
    } else if (key) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }, { url_context: {} }],
          generationConfig: { temperature: 0.4 }
        })
      });
      if (r.ok) text = (await r.json())?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
      else console.error("[searchRealProduct] Gemini", r.status, "for", query);
    }
    const parsed = text && (safeJson(text) || safeJson(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)));
    if (!parsed || !Array.isArray(parsed.products)) {
      if (text) console.error("[searchRealProduct] no product JSON for", query);
      searchLog("nojson", query, text.slice(0, 150));
      return await azFallback();
    }

    const now = new Date().toISOString();
    const fromGpt = Boolean(process.env.OPENAI_API_KEY);
    const candidates = parsed.products.flatMap(p => {
      if (!p || typeof p.url !== "string" || !/^https:\/\//i.test(p.url)) return [];
      const price = Number(p.price);
      if (!Number.isFinite(price) || price <= 0) return [];
      if (maxPrice > 0 && price > maxPrice) return [];
      if (fromGpt ? p.inStock === false : p.inStock !== true) return [];
      if (!fromGpt && (typeof p.image !== "string" || !/^https:\/\//i.test(p.image))) return [];
      if (currency && str(p.currency, 20).toUpperCase() !== currency) return [];
      const sizeText = str(p.sizeText, 60);
      const simpleCm = sizeText.match(/^(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)\s*cm$/i);
      const widthCm = Number.isFinite(p.widthCm) && p.widthCm > 0 ? p.widthCm : Number(simpleCm?.[1]) || null;
      const depthCm = Number.isFinite(p.depthCm) && p.depthCm > 0 ? p.depthCm : Number(simpleCm?.[2]) || null;
      if ((maxWidthCm > 0 && widthCm > maxWidthCm) || (maxDepthCm > 0 && depthCm > maxDepthCm)) return [];
      return [{
        title: str(p.title, 120),
        url: p.url,
        shop: str(p.shop, 60),
        price: Math.round(price * 100) / 100,
        currency: currency || validCurrency(str(p.currency, 20).toUpperCase()),
        image: typeof p.image === "string" ? p.image : "",
        sizeText,
        widthCm,
        depthCm,
        checkedAt: now
      }];
    }).slice(0, 6);
    // GPT search results are opened and checked (models can invent links); Gemini reads the pages itself (url_context).
    const verified = fromGpt
      ? (await Promise.all(candidates.map(c => verifyProductPage(c, controller.signal)))).filter(Boolean).slice(0, 5)
      : candidates.slice(0, 5);
    searchLog("found", query, parsed.products.length, "ok", candidates.length, "verified", verified.length, candidates.map(c => c.url).join(" "));
    if (!verified.length) return await azFallback();
    return verified;
  } catch (e) {
    console.error("[searchRealProduct] error for", query, e?.message);
    searchLog("error", query, e?.message);
    return await azFallback();
  } finally {
    clearTimeout(timer);
  }
}

// Simple per-IP daily limit (per server instance)
const buckets = {};
function overLimit(req, bucket, limit, windowMs = 864e5) {
  if (!(limit > 0)) return false;
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "x";
  const m = (buckets[bucket] ||= new Map());
  const now = Date.now(), hits = (m.get(ip) || []).filter(t => now - t < windowMs);
  if (hits.length >= limit) return true;
  hits.push(now); m.set(ip, hits);
  return false;
}

// ---------- 3D model cache helpers (used by api/model3d.js) ----------

// Stable id for a product: shop domain + product path when we have it, else a hash
// of the image URL. Same product = same key for every user, so one Tripo model is
// paid for once, ever.
function simpleHash(s) {
  let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = ((a ^ c) * 16777619) >>> 0;
    b = ((b + c) * 31 + i) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

function productKey(item) {
  const p = item?.product;
  if (p?.url && /^https:\/\//i.test(p.url)) {
    try {
      const u = new URL(p.url);
      const path = u.pathname.replace(/\/+$/, "");
      if (path && path !== "/")
        return ("pk-" + u.hostname.replace(/^www\./, "") + path)
          .replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
    } catch { /* fall through to the image hash */ }
  }
  const img = item?.photo?.url || p?.image || "";
  if (/^https:\/\//i.test(img)) return ("pk-" + simpleHash(img)).slice(0, 120);
  return "";
}

function str(v, n) { return typeof v === "string" ? v.trim().slice(0, n) : ""; }
function safeJson(t) { try { return JSON.parse(t); } catch { return null; } }
function body(req) { return typeof req.body === "string" ? safeJson(req.body) || {} : req.body || {}; }
function cleanCity(v) { return String(v || "").replace(/[^\p{L}\p{N} .,'-]/gu, "").trim().slice(0, 60); }
function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

module.exports = { country, validCode, validCurrency, validKinds, KIND_WORDS, knownStores, STORES, maps, directory, buildItem, cleanItem, geminiJson, openaiChat, searchRealProduct, overLimit, productKey, str, safeJson, body, cleanCity, send };
