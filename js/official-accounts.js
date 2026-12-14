/* 官方账号白名单（展示层屏蔽，不改原始数据）
   只放行：灵超 / 岳岳 / 木子洋 本人账号 + ONER 官方账号。
   其余能判定出账号的一律不展示（BC221、品牌、粉丝号/搬运号）；
   数据里没有账号字段的条目，靠已知粉丝号文案标记（烤鸭系）兜底屏蔽。
   物料墙与圣诞树共用这一套判定。 */
(function () {
  var WHITELIST = [
    '灵超DIDI', 'lingchaodidi', 'didi_oner', 'lingchao',
    '岳岳pinkray', 'pinkray', 'pinkray_oner', 'yueyue',
    '木子洋Kwin', 'kwin', 'kwin_oner', 'muziyang',
    'ONER', 'oner0830', 'oner0830official', 'oner_official'
  ];
  /* 单条放行：只放行指定作品 id，不整号放行（如 X80 Studio 的合作现场） */
  var ID_ALLOW = {
    '7718386890948250920': 'X80 Studio',
    /* BC221（坤音三代）号里 ONER 成员出镜/出镜名的作品，逐条放行 */
    '7712074846422977813': 'BC221 - Come with @PINKRAY',
    '7711699761308405013': 'BC221 - Come with @KWIN',
    '7711323643120225557': 'BC221 - Come with @DIDI',
    '7644474345573633298': 'BC221 - DND with DIDI',
    '7644154102028520722': 'BC221 - DND with Kwin',
    '7643884338936843527': 'BC221 - DND with Pinkray',
    '7692995950389824789': 'BC221三代视角 - 太湖湾音乐节'
  };
  var WL = {};
  WHITELIST.forEach(function (n) { WL[norm(n)] = true; });

  /* 已知非官方号/公司号/粉丝号在文案里的标记（这些条目没有账号字段） */
  var FAN_DESC_MARK = /烤鸭(family|集团|娱乐|加餐|练习室)/;

  function norm(s) {
    return String(s || '')
      .replace(/^@+/, '')
      .replace(/[\s_\-·.\(\)（）]+/g, '')
      .toLowerCase();
  }

  function handleFromUrl(url) {
    var m = String(url || '').match(/@([A-Za-z0-9_.\-]+)/);
    return m ? m[1] : '';
  }

  /* source 里只写中文名的少量条目，映射回对应 handle（12-10 三人本人小红书） */
  var CN_HANDLE = {
    '岳岳': 'pinkray',
    '灵超': 'lingchaodidi',
    '木子洋': 'kwin'
  };

  /* 条目归属账号：优先数据里的 source，其次抖音/TikTok 链接里的 @handle */
  function accountOf(item) {
    if (!item) return '';
    var src = String(item.source || '').trim();
    if (src) {
      src = src.replace(/^@+/, '');
      return CN_HANDLE[src] || src;
    }
    return handleFromUrl(item.url);
  }

  function isOfficial(item) {
    var acc = accountOf(item);
    return !!acc && !!WL[norm(acc)];
  }

  function isBlocked(item) {
    if (item && ID_ALLOW[String(item.id || '')]) return false;
    var acc = accountOf(item);
    if (acc) return !WL[norm(acc)];
    /* 没有账号字段：只拦已知粉丝号文案 */
    return FAN_DESC_MARK.test(String((item && item.desc) || ''));
  }

  function filter(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (it) { return !isBlocked(it); });
  }

  function stats(list) {
    var blocked = (Array.isArray(list) ? list : []).filter(isBlocked);
    var byAccount = {};
    blocked.forEach(function (it) {
      var acc = accountOf(it) || ('（无账号字段）' + (String(it.desc || '').slice(0, 12)));
      byAccount[acc] = (byAccount[acc] || 0) + 1;
    });
    return { total: (list || []).length, blocked: blocked.length, byAccount: byAccount };
  }

  window.ONER_OFFICIAL = {
    WHITELIST: WHITELIST,
    accountOf: accountOf,
    isOfficial: isOfficial,
    isBlocked: isBlocked,
    filter: filter,
    stats: stats
  };
})();
