-- Sweet Punch 歌名全站统一：中文+英文连写，与 assets/setlists.json / chants_fallback.json 一致
UPDATE public.fan_chants SET title = '木瓜Papaya'
WHERE title IN ('木瓜(Papaya)', '木瓜（Papaya）', '木瓜 Papaya', '木瓜Papaya');
UPDATE public.fan_chants SET title = '芭乐Guava'
WHERE title IN ('芭乐(Guava)', '芭乐（Guava）', '芭乐 Guava', '芭乐Guava');
UPDATE public.fan_chants SET title = '黑刺D200'
WHERE title IN ('黑刺D200(Durian)', '黑刺D200（Durian）', '黑刺 D200', '黑刺D200');
UPDATE public.fan_chants SET title = '冰椰Coconut'
WHERE title IN ('冰椰(Coconut)', '冰椰（Coconut）', '冰椰 Coconut', '冰椰Coconut');
UPDATE public.fan_chants SET title = '禁果Forbidden'
WHERE title IN ('禁果(Forbidden)', '禁果（Forbidden）', '禁果 Forbidden', '禁果Forbidden');
UPDATE public.fan_chants SET title = '红Hawthorn'
WHERE title IN ('红(Hawthorn)', '红（Hawthorn）', '红 Hawthorn', '红Hawthorn');
UPDATE public.fan_chants SET title = '月光之泪Grape'
WHERE title IN ('月光之泪(Grape)', '月光之泪（Grape）', '月光之泪 Grape', '月光之泪Grape');
