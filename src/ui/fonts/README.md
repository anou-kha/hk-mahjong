# Fonts

Both fonts are under the SIL Open Font License 1.1 (licence texts alongside).

- `cormorant-garamond.woff`: Cormorant Garamond (variable weight), subset to
  Latin. Headings and announcements.
- `noto-serif-tc-decor.woff`: Noto Serif TC (variable weight), subset to the
  handful of Chinese characters used decoratively (碰 槓 上 吃 食 糊 自 摸 流 局
  花 東 南 西 北 風 圈 莊 香 港 麻 雀 爆 棚 番 和 龍 鳳). Anything else falls back
  to the system font, so only use this face for those characters.

Regenerate with fontTools' subsetter (`flavor = "woff"`) from the Google Fonts
sources if the character list changes.
