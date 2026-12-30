#!/bin/bash
# 公式サイトの「データダウンロード機能」だけを使う（月次は1か月ずつ12秒あけて1日1回まで、当日は2分に1回まで）
set -e; cd "$(dirname "$0")"; mkdir -p zip; export TZ=Asia/Tokyo
B=https://www.keiba.go.jp/KeibaWeb/DataDownload
get(){ curl -sS -f -m 120 --retry 1 --retry-delay 130 -o "$1.part" "$2"; python3 -I -c "import zipfile,sys;zipfile.ZipFile(sys.argv[1]).testzip()" "$1.part"; mv "$1.part" "$1"; }
for i in $(seq 14 -1 0); do
  y=$(date -d "$(date +%Y-%m-01) -$i month" +%Y); m=$(date -d "$(date +%Y-%m-01) -$i month" +%-m); f=$(printf 'zip/race_%d%02d.zip' $y $m)
  # 終わった月は取り直さない。今月と先月だけ、1日1回まで更新する（公式の更新は午前2時ごろなので、それより前は取りに行かない）
  if [ ! -s "$f" ] || { [ $i -le 1 ] && [ "$(date -r "$f" +%Y%m%d)" != "$(date +%Y%m%d)" ] && [ "$(date +%H%M)" -ge 0230 ]; }; then get "$f" "$B/RaceDataDownload?type=monthly&k_year=$y&k_month=$m"; sleep 12; fi
done
get zip/daily_race.zip "$B/RaceDataDownload?type=daily"; sleep 12
get zip/daily_odds.zip "$B/OddsDataDownload?type=daily" || rm -f zip/daily_odds.zip*
# 締め切り時のオッズ（自分で貯めたもの。中穴狙いの答え合わせに使う）
curl -sS -f -m 60 -o live.json "https://raw.githubusercontent.com/${GITHUB_REPOSITORY:-taketon0714/nankan-lab}/live/odds.json?$(date +%s)" || rm -f live.json
python3 -I convert.py zip all.csv all
node --max-old-space-size=4000 predict.js
