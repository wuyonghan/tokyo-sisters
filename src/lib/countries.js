// 多國家預設表（純函式）：新增行程選國家後，記帳幣別、給店員看語言、
// 匯率預設、天氣地點都跟著國家走。匯率只是近似預設，使用者可在記帳頁改。
// defaultExchangeRate = 1 單位當地貨幣約多少台幣（TWD）。

export const DEFAULT_COUNTRY = 'JP'

export const COUNTRIES = [
  { code: 'JP', name: '日本', flag: '🇯🇵', currency: 'JPY', currencyName: '日圓', currencySymbol: '¥', language: 'ja', languageName: '日文', defaultExchangeRate: 0.21, decimals: 0, capital: '東京', lat: 35.68, lng: 139.69, timezone: 'Asia/Tokyo' },
  { code: 'KR', name: '韓國', flag: '🇰🇷', currency: 'KRW', currencyName: '韓元', currencySymbol: '₩', language: 'ko', languageName: '韓文', defaultExchangeRate: 0.023, decimals: 0, capital: '首爾', lat: 37.57, lng: 126.98, timezone: 'Asia/Seoul' },
  { code: 'TH', name: '泰國', flag: '🇹🇭', currency: 'THB', currencyName: '泰銖', currencySymbol: '฿', language: 'th', languageName: '泰文', defaultExchangeRate: 0.92, decimals: 0, capital: '曼谷', lat: 13.76, lng: 100.5, timezone: 'Asia/Bangkok' },
  { code: 'TW', name: '台灣', flag: '🇹🇼', currency: 'TWD', currencyName: '台幣', currencySymbol: 'NT$', language: 'zh-TW', languageName: '中文', defaultExchangeRate: 1, decimals: 0, capital: '台北', lat: 25.03, lng: 121.56, timezone: 'Asia/Taipei' },
  { code: 'HK', name: '香港', flag: '🇭🇰', currency: 'HKD', currencyName: '港幣', currencySymbol: 'HK$', language: 'zh-TW', languageName: '中文', defaultExchangeRate: 4.1, decimals: 0, capital: '香港', lat: 22.32, lng: 114.17, timezone: 'Asia/Hong_Kong' },
  { code: 'SG', name: '新加坡', flag: '🇸🇬', currency: 'SGD', currencyName: '新加坡幣', currencySymbol: 'S$', language: 'en', languageName: '英文', defaultExchangeRate: 24, decimals: 2, capital: '新加坡', lat: 1.35, lng: 103.82, timezone: 'Asia/Singapore' },
  { code: 'VN', name: '越南', flag: '🇻🇳', currency: 'VND', currencyName: '越南盾', currencySymbol: '₫', language: 'vi', languageName: '越南文', defaultExchangeRate: 0.00125, decimals: 0, capital: '河內', lat: 21.03, lng: 105.85, timezone: 'Asia/Ho_Chi_Minh' },
  { code: 'US', name: '美國', flag: '🇺🇸', currency: 'USD', currencyName: '美金', currencySymbol: 'US$', language: 'en', languageName: '英文', defaultExchangeRate: 32, decimals: 2, capital: '紐約', lat: 40.71, lng: -74.01, timezone: 'America/New_York' },
  { code: 'GB', name: '英國', flag: '🇬🇧', currency: 'GBP', currencyName: '英鎊', currencySymbol: '£', language: 'en', languageName: '英文', defaultExchangeRate: 42, decimals: 2, capital: '倫敦', lat: 51.51, lng: -0.13, timezone: 'Europe/London' },
  { code: 'FR', name: '法國', flag: '🇫🇷', currency: 'EUR', currencyName: '歐元', currencySymbol: '€', language: 'fr', languageName: '法文', defaultExchangeRate: 36, decimals: 2, capital: '巴黎', lat: 48.85, lng: 2.35, timezone: 'Europe/Paris' },
  { code: 'IT', name: '義大利', flag: '🇮🇹', currency: 'EUR', currencyName: '歐元', currencySymbol: '€', language: 'it', languageName: '義大利文', defaultExchangeRate: 36, decimals: 2, capital: '羅馬', lat: 41.9, lng: 12.5, timezone: 'Europe/Rome' },
  { code: 'ES', name: '西班牙', flag: '🇪🇸', currency: 'EUR', currencyName: '歐元', currencySymbol: '€', language: 'es', languageName: '西班牙文', defaultExchangeRate: 36, decimals: 2, capital: '馬德里', lat: 40.42, lng: -3.7, timezone: 'Europe/Madrid' },
  { code: 'AU', name: '澳洲', flag: '🇦🇺', currency: 'AUD', currencyName: '澳幣', currencySymbol: 'A$', language: 'en', languageName: '英文', defaultExchangeRate: 21, decimals: 2, capital: '雪梨', lat: -33.87, lng: 151.21, timezone: 'Australia/Sydney' },
  { code: 'CN', name: '中國', flag: '🇨🇳', currency: 'CNY', currencyName: '人民幣', currencySymbol: '¥', language: 'zh-CN', languageName: '簡體中文', defaultExchangeRate: 4.4, decimals: 0, capital: '上海', lat: 31.23, lng: 121.47, timezone: 'Asia/Shanghai' },
  { code: 'MY', name: '馬來西亞', flag: '🇲🇾', currency: 'MYR', currencyName: '馬來西亞令吉', currencySymbol: 'RM', language: 'ms', languageName: '馬來文', defaultExchangeRate: 7.2, decimals: 2, capital: '吉隆坡', lat: 3.14, lng: 101.69, timezone: 'Asia/Kuala_Lumpur' },
  { code: 'PH', name: '菲律賓', flag: '🇵🇭', currency: 'PHP', currencyName: '菲律賓披索', currencySymbol: '₱', language: 'tl', languageName: '菲律賓文', defaultExchangeRate: 0.55, decimals: 0, capital: '馬尼拉', lat: 14.6, lng: 120.98, timezone: 'Asia/Manila' },
  { code: 'ID', name: '印尼', flag: '🇮🇩', currency: 'IDR', currencyName: '印尼盾', currencySymbol: 'Rp', language: 'id', languageName: '印尼文', defaultExchangeRate: 0.002, decimals: 0, capital: '雅加達', lat: -6.2, lng: 106.85, timezone: 'Asia/Jakarta' },
]

const BY_CODE = Object.fromEntries(COUNTRIES.map(c => [c.code, c]))
const BY_CURRENCY = {}
for (const c of COUNTRIES) if (!BY_CURRENCY[c.currency]) BY_CURRENCY[c.currency] = c

export function normalizeCountryCode(code) {
  const c = String(code || '').trim().toUpperCase()
  return BY_CODE[c] ? c : DEFAULT_COUNTRY
}

export function countryOf(code) {
  return BY_CODE[normalizeCountryCode(code)]
}

export function currencyInfo(currency) {
  const cur = String(currency || '').trim().toUpperCase()
  if (cur === 'TWD') return BY_CODE.TW
  return BY_CURRENCY[cur] || null
}

// 某幣別的近似匯率（1 單位約多少台幣）；未知幣別回 null
export function defaultRateForCurrency(currency) {
  return currencyInfo(currency)?.defaultExchangeRate ?? null
}

// 金額格式化：依幣別小數位（日圓/韓元/越南盾無小數，歐元/美金兩位）
export function formatMoney(amount, currency) {
  const info = currencyInfo(currency)
  const decimals = info?.decimals ?? 0
  const symbol = info?.currencySymbol || ''
  const n = Number(amount) || 0
  const text = n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  return `${symbol}${text}`
}

// 「給店員看」常用句：我想去這裡／這在哪裡／我在找這個
export const BIGTEXT_PHRASES = {
  ja: ['すみません、ここへ行きたいです。', 'すみません、これはどこですか？', 'すみません、これを探しています。'],
  ko: ['죄송합니다, 여기로 가고 싶어요.', '죄송합니다, 이게 어디예요?', '죄송합니다, 이걸 찾고 있어요.'],
  th: ['ขอโทษค่ะ อยากไปที่นี่ค่ะ', 'ขอโทษค่ะ อันนี้อยู่ที่ไหนคะ?', 'ขอโทษค่ะ กำลังหาอันนี้อยู่ค่ะ'],
  en: ['Excuse me, I would like to go here.', 'Excuse me, where is this?', 'Excuse me, I am looking for this.'],
  vi: ['Xin lỗi, tôi muốn đến đây.', 'Xin lỗi, cái này ở đâu?', 'Xin lỗi, tôi đang tìm cái này.'],
  fr: ["Excusez-moi, je voudrais aller ici.", "Excusez-moi, où est-ce ?", "Excusez-moi, je cherche ceci."],
  it: ['Scusi, vorrei andare qui.', "Scusi, dov'è questo?", 'Scusi, sto cercando questo.'],
  es: ['Perdón, quiero ir aquí.', 'Perdón, ¿dónde está esto?', 'Perdón, estoy buscando esto.'],
  'zh-CN': ['不好意思，我想去这里。', '不好意思，这个在哪里？', '不好意思，我在找这个。'],
  'zh-TW': ['不好意思，我想去這裡。', '不好意思，這個在哪裡？', '不好意思，我在找這個。'],
  ms: ['Maaf, saya mahu pergi ke sini.', 'Maaf, di mana ini?', 'Maaf, saya sedang mencari ini.'],
  id: ['Permisi, saya ingin pergi ke sini.', 'Permisi, ini di mana?', 'Permisi, saya sedang mencari ini.'],
  tl: ['Excuse me, gusto ko pong pumunta dito.', 'Excuse me, nasaan po ito?', 'Excuse me, hinahanap ko po ito.'],
}
export const PHRASE_LABELS = ['我想去這裡', '這在哪裡？', '我在找這個']

export function phrasesFor(language) {
  return BIGTEXT_PHRASES[language] || BIGTEXT_PHRASES.en
}

// 中文地區（台灣/香港）給店員看不用翻譯，直接中文大字
export const isChineseLanguage = language => language === 'zh-TW'
