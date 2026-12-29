// 分享預覽圖（OG image）：1200x630 SVG，淡櫻花粉＋珊瑚粉＋襯線字
export default function handler(req, res) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F9DDE4"/>
  <rect x="48" y="48" width="1104" height="534" rx="24" fill="#FFFFFF"/>
  <text x="600" y="250" text-anchor="middle" font-family="Georgia,'Noto Serif TC',serif" font-size="120" letter-spacing="24" fill="#3D3438">朋趣</text>
  <text x="600" y="330" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="36" letter-spacing="8" fill="#DD6B78">Tokyo Sisters</text>
  <line x1="480" y1="380" x2="720" y2="380" stroke="#F0C3CB" stroke-width="2"/>
  <text x="600" y="445" text-anchor="middle" font-family="'Noto Sans TC',sans-serif" font-size="34" letter-spacing="6" fill="#8D7D82">朋友一起玩的旅行小天地</text>
  <text x="600" y="520" text-anchor="middle" font-size="40" fill="#F0808C">♡</text>
</svg>`
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=86400')
  return res.status(200).send(svg)
}
