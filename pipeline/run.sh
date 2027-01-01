#!/bin/bash
# 公式サイトの「データダウンロード機能」だけを使う（月次は1か月ずつ12秒あけて1日1回まで、当日は2分に1回まで）
set -e; cd "$(dirname "$0")"; mkdir -p zip; export TZ=Asia/Tokyo
B=https://www.keiba.go.jp/KeibaWeb/DataDownload
get(){ curl -sS -f -m 120 --retry 1 --retry-delay 130 -o "$1.part" "$2"; python3 -I -c "import zipfile,sys;zipfile.ZipFile(sys.argv[1]).testzip()" "$1.part"; mv "$1.part" "$1"; }
for i in $(seq 14 -1 0); do
  y=$(date -d "$(date +%Y-%m-01) -$i month" +%Y); m=$(date -d "$(date +%Y-%m-01) -$i month" +%-m); f=$(printf 'zip/race_%d%02d.zip' $y $m)
  # 終わった月は取り直さない。今月と先月だけ、1日1回まで更新する（公式の更新は午前2時ごろなので、それより前は取りに行かない）
  if [ ! -s "$f" ] || { [ $i -le 1 ] && [ "$(date -r "$f" +%Y%m%d)" != "$(date +%Y%m%d)" ] && [ "$(date +%H%M)" -ge 0230 ]; }; then
    # 月の初めは、今月分のファイルがまだ無いことがある。そのときは飛ばして「当日」のファイルだけで作る
    if [ $i -eq 0 ]; then curl -sS -f -m 120 -o "$f.part" "$B/RaceDataDownload?type=monthly&k_year=$y&k_month=$m" && python3 -I -c "import zipfile,sys;zipfile.ZipFile(sys.argv[1]).testzip()" "$f.part" && mv "$f.part" "$f" || { rm -f "$f.part"; echo "今月分はまだない $y-$m"; }
    else get "$f" "$B/RaceDataDownload?type=monthly&k_year=$y&k_month=$m"; fi; sleep 12; fi
done
# 月の終わりは、翌月分のファイルに次の開催の出馬表が入る（1日1回まで。まだ無ければ飛ばす）
n=$(date -d '+3 day' +%Y%m)
if [ "$n" != "$(date +%Y%m)" ]; then f=zip/race_$n.zip
  if [ ! -s "$f" ] || [ "$(date -r "$f" +%Y%m%d)" != "$(date +%Y%m%d)" ]; then
    if curl -sS -f -m 120 -o "$f.part" "$B/RaceDataDownload?type=monthly&k_year=${n:0:4}&k_month=$((10#${n:4:2}))" && python3 -I -c "import zipfile,sys;zipfile.ZipFile(sys.argv[1]).testzip()" "$f.part"; then mv "$f.part" "$f"; echo "翌月分 $n"; else rm -f "$f.part"; echo "翌月分はまだない $n"; fi; sleep 12
  fi
fi
get zip/daily_race.zip "$B/RaceDataDownload?type=daily"; sleep 12
get zip/daily_odds.zip "$B/OddsDataDownload?type=daily" || rm -f zip/daily_odds.zip*
# 締め切り時のオッズ（自分で貯めたもの。中穴狙いの答え合わせに使う）
rm -rf live; mkdir live; for c in ooi funabashi kawasaki urawa monbetsu morioka mizusawa kanazawa kasamatsu nagoya sonoda himeji kochi saga; do curl -s -f -m 60 -o live/$c.json "https://raw.githubusercontent.com/${GITHUB_REPOSITORY:-taketon0714/nankan-lab}/live/$c.json?$(date +%s)" || rm -f live/$c.json; done
curl -s -f -m 60 -o live/note2.json "https://raw.githubusercontent.com/${GITHUB_REPOSITORY:-taketon0714/nankan-lab}/live/note2.json?$(date +%s)" || rm -f live/note2.json
python3 -I convert.py zip all.csv all
# 新しい見方の計算。失敗しても予想は止めない（その日は「期待値で買う目」だけ出ない）
echo '{}' > nf.json; { python3 -c 'import pandas' 2>/dev/null || pip install -q --break-system-packages pandas numpy; } && python3 -W ignore nf.py || echo '新しい見方の計算に失敗'
node --max-old-space-size=4000 predict.js
