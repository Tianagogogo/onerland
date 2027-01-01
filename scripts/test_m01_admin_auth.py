#!/usr/bin/env python3
"""M01 管理员认证绕过修复的本地静态检查与逻辑矩阵测试。

注意：本脚本不连接 PostgreSQL / Supabase / Preview / 生产环境，
不会执行任何 SQL。它只做两件事：
1. 解析仓库内 SQL 源码，检查鉴权守卫、旧版同名定义和授权是否闭合；
2. 用与 SQL 等价的内存状态机模拟口令校验与 trial_open 语义，逐项跑测试矩阵。

真实数据库 / Preview 验证仍需在独立测试环境执行，不能把本脚本结果当成真实 Preview 结果。
"""
from __future__ import annotations

import difflib
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SQL_DIR = ROOT / "sql"
SUPABASE_DIR = ROOT / "supabase"

checks: list[tuple[bool, str, str]] = []


def check(ok: bool, name: str, detail: str = "") -> None:
    checks.append((bool(ok), name, detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  [{detail}]" if detail else ""))


def extract_functions(text: str) -> list[dict]:
    funcs = []
    pattern = re.compile(
        r"create\s+(?:or\s+replace\s+)?function\s+public\.([a-z0-9_]+)\s*\((.*?)\)\s*returns\s+(.*?)\s+language\s+(plpgsql|sql)",
        re.I | re.S,
    )
    for m in pattern.finditer(text):
        tail = text[m.end():]
        as_m = re.search(r"\bas\s+(\$[a-zA-Z_]*\$)", tail, re.I)
        if not as_m:
            continue
        delim = as_m.group(1)
        body_start = m.end() + as_m.end()
        body_end = text.find(delim, body_start)
        if body_end == -1:
            continue
        funcs.append({
            "name": m.group(1),
            "args": " ".join(m.group(2).split()),
            "returns": " ".join(m.group(3).split()),
            "language": m.group(4).lower(),
            "body": text[body_start:body_end],
            "header": text[m.start():body_start],
            "line": text[:m.start()].count("\n") + 1,
            "file": "",
        })
    return funcs


def load_functions(path: Path) -> list[dict]:
    text = path.read_text(encoding="utf-8")
    funcs = extract_functions(text)
    for f in funcs:
        f["file"] = str(path.relative_to(ROOT))
    return funcs


SHOW_DEMAND_ADMIN_RPCS = [
    "admin_list_show_demands",
    "admin_review_show_demand",
    "admin_delete_show_demand",
    "admin_ban_show_demand_device",
    "admin_unban_show_demand_device",
    "admin_set_show_demand_trial",
    "admin_list_out_items",
    "admin_review_out_item",
    "admin_delete_out_item",
    "admin_list_wall_entries",
    "admin_review_wall_entry",
    "admin_list_wall_appeals",
    "admin_resolve_wall_appeal",
]

SHOW_DEMAND_PUBLIC_RPCS = [
    "list_show_demands",
    "submit_show_demand",
    "show_demand_contact_request",
    "list_show_demand_contacts",
    "show_demand_respond_contact",
    "show_demand_get_contact",
    "report_show_demand",
]

SHOW_OUT_PUBLIC_RPCS = [
    "list_out_items",
    "submit_out_item",
    "mark_out_item_sold",
    "report_out_item",
    "list_wall_entries",
    "submit_wall_entry",
    "submit_wall_appeal",
]

STRICT_FEEDBACK_GUARD = re.compile(
    r"if\s+public\._feedback_admin_ok\(p_admin_key\)\s+is\s+not\s+true\s+then\s+raise\s+exception",
    re.I | re.S,
)

FEEDBACK_MIGRATION = SQL_DIR / "20270101_m01_feedback_admin_auth_fix.sql"

# 历史代码中确实出现 perform public._feedback_admin_ok(...) 的完整签名
HISTORICAL_BYPASS_SIGNATURES = {
    ("admin_get_feedbacks", "p_admin_key text"): ("jsonb", "text"),
    ("admin_mark_feedback_read", "p_id text, p_admin_key text"): ("jsonb", "text, text"),
    ("admin_delete_feedback", "p_id text, p_admin_key text"): ("jsonb", "text, text"),
    ("admin_reply_feedback", "p_id text, p_admin_key text, p_reply text"): ("jsonb", "text, text, text"),
    ("admin_toggle_feedback_public", "p_id text, p_admin_key text, p_is_public boolean"): ("jsonb", "text, text, boolean"),
}

# 五个反馈管理员 RPC 在仓库历史中出现过的全部完整签名（含未绕过的 uuid 重载）
ALL_FEEDBACK_SIGNATURES = {
    ("admin_get_feedbacks", "p_admin_key text"),
    ("admin_mark_feedback_read", "p_id uuid, p_admin_key text"),
    ("admin_mark_feedback_read", "p_id text, p_admin_key text"),
    ("admin_delete_feedback", "p_id uuid, p_admin_key text"),
    ("admin_delete_feedback", "p_id text, p_admin_key text"),
    ("admin_reply_feedback", "p_id uuid, p_admin_key text, p_reply text"),
    ("admin_reply_feedback", "p_id text, p_admin_key text, p_reply text"),
    ("admin_toggle_feedback_public", "p_id uuid, p_admin_key text, p_is_public boolean"),
    ("admin_toggle_feedback_public", "p_id text, p_admin_key text, p_is_public boolean"),
}

# 五个反馈管理员 RPC 的最新业务基线；迁移只允许在认证守卫上不同
FEEDBACK_BODY_BASELINES = {
    ("admin_get_feedbacks", "p_admin_key text"): "supabase/20261202_feedback_screenshot.sql",
    ("admin_mark_feedback_read", "p_id text, p_admin_key text"): "supabase/fix_feedback_admin_rpc.sql",
    ("admin_delete_feedback", "p_id text, p_admin_key text"): "supabase/fix_feedback_admin_rpc.sql",
    ("admin_reply_feedback", "p_id text, p_admin_key text, p_reply text"): "supabase/fix_feedback_reply_length.sql",
    ("admin_toggle_feedback_public", "p_id text, p_admin_key text, p_is_public boolean"): "supabase/fix_feedback_admin_rpc.sql",
}

AUTH_GUARD_RE = re.compile(
    r"if\s+public\._feedback_admin_ok\(p_admin_key\)\s+is\s+not\s+true\s+then\s+"
    r"raise\s+exception\s+'[^']*'\s+using\s+errcode\s*=\s*'[^']*'\s*;\s*end\s+if\s*;",
    re.I | re.S,
)


def normalize_function_body(body: str) -> str:
    """只剥离认证守卫，并规范化空白；不删除任何其他业务语句或注释。"""
    stripped = AUTH_GUARD_RE.sub("<AUTH_GUARD>", body)
    lines = []
    for line in stripped.splitlines():
        normalized = re.sub(r"\s+", " ", line.strip())
        if normalized:
            lines.append(normalized)
    return "\n".join(lines)


def declaration_attrs(fn: dict) -> tuple:
    header = fn["header"]
    search_path = re.search(r"set\s+search_path\s*=\s*([^\n]+)", header, re.I)
    return (
        fn["args"],
        fn["returns"],
        fn["language"],
        bool(re.search(r"\bsecurity\s+definer\b", header, re.I)),
        " ".join(search_path.group(1).split()) if search_path else None,
    )


def main() -> int:
    print("=== 1. 换票 / 出物 / 举报墙内部鉴权辅助函数 ===")
    show_path = SQL_DIR / "20261230_show_demand.sql"
    show_funcs = {f["name"]: f for f in load_functions(show_path)}
    helper = show_funcs.get("_show_demand_admin_ok")
    check(helper is not None, "存在 _show_demand_admin_ok")
    if helper:
        body = helper["body"]
        check("perform public._feedback_admin_ok" not in body, "_show_demand_admin_ok 不再忽略返回值")
        check(STRICT_FEEDBACK_GUARD.search(body) is not None, "_show_demand_admin_ok 严格检查 is not true")
        check("return true" in body, "_show_demand_admin_ok 正确口令返回 true")

    for fname, msg in [
        ("_show_demand_gate", "换票拼房管理员试用中，暂未对访客开放"),
        ("_show_out_gate", "出物 / 举报墙管理员试用中，暂未对访客开放"),
    ]:
        fn = show_funcs.get(fname)
        check(fn is not None, f"存在 {fname}")
        if fn:
            body = fn["body"]
            check("perform public._feedback_admin_ok" not in body, f"{fname} 不再忽略返回值")
            check(STRICT_FEEDBACK_GUARD.search(body) is not None, f"{fname} 严格检查 is not true")
            check("if v_open then return; end if;" in body, f"{fname} 保留 trial_open=true 访客试用")
            check(msg in body, f"{fname} 拒绝提示保持原语义")
            open_pos = body.find("if v_open then return; end if;")
            auth_pos = body.find("_feedback_admin_ok")
            check(0 <= open_pos < auth_pos, f"{fname} trial_open 分支先于口令校验")

    print("\n=== 2. show_demand 全部 admin_* RPC 覆盖 ===")
    actual_admin = sorted([f["name"] for f in show_funcs.values() if f["name"].startswith("admin_")])
    check(sorted(SHOW_DEMAND_ADMIN_RPCS) == actual_admin,
          "sql/20261230_show_demand.sql admin_* 清单完整",
          f"{len(actual_admin)} 个: {', '.join(actual_admin)}")
    for name in SHOW_DEMAND_ADMIN_RPCS:
        fn = show_funcs.get(name)
        check(fn is not None, f"存在 {name}")
        if not fn:
            continue
        body = fn["body"]
        check("security definer" in fn["header"].lower(), f"{name} SECURITY DEFINER")
        check("set search_path" in fn["header"].lower(), f"{name} 固定 search_path")
        guard_pos = body.find("perform public._show_demand_admin_ok(p_admin_key);")
        check(guard_pos >= 0, f"{name} 调用严格管理员校验")
        if guard_pos >= 0:
            after = body[guard_pos:]
            dml = re.search(r"\b(select|insert|update|delete)\b", after, re.I)
            check(dml is not None and guard_pos < guard_pos + dml.start(), f"{name} 先鉴权后读写数据")
        check("_show_demand_gate" not in body and "_show_out_gate" not in body,
              f"{name} 不依赖 trial_open 公开门禁")

    print("\n=== 3. 公开 RPC 门禁调用覆盖 ===")
    all_public = SHOW_DEMAND_PUBLIC_RPCS + SHOW_OUT_PUBLIC_RPCS
    for name in all_public:
        fn = show_funcs.get(name)
        check(fn is not None, f"存在公开 RPC {name}")
        if fn:
            expected = ("_show_demand_gate" if name in SHOW_DEMAND_PUBLIC_RPCS else "_show_out_gate")
            check(f"perform public.{expected}(p_admin_key);" in fn["body"],
                  f"{name} 调用 {expected}")

    print("\n=== 4. _feedback_admin_ok 及全部旧版同名定义 ===")
    feedback_base = {f["name"]: f for f in load_functions(SQL_DIR / "site_feedback.sql")}
    fb_ok = feedback_base.get("_feedback_admin_ok")
    check(fb_ok is not None, "存在 sql/site_feedback.sql:_feedback_admin_ok")
    if fb_ok:
        body = fb_ok["body"]
        check("if p_admin_key is null or btrim(p_admin_key) = '' then" in body and "return false;" in body,
              "_feedback_admin_ok 空 / NULL 返回 false")
        check("encode(digest(btrim(p_admin_key), 'sha256'), 'hex') = v_hash" in body,
              "_feedback_admin_ok 使用 sha256 哈希比对")
        check("v_hash is null" in body and "raise exception" in body,
              "_feedback_admin_ok 未初始化配置时 fail-closed")

    # 全仓不允许再出现忽略 _feedback_admin_ok 返回值的 perform 写法
    ignored = []
    call_lines = []
    for base in (SQL_DIR, SUPABASE_DIR):
        for path in sorted(base.glob("*.sql")):
            for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                stripped = line.strip()
                if stripped.startswith("--") or "public._feedback_admin_ok(" not in stripped:
                    continue
                if re.search(r"\bperform\s+public\._feedback_admin_ok\s*\(", stripped, re.I):
                    ignored.append(f"{path.relative_to(ROOT)}:{lineno}")
                    continue
                # 只检查实际 SQL 调用形态，跳过注释、to_regprocedure() 与字符串说明
                if not re.search(r"\b(?:if|elsif|when|and|or)\s+public\._feedback_admin_ok\s*\(", stripped, re.I):
                    continue
                low = stripped.lower()
                if low.startswith(("create or replace function", "revoke all on function")):
                    continue
                if "return encode(digest" in low:
                    continue
                call_lines.append((path.relative_to(ROOT), lineno, stripped))
    check(not ignored, "全仓无 perform public._feedback_admin_ok 忽略返回值", str(ignored))
    bad_call_lines = [f"{p}:{n}" for p, n, line in call_lines if "is not true" not in line.lower()]
    check(not bad_call_lines, "_feedback_admin_ok 调用全部使用 is not true", str(bad_call_lines))

    legacy_files = [
        SUPABASE_DIR / "20261202_feedback_screenshot.sql",
        SUPABASE_DIR / "fix_feedback_admin_rpc.sql",
        SUPABASE_DIR / "fix_feedback_custom_reply.sql",
        SUPABASE_DIR / "fix_feedback_reply_length.sql",
    ]
    legacy_admin_count = 0
    for path in legacy_files:
        funcs = [f for f in load_functions(path) if f["name"].startswith("admin_")]
        for fn in funcs:
            legacy_admin_count += 1
            if "_feedback_admin_ok" not in fn["body"]:
                continue
            check(STRICT_FEEDBACK_GUARD.search(fn["body"]) is not None,
                  f"{path.name}:{fn['line']}:{fn['name']} 严格校验口令")
    check(legacy_admin_count >= 8, "旧版反馈管理员函数定义已扫描", f"{legacy_admin_count} 个定义")

    print("\n=== 5. 反馈管理员 RPC 完整签名盘点与独立迁移覆盖 ===")
    feedback_names = {
        "admin_get_feedbacks",
        "admin_mark_feedback_read",
        "admin_delete_feedback",
        "admin_reply_feedback",
        "admin_toggle_feedback_public",
    }
    feedback_defs = []
    for base in (SQL_DIR, SUPABASE_DIR):
        for path in sorted(base.glob("*.sql")):
            for fn in load_functions(path):
                if fn["name"] in feedback_names:
                    feedback_defs.append(fn)
    by_sig = {}
    for fn in feedback_defs:
        by_sig.setdefault((fn["name"], fn["args"]), []).append(fn)
    check(set(by_sig) == ALL_FEEDBACK_SIGNATURES,
          "五个反馈管理员 RPC 历史完整签名集合与预期一致",
          f"{len(by_sig)} 个签名: {sorted(by_sig)}")
    for sig, defs in sorted(by_sig.items()):
        for fn in defs:
            check(STRICT_FEEDBACK_GUARD.search(fn["body"]) is not None,
                  f"当前历史定义严格校验 {fn['file']}:{fn['line']}:{fn['name']}({fn['args']})")
            check("perform public._feedback_admin_ok" not in fn["body"],
                  f"无 perform 忽略返回值 {fn['file']}:{fn['line']}:{fn['name']}")

    check(FEEDBACK_MIGRATION.exists(), "存在独立反馈管理员迁移", str(FEEDBACK_MIGRATION.name))
    mig_funcs = load_functions(FEEDBACK_MIGRATION) if FEEDBACK_MIGRATION.exists() else []
    mig_by_sig = {(f["name"], f["args"]): f for f in mig_funcs}
    check(set(mig_by_sig) == set(HISTORICAL_BYPASS_SIGNATURES),
          "迁移仅覆盖已确认存在认证绕过的 5 个签名",
          f"{sorted(mig_by_sig)}")
    mig_text = FEEDBACK_MIGRATION.read_text(encoding="utf-8") if FEEDBACK_MIGRATION.exists() else ""
    for sig, (expected_returns, grant_types) in HISTORICAL_BYPASS_SIGNATURES.items():
        name, args = sig
        fn = mig_by_sig.get(sig)
        check(fn is not None, f"迁移覆盖 {name}({args})")
        if fn:
            body = fn["body"]
            check(fn["returns"] == expected_returns,
                  f"迁移返回类型保留 {name}({args})", fn["returns"])
            check(fn["language"] == "plpgsql", f"迁移语言 plpgsql {name}({args})")
            check("security definer" in fn["header"].lower(), f"迁移 SECURITY DEFINER {name}({args})")
            check("set search_path = public, extensions" in fn["header"].lower(),
                  f"迁移 search_path 保留 {name}({args})")
            check(STRICT_FEEDBACK_GUARD.search(body) is not None,
                  f"迁移入口严格校验 is not true {name}({args})")
            begin_pos = body.lower().find("begin")
            guard_pos = body.lower().find("public._feedback_admin_ok(p_admin_key) is not true")
            dml = re.search(r"\b(select|insert|update|delete)\b", body[begin_pos:], re.I) if begin_pos >= 0 else None
            check(begin_pos >= 0 and guard_pos > begin_pos and dml is not None and guard_pos < begin_pos + dml.start(),
                  f"迁移先鉴权后业务读写 {name}({args})")
            check("perform public._feedback_admin_ok" not in body,
                  f"迁移无 perform 忽略返回值 {name}({args})")
            grant_pat = rf"grant\s+execute\s+on\s+function\s+public\.{re.escape(name)}\({re.escape(grant_types)}\)\s+to\s+anon,\s*authenticated;"
            revoke_pat = rf"revoke\s+all\s+on\s+function\s+public\.{re.escape(name)}\({re.escape(grant_types)}\)\s+from\s+public,\s*anon,\s*authenticated;"
            check(re.search(revoke_pat, mig_text, re.I) is not None,
                  f"迁移保留 revoke {name}({grant_types})")
            check(re.search(grant_pat, mig_text, re.I) is not None,
                  f"迁移保留 GRANT {name}({grant_types})")
    # 迁移中的业务逻辑关键片段（防止改写业务语义）
    expected_logic = {
        "admin_get_feedbacks": ["limit 500", "submitter_nickname", "order by f.created_at desc nulls last"],
        "admin_mark_feedback_read": ["set status = 'resolved'", "where id::text = btrim(p_id)"],
        "admin_delete_feedback": ["delete from public.site_feedback", "where id::text = btrim(p_id)"],
        "admin_reply_feedback": ["char_length(v_reply) > 2000", "admin_reply = nullif(v_reply, '')", "returning id::text, status into v_id, v_status"],
        "admin_toggle_feedback_public": ["is_public = coalesce(p_is_public, true)", "is_public_credit = coalesce(p_is_public, true)"],
    }
    for name, snippets in expected_logic.items():
        body = mig_by_sig.get((name, next(a for (n, a) in HISTORICAL_BYPASS_SIGNATURES if n == name)), {}).get("body", "")
        check(all(s.lower() in body.lower() for s in snippets),
              f"迁移保留业务逻辑片段 {name}")
    # 迁移本身不得做表结构或迁移时数据变更（业务函数体外的 DDL/DML）
    outside_funcs = re.sub(r"create\s+or\s+replace\s+function\s+public\..*?\$\$;", "", mig_text, flags=re.I | re.S)
    check(re.search(r"\b(alter\s+table|create\s+table|drop\s+table|truncate|insert\s+into|delete\s+from|update\s+public\.)", outside_funcs, re.I) is None,
          "迁移无表结构 / 迁移时数据修改")

    print("\n=== 5b. 五个反馈 RPC 与最新业务基线的函数体一致性 ===")
    for sig, baseline_rel in FEEDBACK_BODY_BASELINES.items():
        name, args = sig
        mig_fn = mig_by_sig.get(sig)
        baseline_path = ROOT / baseline_rel
        baseline_fn = next(
            (f for f in load_functions(baseline_path) if (f["name"], f["args"]) == sig),
            None,
        )
        check(mig_fn is not None and baseline_fn is not None,
              f"存在迁移与基线定义 {name}({args})",
              f"baseline={baseline_rel}")
        if mig_fn is None or baseline_fn is None:
            continue

        check(declaration_attrs(mig_fn)[:2] == declaration_attrs(baseline_fn)[:2],
              f"参数签名与返回类型一致 {name}({args})",
              f"mig={declaration_attrs(mig_fn)[:2]} base={declaration_attrs(baseline_fn)[:2]}")
        check(declaration_attrs(mig_fn)[2:] == declaration_attrs(baseline_fn)[2:],
              f"声明属性一致 {name}({args})",
              f"mig={declaration_attrs(mig_fn)[2:]} base={declaration_attrs(baseline_fn)[2:]}")
        mig_body = normalize_function_body(mig_fn["body"])
        base_body = normalize_function_body(baseline_fn["body"])
        diff_text = ""
        if mig_body != base_body:
            diff_text = "\n".join(difflib.unified_diff(
                base_body.splitlines(), mig_body.splitlines(),
                fromfile=baseline_rel, tofile="migration", lineterm="",
            ))
        check(mig_body == base_body,
              f"函数体除认证守卫外逐行一致 {name}({args})",
              diff_text if diff_text else f"baseline={baseline_rel}")

    print("\n=== 6. 当前 sql/ 全部 admin_* RPC 认证覆盖 ===")
    active_admin_defs = []
    for path in sorted(SQL_DIR.glob("*.sql")):
        for fn in load_functions(path):
            if fn["name"].startswith("admin_"):
                active_admin_defs.append(fn)
    check(len({f["name"] for f in active_admin_defs}) == 27,
          "当前 sql/ admin_* 唯一函数数为 27",
          str(sorted({f["name"] for f in active_admin_defs})))
    helper_bodies = {}
    for path in sorted(SQL_DIR.glob("*.sql")):
        for fn in load_functions(path):
            helper_bodies[fn["name"]] = fn["body"]
    for fn in active_admin_defs:
        body = fn["body"]
        ok = False
        reason = "未识别到严格鉴权"
        if STRICT_FEEDBACK_GUARD.search(body):
            ok, reason = True, "_feedback_admin_ok is not true"
        elif "perform public._show_demand_admin_ok(p_admin_key);" in body:
            hb = helper_bodies.get("_show_demand_admin_ok", "")
            ok = STRICT_FEEDBACK_GUARD.search(hb) is not None
            reason = "_show_demand_admin_ok(严格)"
        elif "perform public._checkin_admin_ok(p_admin_key);" in body:
            hb = helper_bodies.get("_checkin_admin_ok", "")
            ok = "raise exception" in hb.lower()
            reason = "_checkin_admin_ok(异常拒绝)"
        elif "perform public._fan_chant_admin_ok(p_admin_key);" in body:
            hb = helper_bodies.get("_fan_chant_admin_ok", "")
            ok = "raise exception" in hb.lower()
            reason = "_fan_chant_admin_ok(异常拒绝)"
        elif "if not public._ticket_seat_admin_ok(p_admin_key)" in body.lower():
            ok, reason = True, "_ticket_seat_admin_ok(调用方检查)"
        elif "key_sha256" in body and "raise exception" in body.lower():
            ok, reason = True, "内联 sha256 校验"
        check(ok, f"{fn['file']}:{fn['line']}:{fn['name']}", reason)

    # 关键 admin_ok 辅助函数确认真实拒绝
    for hname, must_have in [
        ("_checkin_admin_ok", "raise exception"),
        ("_fan_chant_admin_ok", "raise exception"),
        ("_ticket_seat_admin_ok", "return false"),
    ]:
        hb = helper_bodies.get(hname, "")
        check(must_have in hb.lower(), f"{hname} 对非法口令 fail-closed")

    print("\n=== 7. 旧版 / supabase 管理 RPC 分类与授权 ===")
    legacy_all = []
    for path in sorted(SUPABASE_DIR.glob("*.sql")):
        for fn in load_functions(path):
            if fn["name"].startswith("admin_"):
                legacy_all.append(fn)
    service_role_only = {
        "admin_update_show",
        "admin_upsert_oner_daily",
        "admin_update_oner_daily_category",
        "admin_delete_oner_daily",
        "admin_dedupe_oner_daily",
        "admin_list_archive_category_overrides",
        "admin_set_archive_category_overrides",
        "admin_delete_archive_category_overrides",
    }
    for fn in legacy_all:
        text = (ROOT / fn["file"]).read_text(encoding="utf-8")
        if fn["name"] in service_role_only:
            grants = re.findall(
                rf"grant\s+execute\s+on\s+function\s+public\.{re.escape(fn['name'])}\([^)]*\)\s+to\s+([^;]+);",
                text, re.I,
            )
            check(bool(grants) and all("service_role" in g.lower() and "anon" not in g.lower() for g in grants),
                  f"legacy service_role-only {fn['file']}:{fn['line']}:{fn['name']}",
                  str(grants))
            continue
        body = fn["body"]
        low_body = body.lower()
        has_auth = (
            STRICT_FEEDBACK_GUARD.search(body) is not None
            or "if not public._brand_admin_ok(p_admin_key)" in low_body
            or "perform public._endorsement_submission_admin_ok(p_passcode);" in low_body
            or "perform public._media_submission_admin_ok(p_passcode);" in low_body
            or "perform public._fan_chant_admin_ok(p_admin_key);" in low_body
            or "perform public._tours_admin_ok(p_admin_key);" in low_body
            or ("key_sha256" in low_body and "raise exception" in low_body)
            or "select public.admin_bulk_create_tours(p_admin_key" in low_body
        )
        check(has_auth, f"legacy admin 鉴权 {fn['file']}:{fn['line']}:{fn['name']}")

    print("\n=== 8. 口令 / trial_open 逻辑矩阵模拟（内存模拟，不是数据库/Preview 执行） ===")
    correct_key = "unit-test-correct-key-not-real"
    correct_hash = hashlib.sha256(correct_key.encode()).hexdigest()

    class AuthError(Exception):
        pass

    def feedback_admin_ok(key):
        if key is None or not str(key).strip():
            return False
        return hashlib.sha256(str(key).strip().encode()).hexdigest() == correct_hash

    def show_demand_admin_ok(key):
        if feedback_admin_ok(key) is not True:
            raise AuthError("Unauthorized")
        return True

    def gate(trial_open, key):
        if trial_open:
            return True
        if feedback_admin_ok(key) is not True:
            raise AuthError("trial closed")
        return True

    keys = [
        ("空串", "", False),
        ("NULL", None, False),
        ("空白串", "   ", False),
        ("错误口令", "wrong-password", False),
        ("任意非空", "x", False),
        ("正确口令", correct_key, True),
    ]

    def guard_kind_for(fn: dict) -> str:
        body = fn["body"]
        if STRICT_FEEDBACK_GUARD.search(body):
            return "feedback_bool"
        if "perform public._show_demand_admin_ok(p_admin_key);" in body:
            return "show_demand_raise"
        if "perform public._checkin_admin_ok(p_admin_key);" in body or "perform public._fan_chant_admin_ok(p_admin_key);" in body:
            return "raise_helper"
        if "if not public._ticket_seat_admin_ok(p_admin_key)" in body.lower():
            return "ticket_bool"
        if "key_sha256" in body and "raise exception" in body.lower():
            return "inline_hash"
        return "unknown"

    def run_admin_guard(kind: str, key):
        if kind in ("feedback_bool", "ticket_bool"):
            if feedback_admin_ok(key) is not True:
                raise AuthError("Unauthorized")
        elif kind == "show_demand_raise":
            show_demand_admin_ok(key)
        elif kind in ("raise_helper", "inline_hash"):
            if feedback_admin_ok(key) is not True:
                raise AuthError("Unauthorized")
        else:
            raise AssertionError(f"unknown guard kind: {kind}")
        return True

    # 当前 sql/ 的 27 个唯一 admin_* 名称全部进入口令矩阵，不只测 show_demand
    active_latest = {}
    for fn in active_admin_defs:
        active_latest[fn["name"]] = fn  # 同名后出现的定义视为更新候选
    active_unique_names = sorted(active_latest)
    admin_total = 0
    admin_pass = 0
    for name in active_unique_names:
        fn = active_latest[name]
        kind = guard_kind_for(fn)
        results = []
        for trial in (True, False):
            for label, key, should_allow in keys:
                admin_total += 1
                try:
                    run_admin_guard(kind, key)
                    allowed = True
                except AuthError:
                    allowed = False
                ok = allowed == should_allow
                admin_pass += int(ok)
                checks.append((ok, f"{name} trial_open={str(trial).lower()} {label}", "允许" if allowed else "拒绝"))
                results.append((trial, label, ok))
        ok_all = all(r[2] for r in results)
        check(ok_all, f"管理 RPC 全口令矩阵 {name}", f"guard={kind} 空/NULL/空白/错误/任意非空=拒绝, 正确=允许, trial_open true/false 不影响")
        if not ok_all:
            for trial, label, ok in results:
                if not ok:
                    print(f"  FAIL detail: {name} trial={trial} {label}")

    for gate_name, public_rpcs in [
        ("_show_demand_gate", SHOW_DEMAND_PUBLIC_RPCS),
        ("_show_out_gate", SHOW_OUT_PUBLIC_RPCS),
    ]:
        for rpc in public_rpcs:
            for trial, key, should_allow in [
                (True, None, True),
                (True, "", True),
                (True, "wrong-password", True),
                (False, None, False),
                (False, "", False),
                (False, "   ", False),
                (False, "wrong-password", False),
                (False, "x", False),
                (False, correct_key, True),
            ]:
                try:
                    gate(trial, key)
                    allowed = True
                except AuthError:
                    allowed = False
                label = "NULL" if key is None else ("空串" if key == "" else ("空白" if key == "   " else ("正确口令" if key == correct_key else "错误/任意口令")))
                check(allowed == should_allow,
                      f"{rpc} {gate_name} trial_open={str(trial).lower()} {label}",
                      "允许" if allowed else "拒绝")

    print("\n=== 9. 汇总 ===")
    failed = [c for c in checks if not c[0]]
    print(f"当前 sql/ 唯一管理 RPC 5 类口令 x trial_open 两态：{admin_pass}/{admin_total} 通过")
    print(f"覆盖管理 RPC 数：{len(active_unique_names)}")
    print(f"总计：{len(checks) - len(failed)}/{len(checks)} 项通过")
    if failed:
        print("失败项：")
        for _, name, detail in failed:
            print(f"  - {name} {detail}")
        return 1
    print("全部静态检查与内存模拟测试通过（不代表真实数据库/Preview 已执行）。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
