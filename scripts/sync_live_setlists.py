#!/usr/bin/env python3
"""同步网易云用户「一个普通的歌单er」的 ONER 成员直播歌单。

- 抓取用户公开歌单中名称符合「成员+日期+直播歌单」的条目
- 每场保留：日期 / 成员 / 歌单封面 / 原歌单地址 / 歌名+网易云链接
- 歌单简介里写明“没有版权所以没有收录”的歌曲，用 QQ 音乐链接补进同一场
- 输出 assets/live-setlists.json，站内只跳转不播放
"""
import concurrent.futures
import datetime
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "live-setlists.json"
UID = "6364869381"
NICKNAME = "一个普通的歌单er"
HEADERS = {"User-Agent": "Mozilla/5.0", "Referer": "https://music.163.com/"}

MEMBERS = {
    "oner": "ONER",
    "yue": "岳岳",
    "muzi": "木子洋",
    "ling": "灵超",
}
MEMBER_KEYS = {"oner": "oner", "岳岳": "yue", "木子洋": "muzi", "灵超": "ling"}
MEMBER_ORDER = {"oner": 1, "yue": 2, "muzi": 3, "ling": 4}
NAME_RE = re.compile(r"^(灵超|岳岳|木子洋|oner)(\d{8})直播歌单$", re.I)

# 歌单简介明确写了缺歌（网易云无版权），补其他平台链接；不猜未写明的缺歌。
SUPPLEMENTS = {
    "18535162080": [
        {"title": "靠近", "artist": "ONER灵超", "album": "幻岛", "qqMid": "002FvOa214r464", "note": "网易云歌单备注无版权，补 QQ 音乐链接"},
    ],
    "14373353911": [
        {"title": "七里香", "artist": "周杰伦", "album": "七里香", "qqMid": "004Z8Ihr0JIu5s", "note": "网易云歌单备注缺《七里香》，补 QQ 音乐链接"},
        {"title": "夜曲", "artist": "周杰伦", "album": "十一月的萧邦", "qqMid": "001zMQr71F1Qo8", "note": "网易云歌单备注缺《夜曲》，补 QQ 音乐链接"},
    ],
    "14325049969": [
        {"title": "回到过去", "artist": "周杰伦", "album": "八度空间", "qqMid": "003rxgIM2eOFSF", "note": "网易云歌单备注缺《回到过去》，补 QQ 音乐链接"},
    ],
}


def get_json(url, timeout=30):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_playlist(meta):
    url = f"https://music.163.com/api/v6/playlist/detail?id={meta['id']}&n=1000&s=0"
    detail = get_json(url).get("playlist") or {}
    return {
        "id": str(meta["id"]),
        "name": detail.get("name") or meta.get("name") or "",
        "description": (detail.get("description") or "").strip(),
        "coverImgUrl": detail.get("coverImgUrl") or meta.get("coverImgUrl") or "",
        "trackCount": detail.get("trackCount") or meta.get("trackCount") or 0,
        "trackIds": [str(t["id"]) for t in (detail.get("trackIds") or []) if t.get("id")],
    }


def fetch_song_batch(ids):
    url = "https://music.163.com/api/song/detail?ids=" + urllib.parse.quote(
        json.dumps(ids, separators=(",", ":")), safe=""
    )
    return get_json(url, timeout=40).get("songs") or []


def main():
    playlist_resp = get_json(
        f"https://music.163.com/api/user/playlist?uid={UID}&limit=100&offset=0&includeVideo=true"
    )
    metas = [
        p for p in (playlist_resp.get("playlist") or [])
        if NAME_RE.match(p.get("name") or "")
    ]
    metadatas = []
    for meta in metas:
        m = NAME_RE.match(meta["name"])
        member = MEMBER_KEYS[m.group(1).lower()]
        raw_date = m.group(2)
        date = f"{raw_date[:4]}-{raw_date[4:6]}-{raw_date[6:]}"
        metadatas.append({
            "meta": meta, "id": str(meta["id"]), "name": meta["name"],
            "member": member, "memberLabel": MEMBERS[member], "date": date,
        })

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        details = list(pool.map(fetch_playlist, [m["meta"] for m in metadatas]))
    detail_by_id = {d["id"]: d for d in details}

    all_ids = []
    seen = set()
    for d in details:
        for tid in d["trackIds"]:
            if tid not in seen:
                seen.add(tid)
                all_ids.append(tid)
    songs = {}
    for i in range(0, len(all_ids), 150):
        for s in fetch_song_batch(all_ids[i:i + 150]):
            songs[str(s["id"])] = s

    missing_ids = [i for i in all_ids if i not in songs]
    if missing_ids:
        raise RuntimeError(f"歌曲详情缺失 {len(missing_ids)} 首: {missing_ids[:8]}")

    playlists = []
    for item in metadatas:
        d = detail_by_id[item["id"]]
        member, label, date = item["member"], item["memberLabel"], item["date"]
        entries = []
        for tid in d["trackIds"]:
            s = songs[tid]
            artists = " / ".join(a.get("name", "") for a in (s.get("artists") or []) if a.get("name"))
            album = (s.get("album") or {}).get("name") or ""
            entries.append({
                "title": s.get("name") or "",
                "artist": artists,
                "album": album,
                "links": [{
                    "platform": "netease",
                    "label": "网易云",
                    "url": f"https://music.163.com/song?id={tid}",
                }],
                "missing": False,
            })
        supplements = SUPPLEMENTS.get(item["id"], [])
        for sup in supplements:
            entries.append({
                "title": sup["title"],
                "artist": sup["artist"],
                "album": sup["album"],
                "links": [{
                    "platform": "qq",
                    "label": "QQ音乐",
                    "url": f"https://y.qq.com/n/ryqq/songDetail/{sup['qqMid']}",
                }],
                "missing": True,
                "note": sup["note"],
            })
        cover = (d["coverImgUrl"] or "").replace("http://", "https://")
        if cover and "?" not in cover:
            cover += "?param=400y400"
        playlists.append({
            "id": item["id"],
            "date": date,
            "member": member,
            "memberLabel": label,
            "title": f"{date} 直播歌单",
            "sourceTitle": d["name"],
            "source": "netease",
            "sourceUrl": f"https://music.163.com/playlist?id={item['id']}",
            "cover": cover,
            "description": d["description"],
            "songCount": len(entries),
            "songs": entries,
        })

    playlists.sort(key=lambda p: (
        p["date"], -MEMBER_ORDER[p["member"]], -int(p["id"])
    ), reverse=True)

    by_member = {}
    for key, label in MEMBERS.items():
        rows = [p for p in playlists if p["member"] == key]
        by_member[label] = {
            "events": len(rows),
            "songs": sum(p["songCount"] for p in rows),
        }
    all_songs = sum(p["songCount"] for p in playlists)
    all_netease = sum(1 for p in playlists for song in p["songs"] if any(l.get("platform") == "netease" for l in song.get("links", [])))
    all_qq = all_songs - all_netease
    data = {
        "note": "ONER / 岳岳 / 木子洋 / 灵超直播歌单档案：同步自网易云音乐用户「一个普通的歌单er」公开歌单，每场一条；站内不播放，仅跳转平台。",
        "generatedAt": datetime.date.today().isoformat(),
        "source": {
            "platform": "netease",
            "label": "网易云音乐",
            "uid": UID,
            "nickname": NICKNAME,
            "homeUrl": f"https://music.163.com/user/home?id={UID}",
        },
        "counts": {
            "events": len(playlists),
            "songs": all_songs,
            "byMember": by_member,
            "byPlatform": {
                "netease": all_netease,
                "qq": all_qq,
            },
        },
        "playlists": playlists,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUT}: {len(playlists)} events / {all_songs} songs")
    print("byMember:", json.dumps(by_member, ensure_ascii=False))
    print("covers:", sum(1 for p in playlists if p["cover"]), "/", len(playlists))


if __name__ == "__main__":
    main()
