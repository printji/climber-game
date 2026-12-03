/* 클라이머 키우기 · 플레이 데이터 수집
 *
 * 게임 코드를 고치지 않고 붙는 계측 레이어예요.
 * 게임은 상태가 바뀔 때마다 localStorage("climber-v1")에 저장하는데,
 * 그 저장을 가로채서 이전 상태와 비교(diff)해 이벤트를 만들어요.
 * 그래서 게임에 기능이 추가돼도 이 파일은 대부분 그대로 쓸 수 있어요.
 *
 * 도구: PostHog (무료 월 100만 이벤트, 쿠키 없이 localStorage만 사용, 개인정보 수집 안 함)
 * 디버그: 주소 뒤에 ?debug 를 붙이면 콘솔에 이벤트가 찍혀요.
 * 내 플레이 제외: 주소 뒤에 ?notrack 을 한 번 붙여 열면 그 브라우저는 수집에서 빠져요. (?track 으로 해제)
 */
(() => {
  "use strict";
  const CFG = {
    key: "phc_nWQqmDwshf7thk3KSpCusW33XkrQNqG7oUPxQSvbMGTN", // PostHog 프로젝트 API 키 (phc_로 시작). 비어 있으면 수집하지 않고 디버그 로그만 남겨요.
    host: "https://us.i.posthog.com",
    lib: "https://cdn.jsdelivr.net/npm/posthog-js@1.449.2/+esm",
  };
  const SAVE = "climber-v1", TAB = "climber-tab", META = "climber-analytics", OPT = "climber-notrack";
  const GRADES = ["V0","V1","V2","V3","V4","V5","V6","V7","V8","V9"];
  const qs = new URLSearchParams(location.search);
  const debug = qs.has("debug");
  const ls = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const get = k => { try { return ls && ls.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { ls && setRaw.call(ls, k, v); } catch (e) {} };
  const setRaw = Storage.prototype.setItem;

  if (qs.has("notrack")) put(OPT, "1");
  if (qs.has("track")) { try { ls && ls.removeItem(OPT); } catch (e) {} }
  const local = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname) || location.protocol === "file:";
  const enabled = !!CFG.key && !local && get(OPT) !== "1";
  const version = (document.querySelector('meta[name="game-version"]') || {}).content || "dev";

  /* ---------- sender ---------- */
  let ph = null; const queue = [];
  function send(ev, props) {
    if (debug) console.log("[analytics] " + ev + " " + JSON.stringify(props));
    if (!enabled) return;
    if (ph) ph.capture(ev, props); else queue.push([ev, props]);
  }
  if (enabled) {
    import(CFG.lib).then(m => {
      const posthog = m.default || m.posthog;
      posthog.init(CFG.key, {
        api_host: CFG.host,
        persistence: "localStorage",      // 쿠키 안 씀
        autocapture: false,               // 클릭 전부가 아니라 아래 게임 이벤트만
        capture_pageview: true,
        capture_pageleave: true,          // 세션 길이 계산용
        disable_session_recording: true,  // 화면 녹화 안 함
        person_profiles: "always",        // 익명 ID 기준 재방문(리텐션) 집계
        ip: false,
        capture_dead_clicks: false,
        disable_surveys: true,
      });
      posthog.register({ game_version: version });
      ph = posthog;
      queue.splice(0).forEach(([e, p]) => ph.capture(e, p));
    }).catch(e => debug && console.warn("[analytics] load failed", e));
  }

  /* ---------- player meta (sessions, first seen) ---------- */
  const now = Date.now(), DAY = 864e5;
  let meta = {}; try { meta = JSON.parse(get(META) || "{}") || {}; } catch (e) {}
  const isNewDevice = !meta.first;
  const sinceLast = meta.last ? Math.floor((now - meta.last) / DAY) : null;
  meta.first = meta.first || now;
  meta.sessions = (meta.sessions || 0) + 1;
  meta.last = now;
  put(META, JSON.stringify(meta));
  const touch = () => { meta.last = Date.now(); put(META, JSON.stringify(meta)); };

  /* ---------- state helpers ---------- */
  const parse = s => { try { return JSON.parse(s || "null"); } catch (e) { return null; } };
  const num = v => (typeof v === "number" && isFinite(v) ? v : 0);
  const sum = o => Object.values(o || {}).reduce((a, b) => a + num(b), 0);
  function bestGrade(st) {
    let b = -1;
    for (const k of Object.keys((st && st.clear) || {})) {
      const g = +k.split(":").pop();
      if (st.clear[k] > 0 && g > b) b = g;
    }
    return b;
  }
  function ctx(st) {
    if (!st) return {};
    const lv = st.st || {};
    const best = bestGrade(st);
    return {
      day: st.day, fame: st.fame, money: st.money, gym: st.gym, condition: st.cond,
      lv_str: lv.str && lv.str.l, lv_end: lv.end && lv.end.l, lv_tech: lv.tech && lv.tech.l, lv_mind: lv.mind && lv.mind.l,
      best_grade: best >= 0 ? GRADES[best] : "none",
      total_clears: sum(st.clear), total_attempts: sum(st.tries),
      shoes: st.eq && st.eq.shoes, wear: st.eq && st.eq.wear,
      days_since_first_visit: Math.floor((Date.now() - meta.first) / DAY),
      session_number: meta.sessions,
    };
  }

  let prev = parse(get(SAVE));
  let cur = prev;
  let pending = null;   // route attempt waiting for its result
  let trainings = 0;    // trainings since last rest (batched to save events)
  const track = (ev, props) => { touch(); send(ev, Object.assign(ctx(cur), props || {})); };

  /* ---------- session start ---------- */
  track("session_start", {
    new_player: !prev, new_device: isNewDevice,
    days_since_last_visit: sinceLast,
    referrer_host: (() => { try { return document.referrer ? new URL(document.referrer).host : "direct"; } catch (e) { return "unknown"; } })(),
    screen: innerWidth < 600 ? "phone" : innerWidth < 1024 ? "tablet" : "desktop",
  });

  /* ---------- diff on every save ---------- */
  function onState(next) {
    const p = prev; cur = next; prev = next;
    if (!p) { track("game_start"); return; }

    // reset
    if (num(next.day) < num(p.day) && sum(next.clear) < sum(p.clear)) {
      track("game_reset", { prev_day: p.day, prev_best_grade: bestGrade(p) >= 0 ? GRADES[bestGrade(p)] : "none" });
      pending = null; trainings = 0; return;
    }

    // attempt started
    for (const g of Object.keys(next.tries || {})) {
      if (num(next.tries[g]) > num((p.tries || {})[g])) {
        const clearKey = (next.gym || "corner") + ":" + g;
        pending = { gym: next.gym, g: +g, key: clearKey, t0: Date.now() };
        track("route_attempt", {
          route_gym: next.gym, grade: GRADES[+g], grade_num: +g,
          attempt_no: num(next.tries[g]),
          cleared_before: num((next.clear || {})[clearKey]) > 0,
          energy_before: num(p.en),
        });
      }
    }

    // clears
    for (const k of Object.keys(next.clear || {})) {
      const before = num((p.clear || {})[k]), after = num(next.clear[k]);
      if (after > before) {
        const [gk, g] = k.split(":");
        const first = before === 0;
        track("route_clear", {
          route_gym: gk, grade: GRADES[+g], grade_num: +g, first_clear: first,
          clear_count: after, attempts_on_grade: num((next.tries || {})[g]),
          reward: num(next.money) - num(p.money),
          climb_ms: pending ? Date.now() - pending.t0 : null,
          perfect: /퍼펙트/.test(((next.log || []).slice(0, 2)).join(" ")),
        });
        if (first && bestGrade(next) > bestGrade(p)) track("new_best_grade", { grade: GRADES[+g], grade_num: +g, route_gym: gk });
        pending = null;
      }
    }

    // new log lines since the last save (oldest first)
    const oldTop = p.log && p.log[0];
    let fresh = [];
    if (next.log && next.log.length) {
      const idx = oldTop == null ? -1 : next.log.indexOf(oldTop);
      fresh = (idx < 0 ? (oldTop == null ? next.log : next.log.slice(0, 1)) : next.log.slice(0, idx)).slice().reverse();
    }
    const failReason = l => /크럭스/.test(l) ? "crux" : /펌핑|손이 풀/.test(l) ? "pump" : "slip";
    for (const line of fresh) {
      let m;
      // competitions: "<대회> 참가!", "<대회> 문제 N (M번째 시도) 완등!" / ": <fail>.", "<대회> K위!"
      if ((m = line.match(/^(.+?) 참가! \(참가비/))) { track("comp_enter", { comp: m[1] }); continue; }
      if ((m = line.match(/^(.+?) 문제 (\d+) \((\d+)번째 시도\)(.*)$/))) {
        const rest = m[4], ok = /완등!/.test(rest);
        track("comp_problem", {
          comp: m[1], problem: +m[2], attempt: +m[3], result: ok ? "top" : /존은 획득/.test(rest) ? "zone" : "fail",
          perfect: /퍼펙트/.test(rest), reason: ok ? null : failReason(rest),
        });
        continue;
      }
      if ((m = line.match(/^(.+?) (\d+)위!/))) { track("comp_result", { comp: m[1], rank: +m[2], won: +m[2] === 1 }); continue; }
      if ((m = line.match(/^이벤트: (.+?)(?: \((.*)\))?$/))) { track("random_event", { event: m[1], effect: m[2] || null }); continue; }
      if ((m = line.match(/^Day (\d+) 오늘의 컨디션: (\S+)/))) { track("day_condition", { condition: next.cond || m[2], condition_name: m[2] }); continue; }
      if ((m = line.match(/^(.+?) 완료! (\S+) 경험치 \+([\d.]+)(?: \((\S+) (\d+)점\))?/))) {
        trainings++;
        track("training_complete", { training: m[1], stat_name: m[2], xp: +m[3], grade: m[4] || null, score: m[5] ? +m[5] : null });
        continue;
      }
      // route fail (regular gym routes only)
      if (pending && /떨어졌|미끄러졌|펌핑|손이 풀/.test(line)) {
        const mv = line.match(/(\d+)번째 무브/);
        track("route_fail", {
          route_gym: pending.gym, grade: GRADES[pending.g], grade_num: pending.g,
          reason: failReason(line), fail_move: mv ? +mv[1] : null, climb_ms: Date.now() - pending.t0,
        });
        pending = null;
      }
    }

    // timed activities (training / sleep) started
    const act = next.act, pact = p.act;
    if (act && (!pact || pact.s !== act.s)) {
      if (act.type === "train") { track("training_start", { training_index: act.i, duration_s: Math.round((act.e - act.s) / 1000) }); }
      else if (act.type === "sleep") track("sleep_start", { duration_s: Math.round((act.e - act.s) / 1000), energy_before: num(next.en) });
    }
    if (next.legend && !p.legend) track("legend_unlock");

    // stat level ups
    for (const k of Object.keys(next.st || {})) {
      const a = num(p.st && p.st[k] && p.st[k].l), b = num(next.st[k].l);
      if (b > a) track("stat_level_up", { stat: k, level: b });
    }

    // rest / new day
    if (num(next.day) > num(p.day)) { track("day_rest", { trainings_that_day: trainings }); trainings = 0; }

    // gym membership & switching
    for (const k of Object.keys(next.member || {})) {
      if (!(p.member || {})[k]) track("gym_join", { joined_gym: k, fee: num(p.money) - num(next.money) });
    }
    if (next.gym !== p.gym) track("gym_switch", { from_gym: p.gym, to_gym: next.gym });

    // purchases
    const spent = num(p.money) - num(next.money);
    for (const k of Object.keys(next.own || {})) {
      if (!(p.own || {})[k]) track("purchase", { category: k[0] === "s" ? "shoes" : k[0] === "w" ? "wear" : "other", item: k, price: spent });
    }
    for (const k of Object.keys(next.gear || {})) {
      if (num(next.gear[k]) > num((p.gear || {})[k])) track("purchase", { category: "gear", item: k, level: num(next.gear[k]), price: spent });
    }
    for (const k of Object.keys(next.inv || {})) {
      const a = num((p.inv || {})[k]), b = num(next.inv[k]);
      if (b > a) track("purchase", { category: "snack", item: k, price: spent });
      else if (b < a) track("snack_use", { item: k });
    }
    if (next.eq && p.eq && (next.eq.shoes !== p.eq.shoes || next.eq.wear !== p.eq.wear)) {
      track("equip", { shoes: next.eq.shoes, wear: next.eq.wear });
    }
  }

  Storage.prototype.setItem = function (k, v) {
    setRaw.apply(this, arguments);
    if (this !== ls) return;
    if (k === SAVE) { const s = parse(v); if (s) { try { onState(s); } catch (e) { debug && console.warn("[analytics]", e); } } }
    else if (k === TAB) { try { tabView(v); } catch (e) {} }
  };

  /* ---------- tabs & training clicks ---------- */
  let lastTab = null, tabT0 = Date.now();
  function tabView(t) {
    if (t === lastTab) return;
    if (lastTab) track("tab_view", { tab: t, from_tab: lastTab, ms_on_prev_tab: Date.now() - tabT0 });
    lastTab = t; tabT0 = Date.now();
  }
  lastTab = get(TAB) || "train";

  /* ---------- session end summary ---------- */
  let ended = false;
  addEventListener("pagehide", () => {
    if (ended) return; ended = true;
    if (trainings) track("training_batch", { trainings });
  });

  /* ---------- privacy note in the game footer ---------- */
  addEventListener("DOMContentLoaded", () => {
    const foot = document.querySelector(".foot span");
    if (foot && enabled) foot.textContent += " · 게임 개선을 위해 익명 플레이 통계를 모아요";
  });
})();
