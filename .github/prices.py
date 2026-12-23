"""Берёт свежие цены Steam для Украины и пишет prices.json."""
import datetime, json, sys, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
text = (ROOT / 'games.js').read_text(encoding='utf-8')
ids = [g['id'] for g in json.loads(text[text.index('['):text.rindex(']') + 1])]


def get(url):
    for wait in (3, 10, 30, 0):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            data = json.load(urllib.request.urlopen(req, timeout=30))
            if data:
                return data
        except Exception as e:
            print('retry:', e)
        time.sleep(wait)
    sys.exit('Steam не отвечает, старые цены остаются')


prices, foreign = {}, 0
for i in range(0, len(ids), 50):
    part = ids[i:i + 50]
    paid = get('https://store.steampowered.com/api/appdetails?cc=ua&filters=price_overview&appids=' + ','.join(map(str, part)))
    query = {'ids': [{'appid': a} for a in part],
             'context': {'language': 'russian', 'country_code': 'UA', 'steam_realm': 1},
             'data_request': {'include_basic_info': True}}
    items = get('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + urllib.parse.quote(json.dumps(query)))
    free = {x['appid'] for x in items['response'].get('store_items', []) if x.get('is_free') and x.get('visible')}
    for a in part:
        data = (paid.get(str(a)) or {}).get('data') or {}
        price = data.get('price_overview') if isinstance(data, dict) else None
        if price:
            if price['currency'] != 'UAH':
                foreign += 1
                continue
            prices[a] = [round(price['final'] / 100, 2), round(price['initial'] / 100, 2)]
        elif a in free:
            prices[a] = [0, 0]
    time.sleep(1)

print('всего', len(ids), 'с ценой', len(prices), 'дороже 100 грн', sum(p[0] > 100 for p in prices.values()))
if foreign or len(prices) < len(ids) * .85:
    sys.exit(f'Данные неполные (чужая валюта: {foreign}), старые цены остаются')
out = {'date': datetime.date.today().isoformat(), 'p': prices}
(ROOT / 'prices.json').write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
